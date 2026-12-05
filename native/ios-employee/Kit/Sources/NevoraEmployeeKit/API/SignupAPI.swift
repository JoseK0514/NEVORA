import Foundation

/// A policy the Owner accepts when starting a trial: the version the server checks and where to read it.
public struct SignupPolicy: Codable, Equatable, Sendable {
    public let version: String
    public let url: URL
    public init(version: String, url: URL) { self.version = version; self.url = url }
}

public enum SignupAvailability: Equatable, Sendable {
    case open(terms: SignupPolicy, privacy: SignupPolicy)
    /// New companies can't start here right now.
    case closed
}

/// The signup session, returned once the emailed link is claimed. It lets this phone continue the signup only.
public struct SignupSession: Codable, Equatable, Sendable {
    public let token: String
    public let expiresAt: Date
    /// The registration's version, which the company request must name.
    public let version: String
}

public struct SignupSnapshot: Decodable, Equatable, Sendable {
    public let version: String
    public let registrationState: String
}

/// Where setting up the company stands.
public struct SetupProgress: Decodable, Equatable, Sendable {
    public let operationId: String
    public let stage: String
    public let pollAfterMs: Int

    /// The company exists and is waiting for its Owner's password.
    public var readyForOwner: Bool { stage == "OWNER_ACTIVATION_REQUIRED" || stage == "ACTIVATED" }
}

public enum OwnerGrant: Equatable, Sendable {
    case pending(pollAfterMs: Int)
    /// The company's origin and the one-time proof that sets the Owner's password there.
    case ready(company: BackendOrigin, proof: String)
}

/// What the company request carries: the business, its first location, and the Owner.
public struct BusinessDetails: Codable, Equatable, Sendable {
    public var businessName: String
    public var timeZone: String
    public var workplaceAddress: String
    public var locationName: String
    public var ownerId: String
    public var firstName: String
    public var lastName: String
    public var phone: String

    public init(businessName: String, timeZone: String, workplaceAddress: String, locationName: String, ownerId: String,
                firstName: String, lastName: String, phone: String) {
        self.businessName = businessName
        self.timeZone = timeZone
        self.workplaceAddress = workplaceAddress
        self.locationName = locationName
        self.ownerId = ownerId
        self.firstName = firstName
        self.lastName = lastName
        self.phone = phone
    }

    public enum Field: String, Sendable, CaseIterable { case businessName, workplaceAddress, locationName, ownerId, firstName, lastName, phone, timeZone }

    /// The same rules the server applies, so each problem shows on its own field instead of a generic refusal.
    public func problems() -> Set<Field> {
        var out = Set<Field>()
        func readable(_ value: String, _ max: Int) -> Bool {
            !value.isEmpty && value.count <= max && value == value.trimmingCharacters(in: .whitespacesAndNewlines)
                && !value.unicodeScalars.contains { $0.properties.generalCategory == .control || $0.properties.generalCategory == .format }
        }
        if !readable(businessName, 160) { out.insert(.businessName) }
        if !Workplace.validAddress(workplaceAddress) { out.insert(.workplaceAddress) }
        if !readable(locationName, 160) { out.insert(.locationName) }
        if !readable(ownerId, 128) { out.insert(.ownerId) }
        if !readable(firstName, 160) { out.insert(.firstName) }
        if !readable(lastName, 160) { out.insert(.lastName) }
        if Self.phoneDigits(phone) == nil { out.insert(.phone) }
        if TimeZone(identifier: timeZone) == nil || !timeZone.contains("/") || timeZone.hasPrefix("Etc/") { out.insert(.timeZone) }
        return out
    }

    /// Ten digits (a leading 1 dropped), as the server stores phone numbers; nil otherwise.
    public static func phoneDigits(_ value: String) -> String? {
        var digits = value.filter(\.isASCII).filter(\.isNumber)
        if digits.count == 11, digits.hasPrefix("1") { digits.removeFirst() }
        return digits.count == 10 ? digits : nil
    }

    /// The location's short name: its first 48 characters.
    var locationShortName: String { String(locationName.prefix(48)).trimmingCharacters(in: .whitespaces) }
}

public enum SignupError: Error, Equatable, Sendable {
    case offline
    case unavailable
    /// Signup is closed, or not open to this email.
    case closed
    case limited(retryAfterMs: Int?)
    /// The signup session ended (expired); the Owner starts again from the email.
    case sessionEnded
    /// The server may or may not have done it; replay the same operation.
    case outcomeUnknown
    case invalid(code: String?, passwordReason: String?)
    case conflict(reason: String?)
    /// The terms or privacy policy changed since the Owner accepted them.
    case policiesChanged
    /// The company's setup needs a person to look at it.
    case needsReview
}

extension APIClient {
    static let signupHeader = "X-Nevora-Signup"

    /// Whether a new company can start a trial here, and which policy versions it accepts.
    public func signupAvailability() async throws -> SignupAvailability {
        struct Reply: Decodable { let state: String; let terms: SignupPolicy?; let privacy: SignupPolicy? }
        let (data, status) = try await signup("api/mobile/v1/signup", method: "GET", body: Optional<String>.none)
        guard status == 200, let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { throw Self.signupError(status: status, data: data) }
        if reply.state == "open", let terms = reply.terms, let privacy = reply.privacy { return .open(terms: terms, privacy: privacy) }
        return .closed
    }

    /// Sends the verification email. The same operation ID replays without sending twice.
    public func requestVerification(email: String, locale: String, terms: SignupPolicy, privacy: SignupPolicy, operationId: UUID) async throws {
        struct Body: Encodable { let schemaVersion = 1; let operationId: String; let email: String; let locale: String; let termsVersion: String; let privacyVersion: String }
        let body = Body(operationId: operationId.lowercased, email: email, locale: locale, termsVersion: terms.version, privacyVersion: privacy.version)
        let (data, status) = try await signup("api/mobile/v1/signup/registration", method: "POST", body: body)
        guard status == 202, Self.state(data) == "verification_requested" else { throw Self.signupError(status: status, data: data) }
    }

    /// Claims the emailed proof. The same operation ID with the same proof returns the same session.
    public func verify(proof: String, operationId: UUID) async throws -> SignupSession {
        struct Body: Encodable { let schemaVersion = 1; let operationId: String; let proof: String }
        struct Reply: Decodable { let state: String; let snapshot: SignupSnapshot; let signupToken: String; let signupExpiresAt: Date }
        let (data, status) = try await signup("api/mobile/v1/signup/verification", method: "POST", body: Body(operationId: operationId.lowercased, proof: proof))
        guard status == 200, let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data), reply.state == "verified" else { throw Self.signupError(status: status, data: data) }
        return SignupSession(token: reply.signupToken, expiresAt: reply.signupExpiresAt, version: reply.snapshot.version)
    }

    public func signupSnapshot(session: String) async throws -> SignupSnapshot {
        struct Reply: Decodable { let snapshot: SignupSnapshot }
        let (data, status) = try await signup("api/mobile/v1/signup/current", method: "GET", body: Optional<String>.none, session: session)
        guard status == 200, let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { throw Self.signupError(status: status, data: data) }
        return reply.snapshot
    }

    /// Reserves the company and its first location and starts setting it up. One company per signup.
    public func createCompany(_ details: BusinessDetails, version: String, session: String, operationId: UUID) async throws -> SetupProgress {
        struct Location: Encodable { let name: String; let shortName: String; let key: String }
        struct Owner: Encodable { let id: String; let firstName: String; let lastName: String; let phone: String }
        struct Payload: Encodable { let businessName: String; let timeZone: String; let requestedSlug: String; let initialLocation: Location; let ownerProfile: Owner }
        struct Body: Encodable { let schemaVersion = 1; let operationId: String; let expectedVersion: String; let payload: Payload }
        let payload = Payload(businessName: details.businessName, timeZone: details.timeZone, requestedSlug: details.workplaceAddress,
                              initialLocation: Location(name: details.locationName, shortName: details.locationShortName, key: Workplace.locationKey(details.locationName)),
                              ownerProfile: Owner(id: details.ownerId, firstName: details.firstName, lastName: details.lastName, phone: details.phone))
        let (data, status) = try await signup("api/mobile/v1/signup/workspace", method: "POST",
                                              body: Body(operationId: operationId.lowercased, expectedVersion: version, payload: payload), session: session)
        return try Self.progress(status: status, data: data)
    }

    /// Setup progress for this signup's company.
    public func setupProgress(session: String) async throws -> SetupProgress {
        let (data, status) = try await signup("api/mobile/v1/signup/operations/current", method: "GET", body: Optional<String>.none, session: session)
        return try Self.progress(status: status, data: data)
    }

    /// The one-time proof that lets the Owner set a password at the new company.
    public func ownerGrant(session: String, operationId: UUID) async throws -> OwnerGrant {
        struct Body: Encodable { let schemaVersion = 1; let operationId: String }
        struct Reply: Decodable { let state: String; let origin: URL?; let proof: String?; let pollAfterMs: Int? }
        let (data, status) = try await signup("api/mobile/v1/signup/owner-grant", method: "POST", body: Body(operationId: operationId.lowercased), session: session)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "ready"):
            guard let origin = reply?.origin, let company = companyOrigin(origin), let proof = reply?.proof, !proof.isEmpty else { throw SignupError.unavailable }
            return .ready(company: company, proof: proof)
        case (202, "pending"): return .pending(pollAfterMs: reply?.pollAfterMs ?? 1000)
        default: throw Self.signupError(status: status, data: data)
        }
    }

    /// Sets the Owner's password at the company. Returns the Owner's Employee ID, which signs in next.
    public func activateOwner(at company: BackendOrigin, proof: String, password: String, operationId: UUID) async throws -> String {
        struct Body: Encodable { let schemaVersion = 1; let operationId: String; let proof: String; let password: String }
        struct Reply: Decodable { let state: String; let employeeId: String }
        let (data, status) = try await signup("api/mobile/v1/signup/activation", method: "POST",
                                              body: Body(operationId: operationId.lowercased, proof: proof, password: password), to: .origin(company))
        guard status == 200, let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data), reply.state == "activated" else { throw Self.signupError(status: status, data: data) }
        return reply.employeeId
    }

    // MARK: Plumbing

    private func signup<B: Encodable>(_ path: String, method: String, body: B?, session: String? = nil, to target: Target = .platform) async throws -> (Data, Int) {
        do {
            return try await perform(path, method: method, body: body, authorized: false, to: target, headers: session.map { [Self.signupHeader: $0] } ?? [:])
        } catch APIError.offline { throw SignupError.offline }
    }

    static func state(_ data: Data) -> String? {
        struct Reply: Decodable { let state: String? }
        return (try? JSONDecoder.nevora.decode(Reply.self, from: data))?.state
    }

    static func progress(status: Int, data: Data) throws -> SetupProgress {
        guard status == 202, state(data) == "pending", let progress = try? JSONDecoder.nevora.decode(SetupProgress.self, from: data) else {
            throw signupError(status: status, data: data)
        }
        return progress
    }

    static func signupError(status: Int, data: Data) -> SignupError {
        struct FieldError: Decodable { let code: String? }
        struct Failure: Decodable {
            let state: String?; let reasonCode: String?; let reason: String?; let retryAfterMs: Int?; let passwordReason: String?; let fieldErrors: [FieldError]?
        }
        let failure = try? JSONDecoder.nevora.decode(Failure.self, from: data)
        let code = failure?.fieldErrors?.first?.code
        switch (status, failure?.state) {
        case (401, _): return .sessionEnded
        case (_, "outcome_unknown"): return .outcomeUnknown
        case (429, _), (_, "limited"): return .limited(retryAfterMs: failure?.retryAfterMs)
        case (_, "conflict"): return .conflict(reason: failure?.reason)
        case (_, "invalid") where code == "CURRENT_POLICY_ACCEPTANCE_REQUIRED": return .policiesChanged
        case (_, "invalid"): return .invalid(code: code, passwordReason: failure?.passwordReason)
        case (_, "unavailable") where failure?.reasonCode == "ONBOARDING_DISABLED": return .closed
        case (_, "unavailable") where failure?.reasonCode == "RESOURCE_REVIEW_REQUIRED": return .needsReview
        case (404, _): return .closed
        default: return .unavailable
        }
    }
}

extension UUID {
    var lowercased: String { uuidString.lowercased() }
}
