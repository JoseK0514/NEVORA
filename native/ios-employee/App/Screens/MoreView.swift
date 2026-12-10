import SwiftUI
import NevoraEmployeeKit

/// Employee More: your name on the hero opens Profile (your details, password, Face ID, Sign out, Delete my account).
/// Below it, your work week (Availability, calendar, notifications, Lock Screen), Help and support, and the Privacy
/// Policy and Terms of Use (Jose, Dec 9, 2026).
struct MoreView: View {
    let me: Me
    let availability: AvailabilityStore
    /// Set when a notice leads to Availability.
    @Binding var showAvailability: Bool
    @Environment(AppModel.self) private var app
    @State private var showProfile = false

    var body: some View {
        HeroScreen(refresh: { await app.confirm() }) {
            HeroTopBar()
            ProfileHeader(name: me.profile.name, firstName: me.employee.firstName, lastName: me.employee.lastName, sub: role) {
                showProfile = true
            }
        } content: {
            EmployeeUpdatesRow()
            // Related rows share a card, split by hairlines (no stack of one-row cards).
            CardGroup {
                NavigationLink { AvailabilityView(store: availability) } label: {
                    CardRow(leading: { RowGlyph(name: "availability") }, title: Text("Availability"), detail: Text("When you can work"), trailing: {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("more.availability")
                CalendarLinkRow()
                NotificationsRow(owner: false)
                LockScreenShiftRow()
            }
            SupportSections(howTo: .employee)
        }
        .navigationDestination(isPresented: $showAvailability) { AvailabilityView(store: availability) }
        .navigationDestination(isPresented: $showProfile) {
            ProfileView(person: .init(name: me.profile.name, firstName: me.employee.firstName, lastName: me.employee.lastName, sub: role,
                                      employeeId: me.employee.id, locations: me.profile.locations,
                                      email: me.profile.email, phone: me.profile.phone))
        }
    }

    private var role: Text {
        me.profile.role == "Lead" ? Text("Lead · \(me.profile.workspace)") : Text("Employee · \(me.profile.workspace)")
    }

    /// "(787) 555-0101" for a 10-digit North American number; anything else as stored.
    static func phone(_ raw: String) -> String {
        let digits = raw.filter(\.isNumber)
        let d = digits.count == 11 && digits.hasPrefix("1") ? String(digits.dropFirst()) : digits
        guard d.count == 10 else { return raw }
        let a = d.prefix(3), b = d.dropFirst(3).prefix(3), c = d.suffix(4)
        return "(\(a)) \(b)-\(c)"
    }
}

/// Owner More: the name on the hero opens Profile, as for an Employee (the phone and the sign-in email are edited there,
/// Jose, Dec 6, 2026, option A). Below it, the company and plan, Manage, notifications, Help and support, and the
/// policies.
struct OwnerMoreView: View {
    let owner: OwnerMe
    var team: TeamStore?
    var checklists: OwnerChecklistsStore?
    @Environment(AppModel.self) private var app
    @State private var showProfile = false

    var body: some View {
        HeroScreen(refresh: { await app.confirm() }) {
            HeroTopBar(help: "")
            ProfileHeader(name: owner.profile.name, firstName: owner.employee.firstName, lastName: owner.employee.lastName, sub: sub) {
                showProfile = true
            }
        } content: {
            OwnerCompanyCard(owner: owner)
            OwnerManageCard(owner: owner, team: team, checklists: checklists)
            NotificationsRow(owner: true)
            SupportSections(howTo: .owner)
        }
        .navigationDestination(isPresented: $showProfile) {
            ProfileView(person: .init(name: owner.profile.name, firstName: owner.employee.firstName, lastName: owner.employee.lastName,
                                      sub: sub, employeeId: owner.employee.id, locations: owner.profile.locations,
                                      allLocations: owner.profile.locationScope == "all", email: owner.profile.email, phone: owner.profile.phone),
                        owner: true, team: team)
        }
    }

    private var sub: Text { Text("Owner · \(owner.profile.workspace)") }
}

/// Initials in a glass circle and the name on the teal band, then a chevron: tapping your name opens Profile, as your
/// name does at the top of the iPhone's Settings (Jose, Dec 9, 2026).
struct ProfileHeader: View {
    let name: String
    let firstName: String
    let lastName: String
    let sub: Text
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The circle grows with the initials, so nothing caps the text size (it sits above the name at large sizes).
    @ScaledMetric(relativeTo: .title3) private var side: CGFloat = 60
    @ScaledMetric(relativeTo: .body) private var chevron: CGFloat = 36

    var body: some View {
        Button(action: open) {
            HStack(spacing: 10) {
                (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 14))) {
                    Text(verbatim: "\(firstName.prefix(1))\(lastName.prefix(1))".uppercased())
                        .font(NV.Font.inter(20, .bold, relativeTo: .title3)).foregroundStyle(.white)
                        .frame(width: side, height: side).heroGlass(Circle())
                    HeroTitle(title: Text(verbatim: name), sub: sub)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                // A mark, not words: it grows with the text up to a 44 pt circle, so the name keeps the width at the
                // largest sizes (Spanish XXXL put a 100 pt circle past the screen's edge).
                Icon("caretRight", size: 16).foregroundStyle(.white)
                    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .frame(width: min(chevron, 44), height: min(chevron, 44)).heroGlass(Circle())
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .padding(.top, 14)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: name))
        .accessibilityValue(sub)
        .accessibilityHint(Text("Opens your profile"))
        .accessibilityAddTraits([.isButton, .isHeader])
        .accessibilityIdentifier("more.profile")
    }
}

/// Your details on Profile: what `top` puts first (the name and Employee ID), then locations, email and phone. With
/// `edit`, the phone and email rows open Edit contact details at their field, and show even when empty so there's a way
/// to add them. An Owner's email row is their sign-in email and says so.
struct ProfileDetails<Top: View>: View {
    let locations: [String]
    var allLocations = false
    let email: String?
    let phone: String?
    /// A new email waiting for its link to be opened.
    var pendingEmail: String? = nil
    var signInEmail = false
    let edit: (ContactField) -> Void
    @ViewBuilder var top: Top

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your details"))
            top
            if allLocations {
                detail("Locations", Text("All locations · \(ListFormatter.localizedString(byJoining: locations))"))
            } else {
                detail("Locations", Text(verbatim: ListFormatter.localizedString(byJoining: locations)))
            }
            RowDivider()
            editable(signInEmail ? "Sign-in email" : "Email", value: email.map { Text(verbatim: $0) }, empty: Text("Add an email"),
                     note: pendingEmail.map { Text("Link sent to \($0).") }, id: "more.email") { edit(.email) }
            RowDivider()
            editable("Phone", value: phone.map { Text(verbatim: MoreView.phone($0)) }, empty: Text("Add a phone number"),
                     note: nil, id: "more.phone") { edit(.phone) }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
    }

    /// A detail row that opens the editor: the label, the value (or how to add one), and the chevron.
    private func editable(_ label: LocalizedStringKey, value: Text?, empty: Text, note: Text?, id: String, open: @escaping () -> Void) -> some View {
        Button(action: open) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    if let value { value.font(NV.Font.body).foregroundStyle(NV.Color.ink) }
                    else { empty.font(NV.Font.bodyStrong).foregroundStyle(NV.Color.teal) }
                    if let note { note.font(NV.Font.meta).foregroundStyle(NV.Color.ink2) }
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron).accessibilityHidden(true)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
            .frame(minHeight: NV.target)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text("Opens Edit contact details"))
        .accessibilityIdentifier(id)
    }

    private func detail(_ label: LocalizedStringKey, _ value: Text) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            value.font(NV.Font.body).foregroundStyle(NV.Color.ink).textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
}

/// Change password, for every role: one row that opens the sheet.
struct PasswordRow: View {
    let open: () -> Void
    var body: some View {
        Button(action: open) {
            CardRow(leading: { RowGlyph(name: "lock") }, title: Text("Change password"), trailing: {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .rowCard()
        .accessibilityIdentifier("more.password")
    }
}

/// The paused screen's account part: Help and support, Sign out, Delete my account, then the Privacy Policy and Terms
/// of Use and the version (App Review 1.5 and 5.1.1). More splits it: Profile ends with the account actions, More with
/// Help and the policies.
struct AccountSections: View {
    let employeeId: String
    var body: some View {
        SupportSections(policies: false)
        AccountActions(employeeId: employeeId)
        SupportSections.Policies()
    }
}

/// Sign out, then Delete my account (App Review 5.1.1(v)): the foot of Profile, and of the paused screen.
struct AccountActions: View {
    let employeeId: String
    @Environment(AppModel.self) private var app
    @State private var confirmSignOut = false
    @State private var signingOut = false
    @State private var deleting = false

    var body: some View {
        Button(role: .destructive) { confirmSignOut = true } label: {
            HStack(spacing: 8) {
                if signingOut { ProgressView().tint(NV.Color.red) } else { Icon("signOut", size: 18) }
                Text("Sign out")
            }
        }
        .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
        .disabled(signingOut)
        .accessibilityIdentifier("more.signOut")
        .padding(.top, 4)
        .confirmation("Sign out of NEVORA on this iPhone?", isPresented: $confirmSignOut) {
            Button("Sign out", role: .destructive) {
                signingOut = true
                Task { await app.signOut() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            // Signing out on purpose deletes requests still waiting on this phone; say so before it happens.
            let waiting = app.pending.filter(\.isWaiting).count
            if waiting == 1 { Text("1 request on this phone hasn’t been sent yet. Signing out deletes it.") }
            else if waiting > 1 { Text("\(waiting) requests on this phone haven’t been sent yet. Signing out deletes them.") }
        }
        Button { deleting = true } label: {
            Text("Delete my account").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.red)
                .frame(maxWidth: .infinity, minHeight: NV.target)
        }
        .accessibilityIdentifier("more.deleteAccount")
        .sheet(isPresented: $deleting) { DeleteAccountView(employeeId: employeeId) }
    }
}

/// Help and support for every role (Help, Accessibility, Language, Appearance, Email support), then, unless the caller
/// places them, the Privacy Policy and Terms of Use and the version at the foot of the page.
struct SupportSections: View {
    /// Whose how-to Help opens. None (a paused workspace) opens the Support page, as before.
    var howTo: HelpView.Role? = nil
    var policies = true
    @Environment(\.openURL) private var openURL
    @State private var copied = false
    @State private var reading: LegalDocument.Slug?
    @State private var accessibility = false
    @State private var helping: HelpView.Role?

    /// The address on the public Support page (src/lib/legal/policies.ts SUPPORT_EMAIL).
    static let supportEmail = "support@thevelani.com"

    var body: some View {
        support
            .feedback(.done, trigger: copied) { _, now in now }
            .sheet(item: $reading) { LegalSheet(slug: $0) }
        if policies { Policies() }
    }

    /// Help opens the person's how-to (Phase 2), or the Support page inside the app (the same words as the public page)
    /// where there's no how-to. Language opens the app's page in Settings, where iOS keeps the per-app language. The
    /// address is printed, not hidden behind a tap, and copies itself when the phone has no mail app set up.
    private var support: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Help and support"))
            Button { if let howTo { helping = howTo } else { reading = .support } } label: {
                CardRow(leading: { RowGlyph(name: "help") }, title: Text("Help"),
                        detail: howTo == nil ? Text("Answers and how to reach support") : Text("How-to, answers and support"), trailing: {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("more.help")
            .sheet(item: $helping) { HelpView(role: $0) }
            RowDivider(inset: NV.Space.inset + 48)
            Button { accessibility = true } label: {
                CardRow(leading: { RowGlyph(name: "accessibility") }, title: Text("Accessibility"), detail: Text("VoiceOver, Larger Text and Reduce Motion"), trailing: {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("more.accessibility")
            .sheet(isPresented: $accessibility) { AccessibilityHelpView() }
            RowDivider(inset: NV.Space.inset + 48)
            Button { if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) } } label: {
                CardRow(leading: { RowGlyph(name: "language") }, title: Text("Language"), detail: Text("Change the app’s language in Settings"),
                        trailing: { Icon("external", size: 15).foregroundStyle(NV.Color.chevron) })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityHint(Text("Opens Settings"))
            .accessibilityIdentifier("more.language")
            RowDivider(inset: NV.Space.inset + 48)
            AppearanceRow()
            RowDivider(inset: NV.Space.inset + 48)
            Button { emailSupport() } label: {
                CardRow(leading: { RowGlyph(name: copied ? "check" : "mail", tone: copied ? .success : nil) },
                        title: Text("Email support"),
                        detail: copied ? Text("Address copied") : Text(verbatim: Self.supportEmail),
                        trailing: { Icon("external", size: 15).foregroundStyle(NV.Color.chevron) })
                    .contentTransition(.interpolate) // The detail's words change in place (E-26).
            }
            .buttonStyle(RowPressStyle())
            .contextMenu {
                Button { copyEmail() } label: { Label { Text("Copy address") } icon: { Icon("mail") } }
            }
            .accessibilityIdentifier("more.emailSupport")
        }
        .card(padding: 0)
    }

    /// Privacy Policy and Terms of Use, always visible at the foot of More, then the version.
    struct Policies: View {
        @State private var reading: LegalDocument.Slug?

        var body: some View {
            VStack(spacing: 2) {
                // Side by side when both fit at their full size, else one above the other; one copy of each link.
                CenteredInlineOrStacked(spacing: 12) { privacyLink; termsLink }
                Text(verbatim: "NEVORA \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    .font(NV.Font.caption).foregroundStyle(NV.Color.greyOnFill)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 4)
            .sheet(item: $reading) { LegalSheet(slug: $0) }
        }

        private var privacyLink: some View { legalLink("Privacy Policy", slug: .privacy, id: "more.privacy") }
        private var termsLink: some View { legalLink("Terms of Use", slug: .terms, id: "more.terms") }

        private func legalLink(_ title: LocalizedStringKey, slug: LegalDocument.Slug, id: String) -> some View {
            Button { reading = slug } label: {
                Text(title).font(NV.Font.inter(14, .semibold, relativeTo: .footnote)).foregroundStyle(NV.Color.teal)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 6).frame(minHeight: NV.target).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier(id)
        }
    }

    private func emailSupport() {
        guard let url = URL(string: "mailto:\(Self.supportEmail)") else { return }
        openURL(url) { accepted in if !accepted { copyEmail() } }
    }

    private func copyEmail() {
        UIPasteboard.general.string = Self.supportEmail
        withMotion(Motion.arrive) { copied = true }
        Task {
            try? await Task.sleep(for: .seconds(2.4))
            withMotion(Motion.arrive) { copied = false }
        }
    }
}

/// How the app works with the iPhone's accessibility settings, and where to report a barrier. Keep it to what the app
/// does today; the App Store accessibility answers must match it.
struct AccessibilityHelpView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    var body: some View {
        SheetScaffold(title: Text("Accessibility"), close: { dismiss() }, oneLineTitle: true) {
            Text("NEVORA follows the accessibility settings on your iPhone.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 16) {
                item(Text("VoiceOver"), Text("Buttons, fields and messages are labeled for VoiceOver."))
                item(Text("Larger Text"), Text("Text grows with the size you choose in Settings, under Accessibility, then Display & Text Size."))
                item(Text("Reduce Motion"), Text("When it’s on, screens change with a simple fade instead of sliding."))
            }
            .card(padding: 18)
            VStack(alignment: .leading, spacing: 12) {
                Text("Something in your way?").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                Text("Email support and tell us which screen and what happened. We use your message to fix the problem.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                Button {
                    if let url = URL(string: "mailto:\(SupportSections.supportEmail)") { openURL(url) }
                } label: {
                    HStack(spacing: 8) { Icon("mail", size: 18); Text(verbatim: SupportSections.supportEmail) }
                }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityLabel(Text("Email support"))
                .accessibilityIdentifier("accessibility.email")
            }
            .card(padding: 18)
        }
        .presentationDragIndicator(.visible)
    }

    private func item(_ title: Text, _ detail: Text) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            title.font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
            detail.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Light, Dark, or the iPhone's setting (the default). Kept on this phone only; the app root applies it.
enum AppearanceChoice: String, CaseIterable, Identifiable {
    case automatic, light, dark
    static let key = "nevora.appearance"
    var id: String { rawValue }
    var title: LocalizedStringKey {
        switch self { case .automatic: "Automatic"; case .light: "Light"; case .dark: "Dark" }
    }
    var scheme: ColorScheme? {
        switch self { case .automatic: nil; case .light: .light; case .dark: .dark }
    }
}

/// More's Appearance row: a menu with the three choices, the current one checked.
struct AppearanceRow: View {
    @AppStorage(AppearanceChoice.key) private var stored = AppearanceChoice.automatic.rawValue
    private var choice: AppearanceChoice { AppearanceChoice(rawValue: stored) ?? .automatic }

    var body: some View {
        Menu {
            Picker(selection: $stored) {
                ForEach(AppearanceChoice.allCases) { Text($0.title).tag($0.rawValue) }
            } label: { Text("Appearance") }
            .pickerStyle(.inline)
        } label: {
            CardRow(leading: { RowGlyph(name: "appearance") }, title: Text("Appearance"),
                    detail: choice == .automatic ? Text("Automatic, like your iPhone") : Text(choice.title),
                    trailing: { Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron) })
                .contentTransition(.interpolate)
        }
        .buttonStyle(RowPressStyle())
        .accessibilityIdentifier("more.appearance")
        .feedback(.selection, trigger: stored)
    }
}
