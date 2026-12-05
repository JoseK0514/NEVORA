import Foundation

/// An open account deletion request. The reference ("DEL-…") is what support asks for.
public struct DeletionRequest: Codable, Equatable, Hashable, Sendable {
    public let reference: String
    public let status: String
    public let confirmedAt: Date
    public init(reference: String, status: String, confirmedAt: Date) { self.reference = reference; self.status = status; self.confirmedAt = confirmedAt }
}

public struct DeletionStatus: Codable, Equatable, Sendable {
    /// False while the policy pages aren't published here; the app then points to support instead.
    public let enabled: Bool
    public let request: DeletionRequest?
}

public enum DeletionOutcome: Equatable, Sendable {
    case received(DeletionRequest)
    case wrongPassword
    /// Too many password attempts: paused like sign-in.
    case busy
    /// Deletion can't be requested here; `LAST_OWNER` means the company needs another owner first.
    case unavailable(reason: String?)
    /// The answer was lost; nothing can be said yet.
    case unknown
}

public enum ResetOutcome: Equatable, Sendable {
    case reset
    /// The code expired, was used, or the password was refused (`too_short`, `too_long`).
    case invalid(passwordReason: String?)
    case unavailable
}
