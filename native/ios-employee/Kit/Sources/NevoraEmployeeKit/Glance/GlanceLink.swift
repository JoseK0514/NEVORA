import Foundation

/// Where a widget, Live Activity, notification or Siri answer opens the app: `nevora://schedule?day=2026-12-08`. The app
/// reads it on open; anything it doesn't know opens Home. No IDs of people and nothing private in the URL.
public enum GlanceLink: Equatable, Sendable {
    case home
    case schedule(day: String?)
    case time
    case requests
    case timeOff(start: String?, end: String?)

    public static let scheme = "nevora"

    public var url: URL {
        var parts = URLComponents()
        parts.scheme = Self.scheme
        switch self {
        case .home: parts.host = "home"
        case .schedule(let day): parts.host = "schedule"; parts.queryItems = Self.items(["day": day])
        case .time: parts.host = "time"
        case .requests: parts.host = "requests"
        case .timeOff(let start, let end): parts.host = "time-off"; parts.queryItems = Self.items(["start": start, "end": end])
        }
        return parts.url!
    }

    public init?(url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false), parts.scheme == Self.scheme else { return nil }
        let value = { (name: String) in parts.queryItems?.first { $0.name == name }?.value.flatMap(Self.day) }
        switch parts.host {
        case "home": self = .home
        case "schedule": self = .schedule(day: value("day"))
        case "time": self = .time
        case "requests": self = .requests
        case "time-off": self = .timeOff(start: value("start"), end: value("end"))
        default: return nil
        }
    }

    /// A calendar day (yyyy-MM-dd) or nothing: a link never carries free text into the app.
    static func day(_ text: String) -> String? {
        text.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) == nil ? nil : text
    }

    private static func items(_ values: KeyValuePairs<String, String?>) -> [URLQueryItem]? {
        let items = values.compactMap { name, value in value.map { URLQueryItem(name: name, value: $0) } }
        return items.isEmpty ? nil : items
    }
}

/// A destination waiting for the app to show it: set by an App Intent that opens the app, read once by the root view.
public protocol PendingLinkStore: Sendable {
    func set(_ link: GlanceLink)
    /// The waiting link, removed as it is read.
    func take() -> GlanceLink?
}

public struct DefaultsPendingLink: PendingLinkStore, @unchecked Sendable {
    let defaults: UserDefaults
    static let key = "nevora.intent.link"
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }
    public func set(_ link: GlanceLink) { defaults.set(link.url.absoluteString, forKey: Self.key) }
    public func take() -> GlanceLink? {
        guard let text = defaults.string(forKey: Self.key) else { return nil }
        defaults.removeObject(forKey: Self.key)
        return URL(string: text).flatMap(GlanceLink.init(url:))
    }
}
