import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct OwnerTests {
    static let today = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-05T14:00:00.000Z","today":"2026-12-05","timeZone":"America/Puerto_Rico","clockerRegistered":true,"counts":{"scheduled":3,"clockedIn":1,"late":1,"notClockedIn":1},"shifts":[{"id":"s2","employeeId":"E2","employeeName":"Luis Ortiz","locationName":"Main Office","positionName":null,"startAt":"2026-12-05T13:00:00.000Z","endAt":"2026-12-05T21:00:00.000Z","status":"on_break","firstClockInAt":"2026-12-05T13:04:00.000Z","late":true,"lateMinutes":4},{"id":"s1","employeeId":"E1","employeeName":"Ana Rivera","locationName":"Main Office","positionName":"Cashier","startAt":"2026-12-05T12:00:00.000Z","endAt":"2026-12-05T20:00:00.000Z","status":"clocked_in","firstClockInAt":"2026-12-05T11:58:00.000Z","late":false,"lateMinutes":0},{"id":"s3","employeeId":"E3","employeeName":"Rosa Díaz","locationName":"West Office","positionName":null,"startAt":"2026-12-05T13:30:00.000Z","endAt":"2026-12-05T18:00:00.000Z","status":"not_clocked_in","firstClockInAt":null,"late":false,"lateMinutes":null}],"missed":[{"id":"s3","employeeId":"E3","employeeName":"Rosa Díaz","locationName":"West Office","positionName":null,"startAt":"2026-12-05T13:30:00.000Z","endAt":"2026-12-05T18:00:00.000Z","status":"not_clocked_in","firstClockInAt":null,"late":false,"lateMinutes":null}]}"#
    static let requests = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-05T14:00:00.000Z","timeZone":"America/Puerto_Rico","timeOff":{"state":"ready","items":[{"id":"TO-1","employeeName":"Ana Rivera","startDate":"2026-12-20","endDate":"2026-12-22","startTime":null,"endTime":null,"reason":"Family visit","ptoMinutes":null,"ptoPolicyLabel":null,"createdAt":"2026-12-01T10:00:00Z"}]},"shiftChanges":{"state":"ready","items":[{"id":"c1","kind":"cantWork","revision":2,"employeeName":"Rosa Díaz","otherName":null,"shift":{"date":"2026-12-07","startTime":"09:00","endTime":"13:00","locationName":"West Office","positionName":null},"otherShift":null,"reasonCode":"ILLNESS","note":"Fever","createdAt":"2026-12-05T09:00:00Z","canApprove":true,"notice":null}]},"timeFixes":{"state":"unavailable"}}"#
    static let change = try! JSONDecoder.nevora.decode(OwnerRequests.self, from: Data(requests.utf8)).shiftChanges.items[0]

    func store(_ transport: StubTransport) -> OwnerStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        return OwnerStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")))
    }

    func json(_ decision: OwnerDecision) throws -> [String: Any] {
        try JSONSerialization.jsonObject(with: JSONEncoder.nevora.encode(decision)) as! [String: Any]
    }

    @Test func decodesTodayWithWorkingNowInStartOrder() throws {
        let today = try JSONDecoder.nevora.decode(OwnerToday.self, from: Data(Self.today.utf8))
        #expect(today.pendingOpenShiftClaims == nil)
        let claims = Self.today.replacingOccurrences(of: "\"clockerRegistered\":true", with: "\"clockerRegistered\":true,\"pendingOpenShiftClaims\":3")
        #expect(try JSONDecoder.nevora.decode(OwnerToday.self, from: Data(claims.utf8)).pendingOpenShiftClaims == 3)
        #expect(today.working.map(\.id) == ["s1", "s2"])
        #expect(today.missed.map(\.employeeName) == ["Rosa Díaz"])
        #expect(today.counts.notClockedIn == 1)
    }

    @Test func aKindThatCouldNotBeReadIsNotEmpty() throws {
        let requests = try JSONDecoder.nevora.decode(OwnerRequests.self, from: Data(Self.requests.utf8))
        #expect(requests.timeFixes == .unavailable)
        #expect(requests.waitingCount == 2)
        #expect(requests.shiftChanges.items.first?.isCantWork == true)
    }

    /// A changed recorded time leaves Decline open; the Owner's own fix never is. An older server without the field
    /// gets the cautious answer.
    @Test func declineFollowsTheServerAndStaysShutOnTheOwnersOwnFix() throws {
        func fix(_ extra: String) throws -> OwnerTimeFix {
            try JSONDecoder.nevora.decode(OwnerTimeFix.self, from: Data(("""
            {"id":"f","revision":1,"kind":"ENTRY_BOUNDARY","employeeName":"Luis","locationName":"Main Office","originalStartAt":null,"originalEndAt":null,"proposedStartAt":"2026-12-04T13:00:00.000Z","proposedEndAt":"2026-12-04T21:00:00.000Z","breakName":null,"reason":"Forgot","createdAt":"t",
            """ + extra + "}").utf8))
        }
        #expect(try fix(#""canDecide":false,"canDecline":true,"baseChanged":true"#).declinable)
        #expect(try !fix(#""canDecide":false,"canDecline":false,"baseChanged":true"#).declinable)
        #expect(try !fix(#""canDecide":false,"baseChanged":true"#).declinable)
        #expect(try fix(#""canDecide":true,"baseChanged":false"#).declinable)
    }

    @Test func decisionsSendTheWebsCommands() throws {
        let off = try json(.timeOff(requestId: "TO-1", approve: false, note: "  Short staffed  "))
        #expect(off as NSDictionary == ["type": "timeOff", "requestId": "TO-1", "decision": "decline", "note": "Short staffed"])
        let approve = try json(.timeOff(requestId: "TO-1", approve: true, note: "ignored"))
        #expect(approve["note"] == nil)
        let op = UUID()
        let callout = try json(.shiftChange(Self.change, approve: true, operationId: op))["command"] as! [String: Any]
        #expect(callout as NSDictionary == ["kind": "APPROVE_CALLOUT", "operationId": op.uuidString.lowercased(), "requestId": "c1", "expectedRevision": 2])
        let swap = try JSONDecoder.nevora.decode(OwnerShiftChange.self, from: Data(#"{"id":"x1","kind":"swap","revision":4,"employeeName":"Ana","otherName":"Luis","shift":{"date":"2026-12-07","startTime":"09:00","endTime":"13:00","locationName":"Main Office","positionName":null},"otherShift":null,"reasonCode":null,"note":null,"createdAt":"t","canApprove":true,"notice":null}"#.utf8))
        #expect((try json(.shiftChange(swap, approve: true, operationId: op))["command"] as! [String: Any])["kind"] as? String == "MANAGER_APPROVE")
        #expect((try json(.shiftChange(swap, approve: false, operationId: op))["command"] as! [String: Any])["kind"] as? String == "MANAGER_DECLINE")
    }

    @Test func decideRetriesUnknownWithTheSameOperationAndReloads() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", "/api/mobile/v1/owner/requests", 200, Self.requests)
        transport.on("POST", "/api/mobile/v1/owner/requests", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", "/api/mobile/v1/owner/requests", 200, #"{"apiVersion":1,"state":"done","id":"c1","outcome":"completed"}"#) }
        let result = await store.decide(.shiftChange(Self.change, approve: false, operationId: UUID()))
        #expect(result == .success(.done(id: "c1")))
        struct Sent: Decodable { struct Command: Decodable { let operationId: String; let kind: String }; let command: Command }
        let sent = try transport.calls.filter { $0.method == "POST" }.compactMap(\.body).map { try JSONDecoder().decode(Sent.self, from: $0) }
        #expect(sent.count >= 2 && Set(sent.map(\.command.operationId)).count == 1)
        #expect(sent.first?.command.kind == "DECLINE_CALLOUT")
        #expect(store.requests.value?.waitingCount == 2)
        #expect(store.working.isEmpty)
    }

    @Test func refusalsComeBackWithTheirReason() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", "/api/mobile/v1/owner/requests", 200, Self.requests)
        transport.on("POST", "/api/mobile/v1/owner/requests", 422, #"{"apiVersion":1,"state":"refused","reason":"pto_balance"}"#)
        #expect(await store.decide(.timeOff(requestId: "TO-1", approve: true, note: nil)) == .success(.refused(reason: "pto_balance")))
    }
}
