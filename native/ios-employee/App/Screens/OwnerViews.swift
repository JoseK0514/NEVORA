import SwiftUI
import NevoraEmployeeKit

enum OwnerTab: Hashable, CaseIterable { case home, requests, more }

/// Owner tabs: Home (Today and Team), Requests and More. Building the schedule stays on NEVORA on the web for now.
struct OwnerTabs: View {
    let owner: OwnerMe
    @Environment(AppModel.self) private var app
    @State private var tab: OwnerTab = .home
    @State private var store: OwnerStore?
    @State private var team: TeamStore?
    @State private var inbox: InboxStore?
    @State private var showingInbox = false
    @State private var turn = PageTurn()

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack { if let store, let team, let inbox { OwnerHomeView(owner: owner, store: store, team: team, tab: $tab, inbox: inbox, openInbox: { showingInbox = true }) } }
                .tabItem { tabLabel("Home", icon: "house", selected: tab == .home) }
                .tag(OwnerTab.home)
            NavigationStack { if let store { OwnerRequestsView(store: store) } }
                .tabItem { tabLabel("Requests", icon: "requests", selected: tab == .requests) }
                .badge(store?.requests.value?.waitingCount ?? 0)
                .tag(OwnerTab.requests)
            NavigationStack { OwnerMoreView(owner: owner) }
                .tabItem { tabLabel("More", icon: "more", selected: tab == .more) }
                .tag(OwnerTab.more)
        }
        .onAppear {
            if store == nil { store = OwnerStore(app: app) }
            if team == nil { team = TeamStore(app: app) }
            if inbox == nil { inbox = InboxStore(app: app, owner: true) }
        }
        .sheet(isPresented: $showingInbox) {
            if let inbox {
                InboxSheet(store: inbox, owner: true) { destination in
                    switch destination {
                    case .requests: tab = .requests
                    case .home: tab = .home
                    case .schedule, .availability, .none: break
                    }
                }
            }
        }
        .environment(\.pageTurn, turn)
        .onChange(of: tab) { old, new in
            let order = OwnerTab.allCases
            turn = PageTurn(count: turn.count + 1, forward: (order.firstIndex(of: new) ?? 0) > (order.firstIndex(of: old) ?? 0), at: .now)
        }
    }

    private func tabLabel(_ title: LocalizedStringKey, icon: String, selected: Bool) -> some View {
        Label { Text(title) } icon: { Image("Icons/\(icon)\(selected ? ".fill" : "")").renderingMode(.template) }
    }
}

/// Owner Home: Today at a glance (who is working, who missed a clock-in, what waits on you), then the company and its
/// Team, and the schedule, which stays on NEVORA on the web for now. Today is read-only; punches stay on the Clocker.
struct OwnerHomeView: View {
    let owner: OwnerMe
    let store: OwnerStore
    let team: TeamStore
    @Binding var tab: OwnerTab
    let inbox: InboxStore
    let openInbox: () -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    /// Companies (by host and Owner) whose first-step card the Owner put away.
    @AppStorage("nevora.firstStep.hidden") private var firstStepHidden = ""

    var body: some View {
        HeroScreen(refresh: refresh) {
            HeroTopBar(initials: initials, openProfile: { tab = .more }, bell: (inbox.unread, openInbox))
            HeroTitle(eyebrow: Text(verbatim: Format.longDay(Format.today(in: owner.profile.timeZone))),
                      title: Text("Hi, \(owner.employee.firstName)"), sub: Text(verbatim: owner.profile.workspace))
                .padding(.top, 14).arrive(0)
            HeroFigures(figures: figures).padding(.top, 18).arrive(1)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("owner.today.figures")
        } content: {
            if showsFirstStep { firstStep.arrive(1) }
            today.arrive(1)
            PushPrompt(owner: true).arrive(2)
            company.arrive(2)
            manage.arrive(3)
        }
        .task { await refresh(initial: true) }
        .navigationDestination(for: TeamRoute.self) { route in
            switch route {
            case .roster(let adding): TeamView(store: team, startAdding: adding)
            case .person(let id): PersonView(store: team, id: id)
            }
        }
    }

    private func refresh() async { await refresh(initial: false) }
    private func refresh(initial: Bool) async {
        if initial && store.today.value != nil { return }
        async let t: Void = store.loadToday()
        async let r: Void = store.loadRequests()
        async let n: Void = inbox.load()
        if !initial { await app.confirm() }
        _ = await (t, r, n)
    }

    private var figures: [HeroFigure] {
        let t = store.today.value
        return [
            HeroFigure(id: "working", label: Text("Clocked in"), value: t.map { Text(verbatim: "\($0.counts.clockedIn)") }),
            HeroFigure(id: "missed", label: Text("Not clocked in"), value: t.map { Text(verbatim: "\($0.missed.count)") }),
            HeroFigure(id: "waiting", label: Text("Requests"), value: store.requests.value.map { Text(verbatim: "\($0.waitingCount)") }) { tab = .requests },
        ]
    }

    @ViewBuilder private var today: some View {
        if let t = store.today.value {
            if let error = store.today.error {
                StaleNote(error: error, stale: Text("Today didn’t refresh.")) { await store.loadToday() }
            }
            if t.clockerRegistered == false {
                // A setup step, not a warning: what the Clocker is for and where to add the tablet. Adding a tablet
                // gives it a one-use code, which the tablet's own browser asks for, so this step opens Safari.
                webRow("Set up the Clocker", detail: "Punches show here once a tablet is set up. Add it in Settings, then Clocker tablets.",
                       icon: "clock", path: "/app/settings/clocker", id: "owner.today.noClocker")
                    .card(padding: 0)
            }
            if !t.missed.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("Not clocked in")) { CountPill(count: t.missed.count) }
                    ForEach(Array(t.missed.enumerated()), id: \.element.id) { index, shift in
                        if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                        CardRow(leading: { RowGlyph(name: "warning", tone: .warning) }, title: Text(verbatim: shift.employeeName),
                                detail: Text("Shift started \(Format.clock(shift.startAt, timeZone: t.timeZone)) · \(shift.locationName)"), trailing: { EmptyView() })
                            .accessibilityElement(children: .combine)
                    }
                }
                .card(padding: 0)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("owner.today.missed")
            }
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Clocked in now")) { if !t.working.isEmpty { CountPill(count: t.working.count) } }
                let unscheduled = max(0, t.counts.clockedIn - t.working.count)
                if t.working.isEmpty && unscheduled == 0 {
                    Text(t.shifts.isEmpty ? "No shifts are scheduled today." : "No one is clocked in right now.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                        .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                }
                ForEach(Array(t.working.enumerated()), id: \.element.id) { index, shift in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    CardRow(leading: { RowGlyph(name: "clock", tone: .success) }, title: Text(verbatim: shift.employeeName),
                            detail: Text(verbatim: Dotted.join([shift.firstClockInAt.map { String(localized: "Since \(Format.clock($0, timeZone: t.timeZone))") }, shift.locationName])),
                            trailing: { if shift.status == "on_break" { StatusChip(text: "On break", tone: .wait) } })
                        .accessibilityElement(children: .combine)
                }
                if unscheduled > 0 {
                    if !t.working.isEmpty { RowDivider(inset: NV.Space.inset) }
                    Text(unscheduled == 1 ? "1 more person is clocked in without a shift today." : "\(unscheduled) more people are clocked in without a shift today.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                        .padding(.horizontal, NV.Space.inset).padding(.vertical, 14)
                        .accessibilityIdentifier("owner.today.unscheduled")
                }
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.today.working")
            FreshnessLine(updated: t.observedAt, offline: store.today.error == .offline).frame(maxWidth: .infinity)
        } else if let error = store.today.error {
            LoadProblem(error: error, failed: Text("Today didn’t load.")) { await store.loadToday() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    private var initials: String { "\(owner.employee.firstName.prefix(1))\(owner.employee.lastName.prefix(1))".uppercased() }

    private var company: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your company"))
            CardRow(leading: { RowGlyph(name: "briefcase") }, title: Text(verbatim: owner.profile.workspace),
                    detail: owner.profile.locations.count == 1 ? Text("Owner · 1 location") : Text("Owner · \(owner.profile.locations.count) locations"), trailing: { EmptyView() })
            if !owner.profile.locations.isEmpty {
                RowDivider(inset: NV.Space.inset + 48)
                CardRow(leading: { RowGlyph(name: "location") }, title: Text("Locations"),
                        detail: Text(verbatim: ListFormatter.localizedString(byJoining: owner.profile.locations)), trailing: { EmptyView() })
            }
            RowDivider(inset: NV.Space.inset + 48)
            NavigationLink(value: TeamRoute.roster(adding: false)) {
                CardRow(leading: { RowGlyph(name: "profile") }, title: Text("Team"), detail: Text("People and sign-in invitations"), trailing: {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("owner.team")
            if let access = app.access ?? owner.access, access.state != .unknown {
                RowDivider(inset: NV.Space.inset + 48)
                NavigationLink { PlanView() } label: {
                    CardRow(leading: { RowGlyph(name: access.state == .trial ? "hourglass" : "checkCircle") },
                            title: access.state == .trial ? Text("Free trial") : Text("Plan"),
                            detail: planDetail(access), trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier(access.state == .trial ? "owner.trial" : "owner.plan")
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.company")
    }

    /// The trial's end, and once it's close, the nudge to choose a plan.
    private func planDetail(_ access: WorkspaceAccess) -> Text {
        guard access.state == .trial, let ends = access.trialEndsAt else { return Text("Your plan and the App Store subscription") }
        let day = ends.formatted(.dateTime.month(.wide).day().year())
        if ends.timeIntervalSinceNow < 7 * 86_400 { return Text("Ends \(day). Choose a plan to keep NEVORA open.") }
        return Text("Ends \(day). No payment until you choose a plan.")
    }

    private var firstStepKey: String { "\(app.client.webOrigin.url.host ?? "")/\(owner.employee.id);" }

    /// A new company's first step, while the trial runs: add the team.
    private var showsFirstStep: Bool {
        (app.access ?? owner.access)?.state == .trial && !firstStepHidden.contains(firstStepKey)
    }

    private var firstStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                RowGlyph(name: "profile")
                VStack(alignment: .leading, spacing: 4) {
                    Text("First step: add your team").font(NV.Font.cardTitle).tracking(-0.2).foregroundStyle(NV.Color.ink)
                        .accessibilityAddTraits(.isHeader)
                    Text("Add the people who work for you. Then you can schedule them, and they sign in here with their own Employee ID.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                }
            }
            VStack(spacing: 4) {
                NavigationLink(value: TeamRoute.roster(adding: true)) {
                    HStack(spacing: 8) { Icon("plus", size: 18); Text("Add your first person") }
                }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("owner.firstStep.team")
                Button("Not now") { withMotion(Motion.leave) { firstStepHidden += firstStepKey } }
                    .font(NV.Font.bodySmallStrong).frame(maxWidth: .infinity, minHeight: NV.target)
                    .accessibilityIdentifier("owner.firstStep.hide")
            }
        }
        .card(padding: 18)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.firstStep")
    }

    private var manage: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("On the web"))
            Text("For now, build and publish the schedule on the web. It opens in Safari.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            webRow("Schedule", detail: "Build and publish the week", icon: "calendar", path: "/app/schedule", id: "owner.web.schedule")
        }
        .card(padding: 0)
    }

    private func webRow(_ title: LocalizedStringKey, detail: LocalizedStringKey, icon: String, path: String, id: String) -> some View {
        Button { openURL(app.client.webOrigin.endpoint(path)) } label: {
            CardRow(leading: { RowGlyph(name: icon) }, title: Text(title), detail: Text(detail), trailing: {
                Icon("external", size: 15).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .accessibilityHint(Text("Opens in Safari"))
        .accessibilityIdentifier(id)
    }
}
