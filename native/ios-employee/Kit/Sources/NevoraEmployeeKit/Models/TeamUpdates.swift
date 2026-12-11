import Foundation
import Observation

/// Team updates (Codex contract "Updates", Dec 8, 2026, §5): `/api/mobile/v1/{owner|employee}/updates/…`. The Owner
/// writes one short update to a location or to everyone and sees who confirmed it; an Employee reads it and taps
/// "Got it". The routes answer in the web's own shapes (no apiVersion), and the server keeps every rule: who may write,
/// who receives, the frozen audience, and the D04 hold, which turns the company's Updates switch off. Off answers 404
/// `module_off`, so the screens say "turned off" instead of failing.
public struct TeamUpdate: Decodable, Equatable, Sendable, Identifiable {
    public enum Confirmation: String, Decodable, Sendable {
        case none = "NONE", optional = "OPTIONAL", required = "REQUIRED"
        case unknown
        public init(from decoder: Decoder) throws {
            self = Confirmation(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
        }
    }

    /// Who it went to, as the Owner reads it.
    public enum Audience: Equatable, Sendable {
        case everyone
        case location(id: String)
        /// A day's team or one shift, written on the web.
        case other
    }

    public struct Recipient: Decodable, Equatable, Sendable, Identifiable {
        public let employeeId: String
        public let name: String
        public let confirmedAt: Date?
        public var id: String { employeeId }

        enum CodingKeys: String, CodingKey { case employeeId, name, acknowledgedAt }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            employeeId = try c.decode(String.self, forKey: .employeeId)
            name = try c.decode(String.self, forKey: .name)
            confirmedAt = try c.decodeIfPresent(String.self, forKey: .acknowledgedAt).flatMap(UpdateTime.parse)
        }
        public init(employeeId: String, name: String, confirmedAt: Date?) {
            self.employeeId = employeeId; self.name = name; self.confirmedAt = confirmedAt
        }
    }

    public let id: String
    public let revisionId: String
    public let contentHash: String
    public let title: String
    public let body: String
    public let publishedAt: Date?
    public let confirmation: Confirmation
    /// When this person confirmed this version; nil while it still asks.
    public let confirmedAt: Date?
    /// When this person marked this version read (updates that don't require Got it); nil while unread.
    public let readAt: Date?
    /// Who it went to and who confirmed. Only the Owner's read carries it.
    public let recipients: [Recipient]?
    public let audience: Audience?
    /// The session-bound key a confirmation names.
    public let authority: String

    enum CodingKeys: String, CodingKey {
        case id, revisionId, contentHash, title, body, publishedAt, acknowledgement, ownAcknowledgedAt, ownReadAt, management, authority
    }
    struct Management: Decodable {
        struct Draft: Decodable { struct Scope: Decodable { let kind: String; let locationId: String? }; let scope: Scope }
        let draft: Draft?
        let recipients: [Recipient]?
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        revisionId = try c.decode(String.self, forKey: .revisionId)
        contentHash = try c.decode(String.self, forKey: .contentHash)
        title = try c.decode(String.self, forKey: .title)
        body = try c.decode(String.self, forKey: .body)
        publishedAt = try c.decodeIfPresent(String.self, forKey: .publishedAt).flatMap(UpdateTime.parse)
        confirmation = try c.decodeIfPresent(Confirmation.self, forKey: .acknowledgement) ?? .unknown
        confirmedAt = try c.decodeIfPresent(String.self, forKey: .ownAcknowledgedAt).flatMap(UpdateTime.parse)
        readAt = try c.decodeIfPresent(String.self, forKey: .ownReadAt).flatMap(UpdateTime.parse)
        authority = try c.decodeIfPresent(String.self, forKey: .authority) ?? ""
        let management = try c.decodeIfPresent(Management.self, forKey: .management)
        recipients = management?.recipients
        switch (management?.draft?.scope.kind, management?.draft?.scope.locationId) {
        case ("COMPANY"?, _): audience = .everyone
        case ("LOCATION"?, let location?): audience = .location(id: location)
        case (nil, _): audience = nil
        default: audience = .other
        }
    }

    public init(id: String, revisionId: String = "rev", contentHash: String = String(repeating: "a", count: 64), title: String, body: String,
                publishedAt: Date? = nil, confirmation: Confirmation = .required, confirmedAt: Date? = nil, readAt: Date? = nil,
                recipients: [Recipient]? = nil, audience: Audience? = nil, authority: String = String(repeating: "b", count: 64)) {
        self.id = id; self.revisionId = revisionId; self.contentHash = contentHash; self.title = title; self.body = body
        self.publishedAt = publishedAt; self.confirmation = confirmation; self.confirmedAt = confirmedAt; self.readAt = readAt
        self.recipients = recipients
        self.audience = audience; self.authority = authority
    }

    /// The Employee still has to tap "Got it".
    public var needsConfirmation: Bool { confirmation == .required && confirmedAt == nil }
    /// Shown to the person but not recorded as read yet. Only updates that don't require Got it are marked read by
    /// being seen; a required one stays waiting until Got it (the server refuses a read receipt for it).
    public var needsRead: Bool { (confirmation == .none || confirmation == .optional) && confirmedAt == nil && readAt == nil }
    /// "Got it" is offered: asked for, or welcome, and not given yet.
    public var canConfirm: Bool { (confirmation == .required || confirmation == .optional) && confirmedAt == nil }
    /// The Owner's tally: how many confirmed out of how many it went to.
    public var confirmedCount: Int { recipients?.filter { $0.confirmedAt != nil }.count ?? 0 }
    public var recipientCount: Int { recipients?.count ?? 0 }
}

/// The list as the server observed it. `complete` false means some item couldn't be checked, so the list may be short.
public struct TeamUpdateList: Equatable, Sendable {
    public let updates: [TeamUpdate]
    public let complete: Bool
    public let timeZone: String?
    public let authority: String
    public init(updates: [TeamUpdate], complete: Bool = true, timeZone: String? = nil, authority: String = String(repeating: "b", count: 64)) {
        self.updates = updates; self.complete = complete; self.timeZone = timeZone; self.authority = authority
    }

    /// Waiting on this person first, then newest first.
    public var ordered: [TeamUpdate] {
        updates.sorted { a, b in
            if a.needsConfirmation != b.needsConfirmation { return a.needsConfirmation }
            return (a.publishedAt ?? .distantPast) > (b.publishedAt ?? .distantPast)
        }
    }
    public var waitingCount: Int { updates.filter(\.needsConfirmation).count }
}

struct TeamUpdateListReply: Decodable {
    let state: String
    let items: [LossyUpdate]?
    let timeZone: String?
    let authority: String?

    var list: TeamUpdateList? {
        guard state == "complete" || state == "partial" else { return nil }
        let read = items ?? []
        let updates = read.compactMap(\.value)
        return TeamUpdateList(updates: updates, complete: state == "complete" && updates.count == read.count, timeZone: timeZone,
                              authority: authority ?? "")
    }
}

/// One update the app can't read is dropped rather than losing the whole list.
struct LossyUpdate: Decodable {
    let value: TeamUpdate?
    init(from decoder: Decoder) throws { value = try? TeamUpdate(from: decoder) }
}

/// The places an Owner can write to, from GET /owner/updates/context.
public struct TeamUpdateContext: Decodable, Equatable, Sendable {
    public struct Place: Decodable, Equatable, Sendable, Identifiable, Hashable {
        public let id: String
        public let label: String
        public init(id: String, label: String) { self.id = id; self.label = label }
    }
    public let locations: [Place]
    public let authority: String
    public init(locations: [Place], authority: String = String(repeating: "b", count: 64)) { self.locations = locations; self.authority = authority }
}

/// A new update. Its operation ID is made once, when the form opens, so a retry after a lost answer never sends it twice.
public struct TeamUpdateDraft: Equatable, Sendable {
    public enum Audience: Hashable, Sendable { case everyone, location(String) }
    public let operationId: UUID
    public var audience: Audience
    public var title: String
    public var body: String
    /// Ask each person to tap "Got it".
    public var askToConfirm: Bool

    public init(operationId: UUID = UUID(), audience: Audience = .everyone, title: String = "", body: String = "", askToConfirm: Bool = true) {
        self.operationId = operationId; self.audience = audience; self.title = title; self.body = body; self.askToConfirm = askToConfirm
    }

    public static let titleLimit = 120
    public static let bodyLimit = 2000

    var trimmedTitle: String { title.replacingOccurrences(of: "\r\n", with: "\n").trimmingCharacters(in: .whitespacesAndNewlines) }
    var trimmedBody: String { body.replacingOccurrences(of: "\r\n", with: "\n").trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Ready to preview: a one-line title and a message, each within the web's limits (counted in characters, as the
    /// server counts code points; the server has the final say).
    public var isComplete: Bool {
        let title = trimmedTitle, body = trimmedBody
        return !title.isEmpty && !body.isEmpty && !title.contains("\n") && title.unicodeScalars.count <= Self.titleLimit
            && body.unicodeScalars.count <= Self.bodyLimit
    }

    /// The web's draft, exactly six keys. `expiresAt` is sent as null, never left out.
    struct Body: Encodable, Equatable {
        struct Scope: Encodable, Equatable {
            let kind: String
            let locationId: String?
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(kind, forKey: .kind)
                if let locationId { try c.encode(locationId, forKey: .locationId) }
            }
            enum CodingKeys: String, CodingKey { case kind, locationId }
        }
        let type = "OPERATIONAL_UPDATE"
        let scope: Scope
        let title: String
        let body: String
        let acknowledgement: String
        enum CodingKeys: String, CodingKey { case type, scope, title, body, acknowledgement, expiresAt }
        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(type, forKey: .type)
            try c.encode(scope, forKey: .scope)
            try c.encode(title, forKey: .title)
            try c.encode(body, forKey: .body)
            try c.encode(acknowledgement, forKey: .acknowledgement)
            try c.encodeNil(forKey: .expiresAt)
        }
    }

    var wire: Body {
        let scope: Body.Scope = switch audience {
        case .everyone: Body.Scope(kind: "COMPANY", locationId: nil)
        case .location(let id): Body.Scope(kind: "LOCATION", locationId: id)
        }
        return Body(scope: scope, title: trimmedTitle, body: trimmedBody, acknowledgement: askToConfirm ? "REQUIRED" : "NONE")
    }
}

/// What the audience check found: how many people it would reach now. The fingerprint pins that audience; if the team
/// changes before Send, the server answers `changed` and the Owner checks again.
public struct TeamUpdatePreview: Equatable, Sendable {
    public let count: Int
    let fingerprint: String
    let authority: String
    public init(count: Int, fingerprint: String = String(repeating: "c", count: 64), authority: String = String(repeating: "b", count: 64)) {
        self.count = count; self.fingerprint = fingerprint; self.authority = authority
    }
}

public enum TeamUpdatePreviewOutcome: Equatable, Sendable {
    case ready(TeamUpdatePreview)
    /// The server refused this draft or audience (not an Owner of that place any more, or a text it won't take).
    case refused
}

/// The answer to Send or "Got it".
public enum TeamUpdateOutcome: Equatable, Sendable {
    case done
    /// The team or the update changed since this screen read it: check again.
    case changed
    /// Not allowed now (the person left the audience, the update was withdrawn, or access changed).
    case refused
    /// The server couldn't confirm the result. Sending the same operation again is safe.
    case unknown

    static func read(status: Int, data: Data) -> TeamUpdateOutcome? {
        struct Reply: Decodable { let status: String?; let state: String?; let reason: String? }
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { return nil }
        switch (status, reply.status) {
        case (200, "committed"): return .done
        case (409, "conflict"): return .changed
        case (403, "blocked"): return .refused
        case (503, "outcome_unknown"), (202, _): return .unknown
        default: return nil
        }
    }
}

/// Times in this contract come as ISO 8601 or as PostgreSQL's text ("2026-12-10 13:05:00.123+00").
enum UpdateTime {
    static func parse(_ text: String) -> Date? {
        if let date = ISO8601DateFormatter.fractional.date(from: text) ?? ISO8601DateFormatter.plain.date(from: text) { return date }
        var normalized = text.replacingOccurrences(of: " ", with: "T")
        // "+00" → "+00:00"; "+05:30" stays.
        if let sign = normalized.lastIndex(where: { $0 == "+" || $0 == "-" }), normalized.distance(from: sign, to: normalized.endIndex) == 3,
           normalized.contains("T") {
            normalized += ":00"
        }
        // PostgreSQL gives up to 6 fractional digits; ISO8601DateFormatter reads 3.
        if let dot = normalized.firstIndex(of: "."), let end = normalized[dot...].firstIndex(where: { $0 == "+" || $0 == "-" || $0 == "Z" }) {
            let digits = normalized[normalized.index(after: dot)..<end]
            if digits.count > 3 { normalized.replaceSubrange(normalized.index(dot, offsetBy: 4)..<end, with: "") }
        }
        return ISO8601DateFormatter.fractional.date(from: normalized) ?? ISO8601DateFormatter.plain.date(from: normalized)
    }
}

// MARK: API

extension APIClient {
    static func updatesPath(_ owner: Bool, _ tail: String) -> String { "api/mobile/v1/\(owner ? "owner" : "employee")/updates/\(tail)" }

    /// The updates this person can see: an Employee's own, or every current one the Owner can manage with who confirmed.
    /// Throws `.notFound` when Updates are turned off for the company (or the server doesn't have them yet).
    public func teamUpdates(owner: Bool) async throws -> TeamUpdateList {
        let (data, status) = try await perform(Self.updatesPath(owner, "list"), method: "GET", body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.updatesError(status: status, data: data) }
        guard let list = (try? JSONDecoder.nevora.decode(TeamUpdateListReply.self, from: data))?.list else { throw APIError.unreadable }
        return list
    }

    /// One update, read fresh (the Owner's detail). Nil when it was withdrawn or expired.
    public func teamUpdate(owner: Bool, id: String) async throws -> TeamUpdate? {
        let (data, status) = try await perform(Self.updatesPath(owner, "read/\(Self.pathSegment(id))"), method: "GET",
                                               body: Optional<String>.none, authorized: true)
        if status == 410 { return nil }
        guard status == 200 else { throw Self.updatesError(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(TeamUpdate.self, from: data) } catch { throw APIError.unreadable }
    }

    public func teamUpdateContext() async throws -> TeamUpdateContext {
        let (data, status) = try await perform(Self.updatesPath(true, "context"), method: "GET", body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.updatesError(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(TeamUpdateContext.self, from: data) } catch { throw APIError.unreadable }
    }

    public func previewTeamUpdate(_ draft: TeamUpdateDraft) async throws -> TeamUpdatePreviewOutcome {
        struct Reply: Decodable { let state: String; let count: Int?; let fingerprint: String?; let authority: String? }
        let (data, status) = try await perform(Self.updatesPath(true, "preview"), method: "POST", body: draft.wire, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "ready"):
            guard let count = reply?.count, let fingerprint = reply?.fingerprint, let authority = reply?.authority else { throw APIError.unreadable }
            return .ready(TeamUpdatePreview(count: count, fingerprint: fingerprint, authority: authority))
        case (403, "blocked"), (400, "invalid"): return .refused
        default: throw Self.updatesError(status: status, data: data)
        }
    }

    public func sendTeamUpdate(_ draft: TeamUpdateDraft, preview: TeamUpdatePreview) async throws -> TeamUpdateOutcome {
        struct Body: Encodable {
            let kind = "PUBLISH"
            let operationId: String
            let authority: String
            let draft: TeamUpdateDraft.Body
            let audienceFingerprint: String
        }
        let body = Body(operationId: draft.operationId.uuidString.lowercased(), authority: preview.authority, draft: draft.wire,
                        audienceFingerprint: preview.fingerprint)
        return try await updateCommand(owner: true, body: body)
    }

    /// "Got it" for this version of the update.
    public func confirmTeamUpdate(_ update: TeamUpdate, operationId: UUID) async throws -> TeamUpdateOutcome {
        struct Body: Encodable {
            let kind = "ACKNOWLEDGE"
            let operationId: String
            let authority: String
            let communicationId: String
            let expectedRevisionId: String
            let contentHash: String
        }
        let body = Body(operationId: operationId.uuidString.lowercased(), authority: update.authority, communicationId: update.id,
                        expectedRevisionId: update.revisionId, contentHash: update.contentHash)
        return try await updateCommand(owner: false, body: body)
    }

    /// Records that the person read this version (the web's "Mark as read"). Only for updates that don't require Got it.
    public func markTeamUpdateRead(_ update: TeamUpdate, operationId: UUID) async throws -> TeamUpdateOutcome {
        struct Ref: Encodable { let kind = "COMMUNICATION"; let id: String; let version: String }
        struct Body: Encodable { let kind = "MARK_READ"; let operationId: String; let authority: String; let ref: Ref }
        let body = Body(operationId: operationId.uuidString.lowercased(), authority: update.authority,
                        ref: Ref(id: update.id, version: update.revisionId))
        return try await updateCommand(owner: false, body: body)
    }

    /// After an unknown answer: did that operation commit? `.done` when it did, `.unknown` when the server has no record
    /// of it (sending the same body again is then safe).
    public func teamUpdateOperation(owner: Bool, operationId: UUID) async throws -> TeamUpdateOutcome {
        let (data, status) = try await perform(Self.updatesPath(owner, "operation/\(operationId.uuidString.lowercased())"), method: "GET",
                                               body: Optional<String>.none, authorized: true)
        if status == 503 { return .unknown }
        if let outcome = TeamUpdateOutcome.read(status: status, data: data) { return outcome }
        throw Self.updatesError(status: status, data: data)
    }

    private func updateCommand<B: Encodable>(owner: Bool, body: B) async throws -> TeamUpdateOutcome {
        let (data, status) = try await perform(Self.updatesPath(owner, "command"), method: "POST", body: body, authorized: true)
        if let outcome = TeamUpdateOutcome.read(status: status, data: data) { return outcome }
        throw Self.updatesError(status: status, data: data)
    }

    /// The web's failure shapes: `{state, reason}`. A 401 still ends the session; 404 is "turned off".
    static func updatesError(status: Int, data: Data) -> APIError {
        status == 404 ? .notFound : error(status: status, data: data)
    }
}

// MARK: Store

/// Team updates for one person: an Employee reads and confirms, the Owner writes and sees who confirmed. One operation
/// ID per "Got it" and per new update, made before the first send, so a retry after a lost answer is the same request.
@MainActor @Observable
public final class TeamUpdatesStore {
    public private(set) var list: Loadable<TeamUpdateList> = .idle
    /// Updates are turned off for the company (the server's switch, the first release, or the retention hold).
    public private(set) var off = false
    /// The update a "Got it" is being sent for.
    public private(set) var confirming: String?
    public private(set) var context: Loadable<TeamUpdateContext> = .idle
    public private(set) var sending = false
    public let owner: Bool
    let app: AppModel
    private var confirmations: [String: UUID] = [:]
    /// Read receipts sent or being sent this session, and the operation each used (reused after an unknown answer).
    private var reading: Set<String> = []
    private var readOperations: [String: UUID] = [:]

    public init(app: AppModel, owner: Bool) { self.app = app; self.owner = owner }

    public func load() async {
        list = .loading(previous: list.value)
        do {
            let value = try await app.client.teamUpdates(owner: owner)
            off = false
            list = .loaded(value)
        } catch APIError.notFound {
            off = true
            list = .loaded(TeamUpdateList(updates: []))
        } catch let error as APIError {
            app.handle(error)
            list = .failed(error, previous: list.value)
        } catch is CancellationError { list = .cancelled(previous: list.value) }
        catch { list = .failed(.unavailable, previous: list.value) }
    }

    /// "Got it". Sent up to three times with the same operation while the answer is unknown or the connection dropped;
    /// after an unknown answer the store asks the server whether it committed before sending again.
    public func confirm(_ update: TeamUpdate) async -> Result<TeamUpdateOutcome, APIError> {
        guard confirming == nil else { return .failure(.invalid) }
        confirming = update.id
        defer { confirming = nil }
        let key = update.id + ":" + update.revisionId
        let operation = confirmations[key] ?? UUID()
        confirmations[key] = operation
        let result = await retrying(owner: false, operation: operation) { try await self.app.client.confirmTeamUpdate(update, operationId: operation) }
        if case .success(let outcome) = result, outcome != .unknown { confirmations[key] = nil }
        if case .failure(.offline) = result { return result }
        await load()
        return result
    }

    /// Marks every update on screen that doesn't require Got it as read, as the web's "Mark as read" does, so the
    /// notice and the bell stop counting it (Jose, Dec 10, 2026: opened updates stayed unread). Quiet: a failure leaves
    /// it unread for the next visit. Returns how many the server recorded.
    @discardableResult
    public func markShownRead() async -> Int {
        guard !owner, let updates = list.value?.updates else { return 0 }
        var recorded = 0
        for update in updates where update.needsRead && !reading.contains(update.id + ":" + update.revisionId) {
            let key = update.id + ":" + update.revisionId
            reading.insert(key)
            let operation = readOperations[key] ?? UUID()
            readOperations[key] = operation
            let outcome = try? await app.client.markTeamUpdateRead(update, operationId: operation)
            if outcome == .done { recorded += 1; readOperations[key] = nil }
            if outcome != .unknown { readOperations[key] = nil }
            if outcome != .done { reading.remove(key) }
        }
        return recorded
    }

    // MARK: Owner

    public func loadContext() async {
        context = .loading(previous: context.value)
        do { context = .loaded(try await app.client.teamUpdateContext()) }
        catch APIError.notFound { off = true; context = .failed(.notFound, previous: context.value) }
        catch let error as APIError { app.handle(error); context = .failed(error, previous: context.value) }
        catch is CancellationError { context = .cancelled(previous: context.value) }
        catch { context = .failed(.unavailable, previous: context.value) }
    }

    public func preview(_ draft: TeamUpdateDraft) async -> Result<TeamUpdatePreviewOutcome, APIError> {
        do { return .success(try await app.client.previewTeamUpdate(draft)) }
        catch APIError.notFound { off = true; return .failure(.notFound) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    public func send(_ draft: TeamUpdateDraft, preview: TeamUpdatePreview) async -> Result<TeamUpdateOutcome, APIError> {
        guard !sending else { return .failure(.invalid) }
        sending = true
        defer { sending = false }
        let result = await retrying(owner: true, operation: draft.operationId) { try await self.app.client.sendTeamUpdate(draft, preview: preview) }
        if case .failure(.offline) = result { return result }
        await load()
        return result
    }

    private func retrying(owner: Bool, operation: UUID, _ send: @escaping () async throws -> TeamUpdateOutcome) async -> Result<TeamUpdateOutcome, APIError> {
        var result: Result<TeamUpdateOutcome, APIError> = .failure(.unavailable)
        for attempt in 0..<3 {
            do {
                let outcome = try await send()
                result = .success(outcome)
                if outcome != .unknown { break }
                // Ask before sending again: the first one may have committed.
                if (try? await app.client.teamUpdateOperation(owner: owner, operationId: operation)) == .done { result = .success(.done); break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if attempt < 2 { try? await Task.sleep(for: .milliseconds(400 * (attempt + 1))) }
        }
        return result
    }
}
