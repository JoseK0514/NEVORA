import Foundation
import Security

/// Remember me on sign-in: whether this device keeps the ID the person typed (an Employee ID or an email), and that ID
/// with the company it signs in to. Never a password; iOS Passwords keeps that if the person lets it.
public struct RememberedSignIn: Codable, Equatable, Sendable {
    /// On by default. Off is for shared phones and iPads: nothing is kept.
    public var remembers: Bool
    public var employeeId: String?
    /// The company the ID belongs to, with company hosting. Nil for a single-company build.
    public var origin: URL?

    public init(remembers: Bool = true, employeeId: String? = nil, origin: URL? = nil) {
        self.remembers = remembers
        self.employeeId = employeeId
        self.origin = origin
    }
}

public protocol SignInMemory: Sendable {
    func read() -> RememberedSignIn
    func save(_ value: RememberedSignIn)
    /// Drops the ID and the preference, as after an account deletion.
    func clear()
}

/// One Keychain item, readable only on this device while it is unlocked, so it is left out of backups and transfers.
public struct KeychainSignInMemory: SignInMemory {
    let service: String
    let account = "remembered-sign-in"

    public init(service: String) { self.service = service }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    public func read() -> RememberedSignIn {
        var item: CFTypeRef?
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data,
              let value = try? JSONDecoder().decode(RememberedSignIn.self, from: data) else { return RememberedSignIn() }
        return value
    }

    public func save(_ value: RememberedSignIn) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        SecItemDelete(query as CFDictionary)
        var q = query
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }

    public func clear() { SecItemDelete(query as CFDictionary) }
}

public final class MemorySignInMemory: SignInMemory, @unchecked Sendable {
    private let lock = NSLock()
    private var value: RememberedSignIn
    public init(_ value: RememberedSignIn = RememberedSignIn()) { self.value = value }
    public func read() -> RememberedSignIn { lock.withLock { value } }
    public func save(_ value: RememberedSignIn) { lock.withLock { self.value = value } }
    public func clear() { lock.withLock { value = RememberedSignIn() } }
}
