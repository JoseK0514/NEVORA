import Foundation

/// The Employee's private calendar link (Phase 2, Dec 7, 2026): the web's own calendar subscription. A calendar app
/// subscribes to it, so the person's published shifts stay in sync with no calendar permission. The link is shown once;
/// the server keeps only a digest of it.
public struct CalendarLinkStatus: Equatable, Sendable, Decodable {
    public enum Link: String, Sendable, Decodable { case on, off, none }
    public let link: Link
    /// What the next change is checked against, so a change made on the web in between is never overwritten.
    public let generation: String?
    public let issuedAt: Date?
    /// False when the person has no work location a link could cover.
    public let canIssue: Bool

    public init(link: Link, generation: String?, issuedAt: Date?, canIssue: Bool) {
        self.link = link; self.generation = generation; self.issuedAt = issuedAt; self.canIssue = canIssue
    }
}

public enum CalendarLinkCommand: String, Sendable, Encodable { case issue, rotate, revoke }

public enum CalendarLinkOutcome: Equatable, Sendable {
    /// A new link, shown once. `feed` is https (or http on a development stand-in) on the company's own host.
    case created(feed: URL, generation: String)
    /// A retried request had already gone through; its link can't be shown again.
    case shownBefore(generation: String)
    /// The link is off: calendar apps get nothing more through it.
    case off(generation: String)
    /// The link changed elsewhere (the web, another phone) since this screen read it.
    case changed
    /// No work location a link could cover.
    case noLocations
    /// The server couldn't say whether it went through; the same request can be sent again safely.
    case unknown
}

public extension URL {
    /// The `webcal:` form of a feed URL: opening it asks Calendar to subscribe, with no calendar permission.
    var webcal: URL? {
        guard var parts = URLComponents(url: self, resolvingAgainstBaseURL: false), ["https", "http"].contains(parts.scheme) else { return nil }
        parts.scheme = "webcal"
        return parts.url
    }
}
