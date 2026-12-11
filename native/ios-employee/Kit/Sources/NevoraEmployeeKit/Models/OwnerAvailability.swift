import Foundation

/// Team availability for one week (GET /owner/availability[/weeks/{monday}]): who still owes it, each person's windows,
/// and the week's deadline. Read from the web's own team availability.
public struct OwnerAvailabilityWeek: Decodable, Equatable, Sendable {
    public enum State: Equatable, Sendable {
        case notSubmitted, submitted, unavailableAllWeek, locked
        case other(String)
        init(_ raw: String) {
            switch raw {
            case "not_submitted": self = .notSubmitted
            case "submitted": self = .submitted
            case "submitted_unavailable": self = .unavailableAllWeek
            case "locked": self = .locked
            default: self = .other(raw)
            }
        }
    }

    public struct Window: Decodable, Equatable, Sendable {
        /// 0 is Sunday, as on the web.
        public let dayOfWeek: Int
        public let startTime: String
        public let endTime: String
        /// normal, weekly or exception, when the web says.
        public let source: String?
    }

    public struct Person: Decodable, Equatable, Sendable, Identifiable {
        public let employeeId: String
        public let name: String
        public let state: State
        public let submitted: Bool
        public let windowCount: Int
        public let submittedAt: Date?
        public let updatedAt: Date?
        public let windows: [Window]
        public var id: String { employeeId }

        enum CodingKeys: String, CodingKey { case employeeId, name, state, submitted, windowCount, submittedAt, updatedAt, windows }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            employeeId = try c.decode(String.self, forKey: .employeeId)
            name = try c.decode(String.self, forKey: .name)
            state = State(try c.decode(String.self, forKey: .state))
            submitted = try c.decode(Bool.self, forKey: .submitted)
            windowCount = try c.decodeIfPresent(Int.self, forKey: .windowCount) ?? 0
            submittedAt = try c.decodeIfPresent(Date.self, forKey: .submittedAt)
            updatedAt = try c.decodeIfPresent(Date.self, forKey: .updatedAt)
            windows = try c.decodeIfPresent([Window].self, forKey: .windows) ?? []
        }
    }

    public let timeZone: String
    /// This week's Monday in the workplace.
    public let currentWeek: String
    /// The Monday shown.
    public let weekStart: String
    public let deadline: Date?
    /// The deadline has passed: people can no longer change this week.
    public let locked: Bool
    public let submitted: Int
    /// Who still owes availability first, as on the web.
    public let people: [Person]

    /// People who haven't sent availability for this week.
    public var missing: [Person] { people.filter { !$0.submitted } }
}

/// Sets or clears a week's availability deadline (POST /owner/availability/deadline). The date and time go as the
/// workplace's own wall-clock time in the zone the Owner saw, so a zone change on the web refuses the save.
public struct AvailabilityDeadlineDraft: Encodable, Equatable, Sendable {
    public let weekStart: String
    public let deadline: Date?
    public let timeZone: String

    public init(weekStart: String, deadline: Date?, timeZone: String) {
        self.weekStart = weekStart; self.deadline = deadline; self.timeZone = timeZone
    }

    /// The deadline as the workplace's date and time ("2026-12-10T17:00"); nil clears it.
    public var wallClock: String? {
        guard let deadline, let zone = TimeZone(identifier: timeZone) else { return nil }
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = zone
        f.dateFormat = "yyyy-MM-dd'T'HH:mm"
        return f.string(from: deadline)
    }

    /// Why this can't be sent yet, if anything: a zone this phone doesn't know.
    public var problem: String? { deadline != nil && TimeZone(identifier: timeZone) == nil ? "time_zone" : nil }

    enum CodingKeys: String, CodingKey { case weekStart, deadline, timeZone }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(weekStart, forKey: .weekStart)
        if let wallClock { try c.encode(wallClock, forKey: .deadline) } else { try c.encodeNil(forKey: .deadline) }
        try c.encode(timeZone, forKey: .timeZone)
    }
}

/// One person's time-off balances and ledger (GET /owner/team/{id}/time-off). Owner only.
public struct OwnerTimeOffBalance: Decodable, Equatable, Sendable {
    public struct Balance: Decodable, Equatable, Sendable, Identifiable {
        public let code: String
        public let label: String
        public let enabled: Bool
        public let balanceMinutes: Int
        /// The policy revision an adjustment names. Nil: the policy is gone; adjust on the web.
        public let policyRevision: Int?
        public let fullDayMinutes: Int?
        public var id: String { code }
        public var canAdjust: Bool { policyRevision != nil }
    }
    public struct Entry: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let policyCode: String
        /// opening, earned, carryover, adjustment or a kind from a newer server.
        public let kind: String
        public let minutes: Int
        public let effectiveDate: String
        public let recordedAt: Date
        public let note: String?
    }
    public let employeeId: String
    /// The workplace's date the balance was read on; adjustments can't be dated after it.
    public let checkedOn: String
    public let historyTruncated: Bool
    public let balances: [Balance]
    public let entries: [Entry]
}

/// Adds or removes time from one balance (POST /owner/team/{id}/time-off/adjust): the web's ADJUSTMENT ledger entry.
public struct TimeOffAdjustmentDraft: Encodable, Equatable, Sendable {
    public let employeeId: String
    public let operationId: UUID
    public let policyCode: String
    public let expectedPolicyRevision: Int
    /// The workplace's date, no later than the balance's `checkedOn`.
    public let effectiveDate: String
    /// Positive adds time, negative removes it.
    public let minutes: Int
    public let note: String

    public init(employeeId: String, balance: OwnerTimeOffBalance.Balance, effectiveDate: String, minutes: Int, note: String, operationId: UUID = UUID()) {
        self.employeeId = employeeId; self.operationId = operationId; policyCode = balance.code
        expectedPolicyRevision = balance.policyRevision ?? 0; self.effectiveDate = effectiveDate; self.minutes = minutes
        self.note = note.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Why this can't be sent yet, if anything; the server checks again, and also refuses a balance below zero.
    public var problem: String? {
        if expectedPolicyRevision < 1 { return "policy" }
        if minutes == 0 || abs(minutes) > 525_600 { return "minutes" }
        if note.isEmpty || note.count > 500 || note.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }) { return "note" }
        if effectiveDate.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) == nil { return "date" }
        return nil
    }

    enum CodingKeys: String, CodingKey { case operationId, policyCode, expectedPolicyRevision, effectiveDate, minutes, note }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(policyCode, forKey: .policyCode)
        try c.encode(expectedPolicyRevision, forKey: .expectedPolicyRevision)
        try c.encode(effectiveDate, forKey: .effectiveDate)
        try c.encode(minutes, forKey: .minutes)
        try c.encode(note, forKey: .note)
    }
}
