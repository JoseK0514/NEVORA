import Foundation
import Testing
@testable import NevoraEmployeeKit

/// A cancelled read (the screen went away, a newer pull replaced it) isn't the phone being offline: the screen goes back
/// to what it showed before the read, and is never left loading (found by the Owner checklists test, Dec 9, 2026).
@MainActor
struct CancellationTests {
    func signedIn(_ transport: StubTransport) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.confirm()
        return app
    }

    @Test func aCancelledReloadKeepsWhatWasShowing() async throws {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.on("GET", InboxTests.path, 200, InboxTests.list)
        await store.load()
        let shown = try #require(store.inbox.value)
        transport.cancel("GET", InboxTests.path)
        await store.load()
        #expect(store.inbox == .loaded(shown))
        #expect(store.inbox.error == nil)
    }

    @Test func aCancelledFirstReadIsIdleNotLoading() async {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.cancel("GET", InboxTests.path)
        await store.load()
        #expect(store.inbox == .idle)
        #expect(!store.inbox.isLoading)
    }

    @Test func aCancelledTaskPutsBackTheEarlierState() async throws {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.on("GET", InboxTests.path, 200, InboxTests.list)
        await store.load()
        let shown = try #require(store.inbox.value)
        transport.hold("GET", InboxTests.path)
        let reading = Task { await store.load() }
        while !store.inbox.isLoading { await Task.yield() }
        reading.cancel()
        await reading.value
        transport.release("GET", InboxTests.path)
        #expect(store.inbox == .loaded(shown))
    }

    @Test func aDroppedConnectionIsStillOffline() async throws {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.on("GET", InboxTests.path, 200, InboxTests.list)
        await store.load()
        transport.drop("GET", InboxTests.path)
        await store.load()
        #expect(store.inbox.error == .offline)
        #expect(store.inbox.value != nil)
    }
}
