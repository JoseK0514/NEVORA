import SwiftUI
import UIKit

// Owner-side formatting kept out of the shared Format file (the Employee round owns it until the merge).
extension Format {
    /// Two instants as clock times in the workplace's zone, with "+1 day" when the end falls on the next day
    /// ("10:00 PM – 6:00 AM +1 day").
    static func clockRange(_ start: Date, _ end: Date, timeZone: String) -> String {
        let range = "\(clock(start, timeZone: timeZone))\(rangeDash)\(clock(end, timeZone: timeZone))"
        return instantISODay(start, timeZone: timeZone) == instantISODay(end, timeZone: timeZone) ? range : "\(range)\u{00A0}\(nextDay)"
    }

    /// Names in the reader's language: "Luis, Pedro and Rosa" / "Luis, Pedro y Rosa".
    static func names(_ list: [String]) -> String {
        ListFormatter.localizedString(byJoining: list)
    }
}


extension LocalizedStringKey {
    /// The words this key shows, in the app's language, for a VoiceOver announcement. Every message announced this way
    /// is a fixed sentence; a key with arguments falls back to its English key.
    var spoken: String {
        let parts = Mirror(reflecting: self).children
        guard let key = parts.first(where: { $0.label == "key" })?.value as? String else { return "" }
        return Bundle.main.localizedString(forKey: key, value: key, table: nil)
    }

    /// Says the message aloud for VoiceOver.
    func announce() { UIAccessibility.post(notification: .announcement, argument: spoken) }
}
