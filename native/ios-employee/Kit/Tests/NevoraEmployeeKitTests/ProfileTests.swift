import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct ProfileTests {
    static let path = "/api/mobile/v1/account/contact"
    static let details = #"{"phone":"787-555-0142","email":"ana@example.invalid","version":"v1","pending":null}"#
    static let pending = #"{"phone":"787-555-0142","email":"ana@example.invalid","version":"v2","pending":{"email":"new@example.invalid","expiresAt":"2030-10-08T12:00:00.000Z"}}"#
    static let ready = #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","contact":\#(details)}"#

    func signedIn(_ transport: StubTransport) async -> (AppModel, MemoryTokenStore) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        return (app, tokens)
    }

    @Test func loadsTheDetailsAndSavesAgainstTheirVersion() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.ready)
        let store = ContactStore(app: app)
        await store.load()
        #expect(store.contact?.phone == "787-555-0142")
        #expect(store.state.value?.timeZone == "America/Puerto_Rico")

        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"saved","sentTo":"new@example.invalid","contact":\#(Self.pending)}"#)
        let result = await store.save(phone: "787-555-0142", email: "new@example.invalid")
        guard case .success(.saved(let saved, let sentTo)) = result else { Issue.record("expected saved"); return }
        #expect(sentTo == "new@example.invalid")
        #expect(saved.pending?.email == "new@example.invalid")
        #expect(store.contact?.version == "v2")
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls.last?.body)) as! [String: String]
        #expect(body == ["phone": "787-555-0142", "email": "new@example.invalid", "version": "v1"])
    }

    @Test func fieldProblemsAndConflictsKeepThePersonSignedIn() async {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.ready)
        let store = ContactStore(app: app)
        await store.load()
        transport.on("POST", Self.path, 422, #"{"apiVersion":1,"state":"invalid_phone"}"#)
        #expect(await store.save(phone: "x", email: "ana@example.invalid") == .success(.field(.invalidPhone, nil)))
        transport.on("POST", Self.path, 429, #"{"apiVersion":1,"state":"email_limited"}"#)
        #expect(await store.save(phone: "", email: "b@example.invalid") == .success(.field(.emailLimited, nil)))
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"email_not_sent","contact":\#(Self.details)}"#)
        guard case .success(.field(.emailNotSent, _?)) = await store.save(phone: "", email: "b@example.invalid") else { Issue.record("expected email_not_sent"); return }
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"email_unavailable"}"#)
        #expect(await store.save(phone: "", email: "b@example.invalid") == .success(.emailUnavailable))
        transport.on("POST", Self.path, 409, #"{"apiVersion":1,"state":"conflict","contact":\#(Self.pending)}"#)
        guard case .success(.conflict(let latest?)) = await store.save(phone: "", email: "") else { Issue.record("expected conflict"); return }
        #expect(latest.version == "v2")
        #expect(store.contact?.version == "v2")
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        #expect(await store.save(phone: "", email: "") == .success(.unknown))
        #expect(tokens.read() != nil)
        #expect(app.me != nil)
    }

    @Test func resendSendsThePendingAddressAndCancelWithdrawsIt() async throws {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("GET", Self.path, 200, #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","contact":\#(Self.pending)}"#)
        let store = ContactStore(app: app)
        await store.load()
        transport.on("POST", Self.path, 200, #"{"apiVersion":1,"state":"saved","sentTo":"new@example.invalid","contact":\#(Self.pending)}"#)
        _ = await store.resend()
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls.last?.body)) as! [String: String]
        #expect(body["email"] == "new@example.invalid")
        transport.on("DELETE", Self.path, 200, #"{"apiVersion":1,"state":"cancelled","contact":\#(Self.details)}"#)
        #expect(await store.cancelEmailChange() == nil)
        #expect(store.contact?.pending == nil)
    }

    @Test func offlineSaveSaysNothingLeftThePhone() async {
        let transport = StubTransport()
        let (app, _) = await signedIn(transport)
        transport.on("GET", Self.path, 200, Self.ready)
        let store = ContactStore(app: app)
        await store.load()
        transport.offline = true
        #expect(await store.save(phone: "", email: "") == .failure(.offline))
    }

    @Test func passwordRefusalsKeepTheSessionAndAChangeGoesToSignIn() async throws {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        let path = "/api/mobile/v1/account/password"
        transport.on("POST", path, 422, #"{"apiVersion":1,"state":"wrong_password"}"#)
        #expect(await app.changePassword(current: "a", new: "b", confirmation: "b") == .success(.wrongPassword))
        transport.on("POST", path, 422, #"{"apiVersion":1,"state":"policy","reason":"breached"}"#)
        #expect(await app.changePassword(current: "a", new: "b", confirmation: "b") == .success(.policy("breached")))
        transport.on("POST", path, 429, #"{"apiVersion":1,"state":"limited"}"#)
        #expect(await app.changePassword(current: "a", new: "b", confirmation: "b") == .success(.limited))
        #expect(tokens.read() != nil)
        #expect(app.me != nil)
        let sent = try JSONSerialization.jsonObject(with: try #require(transport.calls.last?.body)) as! [String: String]
        #expect(sent == ["currentPassword": "a", "newPassword": "b", "confirmation": "b"])

        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"changed"}"#)
        #expect(await app.changePassword(current: "a", new: "b", confirmation: "b") == .success(.changed))
        #expect(tokens.read() == nil)
        #expect(app.phase == .signedOut(.passwordChanged))
    }

    @Test func aRetryAfterALostChangeFindsTheSessionEnded() async {
        let transport = StubTransport()
        let (app, tokens) = await signedIn(transport)
        transport.on("POST", "/api/mobile/v1/account/password", 401, Fixtures.ended)
        #expect(await app.changePassword(current: "a", new: "b", confirmation: "b") == .failure(.sessionEnded))
        #expect(tokens.read() == nil)
        #expect(app.phase == .signedOut(.sessionEnded))
    }

    // MARK: Owner (Jose, Dec 6, 2026, option A): the phone saves at once; a new sign-in email needs the current password.

    static let owner = "/api/mobile/v1/owner/account"
    static let ownerEmail = "/api/mobile/v1/owner/account/email"
    static let ownerSaved = #"{"phone":"787-555-0111","email":"ana@example.invalid","version":"v2","pending":null}"#
    static let ownerPending = #"{"phone":"787-555-0111","email":"ana@example.invalid","version":"v3","pending":{"email":"ana.new@example.invalid","expiresAt":"2030-10-08T12:00:00.000Z"}}"#

    func ownerStore(_ transport: StubTransport) async -> (ContactStore, MemoryTokenStore, AppModel) {
        let (app, tokens) = await signedIn(transport)
        transport.on("GET", Self.owner, 200, Self.ready)
        let store = ContactStore(app: app, owner: true)
        await store.load()
        return (store, tokens, app)
    }

    @Test func anOwnerSavesThePhoneThenAsksForTheSignInEmailWithThePassword() async throws {
        let transport = StubTransport()
        let (store, _, _) = await ownerStore(transport)
        #expect(transport.calls.contains { $0.method == "GET" && $0.path == Self.owner })
        #expect(store.contact?.email == "ana@example.invalid")
        transport.on("POST", Self.owner, 200, #"{"apiVersion":1,"state":"saved","contact":\#(Self.ownerSaved)}"#)
        transport.on("POST", Self.ownerEmail, 200, #"{"apiVersion":1,"state":"sent","sentTo":"ana.new@example.invalid","contact":\#(Self.ownerPending)}"#)
        let result = await store.saveOwner(phone: "787-555-0111", email: "ana.new@example.invalid", password: "fictional-password")
        guard case .success(.saved(let saved, let sentTo)) = result else { Issue.record("expected sent"); return }
        #expect(sentTo == "ana.new@example.invalid")
        #expect(saved.pending?.email == "ana.new@example.invalid")
        #expect(store.contact?.version == "v3")
        let posts = transport.calls.filter { $0.method == "POST" }
        #expect(posts.map(\.path) == [Self.owner, Self.ownerEmail])
        let phone = try JSONSerialization.jsonObject(with: try #require(posts[0].body)) as! [String: String]
        #expect(phone == ["phone": "787-555-0111", "version": "v1"])
        let email = try JSONSerialization.jsonObject(with: try #require(posts[1].body)) as! [String: String]
        #expect(email == ["currentPassword": "fictional-password", "email": "ana.new@example.invalid"])
    }

    @Test func anOwnerWithAnUnchangedEmailSendsOnlyThePhone() async {
        let transport = StubTransport()
        let (store, _, _) = await ownerStore(transport)
        transport.on("POST", Self.owner, 200, #"{"apiVersion":1,"state":"saved","contact":\#(Self.ownerSaved)}"#)
        guard case .success(.saved(_, nil)) = await store.saveOwner(phone: "787-555-0111", email: "ANA@example.invalid", password: "") else {
            Issue.record("expected saved with no link"); return
        }
        #expect(transport.calls.filter { $0.method == "POST" }.map(\.path) == [Self.owner])
    }

    @Test func anOwnersPasswordAndEmailProblemsKeepTheSessionAndASavedPhone() async {
        let transport = StubTransport()
        let (store, tokens, app) = await ownerStore(transport)
        transport.on("POST", Self.ownerEmail, 422, #"{"apiVersion":1,"state":"wrong_password"}"#)
        #expect(await store.saveOwner(phone: "787-555-0142", email: "b@example.invalid", password: "x") == .success(.field(.wrongPassword, nil)))
        #expect(ContactProblem.wrongPassword.field == .password)
        transport.on("POST", Self.ownerEmail, 429, #"{"apiVersion":1,"state":"limited"}"#)
        #expect(await store.saveOwner(phone: "787-555-0142", email: "b@example.invalid", password: "x") == .success(.field(.passwordLimited, nil)))
        transport.on("POST", Self.ownerEmail, 422, #"{"apiVersion":1,"state":"same_email"}"#)
        #expect(await store.saveOwner(phone: "787-555-0142", email: "c@example.invalid", password: "x") == .success(.field(.sameEmail, nil)))
        transport.on("POST", Self.ownerEmail, 503, #"{"apiVersion":1,"state":"email_unavailable"}"#)
        #expect(await store.saveOwner(phone: "787-555-0142", email: "b@example.invalid", password: "x") == .success(.emailUnavailable))
        // The phone saved before the password was refused: the refusal carries the saved details.
        transport.on("POST", Self.owner, 200, #"{"apiVersion":1,"state":"saved","contact":\#(Self.ownerSaved)}"#)
        transport.on("POST", Self.ownerEmail, 422, #"{"apiVersion":1,"state":"wrong_password"}"#)
        guard case .success(.field(.wrongPassword, let details?)) = await store.saveOwner(phone: "787-555-0111", email: "b@example.invalid", password: "x") else {
            Issue.record("expected wrong_password with the saved phone"); return
        }
        #expect(details.phone == "787-555-0111")
        #expect(store.contact?.version == "v2")
        #expect(tokens.read() != nil)
        #expect(app.me != nil)
    }

    @Test func anOwnerResendsAndCancelsOnTheOwnerRoute() async throws {
        let transport = StubTransport()
        let (store, _, _) = await ownerStore(transport)
        #expect(await store.resend() == .failure(.invalid), "Nothing to resend before a change is waiting")
        transport.on("GET", Self.owner, 200, #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","contact":\#(Self.ownerPending)}"#)
        await store.load()
        transport.on("POST", Self.ownerEmail, 200, #"{"apiVersion":1,"state":"sent","sentTo":"ana.new@example.invalid","contact":\#(Self.ownerPending)}"#)
        guard case .success(.saved(_, "ana.new@example.invalid")) = await store.resend() else { Issue.record("expected sent"); return }
        let body = try JSONSerialization.jsonObject(with: try #require(transport.calls.last?.body)) as! [String: Bool]
        #expect(body == ["resend": true])
        transport.on("DELETE", Self.ownerEmail, 200, #"{"apiVersion":1,"state":"cancelled","contact":\#(Self.ownerSaved)}"#)
        #expect(await store.cancelEmailChange() == nil)
        #expect(store.contact?.pending == nil)
        #expect(transport.calls.last?.path == Self.ownerEmail)
        #expect(!transport.calls.contains { $0.path == Self.path })
    }
}
