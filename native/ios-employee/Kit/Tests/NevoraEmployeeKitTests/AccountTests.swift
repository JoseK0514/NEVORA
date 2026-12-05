import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct AccountTests {
    static let received = #"{"apiVersion":1,"state":"received","request":{"reference":"DEL-ABCDEFGH","status":"received","confirmedAt":"2026-12-05T05:00:00.000Z"}}"#

    func signedIn(_ transport: StubTransport) async -> (AppModel, MemoryTokenStore) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        return (app, tokens)
    }

    @Test func acceptedDeletionForgetsTheTokenAndShowsTheReference() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", "/api/mobile/v1/account/deletion", 200, Self.received)
        let outcome = await app.deleteAccount(password: "pw")
        guard case .received(let request) = outcome else { Issue.record("expected received"); return }
        #expect(request.reference == "DEL-ABCDEFGH")
        #expect(tokens.read() == nil)
        #expect(app.phase == .signedOut(.accountDeletion(request)))
    }

    @Test func wrongPasswordKeepsThePersonSignedIn() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", "/api/mobile/v1/account/deletion", 422, #"{"apiVersion":1,"state":"wrong_password"}"#)
        #expect(await app.deleteAccount(password: "nope") == .wrongPassword)
        #expect(tokens.read() != nil)
        #expect(app.me != nil)
    }

    /// The request committed but the reply was lost; the session is gone, so the password finds the open request.
    @Test func lostReplyIsResolvedWithThePasswordCheck() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("POST", "/api/mobile/v1/account/deletion", 401, Fixtures.ended)
        transport.on("POST", "/api/mobile/v1/account/deletion/check", 200, Self.received)
        guard case .received = await app.deleteAccount(password: "pw") else { Issue.record("expected received"); return }
        let check = try #require(transport.calls.last { $0.path.hasSuffix("/check") })
        #expect(check.headers["Authorization"] == nil)
        let body = try JSONSerialization.jsonObject(with: try #require(check.body)) as! [String: String]
        #expect(body == ["employeeId": "AUDIT-E", "password": "pw"])
    }

    @Test func resetClearsAnySavedSession() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", "/api/mobile/v1/auth/reset", 400, #"{"apiVersion":1,"state":"invalid","passwordReason":"too_short"}"#)
        #expect(try await app.client.resetPassword(code: "c", password: "short") == .invalid(passwordReason: "too_short"))
        #expect(tokens.read() != nil)
        transport.on("POST", "/api/mobile/v1/auth/reset", 200, #"{"apiVersion":1,"state":"reset"}"#)
        #expect(try await app.client.resetPassword(code: "c", password: "long enough password") == .reset)
        #expect(tokens.read() == nil)
    }
}
