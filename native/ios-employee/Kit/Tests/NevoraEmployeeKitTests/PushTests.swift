import CryptoKit
import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Push sign-up for this iPhone (docs/native/native-enrollment-protocol.md). Registration only: nothing is sent.
@MainActor
struct PushTests {
    static let employeeStatus = "/api/mobile/v1/employee/notifications/device/status"
    static let employeeChallenge = "/api/mobile/v1/employee/notifications/device/challenge"
    static let ownerStatus = "/api/mobile/v1/owner/notifications/device/status"
    static let ownerChallenge = "/api/mobile/v1/owner/notifications/device/challenge"
    static let complete = "/api/mobile/v1/notifications/complete"
    static let generation = "6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5"
    static let next = "7a2b3c4d-5e6f-4a1b-9c2d-3e4f5a6b7c8d"
    nonisolated static let token = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"

    final class FakeSystem: PushSystem, @unchecked Sendable {
        var current: PushPermission = .notAsked
        var answer = true
        var asked = 0
        var token: String? = PushTests.token
        func permission() async -> PushPermission { current }
        func requestPermission() async -> Bool { asked += 1; current = answer ? .allowed : .denied; return answer }
        func deviceToken() async throws -> String { guard let token else { throw URLError(.cannotConnectToHost) }; return token }
    }

    final class MemoryPush: PushMemory, @unchecked Sendable {
        var values: [String: String] = [:]
        var dismissed: Set<String> = []
        func generation(_ id: String) -> String? { values["\(id).g"] }
        func tokenDigest(_ id: String) -> String? { values["\(id).t"] }
        func save(_ id: String, generation: String?, tokenDigest: String?) { values["\(id).g"] = generation; values["\(id).t"] = tokenDigest }
        func promptDismissed(_ id: String) -> Bool { dismissed.contains(id) }
        func dismissPrompt(_ id: String) { dismissed.insert(id) }
    }

    struct Keys: PushKeyStore { let stored: EnclavePushKey; init(key: EnclavePushKey) { stored = key }; func key() throws -> PushKey { stored } }

    static func challenge(_ key: PushKey, operation: String = "enroll", generation: String? = nil, fingerprint: String? = nil) -> String {
        let expected = generation.map { "\"\($0)\"" } ?? "null"
        return #"{"state":"challenge","challenge":{"version":1,"operation":"\#(operation)","challengeId":"0b7c4f2e-9d1a-4e3b-8c5f-6a7b8c9d0e1f","nonce":"AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE","origin":"http://127.0.0.1:4651","environment":"test","platform":"ios","appId":"com.velani.nevora.employee.development","provider":"apns-sandbox","keyFingerprint":"\#(fingerprint ?? key.fingerprint)","expectedGeneration":\#(expected),"issuedAt":"2026-12-06T15:00:00.000Z","expiresAt":"2026-12-06T15:02:00.000Z"}}"#
    }

    func employee(_ transport: StubTransport, push: Bool = true) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E", role: .employee))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me.replacingOccurrences(of: #""pushNotifications":false"#, with: #""pushNotifications":\#(push)"#))
        await app.confirm()
        return app
    }

    func owner(_ transport: StubTransport) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.confirm()
        return app
    }

    @Test func signsTheSameBytesTheServerRebuilds() throws {
        let c = NativeChallenge(operation: "enroll", challengeId: "0b7c4f2e-9d1a-4e3b-8c5f-6a7b8c9d0e1f", nonce: "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE",
                                origin: "https://acme.nevora.example", environment: "test", platform: "ios", appId: "com.velani.nevora.employee.development",
                                provider: "apns-sandbox", keyFingerprint: String(repeating: "ab", count: 32), expectedGeneration: nil,
                                issuedAt: "2026-12-06T15:00:00.000Z", expiresAt: "2026-12-06T15:02:00.000Z")
        // Node: nativeProofBytes(c, "a1b2").toString() for the same challenge.
        let expected = "NEVORA_NATIVE_REGISTRATION_V1\n" + #"[1,"enroll","0b7c4f2e-9d1a-4e3b-8c5f-6a7b8c9d0e1f","AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE","https://acme.nevora.example","test","ios","com.velani.nevora.employee.development","apns-sandbox","abababababababababababababababababababababababababababababababab",null,"2026-12-06T15:00:00.000Z","2026-12-06T15:02:00.000Z","85337816d263d362acb23a4255a636191075c2a90c47f2ee6db3362f7df11203"]"#
        let bytes = String(decoding: c.signedBytes(token: "a1b2"), as: UTF8.self)
        #expect(bytes.hasPrefix("NEVORA_NATIVE_REGISTRATION_V1\n[1,\"enroll\""))
        #expect(bytes == expected)
        #expect(PushCrypto.tokenDigest("a1b2") == PushCrypto.hex(Data("a1b2".utf8)))
        // Slashes stay as they are, as JSON.stringify writes them; detach signs a null digest.
        #expect(!bytes.contains("\\/"))
        #expect(String(decoding: c.signedBytes(token: nil), as: UTF8.self).hasSuffix(#""2026-12-06T15:02:00.000Z",null]"#))
        #expect(PushCrypto.apnsToken(Data([0x0A, 0xFF, 0x00])) == "0aff00")
    }

    /// Writes a signed vector for the Node check (`NEVORA_PUSH_VECTOR=/path swift test`), which verifies it with the
    /// server's own `verifyNativeProof`.
    @Test func writesAVectorForTheServerCheck() throws {
        guard let path = ProcessInfo.processInfo.environment["NEVORA_PUSH_VECTOR"] else { return }
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        struct R: Decodable { let challenge: NativeChallenge }
        let c = try JSONDecoder().decode(R.self, from: Data(Self.challenge(key).utf8)).challenge
        let signature = try key.sign(c.signedBytes(token: Self.token))
        var wire = try JSONSerialization.jsonObject(with: JSONEncoder().encode(c)) as! [String: Any]
        wire["expectedGeneration"] = c.expectedGeneration ?? NSNull() // JSONEncoder leaves a nil out; the wire has null.
        let vector: [String: Any] = ["challenge": wire, "spki": key.spkiText,
                                     "token": Self.token, "signature": PushCrypto.base64url(signature)]
        try JSONSerialization.data(withJSONObject: vector).write(to: URL(fileURLWithPath: path))
    }

    @Test func turnsOnWithTheAppSessionAndASignedChallenge() async throws {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        let push = PushStore(app: await employee(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"off"}"#)
        await push.refresh()
        #expect(push.state == .off)
        #expect(push.showsPrompt)

        transport.on("POST", Self.employeeChallenge, 200, Self.challenge(key))
        transport.on("POST", Self.complete, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        await push.turnOn()
        #expect(system.asked == 1)
        #expect(push.state == .on)
        #expect(push.notice == .turnedOn)
        #expect(!push.showsPrompt)
        #expect(memory.generation("AUDIT-E") == Self.generation)
        #expect(memory.tokenDigest("AUDIT-E") == PushCrypto.tokenDigest(Self.token))

        let challenge = try #require(transport.calls(Self.employeeChallenge).first)
        #expect(challenge.headers["Authorization"] == "Bearer \(Fixtures.token)")
        let enroll = try JSONSerialization.jsonObject(with: try #require(challenge.body)) as! [String: Any]
        #expect(Set(enroll.keys) == ["operation", "platform", "spki", "operationId", "expectedGeneration"])
        #expect(enroll["expectedGeneration"] is NSNull)
        #expect(enroll["operation"] as? String == "reconcile")
        #expect(enroll["spki"] as? String == key.spkiText)
        #expect((enroll["operationId"] as? String).flatMap(UUID.init(uuidString:)) != nil)

        // Completion carries no session; the signature checks against the key's public half.
        let completion = try #require(transport.calls(Self.complete).first)
        #expect(completion.headers["Authorization"] == nil)
        #expect(completion.json["token"] as? String == Self.token)
        struct R: Decodable { let challenge: NativeChallenge }
        let c = try JSONDecoder().decode(R.self, from: Data(Self.challenge(key).utf8)).challenge
        let der = try #require(Data(base64Encoded: (completion.json["signature"] as! String).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/").padding(toLength: ((completion.json["signature"] as! String).count + 3) / 4 * 4, withPad: "=", startingAt: 0)))
        let publicKey = try P256.Signing.PublicKey(derRepresentation: key.spki)
        #expect(publicKey.isValidSignature(try P256.Signing.ECDSASignature(derRepresentation: der), for: c.signedBytes(token: Self.token)))
    }

    @Test func refusesAChallengeForAnotherKeyAndSignsNothing() async {
        let transport = StubTransport(), system = FakeSystem()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        let push = PushStore(app: await owner(transport), system: system, keys: Keys(key: key), memory: MemoryPush())
        transport.on("POST", Self.ownerChallenge, 200, Self.challenge(key, fingerprint: String(repeating: "cd", count: 32)))
        await push.turnOn()
        #expect(push.notice == .failed)
        #expect(push.state != .on)
        #expect(transport.calls(Self.complete).isEmpty)
        #expect(system.asked == 0)
    }

    @Test func staysHiddenWhereTheServerTakesNoRegistrations() async {
        let transport = StubTransport()
        let push = PushStore(app: await employee(transport, push: false), system: FakeSystem(), keys: Keys(key: EnclavePushKey(software: P256.Signing.PrivateKey())), memory: MemoryPush())
        await push.refresh()
        #expect(push.state == .unavailable)
        #expect(!push.showsPrompt)
        #expect(transport.calls(Self.employeeStatus).isEmpty)

        // An Owner's server without push setup answers 503.
        let owner = StubTransport()
        let ownerPush = PushStore(app: await self.owner(owner), system: FakeSystem(), keys: Keys(key: EnclavePushKey(software: P256.Signing.PrivateKey())), memory: MemoryPush())
        owner.on("POST", Self.ownerStatus, 503, #"{"state":"unavailable"}"#)
        await ownerPush.refresh()
        #expect(ownerPush.state == .unavailable)
    }

    @Test func declinedInIOSShowsSettingsAndNeverAsksAgain() async {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.answer = false
        let push = PushStore(app: await employee(transport), system: system, keys: Keys(key: EnclavePushKey(software: P256.Signing.PrivateKey())), memory: memory)
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"off"}"#)
        await push.refresh()
        await push.turnOn()
        #expect(push.state == .blocked)
        #expect(transport.calls(Self.employeeChallenge).isEmpty)
        await push.refresh()
        #expect(push.state == .blocked)
        #expect(!push.showsPrompt)
        await push.turnOn()
        #expect(system.asked == 1)
    }

    @Test func notNowHidesTheCardForThisPersonOnly() async {
        let transport = StubTransport(), memory = MemoryPush()
        let push = PushStore(app: await employee(transport), system: FakeSystem(), keys: Keys(key: EnclavePushKey(software: P256.Signing.PrivateKey())), memory: memory)
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"off"}"#)
        await push.refresh()
        #expect(push.showsPrompt)
        push.dismissPrompt()
        #expect(!push.showsPrompt)
        await push.refresh()
        #expect(!push.showsPrompt)
        #expect(push.state == .off)
        #expect(memory.promptDismissed("AUDIT-E"))
        #expect(!memory.promptDismissed("QAOWNER"))
    }

    @Test func sendsANewDeviceTokenUnderTheSameKey() async throws {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        memory.save("AUDIT-E", generation: Self.generation, tokenDigest: PushCrypto.tokenDigest("00ff"))
        let push = PushStore(app: await employee(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        transport.on("POST", Self.employeeChallenge, 200, Self.challenge(key, operation: "rotate", generation: Self.generation))
        transport.on("POST", Self.complete, 200, #"{"state":"active","generation":"\#(Self.next)"}"#)
        await push.refresh()
        #expect(push.state == .on)
        let rotate = try #require(transport.calls(Self.employeeChallenge).first)
        #expect(Set(rotate.json.keys) == ["operation", "keyFingerprint", "expectedGeneration", "operationId"])
        #expect(rotate.json["keyFingerprint"] as? String == key.fingerprint)
        #expect(memory.generation("AUDIT-E") == Self.next)
        #expect(memory.tokenDigest("AUDIT-E") == PushCrypto.tokenDigest(Self.token))

        // The same token next time: nothing to send.
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"active","generation":"\#(Self.next)"}"#)
        await push.refresh()
        #expect(transport.calls(Self.employeeChallenge).count == 1)
    }

    @Test func turnsOffWithASignedDetachAndNoToken() async throws {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        memory.save("QAOWNER", generation: Self.generation, tokenDigest: PushCrypto.tokenDigest(Self.token))
        let push = PushStore(app: await owner(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.ownerStatus, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        await push.refresh()
        #expect(push.state == .on)
        transport.on("POST", Self.ownerChallenge, 200, Self.challenge(key, operation: "detach", generation: Self.generation))
        transport.on("POST", Self.complete, 200, #"{"state":"complete","generation":"\#(Self.next)"}"#)
        await push.turnOff()
        #expect(push.state == .off)
        #expect(push.notice == .turnedOff)
        let completion = try #require(transport.calls(Self.complete).first)
        #expect(completion.json["token"] is NSNull)
        #expect(Set(completion.json.keys) == ["challengeId", "nonce", "token", "signature"])
        #expect(memory.generation("QAOWNER") == nil)
    }

    /// The server keeps a turned-off registration under the same key. Turning on again (or another person signing in
    /// on this iPhone) asks to reconcile, and signs the enroll the server returns against that registration.
    @Test func turnsOnAgainAfterTurningOff() async throws {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        let push = PushStore(app: await owner(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.ownerStatus, 200, #"{"state":"off"}"#)
        await push.refresh()
        #expect(push.state == .off)
        transport.on("POST", Self.ownerChallenge, 200, Self.challenge(key, operation: "enroll", generation: Self.next))
        transport.on("POST", Self.complete, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        await push.turnOn()
        #expect(push.state == .on)
        #expect(push.notice == .turnedOn)
        let sent = try #require(transport.calls(Self.ownerChallenge).first)
        #expect(sent.json["operation"] as? String == "reconcile")
        #expect(sent.json["expectedGeneration"] is NSNull)
        #expect(memory.generation("QAOWNER") == Self.generation)

        // A rotate or detach reply to a reconcile is not what was asked for: nothing is signed.
        transport.on("POST", Self.ownerChallenge, 200, Self.challenge(key, operation: "detach", generation: Self.generation))
        await push.turnOn()
        #expect(transport.calls(Self.complete).count == 1)
        #expect(push.notice == .failed)
    }

    /// A read that was out while the person turned notifications off must not put them back on.
    @Test func aReadFromBeforeTurnOffDoesNotUndoIt() async throws {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        memory.save("QAOWNER", generation: Self.generation, tokenDigest: PushCrypto.tokenDigest("00ff"))
        let push = PushStore(app: await owner(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.ownerStatus, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        transport.hold("POST", Self.ownerStatus)
        async let read: Void = push.refresh()
        while transport.calls(Self.ownerStatus).isEmpty { try await Task.sleep(for: .milliseconds(5)) }

        transport.on("POST", Self.ownerChallenge, 200, Self.challenge(key, operation: "detach", generation: Self.generation))
        transport.on("POST", Self.complete, 200, #"{"state":"complete","generation":"\#(Self.next)"}"#)
        await push.turnOff()
        #expect(push.state == .off)
        transport.release("POST", Self.ownerStatus)
        await read
        #expect(push.state == .off)
        #expect(memory.generation("QAOWNER") == nil)
        #expect(transport.calls(Self.ownerChallenge).count == 1, "No rotate from the old read")
    }

    @Test func readsOnceWhenAskedTogether() async {
        let transport = StubTransport(), system = FakeSystem(), memory = MemoryPush()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        memory.save("AUDIT-E", generation: Self.generation, tokenDigest: PushCrypto.tokenDigest("00ff"))
        let push = PushStore(app: await employee(transport), system: system, keys: Keys(key: key), memory: memory)
        transport.on("POST", Self.employeeStatus, 200, #"{"state":"active","generation":"\#(Self.generation)"}"#)
        transport.on("POST", Self.employeeChallenge, 200, Self.challenge(key, operation: "rotate", generation: Self.generation))
        transport.on("POST", Self.complete, 200, #"{"state":"active","generation":"\#(Self.next)"}"#)
        async let first: Void = push.refresh()
        async let second: Void = push.refresh()
        _ = await (first, second)
        #expect(transport.calls(Self.employeeStatus).count == 1)
        #expect(transport.calls(Self.employeeChallenge).count == 1)
    }

    @Test func reportsTooManyTriesAndNoDeviceToken() async {
        let transport = StubTransport(), system = FakeSystem()
        system.current = .allowed
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        let push = PushStore(app: await employee(transport), system: system, keys: Keys(key: key), memory: MemoryPush())
        transport.on("POST", Self.employeeChallenge, 429, #"{"state":"throttled"}"#)
        await push.turnOn()
        #expect(push.notice == .throttled)
        system.token = nil
        await push.turnOn()
        #expect(push.notice == .noToken)
        #expect(transport.calls(Self.employeeChallenge).count == 1)
    }
}
