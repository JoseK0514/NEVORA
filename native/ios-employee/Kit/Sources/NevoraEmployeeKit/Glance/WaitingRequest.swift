import Foundation

/// A request waiting on the Owner, as Siri, Shortcuts, Spotlight and the notification banner show it: kind, short name and
/// dates. No reason, note or balance.
public struct WaitingRequest: Equatable, Hashable, Sendable, Identifiable {
    public enum Kind: String, Sendable, CaseIterable { case timeOff, shiftChange, timeFix }

    /// "timeOff:TO-1": stable across reads, so Shortcuts and Spotlight can name it again.
    public let id: String
    public let kind: Kind
    public let requestId: String
    /// "Ana R."
    public let name: String
    /// The request's first and last day (yyyy-MM-dd) for time off and shift changes.
    public let startDate: String?
    public let endDate: String?
    /// The proposed start for a time fix.
    public let startAt: Date?
    /// The revision the Owner saw; nil for time off, which has none.
    public let revision: Int?
    /// The server allows approving this as it is, with no warning attached. Anything else is reviewed in the app.
    public let approvable: Bool

    public static func id(_ kind: Kind, _ requestId: String) -> String { "\(kind.rawValue):\(requestId)" }

    /// Every waiting request the server could read, oldest kind first: time off, shift changes, time fixes.
    public static func all(from requests: OwnerRequests) -> [WaitingRequest] {
        let timeOff = requests.timeOff.items.map {
            WaitingRequest(id: id(.timeOff, $0.id), kind: .timeOff, requestId: $0.id, name: GlanceName.short($0.employeeName),
                           startDate: $0.startDate, endDate: $0.endDate, startAt: nil, revision: nil, approvable: true)
        }
        let changes = requests.shiftChanges.items.map {
            WaitingRequest(id: id(.shiftChange, $0.id), kind: .shiftChange, requestId: $0.id, name: GlanceName.short($0.employeeName),
                           startDate: $0.shift.date, endDate: $0.otherShift?.date ?? $0.shift.date, startAt: nil, revision: $0.revision,
                           approvable: $0.canApprove && $0.notice == nil)
        }
        let fixes = requests.timeFixes.items.map {
            WaitingRequest(id: id(.timeFix, $0.id), kind: .timeFix, requestId: $0.id, name: GlanceName.short($0.employeeName),
                           startDate: nil, endDate: nil, startAt: $0.proposedStartAt, revision: $0.revision,
                           approvable: $0.canDecide && !$0.baseChanged)
        }
        return timeOff + changes + fixes
    }
}

/// Whether an approval from outside the app (Siri, Shortcuts, a banner) can go ahead, checked against a fresh read.
public enum OutsideApproval: Equatable, Sendable {
    case ready(OwnerDecision)
    /// Decided or withdrawn since the Owner saw it.
    case gone
    /// A newer revision than the one the Owner confirmed.
    case changed
    /// It needs the app: a warning, a conflict, or a check that couldn't run.
    case needsReview

    /// The decision for `id` as it stands in `fresh`. The same operation ID is used for every retry of one approval.
    public static func check(_ id: String, seenRevision: Int?, in fresh: OwnerRequests, operationId: UUID) -> OutsideApproval {
        if let item = fresh.timeOff.items.first(where: { WaitingRequest.id(.timeOff, $0.id) == id }) {
            return .ready(.timeOff(requestId: item.id, approve: true, note: nil))
        }
        if let item = fresh.shiftChanges.items.first(where: { WaitingRequest.id(.shiftChange, $0.id) == id }) {
            if let seenRevision, item.revision != seenRevision { return .changed }
            return item.canApprove && item.notice == nil ? .ready(.shiftChange(item, approve: true, operationId: operationId)) : .needsReview
        }
        if let item = fresh.timeFixes.items.first(where: { WaitingRequest.id(.timeFix, $0.id) == id }) {
            if let seenRevision, item.revision != seenRevision { return .changed }
            return item.canDecide && !item.baseChanged ? .ready(.timeFix(item, approve: true, note: nil, operationId: operationId)) : .needsReview
        }
        // A kind the server couldn't read can't prove the request is gone.
        let kind = id.split(separator: ":").first.map(String.init).flatMap(WaitingRequest.Kind.init(rawValue:))
        switch kind {
        case .timeOff?: if case .unavailable = fresh.timeOff { return .needsReview }
        case .shiftChange?: if case .unavailable = fresh.shiftChanges { return .needsReview }
        case .timeFix?: if case .unavailable = fresh.timeFixes { return .needsReview }
        case nil: return .needsReview
        }
        return .gone
    }

    /// Time off approved from outside the app only when the Owner's schedule shows it lands on no shift. A conflict, or
    /// a name two people share, sends it to the app, where the Owner sees which shifts.
    public static func timeOffClear(_ request: OwnerTimeOff, weeks: [OwnerWeek]) -> Bool {
        TimeOffConflicts.covered(request, by: weeks) && TimeOffConflicts.shifts(for: request, in: weeks) == []
    }
}
