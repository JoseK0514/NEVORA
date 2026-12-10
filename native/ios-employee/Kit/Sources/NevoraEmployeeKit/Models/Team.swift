import Foundation

/// A location or position an Owner picks from.
public struct NamedItem: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public init(id: String, name: String) { self.id = id; self.name = name }
}

/// One person on the Owner's roster.
public struct TeamMember: Decodable, Equatable, Sendable, Identifiable {
    public let id: String
    public let firstName: String
    public let lastName: String
    public let role: EmployeeRole
    public let active: Bool
    public let locationName: String?
    public let hasEmail: Bool

    public var fullName: String { "\(firstName) \(lastName)" }
}

/// The roster, with the active locations and positions a new person can be given and the next free Employee ID.
public struct Team: Decodable, Equatable, Sendable {
    public let people: [TeamMember]
    public let locations: [NamedItem]
    public let positions: [NamedItem]
    public let suggestedId: String?
}

/// A person the Owner adds from the phone. Always an Employee: the app serves Owners and Employees only, so everyone
/// added here can use it.
public struct NewPerson: Equatable, Sendable {
    public var id: String
    public var firstName: String
    public var lastName: String
    public var phone: String
    public var email: String
    public var locationId: String
    public var positionIds: [String]

    public init(id: String = "", firstName: String = "", lastName: String = "", phone: String = "", email: String = "",
                locationId: String = "", positionIds: [String] = []) {
        self.id = id; self.firstName = firstName; self.lastName = lastName; self.phone = phone; self.email = email
        self.locationId = locationId; self.positionIds = positionIds
    }

    public enum Field: String, Sendable, CaseIterable { case id, firstName, lastName, phone, email, location }

    /// The same limits the server applies, so each problem shows on its own field.
    public func problems() -> Set<Field> {
        var out = Set<Field>()
        func readable(_ value: String, _ max: Int) -> Bool {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            return !trimmed.isEmpty && trimmed.count <= max
                && !trimmed.unicodeScalars.contains { $0.properties.generalCategory == .control || $0.properties.generalCategory == .format }
        }
        if !readable(id, 128) || id.trimmingCharacters(in: .whitespacesAndNewlines).contains(where: \.isWhitespace) { out.insert(.id) }
        if !readable(firstName, 160) { out.insert(.firstName) }
        if !readable(lastName, 160) { out.insert(.lastName) }
        if BusinessDetails.phoneDigits(phone) == nil { out.insert(.phone) }
        let mail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        if !mail.isEmpty && !SignupStore.plausibleEmail(mail) { out.insert(.email) }
        if locationId.isEmpty { out.insert(.location) }
        return out
    }

    /// The body the server reads: `{operationId, employee}`.
    func body(operationId: UUID) -> some Encodable {
        struct Employee: Encodable {
            let id, firstName, lastName, phone: String
            let email: String?
            let role = "EMPLOYEE"
            let locationId: String
            let positionIds: [String]
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(id, forKey: .id); try c.encode(firstName, forKey: .firstName); try c.encode(lastName, forKey: .lastName)
                try c.encode(phone, forKey: .phone); try c.encode(email, forKey: .email); try c.encode(role, forKey: .role)
                try c.encode(locationId, forKey: .locationId); try c.encode(positionIds, forKey: .positionIds)
            }
            enum CodingKeys: String, CodingKey { case id, firstName, lastName, phone, email, role, locationId, positionIds }
        }
        struct Body: Encodable { let operationId: String; let employee: Employee }
        let mail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        return Body(operationId: operationId.lowercased, employee: Employee(
            id: id.trimmingCharacters(in: .whitespacesAndNewlines),
            firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
            lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines),
            phone: BusinessDetails.phoneDigits(phone) ?? phone,
            email: mail.isEmpty ? nil : mail, locationId: locationId, positionIds: positionIds))
    }
}

public enum AddPersonOutcome: Equatable, Sendable {
    case added(employeeId: String)
    /// That Employee ID or email already belongs to someone at this company.
    case inUse
    /// The location or a position was changed or removed since the form opened.
    case optionsChanged
    /// The server refused a value.
    case invalid
    /// The server may or may not have added them; sending the same operation again is safe.
    case unknown
}

/// One person's details and where their invitation stands.
public struct TeamPerson: Decodable, Equatable, Sendable {
    public let person: PersonDetail
    public let invitation: InvitationStatus
}

public struct PersonDetail: Decodable, Equatable, Sendable {
    public let id: String
    public let firstName: String
    public let lastName: String
    public let role: EmployeeRole
    public let active: Bool
    public let phone: String?
    public let email: String?
    public let locationName: String?
    public let positions: [String]
    /// The person's active location, or nil when it was closed (reactivating then asks for one).
    public let locationId: String?
    public let positionIds: [String]
    /// The signed-in Owner's own record: details can change, status can't.
    public let isSelf: Bool
    /// False for the Owner's own record and for reactivating a Manager, which needs their management access chosen.
    public let canChangeStatus: Bool
    /// For someone deactivated: future shifts, open time and corrections still to review.
    public let followUp: [FollowUpItem]
    /// The record version the edit and status commands are checked against.
    let version: String?

    public var fullName: String { "\(firstName) \(lastName)" }

    enum CodingKeys: String, CodingKey {
        case id, firstName, lastName, role, active, phone, email, locationName, positions, locationId, positionIds
        case isSelf = "self", canChangeStatus, followUp, version
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        firstName = try c.decode(String.self, forKey: .firstName)
        lastName = try c.decode(String.self, forKey: .lastName)
        role = try c.decode(EmployeeRole.self, forKey: .role)
        active = try c.decode(Bool.self, forKey: .active)
        phone = try c.decodeIfPresent(String.self, forKey: .phone)
        email = try c.decodeIfPresent(String.self, forKey: .email)
        locationName = try c.decodeIfPresent(String.self, forKey: .locationName)
        positions = try c.decodeIfPresent([String].self, forKey: .positions) ?? []
        locationId = try c.decodeIfPresent(String.self, forKey: .locationId)
        positionIds = try c.decodeIfPresent([String].self, forKey: .positionIds) ?? []
        isSelf = try c.decodeIfPresent(Bool.self, forKey: .isSelf) ?? false
        canChangeStatus = try c.decodeIfPresent(Bool.self, forKey: .canChangeStatus) ?? false
        followUp = try c.decodeIfPresent([FollowUpItem].self, forKey: .followUp) ?? []
        version = try c.decodeIfPresent(String.self, forKey: .version)
    }

    /// Editing needs the record version; without it the screen offers no Edit.
    public var canEdit: Bool { version != nil }
}

/// Something a deactivated person still has on the books.
public struct FollowUpItem: Decodable, Equatable, Hashable, Sendable {
    public enum Kind: String, Decodable, Sendable { case shift, entry, correction }
    public let kind: Kind
    /// The business day, `YYYY-MM-DD`.
    public let date: String
    public let location: String?
}

/// The Owner's changes to someone's details and positions. Role and status stay as they are.
public struct PersonEdit: Equatable, Sendable {
    public var firstName: String
    public var lastName: String
    public var phone: String
    public var email: String
    public var locationId: String
    public var positionIds: Set<String>
    /// The phone as stored, sent back unchanged when the Owner didn't touch it (an older record may not be 10 digits).
    let originalPhone: String
    /// The email as stored. Left unchanged it isn't checked again: the server accepts addresses this app's check would
    /// not, and the Owner's own record hides the field, so a failing check there would block saving with nothing to fix.
    let originalEmail: String

    public init(_ person: PersonDetail) {
        firstName = person.firstName; lastName = person.lastName
        phone = person.phone ?? ""; originalPhone = person.phone ?? ""
        email = person.email ?? ""; originalEmail = person.email ?? ""; locationId = person.locationId ?? ""
        positionIds = Set(person.positionIds)
    }

    public enum Field: String, Sendable, CaseIterable { case firstName, lastName, phone, email, location }

    public func problems() -> Set<Field> {
        let draft = NewPerson(id: "x", firstName: firstName, lastName: lastName, phone: phone == originalPhone && !phone.isEmpty ? "7875550100" : phone,
                              email: email == originalEmail && !email.isEmpty ? "unchanged@example.com" : email, locationId: locationId)
        var out = Set<Field>()
        for problem in draft.problems() {
            switch problem {
            case .firstName: out.insert(.firstName)
            case .lastName: out.insert(.lastName)
            case .phone: out.insert(.phone)
            case .email: out.insert(.email)
            case .location: out.insert(.location)
            case .id: break
            }
        }
        return out
    }

    /// The body the server reads: `{operationId, expectedVersion, person}`.
    func body(operationId: UUID, expectedVersion: String) -> some Encodable {
        struct Person: Encodable {
            let firstName, lastName, phone: String
            let email: String?
            let locationId: String
            let positionIds: [String]
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(firstName, forKey: .firstName); try c.encode(lastName, forKey: .lastName); try c.encode(phone, forKey: .phone)
                try c.encode(email, forKey: .email); try c.encode(locationId, forKey: .locationId); try c.encode(positionIds, forKey: .positionIds)
            }
            enum CodingKeys: String, CodingKey { case firstName, lastName, phone, email, locationId, positionIds }
        }
        struct Body: Encodable { let operationId: String; let expectedVersion: String; let person: Person }
        let mail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let sentPhone = phone == originalPhone ? originalPhone : (BusinessDetails.phoneDigits(phone) ?? phone)
        return Body(operationId: operationId.lowercased, expectedVersion: expectedVersion, person: Person(
            firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
            lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines),
            phone: sentPhone, email: mail.isEmpty ? nil : mail, locationId: locationId, positionIds: positionIds.sorted()))
    }
}

public enum EditPersonOutcome: Equatable, Sendable {
    case saved
    /// Someone changed this person since the form opened; reload and edit again.
    case changed
    /// That email already belongs to someone at this company.
    case inUse
    /// The location or a position was changed or removed.
    case optionsChanged
    case invalid
    /// The details were saved but the positions weren't; sending the same edit again finishes it.
    case positionsNotSaved
    case unknown
}

public enum StatusOutcome: Equatable, Sendable {
    case done
    case changed
    /// Their location was closed: reactivating needs an active one.
    case needsLocation
    /// Reactivating a Manager needs their management access chosen, which the app doesn't do.
    case managerAccess
    case invalid
    case unknown
}

public struct InvitationStatus: Decodable, Equatable, Sendable {
    public enum Eligibility: String, Decodable, Sendable {
        case invitable = "INVITABLE", noEmail = "NO_EMAIL", alreadyActivated = "ALREADY_ACTIVATED", inactive = "INACTIVE"
        case selfIssueDenied = "SELF_ISSUE_DENIED"
    }

    public struct Current: Decodable, Equatable, Sendable {
        public let id: String
        public let state: String
        public let issuedAt: Date
        public let expiresAt: Date
        /// Issued and not yet used, canceled or expired.
        public var isOpen: Bool { state == "ISSUED" }
    }

    /// False when NEVORA couldn't read it; the screen says so and offers nothing to send.
    public let ready: Bool
    public let eligibility: Eligibility?
    public let emailMasked: String?
    public let current: Current?
    /// UNAVAILABLE, PREPARED, PROVIDER_ACCEPTED, UNKNOWN or FAILED.
    public let delivery: String?
    public let canSend: Bool
    public let canCancel: Bool
    public let deliveryAvailable: Bool
    let employeeVersion: String?
    let revision: Int?

    enum CodingKeys: String, CodingKey { case state, eligibility, emailMasked, current, delivery, canSend, canCancel, deliveryAvailable, employeeVersion, revision }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ready = try c.decode(String.self, forKey: .state) == "ready"
        eligibility = try c.decodeIfPresent(Eligibility.self, forKey: .eligibility)
        emailMasked = try c.decodeIfPresent(String.self, forKey: .emailMasked)
        current = try c.decodeIfPresent(Current.self, forKey: .current)
        delivery = try c.decodeIfPresent(String.self, forKey: .delivery)
        canSend = try c.decodeIfPresent(Bool.self, forKey: .canSend) ?? false
        canCancel = try c.decodeIfPresent(Bool.self, forKey: .canCancel) ?? false
        deliveryAvailable = try c.decodeIfPresent(Bool.self, forKey: .deliveryAvailable) ?? false
        employeeVersion = try c.decodeIfPresent(String.self, forKey: .employeeVersion)
        revision = try c.decodeIfPresent(Int.self, forKey: .revision)
    }

    /// The email didn't reach the provider for the open invitation.
    public var deliveryFailed: Bool { current?.isOpen == true && delivery == "FAILED" }
}

public enum InvitationOutcome: Equatable, Sendable {
    /// Sent: `delivered` is false when NEVORA can't confirm the email left (failed or unknown).
    case sent(expiresAt: Date?, delivered: Bool)
    case canceled
    /// Too many invitations in a short time.
    case limited(retryAfterSeconds: Int)
    /// The person or invitation changed since the screen loaded.
    case changed
    /// Email isn't set up for this company yet.
    case emailUnavailable
    case unknown
}

public enum ActivationOutcome: Equatable, Sendable {
    case activated(employeeId: String)
    /// The link was used, canceled or expired, or the password was refused (`too_short`, `too_long`).
    case invalid(passwordReason: String?)
    case unknown
    case unavailable
}

/// An invitation link: the company it belongs to and its proof.
public struct InvitationLink: Equatable, Sendable {
    public let company: URL?
    public let proof: String

    /// `https://<company>/activate#proof=…`, or the proof itself.
    public init?(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let candidate: String
        if let url = URL(string: trimmed), let scheme = url.scheme, let host = url.host, let fragment = url.fragment {
            guard url.path == "/activate" || url.path == "/activate/" else { return nil }
            candidate = URLComponents(string: "x:?" + fragment)?.queryItems?.first(where: { $0.name == "proof" })?.value ?? ""
            var origin = URLComponents()
            origin.scheme = scheme; origin.host = host; origin.port = url.port
            company = origin.url
        } else {
            candidate = trimmed
            company = nil
        }
        // Syntax only, like the web page: a bare proof, or a workplace envelope. The server decides.
        let bare = candidate.range(of: #"^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$"#, options: .regularExpression) != nil
        let envelope = candidate.count <= 4096
            && candidate.range(of: #"^nw1_v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{1,3000}\.[A-Za-z0-9_-]{22}$"#, options: .regularExpression) != nil
        guard bare || envelope else { return nil }
        proof = candidate
    }
}

// MARK: - API

struct InvitationReply: Decodable { let state: String; let action: String?; let expiresAt: Date?; let delivery: String?; let retryAfterSeconds: Int?; let reason: String? }

extension APIClient {
    public func team() async throws -> Team { try await get("api/mobile/v1/owner/team") }

    public func teamPerson(_ id: String) async throws -> TeamPerson {
        try await get("api/mobile/v1/owner/team/\(Self.pathSegment(id))")
    }

    /// Adds a person. The same operation ID replays the first answer, so a retry never adds them twice.
    public func addPerson(_ person: NewPerson, operationId: UUID) async throws -> AddPersonOutcome {
        struct Reply: Decodable { let state: String; let employeeId: String?; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/team", method: "POST", body: person.body(operationId: operationId), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"):
            guard let id = reply?.employeeId else { throw APIError.unreadable }
            return .added(employeeId: id)
        case (400, "invalid"):
            switch reply?.reason {
            case "id_or_email_in_use": return .inUse
            case "location_changed": return .optionsChanged
            default: return .invalid
            }
        case (409, "changed"): return .optionsChanged
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Sends (or sends again) the invitation email, checked against the versions the screen showed.
    public func sendInvitation(to employeeId: String, status: InvitationStatus, operationId: UUID) async throws -> InvitationOutcome {
        struct Body: Encodable { let action = "ISSUE"; let operationId: String; let expectedEmployeeVersion: String; let expectedInvitationRevision: Int }
        guard let version = status.employeeVersion, let revision = status.revision else { throw APIError.invalid }
        return try await invitation(employeeId, body: Body(operationId: operationId.lowercased, expectedEmployeeVersion: version, expectedInvitationRevision: revision))
    }

    /// Cancels the open invitation, so its link stops working.
    public func cancelInvitation(of employeeId: String, status: InvitationStatus, operationId: UUID) async throws -> InvitationOutcome {
        struct Body: Encodable { let action = "REVOKE"; let operationId: String; let invitationId: String; let expectedInvitationRevision: Int }
        guard let current = status.current, let revision = status.revision else { throw APIError.invalid }
        return try await invitation(employeeId, body: Body(operationId: operationId.lowercased, invitationId: current.id, expectedInvitationRevision: revision))
    }

    private func invitation<B: Encodable>(_ employeeId: String, body: B) async throws -> InvitationOutcome {
        let (data, status) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/invitation", method: "POST", body: body, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(InvitationReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"):
            if reply?.action == "canceled" { return .canceled }
            return .sent(expiresAt: reply?.expiresAt, delivered: reply?.delivery == "sent")
        case (429, "limited"): return .limited(retryAfterSeconds: reply?.retryAfterSeconds ?? 60)
        case (409, "changed"): return .changed
        case (202, "unknown"): return .unknown
        case (503, "unavailable") where reply?.reason == "email_unavailable": return .emailUnavailable
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Sets the password from an invitation link. Sent without a session, to the company the link came from.
    public func activate(_ link: InvitationLink, password: String) async throws -> ActivationOutcome {
        struct Body: Encodable { let proof: String; let password: String }
        struct Reply: Decodable { let state: String; let employeeId: String?; let passwordReason: String? }
        let target: Target
        if usesWorkplaces {
            // The link names its company; a bare code pasted on its own goes to the workplace chosen on sign-in.
            guard let company = link.company.flatMap({ companyOrigin($0) }) ?? workplace else { return .invalid(passwordReason: nil) }
            target = .origin(company)
        } else {
            target = .company
        }
        let (data, status) = try await perform("api/mobile/v1/auth/activation", method: "POST", body: Body(proof: link.proof, password: password), authorized: false, to: target)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "activated"):
            guard let id = reply?.employeeId else { throw APIError.unreadable }
            if usesWorkplaces, case .origin(let company) = target { setWorkplace(company) }
            return .activated(employeeId: id)
        case (400, "invalid"): return .invalid(passwordReason: reply?.passwordReason)
        case (202, "unknown"): return .unknown
        case (503, _): return .unavailable
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Saves the Owner's changes to someone's details and positions, checked against the version the form opened with.
    /// The same operation ID replays the first answer, and finishes the positions if only they failed.
    public func editPerson(_ id: String, _ edit: PersonEdit, expectedVersion: String, operationId: UUID) async throws -> EditPersonOutcome {
        struct Reply: Decodable { let state: String; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(id))", method: "POST",
                                               body: edit.body(operationId: operationId, expectedVersion: expectedVersion), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .saved
        case (400, "invalid"):
            switch reply?.reason {
            case "id_or_email_in_use": return .inUse
            case "location_changed": return .optionsChanged
            default: return .invalid
            }
        case (409, "changed"): return .changed
        case (202, "unknown"): return .unknown
        case (503, "positions_failed"): return .positionsNotSaved
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Deactivates or reactivates someone. `locationId` only when reactivating someone whose location was closed.
    public func setActive(_ id: String, _ active: Bool, expectedVersion: String, locationId: String?, operationId: UUID) async throws -> StatusOutcome {
        struct Body: Encodable { let operationId: String; let expectedVersion: String; let active: Bool; let locationId: String? }
        struct Reply: Decodable { let state: String; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(id))/status", method: "POST",
                                               body: Body(operationId: operationId.lowercased, expectedVersion: expectedVersion, active: active, locationId: locationId),
                                               authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .done
        case (400, "invalid"):
            switch reply?.reason {
            case "location_needed", "location_changed": return .needsLocation
            case "manager_access": return .managerAccess
            default: return .invalid
            }
        case (409, "changed"): return .changed
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    static func pathSegment(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_.~"))) ?? value
    }
}

/// The Team tab's search: every word must appear in the person's name, Employee ID or location, ignoring case and
/// accents ("andres" finds Andrés). An empty search keeps everyone.
public enum TeamSearch {
    public static func matches(_ people: [TeamMember], query: String) -> [TeamMember] {
        let words = query.split(whereSeparator: \.isWhitespace).map { fold(String($0)) }
        guard !words.isEmpty else { return people }
        return people.filter { person in
            let haystack = fold([person.fullName, person.id, person.locationName ?? ""].joined(separator: " "))
            return words.allSatisfy(haystack.contains)
        }
    }

    static func fold(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
    }
}
