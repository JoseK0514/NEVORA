import Foundation

// Invite by QR code (docs/native/phase-4-plan.md, decision 11, and "Server work: invitation link"). The server issues
// the same invitation the email sends (same token type, same single use) for 15 minutes (Jose, Dec 7, 2026, "A,
// 15-minute QR") and returns its link to the Owner's phone instead of emailing it; using it emails the person a
// notice. The link is a secret: it lives only in the sheet that shows it, never in a store, a log or a description.

/// An invitation link to show as a QR code, and when it stops working.
public struct InvitationCode: Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    public let url: URL
    public let expiresAt: Date

    public init?(link: String, expiresAt: Date) {
        // Only a company's activation link with a well-formed proof, over HTTPS (HTTP for a loopback test origin).
        guard InvitationLink(link)?.company != nil, let url = URL(string: link), let host = url.host,
              url.scheme == "https" || (url.scheme == "http" && ["127.0.0.1", "localhost", "::1"].contains(host)) else { return nil }
        self.url = url
        self.expiresAt = expiresAt
    }

    public var description: String { "InvitationCode(expires: \(expiresAt), link: redacted)" }
    public var debugDescription: String { description }
}

public enum InvitationCodeOutcome: Equatable, Sendable {
    case ready(InvitationCode)
    /// The invitation was made, but its link didn't reach this phone (the reply was lost and the server keeps no copy
    /// of it). Making a new code replaces it.
    case notShown
    case limited(retryAfterSeconds: Int)
    /// The person or invitation changed since the screen loaded.
    case changed
    /// Invite by QR code isn't available: an older server without the route, or a company that can't send account email
    /// (so the activation notice couldn't go out).
    case off
    case unknown
}

struct InvitationCodeReply: Decodable { let state: String; let link: String?; let expiresAt: Date?; let retryAfterSeconds: Int?; let reason: String? }

extension APIClient {
    /// Issues a new invitation and returns its link to show as a QR code. The open invitation, if any, stops working.
    /// Checked against the versions the screen showed, like Send invitation.
    public func invitationCode(for employeeId: String, status: InvitationStatus, operationId: UUID) async throws -> InvitationCodeOutcome {
        struct Body: Encodable { let action = "ISSUE"; let operationId: String; let expectedEmployeeVersion: String; let expectedInvitationRevision: Int }
        guard let version = status.employeeVersion, let revision = status.revision else { throw APIError.invalid }
        let (data, code) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(employeeId))/invitation/link", method: "POST",
                                             body: Body(operationId: operationId.lowercased, expectedEmployeeVersion: version, expectedInvitationRevision: revision),
                                             authorized: true)
        let reply = try? JSONDecoder.nevora.decode(InvitationCodeReply.self, from: data)
        switch (code, reply?.state) {
        case (200, "done"):
            guard let link = reply?.link else { return .notShown }
            // Anything but a well-formed activation link is never drawn as a code.
            guard let expiresAt = reply?.expiresAt, let invitation = InvitationCode(link: link, expiresAt: expiresAt) else { return .notShown }
            return .ready(invitation)
        case (429, "limited"): return .limited(retryAfterSeconds: reply?.retryAfterSeconds ?? 60)
        case (409, "changed"): return .changed
        case (202, "unknown"): return .unknown
        // A server without the route answers with its own page, not the API's JSON.
        case (404, nil): return .off
        case (503, "unavailable") where reply?.reason == "qr_unavailable": return .off
        default: throw Self.error(status: code, data: data)
        }
    }
}
