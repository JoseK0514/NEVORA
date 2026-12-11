import Foundation

struct CommandReply: Decodable { let state: String; let id: String?; let reason: String? }
struct DeletionReply: Decodable { let state: String; let reason: String?; let request: DeletionRequest? }

public enum APIError: Error, Equatable, Sendable {
    /// No token, or the server ended the session (signed out elsewhere, deactivated, password reset, expired).
    case sessionEnded
    case roleUnsupported
    case denied
    case invalid
    case notFound
    /// The server answered but could not complete the read or write.
    case unavailable
    /// No answer: offline, timeout, TLS or DNS failure.
    case offline
    case unreadable
    /// The company's workspace is paused (trial ended, payment failed). Only account, hours and billing stay open.
    case workspacePaused(WorkspaceAccess)
    /// NEVORA couldn't read the company's billing status, so it didn't open the workspace.
    case billingUnavailable
}

/// The transport the API client uses. URLSession in the app; a stub in tests.
public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPTransport {
    let session: URLSession

    /// Ephemeral, cookie-free and cache-free: the bearer is the only credential and nothing is written to disk.
    public init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.httpCookieAcceptPolicy = .never
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 20
        configuration.waitsForConnectivity = false
        session = URLSession(configuration: configuration)
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }
}

/// How companies are hosted.
public enum Hosting: Sendable, Equatable {
    /// One server answers for one company: the configured origin.
    case single
    /// Each company has its own origin, `https://<workplace>.<portalDomain>`. The configured origin is the platform:
    /// signup, the workplace lookup and the policies. With no portal domain (Debug QA only) any development origin is
    /// accepted; a Release build without one accepts no company origin at all.
    case companies(portalDomain: String?)
}

/// Where a request goes.
enum Target: Sendable {
    /// The configured server: signup, workplace lookup, policies.
    case platform
    /// The signed-in session's company, or before sign-in the chosen workplace.
    case company
    /// One company origin, given by the server during signup.
    case origin(BackendOrigin)
}

/// Native Employee API v1 client. It never decides permissions: every rule comes back from the server as a status.
public actor APIClient {
    public let origin: BackendOrigin
    public let hosting: Hosting
    let transport: HTTPTransport
    let tokens: TokenStore
    let workplaces: WorkplaceMemory
    let allowsDevelopmentHTTP: Bool
    let userAgent: String

    public init(origin: BackendOrigin, hosting: Hosting = .single, transport: HTTPTransport = URLSessionTransport(), tokens: TokenStore,
                workplaces: WorkplaceMemory = MemoryWorkplaceMemory(), allowsDevelopmentHTTP: Bool = false, appVersion: String) {
        self.origin = origin
        self.hosting = hosting
        self.transport = transport
        self.tokens = tokens
        self.workplaces = workplaces
        self.allowsDevelopmentHTTP = allowsDevelopmentHTTP
        self.userAgent = "NEVORA-Employee-iOS/\(appVersion)"
    }

    public var hasSession: Bool { sessionForActiveServer != nil }

    private var sessionForActiveServer: StoredSession? {
        guard let session = tokens.read() else { return nil }
        guard let issuer = session.origin else { return session }
        let matches = usesWorkplaces ? companyOrigin(issuer) != nil : issuer == origin.url
        return matches ? session : nil
    }
    /// Each company has its own address, so sign-in first needs to know which one.
    public nonisolated var usesWorkplaces: Bool { hosting != .single }

    /// The company to sign in to, chosen on the sign-in screen or reached by signup. Remembered across sign-outs.
    public nonisolated var workplace: BackendOrigin? { workplaces.read().flatMap(companyOrigin) }

    /// Where this person's NEVORA web pages are: the signed-in company, else the chosen workplace, else the server.
    public nonisolated var webOrigin: BackendOrigin {
        guard usesWorkplaces else { return origin }
        return tokens.read()?.origin.flatMap(companyOrigin) ?? workplace ?? origin
    }

    // MARK: Workplace

    /// A company origin the app will talk to: HTTPS, and in Release exactly one label under the portal domain.
    public nonisolated func companyOrigin(_ url: URL) -> BackendOrigin? { Self.company(url, hosting: hosting, development: allowsDevelopmentHTTP) }

    static func company(_ url: URL, hosting: Hosting, development: Bool) -> BackendOrigin? {
        guard case .companies(let portal) = hosting, let candidate = BackendOrigin(url.absoluteString, allowDevelopmentHTTP: development) else { return nil }
        guard let portal = portal?.lowercased(), !portal.isEmpty else { return development ? candidate : nil }
        guard candidate.url.scheme == "https", candidate.url.port == nil, let host = candidate.url.host?.lowercased(), host.hasSuffix("." + portal) else { return nil }
        let label = host.dropLast(portal.count + 1)
        return !label.isEmpty && !label.contains(".") ? candidate : nil
    }

    /// Chooses (or with nil forgets) the company to sign in to.
    public nonisolated func setWorkplace(_ origin: BackendOrigin?) { workplaces.save(origin?.url) }

    /// Finds a company by its workplace address. Says only whether one exists, never who works there.
    public func findWorkplace(_ address: String) async throws -> WorkplaceLookup {
        struct Body: Encodable { let schemaVersion = 1; let slug: String }
        struct Reply: Decodable { let status: String; let origin: URL? }
        let slug = address.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard Workplace.validAddress(slug) else { return .notFound }
        let (data, status) = try await perform("api/mobile/v1/workspaces/resolve", method: "POST", body: Body(slug: slug), authorized: false,
                                               to: .platform, headers: ["X-Nevora-Workspace": "1"])
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.status) {
        case (200, "ready"):
            guard let url = reply?.origin, let found = companyOrigin(url) else { throw APIError.unreadable }
            return .found(found)
        case (404, _), (400, _): return .notFound
        case (429, _): return .busy
        default: throw APIError.unavailable
        }
    }
    /// The role saved with this phone's session, if any (a hint for which home to load; the server decides).
    public var savedRole: EmployeeRole? { sessionForActiveServer?.role }
    /// Whose session this phone holds, for matching the glance snapshot. A hint only, like the role.
    public var savedEmployeeId: String? { sessionForActiveServer?.employeeId }

    // MARK: Session

    public func signIn(employeeId: String, password: String) async throws -> SignInOutcome {
        struct Body: Encodable { let employeeId: String; let password: String }
        struct Reply: Decodable { let state: String; let token: String?; let expiresAt: Date?; let employee: SignedInEmployee?; let replacementProof: String? }
        let issuer = base(.company, authorized: false)
        let (data, status) = try await perform("api/mobile/v1/auth/sign-in", method: "POST", body: Body(employeeId: employeeId, password: password), authorized: false, to: .origin(issuer))
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "signed_in"):
            guard let token = reply?.token, let expiresAt = reply?.expiresAt, let employee = reply?.employee else { throw APIError.unreadable }
            do {
                try tokens.save(StoredSession(token: token, expiresAt: expiresAt, employeeId: employee.id, role: employee.role, origin: issuer.url))
            } catch {
                // The Keychain refused the token: end the session just issued, so none is left on the server unused.
                _ = try? await perform("api/mobile/v1/auth/sign-out", method: "POST", body: Optional<String>.none, authorized: true, bearer: token, to: .origin(issuer))
                throw APIError.unavailable
            }
            return .signedIn(employee)
        case (_, "invalid"): return .invalid
        case (_, "busy"): return .busy
        case (_, "deleting"): return .deleting
        case (_, "workspace_closed"): return .workspaceClosed
        case (_, "password_setup_required"): return .passwordSetupRequired(replacementCode: reply?.replacementProof)
        case (_, "role_unsupported"): return .roleUnsupported
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Ends the server session, then always forgets the local token, so a failed request can't leave the person signed in.
    public func signOut() async {
        defer { tokens.clear() }
        guard tokens.read() != nil else { return }
        _ = try? await perform("api/mobile/v1/auth/sign-out", method: "POST", body: Optional<String>.none, authorized: true)
    }

    // MARK: Reads

    public func me() async throws -> Me { try await get("api/mobile/v1/employee/me") }
    public func ownerMe() async throws -> OwnerMe { try await get("api/mobile/v1/owner/me") }
    public func ownerToday() async throws -> OwnerToday { try await get("api/mobile/v1/owner/today") }
    public func ownerRequests() async throws -> OwnerRequests { try await get("api/mobile/v1/owner/requests") }
    public func home() async throws -> Home { try await get("api/mobile/v1/employee/home") }
    /// Who else works at the same place during one of the person's own published shifts.
    public func coworkers(shift: String) async throws -> ShiftCoworkers {
        let id = shift.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? shift
        return try await get("api/mobile/v1/employee/shifts/\(id)/coworkers")
    }
    public func schedule(week: String?) async throws -> ScheduleWeek {
        try await get("api/mobile/v1/employee/schedule/\(week ?? "current")")
    }

    public func timeOff() async throws -> TimeOffList { try await get("api/mobile/v1/employee/time-off") }

    public func shiftChanges() async throws -> ShiftChanges { try await get("api/mobile/v1/employee/shift-changes") }
    public func shiftChange(_ id: String) async throws -> ShiftChangeDetail { try await get("api/mobile/v1/employee/shift-changes/\(id)") }
    /// mode: "callout" or "swap".
    public func startShiftChange(shiftId: String, mode: String) async throws -> ShiftChangeStart {
        try await get("api/mobile/v1/employee/shifts/\(shiftId)/\(mode)")
    }

    // MARK: Writes

    public func sendShiftChange(_ command: ShiftChangeCommand) async throws -> CommandOutcome {
        try await self.command(Self.shiftChangesPath, body: command)
    }
    static let shiftChangesPath = "api/mobile/v1/employee/shift-changes"

    public func decide(_ decision: OwnerDecision) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/requests", body: decision)
    }

    /// Find cover for an approved can't-work: where the cover stands and who can take it.
    public func ownerCover(calloutId: String) async throws -> OwnerCover {
        try await get("api/mobile/v1/owner/cover/\(Self.pathSegment(calloutId))")
    }

    /// Sends "Coverage available" to the chosen people. One operation ID per tap; a retry reuses it and sends nothing twice.
    public func offerCover(calloutId: String, employeeIds: [String], operationId: UUID) async throws -> CoverOfferOutcome {
        struct Body: Encodable { let operationId: String; let employeeIds: [String] }
        struct Reply: Decodable { let state: String; let offered: [String]?; let skipped: [CoverSkip]?; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/cover/\(Self.pathSegment(calloutId))/offer", method: "POST",
                                               body: Body(operationId: operationId.uuidString.lowercased(), employeeIds: employeeIds), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .offered(offered: reply?.offered ?? [], skipped: reply?.skipped ?? [])
        case (409, "changed"): return .changed
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    // MARK: Open shifts

    /// The Owner's postings with who took each, and the locations and positions a new one can use.
    public func ownerOpenShifts() async throws -> OpenShiftBoard { try await get("api/mobile/v1/owner/open-shifts") }
    /// The shifts this person can claim, and their claims waiting for the Owner.
    public func employeeOpenShifts() async throws -> OpenShiftBoard { try await get("api/mobile/v1/employee/open-shifts") }

    public func postOpenShift(_ draft: OpenShiftDraft) async throws -> OpenShiftOutcome {
        try await openShift("owner", body: draft.body)
    }

    public func withdrawOpenShift(id: String) async throws -> OpenShiftOutcome {
        struct Body: Encodable { let kind = "withdraw"; let id: String }
        return try await openShift("owner", body: Body(id: id))
    }

    public func claimOpenShift(id: String) async throws -> OpenShiftOutcome {
        struct Body: Encodable { let kind = "claim"; let id: String }
        return try await openShift("employee", body: Body(id: id))
    }

    private func openShift<B: Encodable>(_ role: String, body: B) async throws -> OpenShiftOutcome {
        let (data, status) = try await perform("api/mobile/v1/\(role)/open-shifts", method: "POST", body: body, authorized: true)
        if let outcome = OpenShiftOutcome.read(status: status, data: data) { return outcome }
        throw Self.error(status: status, data: data)
    }

    // MARK: Help someone sign in

    /// Whether the person has a Clocker PIN, and the version a change must name.
    public func clockerPin(employeeId: String) async throws -> ClockerPinStatus {
        try await get("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/clocker-pin")
    }

    /// Sets or replaces the person's Clocker PIN. `done` means saved; the reply never carries the PIN.
    public func setClockerPin(employeeId: String, pin: String, expectedVersion: Int, operationId: UUID) async throws -> CommandOutcome {
        struct Body: Encodable { let pin: String; let expectedVersion: Int; let operationId: String }
        return try await command("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/clocker-pin",
                                 body: Body(pin: pin, expectedVersion: expectedVersion, operationId: operationId.uuidString.lowercased()))
    }

    /// A one-time reset code for someone who can't sign in. Refusals come back as `.refused`; anything else throws.
    public func issueResetCode(employeeId: String, attestation: String) async throws -> ResetCodeOutcome {
        struct Body: Encodable { let attestation: String }
        struct Reply: Decodable { let state: String; let code: String?; let expiresAt: Date?; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/recovery", method: "POST",
                                               body: Body(attestation: attestation), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"):
            guard let code = reply?.code, let expiresAt = reply?.expiresAt else { throw APIError.unreadable }
            return .issued(ResetCode(employeeId: employeeId, code: code, expiresAt: expiresAt, link: resetLink(code)))
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        default: throw Self.error(status: status, data: data)
        }
    }

    /// The company's reset page with the code in the fragment, which never reaches a server: the same link the web hands over.
    func resetLink(_ code: String) -> URL? {
        var components = URLComponents(url: base(.company, authorized: true).url, resolvingAgainstBaseURL: false)
        components?.path = "/reset-access"
        components?.fragment = "proof=\(code)"
        return components?.url
    }

    // MARK: Owner timecards

    /// One Monday–Sunday week of timecards; nil is this week in the company's time zone.
    public func ownerTimecards(week: String?) async throws -> OwnerTimecardWeek {
        try await get(week.map { "api/mobile/v1/owner/timecards/weeks/\(Self.pathSegment($0))" } ?? "api/mobile/v1/owner/timecards")
    }

    public func ownerTimecardSummary(week: String) async throws -> OwnerTimecardSummary {
        do {
            return try await get("api/mobile/v1/owner/timecards/summary/\(Self.pathSegment(week))")
        } catch APIError.notFound {
            let cards = try await ownerTimecards(week: week)
            return OwnerTimecardSummary(week: cards.week, ready: cards.clean.count,
                                        recordedMinutes: cards.clean.reduce(0) { $0 + $1.recordedMinutes })
        }
    }

    /// Approves one person's week, bound to the revision and source the Owner looked at. One operation ID per tap.
    public func approveTimecard(_ person: OwnerTimecardWeek.Person, weekStart: String, operationId: UUID) async throws -> CommandOutcome {
        struct Body: Encodable { let operationId: String; let employeeId: String; let weekStart: String; let expectedRevision: Int; let expectedSourceHash: String }
        return try await command("api/mobile/v1/owner/timecards/approve", body: Body(operationId: operationId.uuidString.lowercased(), employeeId: person.employeeId,
                                                                                   weekStart: weekStart, expectedRevision: person.revision, expectedSourceHash: person.sourceHash))
    }

    /// "Fix time"; `done` carries the request's ID. `waitsForReview` is false when the server saved it approved (the
    /// Owner's own time) and true when someone else reviews it.
    public func fixTime(_ fix: OwnerTimeFixDraft) async throws -> (outcome: CommandOutcome, waitsForReview: Bool) {
        struct Reply: Decodable { let waitsForReview: Bool? }
        let (data, status) = try await perform("api/mobile/v1/owner/timecards/fix", method: "POST", body: fix, authorized: true)
        let outcome = try Self.outcome(status: status, data: data)
        return (outcome, (try? JSONDecoder.nevora.decode(Reply.self, from: data))?.waitsForReview ?? true)
    }

    /// The open punch to close, with the authority the close sends back. `notFound`/`denied` when it isn't the Owner's to close.
    public func punchCloseContext(entryId: String) async throws -> PunchCloseContext {
        try await get("api/mobile/v1/owner/timecards/entries/\(Self.pathSegment(entryId))/close")
    }

    /// Adds the clock-out. `done(id:)` carries the operation ID; resend the same draft with a fresh authority on unknown.
    public func closePunch(_ draft: PunchCloseDraft, authority: String) async throws -> CommandOutcome {
        let (data, status) = try await perform("api/mobile/v1/owner/timecards/entries/\(Self.pathSegment(draft.timeEntryId))/close", method: "POST",
                                               body: draft, authorized: true, headers: ["x-nevora-management-close-authority": authority])
        if status == 200, (try? JSONDecoder.nevora.decode(CommandReply.self, from: data))?.state == "closed" { return .done(id: draft.operationId) }
        return try Self.outcome(status: status, data: data)
    }

    /// The Owner's own time off, in the Employee list's shape.
    public func ownTimeOff() async throws -> TimeOffList { try await get("api/mobile/v1/owner/requests/own-time-off") }

    /// Saves the Owner's own time off; `done` means it's saved approved.
    public func requestOwnTimeOff(_ draft: TimeOffDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/requests/own-time-off", body: OwnTimeOffDraft(draft))
    }

    /// Clocker check requests, newest first; pass `nextCursor` for older ones.
    public func clockerRecovery(after cursor: String? = nil) async throws -> ClockerRecoveryPage {
        try await get(cursor.map { "api/mobile/v1/owner/clocker-recovery/older/\(Self.pathSegment($0))" } ?? "api/mobile/v1/owner/clocker-recovery")
    }

    /// Offline punches NEVORA held for the Owner to check, newest first (at most 100).
    public func offlinePunchReview() async throws -> OfflinePunchReview {
        try await get("api/mobile/v1/owner/clocker-recovery/offline")
    }

    /// What a Clocker's ledger recorded for one command.
    public func clockerRecoveryReview(commandId: String) async throws -> ClockerRecoveryReview {
        try await get("api/mobile/v1/owner/clocker-recovery/\(Self.pathSegment(commandId))")
    }

    /// Decided time off and shift changes, newest first. Read only.
    public func ownerHistory() async throws -> OwnerHistory {
        try await get("api/mobile/v1/owner/history")
    }

    /// Team availability for a week (a Monday), or the default week the web shows.
    public func ownerAvailability(week: String?) async throws -> OwnerAvailabilityWeek {
        try await get(week.map { "api/mobile/v1/owner/availability/weeks/\(Self.pathSegment($0))" } ?? "api/mobile/v1/owner/availability")
    }

    /// Sets or clears a week's availability deadline. `changed(time_zone)`: the workplace's zone moved; reload.
    public func setAvailabilityDeadline(_ draft: AvailabilityDeadlineDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/availability/deadline", body: draft)
    }

    /// One person's time-off balances and ledger.
    public func timeOffBalance(employeeId: String) async throws -> OwnerTimeOffBalance {
        try await get("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/time-off")
    }

    /// Adds or removes time from one balance. `done(id:)` carries the ledger entry; resend the same draft on unknown.
    public func adjustTimeOff(_ draft: TimeOffAdjustmentDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/team/\(Self.pathSegment(draft.employeeId))/time-off/adjust", body: draft)
    }

    /// The web's Reports CSV for the period, as bytes for a file. Failures come back as JSON and throw.
    public func hoursExport(_ request: HoursExportRequest) async throws -> Data {
        let path = "api/mobile/v1/owner/hours-export/\(Self.pathSegment(request.startDate))/\(Self.pathSegment(request.endDate))/\(request.language.rawValue)"
        let (data, status) = try await perform(path, method: "GET", body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        return data
    }

    public func requestTimeOff(_ draft: TimeOffDraft) async throws -> CommandOutcome {
        try await command(Self.timeOffPath, body: draft)
    }
    static let timeOffPath = "api/mobile/v1/employee/time-off"

    public func withdrawTimeOff(_ requestId: String) async throws -> CommandOutcome {
        struct Empty: Encodable {}
        return try await command("api/mobile/v1/employee/time-off/\(requestId)/withdraw", body: Empty())
    }

    /// Confirm the exact published revision shown for a week.
    public func confirmWeek(_ weekStart: String, revision: String, operationId: UUID) async throws -> CommandOutcome {
        struct Body: Encodable { let revision: String; let operationId: String }
        return try await command("api/mobile/v1/employee/schedule/\(weekStart)/confirm", body: Body(revision: revision, operationId: operationId.uuidString.lowercased()))
    }

    /// Posts a write that carries its own operation ID. Each tap makes one ID and every retry reuses it, so the server's
    /// operation ledger replays the first result rather than running the command twice.
    public func command<B: Encodable>(_ path: String, method: String = "POST", body: B) async throws -> CommandOutcome {
        let (data, status) = try await perform(path, method: method, body: body, authorized: true)
        return try Self.outcome(status: status, data: data)
    }

    static func outcome(status: Int, data: Data) throws -> CommandOutcome {
        let reply = try? JSONDecoder.nevora.decode(CommandReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .done(id: reply?.id)
        case (409, "changed"): return .changed(reason: reply?.reason ?? "")
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    // MARK: Time and availability

    public func hoursNow() async throws -> HoursNow { try await get("api/mobile/v1/employee/hours") }
    public func hoursWeek(_ monday: String) async throws -> HoursWeek { try await get("api/mobile/v1/employee/hours/weeks/\(monday)") }
    public func corrections() async throws -> Corrections { try await get("api/mobile/v1/employee/hours/corrections") }

    /// A time fix, checked against the basis the person saw. The draft's operation ID makes a retry replay, not repeat.
    public func requestCorrection(_ draft: CorrectionDraft, basis: String) async throws -> CommandOutcome {
        try await command(Self.correctionsPath, body: CorrectionBody(basis: basis, command: draft))
    }
    static let correctionsPath = "api/mobile/v1/employee/hours/corrections"
    struct CorrectionBody: Encodable { let basis: String; let command: CorrectionDraft }

    /// Sends a request kept on the phone exactly as it was first sent: the same path, bytes and operation ID, so the
    /// server replays the first result if the first try got through.
    func resend(_ path: String, body: Data) async throws -> CommandOutcome {
        struct NoBody: Encodable {}
        let (data, status) = try await perform(path, method: "POST", body: nil as NoBody?, rawBody: body, authorized: true)
        return try Self.outcome(status: status, data: data)
    }

    /// "normal" for the usual week, or a Monday.
    public func availability(_ selection: String) async throws -> Availability { try await get("api/mobile/v1/employee/availability/\(selection)") }

    /// Replaces the hours for that selection. Saving the same hours again is harmless, so a retry needs no operation ID.
    public func saveAvailability(_ selection: String, basis: String, windows: [AvailabilityWindow], confirmEmpty: Bool) async throws -> CommandOutcome {
        struct Body: Encodable { let basis: String; let windows: [AvailabilityWindow]; let confirmEmpty: Bool }
        return try await command("api/mobile/v1/employee/availability/\(selection)", body: Body(basis: basis, windows: windows, confirmEmpty: confirmEmpty))
    }

    // MARK: Inbox

    /// The person's notifications, newest first (at most 25), with the unread count.
    public func inbox(owner: Bool) async throws -> Inbox { try await get("api/mobile/v1/\(owner ? "owner" : "employee")/notifications") }

    /// Opens one item: where it leads, or `gone` when it expired or its source is no longer visible. Owners' items turn
    /// read here; Employees' turn read on the screen behind them, as on the web.
    public func openNotification(_ id: String, owner: Bool) async throws -> InboxOpenOutcome {
        struct Body: Encodable { let operation = "open"; let id: String }
        let (data, status) = try await perform("api/mobile/v1/\(owner ? "owner" : "employee")/notifications", method: "POST", body: Body(id: id), authorized: true)
        if status == 200 || status == 404, let outcome = (try? JSONDecoder.nevora.decode(InboxOpenReply.self, from: data))?.outcome { return outcome }
        throw Self.error(status: status, data: data)
    }

    // MARK: Account

    /// Asks for a recovery email. The server answers the same way whether or not the details match an account.
    public func requestRecovery(employeeId: String, email: String) async throws {
        struct Body: Encodable { let employeeId: String; let email: String }
        let (data, status) = try await perform("api/mobile/v1/auth/recovery", method: "POST", body: Body(employeeId: employeeId, email: email), authorized: false)
        guard status == 202 else { throw Self.error(status: status, data: data) }
    }

    /// Sets a new password with the code from the recovery email. Every session ends, this phone's included.
    public func resetPassword(code: String, password: String, company: BackendOrigin? = nil) async throws -> ResetOutcome {
        struct Body: Encodable { let proof: String; let password: String }
        struct Reply: Decodable { let state: String; let passwordReason: String? }
        let target: Target
        if let company {
            guard let issuer = accountCompanyOrigin(company.url) else { return .invalid(passwordReason: nil) }
            target = .origin(issuer)
        } else {
            target = .company
        }
        let (data, status) = try await perform("api/mobile/v1/auth/reset", method: "POST", body: Body(proof: code, password: password), authorized: false, to: target)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "reset"):
            tokens.clear()
            if usesWorkplaces, case .origin(let issuer) = target { setWorkplace(issuer) }
            return .reset
        case (400, "invalid"): return .invalid(passwordReason: reply?.passwordReason)
        case (503, _): return .unavailable
        default: throw Self.error(status: status, data: data)
        }
    }

    public func deletionStatus() async throws -> DeletionStatus { try await get("api/mobile/v1/account/deletion") }

    /// Delete my account with the password again. On success the server has already ended every session.
    public func requestDeletion(password: String) async throws -> DeletionOutcome {
        struct Body: Encodable { let password: String }
        return try await deletion("api/mobile/v1/account/deletion", body: Body(password: password), authorized: true)
    }

    /// After a lost reply, with the session gone: the person's open request, if the password matches.
    public func checkDeletion(employeeId: String, password: String) async throws -> DeletionOutcome? {
        struct Body: Encodable { let employeeId: String; let password: String }
        do { return try await deletion("api/mobile/v1/account/deletion/check", body: Body(employeeId: employeeId, password: password), authorized: false) }
        catch APIError.notFound { return nil }
    }

    /// Forgets this phone's token without calling the server (the server already ended the session).
    public func forgetSession() { tokens.clear() }

    /// A public policy. Sent without the session, like the web page: the sign-in screen opens these too.
    public func legal(_ slug: LegalDocument.Slug) async throws -> LegalDocument {
        struct Reply: Decodable { let document: LegalDocument }
        let (data, status) = try await perform("api/mobile/v1/legal/\(slug.rawValue)", method: "GET", body: Optional<String>.none, authorized: false, to: .platform)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(Reply.self, from: data).document } catch { throw APIError.unreadable }
    }

    private func deletion<B: Encodable>(_ path: String, body: B, authorized: Bool) async throws -> DeletionOutcome {
        let (data, status) = try await perform(path, method: "POST", body: body, authorized: authorized)
        let reply = try? JSONDecoder.nevora.decode(DeletionReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "received"):
            guard let request = reply?.request else { throw APIError.unreadable }
            return .received(request)
        case (422, "wrong_password"): return .wrongPassword
        case (429, "busy"): return .busy
        case (409, "unavailable"): return .unavailable(reason: reply?.reason)
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    // MARK: Plumbing

    public func get<T: Decodable>(_ path: String, query: [URLQueryItem] = []) async throws -> T {
        let (data, status) = try await perform(path, method: "GET", body: Optional<String>.none, authorized: true, query: query)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(T.self, from: data) } catch { throw APIError.unreadable }
    }

    public func send<T: Decodable, B: Encodable>(_ path: String, method: String = "POST", body: B) async throws -> (T, Int) {
        let (data, status) = try await perform(path, method: method, body: body, authorized: true)
        if status == 401 || status == 402 || status == 403 || status == 503 || status == 400 || status == 404, (try? JSONDecoder.nevora.decode(T.self, from: data)) == nil {
            throw Self.error(status: status, data: data)
        }
        do { return (try JSONDecoder.nevora.decode(T.self, from: data), status) } catch { throw Self.error(status: status, data: data) }
    }

    /// The origin a request goes to. A signed-in request goes back to the company that issued the session.
    func base(_ target: Target, authorized: Bool) -> BackendOrigin {
        switch target {
        case .origin(let origin): return origin
        case .platform: return origin
        case .company:
            guard usesWorkplaces else { return origin }
            if authorized, let issuer = tokens.read()?.origin, let company = companyOrigin(issuer) { return company }
            return workplace ?? origin
        }
    }

    func perform<B: Encodable>(_ path: String, method: String, body: B?, rawBody: Data? = nil, authorized: Bool, bearer: String? = nil,
                               to target: Target = .company, headers: [String: String] = [:], query: [URLQueryItem] = []) async throws -> (Data, Int) {
        var url = base(target, authorized: authorized).endpoint(path)
        if !query.isEmpty { url.append(queryItems: query) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        if authorized {
            guard let token = bearer ?? sessionForActiveServer?.token else { throw APIError.sessionEnded }
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder.nevora.encode(body)
        } else if let rawBody {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = rawBody
        }
        let data: Data, response: HTTPURLResponse
        do { (data, response) = try await transport.send(request) } catch {
            // A cancelled request (the screen went away, a newer pull replaced it) isn't the phone being offline.
            if error is CancellationError || (error as? URLError)?.code == .cancelled || Task.isCancelled { throw CancellationError() }
            throw APIError.offline
        }
        if authorized, bearer == nil, response.statusCode == 401 { tokens.clear() }
        return (data, response.statusCode)
    }

    static func error(status: Int, data: Data) -> APIError {
        struct Failure: Decodable { let state: String; let access: WorkspaceAccess? }
        let failure = try? JSONDecoder.nevora.decode(Failure.self, from: data)
        let state = failure?.state
        switch (status, state) {
        case (402, _): return .workspacePaused(failure?.access ?? WorkspaceAccess(state: .paused))
        case (503, "billing_unavailable"): return .billingUnavailable
        case (401, _): return .sessionEnded
        case (403, "role_unsupported"): return .roleUnsupported
        case (403, _): return .denied
        case (400, _), (409, "invalid"), (415, _): return .invalid
        case (404, _): return .notFound
        default: return .unavailable
        }
    }
}
