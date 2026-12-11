import SwiftUI
import NevoraEmployeeKit

struct SignInView: View {
    let reason: SignedOutReason?
    @Environment(AppModel.self) private var app
    @Environment(SignupStore.self) private var signup
    @Environment(\.openURL) private var openURL
    /// Company hosting: the company this phone signs in to, and the address typed to find another.
    @State private var workplace: BackendOrigin?
    @State private var workplaceAddress = ""
    @State private var changingWorkplace = false
    @State private var trial = false
    @State private var employeeId = ""
    @State private var password = ""
    @State private var showPassword = false
    /// Remember me: on by default; off keeps nothing on this device (shared phones and iPads).
    @State private var remember = true
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var working = false
    @State private var message: Message?
    @State private var fieldError: Field?
    @FocusState private var focus: Field?
    @AccessibilityFocusState private var messageFocused: Bool
    @State private var refusals = 0
    @State private var forgot = false
    @State private var openedReset: PasswordResetLink?
    @State private var idHelp = false
    @State private var settingUp = false
    /// The invitation link that opened the app, handed to the setup sheet.
    @State private var invited: InvitationLink?
    @Environment(LinkInbox.self) private var inbox
    @State private var replacing: Replacement?
    @State private var reading: LegalDocument.Slug?

    /// A temporary password to replace: who, and the one-time code the server issued for it.
    struct Replacement: Identifiable { let employeeId: String; let code: String; var id: String { code } }

    enum Field: Hashable { case workplace, id, password }

    /// What happened (the title), then what to do (the detail), and at most one way on.
    struct Message: Equatable {
        let text: LocalizedStringKey
        var detail: LocalizedStringKey? = nil
        let tone: StatusChip.Tone
        var webPath: String?
        var webLabel: LocalizedStringKey?
        static func == (a: Message, b: Message) -> Bool { a.webPath == b.webPath && "\(a.text)" == "\(b.text)" && "\(String(describing: a.detail))" == "\(String(describing: b.detail))" }
    }

    @State private var headerHeight: CGFloat = 0
    private static let submitAnchor = "signIn.submitAnchor"

    var body: some View {
        GeometryReader { outer in
            let top = outer.safeAreaInsets.top
            ScrollViewReader { reader in
            ScrollView {
                VStack(spacing: 0) {
                    header(top: top)
                    form
                        .card(padding: 22)
                        .padding(.horizontal, NV.Space.gutter)
                        .offset(y: -40)
                        .padding(.bottom, -24)
                    // Room under the card: its soft shadow reaches about 26 pt below it (radius 14, 12 down), and the
                    // first link's 44 pt target starts past it, so the shadow never sits behind the words.
                    links.padding(.top, 18)
                }
            }
            .ignoresSafeArea(edges: .top)
            .heroStatusBand(heroHeight: headerHeight, top: top)
            // With the password field in use, keep Sign in above the keyboard on small phones (defect E-35).
            .onChange(of: focus) { _, field in
                guard field == .password else { return }
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(350)) // After the keyboard has risen.
                    withMotion(Motion.settle) { reader.scrollTo(Self.submitAnchor, anchor: .bottom) }
                }
            }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .disabled(working)
        .feedback(.refused, trigger: refusals)
        .motion(Motion.arrive, value: message?.webPath ?? message.map { "\($0.text)" })
        .background(NV.Color.canvas.ignoresSafeArea())
        .onAppear {
            // Requests that were waiting on this phone stay for the same person and go out once they sign in again.
            let unsent = app.unsentOnPhone
            if reason == .sessionEnded {
                let detail: LocalizedStringKey = switch unsent {
                case 0: "Sign in again to continue."
                case 1: "Sign in again to send the request waiting on this phone."
                default: "Sign in again to send the \(unsent) requests waiting on this phone."
                }
                message = Message(text: "You’re signed out", detail: detail, tone: .wait); messageFocused = true
            }
            if reason == .passwordChanged {
                // The same words as the end of Forgot password, so a changed password always reads one way.
                let detail: LocalizedStringKey = switch unsent {
                case 0: "You’re signed out on every device. Sign in with your new password."
                case 1: "You’re signed out on every device. Sign in with your new password to send the request waiting on this phone."
                default: "You’re signed out on every device. Sign in with your new password to send the \(unsent) requests waiting on this phone."
                }
                message = Message(text: "Password changed", detail: detail, tone: .done)
                messageFocused = true
            }
            if case .accountDeletion(let request) = reason {
                message = Message(text: "Account deletion requested", detail: "You’re signed out on every device. We finish within 30 days. Reference \(request.reference)", tone: .done)
                messageFocused = true
            }
            if case .companyClosed(let reference, let deletion) = reason {
                message = deletion.map { Message(text: "Company closed", detail: "Everyone is signed out. Closure reference \(reference). Your account deletion reference \($0).", tone: .done) }
                    ?? Message(text: "Company closed", detail: "Everyone is signed out. Closure reference \(reference).", tone: .done)
                messageFocused = true
            }
        }
        .sheet(isPresented: $forgot, onDismiss: {
            openedReset = nil
            if workplace != app.client.workplace {
                employeeId = ""
                password = ""
                changingWorkplace = false
                pickUpSignup()
            }
            routeAccountLink()
        }) { ForgotPasswordView(employeeId: employeeId, openedReset: openedReset) }
        .sheet(isPresented: $idHelp, onDismiss: routeAccountLink) { EmployeeIDHelpView() }
        .sheet(isPresented: $settingUp, onDismiss: {
            workplace = app.client.workplace
            invited = nil
            routeAccountLink()
        }) { SetUpAccountView(invitation: invited) }
        .onChange(of: inbox.account, initial: true) { _, _ in routeAccountLink() }
        .onChange(of: working) { _, busy in if !busy { routeAccountLink() } }
        .sheet(item: $replacing, onDismiss: routeAccountLink) { replacement in
            ReplacePasswordView(employeeId: replacement.employeeId, code: replacement.code) { signedIn in
                password = ""
                if !signedIn {
                    show(Message(text: "Your password is set", detail: "Sign in with your new password.", tone: .done))
                    focus = .password
                }
            }
        }
        #if DEBUG
        // Open sign-up in UI tests when the trial row is hidden by the single-host fixture.
        .onAppear { if ProcessInfo.processInfo.arguments.contains("-nevora-open-trial") { trial = true } }
        #endif
        .fullScreenCover(isPresented: $trial, onDismiss: {
            pickUpSignup()
            routeAccountLink()
        }) { SignupView() }
        .onAppear(perform: pickUpSignup)
    }

    private func routeAccountLink() {
        guard let link = inbox.account, !working, !trial, !settingUp, !idHelp, replacing == nil, reading == nil else { return }
        if forgot {
            if case .resetPassword(let reset) = link {
                inbox.account = nil
                openedReset = reset
            }
            return
        }
        switch link {
        case .invitation(let invitation):
            inbox.account = nil
            invited = invitation
            settingUp = true
        case .verifySignup:
            // The cover consumes the link itself, including when it was already open.
            trial = true
        case .resetPassword(let reset):
            inbox.account = nil
            openedReset = reset
            forgot = true
        }
    }

    /// The chosen workplace, and after a signup whose sign-in didn't finish, the new Owner's ID.
    private func pickUpSignup() {
        workplace = app.client.workplace
        remember = app.remembersSignIn
        if signup.progress.step == .signIn, let id = signup.progress.ownerId {
            employeeId = id
            focus = .password
            message = Message(text: "Your company is ready", detail: "Sign in with your new password.", tone: .done)
        } else if employeeId.isEmpty, !needsWorkplace, let kept = app.rememberedId(for: workplace) {
            employeeId = kept
        }
    }

    private var needsWorkplace: Bool { app.client.usesWorkplaces && (workplace == nil || changingWorkplace) }

    @ViewBuilder private var workplaceField: some View {
        if app.client.usesWorkplaces {
            if let workplace, !changingWorkplace {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Workplace").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        Text(verbatim: Workplace.name(workplace)).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                    }
                    Spacer(minLength: 8)
                    Button("Change") { workplaceAddress = ""; changingWorkplace = true; focus = .workplace }
                        .font(NV.Font.bodySmallStrong).frame(minHeight: NV.target)
                        .accessibilityLabel(Text("Change workplace"))
                        .accessibilityIdentifier("signIn.changeWorkplace")
                }
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("signIn.workplace")
            } else {
                FieldBox(label: "Workplace address", error: fieldError == .workplace ? "Enter your workplace address" : nil) {
                    TextField("", text: $workplaceAddress)
                        .textContentType(.organizationName)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.next)
                        .focused($focus, equals: .workplace)
                        .onSubmit { focus = .id }
                        .accessibilityLabel(Text("Workplace address"))
                        .accessibilityHint(fieldError == .workplace ? Text("Enter your workplace address") : Text(verbatim: ""))
                        .accessibilityIdentifier("signIn.workplaceAddress")
                }
            }
        }
    }

    private func header(top: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Wordmark(color: .white, width: 120)
                .padding(.bottom, 14)
            Text("Sign in").font(NV.Font.display).foregroundStyle(.white).accessibilityAddTraits(.isHeader)
            Text("See your schedule, recorded hours and time off.").font(NV.Font.body).foregroundStyle(NV.Color.onBand)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 22).padding(.top, top + 28).padding(.bottom, 64)
        .background(HeroBackground())
        .background(alignment: .top) { NV.Color.Band.top.frame(height: 800).offset(y: -800) }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight = $0 }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let message {
                MessageBanner(message: message, open: { path in openWeb(path) })
                    .accessibilityFocused($messageFocused)
                    .dropIn()
            }
            workplaceField
            FieldBox(label: "Employee ID", error: fieldError == .id ? "Enter your Employee ID" : nil) {
                TextField("", text: $employeeId)
                    .textContentType(.username)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($focus, equals: .id)
                    .onSubmit { focus = .password }
                    .accessibilityLabel(Text("Employee ID"))
                    .accessibilityHint(fieldError == .id ? Text("Enter your Employee ID") : Text(verbatim: ""))
                    .accessibilityIdentifier("signIn.employeeId")
            }
            // Help sits with the field it's about, on the right like Forgot password (Jose, Dec 9, 2026).
            fieldLink("Forgot ID?", id: "signIn.idHelp") { idHelp = true }
            FieldBox(label: "Password", error: fieldError == .password ? "Enter your password" : nil) {
                HStack(spacing: 8) {
                    Group {
                        if showPassword { TextField("", text: $password) } else { SecureField("", text: $password) }
                    }
                    .textContentType(.password)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .focused($focus, equals: .password)
                    .onSubmit(submit)
                    .accessibilityLabel(Text("Password"))
                    .accessibilityHint(fieldError == .password ? Text("Enter your password") : Text(verbatim: ""))
                    .accessibilityIdentifier("signIn.password")
                    Button { showPassword.toggle() } label: {
                        Icon(showPassword ? "eyeSlash" : "eye", size: 20).foregroundStyle(NV.Color.grey)
                            .frame(width: NV.target, height: NV.target)
                    }
                    .accessibilityLabel(showPassword ? Text("Hide password") : Text("Show password"))
                }
            }
            fieldLink("Forgot password?", id: "signIn.forgot") { forgot = true }
            RememberSwitch(isOn: $remember)
                .onChange(of: remember) { _, on in app.setRemembersSignIn(on) }
            Button(action: submit) {
                CommandLabel(phase: working ? .busy : .idle, busyLabel: "Signing in") { Text("Sign in") }
            }
            .accessibilityValue(working ? Text("Signing in…") : Text(verbatim: ""))
            .buttonStyle(PrimaryButtonStyle(busy: working))
            .allowsHitTesting(!working)
            .accessibilityIdentifier("signIn.submit")
            .id(Self.submitAnchor)
        }
    }

    /// Ways in for people who can't sign in yet, then the Owner's separate trial, then Help and the policies, all
    /// readable before signing in.
    /// Forgot ID and Forgot password sit with their fields; under the button, setting up an invited account, then the
    /// Owner's separate trial, then Help and the policies, all readable before signing in.
    private var links: some View {
        VStack(spacing: 4) {
            wayIn("Set up your account", id: "signIn.setUp") { settingUp = true }
            if app.client.usesWorkplaces {
                wayIn(signup.isUnderway && signup.progress.step != .signIn ? "Continue setting up your company" : "Start a free trial",
                      id: "signIn.trial") { trial = true }
            }
            footer.padding(.top, 12)
        }
        .padding(.horizontal, 24).padding(.bottom, 32)
    }

    /// A text link whose touch area is the full 44 pt row, not just its words; the words wrap at large text.
    private func wayIn(_ title: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
        }
        .accessibilityIdentifier(id)
    }

    /// A small link under a field, on its right edge. Its touch area is a full 44 pt high and starts right at the
    /// field's bottom edge (never over it), so the words sit close to the field they help with.
    private func fieldLink(_ title: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .multilineTextAlignment(.trailing)
                .fixedSize(horizontal: false, vertical: true)
                .frame(minHeight: NV.target).contentShape(Rectangle())
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(.top, -16).padding(.bottom, -6)
        .accessibilityIdentifier(id)
    }

    /// One line with dots while it fits; stacked at accessibility sizes, so each link keeps whole words.
    @ViewBuilder private var footer: some View {
        Group {
            if typeSize.isAccessibilitySize {
                VStack(spacing: 0) { footerLinks(separated: false) }
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 2) { footerLinks(separated: true) }
                    VStack(spacing: 0) { footerLinks(separated: false) }
                }
            }
        }
        .sheet(item: $reading, onDismiss: routeAccountLink) { LegalSheet(slug: $0) }
    }

    @ViewBuilder private func footerLinks(separated: Bool) -> some View {
        footerLink("Help", slug: .support, id: "signIn.help")
        if separated { dot }
        footerLink("Privacy Policy", slug: .privacy, id: "signIn.privacy")
        if separated { dot }
        footerLink("Terms of Use", slug: .terms, id: "signIn.terms")
    }

    private var dot: some View { Text(verbatim: "·").foregroundStyle(NV.Color.greyOnFill).accessibilityHidden(true) }

    private func footerLink(_ title: LocalizedStringKey, slug: LegalDocument.Slug, id: String) -> some View {
        Button { reading = slug } label: {
            Text(title).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 6).frame(minHeight: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    private func submit() {
        let address = workplaceAddress.trimmingCharacters(in: .whitespaces)
        fieldError = needsWorkplace && address.isEmpty ? .workplace
            : employeeId.trimmingCharacters(in: .whitespaces).isEmpty ? .id : password.isEmpty ? .password : nil
        if let fieldError {
            focus = fieldError
            let words = switch fieldError {
            case .workplace: String(localized: "Enter your workplace address")
            case .id: String(localized: "Enter your Employee ID")
            case .password: String(localized: "Enter your password")
            }
            UIAccessibility.post(notification: .announcement, argument: words)
            return
        }
        working = true
        message = nil
        focus = nil
        Task {
            if needsWorkplace {
                guard await findWorkplace(address) else { working = false; return }
            }
            let outcome = await app.signIn(employeeId: employeeId, password: password)
            working = false
            switch outcome {
            case .signedIn:
                password = ""
                if signup.progress.step == .signIn { signup.finish() }
            case .invalid: show(Message(text: "Employee ID or password is incorrect.", tone: .stop))
            case .busy: show(Message(text: "Too many attempts", detail: "Try again in 15 minutes, or reset your password.", tone: .wait, webPath: "/forgot-access", webLabel: "Reset password"))
            case .deleting: show(Message(text: "This account is being deleted", detail: "It can’t sign in. For help, email support@thevelani.com with your reference.", tone: .stop))
            case .workspaceClosed: show(Message(text: "This company closed its NEVORA account", detail: "Signing in to it is no longer possible. If you work there, ask your employer about your schedule, hours and pay.", tone: .stop)) // Read by Owners too (Codex Build 9 verification, Dec 10, 2026).
            case .passwordSetupRequired(let code?):
                replacing = Replacement(employeeId: employeeId.trimmingCharacters(in: .whitespaces), code: code)
            case .passwordSetupRequired(nil):
                show(Message(text: "Your password needs to be set", detail: "Ask your Owner to send you an invitation, then use Set up your account below.", tone: .info))
            case .roleUnsupported: show(Message(text: "Managers use NEVORA on the web", detail: "This app is for owners and employees.", tone: .info, webPath: "/login", webLabel: "Open NEVORA on the web"))
            case nil: show(Message(text: "Sign-in didn’t go through", detail: "Check your connection and try again.", tone: .wait))
            }
        }
    }

    /// Finds the company by its address and remembers it. Says only whether it exists.
    private func findWorkplace(_ address: String) async -> Bool {
        do {
            switch try await app.client.findWorkplace(address) {
            case .found(let origin):
                app.client.setWorkplace(origin)
                workplace = origin
                changingWorkplace = false
                return true
            case .notFound:
                fieldError = .workplace
                show(Message(text: "We couldn’t find that workplace", detail: "Check the address with your Owner and try again.", tone: .stop))
            case .busy:
                show(Message(text: "Too many tries for now", detail: "Wait a minute, then try again.", tone: .wait))
            }
        } catch {
            show(Message(text: "Sign-in didn’t go through", detail: "Check your connection and try again.", tone: .wait))
        }
        return false
    }

    private func show(_ new: Message) {
        refusals += 1
        message = new
        messageFocused = true
        UIAccessibility.post(notification: .announcement, argument: nil)
    }

    private func openWeb(_ path: String) {
        if path == "/forgot-access" { forgot = true; return }
        openURL(app.client.webOrigin.endpoint(path))
    }
}

/// A sign-in message as the kit's note: the mark, what happened, what to do. No tint behind the words; a hairline
/// sets it apart from the fields below.
struct MessageBanner: View {
    let message: SignInView.Message
    var open: (String) -> Void
    var body: some View {
        let tone: Tone = switch message.tone { case .stop: .problem; case .wait: .warning; case .done: .success; case .info, .off: .info }
        VStack(alignment: .leading, spacing: 4) {
            Note(tone: tone, glyph: message.tone == .wait && message.webPath == nil && message.detail == nil ? "lock" : nil,
                 title: Text(message.text), detail: message.detail.map { Text($0) })
            if let path = message.webPath, let label = message.webLabel {
                // Reset password stays in the app (›); NEVORA on the web leaves it (the external arrow).
                let staysInApp = path == "/forgot-access"
                Button { open(path) } label: {
                    HStack(spacing: 5) { Text(label); Icon(staysInApp ? "caretRight" : "external", size: 13) }
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .frame(minHeight: NV.target)
                .padding(.leading, 48)
                .accessibilityHint(staysInApp ? Text("") : Text("Opens in Safari"))
            }
            Rectangle().fill(NV.Color.line).frame(height: 1).padding(.top, 8).accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Remember me, the same two-line teal switch as the Owner's Lead switch: the words, then what it keeps. The ID is kept
/// in the Keychain; the password never is. The whole row is the switch's target, at least 44 pt tall.
struct RememberSwitch: View {
    @Binding var isOn: Bool
    var body: some View {
        Toggle(isOn: $isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Remember me").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                Text("Keeps your ID on this device").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            .fixedSize(horizontal: false, vertical: true)
            // On the words, so the switch itself (what VoiceOver and touch measure) is at least 44 pt tall.
            .frame(minHeight: NV.target, alignment: .leading)
        }
        .tint(NV.Color.teal)
        .accessibilityIdentifier("signIn.remember")
    }
}

/// Labelled field: 48pt box, 14pt corners, grey edge, teal when focused, red with a message when invalid.
struct FieldBox<Content: View>: View {
    let label: LocalizedStringKey
    var error: LocalizedStringKey?
    /// An error already in the person's language (from a String(localized:) the screen chose).
    var errorText: String? = nil
    @ViewBuilder var content: Content
    @FocusState private var focused: Bool
    private var invalid: Bool { error != nil || errorText != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            content
                .focused($focused)
                .font(NV.Font.body)
                .foregroundStyle(NV.Color.ink)
                .padding(.leading, 14).padding(.trailing, 4)
                .frame(minHeight: NV.touch)
                // The field's own frame is one line of text (about 20 pt); a tap anywhere in the 48 pt box focuses it
                // (independent review audit, Dec 9, 2026). A button inside, such as Show password, keeps its own tap.
                // Once focused, the box's tap is off, so the field keeps its own press for the Paste menu and the cursor.
                .contentShape(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .gesture(TapGesture().onEnded { focused = true }, including: focused ? .subviews : .all)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                // Red for a problem, teal while typing (defect E-34), else the quiet edge.
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                    .strokeBorder(invalid ? NV.Color.red : focused ? NV.Color.teal : NV.Color.fieldEdge, lineWidth: invalid || focused ? 2 : 1))
                .motion(Motion.settle, value: focused)
            if let error {
                Text(error).font(NV.Font.meta).foregroundStyle(NV.Color.red)
                    .transition(.inPlace)
            } else if let errorText {
                Text(verbatim: errorText).font(NV.Font.meta).foregroundStyle(NV.Color.red).fixedSize(horizontal: false, vertical: true)
                    .transition(.inPlace)
            }
        }
    }
}

/// For someone with no Employee ID yet. The words match the web's access help (/access-help/id).
struct EmployeeIDHelpView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        SheetScaffold(title: Text("Find your Employee ID"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 12) {
                Text("You get your Employee ID when you set up your account. If you don’t have it, ask your manager or Owner.")
                Text("If you haven’t set up your account yet, use the invitation email from your Owner with Set up your account. Your ID appears when you finish.")
                if app.client.usesWorkplaces {
                    Text("Your employer also gives you the workplace address to enter above your Employee ID.")
                }
            }
            .font(NV.Font.body).foregroundStyle(NV.Color.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .card(padding: 18)
            Button("Got it") { dismiss() }
                .buttonStyle(PrimaryButtonStyle(busy: false))
                .accessibilityIdentifier("idHelp.done")
        }
        .mediumOrLarge()
        .presentationDragIndicator(.visible)
    }
}
