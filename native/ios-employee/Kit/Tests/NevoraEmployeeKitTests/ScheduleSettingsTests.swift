import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct ScheduleSettingsTests {
    static let path = "/api/mobile/v1/owner/schedule-settings"
    static let read = #"{"apiVersion":1,"state":"ready","staffing":[{"locationId":"loc-1","name":"Plaza","people":3,"lead":true,"version":"3|true"},{"locationId":"loc-2","name":"Loíza","people":null,"lead":null,"version":"|"}],"requests":{"swap":{"revision":2,"mode":"MANAGER_REVIEW","askMinutes":1440,"finishMinutes":120},"coverage":{"revision":0,"mode":null,"askMinutes":null,"finishMinutes":null}},"weekStartsOn":1}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsStaffingPolicyAndWeekStart() async throws {
        let transport = StubTransport()
        let store = ScheduleSettingsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        let read = try #require(store.settings.value)
        #expect(read.staffing.map(\.isSet) == [true, false] && read.weekStartsOn == 1)
        #expect(read.requests?.swap.mode == "MANAGER_REVIEW" && read.requests?.coverage.askMinutes == nil)
    }

    @Test func aStaffingSaveNamesTheVersionItWasMadeFrom() async throws {
        let transport = StubTransport()
        let store = ScheduleSettingsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        transport.on("POST", Self.path + "/staffing/loc-2", 200, #"{"apiVersion":1,"state":"done"}"#)
        let staffing = try #require(store.settings.value?.staffing.last)
        #expect(await store.save(StaffingDraft(staffing, people: 2, lead: false)) == .success(.done(id: nil)))
        let sent = try #require(transport.calls(Self.path + "/staffing/loc-2").first?.json)
        #expect(sent["expectedVersion"] as? String == "|" && sent["people"] as? Int == 2 && sent["lead"] as? Bool == false)
        #expect(Set(sent.keys) == ["operationId", "expectedVersion", "people", "lead"])
    }

    @Test func aPolicySendsNullsForUndecidedAndRefusesFinishingBeforeAsking() async throws {
        let transport = StubTransport()
        let store = ScheduleSettingsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        let requests = try #require(store.settings.value?.requests)
        var draft = RequestPolicyDraft(scope: "coverage", from: requests.coverage)
        draft.mode = "AUTOMATIC_WHEN_VALID"
        transport.on("POST", Self.path + "/requests/coverage", 200, #"{"apiVersion":1,"state":"done","revision":1}"#)
        #expect(await store.save(draft) == .success(.done(id: nil)))
        let sent = try #require(transport.calls(Self.path + "/requests/coverage").first?.json)
        #expect(sent["expectedRevision"] as? Int == 0 && sent["askMinutes"] is NSNull && sent["finishMinutes"] is NSNull)
        draft.askMinutes = 60; draft.finishMinutes = 90
        #expect(draft.problem == "order")
        #expect(await store.save(draft) == .failure(.invalid))
        #expect(transport.calls(Self.path + "/requests/coverage").count == 1)
    }

    @Test func aChangedPolicyReloads() async throws {
        let transport = StubTransport()
        let store = ScheduleSettingsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        let swap = try #require(store.settings.value?.requests?.swap)
        transport.on("POST", Self.path + "/requests/swap", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.save(RequestPolicyDraft(scope: "swap", from: swap)) == .success(.changed(reason: "conflict")))
        #expect(transport.calls(Self.path).count == 2)
    }
}
