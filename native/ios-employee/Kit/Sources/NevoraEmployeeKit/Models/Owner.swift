import Foundation

// MARK: Today

/// Today for the whole company: published shifts against recorded punches, read-only (GET /owner/today).
public struct OwnerToday: Codable, Equatable, Sendable {
    public struct Counts: Codable, Equatable, Sendable {
        public let scheduled: Int
        public let clockedIn: Int
        public let late: Int
        public let notClockedIn: Int
    }

    public struct Shift: Codable, Equatable, Hashable, Sendable, Identifiable {
        public let id: String
        public let employeeId: String
        public let employeeName: String
        public let locationName: String
        public let positionName: String?
        public let startAt: Date
        public let endAt: Date
        /// upcoming, starting, not_clocked_in, no_punches, clocked_in, on_break or done.
        public let status: String
        public let firstClockInAt: Date?
        public let late: Bool
        public let lateMinutes: Int?
        public let minutesSinceStart: Int?

        public var isWorking: Bool { status == "clocked_in" || status == "on_break" }
    }

    public let observedAt: Date
    public let today: String
    public let timeZone: String
    public let clockerRegistered: Bool?
    public let pendingOpenShiftClaims: Int?
    public let counts: Counts
    public let shifts: [Shift]
    public let missed: [Shift]

    /// Clocked in or on break now, earliest start first.
    public var working: [Shift] { shifts.filter(\.isWorking).sorted { $0.startAt < $1.startAt } }
}

// MARK: Requests

/// One kind of request. A kind the server couldn't read says so, so the screen never shows it as empty.
public enum OwnerSection<Item: Codable & Equatable & Sendable>: Codable, Equatable, Sendable {
    case ready([Item])
    case unavailable

    private enum Keys: String, CodingKey { case state, items }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        self = try c.decode(String.self, forKey: .state) == "ready" ? .ready(try c.decode([Item].self, forKey: .items)) : .unavailable
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        switch self {
        case .ready(let items): try c.encode("ready", forKey: .state); try c.encode(items, forKey: .items)
        case .unavailable: try c.encode("unavailable", forKey: .state)
        }
    }

    public var items: [Item] { if case .ready(let items) = self { items } else { [] } }
}

public struct OwnerTimeOff: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let employeeName: String
    public let startDate: String
    public let endDate: String
    public let startTime: String?
    public let endTime: String?
    public let reason: String?
    public let ptoMinutes: Int?
    public let ptoPolicyLabel: String?
    public let createdAt: String

    public var isPartialDay: Bool { startTime != nil && endTime != nil }
}

public struct OwnerShiftPlace: Codable, Equatable, Hashable, Sendable {
    public let date: String
    public let startTime: String
    public let endTime: String
    public let locationName: String
    public let positionName: String?
}

public struct OwnerShiftChange: Codable, Equatable, Hashable, Sendable, Identifiable {
    /// swap, cover or cantWork.
    public let id: String
    public let kind: String
    public let revision: Int
    public let employeeName: String
    public let otherName: String?
    public let shift: OwnerShiftPlace
    public let otherShift: OwnerShiftPlace?
    public let reasonCode: String?
    public let note: String?
    public let createdAt: String
    /// The web's eligibility check for this revision; the server checks again on the decision.
    public let canApprove: Bool
    public let notice: String?

    public var isCantWork: Bool { kind == "cantWork" }
}

public struct OwnerTimeFix: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let revision: Int
    /// ENTRY_BOUNDARY, BREAK_BOUNDARY or MISSING_ENTRY.
    public let kind: String
    public let employeeName: String
    public let locationName: String
    public let originalStartAt: Date?
    public let originalEndAt: Date?
    public let proposedStartAt: Date
    public let proposedEndAt: Date
    public let breakName: String?
    public let reason: String
    public let createdAt: String
    /// False for a fix about the Owner, or one whose recorded time changed since it was asked.
    public let canDecide: Bool
    /// False for a fix about the Owner. A changed recorded time blocks approval only.
    public let canDecline: Bool?
    public let baseChanged: Bool

    /// A server without `canDecline` gets the cautious answer: decline only what the Owner could also approve.
    public var declinable: Bool { canDecline ?? canDecide }
}

public struct OwnerRequests: Codable, Equatable, Sendable {
    public let observedAt: Date
    public let timeZone: String
    public let timeOff: OwnerSection<OwnerTimeOff>
    public let shiftChanges: OwnerSection<OwnerShiftChange>
    public let timeFixes: OwnerSection<OwnerTimeFix>

    public var waitingCount: Int { timeOff.items.count + shiftChanges.items.count + timeFixes.items.count }
}

// MARK: Decisions

/// One Owner decision. A shift change or time fix carries the revision the Owner saw and an operation ID made once
/// per tap, so a retry replays the first result. Time off has no operation ID; the server reads the saved decision
/// back when a reply is lost.
public enum OwnerDecision: Encodable, Equatable, Sendable {
    case timeOff(requestId: String, approve: Bool, note: String?)
    case shiftChange(OwnerShiftChange, approve: Bool, operationId: UUID)
    case timeFix(OwnerTimeFix, approve: Bool, note: String?, operationId: UUID)

    public var requestId: String {
        switch self {
        case .timeOff(let id, _, _): id
        case .shiftChange(let change, _, _): change.id
        case .timeFix(let fix, _, _, _): fix.id
        }
    }

    private enum Keys: String, CodingKey { case type, requestId, decision, note, command }
    private struct ShiftCommand: Encodable { let kind: String; let operationId: String; let requestId: String; let expectedRevision: Int }
    private struct FixCommand: Encodable {
        let operationId: String; let requestId: String; let expectedRevision: Int; let decision: String; let note: String?
        enum CodingKeys: String, CodingKey { case operationId, requestId, expectedRevision, decision, note }
        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(operationId, forKey: .operationId); try c.encode(requestId, forKey: .requestId)
            try c.encode(expectedRevision, forKey: .expectedRevision); try c.encode(decision, forKey: .decision)
            try c.encodeIfPresent(note, forKey: .note)
        }
    }

    static func trimmed(_ note: String?) -> String? {
        guard let text = note?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        return text
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        switch self {
        case .timeOff(let id, let approve, let note):
            try c.encode("timeOff", forKey: .type); try c.encode(id, forKey: .requestId)
            try c.encode(approve ? "approve" : "decline", forKey: .decision)
            if !approve, let text = Self.trimmed(note) { try c.encode(text, forKey: .note) }
        case .shiftChange(let change, let approve, let operationId):
            let kind = change.isCantWork ? (approve ? "APPROVE_CALLOUT" : "DECLINE_CALLOUT") : (approve ? "MANAGER_APPROVE" : "MANAGER_DECLINE")
            try c.encode("shiftChange", forKey: .type)
            try c.encode(ShiftCommand(kind: kind, operationId: operationId.uuidString.lowercased(), requestId: change.id, expectedRevision: change.revision), forKey: .command)
        case .timeFix(let fix, let approve, let note, let operationId):
            try c.encode("timeFix", forKey: .type)
            try c.encode(FixCommand(operationId: operationId.uuidString.lowercased(), requestId: fix.id, expectedRevision: fix.revision,
                                    decision: approve ? "APPROVE" : "REJECT", note: Self.trimmed(note)), forKey: .command)
        }
    }

    /// The decline note the web accepts: up to 500 characters.
    public static let noteLimit = 500
}
