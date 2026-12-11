import SwiftUI
import UniformTypeIdentifiers
import NevoraEmployeeKit

/// Forgot password, in the app: ask for the email, paste the link from it, set a new password. The server answers the
/// first step the same way whether or not the details match, so this page never says whether an account exists.
struct ForgotPasswordView: View {
    var employeeId: String = ""
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var step: Step = .ask
    @State private var id = ""
    @State private var email = ""
    @State private var link = ""
    @State private var code: String?
    @State private var password = ""
    @State private var again = ""
    @State private var showPassword = false
    @State private var working = false
    @State private var problem: String?
    /// An email went out from this sheet. Someone who arrives with a link they already have sees how to paste it, not a
    /// note that one was just sent (Codex review, Dec 11, 2026).
    @State private var sent = false
    @FocusState private var focus: Field?

    enum Step: Hashable { case ask, paste, password, done }
    enum Field: Hashable { case id, email, link, password, again }
    static let minimum = 15

    var body: some View {
        SheetScaffold(title: title, close: { dismiss() }) {
            Group {
                switch step {
                case .ask: ask.stepIn()
                case .paste: paste.stepIn()
                case .password: newPassword.stepIn()
                case .done:
                    SentPanel(title: "Password changed", detail: "You’re signed out on every device. Sign in with your new password.") { dismiss() }
                        .stepIn()
                }
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .motion(Motion.arrive, value: step)
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .interactiveDismissDisabled(working)
        .onAppear { if id.isEmpty { id = employeeId } }
    }

    private var title: Text {
        switch step {
        case .ask: Text("Reset your password")
        case .paste: sent ? Text("Check your email") : Text("Paste your reset link")
        case .password: Text("New password")
        case .done: Text(verbatim: "")
        }
    }

    // MARK: Step 1

    private var ask: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Enter your Employee ID and the email on your account. We’ll send you a link to reset your password.")
                .font(NV.Font.body).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 16) {
                FieldBox(label: "Employee ID") {
                    TextField("", text: $id).textContentType(.username).textInputAutocapitalization(.characters).autocorrectionDisabled()
                        .submitLabel(.next).focused($focus, equals: .id).onSubmit { focus = .email }
                        .accessibilityLabel(Text("Employee ID")).accessibilityIdentifier("forgot.employeeId")
                }
                FieldBox(label: "Email") {
                    TextField("", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                        .autocorrectionDisabled().submitLabel(.send).focused($focus, equals: .email).onSubmit { Task { await requestLink() } }
                        .accessibilityLabel(Text("Email")).accessibilityIdentifier("forgot.email")
                }
                Button { Task { await requestLink() } } label: {
                    CommandLabel(phase: working ? .busy : .idle) { Text("Email me a link") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: working))
                .disabled(working)
                .accessibilityIdentifier("forgot.send")
                StillWorking(busy: working)
            }
            .card(padding: 18)
            // The whole 44 pt row is the target, not just the words.
            Button { problem = nil; sent = false; step = .paste } label: {
                Text("I already have a link").foregroundStyle(NV.Color.teal)
                    .padding(.horizontal, 12).frame(minHeight: NV.target).contentShape(Rectangle())
            }
            .font(NV.Font.bodySmallStrong)
            .accessibilityIdentifier("forgot.haveLink")
            .frame(maxWidth: .infinity)
            Text("Can’t use that email? Ask your manager or Owner to reset your password.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
    }

    private func requestLink() async {
        let trimmedId = id.trimmingCharacters(in: .whitespaces), trimmedEmail = email.trimmingCharacters(in: .whitespaces)
        guard !trimmedId.isEmpty else { focus = .id; return show(String(localized: "Enter your Employee ID.")) }
        guard trimmedEmail.contains("@"), trimmedEmail.contains(".") else { focus = .email; return show(String(localized: "Enter the email on your account.")) }
        problem = nil; focus = nil; working = true
        defer { working = false }
        do {
            try await app.client.requestRecovery(employeeId: trimmedId, email: trimmedEmail)
            sent = true
            step = .paste
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Check your email"))
        } catch APIError.offline {
            show(String(localized: "You’re offline. Connect, then try again."))
        } catch {
            show(String(localized: "We couldn’t send the email. Try again in a moment."))
        }
    }

    // MARK: Step 2

    private var paste: some View {
        VStack(alignment: .leading, spacing: 16) {
            if sent {
                InsetNote(icon: "mail", title: Text("If the details match an active account, we’ve sent a link."),
                          detail: Text("The link works for 15 minutes. Check your spam folder too.")).card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("forgot.sent")
            } else {
                InsetNote(icon: "mail", title: Text("Use the link from your reset email."),
                          detail: Text("A link works for 15 minutes after it was sent. If yours is older, ask for a new one below.")).card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("forgot.haveLinkNote")
            }
            VStack(alignment: .leading, spacing: 14) {
                Text("In the email, press and hold the link, choose Copy Link, then come back and paste it here.")
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                PasteLinkButton(identifier: "forgot.paste") { texts in Task { await pasted(texts) } }
                FieldBox(label: "Or paste the link here") {
                    TextField("", text: $link, axis: .vertical).lineLimit(1...3).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focus, equals: .link).submitLabel(.next).onSubmit { useLink(link) }
                        .accessibilityLabel(Text("Reset link")).accessibilityIdentifier("forgot.link")
                }
                // Always on: an empty or wrong paste says what to do, rather than a greyed button that says nothing.
                Button { useLink(link) } label: { Text("Continue") }
                    .buttonStyle(PrimaryButtonStyle())
                    .accessibilityIdentifier("forgot.continue")
            }
            .card(padding: 18)
            Button { problem = nil; step = .ask } label: {
                Group { if sent { Text("Send another email") } else { Text("Email me a new link") } }
                    .foregroundStyle(NV.Color.teal)
                    .padding(.horizontal, 12).frame(minHeight: NV.target).contentShape(Rectangle())
            }
            .font(NV.Font.bodySmallStrong)
            .accessibilityIdentifier("forgot.another")
            .frame(maxWidth: .infinity)
        }
    }

    @MainActor private func pasted(_ texts: [String]) async {
        guard let text = texts.first(where: { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) else {
            return show(String(localized: "That isn’t the reset link. Copy the link from the email and try again."))
        }
        useLink(text)
    }

    private func useLink(_ text: String) {
        guard let found = Self.code(in: text) else { return show(String(localized: "That isn’t the reset link. Copy the link from the email and try again.")) }
        problem = nil; code = found; link = ""; step = .password; focus = .password
    }

    /// The proof from "…/reset-access#proof=<code>", or a bare code. Syntax only, like the web page; the server decides.
    static func code(in text: String) -> String? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let candidate = trimmed.range(of: "#proof=").map { String(trimmed[$0.upperBound...]) } ?? trimmed
        let token = candidate.components(separatedBy: CharacterSet(charactersIn: "& \n")).first ?? ""
        let bare = token.range(of: #"^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$"#, options: .regularExpression) != nil
        let envelope = token.count <= 4096 && token.range(of: #"^nw1_v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{1,3000}\.[A-Za-z0-9_-]{22}$"#, options: .regularExpression) != nil
        return bare || envelope ? token : nil
    }

    // MARK: Step 3

    private var newPassword: some View {
        let long = password.count >= Self.minimum, same = !again.isEmpty && again == password
        return VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 16) {
                FieldBox(label: "New password") { secure($password, field: .password, id: "forgot.password").onSubmit { focus = .again } }
                FieldBox(label: "Type it again") { secure($again, field: .again, id: "forgot.again").onSubmit { Task { await reset() } } }
                VStack(alignment: .leading, spacing: 8) {
                    Requirement(met: long, text: Text("At least \(Self.minimum) characters"))
                    Requirement(met: same, text: Text("Both passwords match"))
                }
                Button { showPassword.toggle() } label: {
                    HStack(spacing: 8) { Icon(showPassword ? "eyeSlash" : "eye", size: 18); Text(showPassword ? "Hide passwords" : "Show passwords") }
                    .frame(minHeight: NV.target).contentShape(Rectangle()) // The whole row is the target, not just the words.
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).frame(minHeight: NV.target)
                Button { Task { await reset() } } label: {
                    CommandLabel(phase: working ? .busy : .idle) { Text("Set new password") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: working))
                .disabled(working || !long || !same)
                .accessibilityIdentifier("forgot.reset")
                StillWorking(busy: working)
            }
            .card(padding: 18)
            Text("Setting a new password signs you out on every device.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .frame(maxWidth: .infinity).multilineTextAlignment(.center)
        }
    }

    private func secure(_ text: Binding<String>, field: Field, id: String) -> some View {
        Group { if showPassword { TextField("", text: text) } else { SecureField("", text: text) } }
            .textContentType(.newPassword).textInputAutocapitalization(.never).autocorrectionDisabled()
            .focused($focus, equals: field).submitLabel(field == .password ? .next : .done)
            .accessibilityIdentifier(id)
    }

    private func reset() async {
        guard let code, password.count >= Self.minimum, password == again else { return }
        problem = nil; focus = nil; working = true
        defer { working = false }
        do {
            switch try await app.client.resetPassword(code: code, password: password) {
            case .reset:
                password = ""; again = ""
                step = .done
            case .invalid(let reason?) where reason == "too_short":
                show(String(localized: "Use at least \(Self.minimum) characters."))
            case .invalid(let reason?) where reason == "too_long":
                show(String(localized: "That password is too long. Use a shorter one."))
            case .invalid:
                self.code = nil; sent = false; step = .paste
                show(String(localized: "This link expired, was already used, or can’t be checked. Ask for a new email."))
            case .unavailable:
                show(String(localized: "We couldn’t confirm the change. Try signing in with your new password before asking for another link."))
            }
        } catch APIError.offline {
            show(String(localized: "You’re offline. Your password wasn’t changed."))
        } catch {
            show(String(localized: "We couldn’t confirm the change. Try signing in with your new password before asking for another link."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// A password rule that ticks over to green as soon as it's met.
struct Requirement: View {
    let met: Bool
    let text: Text
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        HStack(spacing: 8) {
            ZStack {
                Circle().fill(met ? NV.Color.greenFill : NV.Color.quiet).frame(width: 18, height: 18)
                if met { Icon("check", size: 11).foregroundStyle(.white).transition(reduceMotion ? .opacity : .scale(scale: 0.3).combined(with: .opacity)) }
            }
            text.font(NV.Font.bodySmall).foregroundStyle(met ? NV.Color.ink : NV.Color.grey)
        }
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.3, dampingFraction: 0.6), value: met)
        .feedback(.selection, trigger: met) { _, now in now }
        .accessibilityElement(children: .combine)
        .accessibilityValue(Text(met ? "Done" : "Not yet"))
    }
}

/// Delete my account (App Store Review Guideline 5.1.1(v)): what happens, the password again, and one confirmation.
/// The server saves the request, ends every session and returns a reference; the app then shows sign-in with it.
struct DeleteAccountView: View {
    /// The signed-in person's ID, Employee or Owner. The server applies the role rules: the only Owner first makes
    /// someone else Owner or closes the company (SoleOwnerExit).
    let employeeId: String
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var status: Loadable<DeletionStatus> = .idle
    @State private var password = ""
    @State private var showPassword = false
    @State private var confirming = false
    @State private var working = false
    @State private var problem: String?
    /// An Owner's company: whether they are its only Owner, and a closure waiting for its date (Phase 0B).
    @State private var company: WorkspaceClosureStatus?
    @State private var done: String?
    @State private var managing = false
    @FocusState private var focused: Bool

    private var timeZone: String { app.owner?.profile.timeZone ?? TimeZone.current.identifier }

    var body: some View {
        SheetScaffold(title: Text("Delete my account"), close: { dismiss() }) {
            if let done { InsetNote(icon: "checkCircle", tone: .success, title: Text(verbatim: done)).card(padding: 0).dropIn() }
            if let status = status.value {
                if let open = status.request {
                    InsetNote(icon: "check", tone: .success, title: Text("Account deletion requested"),
                              detail: Text("We finish within 30 days. Quote reference \(open.reference) when you email support@thevelani.com.")).card(padding: 0)
                } else if !status.enabled {
                    // Only while the policy pages aren't published, which an App Store build can't ship without.
                    support
                } else if let company, let scheduled = company.closure {
                    ScheduledClosureCard(company: company.company, closure: scheduled, timeZone: timeZone, reload: load) {
                        show(done: String(localized: "\(company.company) stays open."))
                    }
                } else if let company, company.onlyOwner {
                    SoleOwnerExit(status: company, timeZone: timeZone, reload: load) { name in
                        show(done: String(localized: "\(name) is now an Owner. You can delete your account."))
                    }
                } else {
                    explanation
                    if company?.billing?.source == .apple { appStore }
                    form
                }
            } else if status.error != nil {
                StatePanel(tone: .warning, title: Text("This page didn’t load."), actionTitle: "Try again") { await load() }
            } else {
                ProgressView().tint(NV.Color.teal).frame(maxWidth: .infinity).padding(.vertical, 40)
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .task { await load() }
        .interactiveDismissDisabled(working)
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .feedback(.weighty, trigger: confirming) { _, now in now }
        .confirmation(Text("Delete your NEVORA account?"), isPresented: $confirming) {
            Button("Delete my account", role: .destructive) { Task { await delete() } }
            Button("Keep my account", role: .cancel) {}
        } message: {
            Text("You’ll be signed out on every device and can’t sign in again.")
        }
    }

    private var explanation: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("What happens"))
            point("signOut", Text("You’re signed out on every device right away, and you can’t sign in again."))
            RowDivider(inset: NV.Space.inset + 48)
            point("trash", Text("We delete your account and the information linked to it, such as your profile and sign-in details."))
            RowDivider(inset: NV.Space.inset + 48)
            point("lock", Text("Some attendance and pay records may have to be kept for your employer’s legal obligations."))
            RowDivider(inset: NV.Space.inset + 48)
            RowDivider(inset: NV.Space.inset + 48)
            point("clock", Text("We finish within 30 days. If we have your email, we tell you when it’s done."))
            RowDivider(inset: NV.Space.inset + 48)
            // An Owner reaches this only while another Owner stays (SoleOwnerExit handles the only Owner).
            if app.owner != nil { point("briefcase", Text("Your company stays open, and its other Owners keep running it.")) }
            else { point("briefcase", Text("It doesn’t end your job. Talk to your manager about that.")) }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
    }

    /// Apple bills an App Store subscription to whoever bought it, and NEVORA can't cancel it, so an Owner hears that
    /// before deleting (Apple's account-deletion guidance). Same words and button as closing the company.
    private var appStore: some View {
        VStack(alignment: .leading, spacing: 12) {
            Note(tone: .warning, title: Text("Cancel your App Store subscription"),
                 detail: Text("If you subscribed with your Apple Account, deleting your account doesn’t stop it. Cancel it here or in iPhone Settings, under your name, then Subscriptions."))
            Button { managing = true } label: { Text("Manage subscription") }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("delete.manageSubscription")
        }
        .card(padding: 18)
        .manageSubscriptionsSheet(isPresented: $managing)
    }

    private func point(_ icon: String, _ text: Text) -> some View {
        HStack(alignment: .top, spacing: 14) {
            RowGlyph(name: icon)
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 16) {
            FieldBox(label: "Enter your password to confirm") {
                HStack(spacing: 8) {
                    Group { if showPassword { TextField("", text: $password) } else { SecureField("", text: $password) } }
                        .textContentType(.password).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focused).submitLabel(.done)
                        .accessibilityLabel(Text("Password")).accessibilityIdentifier("delete.password")
                    Button { showPassword.toggle() } label: {
                        Icon(showPassword ? "eyeSlash" : "eye", size: 20).foregroundStyle(NV.Color.grey).frame(width: NV.target, height: NV.target)
                    }
                    .accessibilityLabel(Text("Show password")).accessibilityValue(Text(showPassword ? "Shown" : "Hidden"))
                }
            }
            Button { focused = false; problem = nil; confirming = true } label: {
                CommandLabel(phase: working ? .busy : .idle, tint: .white) { Text("Delete my account") }
            }
            .buttonStyle(DangerButtonStyle(busy: working))
            .disabled(working || password.isEmpty)
            .accessibilityIdentifier("delete.submit")
            StillWorking(busy: working)
        }
        .card(padding: 18)
    }

    private var support: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Email support to delete your account. Send it from the email on your account, or include your Employee ID (\(employeeId)).")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            Button { if let url = URL(string: "mailto:support@thevelani.com?subject=Delete%20my%20NEVORA%20account") { openURL(url) } } label: {
                HStack(spacing: 8) { Icon("mail", size: 18); Text(verbatim: "support@thevelani.com") }
            }
            .buttonStyle(SecondaryButtonStyle())
        }
        .card(padding: 18)
    }

    private func load() async {
        status = .loading(previous: status.value)
        do {
            let deletion = try await app.client.deletionStatus()
            // Owners also need their company's facts: the only Owner chooses what happens to it first.
            company = app.owner != nil && deletion.enabled && deletion.request == nil ? try await app.client.workspaceClosure() : nil
            status = .loaded(deletion)
        }
        catch let error as APIError { app.handle(error); status = .failed(error, previous: status.value) }
        catch { status = .failed(.unavailable, previous: status.value) }
    }

    private func show(done message: String) {
        withMotion(Motion.arrive) { done = message; problem = nil }
        UIAccessibility.post(notification: .announcement, argument: message)
    }

    private func delete() async {
        working = true
        defer { working = false }
        switch await app.deleteAccount(password: password) {
        case .received: password = "" // The app is now on sign-in with the reference.
        case .wrongPassword: show(String(localized: "That password isn’t right."))
        case .busy: show(String(localized: "Too many attempts. Try again in 15 minutes."))
        case .unavailable(let reason?) where reason == "LAST_OWNER":
            // Another Owner left meanwhile: show the two ways out.
            show(String(localized: "You’re now the only Owner. Choose what happens to your company first."))
            await load()
        case .unavailable: show(String(localized: "You can’t delete your account in the app right now. Email support@thevelani.com."))
        case .unknown: show(String(localized: "We couldn’t confirm your request. Try again: it won’t be sent twice."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// Filled red button for the one irreversible action. Same size and press as the primary button.
struct DangerButtonStyle: ButtonStyle {
    var busy = false
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration, busy: busy) }
    // The environment is read in the returned view (see PressableStyle).
    private struct Look: View {
        let configuration: Configuration
        let busy: Bool
        @Environment(\.isEnabled) private var enabled
        var body: some View {
        configuration.label
            .font(NV.Font.bodyStrong)
            .foregroundStyle(enabled || busy ? .white : NV.Color.disabledText)
            .padding(.vertical, 8) // As the primary button: room at large text, 48 pt at default sizes.
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .padding(.horizontal, 20)
            .background(NV.buttonShape.fill(enabled || busy ? NV.Color.redFill.opacity(configuration.isPressed || busy ? 0.85 : 1) : NV.Color.disabledFill))
            // Full width, so it darkens on press and never scales (defect E-31).
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
        }
    }
}
