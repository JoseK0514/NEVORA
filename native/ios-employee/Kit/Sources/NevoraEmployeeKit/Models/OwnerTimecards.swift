import Foundation

public struct OwnerTimecardSummary: Decodable, Equatable, Sendable {
    public let week: OwnerTimecardWeek.Week
    public let ready: Int
    public let recordedMinutes: Int
}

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
        /// The Owner's own card, from a server older than Dec 8, 2026: someone else approves it. Newer servers let the
        /// Owner approve their own card under the same checks as everyone's.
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
        /// A shared Clocker saved this punch during an outage and sent it later.
        public let recordedOffline: Bool?
        /// No clock-out yet: the Owner can add one.
        public var isOpen: Bool { endAt == nil }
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
        /// The last decision on this card was the Owner's own, on their own time.
        public let ownChange: Bool
        public var id: String { employeeId }

        /// Approve is offered only when the server says nothing blocks it, and nothing here says otherwise.
        public var canApprove: Bool { blockedBy == nil && issues.isEmpty && state.isOpen }

        enum CodingKeys: String, CodingKey {
            case employeeId, name, state, revision, sourceHash, recordedMinutes, breakMinutes, maximumWeeklyHours, issues, flags, blockedBy, pendingCorrections, entries, ownChange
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
            ownChange = try c.decodeIfPresent(Bool.self, forKey: .ownChange) ?? false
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

    /// The cards "Approve all clean" would send: still open, with no issue, the Owner's own included. Flags don't hold a
    /// card back.
    public var clean: [Person] { people.filter(\.canApprove) }
}

/// "Fix time": the web's correction command for that person (POST /owner/timecards/fix). For someone else it waits for
/// review by someone other than the person and the Owner who filed it; on the Owner's own time it's saved approved.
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

/// Adding the clock-out to an open punch (GET/POST /owner/timecards/entries/{id}/close), the web's management close. The
/// read carries an authority the write must send back in a header, and the punch's source hash; the end ends an open
/// break too.
public struct PunchCloseContext: Decodable, Equatable, Sendable {
    public struct Target: Decodable, Equatable, Sendable {
        public let timeEntryId: String
        public let employeeName: String
        public let locationName: String?
        public let clockInAt: Date
        public let openBreakStartedAt: Date?
    }
    /// nil when the punch is already closed.
    public let target: Target?
    public let sourceHash: String?
    public let authority: String
    public let validForMs: Int
    public var closed: Bool { target == nil }

    enum CodingKeys: String, CodingKey { case state, target, sourceHash, authority, validForMs }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let state = try c.decode(String.self, forKey: .state)
        guard state == "ready" || state == "closed" else {
            throw DecodingError.dataCorruptedError(forKey: .state, in: c, debugDescription: "Unknown close state \(state)")
        }
        target = state == "ready" ? try c.decode(Target.self, forKey: .target) : nil
        sourceHash = state == "ready" ? try c.decode(String.self, forKey: .sourceHash) : nil
        authority = try c.decode(String.self, forKey: .authority)
        validForMs = try c.decodeIfPresent(Int.self, forKey: .validForMs) ?? 0
    }
}

/// The clock-out to add. One operation ID per draft, reused on every retry, so a resend closes the punch once.
public struct PunchCloseDraft: Encodable, Equatable, Sendable {
    public let operationId: String
    public let timeEntryId: String
    public let expectedSourceHash: String
    public let closedAt: String
    public let reason: String

    public init(target: PunchCloseContext.Target, sourceHash: String, closedAt: Date, reason: String, operationId: UUID = UUID()) {
        self.operationId = operationId.uuidString.lowercased()
        timeEntryId = target.timeEntryId
        expectedSourceHash = sourceHash
        self.closedAt = CorrectionDraft.iso.string(from: closedAt)
        // The server takes one line: line breaks become spaces.
        self.reason = reason.components(separatedBy: .newlines).joined(separator: " ").trimmingCharacters(in: .whitespaces)
    }

    public enum Problem: Equatable, Sendable { case reasonMissing, reasonTooLong, beforeClockIn, beforeBreak, inFuture }

    /// The checks the server repeats: a reason of 1–500 characters and an end after the clock-in and any open break,
    /// no later than now.
    public func problem(_ target: PunchCloseContext.Target, now: Date = Date()) -> Problem? {
        if reason.isEmpty { return .reasonMissing }
        if reason.count > 500 { return .reasonTooLong }
        guard let end = CorrectionDraft.iso.date(from: closedAt) else { return .beforeClockIn }
        if end <= target.clockInAt { return .beforeClockIn }
        if let b = target.openBreakStartedAt, end <= b { return .beforeBreak }
        if end > now.addingTimeInterval(60) { return .inFuture }
        return nil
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

/// Offline punches to check (GET /owner/clocker-recovery/offline; Codex contract "Clocker during outages", Dec 8, 2026):
/// punches a shared Clocker saved during an outage that NEVORA held instead of adding to hours. Read only: nothing here
/// changes hours, and there is no way to dismiss one yet.
public struct OfflinePunchReview: Decodable, Equatable, Sendable {
    public struct Item: Decodable, Equatable, Sendable, Identifiable {
        public enum Reason: Equatable, Sendable { case clockDisagreement, lateDelivery, stateConflict, other }
        public let commandId: String
        public let employeeId: String
        public let employeeName: String
        public let locationName: String
        public let deviceName: String
        /// CLOCK_IN, CLOCK_OUT, START_BREAK or END_BREAK.
        public let action: String
        /// Postgres text times ("2026-12-08 13:36:00.123456+00"); read them with `savedAt` and `arrivedAt`.
        public let tabletRecordedAt: String
        public let receivedAt: String
        public let reason: String
        public var id: String { commandId }
        /// When the tablet saved it, by the tablet's clock.
        public var savedAt: Date? { OfflinePunchReview.instant(tabletRecordedAt) }
        /// When it reached NEVORA.
        public var arrivedAt: Date? { OfflinePunchReview.instant(receivedAt) }
        public var why: Reason {
            switch reason {
            case "clock_disagreement": .clockDisagreement
            case "late_delivery": .lateDelivery
            case "state_conflict": .stateConflict
            default: .other
            }
        }
    }
    public let items: [Item]
    /// More than the 100 shown are waiting.
    public let more: Bool
    public let timeZone: String?

    public init(items: [Item], more: Bool, timeZone: String?) { self.items = items; self.more = more; self.timeZone = timeZone }
    public static let empty = OfflinePunchReview(items: [], more: false, timeZone: nil)

    /// Reads a Postgres `timestamptz::text` value, or an ISO one: the space becomes "T", a short offset ("+00") gains its
    /// minutes, and fractional seconds are cut to milliseconds, which is all ISO8601DateFormatter reads.
    public static func instant(_ text: String) -> Date? {
        var value = text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: " ", with: "T")
        if let range = value.range(of: #"[+-]\d\d$"#, options: .regularExpression) { value.replaceSubrange(range, with: value[range] + ":00") }
        if let range = value.range(of: #"\.\d+"#, options: .regularExpression) {
            let digits = value[range].dropFirst()
            value.replaceSubrange(range, with: "." + String(digits.prefix(3)).padding(toLength: 3, withPad: "0", startingAt: 0))
        }
        return ISO8601DateFormatter.fractional.date(from: value) ?? ISO8601DateFormatter.plain.date(from: value)
    }
}
