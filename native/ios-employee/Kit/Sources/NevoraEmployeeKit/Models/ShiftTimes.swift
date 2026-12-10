import Foundation

/// Each active location's shift times (GET /owner/shift-times), as the web's Shift times page groups them: the hours a
/// location is staffed, how many people each needs, and on which days. Fill the week, the week's empty seats and the
/// staffing warnings all read these. Each location carries the version a save must name, so two editors (this phone and
/// the web) don't silently overwrite each other.
public struct OwnerShiftTimes: Decodable, Equatable, Sendable {
    public struct ShiftTime: Decodable, Equatable, Sendable, Identifiable, Hashable {
        /// "06:00"; a start is a quarter hour from 00:00 to 23:45.
        public let startTime: String
        /// "14:30", or "24:00" for midnight. A shift time never crosses midnight.
        public let endTime: String
        public let people: Int
        /// Some days need a different number of people (set on the web); `people` is the number most days use.
        public let mixedPeople: Bool
        /// Server day numbers (0 is Sunday), Monday first.
        public let days: [Int]
        public var id: String { "\(startTime)-\(endTime)" }
        public init(startTime: String, endTime: String, people: Int, mixedPeople: Bool = false, days: [Int]) {
            self.startTime = startTime; self.endTime = endTime; self.people = people; self.mixedPeople = mixedPeople; self.days = days
        }
    }

    public struct Location: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let name: String
        /// The location's people per shift, used where a day has no number of its own; nil until staffing is set.
        public let defaultPeople: Int?
        public let version: String
        public let shiftTimes: [ShiftTime]
    }

    public let observedAt: Date?
    public let locations: [Location]

    public func location(_ id: String) -> Location? { locations.first { $0.id == id } }
}

/// One shift time to add, change or remove (POST /owner/shift-times/{locationId}). Adding has no `previous`; changing
/// names the hours it had; removing is `previous` with no days. `expectedVersion` is the version the Owner saw.
public struct ShiftTimeDraft: Encodable, Equatable, Sendable {
    public struct Hours: Codable, Equatable, Sendable {
        public let startTime: String
        public let endTime: String
        public init(startTime: String, endTime: String) { self.startTime = startTime; self.endTime = endTime }
    }

    public let locationId: String
    public let operationId: UUID
    public let expectedVersion: String
    public let previous: Hours?
    public var startTime: String
    public var endTime: String
    public var people: Int
    public var days: [Int]

    public init(locationId: String, version: String, editing: OwnerShiftTimes.ShiftTime? = nil, startTime: String, endTime: String,
                people: Int, days: [Int], operationId: UUID = UUID()) {
        self.locationId = locationId; self.expectedVersion = version; self.operationId = operationId
        self.previous = editing.map { Hours(startTime: $0.startTime, endTime: $0.endTime) }
        self.startTime = startTime; self.endTime = endTime; self.people = people
        self.days = ShiftTimeDraft.mondayFirst.filter(days.contains)
    }

    /// Removes a shift time: its own hours as `previous`, and no days.
    public static func removing(_ shift: OwnerShiftTimes.ShiftTime, locationId: String, version: String) -> ShiftTimeDraft {
        ShiftTimeDraft(locationId: locationId, version: version, editing: shift, startTime: shift.startTime, endTime: shift.endTime,
                       people: max(1, min(100, shift.people)), days: [])
    }

    /// Monday first, the order of every row and the day picker. Server day numbers: 0 is Sunday.
    public static let mondayFirst = [1, 2, 3, 4, 5, 6, 0]

    /// Minutes from midnight; "24:00" is 1440.
    public static func minutes(_ hhmm: String) -> Int? {
        let parts = hhmm.split(separator: ":")
        guard parts.count == 2, parts[0].count == 2, parts[1].count == 2, let h = Int(parts[0]), let m = Int(parts[1]), m < 60 else { return nil }
        let total = h * 60 + m
        return total <= 1440 ? total : nil
    }

    public var isRemoval: Bool { previous != nil && days.isEmpty }

    /// Why the server would refuse this, before it's sent: `hours` (not quarter hours, or the end isn't after the start:
    /// no overnight), `people` (1 to 100), `days` (choose at least one).
    public var problem: String? {
        guard let start = Self.minutes(startTime), let end = Self.minutes(endTime), start < 1440, start % 15 == 0, end % 15 == 0, start < end else { return "hours" }
        if people < 1 || people > 100 { return "people" }
        if days.isEmpty && previous == nil { return "days" }
        return nil
    }

    enum CodingKeys: String, CodingKey { case operationId, expectedVersion, previous, startTime, endTime, people, days }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(expectedVersion, forKey: .expectedVersion)
        if let previous { try c.encode(previous, forKey: .previous) } else { try c.encodeNil(forKey: .previous) }
        try c.encode(startTime, forKey: .startTime)
        try c.encode(endTime, forKey: .endTime)
        try c.encode(people, forKey: .people)
        try c.encode(days, forKey: .days)
    }
}

extension APIClient {
    /// Each active location's shift times, default people per shift and save version.
    public func shiftTimes() async throws -> OwnerShiftTimes { try await get("api/mobile/v1/owner/shift-times") }

    /// Adds, changes or removes one shift time. `changed`: the location's shift times moved since they were read;
    /// `refused(duplicate)`: those hours already exist on one of the days; `refused(LOCATION_INACTIVE)`.
    public func saveShiftTime(_ draft: ShiftTimeDraft) async throws -> CommandOutcome {
        try await command("api/mobile/v1/owner/shift-times/\(Self.pathSegment(draft.locationId))", body: draft)
    }
}
