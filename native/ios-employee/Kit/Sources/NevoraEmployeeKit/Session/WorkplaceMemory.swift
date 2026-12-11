import Foundation

/// The last company this phone signed in to, so sign-in opens on it. Only a public address: no names or credentials.
public protocol WorkplaceMemory: Sendable {
    func read() -> URL?
    func save(_ origin: URL?)
}

public struct DefaultsWorkplaceMemory: WorkplaceMemory {
    let key: String
    public init(key: String = "nevora-workplace") { self.key = key }
    public func read() -> URL? { UserDefaults.standard.string(forKey: key).flatMap(URL.init(string:)) }
    public func save(_ origin: URL?) {
        if let origin { UserDefaults.standard.set(origin.absoluteString, forKey: key) } else { UserDefaults.standard.removeObject(forKey: key) }
    }
}

public final class MemoryWorkplaceMemory: WorkplaceMemory, @unchecked Sendable {
    private let lock = NSLock()
    private var value: URL?
    public init(_ value: URL? = nil) { self.value = value }
    public func read() -> URL? { lock.withLock { value } }
    public func save(_ origin: URL?) { lock.withLock { value = origin } }
}

public enum WorkplaceLookup: Equatable, Sendable {
    case found(BackendOrigin)
    case notFound
    /// Too many lookups for now; try again in a minute.
    case busy
}

public enum Workplace {
    static let reserved: Set<String> = ["www", "api", "admin", "signup", "app", "support", "static", "assets", "mail"]

    /// The server's workplace address rule: lowercase letters and digits in hyphen-separated words, at most 63.
    public static func validAddress(_ value: String) -> Bool {
        guard !value.isEmpty, value.count <= 63, !reserved.contains(value) else { return false }
        return value.split(separator: "-", omittingEmptySubsequences: false).allSatisfy { word in
            !word.isEmpty && word.allSatisfy { ($0.isASCII && $0.isLowercase && $0.isLetter) || ($0.isASCII && $0.isNumber) }
        }
    }

    /// How the app names a company: its workplace address (the first label of the host), or host and port in Debug QA.
    public static func name(_ origin: BackendOrigin) -> String {
        guard let host = origin.url.host else { return origin.url.absoluteString }
        if origin.url.scheme == "https", BackendOrigin.isDNSName(host), let label = host.split(separator: ".").first { return String(label) }
        return origin.url.port.map { "\(host):\($0)" } ?? host
    }

    /// The address a business name suggests: accents dropped, words joined by hyphens. Empty when nothing usable remains.
    public static func suggestAddress(_ name: String) -> String {
        let slug = hyphenate(name, limit: 63)
        return validAddress(slug) ? slug : ""
    }

    /// An address as the Owner types it: accents dropped, lowercase, spaces become hyphens, anything else is left out.
    /// Unlike `suggestAddress`, a hyphen being typed stays, so the field never fights the keyboard.
    public static func typedAddress(_ text: String) -> String {
        let folded = text.folding(options: [.diacriticInsensitive], locale: Locale(identifier: "en_US_POSIX")).lowercased()
        var out = String.UnicodeScalarView()
        for scalar in folded.unicodeScalars where out.count < 63 {
            if scalar.isASCII, CharacterSet.alphanumerics.contains(scalar) || scalar == "-" { out.append(scalar) }
            else if scalar == " " || scalar == "_" { out.append("-") }
        }
        return String(out)
    }

    /// A location's key from its name, as the web makes it; "main" when nothing usable remains.
    public static func locationKey(_ name: String) -> String {
        let key = hyphenate(name, limit: 64)
        return key.isEmpty ? "main" : key
    }

    static func hyphenate(_ name: String, limit: Int) -> String {
        let folded = name.folding(options: [.diacriticInsensitive], locale: Locale(identifier: "en_US_POSIX")).lowercased()
        var out = "", gap = false
        for scalar in folded.unicodeScalars {
            if scalar.isASCII, CharacterSet.alphanumerics.contains(scalar) {
                if gap, !out.isEmpty { out.append("-") }
                out.unicodeScalars.append(scalar)
                gap = false
            } else {
                gap = true
            }
        }
        out = String(out.prefix(limit))
        while out.hasSuffix("-") { out.removeLast() }
        return out
    }
}
