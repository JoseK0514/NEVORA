import Foundation

/// The private calendar link (Phase 2, Dec 7, 2026). The server keeps every rule; these calls only read its answers.
extension APIClient {
    public func calendarLink() async throws -> CalendarLinkStatus { try await get("api/mobile/v1/employee/calendar") }

    /// One operationId covers a tap and its retries, so a lost reply never makes a second link.
    public func changeCalendarLink(_ command: CalendarLinkCommand, operationId: UUID, expectedGeneration: String?) async throws -> CalendarLinkOutcome {
        struct Body: Encodable {
            let kind: CalendarLinkCommand; let operationId: String; let expectedGeneration: String?
            // expectedGeneration is sent as null when there's none: the server checks the exact keys.
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(kind, forKey: .kind); try c.encode(operationId, forKey: .operationId)
                try c.encode(expectedGeneration, forKey: .expectedGeneration)
            }
            enum CodingKeys: String, CodingKey { case kind, operationId, expectedGeneration }
        }
        struct Reply: Decodable { let state: String; let path: String?; let generation: String? }
        let body = Body(kind: command, operationId: operationId.uuidString.lowercased(), expectedGeneration: expectedGeneration)
        let (data, status) = try await perform("api/mobile/v1/employee/calendar", method: "POST", body: body, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "created"):
            guard let path = reply?.path, let generation = reply?.generation, let feed = feedURL(path) else { throw APIError.unreadable }
            return .created(feed: feed, generation: generation)
        case (200, "shown_before"):
            guard let generation = reply?.generation else { throw APIError.unreadable }
            return .shownBefore(generation: generation)
        case (200, "off"):
            guard let generation = reply?.generation else { throw APIError.unreadable }
            return .off(generation: generation)
        case (409, "changed"): return .changed
        case (422, "no_locations"): return .noLocations
        case (503, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    /// The feed on the company host this session talks to. Only the server's own feed path is accepted.
    func feedURL(_ path: String) -> URL? {
        guard path.hasPrefix("/api/calendar/"), path.hasSuffix("/schedule.ics"),
              path.dropFirst("/api/calendar/".count).dropLast("/schedule.ics".count).allSatisfy({ $0.isLetter && $0.isASCII || $0.isNumber && $0.isASCII || "_-.".contains($0) }),
              path.count > "/api/calendar//schedule.ics".count + 19 else { return nil }
        return base(.company, authorized: true).endpoint(String(path.dropFirst()))
    }
}
