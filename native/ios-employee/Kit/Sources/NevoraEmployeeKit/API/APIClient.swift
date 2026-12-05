import Foundation

struct CommandReply: Decodable { let state: String; let id: String?; let reason: String? }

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

/// Native Employee API v1 client. It never decides permissions: every rule comes back from the server as a status.
public actor APIClient {
    public let origin: BackendOrigin
    let transport: HTTPTransport
    let tokens: TokenStore
    let userAgent: String

    public init(origin: BackendOrigin, transport: HTTPTransport = URLSessionTransport(), tokens: TokenStore, appVersion: String) {
        self.origin = origin
        self.transport = transport
        self.tokens = tokens
        self.userAgent = "NEVORA-Employee-iOS/\(appVersion)"
    }

    public var hasSession: Bool { tokens.read() != nil }

    // MARK: Session

    public func signIn(employeeId: String, password: String) async throws -> SignInOutcome {
        struct Body: Encodable { let employeeId: String; let password: String }
        struct Reply: Decodable { let state: String; let token: String?; let expiresAt: Date?; let employee: SignedInEmployee? }
        let (data, status) = try await perform("api/mobile/v1/auth/sign-in", method: "POST", body: Body(employeeId: employeeId, password: password), authorized: false)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "signed_in"):
            guard let token = reply?.token, let expiresAt = reply?.expiresAt, let employee = reply?.employee else { throw APIError.unreadable }
            do {
                try tokens.save(StoredSession(token: token, expiresAt: expiresAt, employeeId: employee.id))
            } catch {
                // The Keychain refused the token: end the session just issued, so none is left on the server unused.
                _ = try? await perform("api/mobile/v1/auth/sign-out", method: "POST", body: Optional<String>.none, authorized: true, bearer: token)
                throw APIError.unavailable
            }
            return .signedIn(employee)
        case (_, "invalid"): return .invalid
        case (_, "busy"): return .busy
        case (_, "deleting"): return .deleting
        case (_, "password_setup_required"): return .passwordSetupRequired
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
    public func home() async throws -> Home { try await get("api/mobile/v1/employee/home") }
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
        try await self.command("api/mobile/v1/employee/shift-changes", body: command)
    }

    public func requestTimeOff(_ draft: TimeOffDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/employee/time-off", body: draft)
    }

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
        let reply = try? JSONDecoder.nevora.decode(CommandReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .done(id: reply?.id)
        case (409, "changed"): return .changed(reason: reply?.reason ?? "")
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    // MARK: Plumbing

    public func get<T: Decodable>(_ path: String) async throws -> T {
        let (data, status) = try await perform(path, method: "GET", body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(T.self, from: data) } catch { throw APIError.unreadable }
    }

    public func send<T: Decodable, B: Encodable>(_ path: String, method: String = "POST", body: B) async throws -> (T, Int) {
        let (data, status) = try await perform(path, method: method, body: body, authorized: true)
        if status == 401 || status == 403 || status == 503 || status == 400 || status == 404, (try? JSONDecoder.nevora.decode(T.self, from: data)) == nil {
            throw Self.error(status: status, data: data)
        }
        do { return (try JSONDecoder.nevora.decode(T.self, from: data), status) } catch { throw Self.error(status: status, data: data) }
    }

    func perform<B: Encodable>(_ path: String, method: String, body: B?, authorized: Bool, bearer: String? = nil) async throws -> (Data, Int) {
        var request = URLRequest(url: origin.endpoint(path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        if authorized {
            guard let token = bearer ?? tokens.read()?.token else { throw APIError.sessionEnded }
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder.nevora.encode(body)
        }
        let data: Data, response: HTTPURLResponse
        do { (data, response) = try await transport.send(request) } catch { throw APIError.offline }
        if authorized, bearer == nil, response.statusCode == 401 { tokens.clear() }
        return (data, response.statusCode)
    }

    static func error(status: Int, data: Data) -> APIError {
        struct Failure: Decodable { let state: String }
        let state = (try? JSONDecoder.nevora.decode(Failure.self, from: data))?.state
        switch (status, state) {
        case (401, _): return .sessionEnded
        case (403, "role_unsupported"): return .roleUnsupported
        case (403, _): return .denied
        case (400, _), (409, "invalid"), (415, _): return .invalid
        case (404, _): return .notFound
        default: return .unavailable
        }
    }
}
