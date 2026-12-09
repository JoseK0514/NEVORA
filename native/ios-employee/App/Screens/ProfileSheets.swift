import SwiftUI
import NevoraEmployeeKit

// Profile and password (Phase 1, Dec 6, 2026). The words come from the web's Edit contact details and Change password
// pages, so a person reads the same thing in the app and on the web.

/// Edit contact details. The phone saves at once. For Employees and Leads the email is a contact email: a new one
/// changes only when the person opens the link sent to it (Jose, Nov 30, 2026), and the sign-in and recovery email
/// never changes here, which the sheet says. For an Owner (`store.owner`; Jose, Dec 6, 2026, option A) the email is the
/// sign-in email: a new one needs the current password, changes only when the link is opened, and the old address is
/// told afterwards.
struct ContactSheet: View {
    let store: ContactStore
    /// The row that opened the sheet; its field takes focus.
    let start: ContactField
    @Environment(\.dismiss) private var dismiss
    @State private var phone = ""
    @State private var email = ""
    @State private var password = ""
    @State private var filled = false
    @State private var working = false
    @State private var resending = false
    @State private var cancelling = false
    @State private var fieldError: ContactProblem?
    @State private var problem: Problem?
    @State private var conflict = false
    @State private var saved: Saved?
    @FocusState private var focus: ContactField?
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The phone field is UIKit's (it formats as the person types), so its focus is kept apart from `focus`.
    @State private var phoneFocus = false

    /// What the last command confirmed, in the past tense.
    struct Saved: Equatable {
        let title: String
        var detail: String? = nil
    }

    var body: some View {
        SheetScaffold(title: Text("Edit contact details"), close: { dismiss() }) {
            LoadableContent(state: store.state, failed: Text("Your contact details didn’t load."), stale: Text("Your contact details didn’t refresh."),
                            retry: { await store.load() }) { read in
                if let saved {
                    InsetNote(icon: "checkCircle", tone: .success, title: Text(verbatim: saved.title), detail: saved.detail.map { Text(verbatim: $0) })
                        .card(padding: 0).dropIn()
                        .accessibilityIdentifier("contact.saved")
                }
                if let pending = read.contact.pending { pendingCard(pending, timeZone: read.timeZone).transition(.inPlace) }
                fields(read.contact)
            } placeholder: {
                RowsSkeleton(rows: 2)
            }
        } action: {
            saveButton
        }
        .interactiveDismissDisabled(working || resending || cancelling)
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: saved)
        .motion(Motion.arrive, value: store.contact?.pending)
        .problemFeedback(problem)
        .feedback(.refused, trigger: fieldError) { _, new in new != nil }
        .feedback(.done, trigger: saved) { _, new in new != nil }
        .task {
            if store.contact == nil { await store.load() }
            fill()
        }
        .onChange(of: store.contact) { _, _ in if !filled { fill() } }
    }

    private func fill() {
        guard let contact = store.contact, !filled else { return }
        phone = contact.phone.isEmpty ? "" : PhoneEntry.format(contact.phone)
        email = contact.email
        filled = true
        move(to: start)
    }

    // MARK: The pending email

    private func pendingCard(_ pending: ContactDetails.PendingEmail, timeZone: String) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Note(tone: .info, glyph: "mail", title: Text("Check your inbox at \(pending.email) and open the link to confirm."),
                 detail: store.owner
                    ? Text("The link works until \(Self.deadline(pending.expiresAt, timeZone: timeZone)). You sign in with your current email until then.")
                    : Text("The link works until \(Self.deadline(pending.expiresAt, timeZone: timeZone)). Your contact email stays the same until then."))
            // The text size picks the layout: side by side up to Large, stacked above it. ViewThatFits measured the fit,
            // and the accessibility audit reads that as partial Dynamic Type support.
            if typeSize > .large {
                VStack(alignment: .leading, spacing: 10) { resendButton; cancelButton }
            } else {
                HStack(spacing: 10) { resendButton; cancelButton }
            }
        }
        .card(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("contact.pending")
    }

    /// "Oct 8, 8:00 AM" in the company's time zone, where the link's deadline was set.
    static func deadline(_ date: Date, timeZone: String) -> String {
        var style = Date.FormatStyle.dateTime.month(.abbreviated).day().hour().minute()
        style.timeZone = TimeZone(identifier: timeZone) ?? .current
        return date.formatted(style)
    }

    private var resendButton: some View {
        Button { Task { await resend() } } label: {
            CommandLabel(phase: resending ? .busy : .idle, tint: NV.Color.ink) { Text("Resend link") }
        }
        .buttonStyle(SurfaceButtonStyle(compact: false))
        .disabled(working || resending || cancelling)
        .accessibilityIdentifier("contact.resend")
    }

    private var cancelButton: some View {
        Button { Task { await cancelChange() } } label: {
            CommandLabel(phase: cancelling ? .busy : .idle, tint: NV.Color.red) { Text("Cancel change") }
        }
        .buttonStyle(SurfaceButtonStyle(compact: false, tint: NV.Color.red))
        .disabled(working || resending || cancelling)
        .accessibilityIdentifier("contact.cancelChange")
    }

    // MARK: The fields

    private func fields(_ current: ContactDetails) -> some View {
        let emailChanged = email.trimmingCharacters(in: .whitespaces).lowercased() != current.email.lowercased()
        let changed = Self.digits(phone) != Self.digits(current.phone) || emailChanged
        // An Owner's new sign-in email needs the current password before it can be sent.
        let needsPassword = store.owner && emailChanged
        let ready = changed && (!needsPassword || !password.isEmpty)
        let emailLabel: LocalizedStringKey = store.owner ? "Sign-in email" : "Contact email (optional)"
        return VStack(alignment: .leading, spacing: 16) {
            FieldBox(label: "Mobile phone (optional)", errorText: fieldError?.field == .phone ? fieldError.map(Self.words) : nil) {
                PhoneField(text: $phone, wantsFocus: phoneFocus, label: String(localized: "Mobile phone (optional)"),
                           identifier: "contact.phone") { phoneFocus = $0 }
                    .tapsToFocus { move(to: .phone) }
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldBox(label: emailLabel, errorText: fieldError?.field == .email ? fieldError.map(Self.words) : nil) {
                    TextField("", text: $email).keyboardType(.emailAddress).textContentType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focus, equals: .email).submitLabel(needsPassword ? .next : .done)
                        .onSubmit { if needsPassword { move(to: .password) } else if ready { Task { await save() } } }
                        .accessibilityLabel(Text(emailLabel)).accessibilityIdentifier("contact.email")
                        .tapsToFocus { move(to: .email) }
                }
                // What a new address does, under the field it's about: the link, then where password resets go.
                VStack(alignment: .leading, spacing: 4) {
                    if store.owner {
                        Text("You sign in and get password reset emails here. We’ll send a link to confirm a new address.")
                        Text("Once you confirm, we’ll let your current address know your sign-in email changed.")
                    } else {
                        Text("We’ll send a link to confirm a new address.")
                        Text("Password reset emails still go to the email your account was set up with.")
                    }
                }
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            }
            if needsPassword {
                FieldBox(label: "Current password", errorText: fieldError?.field == .password ? fieldError.map(Self.words) : nil) {
                    SecureField("", text: $password).textContentType(.password)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focus, equals: .password).submitLabel(.done).onSubmit { if ready { Task { await save() } } }
                        .accessibilityLabel(Text("Current password")).accessibilityIdentifier("contact.password")
                        .tapsToFocus { move(to: .password) }
                }
                .dropIn()
            }
            if conflict {
                StatePanel(tone: .warning, title: Text("Your contact details changed somewhere else."), actionTitle: "Load latest") { await loadLatest() }
                    .dropIn()
            } else if let problem {
                ProblemNote(problem: problem).dropIn()
            }
        }
        .card(padding: 18)
    }

    /// Save, pinned at the sheet's bottom edge once the details have loaded.
    @ViewBuilder private var saveButton: some View {
        if let contact = store.contact {
            let emailChanged = email.trimmingCharacters(in: .whitespaces).lowercased() != contact.email.lowercased()
            let changed = Self.digits(phone) != Self.digits(contact.phone) || emailChanged
            let ready = changed && (!(store.owner && emailChanged) || !password.isEmpty)
            Button { Task { await save() } } label: {
                CommandLabel(phase: working ? .busy : .idle) { Text("Save") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: working))
            .disabled(working || resending || cancelling || !ready)
            .accessibilityIdentifier("contact.save")
            StillWorking(busy: working)
        }
    }

    static func digits(_ text: String) -> String { text.filter(\.isNumber) }

    /// The web's words for each field problem (no closing period, as under a web field).
    static func words(_ problem: ContactProblem) -> String {
        switch problem {
        case .invalidPhone: String(localized: "Enter a 10-digit phone number, like (787) 555-0142")
        case .invalidEmail: String(localized: "Enter an email like name@example.com")
        case .emailTaken: String(localized: "Someone else at your workplace already uses this email. Enter a different one")
        case .emailLimited: String(localized: "You’ve asked for 5 links today. Try again tomorrow")
        case .emailUnsupported: String(localized: "We couldn’t send a link to this address. Some email services don’t accept accents or letters outside English. Try a different address")
        case .emailNotSent: String(localized: "We couldn’t send the link. Try again")
        case .sameEmail: String(localized: "This is already your sign-in email")
        case .wrongPassword: String(localized: "Your current password is incorrect")
        case .passwordLimited: String(localized: "Too many attempts. Wait before trying again")
        }
    }

    // MARK: Commands

    private func move(to field: ContactField?) {
        phoneFocus = field == .phone
        focus = field == .phone ? nil : field
        if field == nil { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
    }

    private func save() async {
        move(to: nil)
        let typedPhone = phone.trimmingCharacters(in: .whitespaces), typedEmail = email.trimmingCharacters(in: .whitespaces)
        let before = store.contact
        begin(); working = true
        defer { working = false }
        let result = store.owner
            ? await store.saveOwner(phone: typedPhone, email: typedEmail, password: password)
            : await store.save(phone: typedPhone, email: typedEmail)
        // The password is asked again for each new address; it never outlives the attempt.
        password = ""
        handle(result, phoneChanged: Self.digits(typedPhone) != Self.digits(before?.phone ?? ""))
    }

    private func resend() async {
        begin(); resending = true
        defer { resending = false }
        handle(await store.resend(), phoneChanged: false)
    }

    private func handle(_ result: Result<ContactSaveOutcome, APIError>, phoneChanged: Bool) {
        switch result {
        case .success(.saved(let details, let sentTo)):
            phone = details.phone.isEmpty ? "" : PhoneEntry.format(details.phone)
            email = details.email
            if let sentTo {
                show(Saved(title: String(localized: "Contact details saved"),
                           detail: phoneChanged ? String(localized: "Phone saved. Link sent to \(sentTo).") : String(localized: "Link sent to \(sentTo).")))
            } else {
                show(Saved(title: String(localized: "Contact details saved"), detail: phoneChanged ? String(localized: "Phone saved.") : nil))
            }
        case .success(.field(let problem, let details)):
            if let details, problem.field != .phone, Self.digits(details.phone) == Self.digits(phone) {
                // The phone saved before the link failed: say so, and keep the email as typed to fix it.
                if phoneChanged { show(Saved(title: String(localized: "Phone saved."))) }
            }
            withMotion(Motion.arrive) { fieldError = problem }
            move(to: problem.field)
            announce(Self.words(problem))
        case .success(.conflict):
            withMotion(Motion.arrive) { conflict = true }
            announce(String(localized: "Your contact details changed somewhere else."))
        case .success(.emailUnavailable):
            fail(.refused(store.owner ? String(localized: "Sign-in email changes aren’t available right now. Try again later.")
                                      : String(localized: "Email changes aren’t available right now. Ask your manager to update your email.")))
        case .success(.unknown):
            fail(.unconfirmed(String(localized: "Couldn’t confirm the save. Try again.")))
        case .failure(.offline):
            fail(.offline(String(localized: "You’re offline. Your contact details weren’t saved.")))
        case .failure(.sessionEnded):
            break // The app is on sign-in now.
        case .failure:
            fail(.unconfirmed(String(localized: "Couldn’t confirm the save. Try again.")))
        }
    }

    private func cancelChange() async {
        begin(); cancelling = true
        defer { cancelling = false }
        switch await store.cancelEmailChange() {
        case nil:
            email = store.contact?.email ?? email
            show(Saved(title: String(localized: "Email change cancelled. The link no longer works.")))
        case .offline?: fail(.offline(String(localized: "You’re offline. The email change wasn’t cancelled.")))
        case .sessionEnded?: break
        case _?: fail(.unavailable(String(localized: "Couldn’t cancel the change. Try again.")))
        }
    }

    private func loadLatest() async {
        await store.load()
        guard store.state.error == nil else { return }
        filled = false
        fill()
        withMotion(Motion.arrive) { conflict = false; saved = nil }
        problem = nil
        show(Saved(title: String(localized: "Latest details loaded. Check them, then save again.")))
    }

    private func begin() {
        withMotion(Motion.leave) { problem = nil; fieldError = nil; conflict = false; saved = nil }
    }

    private func show(_ value: Saved) {
        withMotion(Motion.arrive) { saved = value }
        announce(value.title)
    }

    private func fail(_ value: Problem) {
        withMotion(Motion.arrive) { problem = value }
        announce(value.text)
    }

    private func announce(_ text: String) { UIAccessibility.post(notification: .announcement, argument: text) }
}

/// Change password, for Employees and Owners. The current password counts like a sign-in attempt. A change signs the
/// person out on every device, this phone included, and sign-in then says the password changed.
struct ChangePasswordSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var current = ""
    @State private var new = ""
    @State private var again = ""
    @State private var showPasswords = false
    @State private var working = false
    @State private var fieldError: FieldError?
    @State private var problem: Problem?
    @FocusState private var focus: Field?

    enum Field: Hashable { case current, new, again }
    struct FieldError: Equatable { let field: Field; let text: String }
    static let minimum = ForgotPasswordView.minimum

    var body: some View {
        let long = new.count >= Self.minimum, same = !again.isEmpty && again == new
        SheetScaffold(title: Text("Change password"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 16) {
                FieldBox(label: "Current password", errorText: error(.current)) {
                    secure($current, field: .current, content: .password, label: "Current password", id: "password.current")
                }
                FieldBox(label: "New password", errorText: error(.new)) {
                    secure($new, field: .new, content: .newPassword, label: "New password", id: "password.new")
                }
                FieldBox(label: "Confirm new password", errorText: error(.again)) {
                    secure($again, field: .again, content: .newPassword, label: "Confirm new password", id: "password.again")
                }
                VStack(alignment: .leading, spacing: 8) {
                    Requirement(met: long, text: Text("At least \(Self.minimum) characters"))
                    Requirement(met: same, text: Text("Both passwords match"))
                }
                Button { showPasswords.toggle() } label: {
                    HStack(spacing: 8) { Icon(showPasswords ? "eyeSlash" : "eye", size: 18); Text(showPasswords ? "Hide passwords" : "Show passwords") }
                    .frame(minHeight: NV.target).contentShape(Rectangle()) // The whole row is the target, not just the words.
                        .frame(minHeight: NV.target).contentShape(Rectangle())
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .accessibilityIdentifier("password.show")
                if let problem { ProblemNote(problem: problem).dropIn() }
            }
            .card(padding: 18)
        } action: {
            Button { Task { await change() } } label: {
                CommandLabel(phase: working ? .busy : .idle) { Text("Change password") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: working))
            .disabled(working || current.isEmpty || !long || !same)
            .accessibilityIdentifier("password.submit")
            StillWorking(busy: working)
            Text("Setting a new password signs you out on every device.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).frame(maxWidth: .infinity).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .interactiveDismissDisabled(working)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.refused, trigger: fieldError?.field) { _, new in new != nil }
        .onAppear { focus = .current }
    }

    private func error(_ field: Field) -> String? { fieldError?.field == field ? fieldError?.text : nil }

    private func secure(_ text: Binding<String>, field: Field, content: UITextContentType, label: LocalizedStringKey, id: String) -> some View {
        Group { if showPasswords { TextField("", text: text) } else { SecureField("", text: text) } }
            .textContentType(content).textInputAutocapitalization(.never).autocorrectionDisabled()
            .focused($focus, equals: field).submitLabel(field == .again ? .done : .next)
            .onSubmit { if field == .current { focus = .new } else if field == .new { focus = .again } }
            .accessibilityLabel(Text(label)).accessibilityIdentifier(id)
            .tapsToFocus { focus = field }
    }

    private func change() async {
        focus = nil
        withMotion(Motion.leave) { problem = nil; fieldError = nil }
        working = true
        defer { working = false }
        switch await app.changePassword(current: current, new: new, confirmation: again) {
        case .success(.changed):
            current = ""; new = ""; again = "" // The app is on sign-in now, which says the password changed.
        case .success(.wrongPassword): field(.current, String(localized: "Your current password is incorrect."))
        case .success(.samePassword): field(.new, String(localized: "Choose a password different from your current one."))
        case .success(.mismatch): field(.again, String(localized: "The new passwords don’t match."))
        case .success(.policy(let reason)): field(.new, Self.policy(reason))
        case .success(.limited): fail(.refused(String(localized: "Too many attempts. Wait before trying again.")))
        case .success(.unknown): fail(.unconfirmed(String(localized: "We couldn’t confirm the change. Try again.")))
        case .failure(.offline): fail(.offline(String(localized: "You’re offline. Your password wasn’t changed.")))
        case .failure(.sessionEnded): break
        case .failure: fail(.unconfirmed(String(localized: "We couldn’t confirm the change. Try again.")))
        }
    }

    /// The web's words for each rule a new password breaks.
    static func policy(_ reason: String) -> String {
        switch reason {
        case "too_short": String(localized: "Use at least 15 characters.")
        case "too_long": String(localized: "Use no more than 1,024 characters.")
        case "common": String(localized: "This password is too common or predictable. Choose a different phrase.")
        case "breached": String(localized: "This password appears in a known breach. Choose a different phrase.")
        case "employee_id": String(localized: "Avoid your Employee ID or a predictable variation of it.")
        case "company_name": String(localized: "Avoid the company name or a predictable variation of it.")
        default: String(localized: "Check the password fields and try again.")
        }
    }

    private func field(_ field: Field, _ text: String) {
        withMotion(Motion.arrive) { fieldError = FieldError(field: field, text: text) }
        focus = field
        UIAccessibility.post(notification: .announcement, argument: text)
    }

    private func fail(_ value: Problem) {
        withMotion(Motion.arrive) { problem = value }
        UIAccessibility.post(notification: .announcement, argument: value.text)
    }
}

private extension View {
    /// A one-line field is shorter than its 48 pt box; a tap anywhere in the box puts the cursor in the field.
    func tapsToFocus(_ focus: @escaping () -> Void) -> some View {
        frame(maxWidth: .infinity, minHeight: NV.touch, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture(perform: focus)
    }
}
