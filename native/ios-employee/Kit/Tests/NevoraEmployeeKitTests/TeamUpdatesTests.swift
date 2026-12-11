import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct TeamUpdatesTests {
    static let employeeBase = "/api/mobile/v1/employee/updates"
    static let ownerBase = "/api/mobile/v1/owner/updates"
    static let authority = String(repeating: "b", count: 64)
    static let hash = String(repeating: "a", count: 64)

    /// One update in the web's shape (fictional Costa Café content).
    static func item(_ id: String, title: String = "New closing checklist", ack: String = "REQUIRED", own: String? = nil,
                     published: String = "2026-12-10 13:05:00.123456+00", management: String? = nil) -> String {
        var fields = [#""state":"ready","id":"\#(id)","revisionId":"rev-\#(id)","contentHash":"\#(hash)","title":"\#(title)""#,
                      #""body":"Please read it before Friday.","type":"OPERATIONAL_UPDATE","publishedAt":"\#(published)""#,
                      #""editedAt":null,"acknowledgement":"\#(ack)","ownReadAt":null,"authority":"\#(authority)""#,
                      #""observedAt":"2026-12-10T13:06:00.000Z","validForMs":40000,"timeZone":"America/Puerto_Rico","expiresAt":null"#,
                      #""authorContext":"Management","canWithdraw":false"#]
        fields.append(own.map { #""ownAcknowledgedAt":"\#($0)""# } ?? #""ownAcknowledgedAt":null"#)
        if let management { fields.append(#""management":\#(management)"#) }
        return "{" + fields.joined(separator: ",") + "}"
    }

    static func list(_ items: [String], state: String = "complete") -> String {
        #"{"state":"\#(state)","observedAt":"2026-12-10T13:06:00.000Z","items":[\#(items.joined(separator: ","))],"reason":null,"validForMs":40000,"authority":"\#(authority)","timeZone":"America/Puerto_Rico"}"#
    }

    static let ownerItem = item("u-1", management: #"{"draft":{"type":"OPERATIONAL_UPDATE","scope":{"kind":"COMPANY"},"title":"t","body":"b","acknowledgement":"REQUIRED","expiresAt":null},"recipients":[{"employeeId":"6","name":"Luis Ortiz","acknowledgedAt":"2026-12-10T14:00:00.000+00:00"},{"employeeId":"7","name":"Sofía Marrero","acknowledgedAt":null}]}"#)

    func store(_ transport: StubTransport, owner: Bool) -> TeamUpdatesStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: owner ? "QAOWNER" : "QAEMP",
                                                    role: owner ? .owner : .employee))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport,
                                             tokens: tokens, appVersion: "t"))
        return TeamUpdatesStore(app: app, owner: owner)
    }

    @Test func theEmployeesListPutsWhatStillAsksFirstAndDropsAnItemItCantRead() async {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeeBase + "/list", 200, Self.list([
            Self.item("old", title: "Holiday hours", ack: "NONE", published: "2026-12-01 12:00:00+00"),
            Self.item("done", own: "2026-12-09 15:00:00.5+00", published: "2026-12-09 12:00:00+00"),
            Self.item("ask", published: "2026-12-08 12:00:00+00"),
            #"{"id":"broken"}"#,
        ]))
        await store.load()
        let list = store.list.value
        #expect(list?.ordered.map(\.id) == ["ask", "done", "old"])
        #expect(list?.waitingCount == 1)
        #expect(list?.complete == false, "An item the app couldn't read makes the list incomplete")
        #expect(list?.updates.first { $0.id == "done" }?.confirmedAt != nil)
        #expect(list?.updates.first { $0.id == "old" }?.canConfirm == false)
        #expect(!store.off)
    }

    @Test func turnedOffIsOffNotAFailure() async {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeeBase + "/list", 404, #"{"state":"unavailable","reason":"module_off"}"#)
        await store.load()
        #expect(store.off && store.list.value?.updates.isEmpty == true && store.list.error == nil)
        // The release profile's own 404 (an older server) reads the same way.
        transport.on("GET", Self.employeeBase + "/list", 404, #"{"error":"not_found"}"#)
        await store.load()
        #expect(store.off)
    }

    @Test func anOutageIsAFailureThatKeepsWhatShowed() async {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeeBase + "/list", 200, Self.list([Self.item("ask")]))
        await store.load()
        transport.on("GET", Self.employeeBase + "/list", 503, #"{"state":"unavailable","reason":"updates_unavailable"}"#)
        await store.load()
        #expect(store.list.error == .unavailable && store.list.value?.updates.count == 1 && !store.off)
    }

    @Test func gotItSendsTheExactAcknowledgementAndReusesItsOperationAfterAnUnknownAnswer() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeeBase + "/list", 200, Self.list([Self.item("ask")]))
        await store.load()
        let update = try #require(store.list.value?.updates.first)
        transport.then("POST", Self.employeeBase + "/command", 503, #"{"status":"outcome_unknown","operationId":"x"}"#)
        transport.on("POST", Self.employeeBase + "/command", 200, #"{"status":"committed","id":"ask","version":"rev-ask","operationId":"x"}"#)
        let result = await store.confirm(update)
        #expect(result == .success(.done))
        let sent = transport.calls(Self.employeeBase + "/command")
        #expect(sent.count == 2)
        let first = sent[0].json
        #expect(Set(first.keys) == ["kind", "operationId", "authority", "communicationId", "expectedRevisionId", "contentHash"])
        #expect(first["kind"] as? String == "ACKNOWLEDGE" && first["communicationId"] as? String == "ask")
        #expect(first["expectedRevisionId"] as? String == "rev-ask" && first["contentHash"] as? String == Self.hash)
        #expect(first["authority"] as? String == Self.authority)
        #expect(sent[0].body == sent[1].body, "A retry is the same request")
        let lookups = transport.calls.filter { $0.path.hasPrefix(Self.employeeBase + "/operation/") }
        #expect(lookups.count == 1)
    }

    /// Seeing an update that doesn't require Got it records the web's read receipt once (Jose, Dec 10, 2026: opened updates
    /// stayed unread). A required one, a confirmed one and one already read send nothing.
    @Test func seeingAnUpdateThatDoesntAskForGotItMarksItRead() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        let read = Self.item("seen", ack: "NONE").replacingOccurrences(of: #""ownReadAt":null"#, with: #""ownReadAt":"2026-12-10T13:10:00.000Z""#)
        transport.on("GET", Self.employeeBase + "/list", 200, Self.list([Self.item("info", ack: "NONE"), Self.item("ask"), Self.item("welcome", ack: "OPTIONAL", own: "2026-12-10T13:09:00.000Z"), read]))
        transport.on("POST", Self.employeeBase + "/command", 200, #"{"status":"committed","id":"info","version":"rev-info","operationId":"x"}"#)
        await store.load()
        #expect(store.list.value?.updates.first { $0.id == "seen" }?.readAt != nil)
        let recorded = await store.markShownRead()
        #expect(recorded == 1)
        let sent = transport.calls(Self.employeeBase + "/command").map(\.json)
        #expect(sent.count == 1)
        let body = try #require(sent.first)
        #expect(Set(body.keys) == ["kind", "operationId", "authority", "ref"])
        #expect(body["kind"] as? String == "MARK_READ" && body["authority"] as? String == Self.authority)
        let ref = try #require(body["ref"] as? [String: Any])
        #expect(ref["kind"] as? String == "COMMUNICATION" && ref["id"] as? String == "info" && ref["version"] as? String == "rev-info")
        // The same screen again sends nothing new for what was recorded this session.
        _ = await store.markShownRead()
        #expect(transport.calls(Self.employeeBase + "/command").count == 1)
    }

    @Test func gotItForAnUpdateThatChangedOrLeftReadsAsSuch() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeeBase + "/list", 200, Self.list([Self.item("ask")]))
        await store.load()
        let update = try #require(store.list.value?.updates.first)
        transport.on("POST", Self.employeeBase + "/command", 409, #"{"status":"conflict","reason":"source_or_operation_changed"}"#)
        #expect(await store.confirm(update) == .success(.changed))
        transport.on("POST", Self.employeeBase + "/command", 403, #"{"status":"blocked","reason":"access_denied"}"#)
        #expect(await store.confirm(update) == .success(.refused))
    }

    @Test func theOwnerSeesWhoConfirmedAndTheAudience() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: true)
        transport.on("GET", Self.ownerBase + "/list", 200, Self.list([Self.ownerItem]))
        await store.load()
        let update = try #require(store.list.value?.updates.first)
        #expect(update.audience == .everyone)
        #expect(update.confirmedCount == 1 && update.recipientCount == 2)
        #expect(update.recipients?.first { $0.name == "Sofía Marrero" }?.confirmedAt == nil)
    }

    @Test func theOwnersDraftIsTheWebsSixKeysWithANullExpiry() throws {
        var draft = TeamUpdateDraft(audience: .location("loc-1"), title: "  Inventory Saturday \r\n", body: "Arrive at 7.\r\nThanks.", askToConfirm: false)
        #expect(draft.isComplete)
        let json = try #require(try JSONSerialization.jsonObject(with: JSONEncoder.nevora.encode(draft.wire)) as? [String: Any])
        #expect(Set(json.keys) == ["type", "scope", "title", "body", "acknowledgement", "expiresAt"])
        #expect(json["expiresAt"] is NSNull)
        #expect(json["type"] as? String == "OPERATIONAL_UPDATE" && json["acknowledgement"] as? String == "NONE")
        #expect(json["title"] as? String == "Inventory Saturday" && json["body"] as? String == "Arrive at 7.\nThanks.")
        #expect((json["scope"] as? [String: String]) == ["kind": "LOCATION", "locationId": "loc-1"])
        draft.audience = .everyone
        let everyone = try #require(try JSONSerialization.jsonObject(with: JSONEncoder.nevora.encode(draft.wire)) as? [String: Any])
        #expect((everyone["scope"] as? [String: String]) == ["kind": "COMPANY"])
        draft.title = "Two\nlines"
        #expect(!draft.isComplete)
        draft.title = String(repeating: "x", count: 121)
        #expect(!draft.isComplete)
    }

    @Test func previewThenSendPinsTheAudienceAndKeepsOneOperation() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: true)
        let draft = TeamUpdateDraft(audience: .everyone, title: "Inventory", body: "Saturday at 7.")
        let fingerprint = String(repeating: "f", count: 64)
        transport.on("POST", Self.ownerBase + "/preview", 200, #"{"state":"ready","count":12,"fingerprint":"\#(fingerprint)","authority":"\#(Self.authority)"}"#)
        guard case .success(.ready(let preview)) = await store.preview(draft) else { Issue.record("preview"); return }
        #expect(preview.count == 12)
        transport.on("POST", Self.ownerBase + "/command", 200, #"{"status":"committed","id":"u-9","version":"r","operationId":"x"}"#)
        transport.on("GET", Self.ownerBase + "/list", 200, Self.list([]))
        #expect(await store.send(draft, preview: preview) == .success(.done))
        let body = try #require(transport.calls(Self.ownerBase + "/command").first?.json)
        #expect(Set(body.keys) == ["kind", "operationId", "authority", "draft", "audienceFingerprint"])
        #expect(body["kind"] as? String == "PUBLISH" && body["audienceFingerprint"] as? String == fingerprint)
        #expect(body["operationId"] as? String == draft.operationId.uuidString.lowercased())
        #expect(transport.calls(Self.ownerBase + "/list").count == 1, "The list reloads after a send")
    }

    @Test func aChangedTeamAndARefusedDraftReadAsSuch() async {
        let transport = StubTransport()
        let store = store(transport, owner: true)
        let draft = TeamUpdateDraft(audience: .location("loc-1"), title: "Inventory", body: "Saturday.")
        transport.on("POST", Self.ownerBase + "/preview", 403, #"{"state":"blocked","reason":"access_denied"}"#)
        #expect(await store.preview(draft) == .success(.refused))
        transport.on("POST", Self.ownerBase + "/command", 409, #"{"status":"conflict","reason":"source_or_operation_changed"}"#)
        transport.on("GET", Self.ownerBase + "/list", 200, Self.list([]))
        #expect(await store.send(draft, preview: TeamUpdatePreview(count: 3)) == .success(.changed))
        transport.on("POST", Self.ownerBase + "/preview", 404, #"{"state":"unavailable","reason":"module_off"}"#)
        #expect(await store.preview(draft) == .failure(.notFound) && store.off)
    }

    @Test func aLostSendThatCommittedIsFoundByItsOperation() async {
        let transport = StubTransport()
        let store = store(transport, owner: true)
        let draft = TeamUpdateDraft(title: "Inventory", body: "Saturday.")
        transport.on("POST", Self.ownerBase + "/command", 503, #"{"status":"outcome_unknown","operationId":"x"}"#)
        transport.on("GET", Self.ownerBase + "/operation/" + draft.operationId.uuidString.lowercased(), 200,
                     #"{"status":"committed","id":"u-9","version":"r","operationId":"x"}"#)
        transport.on("GET", Self.ownerBase + "/list", 200, Self.list([]))
        #expect(await store.send(draft, preview: TeamUpdatePreview(count: 3)) == .success(.done))
        #expect(transport.calls(Self.ownerBase + "/command").count == 1, "Found committed, so not sent twice")
    }

    @Test func contextListsThePlacesToWriteTo() async {
        let transport = StubTransport()
        let store = store(transport, owner: true)
        transport.on("GET", Self.ownerBase + "/context", 200, #"{"state":"ready","authority":"\#(Self.authority)","observedAt":"2026-12-10T13:00:00.000Z","validForMs":15000,"management":true,"businessDate":"2026-12-10","timeZone":"America/Puerto_Rico","locations":[{"id":"loc-1","label":"Calle Loíza","todayTeam":false},{"id":"loc-2","label":"Plaza","todayTeam":false}],"shifts":[]}"#)
        await store.loadContext()
        #expect(store.context.value?.locations.map(\.label) == ["Calle Loíza", "Plaza"])
    }

    @Test func timesReadInEitherFormat() {
        #expect(UpdateTime.parse("2026-12-10T13:05:00.123Z") != nil)
        #expect(UpdateTime.parse("2026-12-10T13:05:00.123+00:00") != nil)
        #expect(UpdateTime.parse("2026-12-10 13:05:00.123456+00") == UpdateTime.parse("2026-12-10T13:05:00.123Z"))
        #expect(UpdateTime.parse("2026-12-10 09:05:00-04") == UpdateTime.parse("2026-12-10T13:05:00Z"))
        #expect(UpdateTime.parse("yesterday") == nil)
    }
}
