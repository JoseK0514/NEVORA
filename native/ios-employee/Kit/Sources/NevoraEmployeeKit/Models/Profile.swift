import Foundation

/// The person's own contact details (Phase 1, Dec 6, 2026): the phone and email their Owner and managers reach them at.
/// The phone saves at once; a new email waits in `pending` until the link sent to it is opened (Jose, Nov 30, 2026).
/// `email` is always the confirmed address. The sign-in and recovery email never changes here.
public struct ContactDetails: Codable, Equatable, Sendable {
    public struct PendingEmail: Codable, Equatable, Sendable {
        public let email: String
        /// When the link stops working.
        public let expiresAt: Date
        public init(email: String, expiresAt: Date) { self.email = email; self.expiresAt = expiresAt }
    }
    public let phone: String
    public let email: String
    /// The version to save against; a save with an older one is refused as changed elsewhere.
    public let version: String
    public let pending: PendingEmail?

    public init(phone: String, email: String, version: String, pending: PendingEmail?) {
        self.phone = phone; self.email = email; self.version = version; self.pending = pending
    }
}

public struct ContactRead: Codable, Equatable, Sendable {
    public let contact: ContactDetails
    /// The company's time zone: the link's deadline is said in it.
    public let timeZone: String
    public init(contact: ContactDetails, timeZone: String) { self.contact = contact; self.timeZone = timeZone }
}

public enum ContactField: String, Equatable, Sendable, Identifiable {
    /// `password`: the current password an Owner enters to change their sign-in email.
    case phone, email, password
    public var id: String { rawValue }
}

/// What the server said about one field. The raw values are the server's states.
public enum ContactProblem: String, Equatable, Sendable {
    case invalidPhone = "invalid_phone"
    case invalidEmail = "invalid_email"
    /// Someone else at the company already uses the address.
    case emailTaken = "email_taken"
    /// Five links in a day.
    case emailLimited = "email_limited"
    /// The mail service refused an address with letters outside English.
    case emailUnsupported = "email_unsupported"
    /// The link couldn't be sent; the request was withdrawn.
    case emailNotSent = "email_not_sent"
    /// Owner sign-in email (option A): the address is already the one they sign in with.
    case sameEmail = "same_email"
    /// Owner sign-in email: the current password was wrong, or too many tries.
    case wrongPassword = "wrong_password"
    case passwordLimited = "limited"

    public var field: ContactField {
        switch self {
        case .invalidPhone: .phone
        case .wrongPassword, .passwordLimited: .password
        default: .email
        }
    }
}

public enum ContactSaveOutcome: Equatable, Sendable {
    /// Saved. `sentTo` is the address a link went to, if one did.
    case saved(ContactDetails, sentTo: String?)
    /// One field needs fixing. The details come back when part of the save went through (a phone saved with an email
    /// whose link couldn't be sent).
    case field(ContactProblem, ContactDetails?)
    /// The details changed somewhere else since they loaded; the latest come back when the server has them.
    case conflict(ContactDetails?)
    /// This company can't send account email, so the email can't be changed in the app.
    case emailUnavailable
    /// No confirmed answer. Sending the same details again is safe.
    case unknown
}

public enum PasswordChangeOutcome: Equatable, Sendable {
    /// Changed. Every session has ended, this phone's included.
    case changed
    case wrongPassword
    case samePassword
    case mismatch
    /// The new password was refused: `too_short`, `too_long`, `common`, `breached`, `employee_id`, `company_name`.
    case policy(String)
    /// Too many tries with the current password.
    case limited
    /// No confirmed answer.
    case unknown
}

/// The phone field's format as the person types (Jose, Dec 6, 2026): "787", then "(787) 555", then "(787) 555-0199", the
/// way More shows a saved number. Digits only, ten at most; a pasted "+1" or leading 1 is dropped. Deleting the ")" or
/// "-" deletes the digit before it, so backspace never gets stuck on punctuation.
public enum PhoneEntry {
    /// A stored or pasted number, formatted.
    public static func format(_ value: String) -> String {
        layout(ten(digits(value)))
    }

    /// One keystroke, paste or deletion in the field: `range` (UTF-16) of `text` becomes `replacement`. Returns the new
    /// text and where the cursor goes (a UTF-16 offset), so editing in the middle keeps the cursor in place.
    public static func edit(_ text: String, range: NSRange, replacement: String) -> (text: String, cursor: Int) {
        let old = text as NSString
        var range = range
        guard range.location != NSNotFound, NSMaxRange(range) <= old.length else { return (format(text), (format(text) as NSString).length) }
        if replacement.isEmpty, range.length == 1, !isDigit(old.character(at: range.location)) {
            // Backspace over punctuation: take the digit before it too.
            var index = range.location - 1
            while index >= 0, !isDigit(old.character(at: index)) { index -= 1 }
            if index >= 0 { range = NSRange(location: index, length: NSMaxRange(range) - index) }
        }
        let proposed = old.replacingCharacters(in: range, with: replacement)
        let before = digits(String((proposed as NSString).substring(to: range.location + (replacement as NSString).length)))
        var all = digits(proposed)
        var kept = before.count
        if all.count > 10, all.hasPrefix("1") { all.removeFirst(); kept = max(0, kept - 1) }
        all = String(all.prefix(10)); kept = min(kept, all.count)
        let shown = layout(all)
        var cursor = 0, seen = 0
        for unit in shown.utf16 {
            if seen == kept { break }
            cursor += 1
            if isDigit(unit) { seen += 1 }
        }
        return (shown, cursor)
    }

    public static func digits(_ value: String) -> String { value.filter { $0.isASCII && $0.isNumber } }
    static func isDigit(_ unit: unichar) -> Bool { unit >= 48 && unit <= 57 }
    static func ten(_ digits: String) -> String {
        var d = digits
        if d.count > 10, d.hasPrefix("1") { d.removeFirst() }
        return String(d.prefix(10))
    }

    static func layout(_ d: String) -> String {
        guard d.count > 3 else { return d }
        let area = d.prefix(3), middle = d.dropFirst(3).prefix(3), last = d.dropFirst(6)
        return last.isEmpty ? "(\(area)) \(middle)" : "(\(area)) \(middle)-\(last)"
    }
}
