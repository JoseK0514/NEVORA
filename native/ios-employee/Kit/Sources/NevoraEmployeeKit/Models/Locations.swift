import Foundation

/// The Owner's locations (GET /owner/locations), open ones first, as on the web's Settings > Locations. A location has
/// a name, a short name for tight spaces, and an optional address; there is no per-location time zone.
public struct OwnerLocations: Decodable, Equatable, Sendable {
    public struct Location: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let name: String
        public let shortName: String
        public let address: String?
        public let active: Bool
        /// What an edit names, so one made from an older list comes back `changed`.
        public let version: String
        /// "ready", "setup" (Fill the week can't staff it yet) or "closed".
        public let state: String
        /// What's left before Fill the week can staff it: COVERAGE_NOT_CONFIGURED, STAFFING_NOT_CONFIGURED,
        /// NO_ELIGIBLE_EMPLOYEES or POSITION_REQUIREMENT_INVALID.
        public let setup: [String]
        /// Active people who can work here.
        public let people: Int
    }
    public let locations: [Location]

    public var open: [Location] { locations.filter(\.active) }
}

/// One add or edit. Without `locationId` it adds a location; with one it edits it, and `active: false` closes it.
public struct LocationDraft: Encodable, Equatable, Sendable {
    public var locationId: String?
    public var operationId: UUID
    public var expectedVersion: String?
    public var name: String
    public var shortName: String
    public var address: String
    public var active: Bool

    public init(locationId: String? = nil, operationId: UUID = UUID(), expectedVersion: String? = nil, name: String = "", shortName: String = "", address: String = "", active: Bool = true) {
        self.locationId = locationId; self.operationId = operationId; self.expectedVersion = expectedVersion
        self.name = name; self.shortName = shortName; self.address = address; self.active = active
    }

    /// An edit of this location as it reads now.
    public init(editing location: OwnerLocations.Location) {
        self.init(locationId: location.id, expectedVersion: location.version, name: location.name, shortName: location.shortName,
                  address: location.address ?? "", active: location.active)
    }

    public var isAdd: Bool { locationId == nil }

    /// "name", "shortName" or "address" when that field is outside the web's limits.
    public var problem: String? {
        func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
        let name = trimmed(name), short = trimmed(shortName), place = trimmed(address)
        if name.isEmpty || name.count > 160 { return "name" }
        if short.isEmpty || short.count > 48 { return "shortName" }
        if place.count > 300 || place.unicodeScalars.contains(where: { $0 != "\n" && $0.properties.generalCategory == .control }) { return "address" }
        return nil
    }

    /// The same content, ignoring the operation ID: a resend of the same draft keeps its ID.
    public func sameContent(as other: LocationDraft) -> Bool {
        var copy = other
        copy.operationId = operationId
        return copy == self
    }

    enum CodingKeys: String, CodingKey { case operationId, expectedVersion, name, shortName, address, active }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(name.trimmingCharacters(in: .whitespacesAndNewlines), forKey: .name)
        try c.encode(shortName.trimmingCharacters(in: .whitespacesAndNewlines), forKey: .shortName)
        let place = address.trimmingCharacters(in: .whitespacesAndNewlines)
        if place.isEmpty { try c.encodeNil(forKey: .address) } else { try c.encode(place, forKey: .address) }
        if !isAdd {
            try c.encode(expectedVersion ?? "", forKey: .expectedVersion)
            try c.encode(active, forKey: .active)
        }
    }
}

/// A location save's answer. A close the server refused says what must be finished first: SCHEDULE,
/// STAFFING_OPENINGS, OPEN_SHIFT_POSTINGS, OPEN_TIME, TIME_CORRECTIONS or SHIFT_REQUESTS.
public struct LocationSaveReply: Equatable, Sendable {
    public let outcome: CommandOutcome
    public let blockers: [String]
}

extension APIClient {
    public func locations() async throws -> OwnerLocations { try await get("api/mobile/v1/owner/locations") }

    public func saveLocation(_ draft: LocationDraft) async throws -> LocationSaveReply {
        let path = draft.locationId.map { "api/mobile/v1/owner/locations/\(Self.pathSegment($0))" } ?? "api/mobile/v1/owner/locations"
        let (data, status) = try await perform(path, method: "POST", body: draft, authorized: true)
        struct Refusal: Decodable { let blockers: [String]? }
        let outcome = try Self.outcome(status: status, data: data)
        let blockers = status == 422 ? ((try? JSONDecoder.nevora.decode(Refusal.self, from: data))?.blockers ?? []) : []
        return LocationSaveReply(outcome: outcome, blockers: blockers)
    }
}
