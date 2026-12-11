import SwiftUI
import NevoraEmployeeKit

/// Time: one Monday-to-Sunday timecard per page, turned like Schedule's weeks (iPhone finding: period navigation should
/// turn like pages). This week's page also shows the shift running now. Breaks are shown, never deducted; there is no
/// overtime figure because NEVORA keeps none.
struct TimeView: View {
    let store: HoursStore
    /// The published schedule, for this week's estimate.
    let schedule: ScheduleStore
    /// Hours or My pay. Pay shows once the company shares pay stubs; a notice about a new stub opens it.
    @Binding var section: TimeSection
    @State private var pay: PayStubsStore?
    /// Set by Home's Needs you: the time fix to open as Time appears.
    var openFix: Binding<String?> = .constant(nil)
    @State private var visible: String?
    @State private var pageTurns = 0
    @State private var fixing: CorrectionTarget?
    @State private var openedFix: Correction?
    @State private var openedPunch: OpenedPunch?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if section == .pay, let pay { MyPayView(store: pay, section: $section) } else { hours }
        }
        .toolbar(.hidden, for: .navigationBar)
        .task {
            if pay == nil { pay = PayStubsStore(app: app) }
            if pay?.list.value == nil { await pay?.load() }
        }
    }

    /// The switch shows only while pay stubs are on, so a company that doesn't use them sees Time as before.
    private var paySwitch: Binding<TimeSection>? {
        guard let pay, !pay.off, pay.list.value != nil else { return nil }
        return $section
    }

    private var hours: some View {
        Group {
            if store.pages.isEmpty {
                HeroScreen(refresh: { await store.start() }) {
                    HeroTopBar(profile: true, help: "clock")
                    HeroTitle(title: Text("Time"), reserveSub: true).padding(.top, 10)
                    if let paySwitch { HoursPaySwitch(section: paySwitch).padding(.top, 16) }
                    WeekCardPlaceholder().padding(.top, 16)
                } content: {
                    if let error = store.now.error { ScheduleProblem(error: error, failed: Text("Your hours didn’t load.")) { await store.start() } } else { WeekSkeleton() }
                }
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 0) {
                        ForEach(store.pages, id: \.self) { start in
                            TimeWeekPage(weekStart: start, store: store, schedule: schedule, visible: start == visible, turn: turn,
                                         fix: { fixing = $0 }, open: { openedFix = $0 },
                                         openPunch: { openedPunch = OpenedPunch(entry: $0, timeZone: $1) }, paySwitch: paySwitch)
                                .containerRelativeFrame(.horizontal)
                                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                    content
                                        .scaleEffect(reduceMotion || phase.isIdentity ? 1 : 0.94)
                                        .rotation3DEffect(.degrees(reduceMotion ? 0 : phase.value * -8), axis: (x: 0, y: 1, z: 0),
                                                          anchor: phase.value < 0 ? .trailing : .leading, perspective: 0.6)
                                        .opacity(phase.isIdentity ? 1 : reduceMotion ? 0 : 0.6)
                                }
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.paging)
                .scrollIndicators(.hidden)
                .scrollPosition(id: $visible)
                .scrollClipDisabled()
                .background(NV.Color.Band.deep.ignoresSafeArea())
            }
        }
        .feedback(.selection, trigger: pageTurns)
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $fixing) { target in CorrectionSheet(target: target, store: store) }
        .task(id: openFix.wrappedValue) {
            guard let id = openFix.wrappedValue else { return }
            if store.corrections.value == nil { await store.refresh() }
            if let list = store.corrections.value, let fix = (list.waiting + list.decided).first(where: { $0.id == id }) { openedFix = fix }
            openFix.wrappedValue = nil
        }
        .sheet(item: $openedFix) { fix in CorrectionDetailSheet(fix: fix, timeZone: store.corrections.value?.timeZone ?? "UTC") }
        .sheet(item: $openedPunch) { punch in PunchDetailSheet(entry: punch.entry, timeZone: punch.timeZone, store: store) }
        .task {
            if store.currentWeekStart == nil { await store.start() }
            if visible == nil { visible = store.selectedWeek ?? store.currentWeekStart }
        }
        .onChange(of: store.currentWeekStart) { _, current in if visible == nil { visible = current } }
        // A time fix that waited on the phone went out: show NEVORA's record of it.
        .onChange(of: app.pendingDelivered) { _, _ in Task { await store.refresh() } }
        .motion(Motion.arrive, value: app.pending)
        .onChange(of: visible) { _, week in
            guard let week, week != store.selectedWeek else { return }
            Task { await store.show(week) }
            pageTurns += 1
            UIAccessibility.post(notification: .pageScrolled, argument: Format.weekRange(week))
        }
    }

    private func turn(to week: String) {
        if reduceMotion { visible = week } else { withMotion(Motion.page) { visible = week } }
    }
}

/// The week card's footprint while the first week loads, so the page below doesn't move when it arrives.
struct WeekCardPlaceholder: View {
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 6) {
                Capsule().fill(.white.opacity(0.22)).frame(width: 110, height: 13)
                Capsule().fill(.white.opacity(0.14)).frame(width: 64, height: 10)
            }
            Spacer()
            Color.clear.frame(width: NV.target, height: NV.target)
        }
        .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 10)
        .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// A punch opened from its row, with its week's zone.
struct OpenedPunch: Identifiable {
    let entry: HoursEntry
    let timeZone: String
    var id: String { entry.id }
}

/// What a time fix is for: a recorded punch, or time that was never recorded.
enum CorrectionTarget: Identifiable, Hashable {
    case entry(HoursEntry)
    case missing(day: String)
    var id: String {
        switch self {
        case .entry(let e): "entry:\(e.id)"
        case .missing(let day): "missing:\(day)"
        }
    }
}

struct TimeWeekPage: View {
    let weekStart: String
    let store: HoursStore
    let schedule: ScheduleStore
    let visible: Bool
    let turn: (String) -> Void
    let fix: (CorrectionTarget) -> Void
    let open: (Correction) -> Void
    let openPunch: (HoursEntry, String) -> Void
    var paySwitch: Binding<TimeSection>? = nil
    @Environment(AppModel.self) private var app

    private var isThisWeek: Bool { weekStart == store.currentWeekStart }

    var body: some View {
        let state = store.week(weekStart)
        HeroScreen(refresh: {
            // A pull is also a nudge to send a time fix still waiting on the phone.
            await app.sendPending()
            async let hours: Void = store.refresh()
            async let shifts: Void = isThisWeek ? schedule.reload(weekStart) : ()
            _ = await (hours, shifts)
        }) {
            HeroTopBar(profile: true, help: "clock")
            HeroTitle(title: Text("Time"), sub: state.value.map(summary), subID: visible ? "time.summary" : "", reserveSub: true)
                .padding(.top, 10)
            if let paySwitch { HoursPaySwitch(section: paySwitch).padding(.top, 16) }
            weekCard.padding(.top, 16)
        } content: {
            if isThisWeek, let now = store.now.value { NowCard(now: now).arrive(0)
                // A container, so its identifier doesn't replace its rows' own (time.now.where).
                .accessibilityElement(children: .contain).accessibilityIdentifier(visible ? "time.now" : "") }
            if let week = state.value {
                // A real drop says so, with what loaded earlier still showing. (A cancelled read is no error at all.)
                if let error = state.error {
                    StaleNote(error: error, stale: Text("This week didn’t refresh.")) { await store.show(weekStart) }
                }
                WeekHours(week: week, waiting: store.corrections.value?.waiting ?? [], visible: visible,
                          open: { openPunch($0, week.timeZone) }, ask: { fix(.entry($0)) },
                          fixMissing: week.status == .finalized ? nil : { fix(.missing(day: min(Format.today(in: week.timeZone), week.end))) })
                    .arrive(1)
            } else if let error = state.error {
                ScheduleProblem(error: error, failed: Text("Your hours didn’t load.")) { await store.show(weekStart) }
            } else {
                WeekSkeleton()
            }
            if isThisWeek && visible {
                PendingCard(kinds: [.timeFix], timeZone: store.now.value?.timeZone ?? TimeZone.current.identifier, prefix: "time")
                    .arrive(3).transition(.inPlace)
                FixesCard(store: store, open: open).arrive(3).transition(.inPlace)
            }
        }
        .task {
            await store.ensure(weekStart)
            if isThisWeek { await schedule.ensure(weekStart) }
        }
    }

    /// This week: about how many hours it comes to with the shifts still ahead, then what's recorded. Past weeks, and a
    /// week with nothing left on the schedule: what's recorded, with its breaks.
    private func summary(_ week: HoursWeek) -> Text {
        if isThisWeek, let shifts = schedule.week(weekStart).value?.shifts {
            let remaining = WeekEstimate.remainingSeconds(shifts, from: week.start, through: week.end, timeZone: week.timeZone,
                                                          now: .now, clockedIn: store.now.value?.current != nil)
            if remaining > 0 {
                let total = WeekEstimate.total(recorded: week.seconds, remaining: remaining)
                return Text("About \(Format.duration(seconds: total)) this week · \(Format.duration(seconds: week.seconds)) so far")
            }
        }
        return week.breakSeconds > 0
            ? Text("\(Format.duration(seconds: week.seconds)) · \(Format.duration(seconds: week.breakSeconds)) of breaks")
            : Text(verbatim: Format.duration(seconds: week.seconds))
    }

    private var weekCard: some View {
        let pages = store.pages, index = pages.firstIndex(of: weekStart)
        return WeekPager(weekStart: weekStart, current: store.currentWeekStart,
                         previous: index.flatMap { $0 > 0 ? pages[$0 - 1] : nil },
                         next: index.flatMap { $0 + 1 < pages.count ? pages[$0 + 1] : nil },
                         ids: visible ? "time" : nil, turn: turn)
            .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 10)
            .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

/// The shift running now with a live clock, or today's recorded total.
struct NowCard: View {
    let now: HoursNow
    /// Time's feature card; `featureCard()` sets the colours for its children, not for this view.
    private let surface = SurfaceInk.feature
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Right now")) {
                if let current = now.current {
                    if current.breaks.contains(where: { $0.endAt == nil }) { StatusChip(text: "On break", tone: .wait) }
                    else { StatusChip(text: "Clocked in", tone: .done) }
                }
            }
            if let current = now.current {
                // Ticks on the minute counted from the clock-in, so the figure turns over when a minute passes, and rolls
                // to the new value (defect E-09).
                TimelineView(.periodic(from: current.startAt, by: 60)) { context in
                    let elapsed = Int(context.date.timeIntervalSince(current.startAt))
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: Format.duration(seconds: max(elapsed, current.seconds)))
                            .font(NV.Font.figure).foregroundStyle(surface.ink).monospacedDigit()
                            .contentTransition(.numericText())
                            .motion(Motion.settle, value: max(elapsed, current.seconds) / 60)
                        Text("Since \(Format.clock(current.startAt, timeZone: now.timeZone)) · \(current.locationName)")
                            .font(NV.Font.meta).foregroundStyle(surface.grey)
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                .accessibilityElement(children: .combine)
            } else {
                // Punches happen on the Clocker, not on the phone; say where, so nobody hunts for a clock-in button here.
                VStack(alignment: .leading, spacing: 4) {
                    Group {
                        if now.todaySeconds > 0 { Text("Not clocked in. \(Format.duration(seconds: now.todaySeconds)) recorded today.") }
                        else { Text("Not clocked in. No time recorded today.") }
                    }
                    .font(NV.Font.bodySmall).foregroundStyle(surface.ink2)
                    Text("Clock in and out on the Clocker at work.").font(NV.Font.meta).foregroundStyle(surface.grey)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .font(NV.Font.bodySmall).foregroundStyle(surface.ink)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("time.now.where")
            }
        }
        .featureCard(padding: 0)
    }
}

/// The week's punches, one row each, newest day last. Each row opens its punch; a finished recorded punch with no
/// change waiting also offers Fix these times from a long press and to VoiceOver. No swipe: on Time a
/// sideways swipe turns the week.
struct WeekHours: View {
    let week: HoursWeek
    /// Waiting requests: a punch that already has one shows it, and can't be asked about again until it's decided.
    let waiting: [Correction]
    /// Only the page on screen carries row identifiers, so UI tests find exactly one.
    let visible: Bool
    let open: (HoursEntry) -> Void
    let ask: (HoursEntry) -> Void
    /// Fix my time for time that was never recorded: the card's last row while the week can still take one (no
    /// one-row card of its own, clean-up pass, Dec 10, 2026).
    var fixMissing: (() -> Void)? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your hours")) { statusChip }
            if !week.entries.isEmpty { WeekRhythm(week: week) }
            if week.entries.isEmpty {
                // An empty list inside a card with other content: a note, not bare grey words (one empty-state rule).
                InsetNote(icon: "clock", title: Text("No time recorded this week."))
                    .padding(.horizontal, 12).padding(.bottom, fixMissing == nil ? 12 : 4)
            } else {
                ForEach(Array(week.entries.enumerated()), id: \.element.id) { index, entry in
                    if index > 0 { RowDivider() }
                    let waitingChange = PunchChange.isWaiting(entry, in: waiting)
                    let askable = PunchChange.canAsk(entry, waiting: waitingChange)
                    let row = EntryRow(entry: entry, timeZone: week.timeZone, showsLocation: week.showsLocation(at: index), waitingChange: waitingChange)
                    Button { open(entry) } label: { row }
                        .buttonStyle(RowPressStyle())
                        .accessibilityLabel(Text(verbatim: row.spoken))
                        .accessibilityHint(Text("Shows the times for this punch"))
                        .accessibilityIdentifier(visible ? "time.entry.\(index)" : "")
                        .modifier(AskToChange(enabled: askable) { ask(entry) })
                }
                if week.pendingCorrections > 0 {
                    InsetNote(icon: "hourglass", tone: .warning, title: week.pendingCorrections == 1
                              ? Text("1 time fix is waiting for review.") : Text("\(week.pendingCorrections) time fixes are waiting for review."))
                        .padding(.horizontal, 12).padding(.bottom, 12)
                }
            }
            if let fixMissing {
                RowDivider()
                NavRow(icon: "fixTime", title: Text("Fix my time"), detail: Text("Add time that didn’t get recorded"),
                       id: visible ? "time.addMissed" : "", action: fixMissing)
            }
        }
        .card(padding: 0)
    }

    @ViewBuilder private var statusChip: some View {
        switch week.status {
        case .approved: StatusChip(text: "Approved", tone: .done)
        case .finalized: StatusChip(text: "Final", tone: .done)
        case .needsReview: StatusChip(text: "Being reviewed", tone: .wait)
        case .draft, .reopened: StatusChip(text: "Open", tone: .info)
        case .none: EmptyView()
        }
    }
}

/// The long-press menu and VoiceOver action for a punch that can be asked about; nothing for one that can't.
private struct AskToChange: ViewModifier {
    let enabled: Bool
    let run: () -> Void
    func body(content: Content) -> some View {
        if enabled {
            content
                .contextMenu {
                    Button(action: run) { Label { Text("Fix these times") } icon: { Image("Icons/fixTime") } }
                }
                .accessibilityAction(named: Text("Fix these times"), run)
        } else {
            content
        }
    }
}

/// One punch: the day, the times, then its length and the place (named only when it differs from the row above), its
/// breaks and where it stands, and a chevron: the whole row opens the punch.
struct EntryRow: View {
    let entry: HoursEntry
    let timeZone: String
    var showsLocation = true
    var waitingChange = false

    var body: some View {
        let day = Format.instantISODay(entry.startAt, timeZone: timeZone)
        HStack(alignment: .center, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                // Schedule's day key, so the two week lists read the same ("MON 7", not "Mon 7" in a smaller size).
                DayKey(day: day, today: false)
                details.frame(maxWidth: .infinity, alignment: .leading)
            }
            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: 64)
        .contentShape(Rectangle())
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 3) {
            RangeTitle(start: Format.clock(entry.startAt, timeZone: timeZone),
                       end: entry.endAt.map { Format.clock($0, timeZone: timeZone) } ?? String(localized: "now"))
                .font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).monospacedDigit()
            (Text(verbatim: Format.duration(seconds: entry.seconds)).foregroundStyle(NV.Color.ink).fontWeight(.semibold)
                + Text(verbatim: showsLocation ? " · \(entry.locationName)" : "").foregroundStyle(NV.Color.grey))
                .font(NV.Font.meta).monospacedDigit().fixedSize(horizontal: false, vertical: true)
            ForEach(entry.breaks) { b in
                Text(verbatim: breakLine(b)).font(NV.Font.meta).foregroundStyle(NV.Color.ink2).monospacedDigit()
                    .fixedSize(horizontal: false, vertical: true)
            }
            if entry.savedOffline {
                Text("Recorded offline").font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("hours.offline.\(entry.id)")
            }
            if entry.corrected { StatusChip(text: "Corrected", tone: .info).padding(.top, 2) }
            if waitingChange { StatusChip(text: "Time fix waiting", tone: .wait).padding(.top, 2) }
        }
    }

    private var range: String {
        let start = Format.clock(entry.startAt, timeZone: timeZone)
        guard let end = entry.endAt else { return "\(start)\(Format.rangeDash)" + String(localized: "now") }
        return "\(start)\(Format.rangeDash)\(Format.clock(end, timeZone: timeZone))"
    }

    private func breakLine(_ b: HoursBreak) -> String {
        "\(b.name ?? String(localized: "Break")) \(Format.clock(b.startAt, timeZone: timeZone))\(Format.rangeDash)\(b.endAt.map { Format.clock($0, timeZone: timeZone) } ?? String(localized: "now"))"
    }

    /// One VoiceOver stop for the punch, the place always included.
    var spoken: String {
        let day = Format.instantISODay(entry.startAt, timeZone: timeZone)
        var parts = [Format.longDay(day), range, entry.locationName]
        parts += entry.breaks.map(breakLine)
        if entry.savedOffline { parts.append(String(localized: "Recorded offline")) }
        if entry.corrected { parts.append(String(localized: "Corrected")) }
        if waitingChange { parts.append(String(localized: "Time fix waiting")) }
        parts.append(Format.duration(seconds: entry.seconds))
        return parts.joined(separator: ", ")
    }
}

/// Own time fixes: waiting first, then the latest decisions.
struct FixesCard: View {
    let store: HoursStore
    let open: (Correction) -> Void
    var body: some View {
        if let list = store.corrections.value, !(list.waiting.isEmpty && list.decided.isEmpty) {
            let rows = list.waiting + list.decided.prefix(5)
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Your time fixes")) { if !list.waiting.isEmpty { CountPill(count: list.waiting.count) } }
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, fix in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    Button { open(fix) } label: {
                        CardRow(leading: { RowGlyph(name: "fixTime") }, title: Text(verbatim: Format.instantDayLong(fix.proposedStartAt, timeZone: list.timeZone)),
                                detail: Text(verbatim: "\(Format.clock(fix.proposedStartAt, timeZone: list.timeZone))\(Format.rangeDash)\(Format.clock(fix.proposedEndAt, timeZone: list.timeZone)) · \(fix.locationName)"),
                                trailing: { CorrectionChip(status: fix.status) })
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("time.fix.\(index)")
                }
            }
            .card(padding: 0)
        }
    }
}

struct CorrectionChip: View {
    let status: Correction.Status
    var body: some View {
        switch status {
        case .pending: StatusChip(text: "Waiting", tone: .wait)
        case .approved: StatusChip(text: "Approved", tone: .done)
        case .rejected: StatusChip(text: "Not approved", tone: .stop)
        }
    }
}

struct CorrectionDetailSheet: View {
    let fix: Correction
    let timeZone: String
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        SheetScaffold(title: Text("Time fix"), close: { dismiss() }) {
            HStack { CorrectionChip(status: fix.status); Spacer() }
            VStack(alignment: .leading, spacing: 0) {
                if let a = fix.originalStartAt, let b = fix.originalEndAt {
                    DetailRow(label: "Recorded", value: Text(verbatim: span(a, b)))
                    RowDivider()
                }
                DetailRow(label: fix.kind == .missing ? "Missed time" : "Asked for", value: Text(verbatim: span(fix.proposedStartAt, fix.proposedEndAt)))
                RowDivider()
                DetailRow(label: "Location", value: Text(verbatim: fix.locationName))
                RowDivider()
                DetailRow(label: "Reason", value: Text(verbatim: fix.reason))
                if let by = fix.decidedBy, let at = fix.decidedAt {
                    RowDivider()
                    DetailRow(label: "Decided", value: Text("\(by) · \(Format.instantDayLong(at, timeZone: timeZone))"))
                }
                if let note = fix.note {
                    RowDivider()
                    DetailRow(label: "Note", value: Text(verbatim: note))
                }
            }
            .card(padding: 0)
        }
        .mediumOrLarge()
    }

    private func span(_ a: Date, _ b: Date) -> String {
        "\(Format.instantDayLong(a, timeZone: timeZone)), \(Format.clock(a, timeZone: timeZone))\(Format.rangeDash)\(Format.clock(b, timeZone: timeZone))"
    }
}
