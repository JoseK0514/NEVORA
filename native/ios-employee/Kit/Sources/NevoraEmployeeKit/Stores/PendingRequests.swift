import Foundation

/// A request the Employee made with no signal: time off, can't work or a time fix. It waits on this phone and goes out
/// on its own when NEVORA can be reached, with the bytes and operation ID of the first try, so the server never files it
/// twice. It belongs to one person at one workplace. Signing out on purpose deletes it; a session the server ended keeps
/// it for that same person's next sign-in, and anyone else signing in on this phone deletes it.
public struct PendingRequest: Codable, Equatable, Sendable, Identifiable {
    public enum Kind: String, Codable, Sendable { case timeOff, callout, timeFix }

    /// Why NEVORA didn't take it when it went out. Nil while it waits.
    public enum Problem: Codable, Equatable, Sendable {
        /// What the person saw changed (the shift, the times, the dates).
        case changed
        /// The rules said no; the reason picks the copy.
        case refused(String)
    }

    /// The operation ID the first try carried.
    public let id: String
    public let kind: Kind
    let path: String
    let body: Data
    public let savedAt: Date
    /// The day it's about (yyyy-MM-dd): time off's first day, the shift's day, or the fixed time's day.
    public let date: String
    /// Time off's last day, when it runs past one day.
    public let endDate: String?
    /// Times as the request states them: "HH:mm" for a shift or part of a day.
    public let startTime: String?
    public let endTime: String?
    /// A time fix's proposed times.
    public let startAt: Date?
    public let endAt: Date?
    /// A can't-work saved before the shift's rules could be read (no signal at all): they are read when it goes out.
    public let shiftId: String?
    public internal(set) var problem: Problem?

    public var isWaiting: Bool { problem == nil }

    init(id: String, kind: Kind, path: String, body: Data, savedAt: Date, date: String, endDate: String? = nil,
         startTime: String? = nil, endTime: String? = nil, startAt: Date? = nil, endAt: Date? = nil, shiftId: String? = nil) {
        self.id = id; self.kind = kind; self.path = path; self.body = body; self.savedAt = savedAt; self.date = date
        self.endDate = endDate; self.startTime = startTime; self.endTime = endTime; self.startAt = startAt; self.endAt = endAt
        self.shiftId = shiftId
    }

    static func timeOff(_ draft: TimeOffDraft, at now: Date) throws -> PendingRequest {
        PendingRequest(id: draft.requestId, kind: .timeOff, path: APIClient.timeOffPath, body: try JSONEncoder.nevora.encode(draft),
                       savedAt: now, date: draft.startDate, endDate: draft.endDate == draft.startDate ? nil : draft.endDate,
                       startTime: draft.startTime, endTime: draft.endTime)
    }

    static func callout(_ command: ShiftChangeCommand, shift: ReviewedShift, at now: Date) throws -> PendingRequest {
        PendingRequest(id: command.operationId, kind: .callout, path: APIClient.shiftChangesPath, body: try JSONEncoder.nevora.encode(command),
                       savedAt: now, date: shift.date, startTime: shift.startTime, endTime: shift.endTime)
    }

    /// A can't-work made with no signal before the shift's rules could be read. It keeps the reason and the shift as the
    /// person saw it; the rules' terms are read and added when it goes out.
    static func calloutLater(_ shift: Shift, reason: CalloutReason, note: String, operationId: UUID, at now: Date) throws -> PendingRequest {
        let seen = ReviewedShift(id: shift.id, date: shift.date, startTime: shift.startTime, endTime: shift.endTime, location: shift.locationName,
                                 position: shift.positionName, lead: shift.designatedLead, person: nil, weekStart: nil, terms: [:])
        let command = ShiftChangeCommand.callout(seen, reason: reason, note: note, operationId: operationId)
        return PendingRequest(id: command.operationId, kind: .callout, path: APIClient.shiftChangesPath, body: try JSONEncoder.nevora.encode(command),
                              savedAt: now, date: shift.date, startTime: shift.startTime, endTime: shift.endTime, shiftId: shift.id)
    }

    /// The saved body with the rules' terms added (the saved fields win).
    static func adding(_ terms: [String: String], to body: Data) throws -> Data {
        guard var json = try JSONSerialization.jsonObject(with: body) as? [String: Any] else { throw APIError.invalid }
        for (key, value) in terms where json[key] == nil { json[key] = value }
        return try JSONSerialization.data(withJSONObject: json, options: [.sortedKeys])
    }

    static func timeFix(_ draft: CorrectionDraft, basis: String, timeZone: String, at now: Date) throws -> PendingRequest {
        let start = CorrectionDraft.iso.date(from: draft.proposedStartAt), end = CorrectionDraft.iso.date(from: draft.proposedEndAt)
        let body = try JSONEncoder.nevora.encode(APIClient.CorrectionBody(basis: basis, command: draft))
        return PendingRequest(id: draft.operationId, kind: .timeFix, path: APIClient.correctionsPath, body: body, savedAt: now,
                              date: start.map { PendingRequests.day($0, in: timeZone) } ?? "", startAt: start, endAt: end)
    }
}

/// Everything waiting on this phone for one person at one workplace.
public struct PendingRequests: Codable, Equatable, Sendable {
    public static let currentVersion = 1
    /// Older than this, a request is about a day long gone, so it is dropped rather than sent.
    public static let keptFor: TimeInterval = 14 * 24 * 3600

    public let version: Int
    public let employeeId: String
    public let workplace: String?
    public var items: [PendingRequest]

    public init(employeeId: String, workplace: String?, items: [PendingRequest]) {
        version = Self.currentVersion
        self.employeeId = employeeId; self.workplace = workplace; self.items = items
    }

    static func day(_ date: Date, in timeZone: String) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timeZone) ?? .current
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

/// Where waiting requests live. The app keeps one file in its own container; tests use memory.
public protocol PendingRequestStore: Sendable {
    func read() -> PendingRequests?
    func save(_ pending: PendingRequests) throws
    func clear()
}

public extension PendingRequestStore {
    /// Only what belongs to this person at this workplace, so nobody sees or sends someone else's requests.
    func read(for employeeId: String, workplace: String?) -> PendingRequests? {
        guard let saved = read(), saved.employeeId == employeeId, saved.workplace == workplace else { return nil }
        return saved
    }
}

enum PendingRequestCoding {
    static func encode(_ pending: PendingRequests) throws -> Data { try JSONEncoder.nevora.encode(pending) }
    /// Nil for unreadable data and for a version this build doesn't know.
    static func decode(_ data: Data) -> PendingRequests? {
        guard let saved = try? JSONDecoder.nevora.decode(PendingRequests.self, from: data),
              saved.version <= PendingRequests.currentVersion else { return nil }
        return saved
    }
}

/// One JSON file in Application Support, written atomically, readable after the first unlock and never backed up.
public struct FilePendingRequestStore: PendingRequestStore {
    public let url: URL

    public init(url: URL) { self.url = url }

    public init() {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        url = folder.appendingPathComponent("pending-requests-v1.json")
    }

    public func read() -> PendingRequests? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return PendingRequestCoding.decode(data)
    }

    public func save(_ pending: PendingRequests) throws {
        guard !pending.items.isEmpty else { return clear() }
        let data = try PendingRequestCoding.encode(pending)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: [.atomic])
        #endif
        var location = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? location.setResourceValues(values)
    }

    public func clear() { try? FileManager.default.removeItem(at: url) }
}

public final class MemoryPendingRequestStore: PendingRequestStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    public init(_ pending: PendingRequests? = nil) { data = pending.flatMap { try? PendingRequestCoding.encode($0) } }
    public func read() -> PendingRequests? { lock.withLock { data }.flatMap(PendingRequestCoding.decode) }
    public func save(_ pending: PendingRequests) throws {
        guard !pending.items.isEmpty else { return clear() }
        let encoded = try PendingRequestCoding.encode(pending); lock.withLock { data = encoded }
    }
    public func clear() { lock.withLock { data = nil } }
}

// MARK: - The queue on AppModel

public extension AppModel {
    func pending(_ kind: PendingRequest.Kind) -> [PendingRequest] { pending.filter { $0.kind == kind } }

    /// Takes a request off this phone. It is never sent; if an earlier try already reached NEVORA, the list shows it.
    func removePending(_ id: String) {
        pending.removeAll { $0.id == id }
        savePending()
    }

    /// Sends what waits, oldest first, and stops at the first sign that NEVORA still can't be reached. Each answer
    /// settles one request: taken (gone from here), or refused (kept with the reason until the person removes it).
    func sendPending() async {
        guard !sendingPending, me != nil, pending.contains(where: \.isWaiting) else { return }
        sendingPending = true
        defer { sendingPending = false }
        var delivered = 0
        for request in pending where request.isWaiting {
            guard pending.contains(where: { $0.id == request.id }) else { continue }
            do {
                var body = request.body
                if request.kind == .callout, let shiftId = request.shiftId {
                    // Saved before the shift's rules could be read: read them now, as opening the form would.
                    let start: ShiftChangeStart
                    do { start = try await client.startShiftChange(shiftId: shiftId, mode: "callout") }
                    catch APIError.notFound { mark(request.id, .changed); savePending(); continue }
                    guard start.enabled else { mark(request.id, .refused("disabled")); savePending(); continue }
                    guard start.allowed, let source = start.source else { mark(request.id, .refused("not_allowed")); savePending(); continue }
                    guard source.date == request.date, source.startTime == request.startTime, source.endTime == request.endTime else {
                        mark(request.id, .changed); savePending(); continue
                    }
                    body = try PendingRequest.adding(source.terms, to: body)
                }
                switch try await client.resend(request.path, body: body) {
                case .done:
                    pending.removeAll { $0.id == request.id }
                    delivered += 1
                case .changed:
                    mark(request.id, .changed)
                case .refused(let reason):
                    mark(request.id, .refused(reason))
                case .unknown:
                    continue
                }
            } catch let error as APIError {
                switch error {
                case .offline, .unavailable, .billingUnavailable, .workspacePaused:
                    handle(error); savePending(); if delivered > 0 { pendingDelivered += delivered }
                    return
                case .sessionEnded, .roleUnsupported:
                    handle(error)
                    return
                case .invalid, .denied, .notFound, .unreadable:
                    mark(request.id, .refused(error == .denied ? "disabled" : "invalid"))
                }
            } catch {
                savePending()
                return
            }
            savePending()
        }
        if delivered > 0 { pendingDelivered += delivered }
    }

    /// A can't-work for a shift whose rules couldn't be read (no signal at all): it waits on the phone.
    @discardableResult
    func keepCalloutForLater(_ shift: Shift, reason: CalloutReason, note: String, operationId: UUID) -> PendingRequest? {
        keepPending { try .calloutLater(shift, reason: reason, note: note, operationId: operationId, at: .now) }
        return pending.last { $0.id == operationId.uuidString.lowercased() }
    }

    /// Requests a session the server ended left on this phone, waiting for the same person to sign in again.
    var unsentOnPhone: Int { me == nil ? pendingStore.read()?.items.filter(\.isWaiting).count ?? 0 : 0 }

    /// Keeps a request that couldn't go out because there was no signal. Only an Employee's own requests wait.
    internal func keepPending(_ make: () throws -> PendingRequest) {
        guard me != nil, let request = try? make() else { return }
        pending.removeAll { $0.id == request.id }
        pending.append(request)
        savePending()
    }

    internal func isPending(_ id: String) -> Bool { pending.contains { $0.id == id } }
}

extension AppModel {
    private func mark(_ id: String, _ problem: PendingRequest.Problem) {
        guard let index = pending.firstIndex(where: { $0.id == id }) else { return }
        pending[index].problem = problem
    }

    func savePending() {
        guard let person = me?.employee.id else { return }
        try? pendingStore.save(PendingRequests(employeeId: person, workplace: offlineWorkplace, items: pending))
    }

    /// What this person left waiting on this phone, minus anything too old to still matter.
    func readPending(now: Date = .now) {
        guard let person = me?.employee.id else { pending = []; return }
        // Someone else's requests never wait behind this person's sign-in.
        if pendingStore.read() != nil, pendingStore.read(for: person, workplace: offlineWorkplace) == nil { pendingStore.clear() }
        let saved = pendingStore.read(for: person, workplace: offlineWorkplace)?.items ?? []
        let fresh = saved.filter { now.timeIntervalSince($0.savedAt) < PendingRequests.keptFor }
        pending = fresh
        if fresh.count != saved.count { savePending() }
    }
}
