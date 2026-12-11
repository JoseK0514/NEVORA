import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The Owner's Schedule against a stub of the native API. Fictional people and places only.
@MainActor
struct OwnerScheduleTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    static let base = "/api/mobile/v1/owner/schedule"
    static let v1 = String(repeating: "a", count: 64), v2 = String(repeating: "b", count: 64)

    func signedIn() -> (OwnerScheduleStore, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "ANA", role: .owner))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        return (OwnerScheduleStore(app: app, pause: { _ in }), transport)
    }

    static func shift(_ id: String, version: String = v1, state: String = "draft", start: String = "07:00") -> String {
        #"{"id":"\#(id)","version":"\#(version)","employeeId":"2","employeeName":"Luis Ortiz","locationId":"loc-1","date":"2026-12-08","startTime":"\#(start)","endTime":"15:00","positionId":"pos-1","positionName":"Barista","notes":null,"isLead":false,"calledOut":false,"state":"\#(state)"}"#
    }

    static func week(_ monday: String = "2026-12-07", shifts: [String] = [shift("sh-1")], needed: Bool = true) -> String {
        #"{"apiVersion":1,"state":"ready","weekStart":"\#(monday)","currentWeekStart":"2026-12-07","today":"2026-12-08","timeZone":"America/Puerto_Rico","locations":[{"id":"loc-1","name":"Calle Loíza","shortName":"Loíza","status":"draft"}],"positions":[{"id":"pos-1","name":"Barista"}],"people":[{"id":"2","name":"Luis Ortiz","minutes":480,"locationIds":["loc-1"],"positionIds":["pos-1"]}],"shifts":[\#(shifts.joined(separator: ","))],"removed":[],"publish":{"draftLocations":1,"heldChanges":0,"needed":\#(needed)}}"#
    }

    let draft = ShiftDraft(employeeId: "2", locationId: "loc-1", date: "2026-12-08", startTime: "07:00", endTime: "15:00", positionId: "pos-1")

    @Test func loadsThisWeekFromTheServersToday() async {
        let (store, transport) = signedIn()
        transport.on("GET", "\(Self.base)/weeks/current", 200, Self.week())
        #expect(await store.loadCurrent() == "2026-12-07")
        #expect(store.currentWeek == "2026-12-07")
        let week = store.week("2026-12-07").value
        #expect(week?.shifts.first?.state == .draft)
        #expect(week?.shifts.first?.minutes == 480)
        #expect(week?.publish.needed == true)
        #expect(transport.calls.first?.headers["Authorization"] == "Bearer \(Fixtures.token)")
    }

    @Test func keepsTheWeekOnScreenWhenARefreshFails() async {
        let (store, transport) = signedIn()
        transport.on("GET", "\(Self.base)/weeks/2026-12-14", 200, Self.week("2026-12-14"))
        await store.load("2026-12-14")
        transport.offline = true
        await store.load("2026-12-14")
        #expect(store.week("2026-12-14").error == .offline)
        #expect(store.week("2026-12-14").value?.weekStart == "2026-12-14")
    }

    @Test func remembersWhyTheFirstLoadFailed() async {
        let (store, transport) = signedIn()
        transport.offline = true
        #expect(await store.loadCurrent() == nil)
        #expect(store.firstLoadError == .offline)
    }

    @Test func checksConflictsWithoutWriting() async {
        let (store, transport) = signedIn()
        transport.on("POST", "\(Self.base)/weeks/2026-12-07/shifts/check", 200, #"{"apiVersion":1,"state":"ready","issues":[{"code":"SHIFT_OVERLAP","blocking":true},{"code":"PROJECTED_OVERTIME_REVIEW","blocking":false}]}"#)
        let result = await store.check(draft, week: "2026-12-07", editing: "sh-1")
        #expect(result == .success([ShiftIssue(code: "SHIFT_OVERLAP", blocking: true), ShiftIssue(code: "PROJECTED_OVERTIME_REVIEW", blocking: false)]))
        let body = transport.calls.first?.json
        #expect(body?["shiftId"] as? String == "sh-1")
        #expect((body?["shift"] as? [String: Any])?["positionId"] as? String == "pos-1")
        #expect((body?["shift"] as? [String: Any])?.keys.contains("notes") == true)
    }

    @Test func retriesALostCreateWithTheSameOperationSoTheShiftIsAddedOnce() async {
        let (store, transport) = signedIn()
        let path = "\(Self.base)/weeks/2026-12-07/shifts"
        transport.drop("POST", path)
        transport.then("POST", path, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"done","id":"op","warnings":["PROJECTED_OVERTIME_REVIEW"]}"#)
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week())
        let result = await store.save(draft, week: "2026-12-07", editing: nil)
        #expect(result == .success(.saved(id: "op", warnings: ["PROJECTED_OVERTIME_REVIEW"])))
        let ids = transport.calls(path).compactMap { $0.json["operationId"] as? String }
        #expect(ids.count == 3 && Set(ids).count == 1)
        #expect(store.writing == nil)
        #expect(transport.calls("\(Self.base)/weeks/2026-12-07").count == 1)
    }

    @Test func aChangedDraftStartsANewOperation() async {
        let (store, transport) = signedIn()
        let path = "\(Self.base)/weeks/2026-12-07/shifts"
        transport.on("POST", path, 422, #"{"apiVersion":1,"state":"refused","reason":"SHIFT_OVERLAP"}"#)
        #expect(await store.save(draft, week: "2026-12-07", editing: nil) == .success(.refused(reason: "SHIFT_OVERLAP")))
        #expect(await store.save(draft, week: "2026-12-07", editing: nil) == .success(.refused(reason: "SHIFT_OVERLAP")))
        var later = draft; later.startTime = "08:00"
        _ = await store.save(later, week: "2026-12-07", editing: nil)
        let ids = transport.calls(path).compactMap { $0.json["operationId"] as? String }
        #expect(ids[0] == ids[1] && ids[1] != ids[2])
    }

    @Test func editsAgainstTheVersionShownAndReloadsWhenSomeoneElseChangedIt() async throws {
        let (store, transport) = signedIn()
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week())
        await store.load("2026-12-07")
        let shift = try #require(store.week("2026-12-07").value?.shifts.first)
        transport.on("POST", "\(Self.base)/shifts/sh-1", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week(shifts: [Self.shift("sh-1", version: Self.v2, start: "06:00")]))
        var edit = shift.draft; edit.startTime = "08:00"
        #expect(await store.save(edit, week: "2026-12-07", editing: shift) == .success(.changed))
        #expect(transport.calls("\(Self.base)/shifts/sh-1").first?.json["expectedVersion"] as? String == Self.v1)
        // The latest version is on screen for the Owner to look at again.
        #expect(store.week("2026-12-07").value?.shifts.first?.version == Self.v2)
        #expect(store.week("2026-12-07").value?.shifts.first?.startTime == "06:00")
    }

    @Test func deletesTheVersionShown() async throws {
        let (store, transport) = signedIn()
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week())
        await store.load("2026-12-07")
        let shift = try #require(store.week("2026-12-07").value?.shifts.first)
        transport.drop("POST", "\(Self.base)/shifts/sh-1/delete")
        transport.on("POST", "\(Self.base)/shifts/sh-1/delete", 200, #"{"apiVersion":1,"state":"done","id":"sh-1"}"#)
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week(shifts: []))
        #expect(await store.delete(shift, week: "2026-12-07") == .success(.saved(id: "sh-1", warnings: [])))
        #expect(transport.calls("\(Self.base)/shifts/sh-1/delete").count == 2)
        #expect(store.week("2026-12-07").value?.isEmpty == true)
    }

    @Test func previewsThenCopiesLastWeekOnce() async {
        let (store, transport) = signedIn()
        let summary = #"{"apiVersion":1,"state":"ready","shifts":12,"minutes":5760,"people":7,"already":0,"skipped":[{"employeeName":"Pedro Santiago","locationId":"loc-1","locationName":"Loíza","date":"2026-12-09","startTime":"07:00","endTime":"15:00","reason":"APPROVED_TIME_OFF"}],"warnings":[{"employeeName":"Luis Ortiz","locationId":"loc-1","locationName":"Loíza","date":"2026-12-10","startTime":"07:00","endTime":"15:00","codes":["PROJECTED_OVERTIME_REVIEW"]}]}"#
        transport.on("GET", "\(Self.base)/weeks/2026-12-14/copy", 200, summary)
        let preview = try? await store.copyPreview("2026-12-14").get()
        #expect(preview?.shifts == 12 && preview?.minutes == 5760 && preview?.people == 7)
        #expect(preview?.skipped.first?.reason == "APPROVED_TIME_OFF")
        #expect(preview?.warnings.first?.codes == ["PROJECTED_OVERTIME_REVIEW"])
        let path = "\(Self.base)/weeks/2026-12-14/copy"
        transport.then("POST", path, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.on("POST", path, 200, summary.replacingOccurrences(of: #""state":"ready""#, with: #""state":"done""#))
        transport.on("GET", "\(Self.base)/weeks/2026-12-14", 200, Self.week("2026-12-14"))
        guard case .success(.copied(let copied)) = await store.copyLastWeek(into: "2026-12-14") else { Issue.record("not copied"); return }
        #expect(copied.shifts == 12)
        let ids = transport.calls(path).filter { $0.method == "POST" }.compactMap { $0.json["operationId"] as? String }
        #expect(ids.count == 2 && Set(ids).count == 1)
        // The copy command takes a version 4 UUID, lowercased.
        #expect(ids.first == ids.first?.lowercased() && ids.first?.dropFirst(14).first == "4")
    }

    @Test func publishesTheReviewedVersionAndReplaysALostReply() async {
        let (store, transport) = signedIn()
        let review = #"{"apiVersion":1,"state":"ready","version":"\#(Self.v1)","draftLocationIds":["loc-1"],"hasChanges":true,"people":[{"employeeId":"2","name":"Luis Ortiz","added":[{"date":"2026-12-08","startTime":"07:00","endTime":"15:00","locationId":"loc-1"}],"removed":[],"changed":[]}],"warnings":[{"locationId":"loc-1","coverageGaps":2,"missingLeads":0,"underTarget":1,"overTarget":0,"needsSetup":false}]}"#
        transport.on("GET", "\(Self.base)/weeks/2026-12-07/publish", 200, review)
        guard case .success(let shown) = await store.publishReview("2026-12-07") else { Issue.record("no review"); return }
        #expect(shown.people.first?.count == 1)
        #expect(shown.warnings.first?.coverageGaps == 2)
        let path = "\(Self.base)/weeks/2026-12-07/publish"
        transport.drop("POST", path)
        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"done","id":"r1","revision":1,"people":1}"#)
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week(needed: false))
        #expect(await store.publish("2026-12-07", review: shown) == .success(.published(revision: 1, people: 1)))
        let posts = transport.calls(path).filter { $0.method == "POST" }
        #expect(posts.count == 2 && Set(posts.compactMap { $0.json["operationId"] as? String }).count == 1)
        #expect(posts.allSatisfy { $0.json["expectedVersion"] as? String == Self.v1 })
        #expect(store.week("2026-12-07").value?.publish.needed == false)
    }

    @Test func refusesToPublishAWeekThatChangedAfterTheReview() async {
        let (store, transport) = signedIn()
        transport.on("POST", "\(Self.base)/weeks/2026-12-07/publish", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 200, Self.week())
        let review = PublishReview(version: Self.v1, draftLocationIds: [], hasChanges: true, people: [], warnings: [])
        #expect(await store.publish("2026-12-07", review: review) == .success(.changed))
        #expect(transport.calls("\(Self.base)/weeks/2026-12-07").count == 1)
    }

    @Test func endsTheSessionWhenTheServerSaysSo() async {
        let (store, transport) = signedIn()
        transport.on("GET", "\(Self.base)/weeks/2026-12-07", 401, Fixtures.ended)
        await store.load("2026-12-07")
        #expect(store.week("2026-12-07").error == .sessionEnded)
    }

    @Test func findsTheMondayOfAnyDay() {
        #expect(OwnerScheduleStore.monday(of: "2026-12-13") == "2026-12-07")
        #expect(OwnerScheduleStore.monday(of: "2026-12-07") == "2026-12-07")
        #expect(OwnerScheduleStore.monday(of: "2026-12-10") == "2026-12-07")
        #expect(ShiftDraft.minutes("22:00", "02:00") == 240)
    }
}
