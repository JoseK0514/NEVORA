import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct SessionTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!

    func make(_ tokens: TokenStore = MemoryTokenStore()) -> (AppModel, StubTransport, TokenStore) {
        let transport = StubTransport()
        return (AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test")), transport, tokens)
    }

    @Test func signInStoresTokenAndConfirmsWithBearerOnly() async throws {
        let (app, transport, tokens) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        let outcome = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(outcome == .signedIn(SignedInEmployee(id: "AUDIT-E", firstName: "Alexandra", lastName: "Rivera", role: .employee)))
        #expect(tokens.read()?.token == Fixtures.token)
        #expect(app.me?.profile.workspace == "Northside QA Workforce")
        let signIn = transport.calls[0]
        #expect(signIn.headers["Authorization"] == nil)
        #expect(String(decoding: signIn.body ?? Data(), as: UTF8.self).contains(#""employeeId":"audit-e""#))
        #expect(transport.calls[1].headers["Authorization"] == "Bearer \(Fixtures.token)")
        #expect(transport.calls.allSatisfy { $0.headers["Cookie"] == nil })
    }

    /// An Owner signs in, lands on the Owner home, and a relaunch asks the Owner endpoint first.
    @Test func ownerSignsInToTheOwnerHome() async throws {
        let tokens = MemoryTokenStore()
        let (app, transport, _) = make(tokens)
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn.replacingOccurrences(of: "EMPLOYEE", with: "OWNER"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        #expect(await app.signIn(employeeId: "qaowner", password: "pw") == .signedIn(SignedInEmployee(id: "AUDIT-E", firstName: "Alexandra", lastName: "Rivera", role: .owner)))
        #expect(tokens.read()?.role == .owner)
        #expect(app.owner?.profile.locationScope == "all")
        #expect(app.me == nil)
        #expect(app.signedInId == "QAOWNER")
        #expect(transport.calls.map(\.path) == ["/api/mobile/v1/auth/sign-in", "/api/mobile/v1/owner/me"])
        let (relaunched, again, _) = make(tokens)
        again.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await relaunched.launch()
        #expect(relaunched.owner != nil)
        #expect(again.calls.map(\.path) == ["/api/mobile/v1/owner/me"])
    }

    /// A session saved without a role (before Owners were admitted) still reaches the Owner home: the Employee
    /// endpoint answers denied, and the Owner endpoint is asked once.
    @Test func roleLessSessionFallsBackToOwner() async {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "QAOWNER"))
        let (app, transport, _) = make(tokens)
        transport.on("GET", "/api/mobile/v1/employee/me", 403, #"{"apiVersion":1,"state":"denied"}"#)
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.launch()
        #expect(app.owner?.employee.role == .owner)
        #expect(transport.calls.map(\.path) == ["/api/mobile/v1/employee/me", "/api/mobile/v1/owner/me"])
    }

    @Test(arguments: [("invalid", 401, SignInOutcome.invalid), ("busy", 429, .busy), ("deleting", 403, .deleting),
                      ("password_setup_required", 409, .passwordSetupRequired(replacementCode: nil)), ("role_unsupported", 403, .roleUnsupported)])
    func refusalsKeepPersonSignedOut(state: String, status: Int, expected: SignInOutcome) async {
        let (app, transport, tokens) = make()
        transport.on("POST", "/api/mobile/v1/auth/sign-in", status, #"{"apiVersion":1,"state":"\#(state)"}"#)
        #expect(await app.signIn(employeeId: "x", password: "y") == expected)
        #expect(tokens.read() == nil)
        #expect(app.me == nil)
    }

    /// A Keychain refusal must not leave an unused session on the server: the client ends the issued session itself.
    @Test func keychainRefusalEndsTheIssuedSession() async {
        struct RefusingStore: TokenStore {
            struct Refused: Error {}
            func read() -> StoredSession? { nil }
            func save(_ session: StoredSession) throws { throw Refused() }
            func clear() {}
        }
        let (app, transport, _) = make(RefusingStore())
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("POST", "/api/mobile/v1/auth/sign-out", 204, "")
        #expect(await app.signIn(employeeId: "x", password: "y") == nil)
        #expect(app.me == nil)
        let signOut = transport.calls.last
        #expect(signOut?.path == "/api/mobile/v1/auth/sign-out")
        #expect(signOut?.headers["Authorization"] == "Bearer \(Fixtures.token)")
    }

    @Test func launchWithoutTokenGoesStraightToSignIn() async {
        let (app, transport, _) = make()
        await app.launch()
        #expect(app.phase == .signedOut(nil))
        #expect(transport.calls.isEmpty)
    }

    @Test func unexpectedSessionResponseLeavesTheLaunchScreenAndCanRecover() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport, _) = make(tokens)
        transport.on("GET", "/api/mobile/v1/employee/me", 503, #"{"state":"unavailable"}"#)
        await app.launch()
        #expect(app.phase == .unreachable)
        #expect(tokens.read() != nil)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.resume()
        #expect(app.me != nil)
    }

    @Test func savedSessionFromAnotherOriginIsNotSentToASingleWorkplace() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E",
                                                   origin: URL(string: "https://qa-workplace.example")))
        let (app, transport, _) = make(tokens)
        await app.launch()
        #expect(app.phase == .signedOut(nil))
        await #expect(throws: APIError.sessionEnded) { try await app.client.me() }
        #expect(transport.calls.isEmpty)
        #expect(tokens.read() != nil)
    }

    @Test func revokedSessionSignsOutOnResumeAndClearsKeychain() async throws {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport, _) = make(tokens)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.launch()
        #expect(app.me != nil)
        transport.on("GET", "/api/mobile/v1/employee/me", 401, Fixtures.ended)
        await app.resume(now: .now.addingTimeInterval(60))
        #expect(app.phase == .signedOut(.sessionEnded))
        #expect(tokens.read() == nil)
    }

    @Test func offlineLaunchKeepsTokenAndReportsUnreachable() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport, _) = make(tokens)
        transport.offline = true
        await app.launch()
        #expect(app.phase == .unreachable)
        #expect(tokens.read() != nil)
        transport.offline = false
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.resume()
        #expect(app.me != nil)
    }

    @Test func signOutForgetsTokenEvenWhenServerUnreachable() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport, _) = make(tokens)
        transport.offline = true
        await app.signOut()
        #expect(tokens.read() == nil)
        #expect(app.phase == .signedOut(.signedOut))
    }

    @Test func screenErrorOtherThanSessionLeavesPersonSignedIn() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport, _) = make(tokens)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.launch()
        app.handle(.unavailable)
        app.handle(.denied)
        #expect(app.me != nil)
    }
}

struct OriginTests {
    @Test func releaseAcceptsOnlyHTTPSNamedHosts() {
        #expect(BackendOrigin("https://app.nevora.example", allowDevelopmentHTTP: false) != nil)
        for bad in ["http://app.nevora.example", "https://127.0.0.1", "https://localhost", "https://app.nevora.example/path",
                    "https://user@app.nevora.example", "https://app.nevora.example?x=1", "ftp://app.nevora.example", "https://intranet"] {
            #expect(BackendOrigin(bad, allowDevelopmentHTTP: false) == nil, "\(bad)")
        }
    }

    @Test func debugAcceptsLoopbackAndPrivateLANOnly() {
        for good in ["http://127.0.0.1:4000", "http://192.168.1.20:4000", "http://10.0.0.5:3000", "http://172.20.1.1:3000"] {
            #expect(BackendOrigin(good, allowDevelopmentHTTP: true) != nil, "\(good)")
        }
        for bad in ["http://8.8.8.8", "http://nevora.example", "http://172.40.0.1"] {
            #expect(BackendOrigin(bad, allowDevelopmentHTTP: true) == nil, "\(bad)")
        }
    }
}
