import Foundation

/// One person in a list the Owner adds at once (Dec 10, 2026): read from Contacts or a pasted list, checked by the
/// server's roster preview, then added together. Everyone is added as an Employee at one location.
public struct RosterEntry: Codable, Equatable, Sendable, Identifiable {
    /// The row's own key on the phone; never sent.
    public var key = UUID()
    /// The Employee ID; empty until numbered or typed.
    public var employeeId: String
    public var firstName: String
    public var lastName: String
    public var phone: String
    public var email: String?

    public var id: UUID { key }
    public var name: String { [firstName, lastName].filter { !$0.isEmpty }.joined(separator: " ") }

    public init(employeeId: String = "", firstName: String, lastName: String, phone: String, email: String? = nil) {
        self.employeeId = employeeId; self.firstName = firstName; self.lastName = lastName; self.phone = phone; self.email = email
    }

    enum CodingKeys: String, CodingKey { case id, firstName, lastName, phone, email }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        employeeId = try c.decode(String.self, forKey: .id)
        firstName = try c.decode(String.self, forKey: .firstName)
        lastName = try c.decode(String.self, forKey: .lastName)
        phone = try c.decode(String.self, forKey: .phone)
        email = try c.decodeIfPresent(String.self, forKey: .email)
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(employeeId.trimmingCharacters(in: .whitespaces), forKey: .id)
        try c.encode(firstName.trimmingCharacters(in: .whitespaces), forKey: .firstName)
        try c.encode(lastName.trimmingCharacters(in: .whitespaces), forKey: .lastName)
        try c.encode(phone.trimmingCharacters(in: .whitespaces), forKey: .phone)
        let mail = email?.trimmingCharacters(in: .whitespaces) ?? ""
        if mail.isEmpty { try c.encodeNil(forKey: .email) } else { try c.encode(mail, forKey: .email) }
    }

    /// The most the server takes at once.
    public static let limit = 50

    /// Splits "Ana María Pérez" into a first name and the rest: the Owner can fix it before adding.
    public static func splitName(_ full: String) -> (first: String, last: String) {
        let words = full.split(whereSeparator: \.isWhitespace).map(String.init)
        guard let first = words.first else { return ("", "") }
        return (first, words.dropFirst().joined(separator: " "))
    }

    /// One person per line, the name with a phone and, if there is one, an email, separated by commas, tabs or spaces:
    /// "Ana Pérez, 787-555-0101, ana@example.com". A header line and blank lines are skipped. Lines with no phone keep
    /// it empty, so the check names it.
    public static func parse(_ text: String) -> [RosterEntry] {
        text.split(whereSeparator: \.isNewline).compactMap { raw -> RosterEntry? in
            var line = String(raw).trimmingCharacters(in: .whitespaces)
            guard !line.isEmpty else { return nil }
            var email: String?
            if let match = line.firstMatch(of: /[^\s,;<>\t]+@[^\s,;<>\t]+/) {
                email = String(match.output); line.removeSubrange(match.range)
            }
            var phone = ""
            // Any run of two or more digits is the phone, even one too short to be valid: the check then says so, instead
            // of the digits ending up in the person's name ("José Ortiz 555-01", Simulator run, Dec 10, 2026).
            if let match = line.firstMatch(of: /\+?\(?\d[\d\s().\-]*\d/) {
                phone = String(match.output).trimmingCharacters(in: .whitespaces); line.removeSubrange(match.range)
            }
            let name = line.replacing(/[,;\t]/, with: " ").split(whereSeparator: \.isWhitespace).joined(separator: " ")
            if phone.isEmpty && email == nil && Self.isHeader(name) { return nil }
            guard !name.isEmpty || !phone.isEmpty || email != nil else { return nil }
            let (first, last) = splitName(name)
            return RosterEntry(firstName: first, lastName: last, phone: phone, email: email)
        }
    }

    static func isHeader(_ name: String) -> Bool {
        let words = Set(name.lowercased().split(separator: " ").map(String.init))
        return !words.isDisjoint(with: ["name", "nombre", "phone", "teléfono", "telefono", "email", "correo"])
    }

    /// Gives each entry without an Employee ID the next number after `start` (the Team list's suggestion), keeping its
    /// width ("0042" then "0043"). With no suggestion, IDs stay empty for the Owner to type.
    public static func numbered(_ entries: [RosterEntry], from start: String?) -> [RosterEntry] {
        guard let start, let first = Int(start), start.allSatisfy(\.isNumber) else { return entries }
        let width = start.count > 1 && start.hasPrefix("0") ? start.count : 0
        let taken = Set(entries.map(\.employeeId))
        var next = first
        return entries.map { entry in
            guard entry.employeeId.isEmpty else { return entry }
            var id = Self.pad(next, width)
            while taken.contains(id) { next += 1; id = Self.pad(next, width) }
            next += 1
            var copy = entry; copy.employeeId = id; return copy
        }
    }

    static func pad(_ n: Int, _ width: Int) -> String {
        let s = String(n); return s.count >= width ? s : String(repeating: "0", count: width - s.count) + s
    }
}

/// The server's check of a list: each person in the order sent, with the values it will add and what to fix.
public struct RosterPreview: Decodable, Equatable, Sendable {
    public struct Person: Decodable, Equatable, Sendable {
        public struct Issue: Decodable, Equatable, Sendable {
            /// "id", "firstName", "lastName", "phone", "email" or "row".
            public let field: String
            /// "missing", "text", "phone", "email", "duplicate_id", "duplicate_email", "id_in_use", "email_in_use",
            /// "location" or "other".
            public let problem: String
        }
        public let index: Int
        public let id: String
        public let firstName: String
        public let lastName: String
        public let phone: String
        public let email: String?
        public let problems: [Issue]
    }
    public struct Capacity: Decodable, Equatable, Sendable {
        public let activeEmployees: Int
        /// Nil when the plan has no limit.
        public let employeeLimit: Int?
        public let remaining: Int?
        public let adds: Int
    }
    public let expectedVersion: String
    /// Every person can be added and the plan has room.
    public let ready: Bool
    public let people: [Person]
    public let capacity: Capacity

    public var overLimit: Bool { capacity.remaining.map { capacity.adds > $0 } ?? false }
}

public enum RosterCheck: Equatable, Sendable {
    case checked(RosterPreview)
    /// This server adds people one at a time only (a single-company deployment).
    case notEnabled
    /// The company changed while checking; check again.
    case changed
}

public enum RosterAddOutcome: Equatable, Sendable {
    case added([String])
    /// The company changed after the check; check again.
    case changed
    /// "id_or_email_in_use", "employee_limit", "location_changed", "details" or "not_enabled", with the person's index
    /// when one person is the reason.
    case refused(reason: String, index: Int?)
    case unknown
}

extension APIClient {
    struct RosterBody: Encodable { let locationId: String; let people: [RosterEntry] }
    struct RosterSaveBody: Encodable { let operationId: String; let expectedVersion: String; let locationId: String; let people: [RosterEntry] }

    public func checkRoster(_ people: [RosterEntry], locationId: String) async throws -> RosterCheck {
        let (data, status) = try await perform("api/mobile/v1/owner/roster/preview", method: "POST", body: RosterBody(locationId: locationId, people: people), authorized: true)
        struct Reply: Decodable { let state: String; let reason: String? }
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "ready"):
            do { return .checked(try JSONDecoder.nevora.decode(RosterPreview.self, from: data)) } catch { throw APIError.unreadable }
        case (422, "refused") where reply?.reason == "not_enabled": return .notEnabled
        case (409, "changed"): return .changed
        default: throw Self.error(status: status, data: data)
        }
    }

    public func addRoster(_ people: [RosterEntry], locationId: String, expectedVersion: String, operationId: UUID) async throws -> RosterAddOutcome {
        let body = RosterSaveBody(operationId: operationId.uuidString.lowercased(), expectedVersion: expectedVersion, locationId: locationId, people: people)
        let (data, status) = try await perform("api/mobile/v1/owner/roster", method: "POST", body: body, authorized: true)
        struct Reply: Decodable { let state: String; let reason: String?; let index: Int?; let added: [String]? }
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .added(reply?.added ?? [])
        case (409, "changed"): return .changed
        case (422, "refused"): return .refused(reason: reply?.reason ?? "details", index: reply?.index)
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }
}
