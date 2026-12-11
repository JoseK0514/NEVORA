import Foundation
import Testing
@testable import NevoraEmployeeKit

struct AccountLinkTests {
    let platform = BackendOrigin("https://signup.example.invalid", allowDevelopmentHTTP: false)!
    let company = BackendOrigin("https://cafe.portal.example.invalid", allowDevelopmentHTTP: false)!
    let otherCompany = BackendOrigin("https://market.portal.example.invalid", allowDevelopmentHTTP: false)!
    let proof = String(repeating: "A", count: 43)

    private func client(hosting: Hosting = .companies(portalDomain: "portal.example.invalid"),
                        transport: StubTransport = StubTransport()) -> APIClient {
        APIClient(origin: platform, hosting: hosting, transport: transport, tokens: MemoryTokenStore(), appVersion: "test")
    }

    @Test func eachPathIsRoutedToItsOwnFormOnTheConfiguredOrigin() throws {
        let client = client()
        let verification = try #require(URL(string: "\(platform.url)/onboarding/verify?lang=es#proof=\(proof)"))
        let invite = try #require(URL(string: "\(company.url)/activate#proof=\(proof)"))
        let reset = try #require(URL(string: "\(company.url)/reset-access#proof=\(proof)"))

        #expect(client.accountLink(verification) == .verifySignup(proof))
        #expect(client.accountLink(invite) == InvitationLink(invite.absoluteString).map(AccountLink.invitation))
        #expect(client.accountLink(reset) == .resetPassword(PasswordResetLink(proof: proof, company: company)))
    }

    @Test func unrelatedOriginsAndInvalidLinkFormsAreIgnored() throws {
        let client = client()
        let invalid = [
            "https://foreign.example.invalid/reset-access#proof=\(proof)",
            "https://cafe.portal.example.invalid.foreign.invalid/reset-access#proof=\(proof)",
            "\(company.url)/onboarding/verify#proof=\(proof)",
            "\(platform.url)/reset-access#proof=\(proof)",
            "https://email@cafe.portal.example.invalid/reset-access#proof=\(proof)",
            "https://cafe.portal.example.invalid:8443/reset-access#proof=\(proof)",
            "http://cafe.portal.example.invalid/reset-access#proof=\(proof)",
            "nevora://reset-access#proof=\(proof)",
            "\(company.url)/reset-access?proof=\(proof)",
            "\(company.url)/reset-access#proof=\(proof)&proof=\(proof)",
            "\(company.url)/reset-access#proof=short",
            "\(company.url)/deactivate#proof=\(proof)",
        ]
        for text in invalid { #expect(client.accountLink(try #require(URL(string: text))) == nil, "\(text)") }
    }

    @Test func singleCompanyInvitationsUseTheConfiguredServer() throws {
        let client = client(hosting: .single)
        #expect(client.accountLink(try #require(URL(string: "\(platform.url)/activate#proof=\(proof)"))) != nil)
        #expect(client.accountLink(try #require(URL(string: "\(company.url)/activate#proof=\(proof)"))) == nil)
    }

    @Test func resetReachesTheIssuingCompanyAndOnlySelectsItOnSuccess() async throws {
        let transport = StubTransport()
        let client = client(transport: transport)
        client.setWorkplace(otherCompany)
        transport.then("POST", "/api/mobile/v1/auth/reset", 400, #"{"apiVersion":1,"state":"invalid"}"#)
        transport.on("POST", "/api/mobile/v1/auth/reset", 200, #"{"apiVersion":1,"state":"reset"}"#)
        #expect(try await client.resetPassword(code: proof, password: "Fictional-password!", company: company) == .invalid(passwordReason: nil))
        #expect(client.workplace == otherCompany)
        #expect(try await client.resetPassword(code: proof, password: "Fictional-password!", company: company) == .reset)
        #expect(client.workplace == company)
        #expect(transport.calls.map(\.host) == ["cafe.portal.example.invalid", "cafe.portal.example.invalid"])
        #expect(transport.calls.allSatisfy { $0.headers["Authorization"] == nil && $0.query == nil && $0.json["proof"] as? String == proof })

        #expect(try await client.resetPassword(code: proof, password: "Fictional-password!", company: platform) == .invalid(passwordReason: nil))
        #expect(transport.calls.count == 2)
    }
}
