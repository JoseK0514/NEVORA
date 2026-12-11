import Foundation

public enum AccountLink: Equatable, Sendable {
    case invitation(InvitationLink)
    case verifySignup(String)
    case resetPassword(PasswordResetLink)
}

public struct PasswordResetLink: Equatable, Sendable {
    public let proof: String
    public let company: BackendOrigin

    /// Native recovery and temporary passwords use these same server proof formats.
    public static func isValidProof(_ proof: String) -> Bool {
        let bare = proof.utf8.count == 43 && proof.range(of: #"\A[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]\z"#, options: .regularExpression) != nil
        let envelope = proof.utf8.count <= 4096
            && proof.range(of: #"\Anw1_v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{1,3000}\.[A-Za-z0-9_-]{22}\z"#, options: .regularExpression) != nil
        return bare || envelope
    }
}

extension APIClient {
    /// Route only links from the configured platform or a company in this build's environment.
    public nonisolated func accountLink(_ url: URL) -> AccountLink? {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.user == nil, parts.password == nil,
              let fragment = parts.percentEncodedFragment,
              let items = URLComponents(string: "x:?" + fragment)?.queryItems?.filter({ $0.name == "proof" }),
              items.count == 1, let proof = items[0].value else { return nil }
        let path = parts.percentEncodedPath
        parts.path = ""
        parts.query = nil
        parts.fragment = nil
        guard let address = parts.url, let issuer = BackendOrigin(address.absoluteString, allowDevelopmentHTTP: allowsDevelopmentHTTP) else { return nil }

        switch path {
        case "/onboarding/verify", "/onboarding/verify/":
            guard issuer == origin, proof.utf8.count == 43,
                  proof.range(of: #"\A[A-Za-z0-9_-]{43}\z"#, options: .regularExpression) != nil else { return nil }
            return .verifySignup(proof)
        case "/activate", "/activate/":
            guard accountCompanyOrigin(issuer.url) != nil, let invitation = InvitationLink(url.absoluteString) else { return nil }
            return .invitation(invitation)
        case "/reset-access", "/reset-access/":
            guard let company = accountCompanyOrigin(issuer.url), PasswordResetLink.isValidProof(proof) else { return nil }
            return .resetPassword(PasswordResetLink(proof: proof, company: company))
        default:
            return nil
        }
    }

    nonisolated func accountCompanyOrigin(_ url: URL) -> BackendOrigin? {
        if usesWorkplaces { return companyOrigin(url) }
        let candidate = BackendOrigin(url.absoluteString, allowDevelopmentHTTP: allowsDevelopmentHTTP)
        return candidate == origin ? origin : nil
    }
}
