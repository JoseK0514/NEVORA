import Foundation
import Observation

/// An Owner starting a 30-day trial from the phone: email, the emailed link, the business, setup, a password, then
/// Owner Home. Every step saves what the server accepted before moving on, so closing the app, a lost reply or a
/// relaunch resumes at the same step and replays the same operation instead of starting over. The server decides
/// everything; this store only keeps the place and says honestly what happened.
@MainActor @Observable
public final class SignupStore {
    public private(set) var progress: SignupProgress
    public private(set) var availability: SignupAvailability?
    public private(set) var working = false
    /// What stopped the last step. Cleared when the next one starts.
    public private(set) var problem: SignupError?
    /// Fields the business step must fix before sending.
    public private(set) var fieldProblems: Set<BusinessDetails.Field> = []
    /// The setup stage while the company is being created.
    public private(set) var stage: String?
    /// When another verification email may be sent.
    public private(set) var resendAvailableAt: Date?

    let client: APIClient
    let vault: SignupVault
    let pause: @Sendable (Duration) async -> Void
    let now: @Sendable () -> Date

    public init(client: APIClient, vault: SignupVault, pause: @escaping @Sendable (Duration) async -> Void = { try? await Task.sleep(for: $0) },
                now: @escaping @Sendable () -> Date = { .now }) {
        self.client = client
        self.vault = vault
        self.pause = pause
        self.now = now
        var saved = vault.read() ?? SignupProgress()
        // An expired signup session can't continue before the company exists; keep the email and start again.
        if let session = saved.session, session.expiresAt <= now(), saved.step < .password {
            var fresh = SignupProgress()
            fresh.email = saved.email
            saved = fresh
            problem = .sessionEnded
        }
        progress = saved
    }

    /// A signup is under way on this phone, so sign-in offers to continue it.
    public var isUnderway: Bool { progress.step > .email }

    // MARK: Steps

    public func loadAvailability() async {
        do { availability = try await client.signupAvailability() } catch let error as SignupError { problem = error } catch { problem = .unavailable }
    }

    /// Step 1: accept the terms and privacy policy, and send the verification email.
    @discardableResult
    public func start(email: String, locale: String) async -> Bool {
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard Self.plausibleEmail(email) else { problem = .invalid(code: "EMAIL", passwordReason: nil); return false }
        if availability == nil { await loadAvailability() }
        guard case .open(let terms, let privacy) = availability else { if availability == .closed { problem = .closed }; return false }
        let sent = await run { [client] in
            try await client.requestVerification(email: email, locale: locale, terms: terms, privacy: privacy, operationId: UUID())
        }
        guard sent != nil else { return false }
        var next = SignupProgress()
        next.step = .checkEmail
        next.email = email
        next.terms = terms
        next.privacy = privacy
        save(next)
        resendAvailableAt = now().addingTimeInterval(60)
        return true
    }

    /// Sends the email again. The server keeps its own limit; this only spaces out the taps.
    @discardableResult
    public func resend(locale: String) async -> Bool {
        guard let terms = progress.terms, let privacy = progress.privacy else { return false }
        let email = progress.email
        let sent = await run { [client] in
            try await client.requestVerification(email: email, locale: locale, terms: terms, privacy: privacy, operationId: UUID())
        }
        if sent != nil { resendAvailableAt = now().addingTimeInterval(60) }
        return sent != nil
    }

    /// Step 2: the link from the email, pasted or opened. Claims it and moves on to the business.
    @discardableResult
    public func verify(link: String) async -> Bool {
        guard let proof = Self.proof(fromLink: link) else { problem = .invalid(code: "LINK", passwordReason: nil); return false }
        var next = progress
        if next.claim?.proof != proof { next.claim = .init(operationId: UUID(), proof: proof) }
        save(next)
        let claim = next.claim!
        guard let session = await run({ [client] in try await client.verify(proof: claim.proof, operationId: claim.operationId) }) else { return false }
        next.claim = nil
        next.session = session
        next.step = .business
        save(next)
        return true
    }

    /// Step 3: create the company and its first location. Sending the same details again replays the same request.
    @discardableResult
    public func createCompany(_ details: BusinessDetails) async -> Bool {
        fieldProblems = details.problems()
        guard fieldProblems.isEmpty else { return false }
        guard let session = progress.session else { problem = .sessionEnded; return false }
        var next = progress
        if next.business != details || next.companyOperation == nil { next.business = details; next.companyOperation = UUID() }
        save(next)
        let operationId = next.companyOperation!
        let result = await run { [client] in try await client.createCompany(details, version: session.version, session: session.token, operationId: operationId) }
        switch problem {
        case .conflict(let reason) where reason == "slug_unavailable":
            fieldProblems = [.workplaceAddress]
            return false
        case .conflict(let reason) where reason == "version_changed":
            // The company may already exist from an earlier, lost reply; its progress says.
            problem = nil
            if (try? await client.setupProgress(session: session.token)) != nil { break }
            return await retryWithFreshVersion(details, session: session)
        default:
            guard result != nil else { return false }
        }
        next.step = .settingUp
        save(next)
        return true
    }

    /// The Owner changed the email or the pasted link, so a refusal of the old text no longer applies.
    public func editedText(_ code: String) {
        if case .invalid(let refused, _)? = problem, refused == code { problem = nil }
    }

    /// The Owner changed a field, so its old problem no longer applies.
    public func edited(_ field: BusinessDetails.Field) {
        guard fieldProblems.contains(field) else { return }
        fieldProblems.remove(field)
        if field == .workplaceAddress, problem == .conflict(reason: "slug_unavailable") { problem = nil }
    }

    /// Step 4: follow setup until the company is ready for its Owner, then fetch the password grant.
    @discardableResult
    public func followSetup() async -> Bool {
        guard let session = progress.session else { problem = .sessionEnded; return false }
        problem = nil
        working = true
        defer { working = false }
        for _ in 0..<180 {
            do {
                let progressNow = try await client.setupProgress(session: session.token)
                stage = progressNow.stage
                if progressNow.readyForOwner { break }
                await pause(.milliseconds(max(1000, min(progressNow.pollAfterMs, 10000))))
            } catch let error as SignupError {
                switch error {
                case .offline, .unavailable, .outcomeUnknown, .limited:
                    await pause(.seconds(3))
                default:
                    problem = error
                    return false
                }
            } catch { problem = .unavailable; return false }
        }
        guard stage.map({ $0 == "OWNER_ACTIVATION_REQUIRED" || $0 == "ACTIVATED" }) == true else { problem = .unavailable; return false }
        return await fetchGrant(session: session)
    }

    /// Step 5: set the Owner's password at the new company, then sign in there with it.
    public func setPassword(_ password: String, signIn: (String, String) async -> SignInOutcome?) async -> Bool {
        guard let session = progress.session else { problem = .sessionEnded; return false }
        var employeeId: String?
        for attempt in 0..<2 {
            guard let companyURL = progress.company, let company = client.companyOrigin(companyURL), let proof = progress.proof else {
                problem = .unavailable; return false
            }
            let operationId = UUID()
            employeeId = await run { [client] in try await client.activateOwner(at: company, proof: proof, password: password, operationId: operationId) }
            if employeeId != nil { client.setWorkplace(company); break }
            switch problem {
            case .invalid(_, let reason?) where !reason.isEmpty:
                return false // The password needs changing; the screen says why.
            case .invalid, .conflict:
                guard attempt == 0 else { return false }
                // The proof expired, or an earlier attempt whose reply was lost already used it. A fresh grant tells
                // which: the server refuses one once the Owner's password is set, and then the Owner signs in.
                var next = progress
                next.grantOperation = UUID()
                save(next)
                if await fetchGrant(session: session) { continue }
                switch problem {
                case .invalid?, .conflict?: return passwordAlreadySet(company)
                default: return false
                }
            default:
                return false
            }
        }
        guard let id = employeeId else { return false }
        var next = progress
        next.ownerId = id
        next.proof = nil
        next.step = .signIn
        save(next)
        switch await signIn(id, password) {
        case .signedIn?:
            finish()
            return true
        default:
            // The password is set; the Owner signs in from the sign-in screen at their company.
            return false
        }
    }

    /// The signup is done (signed in), or the Owner abandons it.
    public func finish() {
        vault.clear()
        progress = SignupProgress()
        problem = nil; fieldProblems = []; stage = nil
    }

    /// Back to the start, keeping the email so the Owner doesn't type it twice.
    public func startOver() {
        var fresh = SignupProgress()
        fresh.email = progress.email
        vault.clear()
        progress = fresh
        problem = nil; fieldProblems = []; stage = nil
    }

    /// The email step again, to fix a typo before the link is used.
    public func changeEmail() { startOver() }

    // MARK: Helpers

    private func fetchGrant(session: SignupSession) async -> Bool {
        var next = progress
        if next.grantOperation == nil { next.grantOperation = UUID(); save(next) }
        let operationId = next.grantOperation!
        for _ in 0..<60 {
            guard let grant = await run({ [client] in try await client.ownerGrant(session: session.token, operationId: operationId) }) else { return false }
            switch grant {
            case .pending(let after):
                await pause(.milliseconds(max(1000, min(after, 10000))))
            case .ready(let company, let proof):
                next = progress
                next.company = company.url
                next.proof = proof
                next.step = .password
                save(next)
                return true
            }
        }
        problem = .unavailable
        return false
    }

    private func passwordAlreadySet(_ company: BackendOrigin) -> Bool {
        client.setWorkplace(company)
        var next = progress
        next.step = .signIn
        next.ownerId = next.business?.ownerId.uppercased()
        next.proof = nil
        save(next)
        problem = nil
        return false
    }

    private func retryWithFreshVersion(_ details: BusinessDetails, session: SignupSession) async -> Bool {
        guard let snapshot = await run({ [client] in try await client.signupSnapshot(session: session.token) }) else { return false }
        var next = progress
        next.session = SignupSession(token: session.token, expiresAt: session.expiresAt, version: snapshot.version)
        next.companyOperation = nil
        save(next)
        return await createCompany(details)
    }

    private func save(_ next: SignupProgress) {
        progress = next
        vault.save(next)
    }

    /// Runs one step. A dropped connection or an unknown outcome is tried again with the same operation (the server
    /// replays it); anything else stops and is shown.
    private func run<T: Sendable>(_ attempt: @escaping @Sendable () async throws -> T) async -> T? {
        problem = nil
        working = true
        defer { working = false }
        for retry in 0..<3 {
            if retry > 0 { await pause(.milliseconds(600 * retry)) }
            do { return try await attempt() } catch let error as SignupError {
                problem = error
                switch error {
                case .offline, .outcomeUnknown: continue
                case .sessionEnded:
                    startOver()
                    problem = .sessionEnded
                    return nil
                default: return nil
                }
            } catch {
                problem = .unavailable
                return nil
            }
        }
        return nil
    }

    nonisolated static func plausibleEmail(_ value: String) -> Bool {
        let parts = value.split(separator: "@", omittingEmptySubsequences: false)
        return value.count <= 254 && parts.count == 2 && !parts[0].isEmpty && parts[1].contains(".") && !parts[1].hasPrefix(".")
            && !parts[1].hasSuffix(".") && !value.contains(where: \.isWhitespace)
    }

    /// The proof from the emailed link (`…/onboarding/verify#proof=…`), or the proof itself.
    /// The verification email's link when Mail hands it to the app (a universal link once the sign-up site vouches for
    /// it): `…/onboarding/verify?lang=xx#proof=…`. Nil for any other address, or one without a usable proof. The scheme is
    /// the app's to check.
    public static func verificationLink(_ url: URL?) -> String? {
        guard let url else { return nil }
        let path = url.path.count > 1 && url.path.hasSuffix("/") ? String(url.path.dropLast()) : url.path
        guard path == "/onboarding/verify", proof(fromLink: url.absoluteString) != nil else { return nil }
        return url.absoluteString
    }

    /// The emailed link, tapped in Mail, opened the app (Dec 11, 2026). Until the email is confirmed it confirms it, as
    /// pasting it would, even on a phone that didn't start the sign-up. Once confirmed the link is spent: it changes
    /// nothing and the sign-up stays where it is.
    @discardableResult
    public func open(link: String) async -> Bool {
        guard progress.step == .email || progress.step == .checkEmail else { return false }
        return await verify(link: link)
    }

    public static func proof(fromLink text: String) -> String? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let candidate: String
        if let url = URL(string: trimmed), let fragment = url.fragment {
            candidate = URLComponents(string: "x:?" + fragment)?.queryItems?.first(where: { $0.name == "proof" })?.value ?? ""
        } else {
            candidate = trimmed
        }
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")
        return candidate.count == 43 && candidate.unicodeScalars.allSatisfy(allowed.contains) ? candidate : nil
    }
}
