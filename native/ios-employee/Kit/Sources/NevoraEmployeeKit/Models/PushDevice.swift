import CryptoKit
import Foundation
import Security

// Push sign-up for this iPhone (docs/native/native-enrollment-protocol.md). The app holds a P-256 key that never leaves
// the device, asks NEVORA for a short-lived challenge with its own session, signs the challenge together with Apple's
// device token, and hands both back. Registration only: nothing here sends a notification.

/// The server's challenge, kept exactly as it arrived: the signed bytes repeat every field verbatim.
public struct NativeChallenge: Codable, Equatable, Sendable {
    public let version: Int
    public let operation: String
    public let challengeId: String
    public let nonce: String
    public let origin: String
    public let environment: String
    public let platform: String
    public let appId: String
    public let provider: String
    public let keyFingerprint: String
    public let expectedGeneration: String?
    public let issuedAt: String
    public let expiresAt: String

    public init(version: Int = 1, operation: String, challengeId: String, nonce: String, origin: String, environment: String, platform: String,
                appId: String, provider: String, keyFingerprint: String, expectedGeneration: String?, issuedAt: String, expiresAt: String) {
        self.version = version; self.operation = operation; self.challengeId = challengeId; self.nonce = nonce; self.origin = origin
        self.environment = environment; self.platform = platform; self.appId = appId; self.provider = provider
        self.keyFingerprint = keyFingerprint; self.expectedGeneration = expectedGeneration; self.issuedAt = issuedAt; self.expiresAt = expiresAt
    }

    /// `NEVORA_NATIVE_REGISTRATION_V1\n` and the compact JSON tuple the server rebuilds with `JSON.stringify`.
    public func signedBytes(token: String?) -> Data {
        let digest = token.map(PushCrypto.tokenDigest)
        let tuple: [String] = ["1", json(operation), json(challengeId), json(nonce), json(origin), json(environment), json(platform), json(appId),
                               json(provider), json(keyFingerprint), expectedGeneration.map(json) ?? "null", json(issuedAt), json(expiresAt),
                               digest.map(json) ?? "null"]
        return Data(("NEVORA_NATIVE_REGISTRATION_V1\n[" + tuple.joined(separator: ",") + "]").utf8)
    }

    /// The same escaping as JavaScript's JSON.stringify for a string.
    private func json(_ value: String) -> String {
        var out = "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\u{08}": out += "\\b"
            case "\u{0C}": out += "\\f"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case _ where scalar.value < 0x20: out += String(format: "\\u%04x", scalar.value)
            default: out.unicodeScalars.append(scalar)
            }
        }
        return out + "\""
    }
}

public enum PushCrypto {
    /// Lowercase SHA-256 hex.
    public static func hex(_ data: some DataProtocol) -> String { SHA256.hash(data: Data(data)).map { String(format: "%02x", $0) }.joined() }
    public static func tokenDigest(_ token: String) -> String { hex(Data(token.utf8)) }
    public static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
    /// Apple's device token as the lowercase hex the server expects.
    public static func apnsToken(_ data: Data) -> String { data.map { String(format: "%02x", $0) }.joined() }
}

/// This installation's signing key. The private half stays on the device.
public protocol PushKey: Sendable {
    /// DER SubjectPublicKeyInfo, uncompressed P-256 point.
    var spki: Data { get }
    /// SHA-256 ECDSA, DER encoded.
    func sign(_ message: Data) throws -> Data
}

public extension PushKey {
    var spkiText: String { PushCrypto.base64url(spki) }
    var fingerprint: String { PushCrypto.hex(spki) }
}

public protocol PushKeyStore: Sendable {
    /// This installation's key, made on first use.
    func key() throws -> PushKey
}

/// A key in the Secure Enclave where the device has one, otherwise in software (the simulator).
public struct EnclavePushKey: PushKey {
    let enclave: SecureEnclave.P256.Signing.PrivateKey?
    let software: P256.Signing.PrivateKey?
    public var spki: Data { enclave?.publicKey.derRepresentation ?? software!.publicKey.derRepresentation }
    public func sign(_ message: Data) throws -> Data {
        if let enclave { return try enclave.signature(for: message).derRepresentation }
        return try software!.signature(for: message).derRepresentation
    }
    public init(software: P256.Signing.PrivateKey) { enclave = nil; self.software = software }
    init(enclave: SecureEnclave.P256.Signing.PrivateKey) { self.enclave = enclave; software = nil }
}

/// Keeps the key in the Keychain for this device only. A Secure Enclave key is stored as Apple's wrapped blob, which
/// only this device's Secure Enclave can use.
public struct KeychainPushKeyStore: PushKeyStore {
    let service: String
    public init(service: String) { self.service = service }

    private func query(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    private func read(_ account: String) -> Data? {
        var item: CFTypeRef?
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess else { return nil }
        return item as? Data
    }

    private func save(_ data: Data, _ account: String) throws {
        SecItemDelete(query(account) as CFDictionary)
        var q = query(account)
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }

    public func key() throws -> PushKey {
        if SecureEnclave.isAvailable {
            if let blob = read("push-key-enclave"), let key = try? SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob) {
                return EnclavePushKey(enclave: key)
            }
            let key = try SecureEnclave.P256.Signing.PrivateKey()
            try save(key.dataRepresentation, "push-key-enclave")
            return EnclavePushKey(enclave: key)
        }
        if let raw = read("push-key"), let key = try? P256.Signing.PrivateKey(rawRepresentation: raw) { return EnclavePushKey(software: key) }
        let key = P256.Signing.PrivateKey()
        try save(key.rawRepresentation, "push-key")
        return EnclavePushKey(software: key)
    }
}

/// What NEVORA has for this iPhone.
public enum PushRegistration: Equatable, Sendable {
    case active(generation: String)
    case off
}

public enum PushFailure: Error, Equatable, Sendable {
    /// The server has no push setup yet.
    case unavailable
    /// Too many tries in a minute.
    case throttled
    /// Another registration changed this one first, or the challenge didn't match this key.
    case conflict
    case denied
    case offline
    case sessionEnded
    case paused
}

public extension APIClient {
    private func devicePath(_ owner: Bool, _ action: String) -> String {
        "api/mobile/v1/\(owner ? "owner" : "employee")/notifications/device/\(action)"
    }

    private static func pushFailure(status: Int, data: Data) -> PushFailure {
        struct Reply: Decodable { let state: String }
        let state = (try? JSONDecoder.nevora.decode(Reply.self, from: data))?.state
        switch (status, state) {
        case (429, _), (_, "throttled"): return .throttled
        case (409, _), (_, "conflict"): return .conflict
        case (401, _): return .sessionEnded
        case (402, _): return .paused
        case (403, _): return .denied
        default: return .unavailable
        }
    }

    private func pushSend<B: Encodable>(_ path: String, body: B, authorized: Bool) async throws -> Data {
        let data: Data, status: Int
        do {
            // Completion goes to the company that issued the session, without the session: the server reads its own challenge.
            (data, status) = try await perform(path, method: "POST", body: body, authorized: authorized, to: .origin(base(.company, authorized: true)))
        } catch APIError.offline { throw PushFailure.offline } catch APIError.sessionEnded { throw PushFailure.sessionEnded }
        guard status == 200 else { throw Self.pushFailure(status: status, data: data) }
        return data
    }

    func pushStatus(owner: Bool, keyFingerprint: String) async throws -> PushRegistration {
        struct Body: Encodable { let keyFingerprint: String }
        struct Reply: Decodable { let state: String; let generation: String? }
        let data = try await pushSend(devicePath(owner, "status"), body: Body(keyFingerprint: keyFingerprint), authorized: true)
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { throw PushFailure.unavailable }
        if reply.state == "active", let generation = reply.generation { return .active(generation: generation) }
        if reply.state == "off" { return .off }
        throw PushFailure.unavailable
    }

    /// `reconcile` (the person turns notifications on) with the public key, or `rotate`/`detach` for the key the
    /// server already has. `reconcile` comes back as an `enroll` against whatever this key last had: nothing, a
    /// registration that was turned off or ended with a sign-out, or one from another person on this iPhone.
    func pushChallenge(owner: Bool, operation: String, key: PushKey, expectedGeneration: String?) async throws -> NativeChallenge {
        struct Enroll: Encodable {
            let operation, platform, spki, operationId: String; let expectedGeneration: String?
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(operation, forKey: .operation); try c.encode(platform, forKey: .platform); try c.encode(spki, forKey: .spki)
                try c.encode(operationId, forKey: .operationId); try c.encode(expectedGeneration, forKey: .expectedGeneration) // null, not left out
            }
            enum CodingKeys: String, CodingKey { case operation, platform, spki, operationId, expectedGeneration }
        }
        struct Maintain: Encodable { let operation, keyFingerprint, expectedGeneration, operationId: String }
        struct Reply: Decodable { let state: String; let challenge: NativeChallenge? }
        let operationId = UUID().uuidString.lowercased()
        let data: Data
        if operation == "reconcile" {
            data = try await pushSend(devicePath(owner, "challenge"), body: Enroll(operation: operation, platform: "ios", spki: key.spkiText,
                                                                                   operationId: operationId, expectedGeneration: expectedGeneration), authorized: true)
        } else {
            guard let expectedGeneration else { throw PushFailure.conflict }
            data = try await pushSend(devicePath(owner, "challenge"), body: Maintain(operation: operation, keyFingerprint: key.fingerprint,
                                                                                     expectedGeneration: expectedGeneration, operationId: operationId), authorized: true)
        }
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data), reply.state == "challenge", let challenge = reply.challenge else {
            throw PushFailure.unavailable
        }
        // Sign only what was asked for, for this key.
        let asked = operation == "reconcile" ? "enroll" : operation
        guard challenge.version == 1, challenge.operation == asked, challenge.platform == "ios", challenge.keyFingerprint == key.fingerprint,
              operation == "reconcile" || challenge.expectedGeneration == expectedGeneration else { throw PushFailure.conflict }
        return challenge
    }

    /// Signs and completes a challenge. Returns the new generation, or nil after `detach`.
    func pushComplete(_ challenge: NativeChallenge, key: PushKey, token: String?) async throws -> String? {
        struct Body: Encodable {
            let challengeId, nonce: String; let token: String?; let signature: String
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(challengeId, forKey: .challengeId); try c.encode(nonce, forKey: .nonce)
                try c.encode(token, forKey: .token); try c.encode(signature, forKey: .signature)
            }
            enum CodingKeys: String, CodingKey { case challengeId, nonce, token, signature }
        }
        struct Reply: Decodable { let state: String; let generation: String? }
        let signature: Data
        do { signature = try key.sign(challenge.signedBytes(token: token)) } catch { throw PushFailure.unavailable }
        let data = try await pushSend("api/mobile/v1/notifications/complete", body: Body(challengeId: challenge.challengeId, nonce: challenge.nonce, token: token,
                                                                                         signature: PushCrypto.base64url(signature)), authorized: false)
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data) else { throw PushFailure.unavailable }
        if reply.state == "active", let generation = reply.generation { return generation }
        if reply.state == "complete" { return nil }
        throw PushFailure.unavailable
    }
}
