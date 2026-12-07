import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct TeamAvailabilityTests {
    static let path = "/api/mobile/v1/owner/availability"
    static let week = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","timeZone":"America/Puerto_Rico","currentWeek":"2026-12-07","weekStart":"2026-12-14","deadline":"2026-12-10T21:00:00.000Z","locked":false,"submitted":1,"people":[{"employeeId":"3","name":"Pedro Santiago","state":"not_submitted","submitted":false,"windowCount":0,"submittedAt":null,"updatedAt":null,"windows":[]},{"employeeId":"6","name":"Sofía Marrero","state":"submitted","submitted":true,"windowCount":1,"submittedAt":"2026-12-06T10:00:00.000Z","updatedAt":null,"windows":[{"dayOfWeek":1,"startTime":"08:00","endTime":"12:00","source":"weekly"}]},{"employeeId":"9","name":"X","state":"paused","submitted":false,"windowCount":0,"submittedAt":null,"updatedAt":null,"windows":[]}]}"#
    static let balance = #"{"apiVersion":1,"state":"ready","employeeId":"6","checkedOn":"2026-12-07","historyTruncated":false,"balances":[{"code":"VACATION","label":"Vacation","enabled":true,"balanceMinutes":480,"policyRevision":2,"fullDayMinutes":480},{"code":"OLD","label":"Old","enabled":false,"balanceMinutes":60,"policyRevision":null,"fullDayMinutes":null}],"entries":[{"id":"7","policyCode":"VACATION","kind":"adjustment","minutes":480,"effectiveDate":"2026-12-01","recordedAt":"2026-12-01T14:00:00.000Z","note":"Paper records"}]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsWhoStillOwesTheWeekAndTheDeadline() throws {
        let read = try JSONDecoder.nevora.decode(OwnerAvailabilityWeek.self, from: Data(Self.week.utf8))
        #expect(read.weekStart == "2026-12-14" && read.deadline == Date(timeIntervalSince1970: 1_796_936_400) && !read.locked)
        #expect(read.missing.map(\.employeeId) == ["3", "9"] && read.people[2].state == .other("paused"))
        #expect(read.people[1].windows.first?.dayOfWeek == 1 && read.people[1].state == .submitted)
    }

    @Test func aDeadlineGoesAsTheWorkplacesWallClockAndClearsWithNull() async throws {
        // 21:00Z is 5:00 PM in Puerto Rico.
        let draft = AvailabilityDeadlineDraft(weekStart: "2026-12-14", deadline: Date(timeIntervalSince1970: 1_796_936_400), timeZone: "America/Puerto_Rico")
        #expect(draft.wallClock == "2026-12-10T17:00")
        let transport = StubTransport()
        let store = TeamAvailabilityStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.week)
        transport.on("GET", Self.path + "/weeks/2026-12-14", 200, Self.week)
        await store.load()
        transport.on("POST", Self.path + "/deadline", 200, #"{"apiVersion":1,"state":"done","weekStart":"2026-12-14","deadline":"2026-12-10T21:00:00.000Z"}"#)
        #expect(await store.setDeadline(draft.deadline) == .success(.done(id: nil)))
        transport.on("POST", Self.path + "/deadline", 409, #"{"apiVersion":1,"state":"changed","reason":"time_zone"}"#)
        #expect(await store.setDeadline(nil) == .success(.changed(reason: "time_zone")))
        let sent = transport.calls(Self.path + "/deadline").map(\.json)
        #expect(sent[0]["deadline"] as? String == "2026-12-10T17:00" && sent[0]["timeZone"] as? String == "America/Puerto_Rico" && sent[0]["weekStart"] as? String == "2026-12-14")
        #expect(sent[1].keys.contains("deadline") && sent[1]["deadline"] is NSNull)
        #expect(store.weekStart == "2026-12-14" && !store.savingDeadline)
    }

    @Test func adjustsABalanceOncePerDraftAndNeverSendsAnEmptyNoteOrZero() async throws {
        let transport = StubTransport()
        let store = TimeOffBalanceStore(app: app(transport), employeeId: "6")
        let path = "/api/mobile/v1/owner/team/6/time-off"
        transport.on("GET", path, 200, Self.balance)
        await store.load()
        let read = try #require(store.balance.value)
        #expect(read.balances[0].canAdjust && !read.balances[1].canAdjust && read.entries[0].note == "Paper records")
        let draft = TimeOffAdjustmentDraft(employeeId: "6", balance: read.balances[0], effectiveDate: read.checkedOn, minutes: -120, note: "  Took a half day. ")
        transport.on("POST", path + "/adjust", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", path + "/adjust", 200, #"{"apiVersion":1,"state":"done","id":"8","minutes":-120,"balanceMinutes":360}"#) }
        #expect(await store.adjust(draft) == .success(.done(id: "8")))
        let sent = transport.calls(path + "/adjust").map(\.json)
        #expect(sent.count >= 2 && Set(sent.map { $0["operationId"] as? String }).count == 1)
        #expect(Set(sent[0].keys) == ["operationId", "policyCode", "expectedPolicyRevision", "effectiveDate", "minutes", "note"])
        #expect(sent[0]["note"] as? String == "Took a half day." && sent[0]["minutes"] as? Int == -120 && sent[0]["expectedPolicyRevision"] as? Int == 2)
        let calls = transport.calls(path + "/adjust").count
        #expect(await store.adjust(TimeOffAdjustmentDraft(employeeId: "6", balance: read.balances[0], effectiveDate: "2026-12-07", minutes: 0, note: "x")) == .failure(.invalid))
        #expect(await store.adjust(TimeOffAdjustmentDraft(employeeId: "6", balance: read.balances[0], effectiveDate: "2026-12-07", minutes: 60, note: "   ")) == .failure(.invalid))
        #expect(await store.adjust(TimeOffAdjustmentDraft(employeeId: "6", balance: read.balances[1], effectiveDate: "2026-12-07", minutes: 60, note: "x")) == .failure(.invalid))
        #expect(transport.calls(path + "/adjust").count == calls)
    }
}
