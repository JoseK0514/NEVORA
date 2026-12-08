import Foundation

// Clocker setup from the Owner's phone (Codex contract "Clocker setup on iPhone", Dec 8, 2026, section 8 of
// docs/handoffs/2026-12-08-codex-gap-picks-contracts.md): POST /api/mobile/v1/owner/clocker-devices registers a tablet
// for a location and returns the same one-use, ten-minute setup code the web's Clocker tablets page shows. The tablet
// opens the web's own link, /clocker/{clockerKey}#setup={code}, and connects. The code is a credential: it lives only in
// the sheet that shows it, never in a store, a log or a description.

/// A new tablet's setup code, as the link the tablet's camera opens, and when it stops working.
public struct ClockerTicket: Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    public let deviceName: String
    public let locationId: String
    /// The web's setup link: the location's Clocker with the code in the fragment, so it never reaches a server log.
    public let url: URL
    /// The code alone, for a tablet without a camera: typed into that location's Clocker.
    public let code: String
    public let expiresAt: Date

    public init?(origin: URL, clockerKey: String, code: String, expiresAt: Date, deviceName: String, locationId: String) {
        guard !clockerKey.isEmpty, !code.isEmpty, let scheme = origin.scheme, let host = origin.host,
              scheme == "https" || (scheme == "http" && ["127.0.0.1", "localhost", "::1"].contains(host)) else { return nil }
        // The web's setupLink: `${origin}/clocker/${encodeURIComponent(key)}#setup=${encodeURIComponent(code)}`.
        var base = origin.absoluteString
        while base.hasSuffix("/") { base.removeLast() }
        guard let url = URL(string: "\(base)/clocker/\(Self.component(clockerKey))#setup=\(Self.component(code))") else { return nil }
        self.url = url; self.code = code; self.expiresAt = expiresAt; self.deviceName = deviceName; self.locationId = locationId
    }

    /// JavaScript's encodeURIComponent: everything but A–Z a–z 0–9 - _ . ! ~ * ' ( ) is percent-encoded.
    static func component(_ text: String) -> String {
        let kept = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")
        return text.addingPercentEncoding(withAllowedCharacters: kept) ?? ""
    }

    public var description: String { "ClockerTicket(expires: \(expiresAt), link: redacted, code: redacted)" }
    public var debugDescription: String { description }
}

public enum ClockerSetupOutcome: Equatable, Sendable {
    case ready(ClockerTicket)
    /// The tablet was registered, but its code didn't reach this phone, or the code can't be drawn.
    case notShown
    /// This request can't be repeated: its code was used or expired, or the name or location changed under it.
    case changed
    case unknown
}

struct ClockerSetupReply: Decodable {
    struct Device: Decodable { let name: String?; let locationId: String? }
    struct Setup: Decodable { let code: String?; let clockerKey: String?; let expiresAt: Date? }
    let state: String
    let device: Device?
    let setup: Setup?
}

extension APIClient {
    /// Registers a tablet at a location and returns its setup code. The same operation ID with the same name and
    /// location returns the same code until it's used or expires.
    public func registerClockerTablet(operationId: UUID, name: String, locationId: String) async throws -> ClockerSetupOutcome {
        struct Body: Encodable { let operationId: String; let locationId: String; let name: String }
        let (data, status) = try await perform("api/mobile/v1/owner/clocker-devices", method: "POST",
                                               body: Body(operationId: operationId.lowercased, locationId: locationId, name: name), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(ClockerSetupReply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"):
            guard let setup = reply?.setup, let code = setup.code, let key = setup.clockerKey, let expiresAt = setup.expiresAt,
                  let ticket = ClockerTicket(origin: webOrigin.url, clockerKey: key, code: code, expiresAt: expiresAt,
                                             deviceName: reply?.device?.name ?? name, locationId: reply?.device?.locationId ?? locationId)
            else { return .notShown }
            return .ready(ticket)
        case (409, "changed"): return .changed
        case (202, _): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }
}
