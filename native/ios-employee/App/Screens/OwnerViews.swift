import SwiftUI
import NevoraEmployeeKit

enum OwnerTab: Hashable, CaseIterable { case home, schedule, requests, team, more }

/// Owner tabs: Home (Today), Schedule (build and publish the week), Requests, Team and More. Jose chose the Team tab on
/// Dec 6, 2026 ("Add a Team tab").
struct OwnerTabs: View {
    let owner: OwnerMe
    @Environment(AppModel.self) private var app
    @Environment(LinkInbox.self) private var links
    @State private var tab: OwnerTab = .home
    @State private var store: OwnerStore?
    @State private var team: TeamStore?
    @State private var inbox: InboxStore?
    @State private var schedule: OwnerScheduleStore?
    @State private var checklists: OwnerChecklistsStore?
    /// One open shifts list for Home and Schedule, so a claim confirmed on Schedule leaves Home at once.
    @State private var openShifts: OpenShiftsStore?
    /// A week a notification asked to open.
    @State private var openWeek: String?
    /// A day Home's Today card asked to open, in Schedule's day view.
    @State private var openDay: String?
    /// Help, opened from a tab's top bar to that tab's topic.
    @State private var helping: HelpRequest?
    @State private var showingInbox = false
    @State private var updates: UpdatesFocus?
    @State private var turn = PageTurn()
    /// Raised by Home's setup checklist to open Add person on the Team tab.
    @State private var teamAdds = 0
    /// A request For you today asked Requests to open, by its `OwnerItem` id.
    @State private var openingRequest: String?

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                if let store, let team, let inbox, let schedule, let checklists, let openShifts {
                    OwnerHomeView(owner: owner, store: store, schedule: schedule, team: team, checklists: checklists, openShifts: openShifts,
                                  tab: $tab, inbox: inbox,
                                  openInbox: { showingInbox = true }, addPerson: { teamAdds += 1; tab = .team },
                                  openWeek: { openWeek = $0; tab = .schedule },
                                  openDay: { openDay = $0; tab = .schedule },
                                  openRequest: { openingRequest = $0; tab = .requests })
                        .modifier(profile)
                }
            }
                .tabItem { tabLabel("Home", icon: "house", selected: tab == .home) }
                .tag(OwnerTab.home)
            NavigationStack {
                if let schedule, let openShifts {
                    OwnerScheduleView(owner: owner, store: schedule, openShifts: openShifts, tab: $tab, openWeek: $openWeek, openDay: $openDay)
                        .modifier(profile)
                }
            }
                .tabItem { tabLabel("Schedule", icon: "calendar", selected: tab == .schedule) }
                .tag(OwnerTab.schedule)
            NavigationStack {
                if let store, let schedule { OwnerRequestsView(store: store, schedule: schedule, openItem: $openingRequest).modifier(profile) }
            }
                .tabItem { tabLabel("Requests", icon: "requests", selected: tab == .requests) }
                .badge(store?.requests.value?.waitingCount ?? 0)
                .tag(OwnerTab.requests)
            NavigationStack { if let team { TeamView(store: team, addRequests: teamAdds).modifier(profile) } }
                .tabItem { tabLabel("Team", icon: "team", selected: tab == .team) }
                .tag(OwnerTab.team)
            NavigationStack { OwnerMoreView(owner: owner, team: team, checklists: checklists) }
                .tabItem { tabLabel("More", icon: "more", selected: tab == .more) }
                .tag(OwnerTab.more)
        }
        .modifier(OwnerGlanceWriter(ownerId: owner.employee.id, store: store))
        .onChange(of: links.pending, initial: true) {
            switch links.take() {
            case .requests?: tab = .requests
            case .schedule(let day)?: openWeek = day.flatMap(CalendarMath.weekStart(of:)); tab = .schedule
            case .home?, .time?, .timeOff?: tab = .home
            case nil: break
            }
        }
        .onAppear {
            if store == nil { store = OwnerStore(app: app) }
            if team == nil { team = TeamStore(app: app) }
            if inbox == nil { inbox = InboxStore(app: app, owner: true) }
            if schedule == nil { schedule = OwnerScheduleStore(app: app) }
            if checklists == nil { checklists = OwnerChecklistsStore(app: app) }
            if openShifts == nil { openShifts = OpenShiftsStore(app: app, owner: true) }
        }
        .sheet(isPresented: $showingInbox) {
            if let inbox {
                InboxSheet(store: inbox, owner: true) { destination in
                    switch destination {
                    case .requests: tab = .requests
                    case .requestItem(let id): openingRequest = id; tab = .requests
                    case .home: tab = .home
                    case .schedule(let week): openWeek = week; tab = .schedule
                    case .updates(let id): updates = UpdatesFocus(target: id)
                    case .availability, .pay, .none: break
                    }
                }
            }
        }
        .sheet(item: $updates) { OwnerUpdatesSheet(focus: $0.target) }
        // Help from each tab's top bar, opened to that tab's topic.
        .environment(\.openHelp) { helping = HelpRequest(id: $0) }
        .sheet(item: $helping) { HelpView(role: .owner, topic: $0.id.isEmpty ? nil : $0.id) }
        .environment(\.pageTurn, turn)
        .onChange(of: tab) { old, new in
            let order = OwnerTab.allCases
            turn = PageTurn(count: turn.count + 1, forward: (order.firstIndex(of: new) ?? 0) > (order.firstIndex(of: old) ?? 0), at: .now)
        }
    }

    private func tabLabel(_ title: LocalizedStringKey, icon: String, selected: Bool) -> some View {
        Label { Text(title) } icon: { Image("Icons/\(icon)\(selected ? ".fill" : "")").renderingMode(.template) }
    }

    /// The initials on each tab's top bar push Profile onto that tab (clean-up pass, Dec 10, 2026).
    private var profile: ProfileEntry<ProfileView> {
        ProfileEntry(initials: ProfileView.initials(owner.employee.firstName, owner.employee.lastName)) { ProfileView.owner(owner, team: team) }
    }
}

/// Your company on More: the free trial or the plan, then the company's Clocker tablets (clean-up pass, Dec 10, 2026:
/// a group, not a one-row card). The band above already names the company and the Owner, and Profile lists the
/// locations.
struct OwnerCompanyCard: View {
    let owner: OwnerMe
    var team: TeamStore?
    @Environment(AppModel.self) private var app

    var body: some View {
        let access = app.access ?? owner.access
        let plan = access.flatMap { $0.state == .unknown ? nil : $0 }
        if plan != nil || team != nil {
            CardGroup(title: Text("Your company")) {
                if let plan {
                    NavLinkRow(icon: plan.state == .trial ? "hourglass" : "checkCircle",
                               title: plan.state == .trial ? Text("Free trial") : Text("Plan"),
                               detail: planDetail(plan), id: plan.state == .trial ? "owner.trial" : "owner.plan") { PlanView() }
                }
                if let team {
                    NavLinkRow(icon: "tablet", title: Text("Clocker tablets"), detail: Text("Tablet status and setup codes"),
                               id: "owner.manage.clocker") {
                        OwnerClockerTablets(team: team, timeZone: owner.profile.timeZone)
                    }
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.company")
        }
    }

    /// The trial's end, and once it's close, the nudge to choose a plan.
    private func planDetail(_ access: WorkspaceAccess) -> Text {
        guard access.state == .trial, let ends = access.trialEndsAt else { return Text("Your plan and the App Store subscription") }
        let day = ends.formatted(.dateTime.month(.wide).day().year())
        if ends.timeIntervalSinceNow < 7 * 86_400 { return Text("Ends \(day). Choose a plan to keep NEVORA open.") }
        return Text("Ends \(day). No payment until you choose a plan.")
    }
}
