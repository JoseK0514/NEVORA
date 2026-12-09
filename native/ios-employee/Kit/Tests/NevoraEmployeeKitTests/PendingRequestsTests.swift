import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Requests made with no signal (P8, Dec 8, 2026): they wait on the phone, go out on their own with the first try's
/// bytes and operation ID, survive a relaunch, belong to one person at one workplace, and go at every sign-out.
@MainActor
struct PendingRequestsTests {
    let origin = BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!
    static let timeOffPath = "/api/mobile/v1/employee/time-off"
    static let done = #"{"apiVersion":1,"state":"done","id":"x"}"#

    func make(_ store: PendingRequestStore, transport: StubTransport = StubTransport()) -> (AppModel, StubTransport) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E", role: .employee))
        let client = APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "t")
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        transport.on("GET", Self.timeOffPath, 200, TimeOffTests.list)
        return (AppModel(client: client, pendingRequests: store), transport)
    }

    /// Sends a time-off request with no signal and returns the draft.
    func sendOffline(_ app: AppModel, _ transport: StubTransport, start: String = "2026-12-20") async -> TimeOffDraft {
        transport.offline = true
        let draft = TimeOffDraft(startDate: start, endDate: "2026-12-22", note: "Family visit")
        let result = await TimeOffStore(app: app).submit(draft)
        #expect(result == .failure(.offline))
        transport.offline = false
        return draft
    }

    @Test func aRequestWithNoSignalWaitsAndGoesOutOnceWithTheSameBytes() async throws {
        let store = MemoryPendingRequestStore()
        let (app, transport) = make(store)
        await app.launch()
        let timeOff = TimeOffStore(app: app)
        let draft = await sendOffline(app, transport)
        #expect(app.pending.map(\.kind) == [.timeOff])
        #expect(app.pending.first?.isWaiting == true)
        #expect(timeOff.isWaiting(draft.requestId))
        #expect(store.read()?.items.count == 1, "Written to the phone right away")

        transport.on("POST", Self.timeOffPath, 200, Self.done)
        await app.sendPending()
        #expect(app.pending.isEmpty)
        #expect(app.pendingDelivered == 1, "The lists it belongs to reload")
        #expect(store.read() == nil)
        let sent = try #require(transport.calls(Self.timeOffPath).last { $0.method == "POST" })
        let first = try JSONEncoder.nevora.encode(draft)
        #expect(sent.body == first, "The exact first try, operation ID and all")
        #expect(sent.json["requestId"] as? String == draft.requestId)
    }

    @Test func itSurvivesARelaunchForTheSamePersonOnly() async throws {
        let store = MemoryPendingRequestStore()
        let (app, transport) = make(store)
        await app.launch()
        _ = await sendOffline(app, transport)

        let (again, _) = make(store)
        await again.launch()
        #expect(again.pending.count == 1, "Still waiting after the app closed")

        #expect(store.read(for: "OTHER", workplace: nil) == nil)
        #expect(store.read(for: "AUDIT-E", workplace: "https://b.example.invalid") == nil)
    }

    @Test func aRefusalKeepsTheReasonAndIsNotSentAgain() async throws {
        let (app, transport) = make(MemoryPendingRequestStore())
        await app.launch()
        _ = await sendOffline(app, transport)
        transport.on("POST", Self.timeOffPath, 422, #"{"apiVersion":1,"state":"refused","reason":"overlap"}"#)
        await app.sendPending()
        #expect(app.pending.first?.problem == .refused("overlap"))
        let tries = transport.calls(Self.timeOffPath).filter { $0.method == "POST" }.count
        await app.sendPending()
        #expect(transport.calls(Self.timeOffPath).filter { $0.method == "POST" }.count == tries, "A refused request waits for the person")
        app.removePending(app.pending[0].id)
        #expect(app.pending.isEmpty)
    }

    @Test func stillNoSignalKeepsEverythingWaiting() async throws {
        let (app, transport) = make(MemoryPendingRequestStore())
        await app.launch()
        _ = await sendOffline(app, transport, start: "2026-12-20")
        _ = await sendOffline(app, transport, start: "2026-12-21")
        #expect(app.pending.count == 2)
        transport.offline = true
        await app.sendPending()
        #expect(app.pending.count == 2)
        let stillWaiting = app.pending.filter(\.isWaiting).count
        #expect(stillWaiting == 2)
        #expect(app.me != nil, "Still signed in")
    }

    @Test func signingOutDeletesThem() async throws {
        let store = MemoryPendingRequestStore()
        let (app, transport) = make(store)
        transport.on("POST", "/api/mobile/v1/auth/sign-out", 200, #"{"apiVersion":1,"state":"signed_out"}"#)
        await app.launch()
        _ = await sendOffline(app, transport)
        await app.signOut()
        #expect(app.pending.isEmpty)
        #expect(store.read() == nil)
    }

    @Test func anEndedSessionDeletesThem() async throws {
        let store = MemoryPendingRequestStore()
        let (app, transport) = make(store)
        await app.launch()
        _ = await sendOffline(app, transport)
        transport.on("POST", Self.timeOffPath, 401, Fixtures.ended)
        await app.sendPending()
        #expect(app.phase == .signedOut(.sessionEnded))
        #expect(store.read() == nil)
    }

    @Test func theOwnersOwnTimeOffNeverWaits() async throws {
        let (app, transport) = make(MemoryPendingRequestStore())
        await app.launch()
        transport.offline = true
        _ = await TimeOffStore(app: app, own: true).submit(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20"))
        #expect(app.pending.isEmpty)
    }

    @Test func aRequestTooOldToMatterIsDropped() async throws {
        let old = try PendingRequest.timeOff(TimeOffDraft(startDate: "2026-11-01", endDate: "2026-11-01"), at: .now.addingTimeInterval(-15 * 24 * 3600))
        let fresh = try PendingRequest.timeOff(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20"), at: .now)
        let store = MemoryPendingRequestStore(PendingRequests(employeeId: "AUDIT-E", workplace: nil, items: [old, fresh]))
        let (app, _) = make(store)
        await app.launch()
        #expect(app.pending.map(\.id) == [fresh.id])
        #expect(store.read()?.items.count == 1)
    }

    @Test func aTimeFixKeepsItsBasisAndDay() throws {
        let start = try #require(CorrectionDraft.iso.date(from: "2026-12-08T03:30:00Z"))
        let draft = CorrectionDraft(kind: .missing, locationId: "L1", start: start, end: start.addingTimeInterval(3600), reason: "Forgot")
        let request = try PendingRequest.timeFix(draft, basis: "b-1", timeZone: "America/Puerto_Rico", at: .now)
        #expect(request.date == "2026-12-07", "The company's day, not UTC's")
        let json = try #require(try JSONSerialization.jsonObject(with: request.body) as? [String: Any])
        #expect(json["basis"] as? String == "b-1")
        #expect((json["command"] as? [String: Any])?["operationId"] as? String == draft.operationId)
    }
}
