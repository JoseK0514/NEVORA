import Foundation

/// GET /employee/hours: the shift running now and today's recorded time. Breaks are shown, never deducted.
public struct HoursNow: Codable, Equatable, Sendable {
    public let state: String
    public let timeZone: String
    public let date: String
    public let current: HoursEntry?
    public let todaySeconds: Int
    public let todayBreakSeconds: Int
}

public struct HoursBreak: Codable, Equatable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String?
    public let startAt: Date
    public let endAt: Date?
}

/// One punch: in to out, its breaks, and whether the app can offer "Fix this time" (a finished recorded punch).
public struct HoursEntry: Codable, Equatable, Sendable, Hashable, Identifiable {
    public let id: String
    public let locationId: String?
    public let locationName: String
    public let startAt: Date
    public let endAt: Date?
    public let seconds: Int
    public let breakSeconds: Int
    public let breaks: [HoursBreak]
    public let corrected: Bool
    public let canFix: Bool
    /// A shared Clocker saved this punch during an outage, by the tablet's clock, and sent it later.
    public let recordedOffline: Bool?
    public var savedOffline: Bool { recordedOffline == true }
}

/// GET /employee/hours/weeks/{monday}: one Monday-to-Sunday timecard.
public struct HoursWeek: Codable, Equatable, Sendable {
    public enum Status: String, Codable, Sendable {
        case none = "NONE", draft = "DRAFT", approved = "APPROVED", finalized = "FINALIZED", reopened = "REOPENED", needsReview = "NEEDS_REVIEW"
    }
    public let state: String
    public let timeZone: String
    public let start: String
    public let end: String
    public let status: Status
    public let seconds: Int
    public let breakSeconds: Int
    public let pendingCorrections: Int
    public let entries: [HoursEntry]

    /// Whether a punch's row names its place: the first row does, and a row whose place differs from the row above.
    /// Repeating the same place on every row is noise.
    public func showsLocation(at index: Int) -> Bool {
        guard entries.indices.contains(index) else { return false }
        return index == 0 || entries[index - 1].locationName != entries[index].locationName
    }
}

/// GET /employee/hours/corrections: own time fixes, plus the basis a new one is checked against.
public struct Corrections: Codable, Equatable, Sendable {
    public struct Location: Codable, Equatable, Sendable, Hashable, Identifiable { public let id: String; public let name: String }
    public let state: String
    public let timeZone: String
    public let basis: String
    public let locations: [Location]
    public let waiting: [Correction]
    public let decided: [Correction]
}

public struct Correction: Codable, Equatable, Sendable, Hashable, Identifiable {
    public enum Kind: String, Codable, Sendable { case entry = "ENTRY_BOUNDARY", breakTime = "BREAK_BOUNDARY", missing = "MISSING_ENTRY" }
    public enum Status: String, Codable, Sendable { case pending = "PENDING", approved = "APPROVED", rejected = "REJECTED" }
    public let id: String
    public let kind: Kind
    public let status: Status
    public let createdAt: Date
    public let locationName: String
    public let breakName: String?
    public let originalStartAt: Date?
    public let originalEndAt: Date?
    public let proposedStartAt: Date
    public let proposedEndAt: Date
    public let reason: String
    public let decidedAt: Date?
    public let decidedBy: String?
    public let note: String?
}

/// A correction request, the web's command unchanged. `operationId` is made once per request and reused on every retry,
/// so a resend never files two. Fields that don't apply to the kind are left out of the JSON.
public struct CorrectionDraft: Encodable, Equatable, Sendable {
    public let operationId: String
    public let kind: Correction.Kind
    public let timeEntryId: String?
    public let breakEntryId: String?
    public let locationId: String?
    public let proposedStartAt: String
    public let proposedEndAt: String
    public let reason: String

    public init(kind: Correction.Kind, timeEntryId: String? = nil, breakEntryId: String? = nil, locationId: String? = nil,
                start: Date, end: Date, reason: String, operationId: UUID = UUID()) {
        self.operationId = operationId.uuidString.lowercased()
        self.kind = kind
        self.timeEntryId = timeEntryId
        self.breakEntryId = breakEntryId
        self.locationId = kind == .missing ? locationId : nil
        self.proposedStartAt = Self.iso.string(from: start)
        self.proposedEndAt = Self.iso.string(from: end)
        self.reason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    nonisolated(unsafe) static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    /// The checks the server repeats: a reason of 1–500 characters and an end after the start.
    public var problem: CorrectionProblem? {
        if reason.isEmpty { return .reasonMissing }
        if reason.count > 500 { return .reasonTooLong }
        guard let a = Self.iso.date(from: proposedStartAt), let b = Self.iso.date(from: proposedEndAt), b > a else { return .endBeforeStart }
        return nil
    }
}

public enum CorrectionProblem: Equatable, Sendable { case reasonMissing, reasonTooLong, endBeforeStart }

/// GET /employee/availability/{normal|monday}: the hours someone can work, Sunday = 0. A specific week carries its deadline
/// and lock; the usual week never locks.
public struct Availability: Codable, Equatable, Sendable {
    public let state: String
    public let enabled: Bool
    public let timeZone: String
    public let selection: String
    public let basis: String
    public let windows: [AvailabilityWindow]
    public let deadline: String?
    public let submitted: Bool
    public let locked: Bool
    public let nextWeek: String
}

public struct AvailabilityWindow: Codable, Equatable, Sendable, Hashable {
    public var dayOfWeek: Int
    public var startTime: String
    public var endTime: String
    public init(dayOfWeek: Int, startTime: String, endTime: String) { self.dayOfWeek = dayOfWeek; self.startTime = startTime; self.endTime = endTime }
}

public enum AvailabilityProblem: Equatable, Sendable { case endBeforeStart(day: Int), overlap(day: Int) }

public enum AvailabilityRules {
    /// The web's rules, checked before sending: each period ends after it starts, and a day's periods don't overlap.
    public static func problem(_ windows: [AvailabilityWindow]) -> AvailabilityProblem? {
        for w in windows where !(w.startTime < w.endTime) { return .endBeforeStart(day: w.dayOfWeek) }
        let sorted = windows.sorted { ($0.dayOfWeek, $0.startTime) < ($1.dayOfWeek, $1.startTime) }
        for (a, b) in zip(sorted, sorted.dropFirst()) where a.dayOfWeek == b.dayOfWeek && b.startTime < a.endTime { return .overlap(day: b.dayOfWeek) }
        return nil
    }

    /// Same hours, ignoring order.
    public static func same(_ a: [AvailabilityWindow], _ b: [AvailabilityWindow]) -> Bool {
        let key = { (w: [AvailabilityWindow]) in w.sorted { ($0.dayOfWeek, $0.startTime) < ($1.dayOfWeek, $1.startTime) } }
        return key(a) == key(b)
    }
}

/// About how many hours a week comes to: the time already recorded plus the published shifts still ahead. A shift that
/// hasn't started counts in full; the shift running now counts its remaining minutes while the person is clocked in, so
/// the part already worked isn't counted twice. Shifts with approved can't-work don't count. An estimate for Time's
/// header, never a figure for pay.
public enum WeekEstimate {
    public static func remainingSeconds(_ shifts: [Shift], from start: String, through end: String, timeZone: String,
                                        now: Date, clockedIn: Bool) -> Int {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timeZone) ?? .current
        return shifts.reduce(0) { sum, shift in
            guard shift.calloutApproved != true, shift.date >= start, shift.date <= end,
                  let begins = instant(shift.date, shift.startTime, calendar) else { return sum }
            let length = shift.minutes * 60, ends = begins.addingTimeInterval(TimeInterval(length))
            if begins >= now { return sum + length }
            if clockedIn, ends > now { return sum + Int(ends.timeIntervalSince(now)) }
            return sum
        }
    }

    /// Recorded plus remaining, to the nearest half hour: it's an estimate, so it doesn't show minutes it can't know.
    public static func total(recorded: Int, remaining: Int) -> Int {
        let seconds = recorded + remaining, half = 1800
        return (seconds + half / 2) / half * half
    }

    static func instant(_ day: String, _ hhmm: String, _ calendar: Calendar) -> Date? {
        let d = day.split(separator: "-").compactMap { Int($0) }, t = hhmm.split(separator: ":").compactMap { Int($0) }
        guard d.count == 3, t.count >= 2 else { return nil }
        return calendar.date(from: DateComponents(year: d[0], month: d[1], day: d[2], hour: t[0], minute: t[1]))
    }
}
