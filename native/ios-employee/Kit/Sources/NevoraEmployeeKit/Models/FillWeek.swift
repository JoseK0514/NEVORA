import Foundation

/// Fill the week (Codex contract "Fill the week on iPhone", Dec 8, 2026): the web's planner drafts shifts for a draft
/// week from the company's staffing needs. It never publishes; the Owner reviews the draft and publishes as usual.
/// POST /api/mobile/v1/owner/schedule/weeks/{weekStart}/generate.
public enum FillMode: String, Codable, Sendable, CaseIterable {
    /// Keeps every shift and adds people where coverage is short.
    case fillGaps = "FILL_GAPS_ONLY"
    /// Plans the draft again from the staffing needs; it can add, move or remove draft shifts.
    case buildWeek = "BUILD_WEEK"
}

/// What the planner did.
public struct FillResult: Decodable, Equatable, Sendable {
    public enum Status: String, Decodable, Sendable {
        /// Every staffing need it could see is covered.
        case complete = "COMPLETE"
        /// Some needs are still short.
        case partial = "PARTIAL"
        /// Nothing could be planned: the locations need setup.
        case invalid = "INVALID"
        /// The planner stopped at its search limit; what it found is saved.
        case limit = "BUDGET_EXHAUSTED"
        case unknown
        public init(from decoder: Decoder) throws {
            self = Status(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
        }
    }

    public struct Coverage: Decodable, Equatable, Sendable {
        public let requiredMinutes: Int
        public let coveredMinutes: Int
        /// Share of the scheduled periods that are fully staffed, 0 to 100. Nil when no staffing needs are set.
        public let percentage: Double?
        public let unavailable: Bool
        public init(requiredMinutes: Int, coveredMinutes: Int, percentage: Double?, unavailable: Bool) {
            self.requiredMinutes = requiredMinutes; self.coveredMinutes = coveredMinutes; self.percentage = percentage; self.unavailable = unavailable
        }
        enum CodingKeys: String, CodingKey { case requiredMinutes, coveredMinutes, percentage, unavailable }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            requiredMinutes = try c.decodeIfPresent(Int.self, forKey: .requiredMinutes) ?? 0
            coveredMinutes = try c.decodeIfPresent(Int.self, forKey: .coveredMinutes) ?? 0
            percentage = try c.decodeIfPresent(Double.self, forKey: .percentage)
            unavailable = try c.decodeIfPresent(Bool.self, forKey: .unavailable) ?? false
        }
        /// The rounded figure to show, or nil when there is nothing measured.
        public var shown: Int? { unavailable ? nil : percentage.map { Int($0.rounded()) } }
    }

    public struct Summary: Decodable, Equatable, Sendable {
        public let added: Int
        public let removed: Int
        public let preserved: Int
        public let coverage: Coverage
    }

    /// A period that is still short.
    public struct Gap: Decodable, Equatable, Sendable {
        public struct Position: Decodable, Equatable, Sendable { public let positionId: String; public let missing: Int }
        public let locationId: String
        public let date: String
        public let startTime: String
        public let endTime: String
        public let missingStaff: Int
        public let missingLead: Bool
        public let positions: [Position]
        enum CodingKeys: String, CodingKey { case locationId, date, startTime, endTime, missingStaff, missingLead, positions }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            locationId = try c.decode(String.self, forKey: .locationId)
            date = try c.decode(String.self, forKey: .date)
            startTime = try c.decode(String.self, forKey: .startTime)
            endTime = try c.decode(String.self, forKey: .endTime)
            missingStaff = try c.decodeIfPresent(Int.self, forKey: .missingStaff) ?? 0
            missingLead = try c.decodeIfPresent(Bool.self, forKey: .missingLead) ?? false
            positions = try c.decodeIfPresent([Position].self, forKey: .positions) ?? []
        }
    }

    public struct Warning: Decodable, Equatable, Sendable { public let code: String }

    /// A location the planner skipped because its setup isn't finished.
    public struct SetupException: Decodable, Equatable, Sendable {
        public struct Issue: Decodable, Equatable, Sendable { public let code: String }
        public let locationId: String
        public let issues: [Issue]
    }

    public let status: Status
    public let undoToken: String?
    public let changed: Bool
    public let mode: FillMode?
    public let locationIds: [String]
    public let summary: Summary
    public let gaps: [Gap]
    public let warnings: [Warning]
    public let setupExceptions: [SetupException]

    enum CodingKeys: String, CodingKey { case status, changed, undoToken, mode, locationIds, summary, gaps, warnings, setupExceptions }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        status = try c.decode(Status.self, forKey: .status)
        undoToken = try c.decodeIfPresent(String.self, forKey: .undoToken)
        changed = try c.decodeIfPresent(Bool.self, forKey: .changed) ?? false
        mode = try? c.decodeIfPresent(FillMode.self, forKey: .mode)
        locationIds = try c.decodeIfPresent([String].self, forKey: .locationIds) ?? []
        summary = try c.decode(Summary.self, forKey: .summary)
        gaps = (try c.decodeIfPresent([Lenient<Gap>].self, forKey: .gaps) ?? []).compactMap(\.value)
        warnings = (try c.decodeIfPresent([Lenient<Warning>].self, forKey: .warnings) ?? []).compactMap(\.value)
        setupExceptions = (try c.decodeIfPresent([Lenient<SetupException>].self, forKey: .setupExceptions) ?? []).compactMap(\.value)
    }

    /// The gaps in day and time order.
    public var orderedGaps: [Gap] { gaps.sorted { ($0.date, $0.startTime, $0.locationId) < ($1.date, $1.startTime, $1.locationId) } }
}

private struct Lenient<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}

/// The answer to a Fill the week request. Access and a server that isn't there are thrown as APIError.
public enum FillOutcome: Equatable, Sendable {
    case done(FillResult)
    /// Something on the schedule changed while the planner worked. Nothing was saved.
    case changed
    /// A location in the request is published, not a draft. The names are the server's.
    case notDraft(locations: [String])
    /// The server couldn't confirm what happened. Read the week before trying again.
    case unknown

    static func read(status: Int, data: Data) -> FillOutcome? {
        struct Reply: Decodable { let state: String; let reason: String?; let locations: [String]?; let result: FillResult? }
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { return status == 202 ? .unknown : nil }
        switch (status, reply.state) {
        case (200, "done"): return reply.result.map(FillOutcome.done)
        case (409, "changed"): return .changed
        case (422, "refused") where reply.reason == "TARGET_NOT_DRAFT": return .notDraft(locations: reply.locations ?? [])
        case (202, _): return .unknown
        default: return nil
        }
    }
}

extension APIClient {
    public func undoFill(_ week: String, token: String) async throws -> ShiftWriteOutcome {
        struct Body: Encodable { let undoToken: String }
        let (data, status) = try await perform("api/mobile/v1/owner/schedule/weeks/\(week)/generate/undo", method: "POST", body: Body(undoToken: token), authorized: true)
        if status == 200 {
            struct Reply: Decodable { let state: String }
            guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data), reply.state == "done" else { throw APIError.unreadable }
            return .saved(id: token, warnings: [])
        }
        if status == 409 { return .changed }
        if status == 202 { return .unknown }
        throw Self.error(status: status, data: data)
    }

    /// Runs the planner on the week's draft. A nil location means every location.
    public func fillWeek(_ week: String, mode: FillMode, locationId: String?) async throws -> FillOutcome {
        struct Body: Encodable { let mode: FillMode; let scope: String; let locationId: String? }
        let body = Body(mode: mode, scope: locationId == nil ? "ALL" : "SELECTED", locationId: locationId)
        let (data, status) = try await perform("api/mobile/v1/owner/schedule/weeks/\(week)/generate", method: "POST", body: body, authorized: true)
        if let outcome = FillOutcome.read(status: status, data: data) { return outcome }
        if status == 200 { throw APIError.unreadable }
        throw Self.error(status: status, data: data)
    }
}
