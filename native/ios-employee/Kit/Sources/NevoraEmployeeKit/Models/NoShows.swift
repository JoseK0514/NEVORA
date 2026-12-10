import Foundation

/// One person's no-show history for the Owner (GET /owner/team/{id}/no-shows): shifts recorded in Timecards as Didn't
/// work with No notice, newest first, twenty at a time. Read-only; decisions are made in Timecards.
public struct NoShowHistory: Decodable, Equatable, Sendable {
    public struct Record: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        /// The shift's business day, "2026-12-01".
        public let date: String
        public let location: String
        /// A punch overlaps this shift: check it in Timecards.
        public let punchNeedsReview: Bool
    }
    public let name: String
    public let records: [Record]
    /// The cursor for older records; nil at the end.
    public let next: String?
}

extension APIClient {
    /// The latest no-shows, or with `before`, the ones older than that cursor.
    public func noShows(employeeId: String, before: String? = nil) async throws -> NoShowHistory {
        let base = "api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/no-shows"
        return try await get(before.map { "\(base)/before/\(Self.pathSegment($0))" } ?? base)
    }
}
