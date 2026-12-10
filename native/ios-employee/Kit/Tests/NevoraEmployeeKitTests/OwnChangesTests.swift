import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The Owner's own changes (Codex contract, Dec 8, 2026): their own time off, hours fix and timecard approval take effect
/// as saved, an open punch can be closed with the web's management close, and History marks the Owner's own changes.
@MainActor
struct OwnChangesTests {
    let origin = BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!
    static let ownPath = "/api/mobile/v1/owner/requests/own-time-off"
    static let closePath = "/api/mobile/v1/owner/timecards/entries/E-open/close"
    static let authority = String(repeating: "c", count: 64)

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "t"))
    }

    static func row(_ id: String, status: String = "APPROVED", own: Bool = true) -> String {
        #"{"id":"\#(id)","startDate":"2026-12-21","endDate":"2026-12-22","startTime":null,"endTime":null,"note":null,"status":"\#(status)","requestedAt":"2026-12-08T12:00:00.000Z","decidedAt":"2026-12-08T12:00:00.000Z","decidedBy":"Ana Costa","declineNote":null,"paidTimeOff":null,"canWithdraw":false\#(own ? #","ownChange":true"# : "")}"#
    }

    // MARK: Own time off

    @Test func ownTimeOffReadsTheOwnersListAndSavesItApproved() async throws {
        let transport = StubTransport()
        let store = TimeOffStore(app: app(transport), own: true)
        transport.on("GET", Self.ownPath, 200, #"{"apiVersion":1,"state":"ready","enabled":true,"timeZone":"America/Puerto_Rico","waiting":[],"decided":[\#(Self.row("t-1")),\#(Self.row("t-0", own: false))]}"#)
        await store.load()
        let list = try #require(store.list.value)
        #expect(list.decided.map(\.isOwnChange) == [true, false], "A row without the marker reads as not the Owner's own")
        #expect(transport.calls("/api/mobile/v1/employee/time-off").isEmpty, "Never the Employee's list")

        transport.on("POST", Self.ownPath, 200, #"{"apiVersion":1,"state":"done","id":"t-2","outcome":"approved","ownChange":true}"#)
        let draft = TimeOffDraft(startDate: "2026-12-24", endDate: "2026-12-24", startTime: "13:00", endTime: "17:00", note: "  Doctor  ")
        #expect(await store.submit(draft) == .success(.done(id: "t-2")))
        let body = try #require(transport.calls(Self.ownPath).last { $0.method == "POST" }).json
        #expect(Set(body.keys) == ["kind", "requestId", "startDate", "endDate", "startTime", "endTime", "note"], "The web's planning command, with its kind")
        #expect(body["kind"] as? String == "request" && body["note"] as? String == "Doctor" && body["requestId"] as? String == draft.requestId)
        #expect(transport.calls(Self.ownPath).filter { $0.method == "GET" }.count == 2, "The list reloads from the server")
    }

    @Test func ownTimeOffRefusalsAndAnUnknownReplyKeepTheSameRequest() async throws {
        let transport = StubTransport()
        let store = TimeOffStore(app: app(transport), own: true)
        transport.on("GET", Self.ownPath, 200, #"{"apiVersion":1,"state":"ready","enabled":true,"timeZone":"America/Puerto_Rico","waiting":[],"decided":[]}"#)
        transport.on("POST", Self.ownPath, 422, #"{"apiVersion":1,"state":"refused","reason":"pto_overlap"}"#)
        let draft = TimeOffDraft(startDate: "2026-12-24", endDate: "2026-12-26")
        #expect(await store.submit(draft) == .success(.refused(reason: "pto_overlap")))
        transport.then("POST", Self.ownPath, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.on("POST", Self.ownPath, 200, #"{"apiVersion":1,"state":"done","id":"t-3","outcome":"approved","ownChange":true}"#)
        #expect(await store.submit(draft) == .success(.done(id: "t-3")))
        let ids = transport.calls(Self.ownPath).filter { $0.method == "POST" }.map { $0.json["requestId"] as? String }
        #expect(Set(ids) == [draft.requestId], "Every retry is the same request")
        transport.on("POST", Self.ownPath, 403, #"{"apiVersion":1,"state":"denied"}"#)
        #expect(await store.submit(draft) == .failure(.denied), "Time off turned off for the company")
    }

    // MARK: Own hours and timecard

    @Test func theOwnersOwnFixIsSavedApprovedAndSomeoneElsesWaits() async throws {
        let transport = StubTransport()
        let store = TimecardsStore(app: app(transport))
        transport.on("GET", TimecardsTests.path, 200, TimecardsTests.week([TimecardsTests.person("OWNER", "Ana Owner"), TimecardsTests.person("6", "Sofía Marrero")]))
        transport.on("GET", TimecardsTests.path + "/weeks/2026-11-30", 200, TimecardsTests.week([TimecardsTests.person("OWNER", "Ana Owner"), TimecardsTests.person("6", "Sofía Marrero")]))
        await store.load()
        let start = Date(timeIntervalSince1970: 1_764_590_400)
        let draft = CorrectionDraft(kind: .entry, timeEntryId: "E1", start: start, end: start.addingTimeInterval(8 * 3600), reason: "Forgot to clock out")

        transport.on("POST", TimecardsTests.path + "/fix", 200, #"{"apiVersion":1,"state":"done","id":"req-9","requestId":"req-9","revision":2,"waitsForReview":false,"ownChange":true}"#)
        #expect(await store.fix(OwnerTimeFixDraft(employeeId: "OWNER", draft: draft)) == .success(.done(id: "req-9")))
        #expect(store.lastFixApplied)

        transport.on("POST", TimecardsTests.path + "/fix", 200, #"{"apiVersion":1,"state":"done","id":"req-10","requestId":"req-10","revision":1,"waitsForReview":true}"#)
        #expect(await store.fix(OwnerTimeFixDraft(employeeId: "6", draft: draft)) == .success(.done(id: "req-10")))
        #expect(!store.lastFixApplied)

        // A reply without the field reads as waiting: the app never claims hours changed that it can't confirm.
        transport.on("POST", TimecardsTests.path + "/fix", 200, #"{"apiVersion":1,"state":"done","id":"req-11"}"#)
        _ = await store.fix(OwnerTimeFixDraft(employeeId: "OWNER", draft: draft))
        #expect(!store.lastFixApplied)
        transport.on("POST", TimecardsTests.path + "/fix", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        _ = await store.fix(OwnerTimeFixDraft(employeeId: "OWNER", draft: draft))
        #expect(!store.lastFixApplied)
    }

    @Test func theOwnersCleanCardIsApprovedLikeAnyOther() async throws {
        let body = TimecardsTests.week([TimecardsTests.person("OWNER", "Ana Owner"), TimecardsTests.person("6", "Sofía Marrero")])
            .replacingOccurrences(of: #""entries":"#, with: #""ownChange":true,"entries":"#)
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(body.utf8))
        #expect(read.people[0].canApprove && read.people[0].ownChange)
        #expect(read.clean.map(\.employeeId) == ["OWNER", "6"], "Approve all clean includes the Owner's own card")
        #expect(read.people[0].entries[0].recordedOffline == nil && !read.people[0].entries[0].isOpen)

        let transport = StubTransport()
        let store = TimecardsStore(app: app(transport))
        transport.on("GET", TimecardsTests.path, 200, body)
        transport.on("GET", TimecardsTests.path + "/weeks/2026-11-30", 200, body)
        await store.load()
        transport.on("POST", TimecardsTests.path + "/approve", 200, #"{"apiVersion":1,"state":"done","revision":1,"ownChange":true}"#)
        #expect(await store.approve(read.people[0]) == .success(.done(id: nil)))
        #expect(transport.calls(TimecardsTests.path + "/approve").first?.json["employeeId"] as? String == "OWNER")
    }

    @Test func anOlderServerStillBlocksTheOwnersCard() throws {
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(TimecardsTests.mixed.utf8))
        let own = try #require(read.people.first { $0.employeeId == "OWNER" })
        #expect(own.blockedBy == .yours && !own.canApprove && !own.ownChange)
    }

    @Test func entriesCarryTheOfflineMarkWhenTheClockerSentThemLater() throws {
        let body = TimecardsTests.week([TimecardsTests.person("6", "Sofía Marrero")]).replacingOccurrences(of: #""adjusted":false"#, with: #""adjusted":false,"recordedOffline":true"#)
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(body.utf8))
        #expect(read.people[0].entries[0].recordedOffline == true)
    }

    // MARK: Closing an open punch

    static let context = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-08T15:00:00.000Z","recoveryScope":"s","target":{"timeEntryId":"E-open","employeeName":"Ana Costa","locationName":"Calle Loíza","clockInAt":"2026-12-08T12:00:00.000Z","openBreakStartedAt":"2026-12-08T15:00:00.000Z"},"sourceHash":"\#(String(repeating: "d", count: 32))","authority":"\#(authority)","validForMs":45000}"#

    @Test func theCloseReadCarriesTheTargetOrSaysItIsClosed() throws {
        let ready = try JSONDecoder.nevora.decode(PunchCloseContext.self, from: Data(Self.context.utf8))
        #expect(!ready.closed && ready.target?.employeeName == "Ana Costa" && ready.target?.openBreakStartedAt != nil && ready.authority == Self.authority)
        let closed = try JSONDecoder.nevora.decode(PunchCloseContext.self, from: Data(#"{"apiVersion":1,"state":"closed","observedAt":"2026-12-08T15:00:00.000Z","authority":"\#(Self.authority)","validForMs":45000,"recoveryScope":"s","ownChange":true}"#.utf8))
        #expect(closed.closed && closed.target == nil && closed.sourceHash == nil)
        #expect(throws: DecodingError.self) { try JSONDecoder.nevora.decode(PunchCloseContext.self, from: Data(#"{"state":"later","authority":"x"}"#.utf8)) }
    }

    @Test func theCloseDraftChecksWhatTheServerRepeats() throws {
        let target = try #require(try JSONDecoder.nevora.decode(PunchCloseContext.self, from: Data(Self.context.utf8)).target)
        let now = Date(timeIntervalSince1970: 1_796_745_600) // 2026-12-08T16:00Z
        let make = { (end: Date, reason: String) in PunchCloseDraft(target: target, sourceHash: "h", closedAt: end, reason: reason) }
        #expect(make(now, "Forgot\nto clock out ").reason == "Forgot to clock out", "One line, trimmed")
        #expect(make(now, "  ").problem(target, now: now) == .reasonMissing)
        #expect(make(now, String(repeating: "x", count: 501)).problem(target, now: now) == .reasonTooLong)
        #expect(make(target.clockInAt, "x").problem(target, now: now) == .beforeClockIn)
        #expect(make(target.clockInAt.addingTimeInterval(3600), "x").problem(target, now: now) == .beforeBreak, "Ends after the open break started")
        #expect(make(now.addingTimeInterval(3600), "x").problem(target, now: now) == .inFuture)
        #expect(make(now.addingTimeInterval(-60), "x").problem(target, now: now.addingTimeInterval(600)) == nil)
    }

    @Test func closingSendsTheAuthorityAndTheWebsCommandAndRetriesTheSameOperation() async throws {
        let transport = StubTransport()
        let store = TimecardsStore(app: app(transport))
        transport.on("GET", Self.closePath, 200, Self.context)
        transport.on("GET", TimecardsTests.path, 200, TimecardsTests.week([TimecardsTests.person("OWNER", "Ana Owner")]))
        guard case .success(let context) = await store.closeContext(entryId: "E-open"), let target = context.target, let hash = context.sourceHash else {
            Issue.record("No context"); return
        }
        let end = target.clockInAt.addingTimeInterval(4 * 3600)
        let draft = PunchCloseDraft(target: target, sourceHash: hash, closedAt: end, reason: "Forgot to clock out")
        transport.then("POST", Self.closePath, 202, #"{"apiVersion":1,"state":"unknown","operationId":"\#(draft.operationId)"}"#)
        transport.on("POST", Self.closePath, 200, #"{"apiVersion":1,"state":"closed","receipt":{"status":"closed","operationId":"\#(draft.operationId)","timeEntryId":"E-open","closedAt":"2026-12-08T16:00:00.000Z","recordedAt":"2026-12-08T16:01:00.000Z","entryVersion":2,"clockRevision":3,"endedBreakId":"B1","ownChange":true}}"#)
        #expect(await store.close(draft, authority: context.authority) == .success(.done(id: draft.operationId)))
        let posts = transport.calls(Self.closePath).filter { $0.method == "POST" }
        #expect(posts.count == 2)
        #expect(posts.allSatisfy { $0.headers["x-nevora-management-close-authority"] == Self.authority })
        #expect(Set(posts.compactMap { $0.json["operationId"] as? String }) == [draft.operationId], "One operation across retries")
        let body = posts[0].json
        #expect(Set(body.keys) == ["operationId", "timeEntryId", "expectedSourceHash", "closedAt", "reason"])
        #expect((body["closedAt"] as? String)?.hasSuffix("Z") == true && body["expectedSourceHash"] as? String == hash)
        #expect(!store.closing)

        transport.on("POST", Self.closePath, 422, #"{"apiVersion":1,"state":"refused","reason":"invalid_interval"}"#)
        #expect(await store.close(draft, authority: context.authority) == .success(.refused(reason: "invalid_interval")))
        transport.on("POST", Self.closePath, 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.close(draft, authority: context.authority) == .success(.changed(reason: "conflict")))
        transport.on("POST", Self.closePath, 403, #"{"apiVersion":1,"state":"denied"}"#)
        #expect(await store.close(draft, authority: context.authority) == .failure(.denied))
        transport.on("GET", Self.closePath, 403, #"{"apiVersion":1,"state":"denied"}"#)
        #expect(await store.closeContext(entryId: "E-open") == .failure(.denied))
    }

    // MARK: History

    @Test func historyMarksTheOwnersOwnChangesAndKeepsTheMarkWhenSaved() throws {
        let own = HistoryTests.item("time_off", "o1", "Ana Costa", decided: "2026-12-08T10:00:00.000Z").replacingOccurrences(of: #""otherShift":null"#, with: #""otherShift":null,"ownChange":true"#)
        let body = #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","timeOff":{"state":"ready","more":false,"items":[\#(own),\#(HistoryTests.item("time_off", "t1", "Sofía Marrero"))]},"shiftChanges":{"state":"ready","items":[]}}"#
        let h = try JSONDecoder.nevora.decode(OwnerHistory.self, from: Data(body.utf8))
        #expect(h.items.map(\.ownChange) == [true, false])
        let again = try JSONDecoder.nevora.decode(OwnerHistory.Item.self, from: JSONEncoder.nevora.encode(h.items[0]))
        #expect(again == h.items[0])
        let plain = try JSONSerialization.jsonObject(with: JSONEncoder.nevora.encode(h.items[1])) as? [String: Any]
        #expect(plain?["ownChange"] == nil, "Only the Owner's own change carries the mark")
    }
}
