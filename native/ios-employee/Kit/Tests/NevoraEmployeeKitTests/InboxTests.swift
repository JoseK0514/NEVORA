import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The notifications inbox (Phase 0B, Dec 5, 2026; docs/native/notifications-inbox-contract.md).
@MainActor
struct InboxTests {
    static let path = "/api/mobile/v1/owner/notifications"
    static let list = #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","complete":true,"unread":2,"items":[{"id":"n-1","kind":"MISSED_CLOCK_IN","type":"MISSED_CLOCK_IN","at":"2026-12-05T13:10:00.000Z","read":false,"action":"available","outcome":null,"names":["Luis Ortiz"],"count":null,"subject":null},{"id":"n-2","kind":"MANAGER_SUMMARY","type":"MANAGER_REVIEW","at":"2026-12-05T12:00:00.000Z","read":false,"action":"none","outcome":null,"names":[],"count":3,"subject":null},{"id":"n-3","kind":"TIME_OFF","type":"TIME_OFF_REQUESTED","at":"2026-12-04T12:00:00.000Z","read":true,"action":"none","outcome":"PENDING","names":["Pedro Santiago"],"count":null,"subject":{"kind":"requestDate","startDate":"2026-12-19","endDate":"2026-12-19"}}]}"#

    func signedIn(_ transport: StubTransport) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.confirm()
        return app
    }

    static func item(_ type: String?, kind: String? = nil, action: String? = "none", outcome: String? = nil, names: [String] = [], count: Int? = nil) -> InboxItem {
        InboxItem(id: "n", kind: kind, type: type, at: .now, read: false, action: action, outcome: outcome, names: names, count: count)
    }

    @Test func ownerSeesAnOpenShiftClaimHeadline() throws {
        let claim = Self.list.replacingOccurrences(of: "MISSED_CLOCK_IN", with: "OPEN_SHIFT_CLAIM")
        let inbox = try JSONDecoder.nevora.decode(Inbox.self, from: Data(claim.utf8))
        #expect(inbox.items[0].headline(owner: true) == .openShiftClaim)
    }

    @Test func readsTheListAndItsUnreadCount() async throws {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        let inbox = try #require(store.inbox.value)
        #expect(store.unread == 2)
        #expect(inbox.items.map { $0.headline(owner: true) } == [.missedClockIn, .thingsWaiting, .timeOffUpdate])
        #expect(inbox.items[0].name == "Luis Ortiz")
        #expect(inbox.items[1].tally == .waiting(3))
        #expect(inbox.items[2].subject == InboxSubject(kind: "requestDate", startDate: "2026-12-19", endDate: "2026-12-19"))
    }

    @Test func anOwnersOpenedItemReadsAsReadAndAGoneOneLeaves() async throws {
        let transport = StubTransport()
        let store = InboxStore(app: await signedIn(transport), owner: true)
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"opened","destination":{"screen":"requests"}}"#)
        let first = try #require(store.inbox.value?.items[0])
        #expect(await store.open(first) == .success(.opened(.requests)))
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls(Self.path).last?.body)) as! [String: String]
        #expect(body == ["operation": "open", "id": "n-1"])
        transport.on("POST", Self.path, 404, #"{"apiVersion":1,"state":"gone"}"#)
        let second = try #require(store.inbox.value?.items.first { $0.id == "n-2" })
        #expect(await store.open(second) == .success(.gone))
    }

    @Test func mapsEveryDestination() throws {
        func outcome(_ json: String) throws -> InboxOpenOutcome? { try JSONDecoder.nevora.decode(InboxOpenReply.self, from: Data(json.utf8)).outcome }
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"schedule","week":"2026-12-07"}}"#) == .opened(.schedule(week: "2026-12-07")))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"availability","week":"2026-12-14"}}"#) == .opened(.availability(week: "2026-12-14")))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"home"}}"#) == .opened(.home))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"requests","id":"t-leave-1"}}"#) == .opened(.requestItem(id: "t-leave-1")))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"none"}}"#) == .opened(.none))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"schedule"}}"#) == .opened(.none))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"pay"}}"#) == .opened(.pay))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"updates","id":"u-1"}}"#) == .opened(.updates(id: "u-1")))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"updates","id":null}}"#) == .opened(.updates(id: nil)))
        #expect(try outcome(#"{"state":"opened","destination":{"screen":"memos"}}"#) == .opened(.none))
        #expect(try outcome(#"{"state":"gone"}"#) == .gone)
        #expect(try outcome(#"{"state":"odd"}"#) == nil)
    }

    /// The web Employee list's rules (notifications-list.tsx, notificationTitle).
    @Test func wordsEmployeeItemsAsTheWebDoes() {
        #expect(Self.item("TIME_OFF_APPROVED").headline(owner: false) == .timeOffApproved)
        #expect(Self.item("SCHEDULE_PUBLISHED", action: "required").headline(owner: false) == .scheduleConfirm)
        #expect(Self.item("SWAP_RESPONSE_REQUIRED", action: "available", names: [" ", "Ana Colón"]).headline(owner: false) == .swapAsk(name: "Ana Colón"))
        #expect(Self.item("SWAP_RESPONSE_REQUIRED", action: "available").headline(owner: false) == .requestAvailable)
        #expect(Self.item("COVERAGE_INVITATION", action: "available", names: ["Ana"]).headline(owner: false) == .coverAsk(name: "Ana"))
        #expect(Self.item("SWAP_CLOSED", action: "complete").headline(owner: false) == .requestClosed)
        #expect(Self.item("AVAILABILITY_REMINDER", action: "required").headline(owner: false) == .availabilityDue)
        #expect(Self.item("AVAILABILITY_REMINDER", action: "complete").headline(owner: false) == .availabilitySent)
        #expect(Self.item("COMMUNICATION", kind: "COMMUNICATION", action: "required").headline(owner: false) == .updateToConfirm)
        #expect(Self.item("COMMUNICATION", kind: "COMMUNICATION").headline(owner: false) == .updateShared)
        #expect(Self.item("PAYROLL_STATEMENT").headline(owner: false) == .payStatementShared)
        #expect(Self.item("SOMETHING_NEW").headline(owner: false) == .other)
        #expect(Self.item(nil, kind: "TIME_OFF").headline(owner: false) == .timeOffAnswered)
    }

    @Test func wordsOwnerItemsByKind() {
        #expect(Self.item("COVERAGE_ATTENTION", kind: "MANAGER_SUMMARY", count: 4).headline(owner: true) == .thingsWaiting)
        #expect(Self.item("SWAP_REQUESTED", kind: "EXCHANGE").headline(owner: true) == .shiftRequestUpdate)
        #expect(Self.item("CLOCKER_FACE_REVIEW", kind: "CLOCKER_PHOTO").headline(owner: true) == .clockerPhoto)
        #expect(Self.item("PAYROLL_PREPARATION", kind: "PAYROLL_PREPARATION").headline(owner: true) == .payrollPreparation)
        #expect(Self.item("NEW_THING").headline(owner: true) == .other)
    }

    /// A decision notice says "Now cancelled" only when its request moved on to a known status.
    @Test func saysALaterStatusAndCountsOnlyWhereTheWebDoes() {
        #expect(Self.item("TIME_OFF_APPROVED", outcome: "CANCELLED").later == .cancelled)
        #expect(Self.item("TIME_OFF_APPROVED", outcome: "APPROVED").later == nil)
        #expect(Self.item("TIME_OFF_DENIED", outcome: "SOMETHING").later == nil)
        #expect(Self.item("TIME_OFF_REQUESTED", outcome: "CANCELLED").later == nil)
        #expect(Self.item("SCHEDULE_PUBLISHED", count: 0).tally == .shifts(0))
        #expect(Self.item("MANAGER_REVIEW", count: 2).tally == .waiting(2))
        #expect(Self.item("TIME_OFF_APPROVED", count: 2).tally == nil)
        #expect(Self.item("SCHEDULE_PUBLISHED", count: -1).tally == nil)
    }
}
