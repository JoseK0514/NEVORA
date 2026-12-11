import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct RosterTests {
    static let preview = "/api/mobile/v1/owner/roster/preview"
    static let add = "/api/mobile/v1/owner/roster"

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    static func ready(_ people: String, ready: Bool = true, remaining: String = "null") -> String {
        #"{"apiVersion":1,"state":"ready","expectedVersion":"7","ready":\#(ready),"people":[\#(people)],"capacity":{"activeEmployees":4,"employeeLimit":null,"remaining":\#(remaining),"adds":2}}"#
    }
    static let both = #"{"index":0,"id":"0042","firstName":"Ana","lastName":"Pérez Ruiz","phone":"787-555-0101","email":null,"problems":[]},{"index":1,"id":"0043","firstName":"Jo","lastName":"Rivera","phone":"787-555-0102","email":"jo@example.com","problems":[]}"#

    @Test func readsAPastedListOnePersonPerLine() {
        let list = RosterEntry.parse("""
        Name, Phone, Email
        Ana Pérez Ruiz, (787) 555-0101

        Jo Rivera\t787.555.0102\tjo@example.com
        luis@example.com Luis
        Marta Colón
        """)
        #expect(list.map(\.firstName) == ["Ana", "Jo", "Luis", "Marta"])
        #expect(list.map(\.lastName) == ["Pérez Ruiz", "Rivera", "", "Colón"])
        #expect(list.map(\.phone) == ["(787) 555-0101", "787.555.0102", "", ""])
        #expect(list.map(\.email) == [nil, "jo@example.com", "luis@example.com", nil])
    }

    @Test func aShortPhoneStaysAPhoneNotPartOfTheName() {
        let list = RosterEntry.parse("José Ortiz, 555-01, jose@example.invalid")
        #expect(list.map(\.firstName) == ["José"])
        #expect(list.map(\.lastName) == ["Ortiz"])
        #expect(list.map(\.phone) == ["555-01"])
    }

    @Test func numbersAfterTheSuggestionKeepingItsWidth() {
        let people = [RosterEntry(firstName: "A", lastName: "", phone: "1"), RosterEntry(employeeId: "0043", firstName: "B", lastName: "", phone: "2"), RosterEntry(firstName: "C", lastName: "", phone: "3")]
        #expect(RosterEntry.numbered(people, from: "0042").map(\.employeeId) == ["0042", "0043", "0044"])
        #expect(RosterEntry.numbered(people, from: "9").map(\.employeeId) == ["9", "0043", "10"])
        #expect(RosterEntry.numbered(people, from: nil).map(\.employeeId) == ["", "0043", ""])
        #expect(RosterEntry.numbered(people, from: "DM-01").map(\.employeeId) == ["", "0043", ""])
    }

    @Test func appendingContinuesTheNumbersAndStopsAtFifty() {
        let store = RosterStore(app: app(StubTransport()))
        store.append([RosterEntry(firstName: "A", lastName: "", phone: "1")], suggestedId: "0042")
        store.append(Array(repeating: RosterEntry(firstName: "B", lastName: "", phone: "2"), count: 3), suggestedId: "0042")
        #expect(store.entries.map(\.employeeId) == ["0042", "0043", "0044", "0045"])
        let left = store.append(Array(repeating: RosterEntry(firstName: "C", lastName: "", phone: "3"), count: 60), suggestedId: "0042")
        #expect(store.entries.count == 50 && left == 14)
    }

    @Test func aCheckSendsExactKeysAndTakesTheServersValues() async throws {
        let transport = StubTransport()
        let store = RosterStore(app: app(transport))
        store.append(RosterEntry.parse("Ana Pérez Ruiz, 7875550101\nJo Rivera, 787 555 0102, jo@example.com"), suggestedId: "0042")
        store.locationId = "cafe"
        transport.on("POST", Self.preview, 200, Self.ready(Self.both))
        guard case .success(.checked(let read)) = await store.check() else { Issue.record("no check"); return }
        #expect(read.ready && store.entries.map(\.phone) == ["787-555-0101", "787-555-0102"])
        let sent = try #require(transport.calls(Self.preview).first?.json)
        #expect(Set(sent.keys) == ["locationId", "people"])
        let first = try #require((sent["people"] as? [[String: Any]])?.first)
        #expect(Set(first.keys) == ["id", "firstName", "lastName", "phone", "email"] && first["email"] is NSNull && first["id"] as? String == "0042")
    }

    @Test func editingDropsTheCheckSoOnlyACheckedListIsAdded() async throws {
        let transport = StubTransport()
        let store = RosterStore(app: app(transport))
        store.append(RosterEntry.parse("Ana Pérez Ruiz, 7875550101\nJo Rivera, 7875550102"), suggestedId: "0042")
        store.locationId = "cafe"
        transport.on("POST", Self.preview, 200, Self.ready(Self.both))
        _ = await store.check()
        var jo = store.entries[1]; jo.lastName = "Rivera Soto"
        store.update(jo)
        #expect(store.preview == nil)
        #expect(await store.add() == .failure(.invalid))
        #expect(transport.calls(Self.add).isEmpty)
    }

    @Test func aProblemIsShownOnItsRowAndBlocksTheAdd() async throws {
        let transport = StubTransport()
        let store = RosterStore(app: app(transport))
        store.append(RosterEntry.parse("Ana Pérez, 12\nJo Rivera, 7875550102"), suggestedId: "0042")
        store.locationId = "cafe"
        let bad = #"{"index":0,"id":"0042","firstName":"Ana","lastName":"Pérez","phone":"12","email":null,"problems":[{"field":"phone","problem":"phone"}]},{"index":1,"id":"0043","firstName":"Jo","lastName":"Rivera","phone":"787-555-0102","email":null,"problems":[]}"#
        transport.on("POST", Self.preview, 200, Self.ready(bad, ready: false))
        _ = await store.check()
        #expect(store.problems(for: store.entries[0]).map(\.problem) == ["phone"] && store.problems(for: store.entries[1]).isEmpty)
        #expect(await store.add() == .failure(.invalid))
    }

    @Test func addingReusesItsOperationAfterALostReplyAndClearsTheList() async throws {
        let transport = StubTransport()
        let store = RosterStore(app: app(transport))
        store.append(RosterEntry.parse("Ana Pérez Ruiz, 7875550101\nJo Rivera, 7875550102"), suggestedId: "0042")
        store.locationId = "cafe"
        transport.on("POST", Self.preview, 200, Self.ready(Self.both))
        _ = await store.check()
        transport.then("POST", Self.add, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.then("POST", Self.add, 200, #"{"apiVersion":1,"state":"done","added":["0042","0043"]}"#)
        #expect(await store.add() == .success(.added(["0042", "0043"])))
        let calls = transport.calls(Self.add).compactMap { $0.json }
        #expect(calls.count == 2 && calls[0]["operationId"] as? String == calls[1]["operationId"] as? String)
        #expect(calls[0]["expectedVersion"] as? String == "7" && store.entries.isEmpty)
    }

    @Test func aRefusalNamesThePersonAndASingleCompanyServerSaysSo() async throws {
        let transport = StubTransport()
        let store = RosterStore(app: app(transport))
        store.append(RosterEntry.parse("Ana Pérez Ruiz, 7875550101\nJo Rivera, 7875550102"), suggestedId: "0042")
        store.locationId = "cafe"
        transport.on("POST", Self.preview, 200, Self.ready(Self.both))
        _ = await store.check()
        transport.on("POST", Self.add, 422, #"{"apiVersion":1,"state":"refused","reason":"details","index":1}"#)
        #expect(await store.add() == .success(.refused(reason: "details", index: 1)))
        #expect(store.preview == nil && store.entries.count == 2)
        transport.on("POST", Self.preview, 422, #"{"apiVersion":1,"state":"refused","reason":"not_enabled"}"#)
        #expect(await store.check() == .success(.notEnabled))
    }
}
