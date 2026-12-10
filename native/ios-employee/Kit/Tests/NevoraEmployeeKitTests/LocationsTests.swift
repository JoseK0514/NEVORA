import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct LocationsTests {
    static let path = "/api/mobile/v1/owner/locations"
    static let list = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-10T14:00:00.000Z","locations":[{"id":"loc-1","name":"Plaza Las Américas","shortName":"Plaza","address":"525 Av. Roosevelt","active":true,"version":"2026-12-10 13:00:00.1+00","state":"setup","setup":["COVERAGE_NOT_CONFIGURED"],"people":3},{"id":"loc-2","name":"Loíza","shortName":"Loíza","address":null,"active":false,"version":"v9","state":"closed","setup":[],"people":0}]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsOpenAndClosedLocations() async throws {
        let transport = StubTransport()
        let store = LocationsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        let read = try #require(store.list.value)
        #expect(read.locations.count == 2 && read.open.map(\.id) == ["loc-1"])
        #expect(read.locations[0].setup == ["COVERAGE_NOT_CONFIGURED"] && read.locations[1].address == nil)
    }

    @Test func anAddSendsNoVersionAndAnEmptyAddressAsNull() async throws {
        let transport = StubTransport()
        let store = LocationsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.list)
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"done","id":"loc-3"}"#)
        let draft = LocationDraft(name: "  Bayamón ", shortName: "Bayamón", address: "  ")
        let result = await store.save(draft)
        #expect(result == .success(.done(id: "loc-3")))
        let sent = try #require(transport.calls(Self.path).first(where: { $0.method == "POST" })?.json)
        #expect(Set(sent.keys) == ["operationId", "name", "shortName", "address"])
        #expect(sent["name"] as? String == "Bayamón" && sent["address"] is NSNull)
        #expect(sent["operationId"] as? String == draft.operationId.uuidString.lowercased())
    }

    @Test func aRefusedCloseKeepsTheBlockersInTheServersOrder() async throws {
        let transport = StubTransport()
        let store = LocationsStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        transport.on("POST", Self.path + "/loc-1", 422, #"{"apiVersion":1,"state":"refused","reason":"LOCATION_RETIREMENT_BLOCKED","blockers":["SCHEDULE","OPEN_TIME"]}"#)
        var draft = LocationDraft(editing: try #require(store.list.value?.locations.first))
        draft.active = false
        let result = await store.save(draft)
        #expect(result == .success(.refused(reason: "LOCATION_RETIREMENT_BLOCKED")))
        #expect(store.blockers == ["SCHEDULE", "OPEN_TIME"])
        let sent = try #require(transport.calls(Self.path + "/loc-1").first?.json)
        #expect(sent["active"] as? Bool == false && sent["expectedVersion"] as? String == "2026-12-10 13:00:00.1+00")
        // A later save that isn't refused clears them.
        transport.on("POST", Self.path + "/loc-1", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        _ = await store.save(draft)
        #expect(store.blockers.isEmpty)
    }

    @Test func aDraftOutsideTheWebsLimitsIsNotSent() async {
        let transport = StubTransport()
        let store = LocationsStore(app: app(transport))
        #expect(LocationDraft(name: "", shortName: "A").problem == "name")
        #expect(LocationDraft(name: "A", shortName: String(repeating: "x", count: 49)).problem == "shortName")
        #expect(LocationDraft(name: "A", shortName: "A", address: "a\tb").problem == "address")
        #expect(LocationDraft(name: "A", shortName: "A", address: "Calle 1\nSan Juan").problem == nil)
        #expect(await store.save(LocationDraft(name: "", shortName: "A")) == .failure(.invalid))
        #expect(transport.calls(Self.path).isEmpty)
    }
}
