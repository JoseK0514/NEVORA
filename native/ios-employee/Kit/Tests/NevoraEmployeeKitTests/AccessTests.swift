import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The company's plan as the app sees it: a paused workspace shows the paused screen, unreadable billing shows a
/// calm note, and a sealed company session token is kept and sent as it came.
@MainActor
struct AccessTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    let sealed = "nw1_v1.AAAAAAAAAAAAAAAA.\(String(repeating: "B", count: 120)).CCCCCCCCCCCCCCCCCCCCCC"

    func make(_ tokens: TokenStore = MemoryTokenStore()) -> (AppModel, StubTransport) {
        let transport = StubTransport()
        return (AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test")), transport)
    }

    func me(access: String) -> String {
        Fixtures.me.replacingOccurrences(of: #""release":"first"}"#, with: #""release":"first","access":\#(access)}"#)
    }

    @Test func decodesTheTrialEndAndATolerantUnknownState() throws {
        let decoder = JSONDecoder.nevora
        let trial = try decoder.decode(WorkspaceAccess.self, from: Data(#"{"state":"trial","trialEndsAt":"2026-12-31T04:00:00.000Z"}"#.utf8))
        #expect(trial.state == .trial)
        #expect(trial.trialEndsAt == ISO8601DateFormatter().date(from: "2026-12-31T04:00:00Z"))
        let future = try decoder.decode(WorkspaceAccess.self, from: Data(#"{"state":"something_new"}"#.utf8))
        #expect(future.state == .unknown)
        #expect(!future.isPaused)
    }

    @Test func meCarriesTheTrialAndThePausedState() async throws {
        let (app, transport) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"paused","reason":"trial_ended","trialEndsAt":"2026-12-01T04:00:00.000Z"}"#))
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(app.access?.isPaused == true)
        #expect(app.access?.trialEnded == true)
        #expect(app.me != nil) // Still signed in: the paused screen keeps the account.
    }

    @Test func aPausedReplyFromAnyScreenPausesTheApp() async throws {
        let (app, transport) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"trial","trialEndsAt":"2026-12-31T04:00:00.000Z"}"#))
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(app.access?.state == .trial)
        transport.on("GET", "/api/mobile/v1/employee/home", 402, #"{"apiVersion":1,"state":"workspace_paused","access":{"state":"paused","reason":"payment_failed","trialEndsAt":null}}"#)
        let home = HomeStore(app: app)
        await home.load()
        #expect(home.home.error == .workspacePaused(WorkspaceAccess(state: .paused, reason: "payment_failed", trialEndsAt: nil)))
        #expect(app.access?.isPaused == true)
        #expect(app.access?.reason == "payment_failed")
        #expect(app.signedInId == "AUDIT-E")
    }

    @Test func unreadableBillingShowsTheNoteUntilACheckSucceeds() async throws {
        let (app, transport) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"trial","trialEndsAt":null}"#))
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        transport.on("GET", "/api/mobile/v1/employee/home", 503, #"{"apiVersion":1,"state":"billing_unavailable"}"#)
        let home = HomeStore(app: app)
        await home.load()
        #expect(home.home.error == .billingUnavailable)
        #expect(app.billingUnavailable)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"unknown"}"#))
        await app.confirm()
        #expect(app.billingUnavailable) // The plan still can't be read.
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"paid","trialEndsAt":null}"#))
        await app.confirm()
        #expect(!app.billingUnavailable)
        #expect(app.access?.state == .paid)
    }

    @Test func aSealedCompanyTokenIsKeptAndSentAsItCame() async throws {
        let tokens = MemoryTokenStore()
        let (app, transport) = make(tokens)
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn.replacingOccurrences(of: Fixtures.token, with: sealed))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(tokens.read()?.token == sealed)
        #expect(transport.calls.last?.headers["Authorization"] == "Bearer \(sealed)")
        #expect(app.access == nil) // A single-company server without billing sends no access.
    }

    @Test func signingOutForgetsThePlan() async throws {
        let (app, transport) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, me(access: #"{"state":"paused","reason":"trial_ended","trialEndsAt":null}"#))
        transport.on("POST", "/api/mobile/v1/auth/sign-out", 200, #"{"apiVersion":1,"state":"signed_out"}"#)
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        await app.signOut()
        #expect(app.access == nil)
        #expect(!app.billingUnavailable)
    }
}
