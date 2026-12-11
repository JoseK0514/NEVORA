import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct HistoryTests {
    static let path = "/api/mobile/v1/owner/history"
    static func item(_ type: String, _ id: String, _ name: String, other: String? = nil, outcome: String = "approved", requested: String = "2026-12-01T12:00:00.000Z", decided: String? = nil) -> String {
        let shift = type == "time_off" ? "null" : #"{"date":"2026-12-04","startTime":"08:00","endTime":"16:00","locationName":"Calle Loíza","positionName":null}"#
        return #"{"type":"\#(type)","id":"\#(id)","employeeId":"e-\#(id)","name":"\#(name)","otherName":\#(other.map { "\"\($0)\"" } ?? "null"),"outcome":"\#(outcome)","requestedAt":"\#(requested)","decidedAt":\#(decided.map { "\"\($0)\"" } ?? "null"),"decidedBy":null,"startDate":"2026-12-04","endDate":"2026-12-04","startTime":null,"endTime":null,"shift":\#(shift),"otherShift":null}"#
    }
    static let body = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","timeZone":"America/Puerto_Rico","timeOff":{"state":"ready","more":true,"items":[\#(item("time_off", "t1", "Sofía Marrero", decided: "2026-12-05T10:00:00.000Z")),\#(item("time_off", "t2", "Luis Ortiz", outcome: "cancelled", decided: "2026-12-02T10:00:00.000Z"))]},"shiftChanges":{"state":"ready","items":[\#(item("swap", "x1", "Pedro Santiago", other: "Sofía Marrero", decided: "2026-12-06T10:00:00.000Z")),\#(item("cant_work", "c1", "Rosa Vega", outcome: "declined")),\#(item("rota_trade", "n1", "Rosa Vega", outcome: "settled", decided: "2026-12-03T10:00:00.000Z"))]}}"#

    @Test func mergesNewestDecisionFirstAndKeepsUnknownKindsUnderAllOnly() throws {
        let h = try JSONDecoder.nevora.decode(OwnerHistory.self, from: Data(Self.body.utf8))
        #expect(h.items.map(\.id) == ["x1", "t1", "n1", "t2", "c1"])
        #expect(h.olderTimeOffOnWeb && h.items[0].otherName == "Sofía Marrero" && h.items[0].shift?.locationName == "Calle Loíza")
        #expect(h.items[2].kind == .other("rota_trade") && h.items[2].outcome == .other("settled"))
        #expect(h.items[4].decidedAt == nil && h.items[3].outcome == .cancelled)
        #expect(OwnerHistory.Kind.filters.allSatisfy { k in h.search("", kind: k).allSatisfy { $0.kind == k } })
        #expect(h.search("", kind: .timeOff).map(\.id) == ["t1", "t2"])
    }

    @Test func searchesByEitherPersonIgnoringCaseAndAccents() throws {
        let h = try JSONDecoder.nevora.decode(OwnerHistory.self, from: Data(Self.body.utf8))
        // Sofía requested one time off and is the other side of Pedro's swap.
        #expect(h.search("sofia").map(\.id) == ["x1", "t1"])
        #expect(h.search("  SOFÍA ", kind: .swap).map(\.id) == ["x1"])
        #expect(h.search("rosa", kind: .cantWork).map(\.id) == ["c1"])
        #expect(h.search("nobody").isEmpty && h.search("").count == 5)
    }

    @Test func aTypeThatCouldNotBeReadSaysSoAndTheStoreFilters() async throws {
        let transport = StubTransport()
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        let store = HistoryStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")))
        transport.on("GET", Self.path, 200, #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","timeOff":{"state":"ready","more":false,"items":[\#(Self.item("time_off", "t1", "Sofía Marrero"))]},"shiftChanges":{"state":"unavailable"}}"#)
        await store.load()
        let h = try #require(store.history.value)
        #expect(!h.olderTimeOffOnWeb && h.isUnavailable(.swap) && h.isUnavailable(nil) && !h.isUnavailable(.timeOff))
        store.query = "sof"
        #expect(store.results.map(\.id) == ["t1"])
        store.kind = .cover
        #expect(store.results.isEmpty)
        transport.on("GET", Self.path, 403, #"{"state":"denied"}"#)
        await store.load()
        if case .failed(_, let previous) = store.history { #expect(previous != nil) } else { Issue.record("a refused read must fail and keep what was shown") }
    }
}
