import SwiftUI
import NevoraEmployeeKit

enum OwnerTab: Hashable { case home, more }

/// Owner tabs: Home and More. Owner tools join Home as they are confirmed; until then the web has them.
struct OwnerTabs: View {
    let owner: OwnerMe
    @State private var tab: OwnerTab = .home

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack { OwnerHomeView(owner: owner, tab: $tab) }
                .tabItem { tabLabel("Home", icon: "house", selected: tab == .home) }
                .tag(OwnerTab.home)
            NavigationStack { OwnerMoreView(owner: owner) }
                .tabItem { tabLabel("More", icon: "more", selected: tab == .more) }
                .tag(OwnerTab.more)
        }
    }

    private func tabLabel(_ title: LocalizedStringKey, icon: String, selected: Bool) -> some View {
        Label { Text(title) } icon: { Image("Icons/\(icon)\(selected ? ".fill" : "")").renderingMode(.template) }
    }
}

/// Owner Home: the company at a glance, then the management pages on NEVORA on the web. Every page opens in Safari,
/// where the web's own sign-in and Owner permissions apply.
struct OwnerHomeView: View {
    let owner: OwnerMe
    @Binding var tab: OwnerTab
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        HeroScreen(refresh: { await app.confirm() }) {
            HeroTopBar(initials: initials) { tab = .more }
            HeroTitle(eyebrow: Text(verbatim: Format.longDay(Format.today(in: owner.profile.timeZone))),
                      title: Text("Hi, \(owner.employee.firstName)"), sub: Text(verbatim: owner.profile.workspace))
                .padding(.top, 14).arrive(0)
        } content: {
            company.arrive(1)
            manage.arrive(2)
        }
    }

    private var initials: String { "\(owner.employee.firstName.prefix(1))\(owner.employee.lastName.prefix(1))".uppercased() }

    private var company: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your company"))
            CardRow(leading: { RowGlyph(name: "briefcase") }, title: Text(verbatim: owner.profile.workspace),
                    detail: Text("Owner · \(owner.profile.locations.count) locations"), trailing: { EmptyView() })
            if !owner.profile.locations.isEmpty {
                RowDivider(inset: NV.Space.inset + 48)
                CardRow(leading: { RowGlyph(name: "location") }, title: Text("Locations"),
                        detail: Text(verbatim: ListFormatter.localizedString(byJoining: owner.profile.locations)), trailing: { EmptyView() })
            }
        }
        .card(padding: 0)
        .accessibilityIdentifier("owner.company")
    }

    private var manage: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Manage on the web"))
            Text("Approvals, schedules and your team are on NEVORA on the web for now. Each opens in Safari.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            webRow("Requests to review", detail: "Time off, swaps and time fixes", icon: "requests", path: "/app/requests/hub", id: "owner.web.requests")
            RowDivider(inset: NV.Space.inset + 48)
            webRow("Schedule", detail: "Build and publish the week", icon: "calendar", path: "/app/schedule", id: "owner.web.schedule")
            RowDivider(inset: NV.Space.inset + 48)
            webRow("Team", detail: "People, roles and locations", icon: "profile", path: "/app/employees", id: "owner.web.team")
        }
        .card(padding: 0)
    }

    private func webRow(_ title: LocalizedStringKey, detail: LocalizedStringKey, icon: String, path: String, id: String) -> some View {
        Button { openURL(app.client.origin.endpoint(path)) } label: {
            CardRow(leading: { RowGlyph(name: icon) }, title: Text(title), detail: Text(detail), trailing: {
                Icon("external", size: 15).foregroundStyle(Color(hex: 0xB5BBBF))
            })
        }
        .buttonStyle(RowPressStyle())
        .accessibilityHint(Text("Opens in Safari"))
        .accessibilityIdentifier(id)
    }
}
