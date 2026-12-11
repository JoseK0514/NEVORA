import Foundation

/// The one backend the app talks to. Release builds accept only an HTTPS DNS host from Info.plist; Debug builds may
/// take a loopback or private-LAN HTTP origin from a launch argument for local QA against fictional data.
public struct BackendOrigin: Sendable, Equatable {
    public let url: URL

    public init?(_ text: String, allowDevelopmentHTTP: Bool) {
        guard let components = URLComponents(string: text.trimmingCharacters(in: .whitespaces)),
              let scheme = components.scheme?.lowercased(), let host = components.host?.lowercased(), !host.isEmpty,
              components.user == nil, components.password == nil, components.query == nil, components.fragment == nil,
              components.path.isEmpty || components.path == "/"
        else { return nil }
        switch scheme {
        case "https":
            guard allowDevelopmentHTTP || Self.isDNSName(host) else { return nil }
        case "http":
            guard allowDevelopmentHTTP, Self.isDevelopmentHost(host) else { return nil }
        default:
            return nil
        }
        var clean = URLComponents()
        clean.scheme = scheme
        clean.host = host
        clean.port = components.port
        guard let url = clean.url else { return nil }
        self.url = url
    }

    /// Release: a named host, never a literal IP or a single-label/loopback name.
    static func isDNSName(_ host: String) -> Bool {
        guard host.contains("."), host != "localhost", !host.hasSuffix(".localhost") else { return false }
        return host.rangeOfCharacter(from: CharacterSet.letters) != nil && !host.contains(":")
            && host.split(separator: ".").allSatisfy { !$0.isEmpty }
            && !host.allSatisfy { $0.isNumber || $0 == "." }
    }

    /// Debug QA: loopback (simulator) or a private IPv4 LAN address (physical device on the same network).
    static func isDevelopmentHost(_ host: String) -> Bool {
        if host == "localhost" || host == "127.0.0.1" || host == "::1" { return true }
        let octets = host.split(separator: ".").compactMap { Int($0) }
        guard octets.count == 4, octets.allSatisfy({ (0...255).contains($0) }) else { return false }
        return octets[0] == 10 || (octets[0] == 192 && octets[1] == 168) || (octets[0] == 172 && (16...31).contains(octets[1]))
    }

    public func endpoint(_ path: String) -> URL {
        url.appending(path: path)
    }
}
