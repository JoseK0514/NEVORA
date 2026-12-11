import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Add shifts to your calendar (Phase 2, Dec 7, 2026): the link is created once, shown once, replaced or turned off
/// against the generation on screen, and a lost reply is retried with the same operation so it never makes two links.
@MainActor
struct CalendarLinkTests {
    static let path = "/api/mobile/v1/employee/calendar"
    static let gen1 = "1c9e3d2f-5e6b-4a7c-9d8e-0f1a2b3c4d5e"
    static let gen2 = "2d0f4e3a-6f7c-4b8d-8e9f-1a2b3c4d5e6f"
    static let feed = "/api/calendar/\(String(repeating: "Q", count: 43))/schedule.ics"
    static func status(_ link: String, _ generation: String?) -> String {
        #"{"apiVersion":1,"state":"ready","link":"\#(link)","generation":\#(generation.map { "\"\($0)\"" } ?? "null"),"issuedAt":\#(generation == nil ? "null" : "\"2030-10-07T12:00:00.000Z\""),"canIssue":true}"#
    }

    func signedIn(_ transport: StubTransport) async -> (AppModel, MemoryTokenStore) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        return (app, tokens)
    }

    @Test func createsALinkShownOnceOnTheCompanyHost() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.status("none", nil))
        let store = CalendarLinkStore(app: app)
        await store.load()
        #expect(store.state.value == CalendarLinkStatus(link: .none, generation: nil, issuedAt: nil, canIssue: true))

        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"created","path":"\#(Self.feed)","generation":"\#(Self.gen1)"}"#)
        transport.on("GET", Self.path, 200, Self.status("on", Self.gen1))
        let result = await store.change(.issue)
        let feed = try #require(store.shown)
        #expect(result == .success(.created(feed: feed, generation: Self.gen1)))
        #expect(feed.absoluteString == "http://127.0.0.1:1\(Self.feed)")
        #expect(feed.webcal?.absoluteString == "webcal://127.0.0.1:1\(Self.feed)")
        #expect(store.state.value?.link == .on)
        // Exactly the three keys, with null for no generation, and no employee or authority of the app's own.
        let body = try #require(transport.calls(Self.path).last { $0.method == "POST" }?.json)
        #expect(Set(body.keys) == ["kind", "operationId", "expectedGeneration"])
        #expect(body["kind"] as? String == "issue")
        #expect(body["expectedGeneration"] is NSNull)
        store.hide()
        #expect(store.shown == nil)
    }

    @Test func aLostReplyIsRetriedWithTheSameOperationAndNeverShowsTheLinkTwice() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.status("on", Self.gen1))
        let store = CalendarLinkStore(app: app)
        await store.load()
        transport.drop("POST", Self.path)
        #expect(await store.change(.rotate) == .failure(.offline))
        #expect(store.unconfirmed?.command == .rotate)
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"shown_before","generation":"\#(Self.gen2)"}"#)
        transport.on("GET", Self.path, 200, Self.status("on", Self.gen2))
        #expect(await store.retry() == .success(.shownBefore(generation: Self.gen2)))
        let posts = transport.calls(Self.path).filter { $0.method == "POST" }
        #expect(posts.count == 2)
        #expect(posts[0].json["operationId"] as? String == posts[1].json["operationId"] as? String)
        #expect(posts[1].json["expectedGeneration"] as? String == Self.gen1)
        #expect(store.unconfirmed == nil)
        #expect(store.shown == nil)
        #expect(tokens.read() != nil)
    }

    @Test func turnsOffAndSaysWhenTheLinkChangedElsewhere() async {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.status("on", Self.gen1))
        let store = CalendarLinkStore(app: app)
        await store.load()
        transport.on("POST", Self.path, 409, #"{"apiVersion":1,"state":"changed"}"#)
        #expect(await store.change(.revoke) == .success(.changed))
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"unknown"}"#)
        #expect(await store.change(.revoke) == .success(.unknown))
        #expect(store.unconfirmed?.command == .revoke)
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"off","generation":"\#(Self.gen1)"}"#)
        transport.on("GET", Self.path, 200, Self.status("off", Self.gen1))
        #expect(await store.retry() == .success(.off(generation: Self.gen1)))
        #expect(store.state.value?.link == .off)
        transport.on("POST", Self.path, 422, #"{"apiVersion":1,"state":"no_locations"}"#)
        #expect(await store.change(.issue) == .success(.noLocations))
        #expect(tokens.read() != nil)
    }

    @Test func onlyTheServersOwnFeedPathBecomesALink() async {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        for path in ["https://evil.example/api/calendar/\(String(repeating: "Q", count: 43))/schedule.ics", "/api/calendar/short/schedule.ics",
                     "/api/calendar/\(String(repeating: "Q", count: 43))/schedule.ics?x=1", "/api/other/\(String(repeating: "Q", count: 43))/schedule.ics"] {
            transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"created","path":"\#(path)","generation":"\#(Self.gen1)"}"#)
            await #expect(throws: APIError.unreadable) { try await app.client.changeCalendarLink(.issue, operationId: UUID(), expectedGeneration: nil) }
        }
    }
}
