import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Requests made with no signal (P8, Dec 8, 2026): they wait on the phone, go out on their own with the first try's
/// bytes and operation ID, survive a relaunch, belong to one person at one workplace, go when the person signs out,
/// and wait for the same person when the server ends the session.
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

    /// The server ended the session (expiry, a password changed on the web): nothing the person did, so what waits
    /// stays for their next sign-in and goes out then; the sign-in screen counts it.
    @Test func anEndedSessionKeepsThemForTheSamePerson() async throws {
        let store = MemoryPendingRequestStore()
        let (app, transport) = make(store)
        await app.launch()
        let draft = await sendOffline(app, transport)
        transport.on("POST", Self.timeOffPath, 401, Fixtures.ended)
        await app.sendPending()
        #expect(app.phase == .signedOut(.sessionEnded))
        #expect(app.pending.isEmpty, "Nothing shows while signed out")
        #expect(store.read()?.items.count == 1)
        #expect(app.unsentOnPhone == 1)

        let (again, transport2) = make(store)
        transport2.on("POST", Self.timeOffPath, 200, Self.done)
        await again.launch()
        await again.sendPending()
        #expect(again.pending.isEmpty)
        let sent = try #require(transport2.calls(Self.timeOffPath).last { $0.method == "POST" })
        #expect(sent.json["requestId"] as? String == draft.requestId)
    }

    /// The app closed after the session ended and opens with no session saved: the requests still wait (recheck N1).
    @Test func theyStayWhenTheAppOpensAgainAfterTheSessionEnded() async throws {
        let item = try PendingRequest.timeOff(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20"), at: .now)
        let store = MemoryPendingRequestStore(PendingRequests(employeeId: "AUDIT-E", workplace: nil, items: [item]))
        let client = APIClient(origin: origin, transport: StubTransport(), tokens: MemoryTokenStore(nil), appVersion: "t")
        let app = AppModel(client: client, pendingRequests: store)
        await app.launch()
        #expect(app.phase == .signedOut(.sessionEnded), "Sign-in says the request is waiting")
        #expect(app.unsentOnPhone == 1)
        #expect(store.read()?.items.count == 1)
    }

    @Test func openingWithNothingWaitingIsAPlainSignIn() async throws {
        let client = APIClient(origin: origin, transport: StubTransport(), tokens: MemoryTokenStore(nil), appVersion: "t")
        let app = AppModel(client: client, pendingRequests: MemoryPendingRequestStore())
        await app.launch()
        #expect(app.phase == .signedOut(nil))
    }

    @Test func someoneElseSigningInDeletesThem() async throws {
        let item = try PendingRequest.timeOff(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20"), at: .now)
        let store = MemoryPendingRequestStore(PendingRequests(employeeId: "SOMEONE-ELSE", workplace: nil, items: [item]))
        let (app, _) = make(store)
        await app.launch()
        #expect(app.pending.isEmpty)
        #expect(store.read() == nil, "Never kept behind another person's sign-in")
    }

    /// No signal at all: the shift's rules couldn't be read, so the can't-work waits without them and reads them when
    /// it goes out, as opening the form would.
    @Test func aCantWorkMadeWithNoSignalReadsTheRulesWhenItGoes() async throws {
        let (app, transport) = make(MemoryPendingRequestStore())
        await app.launch()
        let shift = Shift(id: "s1", date: "2026-12-10", startTime: "08:00", endTime: "16:00", locationId: "L1", locationName: "Main")
        let operation = UUID()
        #expect(ShiftChangeStore(app: app).saveForLater(shift, reason: .illness, note: " Fever ", operationId: operation))
        #expect(app.pending.first?.kind == .callout)
        #expect(app.pending.first?.date == "2026-12-10")

        transport.on("GET", "/api/mobile/v1/employee/shifts/s1/callout", 200, Self.start(date: "2026-12-10"))
        transport.on("POST", "/api/mobile/v1/employee/shift-changes", 200, Self.done)
        await app.sendPending()
        #expect(app.pending.isEmpty)
        let sent = try #require(transport.calls("/api/mobile/v1/employee/shift-changes").last { $0.method == "POST" })
        #expect(sent.json["sourceTermsFingerprint"] as? String == "v1:aa", "The rules' terms, read when it went out")
        #expect(sent.json["reasonCode"] as? String == "ILLNESS")
        #expect(sent.json["reasonNote"] as? String == "Fever")
        #expect(sent.json["operationId"] as? String == operation.uuidString.lowercased())
    }

    @Test func aCantWorkForAShiftThatMovedIsNotSent() async throws {
        let (app, transport) = make(MemoryPendingRequestStore())
        await app.launch()
        let shift = Shift(id: "s1", date: "2026-12-10", startTime: "08:00", endTime: "16:00", locationId: "L1", locationName: "Main")
        #expect(ShiftChangeStore(app: app).saveForLater(shift, reason: .illness, note: "", operationId: UUID()))
        transport.on("GET", "/api/mobile/v1/employee/shifts/s1/callout", 200, Self.start(date: "2026-12-11"))
        await app.sendPending()
        #expect(app.pending.first?.problem == .changed)
        #expect(transport.calls("/api/mobile/v1/employee/shift-changes").filter { $0.method == "POST" }.isEmpty)
    }

    static func start(date: String) -> String {
        #"{"apiVersion":1,"state":"ready","mode":"callout","enabled":true,"partial":false,"timeZone":"America/Puerto_Rico","allowed":true,"notice":null,"source":{"id":"s1","date":"\#(date)","startTime":"08:00","endTime":"16:00","location":"Main","position":null,"lead":false,"person":null,"weekStart":"2026-12-07","terms":{"sourceShiftId":"s1","sourceEpisodeId":"00000000-0000-4000-8000-000000000001","sourceTermsFingerprint":"v1:aa"}},"targets":[]}"#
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
