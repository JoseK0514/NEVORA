import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct TimecardsTests {
    static let path = "/api/mobile/v1/owner/timecards"
    static func person(_ id: String, _ name: String, state: String = "draft", issues: String = "[]", flags: String = "[]", blocked: String = "null", revision: Int = 0) -> String {
        #"{"employeeId":"\#(id)","name":"\#(name)","state":"\#(state)","revision":\#(revision),"sourceHash":"\#(String(repeating: "a", count: 32))","recordedMinutes":480,"breakMinutes":30,"maximumWeeklyHours":40,"issues":\#(issues),"flags":\#(flags),"blockedBy":\#(blocked),"pendingCorrections":0,"entries":[{"id":"E1","startAt":"2026-12-01T12:00:00.000Z","endAt":"2026-12-01T20:00:00.000Z","locationId":"loc-1","locationName":"Calle Loíza","positionName":null,"adjusted":false,"breaks":[{"id":"B1","name":"Lunch","startAt":"2026-12-01T16:00:00.000Z","endAt":null}]}]}"#
    }
    static func week(_ people: [String], start: String = "2026-11-30") -> String {
        #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","validForMs":45000,"week":{"startDate":"\#(start)","endDate":"2026-12-06"},"timeClockSetupNeeded":false,"people":[\#(people.joined(separator: ","))]}"#
    }
    static let mixed = week([
        person("6", "Sofía Marrero"),
        person("3", "Pedro Santiago", issues: #"["open_entry","some_new_issue"]"#, flags: #"["missed_punch","long_shift","coffee"]"#, blocked: #""issues""#),
        person("2", "Luis Ortiz", flags: #"["over_hours"]"#),
        person("OWNER", "Ana Owner", blocked: #""self""#),
        person("4", "Rosa Vega", state: "approved", blocked: #""state""#, revision: 1),
    ])

    func store(_ transport: StubTransport) -> TimecardsStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return TimecardsStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")))
    }

    @Test func readsTheWeekWithIssuesThatBlockAndFlagsThatDoNot() throws {
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(Self.mixed.utf8))
        #expect(read.week.startDate == "2026-11-30" && read.validForMs == 45000)
        let pedro = read.people[1]
        #expect(pedro.issues == [.openEntry, .other("some_new_issue")] && pedro.flags == [.missedPunch, .longShift] && pedro.blockedBy == .issues && !pedro.canApprove)
        // A flag alone holds nothing back.
        #expect(read.people[2].flags == [.overHours] && read.people[2].canApprove)
        #expect(read.people[3].blockedBy == .yours && read.people[4].state == .approved)
        #expect(read.clean.map(\.employeeId) == ["6", "2"])
        #expect(read.people[0].entries[0].breaks[0].endAt == nil && read.people[0].entries[0].canFix)
    }

    @Test func anUnknownStateOrBlockNeverOffersApprove() throws {
        let odd = Self.week([Self.person("9", "X", state: "archived"), Self.person("8", "Y", blocked: #""payroll_locked""#)])
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(odd.utf8))
        #expect(read.clean.isEmpty && read.people[1].blockedBy == .state)
    }

    @Test func approvesOneBoundToWhatWasSeenRetryingUnknownWithTheSameOperation() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.mixed)
        await store.load()
        #expect(store.weekStart == "2026-11-30")
        transport.on("POST", Self.path + "/approve", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", Self.path + "/approve", 200, #"{"apiVersion":1,"state":"done","revision":1}"#) }
        transport.on("GET", Self.path + "/weeks/2026-11-30", 200, Self.mixed)
        let result = await store.approve(store.week.value!.people[0])
        #expect(result == .success(.done(id: nil)))
        let sent = transport.calls(Self.path + "/approve").map(\.json)
        #expect(sent.count >= 2 && Set(sent.map { $0["operationId"] as? String }).count == 1)
        #expect(sent[0]["employeeId"] as? String == "6" && sent[0]["weekStart"] as? String == "2026-11-30")
        #expect(sent[0]["expectedRevision"] as? Int == 0 && (sent[0]["expectedSourceHash"] as? String)?.count == 32)
        #expect(store.approving.isEmpty)
        // A card with an issue is never sent.
        #expect(await store.approve(store.week.value!.people[1]) == .failure(.invalid))
    }

    @Test func approveAllCleanGoesOneByOneAndStopsAtTheFirstThatDoesNotGoThrough() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.mixed)
        transport.on("GET", Self.path + "/weeks/2026-11-30", 200, Self.mixed)
        await store.load()
        transport.on("POST", Self.path + "/approve", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        let batch = await store.approveAll(store.week.value!.clean)
        // The first clean card changed under the Owner: nothing after it is sent.
        #expect(batch.approved.isEmpty && batch.stoppedAt?.employeeId == "6" && batch.notSent == ["2"])
        #expect(transport.calls(Self.path + "/approve").count == 1)
        transport.on("POST", Self.path + "/approve", 200, #"{"apiVersion":1,"state":"done","revision":1}"#)
        let all = await store.approveAll(store.week.value!.clean)
        #expect(all.approved == ["6", "2"] && all.stoppedAt == nil)
        let ids = transport.calls(Self.path + "/approve").dropFirst().map { $0.json["operationId"] as? String }
        #expect(ids.count == 2 && Set(ids).count == 2)
    }

    @Test func approveAllSendsOnlyWhatTheOwnerConfirmedAsTheySawIt() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.mixed)
        await store.load()
        // The Owner confirms Sofía and Luis as shown.
        let confirmed = store.week.value!.clean
        #expect(confirmed.map(\.employeeId) == ["6", "2"])
        // By the time they tap, the view is stale and the week has changed: Luis's card has a new revision, and Rosa's
        // card is clean now. Neither was what the Owner saw.
        let changed = Self.week([
            Self.person("6", "Sofía Marrero"),
            Self.person("3", "Pedro Santiago", issues: #"["open_entry"]"#, blocked: #""issues""#),
            Self.person("2", "Luis Ortiz", flags: #"["over_hours"]"#, revision: 3),
            Self.person("OWNER", "Ana Owner", blocked: #""self""#),
            Self.person("4", "Rosa Vega"),
        ])
        transport.on("GET", Self.path + "/weeks/2026-11-30", 200, changed)
        transport.on("POST", Self.path + "/approve", 200, #"{"apiVersion":1,"state":"done","revision":1}"#)
        let batch = await store.approveAll(confirmed, now: Date().addingTimeInterval(3600))
        // Sofía goes through; Luis stops the batch as changed, like a single approval would; Rosa is never sent.
        #expect(batch.approved == ["6"] && batch.stoppedAt?.employeeId == "2" && batch.notSent.isEmpty)
        #expect(batch.stoppedAt?.outcome == .success(.changed(reason: "seen")))
        let sent = transport.calls(Self.path + "/approve").map { $0.json["employeeId"] as? String }
        #expect(sent == ["6"])
        #expect(store.approving.isEmpty)
        // Nothing confirmed, nothing sent.
        #expect(await store.approveAll([]) == TimecardsStore.BatchResult())
    }

    @Test func fixTimeSendsThePersonAndTheWebCorrectionFlat() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.mixed)
        transport.on("GET", Self.path + "/weeks/2026-11-30", 200, Self.mixed)
        await store.load()
        transport.on("POST", Self.path + "/fix", 200, #"{"apiVersion":1,"state":"done","id":"req-1","requestId":"req-1","revision":1,"waitsForReview":true}"#)
        let start = Date(timeIntervalSince1970: 1_764_590_400), end = start.addingTimeInterval(7.5 * 3600)
        let draft = CorrectionDraft(kind: .entry, timeEntryId: "E1", start: start, end: end, reason: " Forgot to clock out. ")
        #expect(await store.fix(OwnerTimeFixDraft(employeeId: "6", draft: draft)) == .success(.done(id: "req-1")))
        let body = try #require(transport.calls(Self.path + "/fix").first).json
        #expect(Set(body.keys) == ["employeeId", "operationId", "kind", "timeEntryId", "proposedStartAt", "proposedEndAt", "reason"])
        #expect(body["employeeId"] as? String == "6" && body["reason"] as? String == "Forgot to clock out." && (body["proposedEndAt"] as? String)?.hasSuffix("Z") == true)
        transport.on("POST", Self.path + "/fix", 422, #"{"apiVersion":1,"state":"refused","reason":"self_review"}"#)
        #expect(await store.fix(OwnerTimeFixDraft(employeeId: "OWNER", draft: draft)) == .success(.refused(reason: "self_review")))
        // An end before the start never leaves the phone.
        let backwards = CorrectionDraft(kind: .entry, timeEntryId: "E1", start: end, end: start, reason: "x")
        #expect(await store.fix(OwnerTimeFixDraft(employeeId: "6", draft: backwards)) == .failure(.invalid))
    }

    @Test func clockerRecoveryReadsPagesAndWhatTheLedgerRecorded() async throws {
        let transport = StubTransport()
        let store = store(transport)
        let request = #"{"requestId":"r1","commandId":"c1","requesterId":"6","requesterName":"Sofía Marrero","deviceName":"Front tablet","locationName":"Calle Loíza","requestedAt":"2026-12-07T11:58:00.000Z"}"#
        transport.on("GET", "/api/mobile/v1/owner/clocker-recovery", 200, #"{"state":"ready","requests":[\#(request)],"nextCursor":"abc_-1"}"#)
        transport.on("GET", "/api/mobile/v1/owner/clocker-recovery/older/abc_-1", 200, #"{"state":"ready","requests":[{"requestId":"r0","commandId":null,"requesterId":"3","requesterName":"Pedro Santiago","deviceName":"Front tablet","locationName":"Calle Loíza","requestedAt":"2026-12-06T09:00:00.000Z"}],"nextCursor":null}"#)
        await store.loadRecovery()
        await store.loadOlderRecovery()
        #expect(store.recovery.value?.requests.map(\.requestId) == ["r1", "r0"] && store.recovery.value?.nextCursor == nil)
        #expect(store.recovery.value?.requests[1].commandId == nil)
        transport.on("GET", "/api/mobile/v1/owner/clocker-recovery/c1", 200, #"{"state":"ready","commandId":"c1","receipts":[{"employeeId":"6","employeeName":"Sofía Marrero","deviceName":"Front tablet","locationName":"Calle Loíza","action":"CLOCK_IN","performedAt":"2026-12-07T11:57:59.000Z","timeEntryId":"E9"}]}"#)
        let review = try await store.review(commandId: "c1").get()
        #expect(review.receipts.first?.action == "CLOCK_IN")
        transport.on("GET", "/api/mobile/v1/owner/clocker-recovery/c2", 403, #"{"state":"denied"}"#)
        if case .success = await store.review(commandId: "c2") { Issue.record("a refused read must fail") }
    }

    // MARK: Offline punches to check (Dec 8, 2026)

    static let offlinePath = "/api/mobile/v1/owner/clocker-recovery/offline"
    static func held(_ id: String, action: String = "CLOCK_IN", reason: String = "late_delivery", saved: String = "2026-12-06 13:36:00.123456+00") -> String {
        #"{"commandId":"\#(id)","employeeId":"6","employeeName":"Sofía Marrero","locationId":"loc-1","locationName":"Calle Loíza","deviceName":"Front tablet","action":"\#(action)","tabletRecordedAt":"\#(saved)","receivedAt":"2026-12-06 18:10:02+00","reason":"\#(reason)"}"#
    }

    /// Seconds since 1970, to the millisecond (the formatter's own arithmetic may differ in the last bits).
    static func at(_ text: String) -> Double? { OfflinePunchReview.instant(text).map { ($0.timeIntervalSince1970 * 1000).rounded() / 1000 } }

    @Test func readsPostgresTextTimesAndIsoAlike() {
        // 2026-12-06T13:36:00Z is 1_796_564_160.
        #expect(Self.at("2026-12-06 13:36:00.123456+00") == 1_796_564_160.123)
        #expect(Self.at("2026-12-06T13:36:00.123Z") == 1_796_564_160.123)
        #expect(Self.at("2026-12-06 09:36:00.1-04") == 1_796_564_160.1)
        #expect(Self.at("2026-12-06 13:36:00+00") == 1_796_564_160)
        #expect(Self.at("2026-12-06 19:06:00+05:30") == 1_796_564_160)
        #expect(Self.at("not a time") == nil)
    }

    @Test func loadsTheHeldPunchesWithTheirReasons() async {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.offlinePath, 200, #"{"apiVersion":1,"state":"ready","items":[\#(Self.held("c1")),\#(Self.held("c2", action: "START_BREAK", reason: "clock_disagreement")),\#(Self.held("c3", reason: "something_new"))],"more":true,"timeZone":"America/Puerto_Rico"}"#)
        await store.loadOffline()
        let review = store.offline.value
        #expect(review?.items.map(\.id) == ["c1", "c2", "c3"] && review?.more == true && review?.timeZone == "America/Puerto_Rico")
        #expect(review?.items.map(\.why) == [.lateDelivery, .clockDisagreement, .other])
        #expect(review.flatMap { Self.at($0.items[0].tabletRecordedAt) } == 1_796_564_160.123)
        #expect(review?.items[0].arrivedAt == Date(timeIntervalSince1970: 1_796_580_602))
    }

    @Test func aServerWithoutTheListHasNothingToCheckButAFailureSaysSo() async {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.offlinePath, 404, #"{"state":"not_found"}"#)
        await store.loadOffline()
        #expect(store.offline.value == .empty && store.offline.error == nil)
        transport.on("GET", Self.offlinePath, 503, #"{"state":"unavailable"}"#)
        await store.loadOffline()
        // The empty list read earlier stays, marked as not refreshed.
        #expect(store.offline.value == .empty && store.offline.error != nil)
    }

    @Test func anOfflineEntryOnTheOwnersTimecardIsMarked() throws {
        let json = Self.week([Self.person("6", "Sofía Marrero")]).replacingOccurrences(of: #""adjusted":false,"#, with: #""adjusted":false,"recordedOffline":true,"#)
        let read = try JSONDecoder.nevora.decode(OwnerTimecardWeek.self, from: Data(json.utf8))
        #expect(read.people[0].entries[0].recordedOffline == true)
    }
}

