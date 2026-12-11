import Foundation
import Testing
@testable import NevoraEmployeeKit

/// An Owner starting a trial from the phone, against a stub of the native signup API. The platform answers signup;
/// the new company answers activation, sign-in and everything after.
@MainActor
struct SignupTests {
    let platform = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    let proof = String(repeating: "P", count: 42) + "q"
    let session = String(repeating: "S", count: 43)
    var link: String { "https://signup.example.invalid/onboarding/verify?lang=en#proof=\(proof)" }
    let details = BusinessDetails(businessName: "Fictional North Bakery", timeZone: "America/Puerto_Rico", workplaceAddress: "north-bakery",
                                  locationName: "Main Street", ownerId: "MARISOL", firstName: "Marisol", lastName: "Vega", phone: "(787) 555-0101")

    final class Clock: @unchecked Sendable { var now = Date(timeIntervalSince1970: 1_796_000_000) }

    struct Rig {
        let app: AppModel
        let store: SignupStore
        let transport: StubTransport
        let tokens: MemoryTokenStore
        let vault: MemorySignupVault
        let workplaces: MemoryWorkplaceMemory
    }

    func rig(vault: MemorySignupVault = MemorySignupVault(), clock: Clock = Clock(), transport: StubTransport = StubTransport()) -> Rig {
        let tokens = MemoryTokenStore(), workplaces = MemoryWorkplaceMemory()
        let client = APIClient(origin: platform, hosting: .companies(portalDomain: nil), transport: transport, tokens: tokens, workplaces: workplaces,
                               allowsDevelopmentHTTP: true, appVersion: "test")
        let store = SignupStore(client: client, vault: vault, pause: { _ in }, now: { clock.now })
        return Rig(app: AppModel(client: client), store: store, transport: transport, tokens: tokens, vault: vault, workplaces: workplaces)
    }

    func open(_ t: StubTransport) {
        t.on("GET", "/api/mobile/v1/signup", 200, #"{"apiVersion":1,"state":"open","schemaVersion":1,"signupEnabled":true,"locales":["en","es"],"terms":{"version":"terms-1","url":"https://signup.example.invalid/terms"},"privacy":{"version":"privacy-1","url":"https://signup.example.invalid/privacy"}}"#)
        t.on("POST", "/api/mobile/v1/signup/registration", 202, #"{"apiVersion":1,"state":"verification_requested","resendAfterMs":60000}"#)
        t.on("POST", "/api/mobile/v1/signup/verification", 200, #"{"apiVersion":1,"state":"verified","snapshot":{"schemaVersion":1,"version":"2","registrationState":"EMAIL_VERIFIED","workspace":null,"sections":[],"nextStep":null},"signupToken":"\#(session)","signupExpiresAt":"2026-12-06T10:00:00.000Z"}"#)
    }

    func company(_ t: StubTransport) {
        t.on("POST", "/api/mobile/v1/signup/workspace", 202, #"{"apiVersion":1,"state":"pending","operationId":"x","stage":"RESERVED","pollAfterMs":1000}"#)
        t.then("GET", "/api/mobile/v1/signup/operations/current", 202, #"{"apiVersion":1,"state":"pending","operationId":"x","stage":"PROVISIONING","pollAfterMs":1000}"#)
        t.on("GET", "/api/mobile/v1/signup/operations/current", 202, #"{"apiVersion":1,"state":"pending","operationId":"x","stage":"OWNER_ACTIVATION_REQUIRED","pollAfterMs":1000}"#)
        t.then("POST", "/api/mobile/v1/signup/owner-grant", 202, #"{"apiVersion":1,"state":"pending","pollAfterMs":1000}"#)
        t.on("POST", "/api/mobile/v1/signup/owner-grant", 200, #"{"apiVersion":1,"state":"ready","origin":"http://127.0.0.1:4100","proof":"nw1_v1.AAAA.BBBB.CCCC"}"#)
    }

    func signedInOwner(_ t: StubTransport) {
        t.on("POST", "/api/mobile/v1/signup/activation", 200, #"{"apiVersion":1,"state":"activated","employeeId":"MARISOL","nextAction":"SIGN_IN"}"#)
        t.on("POST", "/api/mobile/v1/auth/sign-in", 200, #"{"apiVersion":1,"state":"signed_in","token":"nw1_v1.SEALED","expiresAt":"2026-12-19T10:00:00.000Z","employee":{"id":"MARISOL","firstName":"Marisol","lastName":"Vega","role":"OWNER"}}"#)
        t.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe.replacingOccurrences(of: #""release":"first"}"#, with: #""release":"first","access":{"state":"trial","trialEndsAt":"2027-01-04T04:00:00.000Z"}}"#))
    }

    /// Tapping the email's link in Mail (Dec 11, 2026): only the sign-up site's verify page with a usable proof counts,
    /// it confirms the email even on a phone that didn't start the sign-up, and once confirmed it changes nothing.
    @Test func theTappedEmailLinkConfirmsTheEmailOnce() async throws {
        #expect(SignupStore.verificationLink(URL(string: link)) == link)
        #expect(SignupStore.verificationLink(URL(string: "https://signup.example.invalid/onboarding/verify/?lang=es#proof=\(proof)")) != nil)
        #expect(SignupStore.verificationLink(URL(string: "https://company.example.invalid/activate#proof=\(proof)")) == nil, "An invitation isn't a sign-up link")
        #expect(SignupStore.verificationLink(URL(string: "https://signup.example.invalid/onboarding/verify?lang=en")) == nil, "No proof")
        #expect(SignupStore.verificationLink(URL(string: "https://signup.example.invalid/onboarding/verify#proof=short")) == nil)

        let r = rig()
        open(r.transport)
        #expect(r.store.progress.step == .email)
        #expect(await r.store.open(link: link), "A fresh phone: the link alone confirms the email")
        #expect(r.store.progress.step == .business)
        #expect(r.transport.calls("/api/mobile/v1/signup/verification").first?.json["proof"] as? String == proof)

        #expect(await r.store.open(link: link) == false, "Spent once confirmed")
        #expect(r.transport.calls("/api/mobile/v1/signup/verification").count == 1)
        #expect(r.store.progress.step == .business)
    }

    @Test func createsTheCompanyAndLandsTheOwnerOnHomeAtTheirOwnCompany() async throws {
        let r = rig()
        open(r.transport); company(r.transport); signedInOwner(r.transport)

        #expect(await r.store.start(email: " owner@example.invalid ", locale: "es"))
        #expect(r.store.progress.step == .checkEmail)
        let registration = try #require(r.transport.calls("/api/mobile/v1/signup/registration").first)
        #expect(registration.json["email"] as? String == "owner@example.invalid")
        #expect(registration.json["locale"] as? String == "es")
        #expect(registration.json["termsVersion"] as? String == "terms-1")
        #expect(registration.host == "127.0.0.1:4000")

        #expect(await r.store.verify(link: link))
        #expect(r.store.progress.step == .business)
        #expect(r.transport.calls("/api/mobile/v1/signup/verification").first?.json["proof"] as? String == proof)

        #expect(await r.store.createCompany(details))
        let create = try #require(r.transport.calls("/api/mobile/v1/signup/workspace").first)
        #expect(create.headers["X-Nevora-Signup"] == session)
        #expect(create.json["expectedVersion"] as? String == "2")
        let payload = try #require(create.json["payload"] as? [String: Any])
        #expect(payload["requestedSlug"] as? String == "north-bakery")
        #expect((payload["initialLocation"] as? [String: String])?["key"] == "main-street")

        #expect(await r.store.followSetup())
        #expect(r.store.progress.step == .password)
        #expect(r.store.progress.company == URL(string: "http://127.0.0.1:4100"))
        #expect(r.transport.calls("/api/mobile/v1/signup/owner-grant").count == 2)
        // The pending and the ready grant are the same request, replayed.
        let grants = r.transport.calls("/api/mobile/v1/signup/owner-grant").map { $0.json["operationId"] as? String }
        #expect(grants[0] == grants[1])

        #expect(await r.store.setPassword("Fictional Owner passphrase 123!") { id, password in await r.app.signIn(employeeId: id, password: password) })
        let activation = try #require(r.transport.calls("/api/mobile/v1/signup/activation").first)
        #expect(activation.host == "127.0.0.1:4100")
        #expect(activation.headers["X-Nevora-Signup"] == nil) // The signup session never goes to the company.
        #expect(r.transport.calls("/api/mobile/v1/auth/sign-in").first?.host == "127.0.0.1:4100")
        #expect(r.transport.calls("/api/mobile/v1/owner/me").first?.host == "127.0.0.1:4100")
        #expect(r.tokens.read()?.origin == URL(string: "http://127.0.0.1:4100"))
        #expect(r.app.owner?.employee.id == "QAOWNER")
        #expect(r.app.access?.state == .trial)
        // Done: nothing of the signup is left on the phone, and sign-in opens on this company next time.
        #expect(r.vault.read() == nil)
        #expect(r.workplaces.read() == URL(string: "http://127.0.0.1:4100"))
    }

    @Test func resumesAtTheSameStepAfterARelaunch() async throws {
        let vault = MemorySignupVault(), clock = Clock(), transport = StubTransport()
        open(transport)
        let first = rig(vault: vault, clock: clock, transport: transport)
        await first.store.start(email: "owner@example.invalid", locale: "en")
        await first.store.verify(link: link)

        let relaunched = rig(vault: vault, clock: clock, transport: transport)
        #expect(relaunched.store.progress.step == .business)
        #expect(relaunched.store.progress.session?.token == session)
        #expect(relaunched.store.isUnderway)

        // A day later the signup session has expired: back to the email, which is kept.
        clock.now = Date(timeIntervalSince1970: 1_796_000_000).addingTimeInterval(400 * 86400)
        let later = rig(vault: vault, clock: clock, transport: transport)
        #expect(later.store.progress.step == .email)
        #expect(later.store.progress.email == "owner@example.invalid")
        #expect(later.store.problem == .sessionEnded)
    }

    @Test func aLostReplyReplaysTheSameOperation() async throws {
        let r = rig()
        open(r.transport); company(r.transport)
        await r.store.start(email: "owner@example.invalid", locale: "en")
        r.transport.drop("POST", "/api/mobile/v1/signup/verification")
        #expect(await r.store.verify(link: link))
        let claims = r.transport.calls("/api/mobile/v1/signup/verification")
        #expect(claims.count == 2)
        #expect(NSDictionary(dictionary: claims[0].json) == NSDictionary(dictionary: claims[1].json))

        // A lost reply to the company request: the same details go again under the same operation.
        r.transport.then("POST", "/api/mobile/v1/signup/workspace", 202, #"{"apiVersion":1,"state":"outcome_unknown","operationId":"x"}"#)
        #expect(await r.store.createCompany(details))
        let creates = r.transport.calls("/api/mobile/v1/signup/workspace")
        #expect(creates.count == 2)
        #expect(creates[0].json["operationId"] as? String == creates[1].json["operationId"] as? String)
    }

    @Test func editingTheRefusedTextClearsItsProblem() async {
        let r = rig()
        open(r.transport)
        #expect(await !r.store.start(email: "not-an-email", locale: "en"))
        #expect(r.store.problem == .invalid(code: "EMAIL", passwordReason: nil))
        r.store.editedText("LINK")
        #expect(r.store.problem != nil)
        r.store.editedText("EMAIL")
        #expect(r.store.problem == nil)
    }

    @Test func changedDetailsAreANewRequestAndATakenAddressShowsOnItsField() async throws {
        let r = rig()
        open(r.transport)
        await r.store.start(email: "owner@example.invalid", locale: "en")
        await r.store.verify(link: link)

        var bad = details
        bad.phone = "555-01"
        bad.workplaceAddress = "admin"
        #expect(await !r.store.createCompany(bad))
        #expect(r.store.fieldProblems == [.phone, .workplaceAddress])
        #expect(r.transport.calls("/api/mobile/v1/signup/workspace").isEmpty)

        r.transport.on("POST", "/api/mobile/v1/signup/workspace", 409, #"{"apiVersion":1,"state":"conflict","reason":"slug_unavailable"}"#)
        #expect(await !r.store.createCompany(details))
        #expect(r.store.fieldProblems == [.workplaceAddress])
        #expect(r.store.progress.step == .business)
        r.store.edited(.phone)
        #expect(r.store.fieldProblems == [.workplaceAddress])
        r.store.edited(.workplaceAddress)
        #expect(r.store.fieldProblems.isEmpty)
        #expect(r.store.problem == nil)

        company(r.transport)
        var renamed = details
        renamed.workplaceAddress = "north-bakery-pr"
        #expect(await r.store.createCompany(renamed))
        let creates = r.transport.calls("/api/mobile/v1/signup/workspace")
        #expect(creates[0].json["operationId"] as? String != creates[1].json["operationId"] as? String)
    }

    @Test func aRejectedPasswordStaysAndAnAlreadySetPasswordGoesToSignIn() async throws {
        let r = rig()
        open(r.transport); company(r.transport)
        await r.store.start(email: "owner@example.invalid", locale: "en")
        await r.store.verify(link: link)
        await r.store.createCompany(details)
        await r.store.followSetup()

        r.transport.on("POST", "/api/mobile/v1/signup/activation", 400, #"{"apiVersion":1,"state":"invalid","passwordReason":"too_short"}"#)
        #expect(await !r.store.setPassword("short") { _, _ in nil })
        #expect(r.store.problem == .invalid(code: nil, passwordReason: "too_short"))
        #expect(r.store.progress.step == .password)

        // The first attempt's reply was lost and it set the password; the proof is now used and no new grant comes.
        r.transport.on("POST", "/api/mobile/v1/signup/activation", 400, #"{"apiVersion":1,"state":"invalid"}"#)
        r.transport.on("POST", "/api/mobile/v1/signup/owner-grant", 400, #"{"apiVersion":1,"state":"invalid"}"#)
        #expect(await !r.store.setPassword("Fictional Owner passphrase 123!") { _, _ in nil })
        #expect(r.store.progress.step == .signIn)
        #expect(r.store.progress.ownerId == "MARISOL")
        #expect(r.store.progress.company == URL(string: "http://127.0.0.1:4100"))
    }

    @Test func closedSignupAndAnUnusableLinkSayWhatHappened() async throws {
        let r = rig()
        r.transport.on("GET", "/api/mobile/v1/signup", 200, #"{"apiVersion":1,"state":"closed","schemaVersion":1,"signupEnabled":false,"locales":["en","es"]}"#)
        #expect(await !r.store.start(email: "owner@example.invalid", locale: "en"))
        #expect(r.store.problem == .closed)
        #expect(await !r.store.start(email: "not-an-email", locale: "en"))
        #expect(r.store.problem == .invalid(code: "EMAIL", passwordReason: nil))
        #expect(await !r.store.verify(link: "https://example.invalid/onboarding/verify"))
        #expect(r.store.problem == .invalid(code: "LINK", passwordReason: nil))
        #expect(r.transport.calls("/api/mobile/v1/signup/verification").isEmpty)
    }

    @Test func readsTheProofFromTheEmailedLinkOrTheProofAlone() {
        #expect(SignupStore.proof(fromLink: link) == proof)
        #expect(SignupStore.proof(fromLink: "  \(proof)\n") == proof)
        #expect(SignupStore.proof(fromLink: "https://signup.example.invalid/onboarding/verify#proof=short") == nil)
        #expect(SignupStore.proof(fromLink: "https://signup.example.invalid/onboarding/verify?proof=\(proof)") == nil)
    }

    @Test func suggestsAWorkplaceAddressAndLocationKeyAsTheWebDoes() {
        #expect(Workplace.suggestAddress("Café Niño & Co.") == "cafe-nino-co")
        #expect(Workplace.suggestAddress("Admin") == "")
        #expect(Workplace.suggestAddress("!!!") == "")
        #expect(Workplace.typedAddress("Costa Café") == "costa-cafe")
        #expect(Workplace.typedAddress("costa-") == "costa-")
        #expect(Workplace.typedAddress("Old_San Juan!") == "old-san-juan")
        #expect(Workplace.typedAddress(String(repeating: "a", count: 80)).count == 63)
        #expect(Workplace.locationKey("Main Street") == "main-street")
        #expect(Workplace.locationKey("—") == "main")
        #expect(Workplace.validAddress("north-bakery"))
        #expect(!Workplace.validAddress("north--bakery"))
        #expect(!Workplace.validAddress("North"))
    }

    @Test func acceptsOnlyCompanyOriginsUnderThePortalDomainInRelease() async {
        let client = APIClient(origin: BackendOrigin("https://signup.nevora.example", allowDevelopmentHTTP: false)!,
                               hosting: .companies(portalDomain: "nevora.example"), tokens: MemoryTokenStore(), appVersion: "test")
        #expect(client.companyOrigin(URL(string: "https://north.nevora.example")!) != nil)
        for bad in ["http://north.nevora.example", "https://north.nevora.example:8443", "https://a.b.nevora.example", "https://nevora.example",
                    "https://north.evil.example", "https://north.nevora.example.evil.example"] {
            #expect(client.companyOrigin(URL(string: bad)!) == nil, "\(bad)")
        }
        let unconfigured = APIClient(origin: BackendOrigin("https://signup.nevora.example", allowDevelopmentHTTP: false)!,
                                     hosting: .companies(portalDomain: nil), tokens: MemoryTokenStore(), appVersion: "test")
        #expect(unconfigured.companyOrigin(URL(string: "https://north.nevora.example")!) == nil)
        let single = APIClient(origin: platform, tokens: MemoryTokenStore(), allowsDevelopmentHTTP: true, appVersion: "test")
        #expect(single.companyOrigin(URL(string: "http://127.0.0.1:4100")!) == nil)
    }

    @Test func findsAWorkplaceByItsAddressAtThePlatform() async throws {
        let transport = StubTransport()
        let client = APIClient(origin: platform, hosting: .companies(portalDomain: nil), transport: transport, tokens: MemoryTokenStore(),
                               allowsDevelopmentHTTP: true, appVersion: "test")
        transport.on("POST", "/api/mobile/v1/workspaces/resolve", 200, #"{"schemaVersion":1,"status":"ready","origin":"http://127.0.0.1:4100"}"#)
        #expect(try await client.findWorkplace(" North-Bakery ") == .found(BackendOrigin("http://127.0.0.1:4100", allowDevelopmentHTTP: true)!))
        let call = try #require(transport.calls.first)
        #expect(call.headers["X-Nevora-Workspace"] == "1")
        #expect(call.json["slug"] as? String == "north-bakery")
        #expect(call.headers["Authorization"] == nil)
        transport.on("POST", "/api/mobile/v1/workspaces/resolve", 404, #"{"schemaVersion":1,"status":"unavailable"}"#)
        #expect(try await client.findWorkplace("south") == .notFound)
        #expect(try await client.findWorkplace("not valid!") == .notFound)
        #expect(transport.calls.count == 2) // An address that can't exist isn't sent.
    }

    @Test func aSignedInSessionGoesBackToTheCompanyThatIssuedIt() async throws {
        let transport = StubTransport(), tokens = MemoryTokenStore()
        try tokens.save(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner, origin: URL(string: "http://127.0.0.1:4100")))
        let client = APIClient(origin: platform, hosting: .companies(portalDomain: nil), transport: transport, tokens: tokens,
                               workplaces: MemoryWorkplaceMemory(URL(string: "http://127.0.0.1:4200")), allowsDevelopmentHTTP: true, appVersion: "test")
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        _ = try await client.ownerMe()
        #expect(transport.calls.last?.host == "127.0.0.1:4100") // Not the remembered workplace, and not the platform.
        _ = try? await client.legal(.terms)
        #expect(transport.calls.last?.host == "127.0.0.1:4000")
    }
}
