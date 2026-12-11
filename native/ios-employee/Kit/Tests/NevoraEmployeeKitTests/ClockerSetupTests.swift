import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Adding a Clocker tablet against a stub of the native API. Fictional places and fake codes only.
@MainActor
struct ClockerSetupTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    static let path = "/api/mobile/v1/owner/clocker-devices"
    static let rotatePath = path + "/dev-1/rotate"
    static let list = #"{"apiVersion":1,"state":"ready","devices":[{"id":"dev-1","name":"Front counter","locationId":"loc-1","locationName":"Santurce","version":1,"state":"ACTIVE","lastSeenAt":"2026-12-08T15:10:00.000Z"}]}"#
    static let done = #"{"apiVersion":1,"state":"done","device":{"id":"dev-1","name":"Front counter","locationId":"loc-1","version":1,"signInMode":"PIN","state":"PENDING","lastSeenAt":null,"enrollmentExpiresAt":"2026-12-08T15:10:00.000Z"},"setup":{"code":"FAKE CODE+1","clockerKey":"loc key/1","expiresAt":"2026-12-08T15:10:00.000Z"}}"#

    func signedIn() -> (ClockerSetupStore, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "ANA", role: .owner))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        return (ClockerSetupStore(app: app, pause: { _ in }), transport)
    }

    func posts(_ transport: StubTransport) -> [StubTransport.Call] { transport.calls(Self.path).filter { $0.method == "POST" } }

    @Test func sendsExactlyTheNameLocationAndALowercaseOperationId() async throws {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 200, Self.done)
        guard case .success(.ready(let ticket)) = await store.register(name: "  Front counter  ", locationId: "loc-1") else {
            Issue.record("not ready"); return
        }
        let body = try #require(posts(transport).first).json
        #expect(Set(body.keys) == ["operationId", "locationId", "name"])
        #expect(body["name"] as? String == "Front counter" && body["locationId"] as? String == "loc-1")
        let id = try #require(body["operationId"] as? String)
        #expect(id == id.lowercased() && UUID(uuidString: id) != nil)
        #expect(ticket.deviceName == "Front counter" && ticket.locationId == "loc-1")
        #expect(ticket.deviceId == "dev-1")
        #expect(ticket.expiresAt == ISO8601DateFormatter().date(from: "2026-12-08T15:10:00Z"))
        #expect(store.adding == false)
    }

    @Test func theLinkMatchesTheWebsAndNeverPrintsTheCode() throws {
        let ticket = try #require(ClockerTicket(origin: URL(string: "https://acme.nevora.app/")!, clockerKey: "loc key/1", code: "FAKE CODE+1",
                                                expiresAt: .distantFuture, deviceName: "Front", locationId: "loc-1"))
        #expect(ticket.url.absoluteString == "https://acme.nevora.app/clocker/loc%20key%2F1#setup=FAKE%20CODE%2B1")
        #expect(ClockerTicket.component("a-_.!~*'()b") == "a-_.!~*'()b")
        #expect(!String(describing: ticket).contains("FAKE") && !String(reflecting: ticket).contains("loc%20key"))
        #expect(!"\(ticket)".contains("CODE"))
        // Never a plain-HTTP link to anything but this computer.
        #expect(ClockerTicket(origin: URL(string: "http://acme.nevora.app")!, clockerKey: "k", code: "c", expiresAt: .now, deviceName: "", locationId: "") == nil)
        #expect(ClockerTicket(origin: URL(string: "https://acme.nevora.app")!, clockerKey: "", code: "c", expiresAt: .now, deviceName: "", locationId: "") == nil)
    }

    @Test func anUnknownAnswerOrADropIsSentAgainWithTheSameId() async throws {
        let (store, transport) = signedIn()
        transport.then("POST", Self.path, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.drop("POST", Self.path)
        transport.on("POST", Self.path, 200, Self.done)
        guard case .success(.ready) = await store.register(name: "Front counter", locationId: "loc-1") else { Issue.record("not ready"); return }
        let ids = posts(transport).compactMap { $0.json["operationId"] as? String }
        #expect(ids.count == 3 && Set(ids).count == 1)
    }

    @Test func readsTheOwnerInventoryAndRepeatsAReplacementWithTheSameReviewedVersion() async throws {
        let (store, transport) = signedIn()
        transport.on("GET", Self.path, 200, Self.list)
        await store.loadTablets()
        let tablet = try #require(store.tablets.value?.first)
        #expect(tablet.locationName == "Santurce" && tablet.state == .active)
        #expect(tablet.lastSeenAt == ISO8601DateFormatter().date(from: "2026-12-08T15:10:00Z"))
        transport.then("POST", Self.rotatePath, 202, #"{"state":"unknown"}"#)
        transport.on("POST", Self.rotatePath, 200, Self.done)
        guard case .success(.ready(let ticket)) = await store.replaceCode(for: tablet) else {
            Issue.record("no replacement ticket"); return
        }
        #expect(ticket.deviceId == tablet.id)
        let attempts = transport.calls(Self.rotatePath)
        #expect(attempts.count == 2)
        #expect(attempts.allSatisfy { Set($0.json.keys) == ["operationId", "expectedVersion"] && $0.json["expectedVersion"] as? Int == 1 })
        #expect(Set(attempts.compactMap { $0.json["operationId"] as? String }).count == 1)
        // Losing the read authority must not leave a previous company's device list on the screen.
        transport.on("GET", Self.path, 403, #"{"state":"denied"}"#)
        await store.loadTablets()
        #expect(store.tablets.value == nil && store.tablets.error == .denied)
    }

    @Test func aSecondTapKeepsTheIdUntilTheNameOrPlaceChanges() async throws {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        #expect(await store.register(name: "Front counter", locationId: "loc-1") == .success(.unknown))
        #expect(posts(transport).count == 3, "Three tries, then the Owner hears it")
        _ = await store.register(name: "Front counter ", locationId: "loc-1")
        _ = await store.register(name: "Back office", locationId: "loc-1")
        _ = await store.register(name: "Back office", locationId: "loc-2")
        let ids = posts(transport).compactMap { $0.json["operationId"] as? String }
        #expect(Set(ids[0..<6]).count == 1, "Same name once trimmed, same place: same tablet")
        #expect(Set(ids).count == 3)
    }

    @Test func aChangedAnswerStartsOverWithANewId() async throws {
        let (store, transport) = signedIn()
        transport.then("POST", Self.path, 409, #"{"apiVersion":1,"state":"changed"}"#)
        transport.on("POST", Self.path, 200, Self.done)
        #expect(await store.register(name: "Front counter", locationId: "loc-1") == .success(.changed))
        guard case .success(.ready) = await store.register(name: "Front counter", locationId: "loc-1") else { Issue.record("not ready"); return }
        let ids = posts(transport).compactMap { $0.json["operationId"] as? String }
        #expect(ids.count == 2 && ids[0] != ids[1])
    }

    @Test func aMissingCodeIsNotShownAndRefusalsAreNotRetried() async {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"done","device":{"id":"dev-1"},"setup":{"clockerKey":"k"}}"#)
        #expect(await store.register(name: "Front", locationId: "loc-1") == .success(.notShown))
        transport.on("POST", Self.path, 403, #"{"apiVersion":1,"state":"denied"}"#)
        #expect(await store.register(name: "Front", locationId: "loc-2") == .failure(.denied))
        transport.on("POST", Self.path, 400, #"{"apiVersion":1,"state":"invalid"}"#)
        #expect(await store.register(name: "Front", locationId: "loc-3") == .failure(.invalid))
        #expect(posts(transport).count == 3)
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        #expect(await store.register(name: "Front", locationId: "loc-4") == .failure(.unavailable))
        #expect(posts(transport).count == 6, "Unavailable is tried three times")
    }

    @Test func badNamesAndOfflineSendNothing() async {
        let (store, transport) = signedIn()
        #expect(await store.register(name: "   ", locationId: "loc-1") == .failure(.invalid))
        #expect(await store.register(name: String(repeating: "a", count: 81), locationId: "loc-1") == .failure(.invalid))
        #expect(await store.register(name: "Front", locationId: "") == .failure(.invalid))
        #expect(ClockerSetupStore.validName(String(repeating: "a", count: 80)))
        #expect(posts(transport).isEmpty)
        transport.offline = true
        #expect(await store.register(name: "Front", locationId: "loc-1") == .failure(.offline))
    }
}
