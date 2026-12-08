import Foundation

/// GET /employee/time-off. Waiting and Decided arrive from one read, so switching between them never waits on the network.
public struct TimeOffList: Codable, Equatable, Sendable {
    public let state: String
    public let enabled: Bool
    public let timeZone: String
    public let waiting: [TimeOffRequest]
    public let decided: [TimeOffRequest]
}

public struct TimeOffRequest: Codable, Equatable, Sendable, Identifiable, Hashable {
    public enum Status: String, Codable, Sendable { case pending = "PENDING", approved = "APPROVED", denied = "DENIED", cancelled = "CANCELLED", withdrawn = "WITHDRAWN" }
    public struct PaidTimeOff: Codable, Equatable, Sendable, Hashable { public let label: String?; public let minutes: Int }

    public let id: String
    public let startDate: String
    public let endDate: String
    public let startTime: String?
    public let endTime: String?
    public let note: String?
    public let status: Status
    public let requestedAt: Date
    public let decidedAt: Date?
    public let decidedBy: String?
    public let declineNote: String?
    public let paidTimeOff: PaidTimeOff?
    public let canWithdraw: Bool
    /// The Owner added this time off for themselves: it was approved as it was saved, with no one else to decide it.
    public let ownChange: Bool?

    public var isOwnChange: Bool { ownChange == true }
    public var isPartialDay: Bool { startTime != nil && endTime != nil }
    /// Calendar days the request covers.
    public var days: Int {
        guard let a = CalendarMath.date(startDate), let b = CalendarMath.date(endDate) else { return 1 }
        return (CalendarMath.calendar.dateComponents([.day], from: a, to: b).day ?? 0) + 1
    }
}

/// A new time-off request. `requestId` is made once per request and reused on every retry, so a resend never files two.
public struct TimeOffDraft: Codable, Equatable, Sendable {
    public let requestId: String
    public var startDate: String
    public var endDate: String
    public var startTime: String?
    public var endTime: String?
    public var note: String

    public init(requestId: UUID = UUID(), startDate: String, endDate: String, startTime: String? = nil, endTime: String? = nil, note: String = "") {
        self.requestId = requestId.uuidString.lowercased()
        self.startDate = startDate; self.endDate = endDate; self.startTime = startTime; self.endTime = endTime; self.note = note
    }

    enum CodingKeys: String, CodingKey { case requestId, startDate, endDate, startTime, endTime, note }
    /// The server rejects unknown or missing keys, so nulls are sent explicitly.
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(requestId, forKey: .requestId); try c.encode(startDate, forKey: .startDate); try c.encode(endDate, forKey: .endDate)
        if let startTime { try c.encode(startTime, forKey: .startTime) } else { try c.encodeNil(forKey: .startTime) }
        if let endTime { try c.encode(endTime, forKey: .endTime) } else { try c.encodeNil(forKey: .endTime) }
        try c.encode(note.trimmingCharacters(in: .whitespacesAndNewlines), forKey: .note)
    }

    /// What the server will refuse, checked first so the form can point at the field. The server still decides.
    public var problem: Problem? {
        guard startDate <= endDate else { return .endBeforeStart }
        if startTime != nil || endTime != nil {
            guard startDate == endDate else { return .partialDayNeedsOneDate }
            guard let s = startTime, let e = endTime, s < e else { return .endBeforeStart }
        }
        if note.trimmingCharacters(in: .whitespacesAndNewlines).count > 250 { return .noteTooLong }
        return nil
    }

    public enum Problem: Equatable, Sendable { case endBeforeStart, partialDayNeedsOneDate, noteTooLong }
}

/// The Owner's own time off (POST /owner/requests/own-time-off): the web's planning command, with its kind. The server
/// takes the person from the session and saves it approved.
public struct OwnTimeOffDraft: Encodable, Equatable, Sendable {
    public let draft: TimeOffDraft
    public init(_ draft: TimeOffDraft) { self.draft = draft }

    enum CodingKeys: String, CodingKey { case kind }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode("request", forKey: .kind)
        try draft.encode(to: encoder)
    }
}
