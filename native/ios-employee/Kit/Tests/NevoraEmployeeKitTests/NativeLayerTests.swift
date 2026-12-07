import CryptoKit
import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Phase 3's native layer: Live Activity tokens, the banner preview, approval from outside the app, and the Face ID cover.
@MainActor
struct NativeLayerTests {
    static let startToken = "/api/mobile/v1/employee/live-activity/start-token"
    static let activityToken = "/api/mobile/v1/employee/live-activity/activity-token"
    static let decide = "/api/mobile/v1/owner/requests"

    func client(_ transport: StubTransport, id: String = "AUDIT-E", role: EmployeeRole = .employee) -> APIClient {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: id, role: role))
        return APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")
    }

    // MARK: Live Activity tokens

    @Test func aPushToStartTokenGoesUnderASignedChallengeForThisRegistration() async throws {
        let transport = StubTransport(), key = EnclavePushKey(software: P256.Signing.PrivateKey())
        transport.on("POST", PushTests.employeeChallenge, 200, PushTests.challenge(key, operation: "live_activity_start_token", generation: PushTests.generation))
        transport.on("PUT", Self.startToken, 200, #"{"apiVersion":1,"state":"saved"}"#)
        let report = await client(transport).reportLiveActivity(.pushToStart("feed"), key: key, generation: PushTests.generation)
        #expect(report == .saved)
        let ask = try #require(transport.calls(PushTests.employeeChallenge).first)
        #expect(ask.json["operation"] as? String == "live_activity_start_token" && ask.json["expectedGeneration"] as? String == PushTests.generation)
        let sent = try #require(transport.calls(Self.startToken).first)
        #expect(sent.method == "PUT" && sent.json["token"] as? String == "feed" && sent.json["timeEntryId"] == nil)
        // The signature covers the challenge and this token, so the server can check it with the registered key.
        let signature = try #require((sent.json["signature"] as? String).flatMap(Self.base64url))
        let challenge = try JSONDecoder.nevora.decode(ChallengeReply.self, from: Data(PushTests.challenge(key, operation: "live_activity_start_token", generation: PushTests.generation).utf8)).challenge
        let publicKey = try P256.Signing.PublicKey(derRepresentation: key.spki)
        #expect(publicKey.isValidSignature(try P256.Signing.ECDSASignature(derRepresentation: signature), for: challenge.signedBytes(token: "feed")))
    }

    @Test func anUpdateTokenNamesItsTimeEntry() async throws {
        let transport = StubTransport(), key = EnclavePushKey(software: P256.Signing.PrivateKey())
        transport.on("POST", PushTests.employeeChallenge, 200, PushTests.challenge(key, operation: "live_activity_update_token", generation: PushTests.generation))
        transport.on("POST", Self.activityToken, 200, #"{"apiVersion":1,"state":"saved"}"#)
        #expect(await client(transport).reportLiveActivity(.update("beef", timeEntryId: "TE-1"), key: key, generation: PushTests.generation) == .saved)
        #expect(transport.calls(Self.activityToken).first?.json["timeEntryId"] as? String == "TE-1")
    }

    @Test func aServerWithoutTheFeatureOrARegistrationIsNotAnError() async throws {
        let key = EnclavePushKey(software: P256.Signing.PrivateKey())
        let none = StubTransport()
        #expect(await client(none).reportLiveActivity(.pushToStart("feed"), key: key, generation: nil) == .notRegistered)
        #expect(none.calls.isEmpty)
        // The challenge route doesn't know the operation yet: not offered.
        let old = StubTransport()
        old.on("POST", PushTests.employeeChallenge, 400, #"{"apiVersion":1,"state":"invalid"}"#)
        #expect(await client(old).reportLiveActivity(.pushToStart("feed"), key: key, generation: PushTests.generation) == .notOffered)
        // The token route isn't there yet.
        let half = StubTransport()
        half.on("POST", PushTests.employeeChallenge, 200, PushTests.challenge(key, operation: "live_activity_start_token", generation: PushTests.generation))
        #expect(await client(half).reportLiveActivity(.pushToStart("feed"), key: key, generation: PushTests.generation) == .notOffered)
        // A challenge for another operation is never signed.
        let wrong = StubTransport()
        wrong.on("POST", PushTests.employeeChallenge, 200, PushTests.challenge(key, operation: "rotate", generation: PushTests.generation))
        #expect(await client(wrong).reportLiveActivity(.pushToStart("feed"), key: key, generation: PushTests.generation) == .notRegistered)
        #expect(wrong.calls(Self.startToken).isEmpty)
    }

    @Test func turningItOffDeletesTheTokens() async {
        let transport = StubTransport()
        transport.on("DELETE", "/api/mobile/v1/employee/live-activity", 204, "")
        #expect(await client(transport).stopLiveActivity() == .saved)
        let gone = StubTransport()
        #expect(await client(gone).stopLiveActivity() == .notOffered)
    }

    // MARK: Banner preview

    static let preview = #"{"apiVersion":1,"state":"ready","preview":{"kind":"timeOff","requestId":"TO-1","name":"Ana Rivera Díaz","startDate":"2026-12-20","endDate":"2026-12-22","startAt":null,"revision":null,"approvable":true}}"#

    @Test func thePreviewIsShortAndTravelsWithTheNotification() async throws {
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/owner/notifications/N-1/preview", 200, Self.preview)
        let request = try #require(await client(transport, id: "QAOWNER", role: .owner).requestPreview(notificationId: "N-1"))
        #expect(request.id == "timeOff:TO-1" && request.name == "Ana R." && request.approvable)
        let back = try #require(WaitingRequest(userInfo: request.userInfo))
        #expect(back == request)
        let fix = try #require(WaitingRequest(preview: Data(#"{"state":"ready","preview":{"kind":"timeFix","requestId":"f1","name":"Luis Ortiz","startDate":null,"endDate":null,"startAt":"2026-12-05T11:30:00.000Z","revision":3,"approvable":false}}"#.utf8)))
        #expect(WaitingRequest(userInfo: fix.userInfo) == fix)
        #expect(JSONSerialization.isValidJSONObject(fix.userInfo))
    }

    @Test func noPreviewMeansAPlainBanner() async {
        let transport = StubTransport()
        #expect(await client(transport, id: "QAOWNER", role: .owner).requestPreview(notificationId: "N-9") == nil)
        #expect(WaitingRequest(preview: Data(#"{"state":"ready","preview":{"kind":"payroll","requestId":"x","name":"A","approvable":true}}"#.utf8)) == nil)
        #expect(WaitingRequest(preview: Data(#"{"state":"gone"}"#.utf8)) == nil)
    }

    @Test func onlyAPlainNotificationIdIsRead() {
        #expect(OwnerBanner.notificationId(["nevora": ["version": 1, "notificationId": "a1b2-c3_d4"]]) == "a1b2-c3_d4")
        #expect(OwnerBanner.notificationId(["nevora": ["version": 2, "notificationId": "a1"]]) == nil)
        #expect(OwnerBanner.notificationId(["nevora": ["version": 1, "notificationId": "../owner/requests"]]) == nil)
        #expect(OwnerBanner.notificationId(["aps": ["alert": "x"]]) == nil)
    }

    // MARK: Approval from outside the app

    @Test func approvesOnceUnderOneOperationIdAcrossALostReply() async throws {
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/owner/requests", 200, OwnerTests.requests)
        transport.drop("POST", Self.decide)
        transport.on("POST", Self.decide, 200, #"{"apiVersion":1,"state":"done","id":"c1","outcome":"completed"}"#)
        let approver = OutsideApprover(client: client(transport, id: "QAOWNER", role: .owner), timeout: .seconds(2))
        #expect(await approver.approve("shiftChange:c1", seenRevision: 2) == .approved(.shiftChange))
        let sends = transport.calls(Self.decide).filter { $0.method == "POST" }
        #expect(sends.count == 2)
        let ids = sends.compactMap { ($0.json["command"] as? [String: Any])?["operationId"] as? String }
        #expect(ids.count == 2 && ids[0] == ids[1])
    }

    @Test func staleOrUncheckedRequestsAreNotSent() async {
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/owner/requests", 200, OwnerTests.requests)
        let approver = OutsideApprover(client: client(transport, id: "QAOWNER", role: .owner), timeout: .seconds(2))
        #expect(await approver.approve("shiftChange:c1", seenRevision: 1) == .changed)
        #expect(await approver.approve("timeOff:TO-9", seenRevision: nil) == .gone)
        // The schedule couldn't be read, so the time off can't be shown to land on no shift.
        #expect(await approver.approve("timeOff:TO-1", seenRevision: nil) == .needsReview)
        #expect(transport.calls(Self.decide).allSatisfy { $0.method == "GET" })
        let offline = StubTransport()
        offline.offline = true
        #expect(await OutsideApprover(client: client(offline, id: "QAOWNER", role: .owner), timeout: .seconds(2)).approve("shiftChange:c1", seenRevision: 2) == .notLoaded)
    }

    @Test func twoLostRepliesAreUnconfirmed() async {
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/owner/requests", 200, OwnerTests.requests)
        transport.drop("POST", Self.decide, times: 2)
        let approver = OutsideApprover(client: client(transport, id: "QAOWNER", role: .owner), timeout: .seconds(2))
        #expect(await approver.approve("shiftChange:c1", seenRevision: 2) == .unconfirmed)
    }

    // MARK: Face ID cover

    final class FakeGate: BiometricGate, @unchecked Sendable {
        var enrolled: BiometricKind? = .faceID
        var state: Data? = Data([1])
        var answer: BiometricResult = .success
        var asked = 0
        func kind() -> BiometricKind? { enrolled }
        func enrolledState() -> Data? { state }
        func authenticate(reason: String) async -> BiometricResult { asked += 1; return answer }
    }

    @Test func offByDefaultAndTurningItOnAsksForFaceIDFirst() async {
        let gate = FakeGate(), lock = AppLock(gate: gate, memory: MemoryLockMemory())
        lock.signedIn("E1")
        #expect(!lock.enabled && !lock.locked)
        gate.answer = .cancelled
        #expect(await lock.setEnabled(true, reason: "r") == .cancelled)
        #expect(!lock.enabled)
        gate.answer = .success
        #expect(await lock.setEnabled(true, reason: "r") == .success)
        #expect(lock.enabled && gate.asked == 2)
        gate.enrolled = nil
        #expect(await AppLock(gate: gate, memory: MemoryLockMemory()).setEnabled(true, reason: "r") == .cancelled) // nobody signed in
    }

    @Test func locksAResumedSessionAndAfterTwoMinutesAway() async {
        let gate = FakeGate(), memory = MemoryLockMemory()
        memory.save("E1", state: Data([1]))
        let lock = AppLock(gate: gate, memory: memory)
        lock.signedIn("E1")
        #expect(lock.locked)
        #expect(await lock.unlock(reason: "r") == .success)
        #expect(!lock.locked)
        let t = Date(timeIntervalSince1970: 1_800_000_000)
        lock.didEnterBackground(now: t)
        lock.willEnterForeground(now: t.addingTimeInterval(119))
        #expect(!lock.locked)
        lock.didEnterBackground(now: t)
        lock.willEnterForeground(now: t.addingTimeInterval(120))
        #expect(lock.locked)
    }

    @Test func aFreshSignInIsNotCovered() {
        let memory = MemoryLockMemory()
        memory.save("E1", state: Data([1]))
        let lock = AppLock(gate: FakeGate(), memory: memory)
        lock.signedOut()
        lock.signedIn("E1")
        #expect(lock.enabled && !lock.locked)
    }

    @Test func changedFaceIDTurnsTheSwitchOffAndLeavesThePassword() async {
        let gate = FakeGate(), memory = MemoryLockMemory()
        memory.save("E1", state: Data([1]))
        let lock = AppLock(gate: gate, memory: memory)
        lock.signedIn("E1")
        gate.state = Data([2])
        #expect(await lock.unlock(reason: "r") == .unavailable)
        #expect(lock.locked && !lock.enabled && lock.enrollmentChanged && gate.asked == 0)
        #expect(memory.state("E1") == nil)
        lock.signedOut()
        #expect(!lock.locked && !lock.enrollmentChanged)
    }

    @Test func eachPersonHasTheirOwnSwitch() async {
        let gate = FakeGate(), memory = MemoryLockMemory()
        let lock = AppLock(gate: gate, memory: memory)
        lock.signedIn("E1")
        await lock.setEnabled(true, reason: "r")
        lock.signedOut()
        lock.signedIn("E2")
        #expect(!lock.enabled)
    }

    // MARK: Helpers

    struct ChallengeReply: Decodable { let challenge: NativeChallenge }

    static func base64url(_ text: String) -> Data? {
        var base = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while base.count % 4 != 0 { base += "=" }
        return Data(base64Encoded: base)
    }
}
