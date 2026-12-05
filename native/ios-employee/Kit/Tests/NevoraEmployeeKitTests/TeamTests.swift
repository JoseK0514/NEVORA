import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The Owner's Team on the phone and an invited person's first password, against a stub of the native API. Fictional
/// people and companies only.
@MainActor
struct TeamTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    let proof = String(repeating: "P", count: 42) + "A"

    func signedIn() -> (AppModel, TeamStore, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "QAOWNER", role: .owner))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        return (app, TeamStore(app: app, pause: { _ in }), transport)
    }

    static let team = #"{"apiVersion":1,"people":[{"id":"QAOWNER","firstName":"Ana","lastName":"Costa","role":"OWNER","active":true,"locationName":"Main Street","hasEmail":true},{"id":"7","firstName":"Luis","lastName":"Ortiz","role":"MANAGER","active":false,"locationName":null,"hasEmail":false}],"locations":[{"id":"loc-1","name":"Main Street"}],"positions":[{"id":"pos-1","name":"Barista"}],"suggestedId":"8"}"#

    static func person(_ invitation: String) -> String {
        #"{"apiVersion":1,"person":{"id":"8","firstName":"Rosa","lastName":"Diaz","role":"EMPLOYEE","active":true,"phone":"7875550101","email":"rosa@example.invalid","locationName":"Main Street","positions":["Barista"]},"invitation":\#(invitation)}"#
    }

    static let invitable = #"{"state":"ready","eligibility":"INVITABLE","emailMasked":"r***@example.invalid","current":null,"delivery":"UNAVAILABLE","canSend":true,"canCancel":false,"deliveryAvailable":true,"employeeVersion":"v3","revision":0}"#
    static let issued = #"{"state":"ready","eligibility":"INVITABLE","emailMasked":"r***@example.invalid","current":{"id":"0b5f5b7e-3c1a-4f8e-9d2a-6f1e2c3d4b5a","state":"ISSUED","issuedAt":"2026-12-05T10:00:00.000Z","expiresAt":"2026-12-12T10:00:00.000Z"},"delivery":"FAILED","canSend":true,"canCancel":true,"deliveryAvailable":true,"employeeVersion":"v3","revision":1}"#

    func json(_ call: StubTransport.Call) -> [String: Any] {
        (try? JSONSerialization.jsonObject(with: call.body ?? Data())) as? [String: Any] ?? [:]
    }

    @Test func readsTheRosterWithEveryRoleAndTheNextFreeId() async {
        let (_, store, transport) = signedIn()
        transport.on("GET", "/api/mobile/v1/owner/team", 200, Self.team)
        await store.load()
        let team = store.team.value
        #expect(team?.people.map(\.role) == [.owner, .manager])
        #expect(team?.people.last?.active == false)
        #expect(team?.suggestedId == "8")
        #expect(transport.calls.first?.headers["Authorization"] == "Bearer \(Fixtures.token)")
    }

    @Test func addsAnEmployeeWithTheServersFieldNames() async {
        let (_, store, transport) = signedIn()
        transport.on("POST", "/api/mobile/v1/owner/team", 200, #"{"apiVersion":1,"state":"done","employeeId":"8"}"#)
        transport.on("GET", "/api/mobile/v1/owner/team", 200, Self.team)
        let draft = NewPerson(id: " 8 ", firstName: " Rosa ", lastName: "Diaz", phone: "(787) 555-0101", email: "", locationId: "loc-1", positionIds: ["pos-1"])
        #expect(draft.problems().isEmpty)
        #expect(await store.add(draft) == .success(.added(employeeId: "8")))
        let body = json(transport.calls[0])
        let employee = body["employee"] as? [String: Any]
        #expect(Set(body.keys) == ["operationId", "employee"])
        #expect(employee?["id"] as? String == "8")
        #expect(employee?["firstName"] as? String == "Rosa")
        #expect(employee?["phone"] as? String == "7875550101")
        #expect(employee?["email"] is NSNull)
        #expect(employee?["role"] as? String == "EMPLOYEE")
        #expect(employee?["positionIds"] as? [String] == ["pos-1"])
        // The roster reloads, so the list shows the server's record.
        #expect(transport.calls.map(\.path).last == "/api/mobile/v1/owner/team")
    }

    @Test func aLostReplyIsResentWithTheSameOperation() async {
        let (_, store, transport) = signedIn()
        transport.then("POST", "/api/mobile/v1/owner/team", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        transport.on("POST", "/api/mobile/v1/owner/team", 200, #"{"apiVersion":1,"state":"done","employeeId":"8"}"#)
        transport.on("GET", "/api/mobile/v1/owner/team", 200, Self.team)
        let draft = NewPerson(id: "8", firstName: "Rosa", lastName: "Diaz", phone: "7875550101", email: "rosa@example.invalid", locationId: "loc-1")
        #expect(await store.add(draft) == .success(.added(employeeId: "8")))
        let posts = transport.calls.filter { $0.method == "POST" }
        #expect(posts.count == 2)
        #expect(json(posts[0])["operationId"] as? String == json(posts[1])["operationId"] as? String)
    }

    @Test func aSecondTapWithTheSameDetailsReplaysAndChangedDetailsStartOver() async {
        let (_, store, transport) = signedIn()
        transport.on("POST", "/api/mobile/v1/owner/team", 400, #"{"apiVersion":1,"state":"invalid","reason":"id_or_email_in_use"}"#)
        var draft = NewPerson(id: "8", firstName: "Rosa", lastName: "Diaz", phone: "7875550101", email: "", locationId: "loc-1")
        #expect(await store.add(draft) == .success(.inUse))
        #expect(await store.add(draft) == .success(.inUse))
        draft.id = "9"
        #expect(await store.add(draft) == .success(.inUse))
        let ids = transport.calls.map { json($0)["operationId"] as? String }
        #expect(ids[0] == ids[1])
        #expect(ids[1] != ids[2])
    }

    @Test func fieldProblemsMatchTheServersLimits() {
        let bad = NewPerson(id: "A 1", firstName: " ", lastName: "", phone: "555", email: "not-an-email", locationId: "")
        #expect(bad.problems() == [.id, .firstName, .lastName, .phone, .email, .location])
    }

    @Test func sendsAndCancelsAnInvitationAgainstTheVersionsShown() async {
        let (_, store, transport) = signedIn()
        transport.then("GET", "/api/mobile/v1/owner/team/8", 200, Self.person(Self.invitable))
        transport.on("GET", "/api/mobile/v1/owner/team/8", 200, Self.person(Self.issued))
        transport.on("POST", "/api/mobile/v1/owner/team/8/invitation", 200, #"{"apiVersion":1,"state":"done","action":"sent","expiresAt":"2026-12-12T10:00:00.000Z","delivery":"sent"}"#)
        await store.loadPerson("8")
        #expect(store.person("8").value?.invitation.canSend == true)
        let sent = await store.sendInvitation(to: "8")
        guard case .success(.sent(_, let delivered)) = sent else { Issue.record("not sent: \(sent)"); return }
        #expect(delivered)
        let issue = json(transport.calls[1])
        #expect(issue["action"] as? String == "ISSUE")
        #expect(issue["expectedEmployeeVersion"] as? String == "v3")
        #expect(issue["expectedInvitationRevision"] as? Int == 0)
        // The person reloads: the invitation is open, but its email failed.
        #expect(store.person("8").value?.invitation.deliveryFailed == true)

        transport.on("POST", "/api/mobile/v1/owner/team/8/invitation", 200, #"{"apiVersion":1,"state":"done","action":"canceled","expiresAt":null,"delivery":"unknown"}"#)
        #expect(await store.cancelInvitation(of: "8") == .success(.canceled))
        let revoke = json(transport.calls.filter { $0.method == "POST" }.last!)
        #expect(revoke["action"] as? String == "REVOKE")
        #expect(revoke["invitationId"] as? String == "0b5f5b7e-3c1a-4f8e-9d2a-6f1e2c3d4b5a")
        #expect(revoke["expectedInvitationRevision"] as? Int == 1)
    }

    @Test func aLimitedInvitationSaysWhenToTryAgain() async {
        let (_, store, transport) = signedIn()
        transport.on("GET", "/api/mobile/v1/owner/team/8", 200, Self.person(Self.invitable))
        transport.on("POST", "/api/mobile/v1/owner/team/8/invitation", 429, #"{"apiVersion":1,"state":"limited","retryAfterSeconds":300}"#)
        await store.loadPerson("8")
        #expect(await store.sendInvitation(to: "8") == .success(.limited(retryAfterSeconds: 300)))
    }

    @Test func anEmployeeIsRefusedTheTeam() async {
        let (_, store, transport) = signedIn()
        transport.on("GET", "/api/mobile/v1/owner/team", 403, #"{"apiVersion":1,"state":"denied"}"#)
        await store.load()
        #expect(store.team.error == .denied)
    }

    // MARK: Activation

    @Test func invitationLinksAreReadLikeTheWebPage() {
        let link = InvitationLink("https://north-bakery.example.invalid/activate#proof=\(proof)")
        #expect(link?.proof == proof)
        #expect(link?.company?.absoluteString == "https://north-bakery.example.invalid")
        #expect(InvitationLink(proof)?.company == nil)
        #expect(InvitationLink("https://north-bakery.example.invalid/reset-access#proof=\(proof)") == nil)
        #expect(InvitationLink("https://north-bakery.example.invalid/activate#proof=short") == nil)
        #expect(InvitationLink("nw1_v1.AAAAAAAAAAAAAAAA.BBBB.CCCCCCCCCCCCCCCCCCCCCC")?.proof == "nw1_v1.AAAAAAAAAAAAAAAA.BBBB.CCCCCCCCCCCCCCCCCCCCCC")
    }

    @Test func activationGoesToTheCompanyInTheLinkAndRemembersIt() async throws {
        let transport = StubTransport(), workplaces = MemoryWorkplaceMemory()
        let client = APIClient(origin: origin, hosting: .companies(portalDomain: nil), transport: transport, tokens: MemoryTokenStore(),
                               workplaces: workplaces, allowsDevelopmentHTTP: true, appVersion: "test")
        transport.on("POST", "/api/mobile/v1/auth/activation", 200, #"{"apiVersion":1,"state":"activated","employeeId":"8"}"#)
        let link = try #require(InvitationLink("http://127.0.0.1:4100/activate#proof=\(proof)"))
        #expect(try await client.activate(link, password: "a fictional long password") == .activated(employeeId: "8"))
        #expect(transport.calls[0].host == "127.0.0.1:4100")
        #expect(transport.calls[0].headers["Authorization"] == nil)
        #expect(Set(json(transport.calls[0]).keys) == ["proof", "password"])
        #expect(client.workplace?.url.absoluteString == "http://127.0.0.1:4100")
    }

    @Test func activationRefusalsKeepThePasswordReason() async throws {
        let transport = StubTransport()
        let client = APIClient(origin: origin, transport: transport, tokens: MemoryTokenStore(), appVersion: "test")
        transport.then("POST", "/api/mobile/v1/auth/activation", 400, #"{"apiVersion":1,"state":"invalid","passwordReason":"too_short"}"#)
        transport.on("POST", "/api/mobile/v1/auth/activation", 400, #"{"apiVersion":1,"state":"invalid"}"#)
        let link = try #require(InvitationLink(proof))
        #expect(try await client.activate(link, password: "short") == .invalid(passwordReason: "too_short"))
        #expect(try await client.activate(link, password: "a fictional long password") == .invalid(passwordReason: nil))
    }

    @Test func aTemporaryPasswordComesBackWithItsReplacementCode() async {
        let transport = StubTransport(), tokens = MemoryTokenStore()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        transport.on("POST", "/api/mobile/v1/auth/sign-in", 409, #"{"apiVersion":1,"state":"password_setup_required","replacementProof":"\#(proof)"}"#)
        #expect(await app.signIn(employeeId: "8", password: "temporary") == .passwordSetupRequired(replacementCode: proof))
        #expect(tokens.read() == nil)
    }
}
