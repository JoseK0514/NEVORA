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
