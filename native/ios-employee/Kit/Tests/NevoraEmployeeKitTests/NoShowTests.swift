import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct NoShowTests {
    static let path = "/api/mobile/v1/owner/team/2/no-shows"
    static let first = #"{"apiVersion":1,"state":"ready","name":"Luis Ortiz","older":false,"next":"2026-11-02:7","records":[{"id":"9","date":"2026-12-01","location":"Loíza","punchNeedsReview":true},{"id":"7","date":"2026-11-02","location":"Plaza","punchNeedsReview":false}]}"#
    static let older = #"{"apiVersion":1,"state":"ready","name":"Luis Ortiz","older":true,"next":null,"records":[{"id":"7","date":"2026-11-02","location":"Plaza","punchNeedsReview":false},{"id":"3","date":"2026-10-15","location":"Plaza","punchNeedsReview":false}]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsTheLatestPageThenAddsOlderOnesOnce() async throws {
        let transport = StubTransport()
        let store = NoShowStore(app: app(transport), employeeId: "2")
        transport.on("GET", Self.path, 200, Self.first)
        transport.on("GET", Self.path + "/before/2026-11-02%3A7", 200, Self.older)
        await store.load()
        #expect(store.history.value?.records.map(\.id) == ["9", "7"] && store.history.value?.records[0].punchNeedsReview == true)
        await store.loadOlder()
        #expect(store.history.value?.records.map(\.id) == ["9", "7", "3"] && store.history.value?.next == nil)
        await store.loadOlder()
        #expect(transport.calls(Self.path + "/before/2026-11-02%3A7").count == 1)
    }

    @Test func anOlderPageThatFailsKeepsWhatIsShown() async throws {
        let transport = StubTransport()
        let store = NoShowStore(app: app(transport), employeeId: "2")
        transport.on("GET", Self.path, 200, Self.first)
        await store.load()
        transport.offline = true
        await store.loadOlder()
        #expect(store.olderError == .offline && store.history.value?.records.count == 2 && !store.loadingOlder)
    }

    @Test func theOwnersOwnRecordIsDenied() async {
        let transport = StubTransport()
        let store = NoShowStore(app: app(transport), employeeId: "OWNER")
        transport.on("GET", "/api/mobile/v1/owner/team/OWNER/no-shows", 403, #"{"apiVersion":1,"state":"denied"}"#)
        await store.load()
        #expect(store.history.error == .denied)
    }
}
