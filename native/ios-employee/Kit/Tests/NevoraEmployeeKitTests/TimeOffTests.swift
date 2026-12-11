import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct TimeOffTests {
    static let list = #"{"apiVersion":1,"state":"ready","enabled":true,"timeZone":"America/Puerto_Rico","waiting":[{"id":"a1b2c3d4-0000-4000-8000-000000000001","startDate":"2026-12-20","endDate":"2026-12-22","startTime":null,"endTime":null,"note":"Family visit","status":"PENDING","requestedAt":"2026-12-01T10:00:00.000Z","decidedAt":null,"decidedBy":null,"declineNote":null,"paidTimeOff":null,"canWithdraw":true}],"decided":[{"id":"d1","startDate":"2026-12-10","endDate":"2026-12-10","startTime":"09:00","endTime":"13:00","note":null,"status":"DENIED","requestedAt":"2026-12-01T10:00:00.000Z","decidedAt":"2026-12-03T10:00:00.000Z","decidedBy":"Morgan Lee","declineNote":"Short staffed","paidTimeOff":{"label":"Vacation","minutes":240},"canWithdraw":false}]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func decodesWaitingAndDecided() throws {
        let list = try JSONDecoder.nevora.decode(TimeOffList.self, from: Data(Self.list.utf8))
        #expect(list.waiting.first?.days == 3)
        #expect(list.decided.first?.isPartialDay == true)
        #expect(list.decided.first?.paidTimeOff?.minutes == 240)
    }

    @Test func draftSendsExplicitNullsAndChecksFields() throws {
        let draft = TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-22", note: "  Visit  ")
        let json = try JSONSerialization.jsonObject(with: JSONEncoder.nevora.encode(draft)) as! [String: Any]
        #expect(Set(json.keys) == ["requestId", "startDate", "endDate", "startTime", "endTime", "note"])
        #expect(json["startTime"] is NSNull && json["note"] as? String == "Visit")
        #expect(TimeOffDraft(startDate: "2026-12-22", endDate: "2026-12-20").problem == .endBeforeStart)
        #expect(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-21", startTime: "09:00", endTime: "12:00").problem == .partialDayNeedsOneDate)
        #expect(TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20", startTime: "09:00", endTime: "12:00").problem == nil)
    }

    @Test func submitRetriesUnknownWithTheSameRequestIdAndReloads() async throws {
        let transport = StubTransport()
        let store = TimeOffStore(app: app(transport))
        transport.on("GET", "/api/mobile/v1/employee/time-off", 200, Self.list)
        transport.on("POST", "/api/mobile/v1/employee/time-off", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        let draft = TimeOffDraft(startDate: "2026-12-20", endDate: "2026-12-20")
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", "/api/mobile/v1/employee/time-off", 200, #"{"apiVersion":1,"state":"done","id":"\#(draft.requestId)"}"#) }
        let result = await store.submit(draft)
        #expect(result == .success(.done(id: draft.requestId)))
        struct Sent: Decodable { let requestId: String }
        let ids = try transport.calls.filter { $0.method == "POST" }.map { try JSONDecoder().decode(Sent.self, from: $0.body!).requestId }
        #expect(ids.count >= 2 && Set(ids) == [draft.requestId])
        #expect(store.list.value?.waiting.count == 1)
    }
}
