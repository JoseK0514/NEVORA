import Foundation

// The Owner's Schedule on the phone. The server keeps every rule (who may edit, conflicts, versions, publishing);
// these types carry what it says, and the shift values the Owner sends back.

/// How far along a location's week is.
public enum WeekStatus: String, Decodable, Sendable { case none, draft, published }

/// A location on the schedule.
public struct WeekLocation: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
    public let shortName: String
    public let status: WeekStatus
}

/// Someone who can be scheduled: where, in which positions, and the minutes they have this week.
public struct WeekPerson: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
    public let minutes: Int
    public let locationIds: [String]
    public let positionIds: [String]
}

/// What the people on the schedule have seen of a shift.
public enum ShiftMark: String, Decodable, Sendable {
    /// In a week that isn't published yet.
    case draft
    /// In a published week, edited since; people see the change when the Owner publishes.
    case changed
    /// What people see.
    case published
}

public struct OwnerShift: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    /// The version this screen shows. Edits and deletes are checked against it.
    public let version: String
    public let employeeId: String
    public let employeeName: String
    public let locationId: String
    public let date: String
    public let startTime: String
    public let endTime: String
    public let positionId: String?
    public let positionName: String?
    public let notes: String?
    public let isLead: Bool
    public let calledOut: Bool
    public let state: ShiftMark

    public var minutes: Int { ShiftDraft.minutes(startTime, endTime) }
    public var draft: ShiftDraft {
        ShiftDraft(employeeId: employeeId, locationId: locationId, date: date, startTime: startTime, endTime: endTime, positionId: positionId, notes: notes, isLead: isLead)
    }
}

/// A shift removed from a published week; people see it gone when the Owner publishes.
public struct RemovedShift: Decodable, Equatable, Sendable, Hashable {
    public let shiftId: String?
    public let employeeId: String
    public let employeeName: String
    public let locationId: String
    public let date: String
    public let startTime: String
    public let endTime: String
}

public struct PublishNeed: Decodable, Equatable, Sendable {
    public let draftLocations: Int
    public let heldChanges: Int
    public let needed: Bool
}

/// One week at every location.
public struct OwnerWeek: Decodable, Equatable, Sendable {
    public let weekStart: String
    public let currentWeekStart: String
    public let today: String
    public let timeZone: String
    public let locations: [WeekLocation]
    public let positions: [NamedItem]
    public let people: [WeekPerson]
    public let shifts: [OwnerShift]
    public let removed: [RemovedShift]
    public let publish: PublishNeed

    public func shifts(at locationId: String?) -> [OwnerShift] {
        guard let locationId else { return shifts }
        return shifts.filter { $0.locationId == locationId }
    }
    public func person(_ id: String) -> WeekPerson? { people.first { $0.id == id } }
    public func location(_ id: String) -> WeekLocation? { locations.first { $0.id == id } }
    /// Nothing at all planned yet, at any location.
    public var isEmpty: Bool { shifts.isEmpty && removed.isEmpty }
    public var draftCount: Int { shifts.filter { $0.state == .draft }.count }
}

/// The shift editor's values; the same fields as the web's shift form.
public struct ShiftDraft: Codable, Equatable, Sendable, Hashable {
    public var employeeId: String
    public var locationId: String
    public var date: String
    public var startTime: String
    public var endTime: String
    public var positionId: String?
    public var notes: String?
    public var isLead: Bool

    public init(employeeId: String = "", locationId: String = "", date: String = "", startTime: String = "09:00", endTime: String = "17:00",
                positionId: String? = nil, notes: String? = nil, isLead: Bool = false) {
        self.employeeId = employeeId; self.locationId = locationId; self.date = date; self.startTime = startTime; self.endTime = endTime
        self.positionId = positionId; self.notes = notes; self.isLead = isLead
    }

    /// Ready to check and save: a person, a location, a day and two different times.
    public var isComplete: Bool { !employeeId.isEmpty && !locationId.isEmpty && !date.isEmpty && startTime != endTime }
    public var minutes: Int { Self.minutes(startTime, endTime) }

    /// Overnight shifts end the next day, as on the web.
    public static func minutes(_ start: String, _ end: String) -> Int {
        func value(_ time: String) -> Int { let p = time.prefix(5).split(separator: ":").compactMap { Int($0) }; return p.count == 2 ? p[0] * 60 + p[1] : 0 }
        let d = value(end) - value(start)
        return d < 0 ? d + 1440 : d
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(employeeId, forKey: .employeeId); try c.encode(locationId, forKey: .locationId); try c.encode(date, forKey: .date)
        try c.encode(startTime, forKey: .startTime); try c.encode(endTime, forKey: .endTime)
        try c.encode(positionId, forKey: .positionId)
        let note = notes?.trimmingCharacters(in: .whitespacesAndNewlines)
        try c.encode(note?.isEmpty == false ? note : nil, forKey: .notes)
        try c.encode(isLead, forKey: .isLead)
    }
}

/// A conflict the web's validator found. Blocking ones stop the save; the rest are for the Owner to know.
public struct ShiftIssue: Decodable, Equatable, Sendable, Hashable {
    public let code: String
    public let blocking: Bool
    public init(code: String, blocking: Bool) { self.code = code; self.blocking = blocking }
}

public enum ShiftWriteOutcome: Equatable, Sendable {
    case saved(id: String, warnings: [String])
    /// Someone changed the shift since this screen read it. The store reloads the week.
    case changed
    /// The rules said no; the reason is the web's code.
    case refused(reason: String)
    case unknown
}

/// A row Copy last week reports on.
public struct CopyRow: Decodable, Equatable, Sendable, Hashable {
    public let employeeName: String?
    public let locationId: String?
    public let locationName: String?
    public let date: String?
    public let startTime: String?
    public let endTime: String?
    public let reason: String?
    public let codes: [String]?
}

/// What Copy last week adds (or added), what was already there, and what couldn't copy and why.
public struct CopySummary: Decodable, Equatable, Sendable {
    public let shifts: Int
    public let minutes: Int
    public let people: Int
    public let already: Int
    public let skipped: [CopyRow]
    public let warnings: [CopyRow]
}

public enum CopyOutcome: Equatable, Sendable {
    case copied(CopySummary)
    case unknown
}

public struct ShiftLine: Decodable, Equatable, Sendable, Hashable {
    public let date: String
    public let startTime: String
    public let endTime: String
    public let locationId: String
}

public struct LineChange: Decodable, Equatable, Sendable, Hashable {
    public let before: ShiftLine
    public let after: ShiftLine
}

/// What changes for one person when the week is published.
public struct PublishPerson: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let employeeId: String
    public let name: String?
    public let added: [ShiftLine]
    public let removed: [ShiftLine]
    public let changed: [LineChange]
    public var id: String { employeeId }
    public var count: Int { added.count + removed.count + changed.count }
}

/// The web's readiness warnings for one location, shown before publishing.
public struct ReadinessWarning: Decodable, Equatable, Sendable, Hashable {
    public let locationId: String
    public let coverageGaps: Int
    public let missingLeads: Int
    public let underTarget: Int
    public let overTarget: Int
    public let needsSetup: Bool
}

/// The publish review: what changes for whom, and the version Publish is checked against.
public struct PublishReview: Decodable, Equatable, Sendable {
    public let version: String
    public let draftLocationIds: [String]
    public let hasChanges: Bool
    public let people: [PublishPerson]
    public let warnings: [ReadinessWarning]
}

public enum PublishOutcome: Equatable, Sendable {
    case published(revision: Int, people: Int)
    /// The week changed after the review. Review it again.
    case changed
    case refused(reason: String)
    case unknown
}

struct ShiftWriteReply: Decodable { let state: String; let id: String?; let warnings: [String]?; let reason: String? }

extension APIClient {
    /// "current" or a Monday.
    public func ownerWeek(_ week: String) async throws -> OwnerWeek { try await get("api/mobile/v1/owner/schedule/weeks/\(week)") }

    /// The web's conflicts for a new or edited shift. Writes nothing.
    public func checkShift(week: String, _ draft: ShiftDraft, editing shiftId: String?) async throws -> [ShiftIssue] {
        struct Body: Encodable { let shift: ShiftDraft; let shiftId: String? }
        struct Reply: Decodable { let issues: [ShiftIssue] }
        let (data, status) = try await perform("api/mobile/v1/owner/schedule/weeks/\(week)/shifts/check", method: "POST", body: Body(shift: draft, shiftId: shiftId), authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(Reply.self, from: data).issues } catch { throw APIError.unreadable }
    }

    public func createShift(week: String, _ draft: ShiftDraft, operationId: UUID) async throws -> ShiftWriteOutcome {
        struct Body: Encodable { let operationId: String; let shift: ShiftDraft }
        return try await shiftWrite("api/mobile/v1/owner/schedule/weeks/\(week)/shifts", body: Body(operationId: operationId.lowercased, shift: draft))
    }

    public func editShift(_ id: String, _ draft: ShiftDraft, expectedVersion: String) async throws -> ShiftWriteOutcome {
        struct Body: Encodable { let expectedVersion: String; let shift: ShiftDraft }
        return try await shiftWrite("api/mobile/v1/owner/schedule/shifts/\(id)", body: Body(expectedVersion: expectedVersion, shift: draft))
    }

    public func deleteShift(_ id: String, expectedVersion: String) async throws -> ShiftWriteOutcome {
        struct Body: Encodable { let expectedVersion: String }
        return try await shiftWrite("api/mobile/v1/owner/schedule/shifts/\(id)/delete", body: Body(expectedVersion: expectedVersion))
    }

    public func copyPreview(week: String) async throws -> CopySummary { try await get("api/mobile/v1/owner/schedule/weeks/\(week)/copy") }

    public func copyLastWeek(into week: String, operationId: UUID) async throws -> CopyOutcome {
        struct Body: Encodable { let operationId: String }
        let (data, status) = try await perform("api/mobile/v1/owner/schedule/weeks/\(week)/copy", method: "POST", body: Body(operationId: operationId.lowercased), authorized: true)
        switch status {
        case 200:
            do { return .copied(try JSONDecoder.nevora.decode(CopySummary.self, from: data)) } catch { throw APIError.unreadable }
        case 202: return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    public func publishReview(week: String) async throws -> PublishReview { try await get("api/mobile/v1/owner/schedule/weeks/\(week)/publish") }

    public func publish(week: String, expectedVersion: String, operationId: UUID) async throws -> PublishOutcome {
        struct Body: Encodable { let operationId: String; let expectedVersion: String }
        struct Reply: Decodable { let state: String; let revision: Int?; let people: Int?; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/schedule/weeks/\(week)/publish", method: "POST",
                                               body: Body(operationId: operationId.lowercased, expectedVersion: expectedVersion), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .published(revision: reply?.revision ?? 0, people: reply?.people ?? 0)
        case (409, "changed"): return .changed
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    private func shiftWrite<B: Encodable>(_ path: String, body: B) async throws -> ShiftWriteOutcome {
        let (data, status) = try await perform(path, method: "POST", body: body, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(ShiftWriteReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .saved(id: reply?.id ?? "", warnings: reply?.warnings ?? [])
        case (409, "changed"): return .changed
        case (422, "refused"): return .refused(reason: reply?.reason ?? "")
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }
}
