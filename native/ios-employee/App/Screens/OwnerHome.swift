import SwiftUI
import NevoraEmployeeKit

/// Owner Home: Today in words on the band, then the setup checklist while the company isn't ready, what needs the
/// Owner, who is clocked in, and the week at a glance. The company's facts live on More. Today is read-only; punches
/// stay on the Clocker.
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
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize
    /// Companies (by host and Owner) whose setup checklist the Owner put away.
    @AppStorage("nevora.firstStep.hidden") private var firstStepHidden = ""
    @State private var thisWeek: String?
    @State private var showingPlan = false
    @State private var addingTablet = false

    var body: some View {
        #if DEBUG
        let _ = Self.resetsSetup
        #endif
        HeroScreen(refresh: refresh) {
            HeroTopBar(initials: initials, openProfile: { tab = .more }, bell: (inbox.unread, openInbox))
            HeroTitle(eyebrow: Text(verbatim: Format.longDay(Format.today(in: owner.profile.timeZone))),
                      title: Text("Hi, \(owner.employee.firstName)"), sub: Text(verbatim: owner.profile.workspace))
                .padding(.top, 14).arrive(0)
            strip.padding(.top, 18).arrive(1)
        } content: {
            if let setup, showsSetup(setup) { checklist(setup).arrive(1).transition(.inPlace) }
            needsYou.arrive(1)
            working.arrive(1)
            weekGlance.arrive(2)
            PushPrompt(owner: true).arrive(2)
            if let t = store.today.value {
                FreshnessLine(updated: t.observedAt, offline: store.today.error == .offline).frame(maxWidth: .infinity)
            }
        }
        .navigationDestination(isPresented: $showingPlan) { PlanView() }
        .sheet(isPresented: $addingTablet) { ClockerSetupSheet(team: team) { Task { await store.loadToday() } } }
        .task { await refresh(initial: true) }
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
        async let t: Void = store.loadToday()
        async let r: Void = store.loadRequests()
        async let n: Void = inbox.load()
        async let p: Void = team.load()
        async let w: String? = schedule.loadCurrent()
        async let c: Void = checklists.load(date: OwnerChecklistsStore.today(in: owner.profile.timeZone))
        async let o: Void = openShifts.load()
        if !initial { await app.confirm() }
        let (_, _, _, _, week, _, _) = await (t, r, n, p, w, c, o)
        if let week { thisWeek = week }
    }

    private var initials: String { "\(owner.employee.firstName.prefix(1))\(owner.employee.lastName.prefix(1))".uppercased() }
    private var access: WorkspaceAccess? { app.access ?? owner.access }
    private var week: OwnerWeek? { thisWeek.flatMap { schedule.week($0).value } }

    // MARK: Today, in words

    /// One sentence on the band for who is working now, and one for the day's shifts. Never a row of zeros.
    private var strip: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let t = store.today.value {
                headline(t).font(NV.Font.inter(17, .semibold, relativeTo: .headline)).foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true).contentTransition(.numericText())
                    .transition(.inPlace)
                if let detail = detail(t) {
                    detail.font(NV.Font.inter(14, .regular, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand)
                        .monospacedDigit().fixedSize(horizontal: false, vertical: true).contentTransition(.numericText())
                        .transition(.inPlace)
                }
            } else if store.today.error != nil {
                Text("Today didn’t load.").font(NV.Font.inter(17, .semibold, relativeTo: .headline)).foregroundStyle(.white)
                    .transition(.inPlace)
            } else {
                RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.16)).frame(width: 200, height: 20).padding(.vertical, 2)
                    .modifier(Shimmer())
                    .transition(.inPlace)
                RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.16)).frame(width: 140, height: 16).padding(.vertical, 2)
                    .modifier(Shimmer())
                    .transition(.inPlace)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .motion(Motion.settle, value: store.today.value.map { [$0.counts.clockedIn, $0.shifts.count] }) // Counts roll.
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("owner.today.strip")
    }

    private func headline(_ t: OwnerToday) -> Text {
        let n = t.counts.clockedIn
        if n == 0 { return t.shifts.isEmpty ? Text("No shifts today") : Text("No one is clocked in right now") }
        return n == 1 ? Text("1 person is clocked in") : Text("\(n) people are clocked in")
    }

    private func detail(_ t: OwnerToday) -> Text? {
        if t.shifts.isEmpty { return t.counts.clockedIn == 0 ? nil : Text("No shifts today") }
        let count = t.shifts.count == 1 ? String(localized: "1 shift today") : String(localized: "\(t.shifts.count) shifts today")
        let next = t.shifts.filter { $0.startAt > .now }.map(\.startAt).min()
            .map { String(localized: "Next starts at \(Format.clock($0, timeZone: t.timeZone))") }
        return Text(verbatim: Dotted.join([count, next]))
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
            Button { withMotion(Motion.leave) { firstStepHidden += setupKey } } label: {
                Text("Not now").font(NV.Font.bodySmallStrong)
                    .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
            }
            .buttonStyle(BareButtonStyle())
            .padding(.bottom, 6)
            .accessibilityIdentifier("owner.setup.hide")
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

    // MARK: Needs you

    private struct Ask: Identifiable { let id: String; let view: AnyView }

    @ViewBuilder private var needsYou: some View {
        if let t = store.today.value, let requests = store.requests.value {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Needs you"))
                let asks = asks(t, approvals: requests.timeOff.items.count + requests.shiftChanges.items.count,
                                fixes: requests.timeFixes.items.count)
                if asks.isEmpty {
                    Text("Nothing needs you right now.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                        .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                        .accessibilityIdentifier("owner.needs.none")
                        .transition(.inPlace)
                }
                ForEach(Array(asks.enumerated()), id: \.element.id) { index, ask in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    ask.view.transition(.inPlace)
                }
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.needs")
        } else if let error = store.today.error ?? store.requests.error {
            LoadProblem(error: error, failed: Text("Today didn’t load.")) { await refresh() }
        } else {
            RowsSkeleton(rows: 2)
        }
    }

    /// Approvals and time fixes, then open shift claims to confirm, then a week to publish, then shifts nobody clocked in for.
    private func asks(_ t: OwnerToday, approvals: Int, fixes: Int) -> [Ask] {
        var asks: [Ask] = []
        if approvals > 0 {
            asks.append(Ask(id: "requests", view: AnyView(
                Button { tab = .requests } label: {
                    CardRow(leading: { RowGlyph(name: "requests", tone: .warning) },
                            title: approvals == 1 ? Text("1 request to answer") : Text("\(approvals) requests to answer"),
                            trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.requests"))))
        }
        if fixes > 0 {
            asks.append(Ask(id: "fixes", view: AnyView(
                Button { tab = .requests } label: {
                    CardRow(leading: { RowGlyph(name: "clock", tone: .warning) },
                            title: fixes == 1 ? Text("1 time fix to review") : Text("\(fixes) time fixes to review"),
                            trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.fixes"))))
        }
        // Claims waiting for the Owner (open shifts): publishing that week confirms them, on the Open shifts page. Read from
        // the open shifts list until the server counts them in Today (open shifts handoff, item 3).
        if let board = openShifts.board.value, !openShifts.off, !board.waiting.isEmpty {
            let waiting = board.waiting
            let names = waiting.compactMap { $0.claimant?.name }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
            let detail = waiting.count == 1
                ? [waiting[0].claimant?.name, OpenShiftWords.when(waiting[0])].compactMap { $0 }.joined(separator: "\n")
                : names.prefix(3).joined(separator: ", ") + (names.count > 3 ? String(localized: " and \(names.count - 3) more") : "")
            asks.append(Ask(id: "claims", view: AnyView(
                NavigationLink { OwnerOpenShiftsView(store: openShifts, schedule: schedule) } label: {
                    CardRow(leading: { RowGlyph(name: "pickUp", tone: .warning) },
                            title: waiting.count == 1 ? Text("1 claim to confirm") : Text("\(waiting.count) claims to confirm"),
                            detail: detail.isEmpty ? nil : Text(verbatim: detail),
                            trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.claims"))))
        }
        if let week, week.publish.needed {
            let drafts = week.draftCount, held = week.publish.heldChanges
            let detail = Dotted.join([drafts == 0 ? nil : drafts == 1 ? String(localized: "1 draft shift") : String(localized: "\(drafts) draft shifts"),
                                      held == 0 ? nil : held == 1 ? String(localized: "1 change people haven’t seen") : String(localized: "\(held) changes people haven’t seen")])
            asks.append(Ask(id: "publish", view: AnyView(
                Button { openWeek(week.weekStart) } label: {
                    CardRow(leading: { RowGlyph(name: "calendar", tone: .warning) }, title: Text("Publish this week"),
                            detail: detail.isEmpty ? nil : Text(verbatim: detail),
                            trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.publish"))))
        }
        if t.clockerRegistered == false, let setup, !showsSetup(setup) {
            asks.append(Ask(id: "clocker", view: AnyView(
                step("Set up the Clocker", icon: "clock", done: false, id: "owner.today.noClocker") { addingTablet = true })))
        }
        let today = OwnerChecklistsStore.today(in: owner.profile.timeZone)
        let late = checklists.date == today ? checklists.tasks.filter { $0.isOverdue() } : []
        if !late.isEmpty {
            asks.append(Ask(id: "checklists", view: AnyView(
                NavigationLink { OwnerChecklistsView(store: checklists, timeZone: owner.profile.timeZone) } label: {
                    CardRow(leading: { RowGlyph(name: "checklist", tone: .warning) },
                            title: late.count == 1 ? Text("1 checklist is late") : Text("\(late.count) checklists are late"),
                            detail: Text(verbatim: late.prefix(3).map(\.title).joined(separator: ", ")),
                            trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.checklists"))))
        }
        for shift in t.missed {
            asks.append(Ask(id: "missed.\(shift.id)", view: AnyView(
                CardRow(leading: { RowGlyph(name: "warning", tone: .warning) },
                        title: Text("\(shift.employeeName) hasn’t clocked in"),
                        detail: Text("Shift started \(Format.clock(shift.startAt, timeZone: t.timeZone)) · \(shift.locationName)"), trailing: { EmptyView() })
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("owner.needs.missed"))))
        }
        return asks
    }

    // MARK: Clocked in

    /// Names only: the band already says how many.
    @ViewBuilder private var working: some View {
        if let t = store.today.value, !t.working.isEmpty || t.counts.clockedIn > t.working.count {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Clocked in now"))
                ForEach(Array(t.working.enumerated()), id: \.element.id) { index, shift in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    CardRow(leading: { RowGlyph(name: "clock", tone: .success) }, title: Text(verbatim: shift.employeeName),
                            detail: Text(verbatim: Dotted.join([shift.firstClockInAt.map { String(localized: "Since \(Format.clock($0, timeZone: t.timeZone))") }, shift.locationName])),
                            trailing: { if shift.status == "on_break" { StatusChip(text: "On break", tone: .wait) } })
                        .accessibilityElement(children: .combine)
                }
                let unscheduled = max(0, t.counts.clockedIn - t.working.count)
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
        }
    }

    // MARK: The week

    @ViewBuilder private var weekGlance: some View {
        if let week {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("This week")) {
                    Text(verbatim: Format.weekRange(week.weekStart)).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                ForEach(Array((0..<7).compactMap { CalendarMath.addDays($0, to: week.weekStart) }.enumerated()), id: \.element) { index, day in
                    if index > 0 { RowDivider(inset: NV.Space.inset) }
                    dayRow(day, week: week)
                }
            }
            .padding(.bottom, 6)
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.week")
        } else if let error = schedule.firstLoadError ?? thisWeek.flatMap({ schedule.week($0).error }) {
            LoadProblem(error: error, failed: Text("This week didn’t load.")) { thisWeek = await schedule.loadCurrent() ?? thisWeek }
        } else if store.today.value != nil {
            RowsSkeleton(rows: 3)
        }
    }

    /// The day, its shifts and hours, and a Draft chip while any of them isn't published. Opens the week on Schedule.
    private func dayRow(_ day: String, week: OwnerWeek) -> some View {
        let shifts = week.shifts.filter { $0.date == day }
        let today = day == week.today
        let hours = Format.hours(minutes: shifts.reduce(0) { $0 + $1.minutes })
        let summary: Text = shifts.isEmpty ? Text("No shifts") : shifts.count == 1 ? Text("1 shift · \(hours)\u{00A0}h") : Text("\(shifts.count) shifts · \(hours)\u{00A0}h")
        let name = Text(verbatim: "\(Format.weekday(day, style: .abbreviated)) \(Format.dayNumber(day))")
        let large = typeSize.isAccessibilitySize
        return Button { openWeek(week.weekStart) } label: {
            (large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 12))) {
                HStack(spacing: 6) {
                    name.font(today ? NV.Font.bodySmallStrong : NV.Font.bodySmall).foregroundStyle(today ? NV.Color.tealPress : NV.Color.ink)
                    if today { Text("Today").font(NV.Font.meta).foregroundStyle(NV.Color.tealPress) }
                }
                .frame(minWidth: large ? nil : 104, alignment: .leading)
                summary.font(NV.Font.bodySmall).foregroundStyle(shifts.isEmpty ? NV.Color.grey : NV.Color.ink2).monospacedDigit()
                    .frame(maxWidth: .infinity, alignment: .leading)
                if shifts.contains(where: { $0.state != .published }) { StatusChip(text: "Draft", tone: .wait) }
            }
            .padding(.horizontal, NV.Space.inset).frame(minHeight: NV.target)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text("Opens this week on Schedule"))
        .accessibilityIdentifier("owner.week.\(day)")
    }
}
