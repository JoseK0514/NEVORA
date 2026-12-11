import Foundation

/// The week's open places from today on (GET /owner/coverage/weeks/{week}), by location, each with up to five people
/// who could fill it, best first, as the web's Find cover ranks them. Filling one is an ordinary new shift.
public struct OwnerCoverage: Decodable, Equatable, Sendable {
    public struct Location: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let name: String
        public let gaps: [Gap]
    }
    public struct Gap: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let date: String
        public let startTime: String
        public let endTime: String
        /// How many people this place still needs.
        public let openPlaces: Int
        /// It still needs a Lead: a shift made from it is a Lead shift.
        public let needsLead: Bool
        /// It still needs this position: a shift made from it has it.
        public let positionId: String?
        public let positionName: String?
        /// The week is published: a new shift shows after the change is published.
        public let published: Bool
        public let candidates: [Candidate]
        /// Others the rules allow, past the five shown.
        public let moreCandidates: Int
    }
    public struct Candidate: Decodable, Equatable, Sendable, Identifiable {
        public let employeeId: String
        public let name: String
        public let scheduledHours: Double
        public let targetHours: Double?
        public var id: String { employeeId }
    }
    public let weekStart: String
    public let today: String
    public let locations: [Location]

    public var openPlaces: Int { locations.reduce(0) { $0 + $1.gaps.reduce(0) { $0 + $1.openPlaces } } }
}

extension OwnerCoverage.Location {
    /// The same location with only these places (the app drops windows that already ended today).
    public func keeping(_ gaps: [OwnerCoverage.Gap]) -> OwnerCoverage.Location { .init(id: id, name: name, gaps: gaps) }
}

extension OwnerCoverage.Gap {
    /// The new shift that fills this place with one person.
    public func shift(for employeeId: String, at locationId: String) -> ShiftDraft {
        ShiftDraft(employeeId: employeeId, locationId: locationId, date: date, startTime: startTime, endTime: endTime == "24:00" ? "00:00" : endTime,
                   positionId: positionId, isLead: needsLead)
    }
}

extension APIClient {
    public func coverage(week: String) async throws -> OwnerCoverage {
        try await get("api/mobile/v1/owner/coverage/weeks/\(Self.pathSegment(week))")
    }
}
