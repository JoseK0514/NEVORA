import Foundation

/// Open shifts (Codex contract "Open shifts on iPhone", Dec 8, 2026). The Owner posts a shift no one has, people who can
/// work it claim it, and a claim the company's rules hold waits for the Owner's confirmation, which happens when the
/// Owner publishes that week (GET/POST /owner/schedule/weeks/{weekStart}/publish). The server keeps every rule.
public struct OpenShift: Decodable, Equatable, Sendable, Identifiable {
    public enum State: String, Decodable, Sendable {
        case open, filled, expired, withdrawn
        case unknown
        public init(from decoder: Decoder) throws {
            self = State(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
        }
    }

    public struct Claimant: Decodable, Equatable, Sendable {
        public let id: String
        public let name: String
        public init(id: String, name: String) { self.id = id; self.name = name }
    }

    public let id: String
    public let locationId: String
    public let locationName: String
    public let positionId: String
    public let positionName: String
    /// The business day, "2026-12-12".
    public let date: String
    /// "14:00"; an end of "24:00" is midnight.
    public let startTime: String
    public let endTime: String
    public let state: State
    /// Claimed, and waiting for the Owner to confirm it by publishing the week.
    public let pendingOwnerConfirmation: Bool
    /// Who took it. Only the Owner's list carries it.
    public let claimant: Claimant?

    enum CodingKeys: String, CodingKey {
        case id, locationId, locationName, positionId, positionName, date, startTime, endTime, state, pendingOwnerConfirmation, claimant
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        locationId = try c.decode(String.self, forKey: .locationId)
        locationName = try c.decode(String.self, forKey: .locationName)
        positionId = try c.decode(String.self, forKey: .positionId)
        positionName = try c.decode(String.self, forKey: .positionName)
        date = try c.decode(String.self, forKey: .date)
        startTime = try c.decode(String.self, forKey: .startTime)
        endTime = try c.decode(String.self, forKey: .endTime)
        state = try c.decode(State.self, forKey: .state)
        pendingOwnerConfirmation = try c.decodeIfPresent(Bool.self, forKey: .pendingOwnerConfirmation) ?? false
        claimant = try c.decodeIfPresent(Claimant.self, forKey: .claimant)
    }

    public init(id: String, locationId: String = "loc", locationName: String, positionId: String = "pos", positionName: String,
                date: String, startTime: String, endTime: String, state: State = .open, pendingOwnerConfirmation: Bool = false,
                claimant: Claimant? = nil) {
        self.id = id; self.locationId = locationId; self.locationName = locationName; self.positionId = positionId
        self.positionName = positionName; self.date = date; self.startTime = startTime; self.endTime = endTime
        self.state = state; self.pendingOwnerConfirmation = pendingOwnerConfirmation; self.claimant = claimant
    }

    /// Someone can still take it.
    public var isOpen: Bool { state == .open }
    /// Taken and on the schedule (or on its way there once the week is published), not waiting on the Owner.
    public var isTaken: Bool { state == .filled && !pendingOwnerConfirmation }
    /// Ended without anyone: withdrawn or started while still open.
    public var isClosed: Bool { state == .expired || state == .withdrawn }
    /// The Monday of the shift's week, which is the week the Owner publishes to confirm a claim.
    public var weekStart: String? { OpenShift.monday(of: date) }

    /// Shift length in minutes; an end at or before the start runs past midnight.
    public var minutes: Int {
        func value(_ hhmm: String) -> Int? {
            let parts = hhmm.split(separator: ":").compactMap { Int($0) }
            return parts.count == 2 ? parts[0] * 60 + parts[1] : nil
        }
        guard let start = value(startTime), let end = value(endTime) else { return 0 }
        return end > start ? end - start : end + 1440 - start
    }

    static func monday(of day: String) -> String? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        let formatter = DateFormatter()
        formatter.calendar = calendar; formatter.timeZone = .gmt; formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        guard let date = formatter.date(from: day) else { return nil }
        let weekday = calendar.component(.weekday, from: date) // Sunday 1 … Saturday 7
        let back = (weekday + 5) % 7
        return calendar.date(byAdding: .day, value: -back, to: date).map { formatter.string(from: $0) }
    }
}

/// What GET /{owner|employee}/open-shifts returns. An Employee's list has no locations or positions to post with.
public struct OpenShiftBoard: Decodable, Equatable, Sendable {
    public struct Choice: Decodable, Equatable, Sendable, Identifiable, Hashable {
        public let id: String
        public let name: String
        public init(id: String, name: String) { self.id = id; self.name = name }
    }

    public let locations: [Choice]
    public let positions: [Choice]
    public let shifts: [OpenShift]

    enum CodingKeys: String, CodingKey { case locations, positions, shifts }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        locations = try c.decodeIfPresent([Choice].self, forKey: .locations) ?? []
        positions = try c.decodeIfPresent([Choice].self, forKey: .positions) ?? []
        // One posting the app can't read is dropped rather than losing the whole list.
        shifts = (try c.decodeIfPresent([Lossy<OpenShift>].self, forKey: .shifts) ?? []).compactMap(\.value)
    }

    public init(locations: [Choice] = [], positions: [Choice] = [], shifts: [OpenShift]) {
        self.locations = locations; self.positions = positions; self.shifts = shifts
    }

    static func ordered(_ a: OpenShift, _ b: OpenShift) -> Bool { (a.date, a.startTime, a.id) < (b.date, b.startTime, b.id) }

    /// Owner: claims waiting for the Owner's confirmation, soonest first.
    public var waiting: [OpenShift] { shifts.filter(\.pendingOwnerConfirmation).sorted(by: Self.ordered) }
    /// Still open for someone to take, soonest first.
    public var open: [OpenShift] { shifts.filter { $0.isOpen && !$0.pendingOwnerConfirmation }.sorted(by: Self.ordered) }
    /// Taken, withdrawn or started without anyone, latest first.
    public var settled: [OpenShift] {
        shifts.filter { !$0.isOpen && !$0.pendingOwnerConfirmation }.sorted { Self.ordered($1, $0) }
    }
}

private struct Lossy<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}

/// A new posting. Its ID is made once, when the form opens, so a retry after a lost answer never posts it twice.
public struct OpenShiftDraft: Equatable, Sendable {
    public let id: UUID
    public var locationId: String
    public var positionId: String
    public var date: String
    public var startTime: String
    public var endTime: String

    public init(id: UUID = UUID(), locationId: String = "", positionId: String = "", date: String = "", startTime: String = "09:00",
                endTime: String = "17:00") {
        self.id = id; self.locationId = locationId; self.positionId = positionId; self.date = date
        self.startTime = startTime; self.endTime = endTime
    }

    public var isComplete: Bool { !locationId.isEmpty && !positionId.isEmpty && !date.isEmpty && startTime != endTime }

    /// What the server reads: exactly seven keys. A shift that ends at midnight ends at "24:00".
    struct Body: Encodable, Equatable {
        let kind = "post"
        let id: String
        let locationId: String
        let positionId: String
        let date: String
        let startTime: String
        let endTime: String
    }

    var body: Body {
        Body(id: id.uuidString.lowercased(), locationId: locationId, positionId: positionId, date: date, startTime: startTime,
             endTime: endTime == "00:00" ? "24:00" : endTime)
    }
}

/// The answer to a post, withdraw or claim. Access, a missing posting and a server that isn't there are thrown as APIError.
public enum OpenShiftOutcome: Equatable, Sendable {
    public enum Visibility: String, Sendable { case published, draft, pending }
    case posted
    case withdrawn
    case claimed(Visibility)
    /// Someone else took it first.
    case filled
    /// The shift has started.
    case expired
    /// The Owner withdrew the posting before this claim reached NEVORA.
    case gone
    /// The posting or the schedule changed since this screen read it.
    case conflict
    /// The schedule's rules don't allow it now; the reason is the server's code.
    case ineligible(reason: String)
    /// The server couldn't confirm the result. Sending the same ID again is safe.
    case unknown

    static func read(status: Int, data: Data) -> OpenShiftOutcome? {
        struct Reply: Decodable { let state: String; let reason: String?; let visibility: String? }
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { return nil }
        switch (status, reply.state) {
        case (200, "posted"): return .posted
        case (200, "withdrawn"): return .withdrawn
        case (200, "claimed"): return .claimed(Visibility(rawValue: reply.visibility ?? "") ?? .pending)
        case (409, "filled"): return .filled
        case (409, "conflict"): return .conflict
        case (409, "ineligible"): return .ineligible(reason: reply.reason ?? "")
        case (410, "expired"): return .expired
        case (410, "withdrawn"): return .gone
        case (503, "outcome_unknown"): return .unknown
        default: return nil
        }
    }
}
