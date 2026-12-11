import Foundation
import Testing
@testable import NevoraEmployeeKit

struct LegalTests {
    static let privacy = #"{"apiVersion":1,"state":"ready","document":{"slug":"privacy","title":"Privacy Policy","summary":"How NEVORA handles information.","effectiveDate":"October 20, 2026","version":"2026-11-18","sections":[{"heading":"Who we are","blocks":[{"kind":"paragraph","runs":[{"text":"Email "},{"text":"support@thevelani.com","href":"mailto:support@thevelani.com"},{"text":" or read the "},{"text":"Terms of Use","href":"/terms"},{"text":"."}]},{"kind":"list","items":[[{"text":"Never","strong":true},{"text":" sold."}]]}]}]}}"#

    func client(_ transport: StubTransport, signedIn: Bool) -> APIClient {
        let tokens = MemoryTokenStore(signedIn ? StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E", role: .employee) : nil)
        return APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")
    }

    @Test func loadsAPolicyWithoutSendingTheSession() async throws {
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/legal/privacy", 200, Self.privacy)
        let doc = try await client(transport, signedIn: true).legal(.privacy)
        #expect(doc.title == "Privacy Policy" && doc.effectiveDate == "October 20, 2026")
        #expect(doc.sections[0].blocks[0] == .paragraph([.init(text: "Email "), .init(text: "support@thevelani.com", href: "mailto:support@thevelani.com"), .init(text: " or read the "), .init(text: "Terms of Use", href: "/terms"), .init(text: ".")]))
        #expect(doc.sections[0].blocks[1] == .list([[.init(text: "Never", strong: true), .init(text: " sold.")]]))
        #expect(transport.calls.first?.headers["Authorization"] == nil)
        // Signed out works too: the sign-in screen opens these.
        transport.on("GET", "/api/mobile/v1/legal/terms", 404, #"{"apiVersion":1,"state":"not_found"}"#)
        await #expect(throws: APIError.notFound) { try await client(transport, signedIn: false).legal(.terms) }
    }

    @Test func linksOpenPoliciesInTheAppAndTheRestOutside() {
        #expect(LegalLink(href: "/terms") == .document(.terms))
        #expect(LegalLink(href: "/account-deletion?returnTo=/app/more") == .document(.accountDeletion))
        #expect(LegalLink(href: "mailto:support@thevelani.com") == .mail(URL(string: "mailto:support@thevelani.com")!))
        #expect(LegalLink(href: "/forgot-access") == .web("/forgot-access"))
        #expect(LegalLink(href: "https://example.com") == nil)
    }
}
