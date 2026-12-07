import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Remember me: the device keeps the typed ID (never the password) only while the switch is on, and forgets it with the
/// account.
@MainActor
struct SignInMemoryTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!

    func make(_ memory: MemorySignInMemory = MemorySignInMemory(), tokens: TokenStore = MemoryTokenStore(),
              workplaces: WorkplaceMemory = MemoryWorkplaceMemory(), hosting: Hosting = .single) -> (AppModel, StubTransport) {
        let transport = StubTransport()
        let client = APIClient(origin: origin, hosting: hosting, transport: transport, tokens: tokens, workplaces: workplaces, appVersion: "test")
        return (AppModel(client: client, signInMemory: memory), transport)
    }

    @Test func onByDefault() {
        let (app, _) = make()
        #expect(app.remembersSignIn)
        #expect(app.rememberedId(for: nil) == nil)
    }

    @Test func keepsWhatWasTypedAfterSigningInAndSigningOut() async {
        let memory = MemorySignInMemory()
        let (app, transport) = make(memory)
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        _ = await app.signIn(employeeId: " audit-e ", password: "pw")
        transport.on("POST", "/api/mobile/v1/auth/sign-out", 200, #"{"apiVersion":1,"state":"signed_out"}"#)
        await app.signOut()
        #expect(app.rememberedId(for: nil) == "audit-e")
        let kept = String(decoding: (try? JSONEncoder().encode(memory.read())) ?? Data(), as: UTF8.self)
        #expect(!kept.contains("pw"), "The password is never kept")
    }

    @Test func offKeepsNothing() async {
        let memory = MemorySignInMemory(RememberedSignIn(remembers: true, employeeId: "AUDIT-E"))
        let (app, transport) = make(memory)
        app.setRemembersSignIn(false)
        #expect(app.rememberedId(for: nil) == nil, "Turning it off drops the kept ID at once")
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(memory.read().employeeId == nil)
        await app.signOut()
        #expect(memory.read() == RememberedSignIn(remembers: false))
        #expect(!app.remembersSignIn, "The switch stays off on this device")
    }

    @Test func turningItBackOnKeepsTheNextSignIn() async {
        let memory = MemorySignInMemory(RememberedSignIn(remembers: false))
        let (app, transport) = make(memory)
        app.setRemembersSignIn(true)
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 200, Fixtures.signIn)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        _ = await app.signIn(employeeId: "audit-e", password: "pw")
        #expect(app.rememberedId(for: nil) == "audit-e")
    }

    @Test func aRefusedSignInKeepsNothingNew() async {
        let memory = MemorySignInMemory(RememberedSignIn(remembers: true, employeeId: "AUDIT-E"))
        let (app, transport) = make(memory)
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 401, #"{"apiVersion":1,"state":"invalid"}"#)
        _ = await app.signIn(employeeId: "someone-else", password: "pw")
        #expect(app.rememberedId(for: nil) == "AUDIT-E")
    }

    @Test func anEndedSessionKeepsTheIdWhenOn() async {
        let memory = MemorySignInMemory(RememberedSignIn(remembers: true, employeeId: "AUDIT-E"))
        let (app, _) = make(memory)
        app.handle(.sessionEnded)
        #expect(app.rememberedId(for: nil) == "AUDIT-E")
    }

    /// With company hosting the ID belongs to one company; another company's sign-in starts empty.
    @Test func theIdBelongsToItsCompany() {
        let costa = BackendOrigin("http://127.0.0.1:4821", allowDevelopmentHTTP: true)!
        let other = BackendOrigin("http://127.0.0.1:4822", allowDevelopmentHTTP: true)!
        let memory = MemorySignInMemory(RememberedSignIn(remembers: true, employeeId: "AUDIT-E", origin: costa.url))
        let (app, _) = make(memory)
        #expect(app.rememberedId(for: costa) == "AUDIT-E")
        #expect(app.rememberedId(for: other) == nil)
        #expect(app.rememberedId(for: nil) == nil)
    }

    @Test func accountDeletionForgetsTheId() async {
        let memory = MemorySignInMemory(RememberedSignIn(remembers: true, employeeId: "AUDIT-E"))
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let (app, transport) = make(memory, tokens: tokens)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        transport.on("POST", "/api/mobile/v1/account/deletion", 200, AccountTests.received)
        guard case .received = await app.deleteAccount(password: "pw") else { Issue.record("expected received"); return }
        #expect(app.rememberedId(for: nil) == nil)
        #expect(app.remembersSignIn, "The next person on this device starts from the default")
    }
}
