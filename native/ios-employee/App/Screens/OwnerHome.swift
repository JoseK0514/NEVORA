import SwiftUI
import NevoraEmployeeKit

/// Owner Home (mock v2, Direction B, Jose's pick on Dec 8, 2026): the band, the setup checklist while the company isn't
/// ready, Today on deep teal (how many are in, who, and the one person who needs a look), then "For you today", every
/// decision and job in one ordered list. The company's facts live on More. Today is read-only; punches stay on the Clocker.
struct OwnerHomeView: View {
    let owner: OwnerMe
    let store: OwnerStore
    let schedule: OwnerScheduleStore
    let team: TeamStore
    let checklists: OwnerChecklistsStore
    /// Shared with Schedule (OwnerTabs): a claim waiting for the Owner shows here until a publish confirms it.
    let openShifts: OpenShiftsStore
    @Binding var tab: OwnerTab
    let inbox: InboxStore
    let openInbox: () -> Void
    /// Opens Add person on the Team tab.
    let addPerson: () -> Void
    /// Opens the Schedule tab on a week.
    let openWeek: (String) -> Void
    /// Opens the Schedule tab on one day, in the day view.
    let openDay: (String) -> Void
    /// Opens Requests; with an `OwnerItem` id, that request's decision sheet too.
    var openRequest: (String?) -> Void = { _ in }
    @Environment(AppModel.self) private var app
    /// Companies (by host and Owner) whose setup checklist the Owner put away.
    @AppStorage("nevora.firstStep.hidden") private var firstStepHidden = ""
    @State private var thisWeek: String?
    @State private var showingPlan = false
    @State private var addingTablet = false
    /// Last week's timecards, for "Approve timecards".
    @State private var timecards: OwnerTimecardSummary?
    /// The last timecard read failed: Home says so instead of "all caught up" (Codex Build 9 verification, Dec 10, 2026).
    @State private var timecardsFailed = false
    @State private var pushed: OwnerHomePush?

    var body: some View {
        #if DEBUG
        let _ = Self.resetsSetup
        #endif
        HeroScreen(refresh: refresh) {
            HeroTopBar(profile: true, bell: (inbox.unread, openInbox), help: "")
            HeroTitle(eyebrow: Text(verbatim: Dotted.join([Format.longDay(Format.today(in: owner.profile.timeZone)), owner.profile.workspace])),
                      title: Text("Hi, \(owner.employee.firstName)"))
                .padding(.top, 14).arrive(0)
        } content: {
            if let setup, showsSetup(setup) { checklist(setup).arrive(1).transition(.inPlace) }
            todayCard.arrive(1)
            forYou.arrive(2)
            PushPrompt(owner: true).arrive(2)
            if let t = store.today.value {
                FreshnessLine(updated: t.observedAt, offline: store.today.error == .offline, partial: homePartial).frame(maxWidth: .infinity)
            }
        }
        .navigationDestination(isPresented: $showingPlan) { PlanView() }
        .navigationDestination(item: $pushed) { screen in
            switch screen {
            case .claims: OwnerOpenShiftsView(store: openShifts, schedule: schedule)
            case .checklists: OwnerChecklistsView(store: checklists, timeZone: owner.profile.timeZone)
            case .timecards(let week): TimecardsView(timeZone: owner.profile.timeZone, startWeek: week)
            }
        }
        .sheet(isPresented: $addingTablet) { ClockerSetupSheet(team: team) { Task { await store.loadToday() } } }
        .task { await refresh(initial: true) }
        .onChange(of: pushed) { old, new in
            guard let old, new == nil else { return }
            switch old {
            case .claims: Task { await loadClaimCount() }
            case .timecards: Task { await loadTimecards() }
            case .checklists: break
            }
        }
    }

    #if DEBUG
    /// UI tests start with the setup checklist showing again, whatever an earlier run put away.
    private static let resetsSetup: Void = {
        if ProcessInfo.processInfo.arguments.contains("-nevora-reset-setup") { UserDefaults.standard.removeObject(forKey: "nevora.firstStep.hidden") }
    }()
    #endif

    private func refresh() async { await refresh(initial: false) }
    private func refresh(initial: Bool) async {
        if initial && store.today.value != nil { return }
        async let t: Void = loadClaimCount()
        async let r: Void = store.loadRequests()
        async let n: Void = inbox.load()
        async let p: Void = team.load()
        async let w: String? = schedule.loadCurrent()
        async let c: Void = checklists.load(date: OwnerChecklistsStore.today(in: owner.profile.timeZone))
        if !initial { await app.confirm() }
        let (_, _, _, _, week, _) = await (t, r, n, p, w, c)
        if let week { thisWeek = week }
        async let next: Void = loadNextWeek()
        async let cards: Void = loadTimecards()
        _ = await (next, cards)
    }

    private func loadClaimCount() async {
        await store.loadToday()
        if store.today.value?.pendingOpenShiftClaims == nil { await openShifts.load() }
    }

    private var access: WorkspaceAccess? { app.access ?? owner.access }
    private var week: OwnerWeek? { thisWeek.flatMap { schedule.week($0).value } }
    private var nextMonday: String? { thisWeek.flatMap { CalendarMath.addWeeks(1, to: $0) } }
    private var lastMonday: String? { thisWeek.flatMap { CalendarMath.addWeeks(-1, to: $0) } }
    /// Something on Home didn't load: the requests (or a part of them) or the timecard check.
    /// A failed refresh counts even when earlier requests still show (Codex RC audit, Dec 10, 2026: old counts sat under a
    /// green "Updated").
    private var homePartial: Bool {
        if store.requests.error != nil || timecardsFailed || checklistsFailed { return true }
        guard let requests = store.requests.value else { return false }
        return requests.timeOff == .unavailable || requests.shiftChanges == .unavailable || requests.timeFixes == .unavailable
    }
    /// Today's checklists didn't load (a workplace without checklists, or one this Owner can't open, isn't a failure).
    private var checklistsFailed: Bool {
        guard let error = checklists.day.error else { return false }
        return !checklists.unsupported && error != .denied
    }

    /// Reads again only what failed: requests, last week's timecards, today's checklists.
    private func retryMissing() async {
        let today = OwnerChecklistsStore.today(in: owner.profile.timeZone)
        let (requests, cards, lists) = (store.requests.error != nil || store.requests.value.map { $0.timeOff == .unavailable || $0.shiftChanges == .unavailable || $0.timeFixes == .unavailable } == true,
                                        timecardsFailed, checklistsFailed)
        async let r: Void = requests ? store.loadRequests() : ()
        async let t: Void = cards ? loadTimecards() : ()
        async let c: Void = lists ? checklists.load(date: today) : ()
        _ = await (r, t, c)
    }
    private var nextWeek: OwnerWeek? { nextMonday.flatMap { schedule.week($0).value } }

    private func loadNextWeek() async {
        guard let nextMonday else { return }
        await schedule.load(nextMonday)
    }

    /// Last week's timecards: the week an Owner approves once it's over. A failed read keeps what Home last knew and
    /// says the check failed, so an empty list never reads as nothing to approve.
    private func loadTimecards() async {
        guard let lastMonday else { return }
        do {
            timecards = try await app.client.ownerTimecardSummary(week: lastMonday)
            timecardsFailed = false
        } catch is CancellationError {
        } catch {
            timecardsFailed = true
        }
    }

    // MARK: Today

    @ViewBuilder private var todayCard: some View {
        if let t = store.today.value {
            OwnerTodayCard(today: t, nextShiftDay: nextShiftDay(t), openDay: openDay)
        } else if let error = store.today.error {
            OwnerTodayProblem(error: error) { await store.loadToday() }
        } else {
            OwnerTodaySkeleton()
        }
    }

    /// The next day after today with shifts, this week or next.
    private func nextShiftDay(_ t: OwnerToday) -> String? {
        let days = [week, nextWeek].compactMap { $0 }.flatMap(\.shifts).map(\.date).filter { $0 > t.today }
        return days.min()
    }

    // MARK: Setup

    struct Setup { var people: Bool; var clocker: Bool; var published: Bool; var plan: Bool
        var done: Int { [people, clocker, published, plan].filter { $0 }.count }
    }

    /// Known only once Today, the Team and this week have loaded, so a step never shows as undone and then flips.
    private var setup: Setup? {
        guard let t = store.today.value, let people = team.team.value?.people, let week, let access, access.state != .unknown else { return nil }
        return Setup(people: people.filter(\.active).count > 1,
                     clocker: t.clockerRegistered == true,
                     published: week.locations.contains { $0.status == .published },
                     plan: access.state == .paid)
    }

    private var setupKey: String { "\(app.client.webOrigin.url.host ?? "")/\(owner.employee.id);" }
    private func showsSetup(_ setup: Setup) -> Bool { setup.done < 4 && !firstStepHidden.contains(setupKey) }

    private func checklist(_ setup: Setup) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Set up your company")) {
                Text("\(setup.done) of 4 done").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
            }
            step("Add your people", icon: "team", done: setup.people, id: "owner.setup.people") { addPerson() }
            RowDivider(inset: NV.Space.inset + 48)
            step("Set up the Clocker", icon: "clock", done: setup.clocker, id: "owner.setup.clocker") { addingTablet = true }
            RowDivider(inset: NV.Space.inset + 48)
            step("Publish your first week", icon: "calendar", done: setup.published, id: "owner.setup.publish") { tab = .schedule }
            RowDivider(inset: NV.Space.inset + 48)
            step("Choose a plan", icon: "checkCircle", done: setup.plan, id: "owner.setup.plan") { showingPlan = true }
            // Teal words, 44 pt tall, built like Schedule's Add shift (which the audit reads at its true 6:1), centred
            // under the steps with white all round.
            Button { withMotion(Motion.leave) { firstStepHidden += setupKey } } label: {
                Text("Hide this list").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .padding(.horizontal, 4).frame(minHeight: NV.target)
                    .contentShape(Rectangle())
            }
            .buttonStyle(PressableStyle())
            .accessibilityIdentifier("owner.setup.hide")
            .frame(maxWidth: .infinity)
            .padding(.top, 4).padding(.bottom, 10)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.setup")
    }

    private func step(_ title: LocalizedStringKey, icon: String, done: Bool, external: Bool = false, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { stepRow(title, icon: icon, done: done, external: external) }
            .buttonStyle(RowPressStyle())
            .accessibilityValue(done ? Text("Done") : Text(verbatim: ""))
            .accessibilityHint(external ? Text("Opens in Safari") : Text(verbatim: ""))
            .accessibilityIdentifier(id)
    }

    /// A done step keeps its way in (to add more people, or change the plan) and shows a green check instead of its icon.
    private func stepRow(_ title: LocalizedStringKey, icon: String, done: Bool, external: Bool) -> some View {
        CardRow(leading: { done ? RowGlyph(name: "check", tone: .success) : RowGlyph(name: icon) },
                title: Text(title), trailing: {
            Icon(external ? "external" : "caretRight", size: external ? 15 : 14).foregroundStyle(NV.Color.chevron)
        })
    }

    // MARK: For you today

    @ViewBuilder private var forYou: some View {
        if let requests = store.requests.value, store.today.value != nil {
            // A section that didn't load is never "all caught up" (Codex inspection, Dec 10).
            OwnerForYouCard(todos: todos(requests),
                            missing: .init(requests: requests.timeOff == .unavailable || requests.shiftChanges == .unavailable || requests.timeFixes == .unavailable,
                                           timecards: timecardsFailed, stale: store.requests.error != nil, checklists: checklistsFailed),
                            retry: { await retryMissing() }) { pushed = $0 }
        } else if let error = store.requests.error, store.today.value != nil {
            // Both reads failed on a cold start: both are named (Codex RC audit, Dec 10, 2026).
            LoadProblem(error: error, failed: timecardsFailed ? Text("Requests and last week’s timecards didn’t load.") : Text("Requests didn’t load.")) {
                await retryMissing()
            }
            .accessibilityIdentifier("owner.needs.failed")
        } else if store.today.error == nil {
            RowsSkeleton(rows: 3)
        }
    }

    /// People waiting on an answer first (time off, shift changes, time fixes, claims, late checklists), then the Owner's own
    /// jobs (publish, timecards, next week, the Clocker).
    private func todos(_ requests: OwnerRequests) -> [OwnerTodo] {
        var list: [OwnerTodo] = []
        let timeOff = requests.timeOff.items, changes = requests.shiftChanges.items, fixes = requests.timeFixes.items
        if !timeOff.isEmpty {
            list.append(OwnerTodo(id: "requests", kind: .waiting,
                                  title: timeOff.count == 1 ? Text("Answer a time off request") : Text("Answer time off"),
                                  detail: Self.names(timeOff.map(\.employeeName)), count: timeOff.count,
                                  destination: .action { openRequest(Self.only(timeOff.map(OwnerItem.timeOff))) }))
        }
        if !changes.isEmpty {
            let cantWork = changes.allSatisfy(\.isCantWork), swaps = changes.allSatisfy { !$0.isCantWork }
            let title: Text = cantWork ? (changes.count == 1 ? Text("Answer a can’t work") : Text("Answer can’t work"))
                : swaps ? (changes.count == 1 ? Text("Answer a swap") : Text("Answer swaps"))
                : Text("Answer swaps and can’t work")
            list.append(OwnerTodo(id: "changes", kind: .waiting, title: title,
                                  detail: Self.names(changes.map(\.employeeName)), count: changes.count,
                                  destination: .action { openRequest(Self.only(changes.map(OwnerItem.change))) }))
        }
        if !fixes.isEmpty {
            list.append(OwnerTodo(id: "fixes", kind: .waiting,
                                  title: fixes.count == 1 ? Text("Review a time fix") : Text("Review time fixes"),
                                  detail: Self.names(fixes.map(\.employeeName)), count: fixes.count,
                                  destination: .action { openRequest(Self.only(fixes.map(OwnerItem.fix))) }))
        }
        // Today counts claims waiting for the Owner. Earlier backends give us the count through the Open shifts board.
        let waiting = openShifts.off ? [] : (openShifts.board.value?.waiting ?? [])
        let claims = store.today.value?.pendingOpenShiftClaims ?? waiting.count
        if claims > 0 {
            list.append(OwnerTodo(id: "claims", kind: .waiting,
                                  title: claims == 1 ? Text("Confirm an open shift claim") : Text("Confirm open shift claims"),
                                  detail: waiting.count == claims ? Self.names(waiting.compactMap { $0.claimant?.name }) : "",
                                  count: claims,
                                  destination: .push(.claims)))
        }
        let today = OwnerChecklistsStore.today(in: owner.profile.timeZone)
        let late = checklists.date == today ? checklists.tasks.filter { $0.isOverdue() } : []
        if !late.isEmpty {
            list.append(OwnerTodo(id: "checklists", kind: .waiting,
                                  title: late.count == 1 ? Text("1 checklist is late") : Text("\(late.count) checklists are late"),
                                  detail: Format.names(late.prefix(3).map(\.title)), count: late.count,
                                  destination: .push(.checklists)))
        }
        if let week, week.publish.needed {
            list.append(OwnerTodo(id: "publish", kind: .yours, title: Text("Publish this week"),
                                  detail: Self.unseen(week), destination: .action { openWeek(week.weekStart) }))
        }
        if let cards = timecards, cards.week.startDate == lastMonday, cards.ready > 0 {
            let hours = Format.hours(minutes: cards.recordedMinutes)
            list.append(OwnerTodo(id: "timecards", kind: .yours,
                                  title: cards.ready == 1 ? Text("Approve a timecard") : Text("Approve timecards"),
                                  // The count badge carries how many are ready; the line doesn't repeat it (Codex inspection, Dec 10).
                                  detail: Dotted.join([String(localized: "Last week"), "\(hours)\u{00A0}h"]),
                                  count: cards.ready, destination: .push(.timecards(week: cards.week.startDate))))
        }
        if let week, let nextMonday, let next = nextWeek, Self.dayIndex(of: week.today, in: week.weekStart) >= 3 {
            if next.shifts.isEmpty {
                list.append(OwnerTodo(id: "nextWeek", kind: .yours, title: Text("Build next week"),
                                      detail: Dotted.join([Format.weekRange(nextMonday), String(localized: "Not started")]),
                                      destination: .action { openWeek(nextMonday) }))
            } else if next.publish.needed {
                list.append(OwnerTodo(id: "nextWeek", kind: .yours, title: Text("Publish next week"),
                                      detail: Self.unseen(next), destination: .action { openWeek(nextMonday) }))
            }
        }
        if store.today.value?.clockerRegistered == false, let setup, !showsSetup(setup) {
            list.append(OwnerTodo(id: "clocker", kind: .yours, title: Text("Set up the Clocker"),
                                  detail: String(localized: "So people can clock in on a tablet"),
                                  destination: .action { addingTablet = true }))
        }
        return list
    }

    /// The one request a row stands for opens itself (clean-up pass, Dec 10, 2026); several open the list on Requests,
    /// where they sit side by side.
    static func only(_ items: [OwnerItem]) -> String? { items.count == 1 ? items[0].id : nil }

    /// "Luis Ortiz, Pedro Santiago" or "Luis Ortiz, Pedro Santiago and 2 more": each name once, in order.
    static func names(_ all: [String]) -> String? {
        let unique = all.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        guard !unique.isEmpty else { return nil }
        // "Luis and Pedro"; past two, "Luis, Pedro and 2 more".
        guard unique.count > 2 else { return Format.names(unique) }
        return String(localized: "\(unique.prefix(2).joined(separator: ", ")) and \(unique.count - 2) more")
    }

    /// "2 shifts people can’t see yet · 1 change people haven’t seen".
    static func unseen(_ week: OwnerWeek) -> String? {
        let drafts = week.draftCount, held = week.publish.heldChanges
        let line = Dotted.join([drafts == 0 ? nil : drafts == 1 ? String(localized: "1 shift people can’t see yet") : String(localized: "\(drafts) shifts people can’t see yet"),
                                held == 0 ? nil : held == 1 ? String(localized: "1 change people haven’t seen") : String(localized: "\(held) changes people haven’t seen")])
        return line.isEmpty ? nil : line
    }

    /// Monday is 0.
    static func dayIndex(of day: String, in monday: String) -> Int {
        CalendarMath.weekDates(monday).firstIndex(of: day) ?? 0
    }
}
