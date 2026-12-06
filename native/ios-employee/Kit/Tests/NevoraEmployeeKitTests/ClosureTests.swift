import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Company closure and Owner transfer (Phase 0B, Jose Dec 5, 2026; docs/native/company-closure-contract.md).
@MainActor
struct ClosureTests {
    static let path = "/api/mobile/v1/account/workspace-closure"
    static let status = #"{"apiVersion":1,"state":"ready","onlyOwner":true,"company":"Costa Café","billing":{"source":"stripe","periodEnd":"2027-01-04T04:00:00.000Z"},"closure":null,"candidates":[{"id":"LUIS","firstName":"Luis","lastName":"Ortiz","role":"MANAGER","version":"2026-12-01 10:00:00+00"}]}"#

    func signedIn(_ transport: StubTransport) async -> (AppModel, MemoryTokenStore) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.confirm()
        return (app, tokens)
    }

    @Test func readsWhatClosingMeansForTheOnlyOwner() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.status)
        let status = try await app.client.workspaceClosure()
        #expect(status.onlyOwner)
        #expect(status.billing == ClosureBilling(source: .stripe, periodEnd: ISO8601DateFormatter().date(from: "2027-01-04T04:00:00Z")))
        #expect(status.candidates.map(\.name) == ["Luis Ortiz"])
        #expect(status.closure == nil)
    }

    @Test func closingNowForgetsTheTokenAndShowsBothReferences() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"closed","closure":{"reference":"CLS-7KQ2M9XA","status":"closed","closesAt":"2026-12-05T05:00:00.000Z"},"deletion":{"reference":"DEL-ABCDEFGH"}}"#)
        let operation = UUID()
        #expect(await app.closeCompany(.now, password: "pw", operationId: operation) == .closed(reference: "CLS-7KQ2M9XA", deletion: "DEL-ABCDEFGH"))
        #expect(tokens.read() == nil)
        #expect(app.phase == .signedOut(.companyClosed(reference: "CLS-7KQ2M9XA", deletion: "DEL-ABCDEFGH")))
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls(Self.path).last?.body)) as! [String: String]
        #expect(body == ["operationId": operation.uuidString.lowercased(), "mode": "now", "password": "pw"])
    }

    @Test func refusalsKeepTheOwnerSignedIn() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        for (status, json, expected) in [(422, #"{"state":"wrong_password"}"#, ClosureOutcome.wrongPassword), (429, #"{"state":"busy"}"#, .busy),
                                         (409, #"{"state":"refused","reason":"other_owners"}"#, .refused(reason: "other_owners")),
                                         (503, #"{"state":"billing_unavailable"}"#, .billingUnavailable)] {
            transport.on("POST", Self.path, status, json)
            #expect(await app.closeCompany(.periodEnd, password: "pw") == expected)
            #expect(tokens.read() != nil)
            #expect(app.owner != nil)
        }
    }

    /// A lost reply is retried with the same operation, so the company never closes twice.
    @Test func retriesAnUnclearAnswerWithTheSameOperation() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("POST", Self.path, 202, #"{"state":"unknown"}"#)
        #expect(await app.closeCompany(.now, password: "pw") == .unknown)
        let operations = Set(transport.calls(Self.path).compactMap { $0.body }.map { (try? JSONSerialization.jsonObject(with: $0) as? [String: String])?["operationId"] })
        #expect(transport.calls(Self.path).count == 3)
        #expect(operations.count == 1)
    }

    @Test func schedulesAndKeepsTheCompanyOpen() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", Self.path, 200, #"{"state":"scheduled","closure":{"reference":"CLS-7KQ2M9XA","status":"scheduled","closesAt":"2027-01-04T04:00:00.000Z"}}"#)
        guard case .scheduled(let closure) = await app.closeCompany(.periodEnd, password: "pw") else { Issue.record("expected scheduled"); return }
        #expect(closure.reference == "CLS-7KQ2M9XA")
        #expect(tokens.read() != nil)
        transport.on("DELETE", Self.path, 200, #"{"state":"cancelled"}"#)
        #expect(try await app.client.keepWorkspaceOpen(operationId: UUID()) == .kept)
        transport.on("DELETE", Self.path, 409, #"{"state":"refused","reason":"too_late"}"#)
        #expect(try await app.client.keepWorkspaceOpen(operationId: UUID()) == .refused(reason: "too_late"))
    }

    @Test func makesSomeoneElseOwnerWithTheirVersion() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        let luis = OwnerCandidate(id: "LUIS", firstName: "Luis", lastName: "Ortiz", role: "MANAGER", version: "v1")
        let path = "/api/mobile/v1/owner/team/LUIS/owner"
        for (status, json, expected) in [(200, #"{"state":"done"}"#, OwnerTransferOutcome.done), (422, #"{"state":"wrong_password"}"#, .wrongPassword),
                                         (409, #"{"state":"changed"}"#, .changed), (400, #"{"state":"invalid","reason":"not_eligible"}"#, .notEligible),
                                         (429, #"{"state":"busy"}"#, .busy)] {
            transport.on("POST", path, status, json)
            #expect(try await app.client.makeOwner(luis, password: "pw", operationId: UUID()) == expected)
        }
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls(path).last?.body)) as! [String: String]
        #expect(body["expectedVersion"] == "v1")
        #expect(body["password"] == "pw")
    }

    @Test func signInSaysTheCompanyClosed() async {
        let transport = StubTransport(), tokens = MemoryTokenStore()
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 403, #"{"apiVersion":1,"state":"workspace_closed"}"#)
        #expect(await app.signIn(employeeId: "luis", password: "pw") == .workspaceClosed)
        #expect(tokens.read() == nil)
    }
}
