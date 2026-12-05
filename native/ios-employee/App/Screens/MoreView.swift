import SwiftUI
import NevoraEmployeeKit

struct MoreView: View {
    let me: Me
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var confirmSignOut = false
    @State private var signingOut = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                ScreenTitle(text: "More").padding(.top, 12)
                profile
                VStack(spacing: 0) {
                    row(icon: "help", title: "Help") { openURL(app.client.origin.endpoint("/help")) }
                }
                .card(padding: 6)
                Button(role: .destructive) { confirmSignOut = true } label: {
                    HStack(spacing: 8) {
                        if signingOut { ProgressView() } else { Icon("signOut", size: 18) }
                        Text("Sign out")
                    }
                }
                .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red))
                .disabled(signingOut)
                .accessibilityIdentifier("more.signOut")
                Text(verbatim: "NEVORA \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    .font(NV.Font.caption).foregroundStyle(NV.Color.grey).frame(maxWidth: .infinity)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.bottom, 24)
        }
        .background(NV.Color.canvas)
        .toolbar(.hidden, for: .navigationBar)
        .confirmationDialog("Sign out of NEVORA on this iPhone?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                signingOut = true
                Task { await app.signOut() }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    private var profile: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                Text(verbatim: initials).font(NV.Font.titleSmall).foregroundStyle(NV.Color.teal)
                    .frame(width: 52, height: 52).background(Circle().fill(NV.Color.teal50))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: me.profile.name).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    Text(me.profile.role == "Lead" ? "Lead" : "Employee").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
            }
            Divider().overlay(NV.Color.line)
            detail("Workplace", me.profile.workspace)
            detail("Locations", ListFormatter.localizedString(byJoining: me.profile.locations))
            if let email = me.profile.email { detail("Email", email) }
            if let phone = me.profile.phone { detail("Phone", phone) }
        }
        .card()
        .accessibilityIdentifier("more.profile")
    }

    private var initials: String {
        "\(me.employee.firstName.prefix(1))\(me.employee.lastName.prefix(1))".uppercased()
    }

    private func detail(_ label: LocalizedStringKey, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            Text(verbatim: value).font(NV.Font.body).foregroundStyle(NV.Color.ink).textSelection(.enabled)
        }
        .accessibilityElement(children: .combine)
    }

    private func row(icon: String, title: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                IconBadge(name: icon)
                Text(title).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                Spacer()
                Icon("external", size: 16).foregroundStyle(NV.Color.grey)
            }
            .padding(.horizontal, 10)
            .frame(minHeight: NV.touch + 8)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
    }
}
