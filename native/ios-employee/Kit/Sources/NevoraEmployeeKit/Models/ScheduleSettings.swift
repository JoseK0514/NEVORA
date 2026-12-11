import Foundation

/// The Owner's schedule settings on the phone (GET /owner/schedule-settings), a subset of the web's Scheduling rules:
/// each location's staffing, the request policy for trades and coverage, and the week start (read-only).
public struct OwnerScheduleSettings: Decodable, Equatable, Sendable {
    public struct Staffing: Decodable, Equatable, Sendable, Identifiable {
        public let locationId: String
        public let name: String
        /// People per shift when a shift time doesn't say; nil until set.
        public let people: Int?
        /// Every shift needs a Lead; nil until chosen.
        public let lead: Bool?
        public let version: String
        public var id: String { locationId }
        public var isSet: Bool { people != nil && lead != nil }
    }
    public struct RequestPolicy: Decodable, Equatable, Sendable {
        public let revision: Int
        /// "AUTOMATIC_WHEN_VALID", "MANAGER_REVIEW" or nil (not set: requests wait for a manager).
        public let mode: String?
        /// Ask at least this many minutes before the shift; nil is not decided.
        public let askMinutes: Int?
        /// Finish at least this many minutes before the shift; never more than askMinutes.
        public let finishMinutes: Int?
    }
    public struct Requests: Decodable, Equatable, Sendable {
        public let swap: RequestPolicy
        public let coverage: RequestPolicy
    }
    public let staffing: [Staffing]
    /// Nil when the policy couldn't be read; the rest still shows.
    public let requests: Requests?
    /// 0 Sunday to 6 Saturday; nil when it couldn't be read.
    public let weekStartsOn: Int?
}

public struct StaffingDraft: Encodable, Equatable, Sendable {
    public var locationId: String
    public var operationId = UUID()
    public var expectedVersion: String
    public var people: Int
    public var lead: Bool

    public init(_ staffing: OwnerScheduleSettings.Staffing, people: Int, lead: Bool) {
        locationId = staffing.locationId; expectedVersion = staffing.version; self.people = people; self.lead = lead
    }

    enum CodingKeys: String, CodingKey { case operationId, expectedVersion, people, lead }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(expectedVersion, forKey: .expectedVersion)
        try c.encode(people, forKey: .people)
        try c.encode(lead, forKey: .lead)
    }
}

public struct RequestPolicyDraft: Encodable, Equatable, Sendable {
    /// "swap" (trades) or "coverage".
    public var scope: String
    public var operationId = UUID()
    public var expectedRevision: Int
    public var mode: String?
    public var askMinutes: Int?
    public var finishMinutes: Int?

    public init(scope: String, from policy: OwnerScheduleSettings.RequestPolicy) {
        self.scope = scope; expectedRevision = policy.revision; mode = policy.mode; askMinutes = policy.askMinutes; finishMinutes = policy.finishMinutes
    }

    /// "order" when finishing would be asked earlier than asking, "range" when a number is out of the web's range.
    public var problem: String? {
        for value in [askMinutes, finishMinutes].compactMap({ $0 }) where value < 0 || value > 525_600 { return "range" }
        if let ask = askMinutes, let finish = finishMinutes, finish > ask { return "order" }
        return nil
    }

    enum CodingKeys: String, CodingKey { case operationId, expectedRevision, mode, askMinutes, finishMinutes }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(expectedRevision, forKey: .expectedRevision)
        if let mode { try c.encode(mode, forKey: .mode) } else { try c.encodeNil(forKey: .mode) }
        if let askMinutes { try c.encode(askMinutes, forKey: .askMinutes) } else { try c.encodeNil(forKey: .askMinutes) }
        if let finishMinutes { try c.encode(finishMinutes, forKey: .finishMinutes) } else { try c.encodeNil(forKey: .finishMinutes) }
    }
}

extension APIClient {
    public func scheduleSettings() async throws -> OwnerScheduleSettings { try await get("api/mobile/v1/owner/schedule-settings") }

    public func saveStaffing(_ draft: StaffingDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/schedule-settings/staffing/\(Self.pathSegment(draft.locationId))", body: draft)
    }

    public func saveRequestPolicy(_ draft: RequestPolicyDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/schedule-settings/requests/\(Self.pathSegment(draft.scope))", body: draft)
    }
}
