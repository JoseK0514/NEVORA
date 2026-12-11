import Foundation

/// A shift as the server reviewed it, plus `terms`: its identity for a request, sent back unchanged.
public struct ReviewedShift: Codable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    public let date: String
    public let startTime: String
    public let endTime: String
    public let location: String
    public let position: String?
    public let lead: Bool
    public let person: String?
    public let weekStart: String?
    public let terms: [String: String]
}

/// GET /employee/shifts/{id}/callout or /swap.
public struct ShiftChangeStart: Codable, Equatable, Sendable {
    public let state: String
    public let mode: String
    public let enabled: Bool
    public let partial: Bool
    public let timeZone: String
    public let allowed: Bool
    public let notice: String?
    public let source: ReviewedShift?
    public let targets: [ReviewedShift]
}

public struct ShiftChangeSummary: Codable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    /// swap, coverage or callout.
    public let kind: String
    /// requester, recipient or reporter.
    public let role: String
    public let status: String
    public let date: String
    public let createdAt: Date
    public let with: String?
    public let revision: Int?

    public var isWaiting: Bool { ["OPEN", "EMPLOYEE_PENDING", "MANAGER_PENDING", "PENDING"].contains(status) }
}

public struct PickUpShift: Codable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    public let revision: Int
    public let date: String
    public let startTime: String
    public let endTime: String
    public let location: String
    public let position: String?
    public let eligible: Bool
    public let notice: String?
    /// completed or pending when this person already asked for it.
    public let outcome: String?
}

/// GET /employee/shift-changes.
public struct ShiftChanges: Codable, Equatable, Sendable {
    public let state: String
    public let enabled: Bool
    public let intakeOpen: Bool
    public let timeZone: String
    public let incoming: [ShiftChangeSummary]
    public let activity: [ShiftChangeSummary]
    public let pickUp: [PickUpShift]
}

public struct ShiftChangeSlot: Codable, Equatable, Sendable, Hashable {
    public let date: String
    public let startTime: String
    public let endTime: String
    public let location: String
    public let position: String?
    public let lead: Bool
}

/// GET /employee/shift-changes/{id}: one request and what the server lets this person do with it now.
public struct ShiftChangeDetail: Codable, Equatable, Sendable {
    public struct Action: Codable, Equatable, Sendable, Hashable { public let kind: String; public let allowed: Bool; public let notice: String?; public let outcome: String? }
    public struct Event: Codable, Equatable, Sendable, Hashable { public let label: String; public let at: Date }
    public let state: String
    public let timeZone: String
    public let request: ShiftChangeSummary
    public let offered: ShiftChangeSlot?
    public let requested: ShiftChangeSlot?
    public let history: [Event]
    public let actions: [Action]
    public let notice: String?
    public let reason: String?
}

public enum CalloutReason: String, CaseIterable, Sendable, Identifiable {
    case illness = "ILLNESS", familyEmergency = "FAMILY_EMERGENCY", transportation = "TRANSPORTATION", school = "SCHOOL", personalEmergency = "PERSONAL_EMERGENCY", other = "OTHER"
    public var id: String { rawValue }
}

/// The JSON body of a shift change command. Keys follow the web command exactly; the server rejects extras.
public struct ShiftChangeCommand: Encodable, Sendable {
    let fields: [String: JSONValue]
    public let operationId: String

    public static func callout(_ shift: ReviewedShift, reason: CalloutReason, note: String, operationId: UUID = UUID()) -> ShiftChangeCommand {
        var f = shift.terms.mapValues(JSONValue.string)
        f["kind"] = .string("SUBMIT_CALLOUT"); f["reasonCode"] = .string(reason.rawValue)
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty { f["reasonNote"] = .string(trimmed) }
        return .init(fields: f, operationId: operationId.uuidString.lowercased())
    }

    public static func swap(_ shift: ReviewedShift, with target: ReviewedShift, operationId: UUID = UUID()) -> ShiftChangeCommand {
        var f = shift.terms.merging(target.terms) { a, _ in a }.mapValues(JSONValue.string)
        f["kind"] = .string("PROPOSE_SWAP")
        return .init(fields: f, operationId: operationId.uuidString.lowercased())
    }

    /// ACCEPT, DECLINE, CANCEL, WITHDRAW or CANCEL_CALLOUT on an existing request, at the revision on screen.
    public static func respond(_ kind: String, requestId: String, revision: Int, operationId: UUID = UUID()) -> ShiftChangeCommand {
        .init(fields: ["kind": .string(kind), "requestId": .string(requestId), "expectedRevision": .int(revision)], operationId: operationId.uuidString.lowercased())
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        for (k, v) in fields { try c.encode(v, forKey: AnyKey(k)) }
        try c.encode(operationId, forKey: AnyKey("operationId"))
    }
}

enum JSONValue: Encodable, Sendable {
    case string(String), int(Int)
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self { case .string(let s): try c.encode(s); case .int(let i): try c.encode(i) }
    }
}

struct AnyKey: CodingKey {
    var stringValue: String
    var intValue: Int? { nil }
    init(_ s: String) { stringValue = s }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { nil }
}
