import Foundation

/// The person's own contact details and password (Phase 1, Dec 6, 2026). The server keeps every rule; these calls
/// only read its answers. A refusal is never a 401, so a wrong password or a bad field keeps the person signed in.
extension APIClient {
    public func contact() async throws -> ContactRead { try await get("api/mobile/v1/account/contact") }

    /// Saves the phone and asks for an email change against the version shown. Sending the pending address again sends
    /// a new link that replaces the old one.
    public func saveContact(phone: String, email: String, version: String) async throws -> ContactSaveOutcome {
        struct Body: Encodable { let phone: String; let email: String; let version: String }
        struct Reply: Decodable { let state: String; let contact: ContactDetails?; let sentTo: String? }
        let (data, status) = try await perform("api/mobile/v1/account/contact", method: "POST", body: Body(phone: phone, email: email, version: version), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "saved"):
            guard let contact = reply?.contact else { throw APIError.unreadable }
            return .saved(contact, sentTo: reply?.sentTo)
        case (409, "conflict"): return .conflict(reply?.contact)
        case (_, let state?) where ContactProblem(rawValue: state) != nil && status != 401:
            return .field(ContactProblem(rawValue: state)!, reply?.contact)
        case (503, "email_unavailable"): return .emailUnavailable
        case (503, "unavailable"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Withdraws the pending email change; its link stops working. Returns the details as they are now.
    public func cancelContactEmail() async throws -> ContactDetails {
        struct Reply: Decodable { let state: String; let contact: ContactDetails? }
        let (data, status) = try await perform("api/mobile/v1/account/contact", method: "DELETE", body: Optional<String>.none, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        guard status == 200, reply?.state == "cancelled", let contact = reply?.contact else { throw Self.error(status: status, data: data) }
        return contact
    }

    /// Changes the password. On `changed` the server has ended every session, so the token is forgotten here.
    public func changePassword(current: String, new: String, confirmation: String) async throws -> PasswordChangeOutcome {
        struct Body: Encodable { let currentPassword: String; let newPassword: String; let confirmation: String }
        struct Reply: Decodable { let state: String; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/account/password", method: "POST",
                                               body: Body(currentPassword: current, newPassword: new, confirmation: confirmation), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "changed"): tokens.clear(); return .changed
        case (422, "wrong_password"): return .wrongPassword
        case (422, "same_password"): return .samePassword
        case (422, "mismatch"): return .mismatch
        case (422, "policy"): return .policy(reply?.reason ?? "")
        case (429, "limited"): return .limited
        case (503, "unavailable"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    // MARK: Owner (Jose, Dec 6, 2026, option A)

    /// The Owner's phone and sign-in email, in the contact read's shape: `contact.email` is the sign-in email.
    public func ownerAccount() async throws -> ContactRead { try await get("api/mobile/v1/owner/account") }

    /// The Owner's phone saves at once, against the version shown.
    public func saveOwnerPhone(phone: String, version: String) async throws -> ContactSaveOutcome {
        struct Body: Encodable { let phone: String; let version: String }
        return try await ownerContactCommand("api/mobile/v1/owner/account", method: "POST", body: Body(phone: phone, version: version))
    }

    /// Asks to change the Owner's sign-in email: the current password first, then a single-use link to the new address.
    /// The sign-in email changes only when it is opened.
    public func requestSignInEmail(currentPassword: String, email: String) async throws -> ContactSaveOutcome {
        struct Body: Encodable { let currentPassword: String; let email: String }
        return try await ownerContactCommand("api/mobile/v1/owner/account/email", method: "POST", body: Body(currentPassword: currentPassword, email: email))
    }

    /// Sends the open request's link again; the old link stops working.
    public func resendSignInEmail() async throws -> ContactSaveOutcome {
        struct Body: Encodable { let resend = true }
        return try await ownerContactCommand("api/mobile/v1/owner/account/email", method: "POST", body: Body())
    }

    public func cancelSignInEmail() async throws -> ContactDetails {
        struct Reply: Decodable { let state: String; let contact: ContactDetails? }
        let (data, status) = try await perform("api/mobile/v1/owner/account/email", method: "DELETE", body: Optional<String>.none, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        guard status == 200, reply?.state == "cancelled", let contact = reply?.contact else { throw Self.error(status: status, data: data) }
        return contact
    }

    private func ownerContactCommand<Body: Encodable>(_ path: String, method: String, body: Body) async throws -> ContactSaveOutcome {
        let (data, status) = try await perform(path, method: method, body: body, authorized: true)
        let reply = try? JSONDecoder.nevora.decode(OwnerContactReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "saved"), (200, "sent"):
            guard let contact = reply?.contact else { throw APIError.unreadable }
            return .saved(contact, sentTo: reply?.sentTo)
        case (409, "conflict"): return .conflict(reply?.contact)
        case (409, "no_request"): return .unknown
        case (_, let state?) where ContactProblem(rawValue: state) != nil && status != 401:
            return .field(ContactProblem(rawValue: state)!, reply?.contact)
        case (503, "email_unavailable"): return .emailUnavailable
        case (503, "unavailable"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }
}

private struct OwnerContactReply: Decodable { let state: String; let contact: ContactDetails?; let sentTo: String? }
