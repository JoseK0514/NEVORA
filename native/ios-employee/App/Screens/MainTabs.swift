import SwiftUI
import NevoraEmployeeKit

enum AppTab: Hashable, CaseIterable { case home, schedule, time, requests, more }

/// Employee tabs (DESIGN.MD U1): Home, Schedule, Time, Requests, More.
struct MainTabs: View {
    let me: Me
    @Environment(AppModel.self) private var app
    @State private var tab: AppTab = .home
    @State private var home: HomeStore?
    @State private var schedule: ScheduleStore?
    @State private var timeOff: TimeOffStore?
    @State private var shiftChanges: ShiftChangeStore?
    @State private var hours: HoursStore?
    @State private var availability: AvailabilityStore?
    @State private var inbox: InboxStore?
    @State private var showingInbox = false
    @State private var showingAvailability = false
    @State private var turn = PageTurn()

    var body: some View {
        if let shiftChanges { tabs.environment(shiftChanges) } else { tabs }
    }

    private var tabs: some View {
        TabView(selection: $tab) {
            NavigationStack { if let home, let schedule, let inbox { HomeView(me: me, store: home, schedule: schedule, tab: $tab, inbox: inbox, openInbox: { showingInbox = true }) } }
                .tabItem { tabLabel("Home", icon: "house", selected: tab == .home) }
                .tag(AppTab.home)
            NavigationStack { if let schedule { ScheduleView(store: schedule) } }
                .tabItem { tabLabel("Schedule", icon: "calendar", selected: tab == .schedule) }
                .tag(AppTab.schedule)
            NavigationStack { if let hours, let schedule { TimeView(store: hours, schedule: schedule) } }
                .tabItem { tabLabel("Time", icon: "clock", selected: tab == .time) }
                .tag(AppTab.time)
            NavigationStack { if let timeOff, let schedule { RequestsView(store: timeOff, schedule: schedule) } }
                .tabItem { tabLabel("Requests", icon: "requests", selected: tab == .requests) }
                .tag(AppTab.requests)
            NavigationStack { if let availability { MoreView(me: me, availability: availability, showAvailability: $showingAvailability) } }
                .tabItem { tabLabel("More", icon: "more", selected: tab == .more) }
                .tag(AppTab.more)
        }
        .onAppear {
            if home == nil { home = HomeStore(app: app) }
            if schedule == nil { schedule = ScheduleStore(app: app) }
            if timeOff == nil { timeOff = TimeOffStore(app: app) }
            if shiftChanges == nil { shiftChanges = ShiftChangeStore(app: app) }
            if hours == nil { hours = HoursStore(app: app) }
            if availability == nil { availability = AvailabilityStore(app: app) }
            if inbox == nil { inbox = InboxStore(app: app, owner: false) }
        }
        .sheet(isPresented: $showingInbox) {
            if let inbox { InboxSheet(store: inbox, owner: false, go: go) }
        }
        .environment(\.pageTurn, turn)
        .onChange(of: tab) { old, new in
            let order = AppTab.allCases
            turn = PageTurn(count: turn.count + 1, forward: (order.firstIndex(of: new) ?? 0) > (order.firstIndex(of: old) ?? 0), at: .now)
        }
        // Time opens ready: its first week loads quietly once Home has had its turn, so the first visit doesn't build itself
        // on screen piece by piece.
        .task(id: hours == nil) {
            guard let hours, hours.currentWeekStart == nil else { return }
            try? await Task.sleep(for: .milliseconds(800))
            if hours.currentWeekStart == nil { await hours.start() }
        }
    }

    /// Where an opened notice leads. The sheet has closed by now.
    private func go(_ destination: InboxDestination) {
        switch destination {
        case .home: tab = .home
        case .requests: tab = .requests
        case .schedule(let week):
            tab = .schedule
            if let schedule { Task { await schedule.show(week) } }
        case .availability:
            tab = .more
            showingAvailability = true
        case .none: break
        }
    }

    private func tabLabel(_ title: LocalizedStringKey, icon: String, selected: Bool) -> some View {
        Label { Text(title) } icon: { Image("Icons/\(icon)\(selected ? ".fill" : "")").renderingMode(.template) }
    }
}

/// Shared screen chrome: canvas background, large Inter title.
struct ScreenTitle: View {
    let text: LocalizedStringKey
    var body: some View {
        Text(text).font(NV.Font.display).foregroundStyle(NV.Color.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

