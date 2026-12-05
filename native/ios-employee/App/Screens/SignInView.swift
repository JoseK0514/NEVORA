import SwiftUI
import NevoraEmployeeKit

struct SignInView: View {
    let reason: SignedOutReason?
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var employeeId = ""
    @State private var password = ""
    @State private var showPassword = false
    @State private var working = false
    @State private var message: Message?
    @State private var fieldError: Field?
    @FocusState private var focus: Field?
    @AccessibilityFocusState private var messageFocused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var refusals = 0
    @State private var forgot = false

    enum Field: Hashable { case id, password }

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

    var body: some View {
        GeometryReader { outer in
            let top = outer.safeAreaInsets.top
            ScrollView {
                VStack(spacing: 0) {
                    header(top: top)
                    form
                        .card(padding: 22)
                        .padding(.horizontal, NV.Space.gutter)
                        .offset(y: -40)
                        .padding(.bottom, -24)
                    links
                }
            }
            .ignoresSafeArea(edges: .top)
            .heroStatusBand(heroHeight: headerHeight, top: top)
        }
        .scrollDismissesKeyboard(.interactively)
        .disabled(working)
        .sensoryFeedback(.warning, trigger: refusals)
        .animation(reduceMotion ? .easeOut(duration: 0.15) : Motion.arrive, value: message?.webPath ?? message.map { "\($0.text)" })
        .background(NV.Color.canvas.ignoresSafeArea())
        .onAppear {
            if reason == .sessionEnded { message = Message(text: "You’re signed out", detail: "Sign in again to continue.", tone: .wait); messageFocused = true }
            if case .accountDeletion(let request) = reason {
                message = Message(text: "Account deletion requested", detail: "You’re signed out on every device. Reference \(request.reference)", tone: .done)
                messageFocused = true
            }
        }
        .sheet(isPresented: $forgot) { ForgotPasswordView(employeeId: employeeId) }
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
        .background(alignment: .top) { Color(hex: 0x0E7A74).frame(height: 800).offset(y: -800) }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight = $0 }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let message {
                MessageBanner(message: message, open: { path in openWeb(path) })
                    .accessibilityFocused($messageFocused)
                    .transition(reduceMotion ? .opacity : .asymmetric(insertion: .move(edge: .top).combined(with: .opacity), removal: .opacity))
            }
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
            Button(action: submit) {
                ZStack {
                    Text("Sign in").opacity(working ? 0 : 1)
                    if working { HStack(spacing: 10) { ProgressView().tint(.white); Text("Signing in…") }.transition(.opacity) }
                }
                .animation(.easeOut(duration: 0.15), value: working)
            }
            .buttonStyle(PrimaryButtonStyle(busy: working))
            .allowsHitTesting(!working)
            .accessibilityIdentifier("signIn.submit")
        }
    }

    private var links: some View {
        VStack(spacing: 4) {
            Button("Forgot password?") { forgot = true }
                .font(NV.Font.bodySmallStrong)
                .frame(minHeight: NV.target)
                .accessibilityIdentifier("signIn.forgot")
            Text("Managers use NEVORA on the web.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
        }
        .padding(.horizontal, 24).padding(.bottom, 32)
    }

    private func submit() {
        fieldError = employeeId.trimmingCharacters(in: .whitespaces).isEmpty ? .id : password.isEmpty ? .password : nil
        if let fieldError {
            focus = fieldError
            UIAccessibility.post(notification: .announcement, argument: fieldError == .id ? String(localized: "Enter your Employee ID") : String(localized: "Enter your password"))
            return
        }
        working = true
        message = nil
        focus = nil
        Task {
            let outcome = await app.signIn(employeeId: employeeId, password: password)
            working = false
            switch outcome {
            case .signedIn: password = ""
            case .invalid: show(Message(text: "Employee ID or password is incorrect.", tone: .stop))
            case .busy: show(Message(text: "Too many attempts", detail: "Try again in 15 minutes, or reset your password.", tone: .wait, webPath: "/forgot-access", webLabel: "Reset password"))
            case .deleting: show(Message(text: "This account is being deleted", detail: "It can’t sign in. For help, email support@thevelani.com with your reference.", tone: .stop))
            case .passwordSetupRequired: show(Message(text: "Set your password on the web first", detail: "Then sign in here.", tone: .info, webPath: "/login", webLabel: "Open NEVORA on the web"))
            case .roleUnsupported: show(Message(text: "Managers use NEVORA on the web", detail: "This app is for owners and employees.", tone: .info, webPath: "/login", webLabel: "Open NEVORA on the web"))
            case nil: show(Message(text: "Sign-in didn’t go through", detail: "Check your connection and try again.", tone: .wait))
            }
        }
    }

    private func show(_ new: Message) {
        refusals += 1
        message = new
        messageFocused = true
        UIAccessibility.post(notification: .announcement, argument: nil)
    }

    private func openWeb(_ path: String) {
        if path == "/forgot-access" { forgot = true; return }
        openURL(app.client.origin.endpoint(path))
    }
}

/// A sign-in message as the kit's note: the mark, what happened, what to do. No tint behind the words; a hairline
/// sets it apart from the fields below.
struct MessageBanner: View {
    let message: SignInView.Message
    var open: (String) -> Void
    var body: some View {
        let tone: Tone = switch message.tone { case .stop: .problem; case .wait: .warning; case .done: .success; case .info: .info }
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

/// Labelled field: 48pt box, 14pt corners, grey edge, teal when focused, red with a message when invalid.
struct FieldBox<Content: View>: View {
    let label: LocalizedStringKey
    var error: LocalizedStringKey?
    @ViewBuilder var content: Content
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            content
                .font(NV.Font.body)
                .foregroundStyle(NV.Color.ink)
                .padding(.leading, 14).padding(.trailing, 4)
                .frame(minHeight: NV.touch)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                    .strokeBorder(error != nil ? NV.Color.red : NV.Color.fieldEdge, lineWidth: error != nil ? 2 : 1))
            if let error {
                Text(error).font(NV.Font.meta).foregroundStyle(NV.Color.red)
            }
        }
    }
}
