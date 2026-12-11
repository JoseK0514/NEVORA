import Foundation

/// Decided history for the Owner (GET /owner/history): time off, swaps, cover requests and can't-work reports that are
/// no longer waiting, newest first. Searched here by person and type. Private notes never reach the phone.
public struct OwnerHistory: Decodable, Equatable, Sendable {
    public enum Kind: Equatable, Hashable, Sendable {
        case timeOff, swap, cover, cantWork
        /// A kind from a newer server: listed under All, never under a type.
        case other(String)
        init(_ raw: String) {
            switch raw {
            case "time_off": self = .timeOff
            case "swap": self = .swap
            case "cover": self = .cover
            case "cant_work": self = .cantWork
            default: self = .other(raw)
            }
        }
        var raw: String {
            switch self { case .timeOff: "time_off"; case .swap: "swap"; case .cover: "cover"; case .cantWork: "cant_work"; case .other(let raw): raw }
        }
        /// The types the Owner can filter by.
        public static let filters: [Kind] = [.timeOff, .swap, .cover, .cantWork]
    }

    public enum Outcome: Equatable, Hashable, Sendable {
        case approved, declined, cancelled, expired
        case other(String)
        init(_ raw: String) {
            switch raw {
            case "approved": self = .approved
            case "declined": self = .declined
            case "cancelled": self = .cancelled
            case "expired": self = .expired
            default: self = .other(raw)
            }
        }
        var raw: String {
            switch self { case .approved: "approved"; case .declined: "declined"; case .cancelled: "cancelled"; case .expired: "expired"; case .other(let raw): raw }
        }
    }

    public struct Item: Codable, Equatable, Hashable, Sendable, Identifiable {
        public let kind: Kind
        public let id: String
        public let employeeId: String
        public let name: String
        /// The other person in a swap or cover request.
        public let otherName: String?
        public let outcome: Outcome
        public let requestedAt: Date
        /// When it was decided, when the web recorded it.
        public let decidedAt: Date?
        /// Who decided it, when the web names them. Nil for a withdrawal.
        public let decidedBy: String?
        public let startDate: String
        public let endDate: String
        public let startTime: String?
        public let endTime: String?
        public let shift: OwnerShiftPlace?
        public let otherShift: OwnerShiftPlace?
        /// The Owner's own change on their own time, saved approved.
        public let ownChange: Bool

        /// The time the list is ordered by.
        public var sortedAt: Date { decidedAt ?? requestedAt }

        enum CodingKeys: String, CodingKey {
            case type, id, employeeId, name, otherName, outcome, requestedAt, decidedAt, decidedBy, startDate, endDate, startTime, endTime, shift, otherShift, ownChange
        }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            kind = Kind(try c.decode(String.self, forKey: .type))
            id = try c.decode(String.self, forKey: .id)
            employeeId = try c.decode(String.self, forKey: .employeeId)
            name = try c.decode(String.self, forKey: .name)
            otherName = try c.decodeIfPresent(String.self, forKey: .otherName)
            outcome = Outcome(try c.decode(String.self, forKey: .outcome))
            requestedAt = try c.decode(Date.self, forKey: .requestedAt)
            decidedAt = try c.decodeIfPresent(Date.self, forKey: .decidedAt)
            decidedBy = try c.decodeIfPresent(String.self, forKey: .decidedBy)
            startDate = try c.decode(String.self, forKey: .startDate)
            endDate = try c.decode(String.self, forKey: .endDate)
            startTime = try c.decodeIfPresent(String.self, forKey: .startTime)
            endTime = try c.decodeIfPresent(String.self, forKey: .endTime)
            shift = try c.decodeIfPresent(OwnerShiftPlace.self, forKey: .shift)
            otherShift = try c.decodeIfPresent(OwnerShiftPlace.self, forKey: .otherShift)
            ownChange = try c.decodeIfPresent(Bool.self, forKey: .ownChange) ?? false
        }
        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(kind.raw, forKey: .type); try c.encode(id, forKey: .id); try c.encode(employeeId, forKey: .employeeId)
            try c.encode(name, forKey: .name); try c.encodeIfPresent(otherName, forKey: .otherName); try c.encode(outcome.raw, forKey: .outcome)
            try c.encode(requestedAt, forKey: .requestedAt); try c.encodeIfPresent(decidedAt, forKey: .decidedAt); try c.encodeIfPresent(decidedBy, forKey: .decidedBy)
            try c.encode(startDate, forKey: .startDate); try c.encode(endDate, forKey: .endDate)
            try c.encodeIfPresent(startTime, forKey: .startTime); try c.encodeIfPresent(endTime, forKey: .endTime)
            try c.encodeIfPresent(shift, forKey: .shift); try c.encodeIfPresent(otherShift, forKey: .otherShift)
            if ownChange { try c.encode(true, forKey: .ownChange) }
        }

        /// Whether the person's name, or the other person's in a swap or cover, contains the search text. Case and
        /// accents don't matter ("sofia" finds Sofía).
        public func names(_ text: String) -> Bool {
            let needle = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !needle.isEmpty else { return true }
            return [name, otherName].compactMap { $0 }.contains { $0.range(of: needle, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
        }
    }

    public let timeZone: String
    public let timeOff: OwnerSection<Item>
    public let shiftChanges: OwnerSection<Item>
    /// Older time-off decisions exist and stay on the web.
    public let olderTimeOffOnWeb: Bool

    enum CodingKeys: String, CodingKey { case timeZone, timeOff, shiftChanges }
    enum SectionKeys: String, CodingKey { case more }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        timeZone = try c.decode(String.self, forKey: .timeZone)
        timeOff = try c.decode(OwnerSection<Item>.self, forKey: .timeOff)
        shiftChanges = try c.decode(OwnerSection<Item>.self, forKey: .shiftChanges)
        olderTimeOffOnWeb = try c.nestedContainer(keyedBy: SectionKeys.self, forKey: .timeOff).decodeIfPresent(Bool.self, forKey: .more) ?? false
    }

    /// Every decided item, newest first.
    public var items: [Item] { (timeOff.items + shiftChanges.items).sorted { $0.sortedAt != $1.sortedAt ? $0.sortedAt > $1.sortedAt : $0.id < $1.id } }

    /// Items for one person (by name, either side of a swap or cover) and one type; nil kind is All.
    public func search(_ text: String, kind: Kind? = nil) -> [Item] {
        items.filter { (kind == nil || $0.kind == kind) && $0.names(text) }
    }

    /// Whether a type's part of the history couldn't be read, so an empty result isn't read as "nothing decided".
    public func isUnavailable(_ kind: Kind?) -> Bool {
        switch kind {
        case .timeOff?: if case .unavailable = timeOff { return true } else { return false }
        case nil: return timeOff == .unavailable || shiftChanges == .unavailable
        default: if case .unavailable = shiftChanges { return true } else { return false }
        }
    }
}
