import SwiftUI
import UniformTypeIdentifiers
import NevoraEmployeeKit

/// Setting up an account from the Owner's invitation, all in the app: paste the emailed link, choose a password,
/// and sign in. The server checks the link and the password; the screen only says what it answered.
struct SetUpAccountView: View {
    /// Set when the setup email's link opened the app: the link is already in hand, so setup starts at the password.
    var invitation: InvitationLink? = nil
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var step: Step = .paste
    @State private var linkText = ""
    @State private var link: InvitationLink?
    @State private var password = ""
    @State private var working = false
    @State private var problem: String?
    @State private var employeeId: String?
    @FocusState private var linkFocused: Bool

    enum Step: Hashable { case paste, password, signIn }

    var body: some View {
        SheetScaffold(title: title, close: { dismiss() }) {
            Group {
                switch step {
                case .paste: paste.stepIn()
                case .password:
                    VStack(alignment: .leading, spacing: 16) {
                        if invitation != nil && link == invitation {
                            InsetNote(icon: "mail", title: Text("Your invitation is open"),
                                      detail: Text("Choose a password to finish setting up your account.")).card(padding: 0)
                                .accessibilityIdentifier("setup.fromEmail")
                        }
                        NewPasswordForm(password: $password, working: working, action: Text("Set password and sign in"), id: "setup") { Task { await activate() } }
                    }
                    .stepIn()
                case .signIn: signInNote.stepIn()
                }
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .motion(Motion.arrive, value: step)
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .interactiveDismissDisabled(working)
        .onChange(of: invitation, initial: true) { _, invitation in
            guard let invitation, !working else { return }
            problem = nil; link = invitation; linkText = ""; step = .password
        }
    }

    private var title: Text {
        switch step {
        case .paste: Text("Set up your account")
        case .password: Text("Choose a password")
        case .signIn: Text("Your account is ready")
        }
    }

    private var paste: some View {
        VStack(alignment: .leading, spacing: 16) {
            InsetNote(icon: "mail", title: Text("Your Owner sends the invitation by email."),
                      detail: Text("It works for a limited time. If it expired, ask your Owner to send a new one.")).card(padding: 0)
            VStack(alignment: .leading, spacing: 14) {
                Text("In the email, press and hold the link, choose Copy Link, then come back and paste it here.")
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                PasteLinkButton(identifier: "setup.paste") { texts in Task { await pasted(texts) } }
                FieldBox(label: "Or paste the link here") {
                    TextField("", text: $linkText, axis: .vertical).lineLimit(1...3).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($linkFocused).submitLabel(.next).onSubmit { use(linkText) }
                        .accessibilityLabel(Text("Invitation link")).accessibilityIdentifier("setup.link")
                }
                Button { use(linkText) } label: { Text("Continue") }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(linkText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .accessibilityIdentifier("setup.continue")
            }
            .card(padding: 18)
        }
    }

    private var signInNote: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let employeeId {
                Text("Your Employee ID").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.grey)
                Text(verbatim: employeeId).font(NV.Font.title).foregroundStyle(NV.Color.ink).textSelection(.enabled)
                    .accessibilityIdentifier("setup.employeeId")
            }
            Text("Your password is set. Sign in with your Employee ID and the password you chose.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            Button("Go to sign in") { dismiss() }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("setup.toSignIn")
        }
        .card(padding: 18)
    }

    @MainActor private func pasted(_ texts: [String]) async {
        guard let text = texts.first(where: { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) else {
            return show(String(localized: "That isn’t the invitation link. Copy the link from the email and try again."))
        }
        use(text)
    }

    private func use(_ text: String) {
        guard let found = InvitationLink(text) else { return show(String(localized: "That isn’t the invitation link. Copy the link from the email and try again.")) }
        problem = nil; link = found; linkText = ""; step = .password
    }

    private func activate() async {
        guard let link, password.count >= NewPasswordForm.minimum else { return }
        problem = nil; working = true
        defer { working = false }
        var outcome: ActivationOutcome?
        for attempt in 0..<3 {
            do {
                outcome = try await app.client.activate(link, password: password)
                if outcome != .unknown { break }
            } catch APIError.offline {
                outcome = nil
            } catch {
                outcome = .unavailable
                break
            }
            if attempt < 2 { try? await Task.sleep(for: .milliseconds(500 * (attempt + 1))) }
        }
        switch outcome {
        case .activated(let id)?:
            employeeId = id
            let signedIn = await app.signIn(employeeId: id, password: password)
            password = ""
            if case .signedIn? = signedIn { dismiss() } else { step = .signIn }
        case .invalid(let reason?)? where reason == "too_short":
            show(String(localized: "Use at least \(NewPasswordForm.minimum) characters."))
        case .invalid(let reason?)? where reason == "too_long":
            show(String(localized: "That password is too long. Use a shorter one."))
        case .invalid?:
            self.link = nil; step = .paste
            show(String(localized: "This invitation expired, was canceled or was already used. Ask your Owner to send a new one. If you already set your password, sign in."))
        case .unknown?, .unavailable?:
            show(String(localized: "We couldn’t confirm your password. Try signing in with it before asking for a new invitation."))
        case nil:
            show(String(localized: "You’re offline. Your password wasn’t set."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// The first sign-in with a temporary password an Owner set on the web: the person chooses their own here, and the
/// app signs them in with it.
struct ReplacePasswordView: View {
    let employeeId: String
    let code: String
    /// Called after the new password is saved: true when the app signed in with it.
    let saved: (Bool) -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var working = false
    @State private var problem: String?
    @State private var expired = false

    var body: some View {
        SheetScaffold(title: Text("Choose your password"), close: { dismiss() }) {
            if expired {
                StatePanel(tone: .warning, title: Text("This step timed out"), message: Text("Close this and sign in with the temporary password again."))
                    .stepIn()
            } else {
                Text("You signed in with a temporary password. Choose your own to continue.")
                    .font(NV.Font.body).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    .transition(.inPlace)
                NewPasswordForm(password: $password, working: working, action: Text("Save and sign in"), id: "replace") { Task { await save() } }
                    .transition(.inPlace)
                if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
            }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: expired)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .interactiveDismissDisabled(working)
    }

    private func save() async {
        guard password.count >= NewPasswordForm.minimum else { return }
        problem = nil; working = true
        defer { working = false }
        do {
            switch try await app.client.resetPassword(code: code, password: password) {
            case .reset:
                let outcome = await app.signIn(employeeId: employeeId, password: password)
                password = ""
                if case .signedIn? = outcome { saved(true) } else { saved(false) }
                dismiss()
            case .invalid(let reason?) where reason == "too_short":
                show(String(localized: "Use at least \(NewPasswordForm.minimum) characters."))
            case .invalid(let reason?) where reason == "too_long":
                show(String(localized: "That password is too long. Use a shorter one."))
            case .invalid:
                expired = true
            case .unavailable:
                show(String(localized: "We couldn’t confirm the change. Try signing in with your new password."))
            }
        } catch APIError.offline {
            show(String(localized: "You’re offline. Your password wasn’t changed."))
        } catch {
            show(String(localized: "We couldn’t confirm the change. Try signing in with your new password."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// A new password typed twice, with the rules ticking over as they're met.
struct NewPasswordForm: View {
    @Binding var password: String
    let working: Bool
    let action: Text
    let id: String
    let submit: () -> Void
    @State private var again = ""
    @State private var showPassword = false
    @FocusState private var focus: Field?
    static let minimum = 15

    enum Field: Hashable { case password, again }

    var body: some View {
        let long = password.count >= Self.minimum, same = !again.isEmpty && again == password
        VStack(alignment: .leading, spacing: 16) {
            FieldBox(label: "New password") { secure($password, field: .password).onSubmit { focus = .again } }
            FieldBox(label: "Type it again") { secure($again, field: .again).onSubmit { if long && same { submit() } } }
            VStack(alignment: .leading, spacing: 8) {
                Requirement(met: long, text: Text("At least \(Self.minimum) characters"))
                Requirement(met: same, text: Text("Both passwords match"))
            }
            Button { showPassword.toggle() } label: {
                HStack(spacing: 8) { Icon(showPassword ? "eyeSlash" : "eye", size: 18); Text(showPassword ? "Hide passwords" : "Show passwords") }
                    .frame(minHeight: NV.target).contentShape(Rectangle()) // The whole row is the target, not just the words.
            }
            .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).frame(minHeight: NV.target)
            Button(action: submit) { CommandLabel(phase: working ? .busy : .idle) { action } }
                .buttonStyle(PrimaryButtonStyle(busy: working))
                .disabled(working || !long || !same)
                .accessibilityIdentifier("\(id).submit")
            StillWorking(busy: working)
        }
        .card(padding: 18)
        .onAppear { focus = .password }
    }

    private func secure(_ text: Binding<String>, field: Field) -> some View {
        Group { if showPassword { TextField("", text: text) } else { SecureField("", text: text) } }
            .textContentType(.newPassword).textInputAutocapitalization(.never).autocorrectionDisabled()
            .focused($focus, equals: field).submitLabel(field == .password ? .next : .done)
            .accessibilityLabel(field == .password ? Text("New password") : Text("Type it again"))
            .accessibilityIdentifier("\(id).\(field == .password ? "password" : "again")")
    }
}
