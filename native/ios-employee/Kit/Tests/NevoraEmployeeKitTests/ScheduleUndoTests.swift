import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Undo for the last schedule change (docs/native/phase-4-plan.md, decisions 7 and 8), against a stub of the native
/// API. Fictional people and places only.
@MainActor
struct ScheduleUndoTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    static let base = "/api/mobile/v1/owner/schedule"
    static let v1 = String(repeating: "a", count: 64), v2 = String(repeating: "b", count: 64), v3 = String(repeating: "c", count: 64)
    let weekPath = "\(base)/weeks/2026-12-07"
    let editPath = "\(base)/shifts/sh-1"

    func signedIn() -> (OwnerScheduleStore, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "ANA", role: .owner))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        return (OwnerScheduleStore(app: app, pause: { _ in }), transport)
    }

    static func shift(version: String, start: String, end: String, state: String = "changed") -> String {
        #"{"id":"sh-1","version":"\#(version)","employeeId":"2","employeeName":"Luis Ortiz","locationId":"loc-1","date":"2026-12-08","startTime":"\#(start)","endTime":"\#(end)","positionId":"pos-1","positionName":"Barista","notes":null,"isLead":false,"calledOut":false,"state":"\#(state)"}"#
    }

    static func week(_ shift: String) -> String { OwnerScheduleTests.week(shifts: [shift]) }

    static let done = #"{"apiVersion":1,"state":"done","id":"sh-1","warnings":[]}"#

    /// Loads the week, then drags sh-1 from 7:00–15:00 to 8:00–16:00. The server's next week read shows version v2.
    func moved() async -> (OwnerScheduleStore, StubTransport, OwnerShift) {
        let (store, transport) = signedIn()
        transport.then("GET", weekPath, 200, Self.week(Self.shift(version: Self.v1, start: "07:00", end: "15:00", state: "published")))
        await store.load("2026-12-07")
        let shift = store.week("2026-12-07").value!.shifts[0]
        var draft = shift.draft
        draft.startTime = "08:00"; draft.endTime = "16:00"
        transport.on("POST", editPath, 200, Self.done)
        transport.on("GET", weekPath, 200, Self.week(Self.shift(version: Self.v2, start: "08:00", end: "16:00")))
        _ = await store.save(draft, week: "2026-12-07", editing: shift)
        return (store, transport, shift)
    }

    @Test func remembersAnEditsPreviousValues() async {
        let (store, _, shift) = await moved()
        #expect(store.undo?.shiftId == "sh-1")
        #expect(store.undo?.before == shift.draft)
        #expect(store.undo?.after.startTime == "08:00")
    }

    @Test func undoSendsThePreviousTimesAgainstTheVersionTheEditMade() async {
        let (store, transport, _) = await moved()
        transport.on("GET", weekPath, 200, Self.week(Self.shift(version: Self.v3, start: "07:00", end: "15:00", state: "published")))
        let result = await store.undoLast()
        #expect(result == .success(.saved(id: "sh-1", warnings: [])))
        let sent = transport.calls(editPath).last?.json
        #expect(sent?["expectedVersion"] as? String == Self.v2)
        let body = sent?["shift"] as? [String: Any]
        #expect(body?["startTime"] as? String == "07:00" && body?["endTime"] as? String == "15:00")
        // An undo can't itself be undone, and the screen shows the server's record again.
        #expect(store.undo == nil)
        #expect(store.week("2026-12-07").value?.shifts.first?.state == .published)
    }

    @Test func writesNothingWhenSomeoneChangedTheShiftSince() async {
        let (store, transport, _) = await moved()
        // Someone else moved it to 10:00 after our edit; the screen has reloaded.
        transport.on("GET", weekPath, 200, Self.week(Self.shift(version: Self.v3, start: "10:00", end: "18:00")))
        await store.load("2026-12-07")
        let before = transport.calls(editPath).count
        #expect(await store.undoLast() == .success(.changed))
        #expect(transport.calls(editPath).count == before)
        #expect(store.undo == nil)
    }

    @Test func theServersVersionCheckStopsAStaleUndo() async {
        let (store, transport, _) = await moved()
        transport.on("POST", editPath, 409, #"{"apiVersion":1,"state":"changed"}"#)
        #expect(await store.undoLast() == .success(.changed))
        #expect(store.undo == nil)
    }

    @Test func keepsUndoWhenItCouldntBeSent() async {
        let (store, transport, _) = await moved()
        transport.offline = true
        #expect(await store.undoLast() == .failure(.offline))
        #expect(store.undo != nil)
    }

    @Test func aNewShiftIsntUndoneAndEndsTheLastUndo() async {
        let (store, transport, _) = await moved()
        transport.on("POST", "\(Self.base)/weeks/2026-12-07/shifts", 200, #"{"apiVersion":1,"state":"done","id":"sh-2","warnings":[]}"#)
        let draft = ShiftDraft(employeeId: "2", locationId: "loc-1", date: "2026-12-09", startTime: "07:00", endTime: "15:00")
        _ = await store.save(draft, week: "2026-12-07", editing: nil)
        #expect(store.undo == nil)
    }

    @Test func publishingEndsUndo() async {
        let (store, transport, _) = await moved()
        transport.on("POST", "\(weekPath)/publish", 200, #"{"apiVersion":1,"state":"done","revision":2,"people":1}"#)
        let review = PublishReview(version: "rev-1", draftLocationIds: [], hasChanges: true, people: [], warnings: [])
        _ = await store.publish("2026-12-07", review: review)
        #expect(store.undo == nil)
    }

    @Test func aRefusedEditKeepsTheEarlierUndo() async {
        let (store, transport, _) = await moved()
        transport.on("POST", editPath, 422, #"{"apiVersion":1,"state":"refused","reason":"SHIFT_OVERLAP"}"#)
        let current = store.week("2026-12-07").value!.shifts[0]
        var draft = current.draft
        draft.endTime = "20:00"
        #expect(await store.save(draft, week: "2026-12-07", editing: current) == .success(.refused(reason: "SHIFT_OVERLAP")))
        #expect(store.undo?.after.endTime == "16:00")
    }

    @Test func leavingTheWeekEndsUndo() async {
        let (store, _, _) = await moved()
        store.forgetUndo()
        #expect(store.undo == nil)
        #expect(await store.undoLast() == .failure(.invalid))
    }
}
