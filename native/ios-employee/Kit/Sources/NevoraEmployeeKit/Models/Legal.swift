import Foundation

/// A public NEVORA policy (GET /legal/{slug}): the same sections the web's /privacy, /terms, /support and
/// /account-deletion pages render, so the app and the App Store's links say the same words. No session needed.
public struct LegalDocument: Codable, Equatable, Sendable {
    public enum Slug: String, Codable, Sendable, Identifiable, CaseIterable {
        case privacy, terms, support
        case accountDeletion = "account-deletion"
        public var id: String { rawValue }
        /// The page on the web, for the App Store links and for opening it in Safari when the app can't load it.
        public var webPath: String { "/\(rawValue)" }
    }

    /// One run of text. `href` is a site path such as "/privacy", or a mailto: link.
    public struct Run: Codable, Equatable, Sendable {
        public let text: String
        public let href: String?
        public let strong: Bool?
        public init(text: String, href: String? = nil, strong: Bool? = nil) { self.text = text; self.href = href; self.strong = strong }
    }

    public enum Block: Codable, Equatable, Sendable {
        case paragraph([Run])
        case list([[Run]])

        private enum Keys: String, CodingKey { case kind, runs, items }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: Keys.self)
            switch try c.decode(String.self, forKey: .kind) {
            case "list": self = .list(try c.decode([[Run]].self, forKey: .items))
            default: self = .paragraph(try c.decode([Run].self, forKey: .runs))
            }
        }
        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: Keys.self)
            switch self {
            case .paragraph(let runs): try c.encode("paragraph", forKey: .kind); try c.encode(runs, forKey: .runs)
            case .list(let items): try c.encode("list", forKey: .kind); try c.encode(items, forKey: .items)
            }
        }
    }

    public struct Section: Codable, Equatable, Sendable {
        public let heading: String
        public let blocks: [Block]
    }

    public let slug: Slug
    public let title: String
    public let summary: String
    public let effectiveDate: String?
    public let version: String
    public let sections: [Section]
}

/// Where a link inside a policy goes: another policy in the app, an email, or the web.
public enum LegalLink: Equatable, Sendable {
    case document(LegalDocument.Slug)
    case mail(URL)
    case web(String)

    public init?(href: String) {
        if href.hasPrefix("mailto:") { guard let url = URL(string: href) else { return nil }; self = .mail(url); return }
        guard href.hasPrefix("/") else { return nil }
        let path = String(href.split(separator: "?").first ?? Substring(href))
        if let slug = LegalDocument.Slug(rawValue: String(path.dropFirst())) { self = .document(slug) } else { self = .web(path) }
    }
}
