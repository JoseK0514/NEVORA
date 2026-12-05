import Foundation
import Security

/// Where an unfinished signup waits between launches. Production uses the Keychain (this device only, never backed
/// up); tests use memory. It holds the signup session and operation IDs, never a password.
public protocol SignupVault: Sendable {
    func read() -> SignupProgress?
    func save(_ progress: SignupProgress)
    func clear()
}

public struct KeychainSignupVault: SignupVault {
    let service: String
    let account = "owner-signup"

    public init(service: String) { self.service = service }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    public func read() -> SignupProgress? {
        var item: CFTypeRef?
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? JSONDecoder.nevora.decode(SignupProgress.self, from: data)
    }

    public func save(_ progress: SignupProgress) {
        guard let data = try? JSONEncoder.nevora.encode(progress) else { return }
        SecItemDelete(query as CFDictionary)
        var q = query
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }

    public func clear() { SecItemDelete(query as CFDictionary) }
}

public final class MemorySignupVault: SignupVault, @unchecked Sendable {
    private let lock = NSLock()
    private var value: SignupProgress?
    public init(_ value: SignupProgress? = nil) { self.value = value }
    public func read() -> SignupProgress? { lock.withLock { value } }
    public func save(_ progress: SignupProgress) { lock.withLock { value = progress } }
    public func clear() { lock.withLock { value = nil } }
}

/// An unfinished signup: which step the Owner is on and what the server has already accepted.
public struct SignupProgress: Codable, Equatable, Sendable {
    public enum Step: String, Codable, Sendable, Comparable {
        case email, checkEmail, business, settingUp, password, signIn
        static let order: [Step] = [.email, .checkEmail, .business, .settingUp, .password, .signIn]
        public static func < (a: Step, b: Step) -> Bool { order.firstIndex(of: a)! < order.firstIndex(of: b)! }
    }
    struct Claim: Codable, Equatable, Sendable { let operationId: UUID; let proof: String }

    public internal(set) var step: Step = .email
    public internal(set) var email = ""
    public internal(set) var terms: SignupPolicy?
    public internal(set) var privacy: SignupPolicy?
    /// The emailed proof being claimed, kept only until the claim succeeds so a lost reply replays it.
    var claim: Claim?
    public internal(set) var session: SignupSession?
    public internal(set) var business: BusinessDetails?
    /// The company request's operation: the same details replay under it; changed details get a new one.
    var companyOperation: UUID?
    var grantOperation: UUID?
    public internal(set) var company: URL?
    var proof: String?
    /// The Owner's Employee ID once the password is set.
    public internal(set) var ownerId: String?

    public init() {}
}
