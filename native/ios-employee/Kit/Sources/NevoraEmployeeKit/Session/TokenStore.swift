import Foundation
import Security

/// Where the session token lives. Production uses the Keychain; tests use memory.
public protocol TokenStore: Sendable {
    func read() -> StoredSession?
    func save(_ session: StoredSession) throws
    func clear()
}

public struct StoredSession: Codable, Equatable, Sendable {
    public let token: String
    public let expiresAt: Date
    public let employeeId: String
    /// The role at sign-in, so a relaunch asks the right "me" endpoint first. A hint only: the server decides, and a
    /// session saved before Owners were admitted has none.
    public let role: EmployeeRole?
    /// The company that issued the token. With company hosting every request goes back to it; a session saved by a
    /// single-company build has none and uses the configured server.
    public let origin: URL?

    public init(token: String, expiresAt: Date, employeeId: String, role: EmployeeRole? = nil, origin: URL? = nil) {
        self.token = token
        self.expiresAt = expiresAt
        self.employeeId = employeeId
        self.role = role
        self.origin = origin
    }
}

/// Keychain item readable only on this device after first unlock, so it is excluded from backups and device
/// transfers, and background refreshes still work once the phone has been unlocked.
public struct KeychainTokenStore: TokenStore {
    let service: String
    let account = "employee-session"
    /// A keychain group shared with an extension (the notification service). Nil is the app's own group.
    let accessGroup: String?

    public init(service: String, accessGroup: String? = nil) { self.service = service; self.accessGroup = accessGroup }

    private var query: [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        if let accessGroup { q[kSecAttrAccessGroup as String] = accessGroup }
        return q
    }

    public func read() -> StoredSession? {
        var item: CFTypeRef?
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? JSONDecoder.nevora.decode(StoredSession.self, from: data)
    }

    public func save(_ session: StoredSession) throws {
        let data = try JSONEncoder.nevora.encode(session)
        SecItemDelete(query as CFDictionary)
        var q = query
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }

    public func clear() {
        SecItemDelete(query as CFDictionary)
    }
}

public final class MemoryTokenStore: TokenStore, @unchecked Sendable {
    private let lock = NSLock()
    private var value: StoredSession?
    public init(_ value: StoredSession? = nil) { self.value = value }
    public func read() -> StoredSession? { lock.withLock { value } }
    public func save(_ session: StoredSession) throws { lock.withLock { value = session } }
    public func clear() { lock.withLock { value = nil } }
}

extension JSONDecoder {
    static let nevora: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let text = try decoder.singleValueContainer().decode(String.self)
            if let date = ISO8601DateFormatter.fractional.date(from: text) ?? ISO8601DateFormatter.plain.date(from: text) { return date }
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Unreadable date \(text)"))
        }
        return decoder
    }()
}

extension JSONEncoder {
    static let nevora: JSONEncoder = {
        let encoder = JSONEncoder()
        // One order for the same fields every time, so a request saved on the phone goes out with the exact bytes of
        // its first try (the server matches retries by operation ID and contents).
        encoder.outputFormatting = [.sortedKeys]
        encoder.dateEncodingStrategy = .custom { date, encoder in
            var container = encoder.singleValueContainer()
            try container.encode(ISO8601DateFormatter.fractional.string(from: date))
        }
        return encoder
    }()
}

extension ISO8601DateFormatter {
    nonisolated(unsafe) static let fractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    nonisolated(unsafe) static let plain = ISO8601DateFormatter()
}
