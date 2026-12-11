import Foundation

/// What happened when the Owner approved from outside the app (Siri, Shortcuts or a notification banner).
public enum OutsideApprovalOutcome: Equatable, Sendable {
    case approved(WaitingRequest.Kind)
    /// Decided or withdrawn since the Owner saw it.
    case gone
    /// A newer revision than the one the Owner confirmed.
    case changed
    /// It needs the app: a warning, a schedule conflict, or a check that couldn't run.
    case needsReview
    /// The server said no.
    case refused
    /// Requests didn't load, so nothing was sent.
    case notLoaded
    /// Sent, but no answer came back twice. A retry reuses the operation ID, so it can't approve twice.
    case unconfirmed
}

/// One approval from outside the app, with the same checks as Siri: a fresh read, the revision the Owner saw, the
/// time-off schedule check, and at most two sends under one operation ID.
public struct OutsideApprover: Sendable {
    let client: APIClient
    let timeout: Duration

    public init(client: APIClient, timeout: Duration = .seconds(6)) {
        self.client = client; self.timeout = timeout
    }

    public func approve(_ id: String, seenRevision: Int?, operationId: UUID = UUID()) async -> OutsideApprovalOutcome {
        let client = client
        guard let fresh = await Self.within(timeout, { try await client.ownerRequests() }) else { return .notLoaded }
        var check = OutsideApproval.check(id, seenRevision: seenRevision, in: fresh, operationId: operationId)
        if case .ready(.timeOff(let requestId, _, _)) = check, let item = fresh.timeOff.items.first(where: { $0.id == requestId }) {
            if await !timeOffClear(item) { check = .needsReview }
        }
        switch check {
        case .gone: return .gone
        case .changed: return .changed
        case .needsReview: return .needsReview
        case .ready(let decision):
            let kind = id.split(separator: ":").first.map(String.init).flatMap(WaitingRequest.Kind.init(rawValue:)) ?? .timeOff
            for _ in 0..<2 {
                switch await Self.within(timeout + .seconds(2), { try await client.decide(decision) }) {
                case .done?: return .approved(kind)
                case .changed?: return .changed
                case .refused?: return .refused
                case .unknown?, nil: continue
                }
            }
            return .unconfirmed
        }
    }

    /// Time off goes ahead only when the Owner's schedule shows it lands on no shift.
    func timeOffClear(_ item: OwnerTimeOff) async -> Bool {
        let client = client
        // A request longer than the check goes to the app: "no shifts" must hold for every day of it.
        guard TimeOffConflicts.fitsCheck(item) else { return false }
        let mondays = TimeOffConflicts.weeks(for: item)
        guard !mondays.isEmpty else { return false }
        var weeks: [OwnerWeek] = []
        for monday in mondays {
            guard let week = await Self.within(timeout, { try await client.ownerWeek(monday) }) else { return false }
            weeks.append(week)
        }
        return OutsideApproval.timeOffClear(item, weeks: weeks)
    }

    /// The work's answer, or nil when it failed or took longer than `limit`.
    public static func within<T: Sendable>(_ limit: Duration, _ work: @escaping @Sendable () async throws -> T) async -> T? {
        await withTaskGroup(of: T?.self) { group in
            group.addTask { try? await work() }
            group.addTask { try? await Task.sleep(for: limit); return nil }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
    }
}
