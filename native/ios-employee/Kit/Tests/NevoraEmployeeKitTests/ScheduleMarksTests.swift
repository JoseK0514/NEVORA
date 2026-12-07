import Foundation
import Observation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct ScheduleMarksTests {
    static func week(needed: Bool, acknowledged: Bool, revision: String = "rev-2", changes: String = "") -> String {
        let marks = changes.isEmpty ? "" : #","changes":[{"shiftId":"a","kind":"changed","before":{"date":"2026-12-08","startTime":"08:00","endTime":"16:00","locationName":"Plaza","positionName":"Barista"}},{"shiftId":"b","kind":"added","before":null}],"removed":[{"date":"2026-12-11","startTime":"10:00","endTime":"17:00","locationName":"Loíza","positionName":null}]"#
        return #"{"apiVersion":1,"state":"published","weekStart":"2026-12-07","currentWeekStart":"2026-12-07","timeZone":"America/Puerto_Rico","shifts":[{"id":"a","date":"2026-12-08","startTime":"09:00","endTime":"17:00","locationId":"loc-1","locationName":"Loíza","locationAddress":null,"positionName":"Barista","designatedLead":false,"calloutApproved":false}],"unpublishedLocations":[],"acknowledgement":{"acknowledged":\#(acknowledged),"needed":\#(needed)},"changedShiftCount":3,"revision":"\#(revision)"\#(marks)}"#
    }

    func store(_ json: String, defaults: UserDefaults) async -> (ScheduleStore, ScheduleWeek) {
        let transport = StubTransport()
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 200, json)
        let store = ScheduleStore(app: app, seen: SeenWeeks(defaults: defaults))
        await store.start()
        return (store, store.week("2026-12-07").value!)
    }

    func fresh() -> UserDefaults {
        let name = "marks-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    @Test func aWeekWaitingToBeConfirmedKeepsItsMarksAfterALook() async {
        let (store, week) = await store(Self.week(needed: true, acknowledged: false, changes: "yes"), defaults: fresh())
        let marks = store.marks(week)
        #expect(marks.changed["a"]?.before?.startTime == "08:00")
        #expect(marks.changed["b"]?.kind == .added)
        #expect(marks.removed.map(\.date) == ["2026-12-11"])
        store.looked(at: week)
        #expect(!store.marks(week).isEmpty)
    }

    @Test func aConfirmedWeeksMarksGoOnceThePersonHasLooked() async {
        let defaults = fresh()
        let (store, week) = await store(Self.week(needed: false, acknowledged: true, changes: "yes"), defaults: defaults)
        #expect(!store.marks(week).isEmpty)
        store.looked(at: week)
        #expect(store.marks(week).isEmpty)
        // A newer revision is news again.
        let (later, newer) = await self.store(Self.week(needed: false, acknowledged: true, revision: "rev-3", changes: "yes"), defaults: defaults)
        #expect(!later.marks(newer).isEmpty)
    }

    /// A view reading the marks is told when a look is recorded, even though the week itself doesn't change.
    @Test func aLookRedrawsWhatReadsTheMarks() async {
        let (store, week) = await store(Self.week(needed: false, acknowledged: true, changes: "yes"), defaults: fresh())
        final class Told: @unchecked Sendable { var yes = false }
        let told = Told()
        withObservationTracking { _ = store.marks(week) } onChange: { told.yes = true }
        store.looked(at: week)
        #expect(told.yes)
        #expect(store.marks(week).isEmpty)
    }

    @Test func anOlderServerWithoutChangesMarksNothing() async {
        let (store, week) = await store(Self.week(needed: true, acknowledged: false), defaults: fresh())
        #expect(week.changes == nil)
        #expect(store.marks(week) == .none)
    }

    @Test func eachPersonHasTheirOwnRecordAndOldWeeksArePruned() {
        let seen = SeenWeeks(defaults: fresh())
        seen.record(person: "A", week: "2026-12-07", revision: "r1")
        #expect(seen.revision(person: "B", week: "2026-12-07") == nil)
        for day in 0..<40 { seen.record(person: "A", week: String(format: "2027-%02d-%02d", day / 28 + 1, day % 28 + 1), revision: "r") }
        #expect(seen.revision(person: "A", week: "2026-12-07") == nil)
        #expect(seen.revision(person: "A", week: "2027-02-12") == "r")
    }
}
