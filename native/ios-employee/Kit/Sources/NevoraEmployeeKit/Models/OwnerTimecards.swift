import Foundation

/// One Monday–Sunday week of timecards for the Owner (GET /owner/timecards[/weeks/{monday}]). The server reads the web's
/// own timecards; approving is the web's own command. Payroll stays on the web.
public struct OwnerTimecardWeek: Decodable, Equatable, Sendable {
    public struct Week: Decodable, Equatable, Sendable {
        public let startDate: String
        public let endDate: String
    }

    /// Something the web must settle before the card can be approved. Unknown codes from a newer server still block.
    public enum Issue: Equatable, Sendable {
        case periodOpen, openEntry, openBreak, pendingCorrection, overlappingTime, missingShiftDisposition
        case other(String)
        init(_ raw: String) {
            switch raw {
            case "period_open": self = .periodOpen
            case "open_entry": self = .openEntry
            case "open_break": self = .openBreak
            case "pending_correction": self = .pendingCorrection
            case "overlapping_time": self = .overlappingTime
            case "missing_shift_disposition": self = .missingShiftDisposition
            default: self = .other(raw)
            }
        }
    }

    /// Information for the Owner; none of these blocks approval. Unknown flags are dropped.
    public enum Flag: String, Decodable, Sendable {
        case missedPunch = "missed_punch"
        case longShift = "long_shift"
        case overHours = "over_hours"
    }

    public enum State: String, Sendable {
        case draft, reopened, approved, finalized
        case needsReview = "needs_review"
        /// Still waiting on a decision.
        public var isOpen: Bool { self == .draft || self == .reopened || self == .needsReview }
    }

    /// Why Approve isn't offered.
    public enum Block: String, Sendable {
        /// The Owner's own card: someone else approves it.
        case yours = "self"
        /// An issue to settle first.
        case issues
        /// Already decided.
        case state
    }

    public struct Break: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let name: String
        public let startAt: Date
        public let endAt: Date?
    }

    public struct Entry: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let startAt: Date
        public let endAt: Date?
        public let locationId: String
        public let locationName: String
        public let positionName: String?
        /// Already changed by an approved fix; only the web changes it again.
        public let adjusted: Bool
        public let breaks: [Break]
        /// Whether "Fix time" can propose new clock-in and clock-out times for this entry.
        public var canFix: Bool { !adjusted }
    }

    public struct Person: Decodable, Equatable, Sendable, Identifiable {
        public let employeeId: String
        public let name: String
        public let state: State
        public let revision: Int
        public let sourceHash: String
        public let recordedMinutes: Int
        public let breakMinutes: Int
        public let maximumWeeklyHours: Double?
        public let issues: [Issue]
        public let flags: [Flag]
        public let blockedBy: Block?
        public let pendingCorrections: Int
        public let entries: [Entry]
        public var id: String { employeeId }

        /// Approve is offered only when the server says nothing blocks it, and nothing here says otherwise.
        public var canApprove: Bool { blockedBy == nil && issues.isEmpty && state.isOpen }

        enum CodingKeys: String, CodingKey {
            case employeeId, name, state, revision, sourceHash, recordedMinutes, breakMinutes, maximumWeeklyHours, issues, flags, blockedBy, pendingCorrections, entries
        }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            employeeId = try c.decode(String.self, forKey: .employeeId)
            name = try c.decode(String.self, forKey: .name)
            // A state this app doesn't know reads as decided: nothing to approve here.
            state = State(rawValue: try c.decode(String.self, forKey: .state)) ?? .finalized
            revision = try c.decode(Int.self, forKey: .revision)
            sourceHash = try c.decode(String.self, forKey: .sourceHash)
            recordedMinutes = try c.decodeIfPresent(Int.self, forKey: .recordedMinutes) ?? 0
            breakMinutes = try c.decodeIfPresent(Int.self, forKey: .breakMinutes) ?? 0
            maximumWeeklyHours = try c.decodeIfPresent(Double.self, forKey: .maximumWeeklyHours)
            issues = (try c.decodeIfPresent([String].self, forKey: .issues) ?? []).map(Issue.init)
            flags = (try c.decodeIfPresent([String].self, forKey: .flags) ?? []).compactMap(Flag.init(rawValue:))
            // A reason this app doesn't know still blocks.
            blockedBy = try c.decodeIfPresent(String.self, forKey: .blockedBy).map { Block(rawValue: $0) ?? .state }
            pendingCorrections = try c.decodeIfPresent(Int.self, forKey: .pendingCorrections) ?? 0
            entries = try c.decodeIfPresent([Entry].self, forKey: .entries) ?? []
        }
    }

    public let week: Week
    /// How long this view stays current, as on the web; after that, reload before deciding.
    public let validForMs: Int
    public let timeClockSetupNeeded: Bool
    public let people: [Person]

    enum CodingKeys: String, CodingKey { case week, validForMs, timeClockSetupNeeded, people }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        week = try c.decode(Week.self, forKey: .week)
        validForMs = try c.decodeIfPresent(Int.self, forKey: .validForMs) ?? 0
        timeClockSetupNeeded = try c.decodeIfPresent(Bool.self, forKey: .timeClockSetupNeeded) ?? false
        people = try c.decodeIfPresent([Person].self, forKey: .people) ?? []
    }

    /// The cards "Approve all clean" would send: someone else's, still open, with no issue. Flags don't hold a card back.
    public var clean: [Person] { people.filter(\.canApprove) }
}

/// "Fix time" for someone else: the web's correction command for that person (POST /owner/timecards/fix). It waits for
/// review by someone other than the person and the Owner who filed it.
public struct OwnerTimeFixDraft: Encodable, Equatable, Sendable {
    public let employeeId: String
    public let draft: CorrectionDraft

    public init(employeeId: String, draft: CorrectionDraft) { self.employeeId = employeeId; self.draft = draft }

    enum CodingKeys: String, CodingKey { case employeeId }
    public func encode(to encoder: Encoder) throws {
        try draft.encode(to: encoder)
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(employeeId, forKey: .employeeId)
    }
}

/// Clocker recovery review (GET /owner/clocker-recovery): when a shared Clocker lost its answer and someone asked the
/// Owner to check. Read only.
public struct ClockerRecoveryPage: Decodable, Equatable, Sendable {
    public struct Request: Decodable, Equatable, Sendable, Identifiable {
        public let requestId: String
        /// The punch the person was making, when the Clocker knew it.
        public let commandId: String?
        public let requesterId: String
        public let requesterName: String
        public let deviceName: String
        public let locationName: String
        public let requestedAt: Date
        public var id: String { requestId }
    }
    public let requests: [Request]
    public let nextCursor: String?
}

/// What the Clocker's ledger recorded for one command (GET /owner/clocker-recovery/{commandId}). Empty means nothing
/// was recorded: the punch didn't happen, and "Fix time" is how to add it.
public struct ClockerRecoveryReview: Decodable, Equatable, Sendable {
    public struct Receipt: Decodable, Equatable, Sendable {
        public let employeeId: String
        public let employeeName: String
        public let deviceName: String
        public let locationName: String
        public let action: String
        public let performedAt: Date
        public let timeEntryId: String
    }
    public let commandId: String
    public let receipts: [Receipt]
}
