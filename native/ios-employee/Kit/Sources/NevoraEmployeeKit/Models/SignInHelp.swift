import Foundation

/// Whether someone has a Clocker PIN (GET /owner/team/{id}/clocker-pin). The PIN itself never comes back.
public struct ClockerPinStatus: Decodable, Equatable, Sendable {
    public let employeeId: String
    public let configured: Bool
    public let version: Int
}

/// A one-time reset code to hand over in person (POST /owner/team/{id}/recovery). Keep it in memory only, and only
/// until `expiresAt`; a new code retires this one.
public struct ResetCode: Equatable, Sendable {
    public let employeeId: String
    public let code: String
    public let expiresAt: Date
    /// The company's /reset-access page with the code in the fragment, for a QR code or Copy link.
    public let link: URL?
    public func isExpired(now: Date = Date()) -> Bool { now >= expiresAt }
}

public enum ResetCodeOutcome: Equatable, Sendable {
    case issued(ResetCode)
    /// `self`: an Owner uses Forgot password for their own account.
    case refused(reason: String)
    /// Issued, but the reply came after the screen let the code go (the app left the foreground). It isn't kept or
    /// shown; a new one retires it.
    case dropped
}

/// A four-digit Clocker PIN that isn't one digit four times or a straight run up or down (1111, 1234, 4321), the web's
/// rule (pin-strength.ts). The server checks again.
public enum ClockerPinRule {
    public static func isGuessable(_ pin: String) -> Bool {
        let digits = pin.compactMap(\.wholeNumberValue)
        guard pin.count == 4, digits.count == 4 else { return false }
        let step = digits[1] - digits[0]
        guard [0, 1, -1].contains(step) else { return false }
        return zip(digits, digits.dropFirst()).allSatisfy { $1 - $0 == step }
    }

    public static func isValid(_ pin: String) -> Bool {
        pin.count == 4 && pin.allSatisfy { $0.isASCII && $0.isNumber } && !isGuessable(pin)
    }

    /// A PIN to suggest, drawn from the system's random source until it passes the rule.
    public static func suggestion<G: RandomNumberGenerator>(using generator: inout G) -> String {
        while true {
            let pin = String(format: "%04d", Int.random(in: 0...9999, using: &generator))
            if isValid(pin) { return pin }
        }
    }
    public static func suggestion() -> String { var g = SystemRandomNumberGenerator(); return suggestion(using: &g) }
}
