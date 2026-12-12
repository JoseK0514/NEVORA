import SwiftUI
import UniformTypeIdentifiers
import NevoraEmployeeKit

/// Start a 30-day free trial from the phone: email and consent, the emailed link, the business, setup, a password.
/// The Owner then lands on Owner Home at their new company. The store keeps the place across closes and relaunches,
/// so this view only shows the step the store is on and what stopped the last one.
struct SignupView: View {
    @Environment(AppModel.self) private var app
    @Environment(SignupStore.self) private var signup
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The email's link, when tapping it in Mail opened the app.
    var arrived: String? = nil

    var body: some View {
        SheetScaffold(title: title, close: { dismiss() }) {
            if let number = stepNumber {
                Text("Step \(number) of 5").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                    .padding(.top, -8)
                    .accessibilityIdentifier("signup.step")
                    .transition(.inPlace)
            }
            Group {
                switch signup.progress.step {
                case .email: EmailStep(locale: language).stepIn()
                case .checkEmail: CheckEmailStep(locale: language).stepIn()
                case .business: BusinessStep().stepIn()
                case .settingUp: SettingUpStep().stepIn()
                case .password: PasswordStep().stepIn()
                case .signIn: ReadyStep { dismiss() }.stepIn()
                }
            }
            if let problem = signup.problem, !isFieldOnly(problem), !closedShown(problem) {
                ProblemPanel(problem: problem, step: signup.progress.step).dropIn()
            }
        }
        .motion(Motion.arrive, value: signup.progress.step)
        .motion(Motion.arrive, value: signup.problem)
        .feedback(.refused, trigger: signup.problem) { _, now in now != nil }
        .interactiveDismissDisabled(signup.working)
        .task(id: arrived) { if let arrived { await signup.open(link: arrived) } }
    }

    private var language: String { locale.language.languageCode?.identifier == "es" ? "es" : "en" }

    private var title: Text {
        switch signup.progress.step {
        case .email: Text("Start your free trial")
        case .checkEmail: Text("Check your email")
        case .business: Text("Your business")
        case .settingUp: Text("Setting up your company")
        case .password: Text("Create your password")
        case .signIn: Text("Your company is ready")
        }
    }

    private var stepNumber: Int? {
        switch signup.progress.step {
        case .email: signup.availability == .closed ? nil : 1 // Closed: no steps to count.
        case .checkEmail: 2
        case .business: 3
        case .settingUp: 4
        case .password: 5
        case .signIn: nil
        }
    }

    /// Closed signup on the email step has its own panel in place of the form.
    private func closedShown(_ problem: SignupError) -> Bool {
        problem == .closed && signup.availability == .closed && signup.progress.step == .email
    }

    /// A problem already shown on its field needs no panel too.
    /// Problems that belong to one field show only under that field.
    private func isFieldOnly(_ problem: SignupError) -> Bool {
        switch problem {
        case .conflict(let reason): reason == "slug_unavailable" && !signup.fieldProblems.isEmpty
        case .invalid(let code, _): code == "EMAIL" && signup.progress.step == .email
        default: false
        }
    }
}

// MARK: Step 1

private struct EmailStep: View {
    let locale: String
    @Environment(SignupStore.self) private var signup
    @Environment(\.dismiss) private var dismiss
    @State private var email = ""
    @State private var agreed = false
    @State private var missingConsent = false
    @State private var policy: LegalDocument.Slug?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if signup.availability == .closed {
                // Closed is the server's answer, not a failure: say so before asking for an email or consent, with a
                // way to check again and the way to sign in (Dec 12, 2026). A failed check keeps the form and its panel.
                StatePanel(tone: .info, icon: "prohibit", title: Text("New trials aren’t open right now."),
                           message: Text("Try again later, or email support@thevelani.com."), actionTitle: "Check again") {
                    await signup.loadAvailability()
                }
                .accessibilityIdentifier("signup.closed")
            } else {
                form
            }
            // The whole 44 pt row takes the tap, not only the words (the audit found an 18 pt target, Dec 12, 2026).
            Button { dismiss() } label: {
                Text("I already have an account").font(NV.Font.bodySmallStrong)
                    .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
            }
            .accessibilityIdentifier("signup.haveAccount")
        }
        .onAppear { if email.isEmpty { email = signup.progress.email } }
        .task { if signup.availability == nil { await signup.loadAvailability() } }
        .sheet(item: $policy) { LegalSheet(slug: $0) }
    }

    @ViewBuilder private var form: some View {
            // No card now. Billing starts only when the Owner picks a plan, on that day, not at the trial's end.
            InsetNote(icon: "hourglass", title: Text("30 days free"), detail: Text("No card needed. If you choose a plan, billing starts that day."))
                .card(padding: 0)
            VStack(alignment: .leading, spacing: 16) {
                FieldBox(label: "Work email", error: emailError) {
                    TextField("", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focused).submitLabel(.done)
                        .onChange(of: email) { signup.editedText("EMAIL") }
                        .accessibilityLabel(Text("Work email")).accessibilityIdentifier("signup.email")
                }
                consent
                Button { Task { await send() } } label: {
                    CommandLabel(phase: signup.working ? .busy : .idle) { Text("Email me a link") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: signup.working))
                .disabled(signup.working)
                .accessibilityIdentifier("signup.send")
                StillWorking(busy: signup.working)
            }
            .card(padding: 18)
            Text("We use your email to confirm it’s yours and to set up your company. NEVORA doesn’t sell personal information or show ads.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
                .accessibilityIdentifier("signup.privacyNote")
    }

    private var emailError: LocalizedStringKey? {
        if case .invalid(let code?, _)? = signup.problem, code == "EMAIL" { return "Enter a valid email address" }
        return nil
    }

    private var consent: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 2) {
                Button { agreed.toggle(); missingConsent = false } label: {
                    ZStack {
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .fill(agreed ? NV.Color.tealFill : NV.Color.card)
                            .strokeBorder(agreed ? NV.Color.tealFill : (missingConsent ? NV.Color.red : NV.Color.fieldEdge), lineWidth: agreed ? 0 : 1.5)
                            .frame(width: 24, height: 24)
                        if agreed { Icon("check", size: 14).foregroundStyle(.white) }
                    }
                    .frame(width: NV.target, height: NV.target)
                    .contentShape(Rectangle())
                }
                .padding(.leading, -10).padding(.top, -10)
                .accessibilityLabel(Text("I agree to the Terms of Use and the Privacy Policy"))
                .accessibilityValue(agreed ? Text("Checked") : Text("Not checked"))
                .accessibilityAddTraits(.isToggle)
                .accessibilityIdentifier("signup.consent")
                Text("I agree to the [Terms of Use](nevora-policy:terms) and the [Privacy Policy](nevora-policy:privacy).")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).tint(NV.Color.teal)
                    .fixedSize(horizontal: false, vertical: true)
                    .environment(\.openURL, OpenURLAction { url in
                        policy = url.absoluteString.hasSuffix("privacy") ? .privacy : .terms
                        return .handled
                    })
            }
            if missingConsent {
                Text("Agree to the terms to continue").font(NV.Font.meta).foregroundStyle(NV.Color.red).padding(.leading, 36)
            }
        }
    }

    private func send() async {
        focused = false
        guard agreed else { missingConsent = true; UIAccessibility.post(notification: .announcement, argument: String(localized: "Agree to the terms to continue")); return }
        await signup.start(email: email, locale: locale)
    }
}

// MARK: Step 2

private struct CheckEmailStep: View {
    let locale: String
    @Environment(SignupStore.self) private var signup
    @State private var link = ""

    var body: some View {
        LinkFromEmail(
            lead: Text("We sent a link to \(signup.progress.email)"),
            detail: Text("Check your spam folder if it isn’t there."),
            leadId: "signup.sentTo",
            ids: .init(paste: "signup.paste", type: "signup.typeLink", field: "signup.link", submit: "signup.verify"),
            fieldName: Text("Link from the email"), link: $link, busy: signup.working,
            pasted: { texts in Task { await pasted(texts) } }, submit: { Task { await signup.verify(link: link) } }
        ) {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let wait = max(0, Int(ceil((signup.resendAvailableAt ?? .distantPast).timeIntervalSince(context.date))))
                Button { Task { await signup.resend(locale: locale) } } label: {
                    // While it counts down the words stay readable grey, not the faded disabled tint.
                    Group { if wait > 0 { Text("Send another email in \(wait)s").monospacedDigit() } else { Text("Send another email") } }
                        .foregroundStyle(wait > 0 ? NV.Color.grey : NV.Color.teal)
                        .padding(.horizontal, 12).frame(minHeight: NV.target).contentShape(Rectangle())
                }
                .disabled(wait > 0 || signup.working)
                .accessibilityIdentifier("signup.resend")
            }
            Button { signup.changeEmail() } label: {
                Text("Use a different email").foregroundStyle(NV.Color.teal).padding(.horizontal, 12).frame(minHeight: NV.target).contentShape(Rectangle())
            }
            .accessibilityIdentifier("signup.changeEmail")
        }
        .buttonStyle(.borderless)
        .onChange(of: link) { signup.editedText("LINK") }
    }

    private func pasted(_ texts: [String]) async {
        guard let text = texts.first(where: { SignupStore.proof(fromLink: $0) != nil }) ?? texts.first else { return }
        link = text.trimmingCharacters(in: .whitespacesAndNewlines)
        await signup.verify(link: link)
    }
}

// MARK: Step 3

private struct BusinessStep: View {
    @Environment(AppModel.self) private var app
    @Environment(SignupStore.self) private var signup
    @State private var readingPrivacy = false
    @State private var details = BusinessDetails(businessName: "", timeZone: BusinessStep.defaultZone, workplaceAddress: "", locationName: "",
                                                 ownerId: "", firstName: "", lastName: "", phone: "")
    @State private var addressEdited = false
    @State private var idEdited = false
    @FocusState private var focus: BusinessDetails.Field?

    static var defaultZone: String {
        let here = TimeZone.current.identifier
        return zones.contains(here) ? here : "America/Puerto_Rico"
    }
    /// The zones NEVORA's businesses are in today, plus this phone's own.
    static var zones: [String] {
        var list = ["America/Puerto_Rico", "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix",
                    "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"]
        let here = TimeZone.current.identifier
        if here.contains("/"), !here.hasPrefix("Etc/"), !list.contains(here) { list.insert(here, at: 0) }
        return list
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 16) {
                field(.businessName, "Business name", text: $details.businessName, content: .organizationName)
                    .onChange(of: details.businessName) { _, name in if !addressEdited { details.workplaceAddress = Workplace.suggestAddress(name) } }
                VStack(alignment: .leading, spacing: 6) {
                    field(.workplaceAddress, "Workplace address", text: Binding(get: { details.workplaceAddress }, set: { details.workplaceAddress = Workplace.typedAddress($0); addressEdited = true }),
                          capitalization: .never)
                    if !signup.fieldProblems.contains(.workplaceAddress) {
                        Text(addressHint).font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                            .transition(.inPlace)
                    }
                }
                field(.locationName, "First location", text: $details.locationName, content: .location)
                zonePicker
            }
            .card(padding: 18)
            VStack(alignment: .leading, spacing: 16) {
                Text("You, the Owner").font(NV.Font.cardTitle).tracking(-0.2).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                field(.firstName, "First name", text: $details.firstName, content: .givenName)
                    .onChange(of: details.firstName) { _, name in if !idEdited { details.ownerId = Self.suggestId(name) } }
                field(.lastName, "Last name", text: $details.lastName, content: .familyName)
                VStack(alignment: .leading, spacing: 6) {
                    field(.ownerId, "Employee ID", text: Binding(get: { details.ownerId }, set: { details.ownerId = $0.uppercased(); idEdited = true }),
                          capitalization: .characters)
                    Text("You sign in with this ID.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                field(.phone, "Mobile phone", text: $details.phone, content: .telephoneNumber, keyboard: .phonePad)
                Text("These details create your company and your Owner account. Read how we handle them in the [Privacy Policy](nevora-policy:privacy).")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).tint(NV.Color.teal)
                    .fixedSize(horizontal: false, vertical: true)
                    .environment(\.openURL, OpenURLAction { _ in readingPrivacy = true; return .handled })
                    .accessibilityIdentifier("signup.businessPrivacy")
                Button { Task { await submit() } } label: {
                    CommandLabel(phase: signup.working ? .busy : .idle) { Text("Create my company") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: signup.working))
                .disabled(signup.working)
                .accessibilityIdentifier("signup.create")
                StillWorking(busy: signup.working)
            }
            .card(padding: 18)
        }
        .sheet(isPresented: $readingPrivacy) { LegalSheet(slug: .privacy) }
        .onAppear {
            if let saved = signup.progress.business { details = saved; addressEdited = true; idEdited = true }
        }
        .onChange(of: signup.fieldProblems) { _, problems in focus = Self.order.first(where: problems.contains) }
    }

    private var addressHint: String {
        let shown = details.workplaceAddress.isEmpty ? String(localized: "your-business") : details.workplaceAddress
        if case .companies(let domain?) = app.client.hosting { return String(localized: "Your team signs in at \(shown).\(domain)") }
        return String(localized: "Your team enters \(shown) when they sign in.")
    }

    private var zonePicker: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Time zone").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            Picker(selection: $details.timeZone) {
                ForEach(Self.zones, id: \.self) { zone in Text(verbatim: Self.zoneName(zone)).tag(zone) }
            } label: { Text("Time zone") }
            .pickerStyle(.menu).tint(NV.Color.ink)
            .frame(maxWidth: .infinity, minHeight: NV.touch, alignment: .leading)
            .padding(.leading, 4)
            .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge, lineWidth: 1))
            .accessibilityIdentifier("signup.timeZone")
        }
    }

    /// The fields in the order they appear, for Return and for the first field to fix.
    static let order: [BusinessDetails.Field] = [.businessName, .workplaceAddress, .locationName, .firstName, .lastName, .ownerId, .phone]

    static func zoneName(_ identifier: String) -> String {
        TimeZone(identifier: identifier)?.localizedName(for: .generic, locale: .current) ?? identifier
    }

    static func suggestId(_ firstName: String) -> String {
        String(firstName.folding(options: .diacriticInsensitive, locale: .current).uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }.prefix(20))
    }

    private func field(_ which: BusinessDetails.Field, _ label: LocalizedStringKey, text: Binding<String>, content: UITextContentType? = nil,
                       keyboard: UIKeyboardType = .default, capitalization: TextInputAutocapitalization = .words) -> some View {
        FieldBox(label: label, error: signup.fieldProblems.contains(which) ? problem(which) : nil) {
            TextField("", text: text).textContentType(content).keyboardType(keyboard)
                .textInputAutocapitalization(capitalization).autocorrectionDisabled()
                .focused($focus, equals: which)
                .submitLabel(which == Self.order.last ? .done : .next)
                .onChange(of: text.wrappedValue) { signup.edited(which) }
                .onSubmit { focus = Self.order.firstIndex(of: which).flatMap { $0 + 1 < Self.order.count ? Self.order[$0 + 1] : nil } }
                .accessibilityLabel(Text(label)).accessibilityIdentifier("signup.\(which.rawValue)")
        }
    }

    private func problem(_ field: BusinessDetails.Field) -> LocalizedStringKey {
        switch field {
        case .businessName: "Enter your business name"
        case .workplaceAddress:
            if details.workplaceAddress.isEmpty { "Enter a workplace address" }
            else if signup.problem == .conflict(reason: "slug_unavailable") { "That address is in use. Try another." }
            else { "Use lowercase letters, numbers and hyphens" }
        case .locationName: "Enter a name for this location"
        case .ownerId: "Enter an Employee ID"
        case .firstName: "Enter your first name"
        case .lastName: "Enter your last name"
        case .phone: "Enter a 10-digit phone number"
        case .timeZone: "Choose a time zone"
        }
    }

    private func submit() async {
        var clean = details
        clean.businessName = clean.businessName.trimmingCharacters(in: .whitespacesAndNewlines)
        clean.locationName = clean.locationName.trimmingCharacters(in: .whitespacesAndNewlines)
        clean.firstName = clean.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
        clean.lastName = clean.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
        clean.ownerId = clean.ownerId.trimmingCharacters(in: .whitespacesAndNewlines)
        clean.workplaceAddress = clean.workplaceAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        details = clean
        focus = nil
        await signup.createCompany(clean)
        if !signup.fieldProblems.isEmpty {
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Check the highlighted fields"))
        }
    }
}

// MARK: Step 4

private struct SettingUpStep: View {
    @Environment(SignupStore.self) private var signup
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var reached: Int {
        switch signup.stage {
        case nil, "RESERVED"?: 0
        case "OWNER_ACTIVATION_REQUIRED"?, "ACTIVATED"?: 2
        default: 1
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Illustration(art: .firstSetup, width: 150).frame(maxWidth: .infinity)
            VStack(alignment: .leading, spacing: 0) {
                row(0, Text("Reserving \(signup.progress.business?.workplaceAddress ?? "")"))
                RowDivider(inset: NV.Space.inset + 48)
                row(1, Text("Creating \(signup.progress.business?.businessName ?? "")"))
                RowDivider(inset: NV.Space.inset + 48)
                row(2, Text("Getting your Owner account ready"))
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("signup.progress")
            Text("You can leave the app. Setup keeps going, and you’ll pick up here.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).frame(maxWidth: .infinity).multilineTextAlignment(.center)
        }
        .task { await signup.followSetup() }
    }

    private func row(_ index: Int, _ title: Text) -> some View {
        let done = index < reached || (index == 2 && signup.progress.step > .settingUp), current = index == reached && !done
        return CardRow(leading: {
            ZStack {
                Circle().fill(done ? NV.Color.greenFill : current ? NV.Color.teal50 : NV.Color.quiet).frame(width: 32, height: 32)
                if done { Icon("check", size: 15).foregroundStyle(.white).transition(reduceMotion ? .opacity : .scale(scale: 0.3).combined(with: .opacity)) }
                else if current && signup.working { ProgressView().controlSize(.small).tint(NV.Color.teal) }
            }
            .frame(width: 36, height: 36)
            .animation(reduceMotion ? .easeOut(duration: 0.15) : .spring(response: 0.32, dampingFraction: 0.7), value: done)
        }, title: title.foregroundStyle(done || current ? NV.Color.ink : NV.Color.grey), detail: nil, trailing: { EmptyView() })
        .accessibilityElement(children: .combine)
        .accessibilityValue(done ? Text("Done") : current ? Text("In progress") : Text("Waiting"))
    }
}

// MARK: Step 5

private struct PasswordStep: View {
    @Environment(AppModel.self) private var app
    @Environment(SignupStore.self) private var signup
    @State private var password = ""
    @State private var again = ""
    @State private var show = false
    @FocusState private var focus: Int?
    static let minimum = 15

    var body: some View {
        let long = password.count >= Self.minimum, same = !again.isEmpty && again == password
        VStack(alignment: .leading, spacing: 16) {
            if let id = signup.progress.business?.ownerId.uppercased() {
                Text("You’ll sign in as \(id).").font(NV.Font.body).foregroundStyle(NV.Color.ink2)
            }
            VStack(alignment: .leading, spacing: 16) {
                // Locked while Finish setup waits, which can take a few minutes (the client retries the same command):
                // the password being saved can't change under it. A failure unlocks them with what was typed (Dec 12, 2026).
                Group {
                    FieldBox(label: "Password") { secure($password, 0).onSubmit { focus = 1 } }
                    FieldBox(label: "Type it again") { secure($again, 1).onSubmit { Task { await finish() } } }
                    VStack(alignment: .leading, spacing: 8) {
                        Requirement(met: long, text: Text("At least \(Self.minimum) characters"))
                        Requirement(met: same, text: Text("Both passwords match"))
                    }
                    Button { show.toggle() } label: {
                        HStack(spacing: 8) { Icon(show ? "eyeSlash" : "eye", size: 18); Text(show ? "Hide passwords" : "Show passwords") }
                            .frame(minHeight: NV.target).contentShape(Rectangle()) // The 44 pt row takes the tap.
                    }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(signup.working ? NV.Color.grey : NV.Color.teal)
                    .accessibilityIdentifier("signup.showPasswords")
                }
                .disabled(signup.working)
                Button { Task { await finish() } } label: {
                    CommandLabel(phase: signup.working ? .busy : .idle, busyLabel: "Finishing setup") { Text("Finish setup") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: signup.working))
                .disabled(signup.working || !long || !same)
                .accessibilityIdentifier("signup.finish")
                if signup.working {
                    Notice(icon: "hourglass", text: Text("Finishing your company. This may take a few minutes. There’s no need to tap again."))
                        .accessibilityIdentifier("signup.finishing")
                        .onAppear {
                            UIAccessibility.post(notification: .announcement,
                                                 argument: String(localized: "Finishing your company. This may take a few minutes."))
                        }
                }
            }
            .card(padding: 18)
        }
        .motion(Motion.arrive, value: signup.working)
    }

    private func secure(_ text: Binding<String>, _ index: Int) -> some View {
        Group { if show { TextField("", text: text) } else { SecureField("", text: text) } }
            .textContentType(.newPassword).textInputAutocapitalization(.never).autocorrectionDisabled()
            .focused($focus, equals: index).submitLabel(index == 0 ? .next : .done)
            .accessibilityLabel(index == 0 ? Text("Password") : Text("Type it again"))
            .accessibilityIdentifier(index == 0 ? "signup.password" : "signup.again")
    }

    private func finish() async {
        guard !signup.working, password.count >= Self.minimum, password == again else { return }
        focus = nil
        if await signup.setPassword(password, signIn: { id, secret in await app.signIn(employeeId: id, password: secret) }) {
            password = ""; again = ""
        }
    }
}

// MARK: Ready, sign in

/// The password is set but signing in didn't finish here (a lost reply, or no connection). The sign-in screen opens on
/// the new company with the Owner's ID filled in.
private struct ReadyStep: View {
    @Environment(SignupStore.self) private var signup
    let done: () -> Void
    var body: some View {
        StatePanel(tone: .success, title: Text("Your password is set"),
                   message: Text("Sign in as \(signup.progress.ownerId ?? "") to open \(signup.progress.business?.businessName ?? "your company")."),
                   actionTitle: "Go to sign in") { done() }
            .accessibilityIdentifier("signup.ready")
    }
}

// MARK: Problems

private struct ProblemPanel: View {
    let problem: SignupError
    let step: SignupProgress.Step
    @Environment(SignupStore.self) private var signup

    var body: some View {
        let (title, detail) = words
        StatePanel(tone: tone, icon: problem == .offline ? "offline" : nil, title: title, message: detail,
                   actionTitle: actionTitle, action: action)
            .accessibilityIdentifier("signup.problem")
    }

    private var tone: Tone {
        switch problem {
        case .offline: .info
        case .invalid, .conflict, .closed, .policiesChanged: .problem
        default: .warning
        }
    }

    /// From setting up on, the company may exist and the password may be saved, so no message says otherwise.
    private var late: Bool { step == .settingUp || step == .password }

    private var words: (Text, Text?) {
        if step == .password {
            switch problem {
            case .offline:
                return (Text("You’re offline."), Text("Your password may already be saved. Connect, then finish setup again with the same password."))
            case .unavailable, .outcomeUnknown, .invalid(_, nil):
                return (Text("We couldn’t confirm your password yet."), Text("It may already be saved. Finish setup again with the same password."))
            default: break
            }
        }
        switch problem {
        case .offline: return (Text("You’re offline."), Text("Connect, then try again."))
        case .closed: return (Text("New trials aren’t open right now."), Text("Try again later, or email support@thevelani.com."))
        case .limited: return (Text("Too many tries for now."), Text("Wait a few minutes, then try again."))
        case .sessionEnded:
            if late { return (Text("This signup expired."), Text("If you already set a password, sign in with it. If not, start again with your email.")) }
            return (Text("This signup expired."), Text("Start again with your email. Nothing was created yet."))
        case .outcomeUnknown: return (Text("We couldn’t confirm that step."), Text("Try again. It won’t be done twice."))
        case .policiesChanged: return (Text("Our terms changed."), Text("Review them and agree again to continue."))
        case .needsReview: return (Text("Setup is paused for a check."), Text("Email support@thevelani.com and we’ll help you finish."))
        case .conflict: return (Text("This signup already has a company."), Text("Each signup creates one company. Sign in to open it."))
        case .invalid(let code, let reason):
            if let reason { return (Text(Self.password(reason)), nil) }
            switch code {
            case "EMAIL"?: return (Text("Enter a valid email address."), nil)
            case "LINK"?: return (Text("That isn’t the link from the email."), Text("Copy the link from the email and try again."))
            default:
                if step == .checkEmail { return (Text("This link expired or was already used."), Text("Send another email and use the newest link.")) }
                return (Text("Some details weren’t accepted."), Text("Check them and try again."))
            }
        case .unavailable: return (Text("That didn’t go through."), Text("Try again in a moment."))
        }
    }

    static func password(_ reason: String) -> LocalizedStringKey {
        switch reason {
        case "too_short": "Use at least 15 characters."
        case "too_long": "That password is too long. Use a shorter one."
        case "employee_id": "Don’t include your Employee ID in your password."
        case "company_name": "Don’t include your business name or NEVORA in your password."
        case "common": "That password is too easy to guess. Try a longer phrase."
        case "breached": "That password appeared in a data breach. Choose a different one."
        default: "Choose a different password."
        }
    }

    private var actionTitle: LocalizedStringKey? {
        switch problem {
        case .sessionEnded, .policiesChanged: "Start again"
        case .offline, .unavailable, .outcomeUnknown: step == .settingUp ? "Check again" : nil
        default: nil
        }
    }

    private var action: (() async -> Void)? {
        switch problem {
        case .sessionEnded, .policiesChanged: return { signup.startOver() }
        case .offline, .unavailable, .outcomeUnknown: return step == .settingUp ? { await signup.followSetup() } : nil
        default: return nil
        }
    }
}
