import SwiftUI
import NevoraEmployeeKit

/// Employee More: who you are on the hero, then your details, Availability, Help and support, Sign out, Delete my
/// account, and the Privacy Policy and Terms of Use.
struct MoreView: View {
    let me: Me
    let availability: AvailabilityStore

    var body: some View {
        HeroScreen(refresh: {}) {
            HeroTopBar()
            ProfileHeader(name: me.profile.name, firstName: me.employee.firstName, lastName: me.employee.lastName, sub: role)
        } content: {
            ProfileDetails(locations: me.profile.locations, email: me.profile.email, phone: me.profile.phone)
            NavigationLink { AvailabilityView(store: availability) } label: {
                CardRow(leading: { RowGlyph(name: "availability") }, title: Text("Availability"), detail: Text("When you can work"), trailing: {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.grey)
                })
            }
            .buttonStyle(RowPressStyle())
            .card(padding: 0)
            .accessibilityIdentifier("more.availability")
            AccountSections(employeeId: me.employee.id)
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

/// Owner More: the same account screen as an Employee's, with the locations the Owner oversees.
struct OwnerMoreView: View {
    let owner: OwnerMe

    var body: some View {
        HeroScreen(refresh: {}) {
            HeroTopBar()
            ProfileHeader(name: owner.profile.name, firstName: owner.employee.firstName, lastName: owner.employee.lastName,
                          sub: Text("Owner · \(owner.profile.workspace)"))
        } content: {
            ProfileDetails(locations: owner.profile.locations, allLocations: owner.profile.locationScope == "all",
                           email: owner.profile.email, phone: owner.profile.phone)
            AccountSections(employeeId: owner.employee.id)
        }
    }
}

/// Initials in a glass circle and the name on the teal band.
struct ProfileHeader: View {
    let name: String
    let firstName: String
    let lastName: String
    let sub: Text
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 14))) {
            Text(verbatim: "\(firstName.prefix(1))\(lastName.prefix(1))".uppercased())
                .font(NV.Font.inter(20, .bold, relativeTo: .title3)).foregroundStyle(.white)
                .dynamicTypeSize(...DynamicTypeSize.xLarge)
                .frame(width: 60, height: 60).heroGlass(Circle())
                .accessibilityHidden(true)
            HeroTitle(title: Text(verbatim: name), sub: sub)
        }
        .padding(.top, 14)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("more.profile")
    }
}

/// Your details: locations, email and phone, selectable for copying.
struct ProfileDetails: View {
    let locations: [String]
    var allLocations = false
    let email: String?
    let phone: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your details"))
            if allLocations {
                detail("Locations", Text("All locations · \(ListFormatter.localizedString(byJoining: locations))"))
            } else {
                detail("Locations", Text(verbatim: ListFormatter.localizedString(byJoining: locations)))
            }
            if let email { RowDivider(); detail("Email", Text(verbatim: email)) }
            if let phone { RowDivider(); detail("Phone", Text(verbatim: MoreView.phone(phone))) }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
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

/// The account part of More for every role: Help and support, Sign out, Delete my account, then the Privacy Policy
/// and Terms of Use links and the version (App Review 1.5 and 5.1.1).
struct AccountSections: View {
    let employeeId: String
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var confirmSignOut = false
    @State private var signingOut = false
    @State private var deleting = false
    @State private var copied = false

    /// The address on the public Support page (src/lib/legal/policies.ts SUPPORT_EMAIL).
    static let supportEmail = "support@thevelani.com"

    var body: some View {
        support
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
        .confirmationDialog("Sign out of NEVORA on this iPhone?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                signingOut = true
                Task { await app.signOut() }
            }
            Button("Cancel", role: .cancel) {}
        }
        Button { deleting = true } label: {
            Text("Delete my account").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.red)
                .frame(maxWidth: .infinity, minHeight: NV.target)
        }
        .accessibilityIdentifier("more.deleteAccount")
        .sheet(isPresented: $deleting) { DeleteAccountView(employeeId: employeeId) }
        legal
            .sensoryFeedback(.success, trigger: copied) { _, now in now }
    }

    /// Help opens the public Support page, which needs no sign-in. The address is printed, not hidden behind a tap,
    /// and copies itself when the phone has no mail app set up.
    private var support: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Help and support"))
            Button { openURL(app.client.origin.endpoint("/support")) } label: {
                CardRow(leading: { RowGlyph(name: "help") }, title: Text("Help"), detail: Text("Answers and how to reach support"), trailing: {
                    Icon("external", size: 15).foregroundStyle(Color(hex: 0xB5BBBF))
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityHint(Text("Opens in Safari"))
            .accessibilityIdentifier("more.help")
            RowDivider(inset: NV.Space.inset + 48)
            Button { emailSupport() } label: {
                CardRow(leading: { RowGlyph(name: copied ? "check" : "mail", tone: copied ? .success : nil) },
                        title: Text("Email support"),
                        detail: copied ? Text("Address copied") : Text(verbatim: Self.supportEmail),
                        trailing: { Icon("external", size: 15).foregroundStyle(Color(hex: 0xB5BBBF)) })
                    .contentTransition(.opacity)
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
    private var legal: some View {
        VStack(spacing: 2) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { privacyLink; Text(verbatim: "·").foregroundStyle(NV.Color.greyOnFill).accessibilityHidden(true); termsLink }
                VStack(spacing: 0) { privacyLink; termsLink }
            }
            Text(verbatim: "NEVORA \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                .font(NV.Font.caption).foregroundStyle(NV.Color.greyOnFill)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 4)
    }

    private var privacyLink: some View { legalLink("Privacy Policy", path: "/privacy", id: "more.privacy") }
    private var termsLink: some View { legalLink("Terms of Use", path: "/terms", id: "more.terms") }

    private func legalLink(_ title: LocalizedStringKey, path: String, id: String) -> some View {
        Button { openURL(app.client.origin.endpoint(path)) } label: {
            Text(title).font(NV.Font.inter(14, .semibold, relativeTo: .footnote)).foregroundStyle(NV.Color.teal)
                .padding(.horizontal, 6).frame(minHeight: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isLink)
        .accessibilityHint(Text("Opens in Safari"))
        .accessibilityIdentifier(id)
    }

    private func emailSupport() {
        guard let url = URL(string: "mailto:\(Self.supportEmail)") else { return }
        openURL(url) { accepted in if !accepted { copyEmail() } }
    }

    private func copyEmail() {
        UIPasteboard.general.string = Self.supportEmail
        withAnimation(Motion.arrive) { copied = true }
        Task {
            try? await Task.sleep(for: .seconds(2.4))
            withAnimation(Motion.arrive) { copied = false }
        }
    }
}
