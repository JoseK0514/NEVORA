import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct OpenShiftsTests {
    static let ownerPath = "/api/mobile/v1/owner/open-shifts"
    static let employeePath = "/api/mobile/v1/employee/open-shifts"

    static func shift(_ id: String, date: String = "2026-12-12", start: String = "14:00", end: String = "20:00", state: String = "open",
                      pending: Bool = false, claimant: String? = nil) -> String {
        var fields = [#""id":"\#(id)","locationId":"loc-1","locationName":"Condado","positionId":"pos-1","positionName":"Barista""#,
                      #""date":"\#(date)","startTime":"\#(start)","endTime":"\#(end)","state":"\#(state)""#]
        if pending { fields.append(#""pendingOwnerConfirmation":true"#) }
        if let claimant { fields.append(#""claimant":{"id":"6","name":"\#(claimant)"}"#) }
        return "{" + fields.joined(separator: ",") + "}"
    }

    static let ownerBoard = #"{"apiVersion":1,"state":"ready","locations":[{"id":"loc-1","name":"Condado"}],"positions":[{"id":"pos-1","name":"Barista"}],"shifts":[\#(shift("a", date: "2026-12-13")),\#(shift("b", date: "2026-12-11", state: "filled", pending: true, claimant: "Sofía Marrero")),\#(shift("c", date: "2026-12-10", state: "filled", claimant: "Luis Ortiz")),\#(shift("d", date: "2026-12-09", state: "withdrawn")),\#(shift("e", date: "2026-12-12")),{"id":"broken"}]}"#

    func store(_ transport: StubTransport, owner: Bool = true) -> OpenShiftsStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: owner ? "QAOWNER" : "QAEMP",
                                                    role: owner ? .owner : .employee))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport,
                                             tokens: tokens, appVersion: "t"))
        return OpenShiftsStore(app: app, owner: owner)
    }

    @Test func theOwnersBoardSortsWaitingOpenAndSettledAndDropsAPostingItCantRead() async {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.ownerPath, 200, Self.ownerBoard)
        await store.load()
        let board = store.board.value
        #expect(board?.shifts.count == 5)
        #expect(board?.waiting.map(\.id) == ["b"] && board?.waiting.first?.claimant?.name == "Sofía Marrero")
        #expect(board?.open.map(\.id) == ["e", "a"])
        #expect(board?.settled.map(\.id) == ["c", "d"])
        #expect(board?.locations.map(\.name) == ["Condado"] && board?.positions.map(\.id) == ["pos-1"])
        #expect(board?.waiting.first?.weekStart == "2026-12-07")
        #expect(!store.off)
    }

    @Test func aStateThisAppDoesNotKnowIsKeptButNeverOpen() throws {
        let read = try JSONDecoder.nevora.decode(OpenShift.self, from: Data(Self.shift("x", state: "archived").utf8))
        #expect(read.state == .unknown && !read.isOpen && !read.isTaken)
    }

    @Test func lengthAndWeekReadTheBusinessDay() throws {
        let late = try JSONDecoder.nevora.decode(OpenShift.self, from: Data(Self.shift("x", date: "2026-12-13", start: "18:00", end: "24:00").utf8))
        #expect(late.minutes == 360 && late.weekStart == "2026-12-07")
        let overnight = try JSONDecoder.nevora.decode(OpenShift.self, from: Data(Self.shift("y", date: "2026-12-14", start: "22:00", end: "06:00").utf8))
        #expect(overnight.minutes == 480 && overnight.weekStart == "2026-12-14")
    }

    @Test func turnedOffReadsAsOffAndAMissingRouteAsNothing() async {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.ownerPath, 403, #"{"apiVersion":1,"state":"forbidden"}"#)
        await store.load()
        #expect(store.off && store.board.value?.shifts.isEmpty == true && store.board.error == nil)
        transport.on("GET", Self.ownerPath, 404, #"{"state":"not_found"}"#)
        await store.load()
        #expect(!store.off && store.board.value?.shifts.isEmpty == true)
        transport.on("GET", Self.ownerPath, 503, #"{"state":"unavailable"}"#)
        await store.load()
        #expect(store.board.error == .unavailable && store.board.value != nil)
    }

    @Test func postSendsExactlySevenKeysWithMidnightAs2400() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.ownerPath, 200, Self.ownerBoard)
        transport.on("POST", Self.ownerPath, 200, #"{"apiVersion":1,"state":"posted","id":"x"}"#)
        let id = UUID()
        let draft = OpenShiftDraft(id: id, locationId: "loc-1", positionId: "pos-1", date: "2026-12-12", startTime: "18:00", endTime: "00:00")
        #expect(draft.isComplete)
        let result = await store.post(draft)
        #expect(result == .success(.posted))
        let sent = try #require(transport.calls(Self.ownerPath).first { $0.method == "POST" }).json
        #expect(Set(sent.keys) == ["kind", "id", "locationId", "positionId", "date", "startTime", "endTime"])
        #expect(sent["kind"] as? String == "post" && sent["id"] as? String == id.uuidString.lowercased())
        #expect(sent["endTime"] as? String == "24:00" && sent["startTime"] as? String == "18:00")
        // The list reloads after the answer.
        #expect(transport.calls(Self.ownerPath).filter { $0.method == "GET" }.count == 1)
    }

    @Test func anUnknownPostIsResentWithTheSameId() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.ownerPath, 200, Self.ownerBoard)
        transport.then("POST", Self.ownerPath, 503, #"{"apiVersion":1,"state":"outcome_unknown","id":"x"}"#)
        transport.on("POST", Self.ownerPath, 200, #"{"apiVersion":1,"state":"posted","id":"x"}"#)
        let draft = OpenShiftDraft(locationId: "loc-1", positionId: "pos-1", date: "2026-12-12")
        #expect(await store.post(draft) == .success(.posted))
        let ids = transport.calls(Self.ownerPath).filter { $0.method == "POST" }.map { $0.json["id"] as? String }
        #expect(ids.count == 2 && Set(ids).count == 1)
    }

    @Test func withdrawAndItsRefusals() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.ownerPath, 200, Self.ownerBoard)
        await store.load()
        let open = try #require(store.board.value?.open.first)
        transport.on("POST", Self.ownerPath, 200, #"{"apiVersion":1,"state":"withdrawn","id":"e"}"#)
        #expect(await store.withdraw(open) == .success(.withdrawn))
        let body = try #require(transport.calls(Self.ownerPath).last { $0.method == "POST" }).json
        #expect(Set(body.keys) == ["kind", "id"] && body["kind"] as? String == "withdraw" && body["id"] as? String == "e")
        transport.on("POST", Self.ownerPath, 409, #"{"apiVersion":1,"state":"filled","id":"e"}"#)
        #expect(await store.withdraw(open) == .success(.filled))
        transport.on("POST", Self.ownerPath, 409, #"{"apiVersion":1,"state":"ineligible","id":"e","reason":"PUBLICATION_REVIEW_REQUIRED"}"#)
        #expect(await store.withdraw(open) == .success(.ineligible(reason: "PUBLICATION_REVIEW_REQUIRED")))
        transport.on("POST", Self.ownerPath, 403, #"{"apiVersion":1,"state":"forbidden"}"#)
        #expect(await store.withdraw(open) == .failure(.denied))
        #expect(store.writing == nil)
    }

    @Test func anEmployeeClaimsAndHearsWhereItLands() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeePath, 200, #"{"apiVersion":1,"state":"ready","shifts":[\#(Self.shift("e")),\#(Self.shift("b", state: "filled", pending: true))]}"#)
        await store.load()
        let board = try #require(store.board.value)
        #expect(board.open.map(\.id) == ["e"] && board.waiting.map(\.id) == ["b"] && board.locations.isEmpty)
        for (visibility, expected) in [("published", OpenShiftOutcome.Visibility.published), ("pending", .pending), ("draft", .draft)] {
            transport.on("POST", Self.employeePath, 200, #"{"apiVersion":1,"state":"claimed","id":"e","assignmentId":"s1","visibility":"\#(visibility)"}"#)
            #expect(await store.claim(board.open[0]) == .success(.claimed(expected)))
        }
        let body = try #require(transport.calls(Self.employeePath).last { $0.method == "POST" }).json
        #expect(Set(body.keys) == ["kind", "id"] && body["kind"] as? String == "claim")
        transport.on("POST", Self.employeePath, 410, #"{"apiVersion":1,"state":"withdrawn","id":"e"}"#)
        #expect(await store.claim(board.open[0]) == .success(.gone))
        transport.on("POST", Self.employeePath, 410, #"{"apiVersion":1,"state":"expired","id":"e"}"#)
        #expect(await store.claim(board.open[0]) == .success(.expired))
        transport.on("POST", Self.employeePath, 409, #"{"apiVersion":1,"state":"ineligible","id":"e","reason":"SHIFT_OVERLAP"}"#)
        #expect(await store.claim(board.open[0]) == .success(.ineligible(reason: "SHIFT_OVERLAP")))
        transport.on("POST", Self.employeePath, 409, #"{"apiVersion":1,"state":"conflict","id":"e"}"#)
        #expect(await store.claim(board.open[0]) == .success(.conflict))
        transport.on("POST", Self.employeePath, 404, #"{"apiVersion":1,"state":"unavailable"}"#)
        #expect(await store.claim(board.open[0]) == .failure(.notFound))
    }

    @Test func offlineKeepsTheListAndDoesNotReload() async throws {
        let transport = StubTransport()
        let store = store(transport, owner: false)
        transport.on("GET", Self.employeePath, 200, #"{"apiVersion":1,"state":"ready","shifts":[\#(Self.shift("e"))]}"#)
        await store.load()
        transport.offline = true
        let shift = try #require(store.board.value?.open.first)
        #expect(await store.claim(shift) == .failure(.offline))
        #expect(store.board.value?.open.map(\.id) == ["e"])
        #expect(transport.calls(Self.employeePath).filter { $0.method == "GET" }.count == 1)
    }
}
