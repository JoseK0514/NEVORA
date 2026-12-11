import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct CoverageTests {
    static let path = "/api/mobile/v1/owner/coverage/weeks/2026-12-07"
    static let shifts = "/api/mobile/v1/owner/schedule/weeks/2026-12-07/shifts"
    static let gap = #"{"id":"g1","date":"2026-12-11","startTime":"16:00","endTime":"24:00","openPlaces":2,"needsLead":true,"positionId":"cook","positionName":"Cook","published":true,"candidates":[{"employeeId":"E1","name":"Ana Rivera","scheduledHours":12,"targetHours":32},{"employeeId":"E2","name":"Luis Díaz","scheduledHours":30,"targetHours":null}],"moreCandidates":3}"#
    static let read = #"{"apiVersion":1,"state":"ready","weekStart":"2026-12-07","today":"2026-12-10","locations":[{"id":"loc-1","name":"Plaza","gaps":[\#(gap)]}]}"#
    static let empty = #"{"apiVersion":1,"state":"ready","weekStart":"2026-12-07","today":"2026-12-10","locations":[]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsPlacesAndRankedPeople() async throws {
        let transport = StubTransport()
        let store = CoverageStore(app: app(transport), week: "2026-12-07")
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        let read = try #require(store.coverage.value)
        #expect(read.openPlaces == 2 && read.locations[0].gaps[0].candidates.map(\.employeeId) == ["E1", "E2"])
        #expect(read.locations[0].gaps[0].candidates[1].targetHours == nil && read.locations[0].gaps[0].moreCandidates == 3)
    }

    @Test func fillingAddsALeadShiftWithThePositionAndMidnightAsTheNextDay() async throws {
        let transport = StubTransport()
        let app = app(transport)
        let store = CoverageStore(app: app, week: "2026-12-07")
        let schedule = OwnerScheduleStore(app: app, pause: { _ in })
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        transport.on("POST", Self.shifts, 200, #"{"apiVersion":1,"state":"done","id":"sh-9","warnings":[]}"#)
        transport.on("GET", Self.path, 200, Self.empty)
        let location = try #require(store.coverage.value?.locations.first)
        let result = await store.fill(location.gaps[0], at: location, with: location.gaps[0].candidates[0], schedule: schedule)
        #expect(result == .success(.saved(id: "sh-9", warnings: [])))
        let shift = try #require(transport.calls(Self.shifts).first?.json["shift"] as? [String: Any])
        #expect(shift["employeeId"] as? String == "E1" && shift["locationId"] as? String == "loc-1" && shift["date"] as? String == "2026-12-11")
        #expect(shift["startTime"] as? String == "16:00" && shift["endTime"] as? String == "00:00")
        #expect(shift["positionId"] as? String == "cook" && shift["isLead"] as? Bool == true)
        #expect(store.coverage.value?.locations.isEmpty == true && store.filling == nil)
    }

    @Test func aRefusedFillLeavesThePlaceShown() async throws {
        let transport = StubTransport()
        let app = app(transport)
        let store = CoverageStore(app: app, week: "2026-12-07")
        transport.on("GET", Self.path, 200, Self.read)
        await store.load()
        transport.on("POST", Self.shifts, 422, #"{"apiVersion":1,"state":"refused","reason":"SHIFT_OVERLAP"}"#)
        let location = try #require(store.coverage.value?.locations.first)
        let result = await store.fill(location.gaps[0], at: location, with: location.gaps[0].candidates[1], schedule: OwnerScheduleStore(app: app, pause: { _ in }))
        #expect(result == .success(.refused(reason: "SHIFT_OVERLAP")))
        #expect(store.coverage.value?.openPlaces == 2)
    }
}
