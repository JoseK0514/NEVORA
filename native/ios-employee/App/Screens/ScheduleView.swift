import SwiftUI
import NevoraEmployeeKit

/// Schedule: the hero holds the week on glass (range, ‹ ›, the seven days with a dot where you work); below it, one week
/// per page. Swiping or ‹ › turns the page; neighbouring weeks are loaded ahead, so a turn shows content at once
/// (iPhone finding: period navigation should feel like turning pages). Cards scroll up over the hero, under the status band.
struct ScheduleView: View {
    let store: ScheduleStore
    @State private var visible: String?
    @State private var pageTurns = 0
    @State private var openedShift: Shift?
    /// Open shifts this person can claim, and their claims waiting for the owner.
    @State private var openShifts: OpenShiftsStore?
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Group {
            if store.pages.isEmpty {
                HeroScreen(refresh: { await store.start() }) {
                    HeroTopBar(help: "confirm")
                    HeroTitle(title: Text("Schedule"), sub: Text(verbatim: " ")).padding(.top, 10)
                } content: {
                    if let error = store.lastError { ScheduleProblem(error: error, drawing: true) { await store.start() } } else { WeekSkeleton() }
                }
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 0) {
                        ForEach(store.pages, id: \.self) { start in
                            WeekPage(weekStart: start, store: store, visible: start == visible, turn: turn, open: { openedShift = $0 }, openShifts: openShifts)
                                .containerRelativeFrame(.horizontal)
                                // Page turn: the outgoing week recedes and tilts slightly away; the incoming one comes forward.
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
                // Each page draws its own hero up through the status bar.
                .scrollClipDisabled()
                .background(Color(hex: 0x06403C).ignoresSafeArea())
            }
        }
        .feedback(.selection, trigger: pageTurns)
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $openedShift, onDismiss: { Task { await store.refresh() } }) { shift in ShiftFlow(shift: shift) }
        .feedback(.selection, trigger: openedShift) { _, now in now != nil }
        .task {
            if openShifts == nil { openShifts = OpenShiftsStore(app: app, owner: false) }
            let open = openShifts
            Task { await open?.load() }
            if store.currentWeekStart == nil { await store.start() }
            if let selected = store.selectedWeek ?? store.currentWeekStart, selected != visible { visible = selected }
        }
        // Leaving Schedule (another tab) counts as a look at the week on screen.
        .onDisappear { if let visible { lookedAt(visible) } }
        .onChange(of: store.currentWeekStart) { _, current in if visible == nil { visible = current } }
        // Home's Review opens the week it names.
        .onChange(of: store.selectedWeek) { _, week in if let week, week != visible { visible = week } }
        .onChange(of: visible) { old, week in
            // Marks stay while a week is on screen; once the person turns to another week, its revision counts as seen.
            // Only a real turn counts: the position can blink to nil while a page's height changes (new marks arriving).
            if let old, let week, old != week { lookedAt(old) }
            guard let week, week != store.selectedWeek else { return }
            Task { await store.show(week) }
            pageTurns += 1
            UIAccessibility.post(notification: .pageScrolled, argument: Format.weekRange(week))
        }
    }

    private func lookedAt(_ start: String) {
        if let week = store.week(start).value { store.looked(at: week) }
    }

    private func turn(to week: String) {
        if reduceMotion { visible = week } else { withMotion(Motion.page) { visible = week } }
    }
}

/// Seven days on glass; today is the white chip; a dot marks a day you work. Visual only: the list below says the same.
struct DayStrip: View {
    let weekStart: String
    let week: ScheduleWeek?
    var body: some View {
        let today = week.map { Format.today(in: $0.timeZone) }
        HStack(spacing: 2) {
            ForEach(CalendarMath.weekDates(weekStart), id: \.self) { day in
                let on = day == today
                let works = week?.workedShifts.contains { $0.date == day } ?? false
                VStack(spacing: 3) {
                    Text(verbatim: Format.weekday(day, style: .abbreviated)).font(NV.Font.inter(12, .medium, relativeTo: .caption))
                        .foregroundStyle(on ? NV.Color.teal : .white)
                    Text(verbatim: Format.dayNumber(day)).font(NV.Font.inter(17, .semibold, relativeTo: .body)).monospacedDigit()
                        .foregroundStyle(on ? Color(hex: 0x0B3B38) : .white)
                    Circle().fill(works ? (on ? NV.Color.teal : Color.white.opacity(0.55)) : .clear).frame(width: 5, height: 5)
                }
                .frame(maxWidth: .infinity).padding(.vertical, 6)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(on ? Color.white : .clear))
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge) // Seven columns; the list below carries the same days at any size.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityIdentifier("schedule.dayStrip")
    }

    private var label: Text {
        let days = CalendarMath.weekDates(weekStart).filter { day in week?.workedShifts.contains { $0.date == day } ?? false }
        guard week != nil else { return Text("Loading the week") }
        if days.isEmpty { return Text("No shifts this week") }
        return Text("Days you work: \(ListFormatter.localizedString(byJoining: days.map { Format.weekday($0) }))")
    }
}

/// One week: its hero (title, totals, the week on glass) and its cards. The whole page turns.
struct WeekPage: View {
    let weekStart: String
    let store: ScheduleStore
    /// Only the page on screen carries the navigation identifiers, so UI tests find exactly one.
    let visible: Bool
    let turn: (String) -> Void
    let open: (Shift) -> Void
    var openShifts: OpenShiftsStore? = nil
    @State private var confirmed = false
    @State private var confirmNote: String?
    @State private var confirmTaps = 0

    var body: some View {
        let state = store.week(weekStart)
        HeroScreen(refresh: { await store.show(weekStart); await openShifts?.load() }) {
            HeroTopBar(help: "confirm")
            HeroTitle(title: Text("Schedule"), sub: state.value.map(summary) ?? Text(verbatim: " ")).padding(.top, 10)
            weekCard(state.value).padding(.top, 16)
        } content: {
            if let week = state.value {
                if let error = state.error, error != .offline {
                    StaleNote(error: error, stale: Text("This week didn’t refresh.")) { await store.show(weekStart) }
                }
                let marks = store.marks(week)
                notes(week, removed: marks.removed).arrive(0)
                // After the first week loads, not at launch: the card says what notifications are for before iOS asks.
                if visible, weekStart == store.currentWeekStart { PushPrompt(owner: false).arrive(1) }
                // Open shifts sit on this week and the weeks ahead, never on a week that's over.
                if let openShifts, let current = store.currentWeekStart, weekStart >= current {
                    OpenShiftsEntry(store: openShifts, identifier: visible ? "openShifts.entry" : "") { EmployeeOpenShiftsView(store: openShifts) }
                        .arrive(1)
                }
                // A published week with no shifts at all: the one calm moment on Schedule (brief: empty week). It
                // takes the day list's place, since that list would only repeat "Day off" seven times.
                if week.shifts.isEmpty, week.unpublishedLocations.isEmpty, marks.removed.isEmpty {
                    Moment(art: .emptyWeek, title: Text("No shifts this week"), message: Text("Every day this week is a day off."))
                        .arrive(1).accessibilityIdentifier(visible ? "schedule.emptyWeek" : "")
                } else {
                    DayList(week: week, title: title(week), open: open, changes: marks.changed).arrive(1)
                }
            } else if let error = state.error {
                ScheduleProblem(error: error, drawing: true) { await store.show(weekStart) }
            } else {
                WeekSkeleton()
            }
        }
        .task { await store.ensure(weekStart) }
    }

    private func summary(_ week: ScheduleWeek) -> Text {
        let count = week.workedShifts.count
        let hours = Format.hours(minutes: week.totalMinutes)
        return count == 1 ? Text("1 shift · \(hours)\u{00A0}h") : Text("\(count) shifts · \(hours)\u{00A0}h")
    }

    private func weekCard(_ week: ScheduleWeek?) -> some View {
        let pages = store.pages
        let index = pages.firstIndex(of: weekStart)
        let current = store.currentWeekStart
        return VStack(spacing: 6) {
            HStack(spacing: 4) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: Format.weekRange(weekStart)).font(NV.Font.inter(15.5, .bold, relativeTo: .headline))
                        .foregroundStyle(.white).monospacedDigit()
                    if weekStart == current {
                        Text("This week").font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                    } else if let current {
                        Button { turn(current) } label: {
                            HStack(spacing: 3) { Text("Back to this week"); Icon("caretRight", size: 11) }
                        }
                        .font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                        .accessibilityIdentifier(visible ? "schedule.thisWeek" : "")
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                pageButton("caretLeft", label: "Previous week", to: index.flatMap { $0 > 0 ? pages[$0 - 1] : nil })
                pageButton("caretRight", label: "Next week", to: index.flatMap { $0 + 1 < pages.count ? pages[$0 + 1] : nil })
            }
            .padding(.leading, 8)
            DayStrip(weekStart: weekStart, week: week)
        }
        .padding(.horizontal, 8).padding(.vertical, 10)
        .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func pageButton(_ icon: String, label: LocalizedStringKey, to target: String?) -> some View {
        Button { if let target { turn(target) } } label: {
            Icon(icon, size: 16).foregroundStyle(.white.opacity(target == nil ? 0.35 : 1))
                .frame(width: 34, height: 34).background(Circle().fill(Color.white.opacity(target == nil ? 0.04 : 0.12)))
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .disabled(target == nil)
        .accessibilityLabel(Text(label))
        .accessibilityIdentifier(visible ? (icon == "caretLeft" ? "schedule.previous" : "schedule.next") : "")
    }

    /// What changed for you comes before what might still change. A changed week leads with "Confirm this week": the
    /// server confirms the exact revision on screen, and only its answer changes the row.
    @ViewBuilder private func notes(_ week: ScheduleWeek, removed: [ShiftSlot]) -> some View {
        let changed = week.acknowledgement.needed && !week.acknowledgement.acknowledged && week.revision != nil
        if changed || confirmed || !week.unpublishedLocations.isEmpty || !removed.isEmpty {
            VStack(spacing: 0) {
                if changed {
                    // What changed, then the card's one solid action at full width (no pill in the row, Jose, Dec 7, 2026).
                    let busy = store.confirming.contains(weekStart)
                    CardRow(leading: { RowGlyph(name: "calendar", tone: .warning) }, title: Text("Your schedule changed"),
                            detail: confirmNote.map { Text(verbatim: $0) } ?? Text("Check the days below, then confirm."), trailing: { EmptyView() })
                        .accessibilityElement(children: .combine)
                    Button { Task { await confirm() } } label: {
                        CommandLabel(phase: busy ? .busy : .idle) { Text("Confirm this week") }
                    }
                    .buttonStyle(PrimaryButtonStyle(busy: busy))
                    .disabled(busy)
                    .accessibilityIdentifier(visible ? "schedule.confirm" : "")
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                    .transition(.inPlace)
                } else if confirmed {
                    CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text("Confirmed"),
                            detail: Text("Your manager can see you confirmed this week."), trailing: { EmptyView() })
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier(visible ? "schedule.confirmed" : "")
                        .transition(.inPlace)
                }
                if (changed || confirmed) && !removed.isEmpty { RowDivider(inset: NV.Space.inset + 48) }
                if !removed.isEmpty { RemovedShifts(slots: removed) }
                if (changed || confirmed || !removed.isEmpty) && !week.unpublishedLocations.isEmpty { RowDivider(inset: NV.Space.inset + 48) }
                if !week.unpublishedLocations.isEmpty {
                    CardRow(leading: { RowGlyph(name: "info") },
                            title: Text("Not published yet at \(ListFormatter.localizedString(byJoining: week.unpublishedLocations))"),
                            detail: Text("Shifts there can still change."), trailing: { EmptyView() })
                        .accessibilityElement(children: .combine)
                }
            }
            .card(padding: 0)
            .feedback(.done, trigger: confirmed) { _, now in now }
            .feedback(.refused, trigger: confirmTaps)
        }
    }

    private func confirm() async {
        confirmNote = nil
        switch await store.confirm(weekStart) {
        case .success(.done):
            withMotion(Motion.arrive) { confirmed = true }
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Schedule confirmed"))
        case .success(.changed):
            confirmNote = String(localized: "Your schedule changed again. Check the days, then confirm."); confirmTaps += 1
        case .success(.refused):
            confirmNote = String(localized: "This week can’t be confirmed right now."); confirmTaps += 1
        case .success(.unknown), .failure(.unavailable):
            confirmNote = String(localized: "We couldn’t confirm yet. Try again."); confirmTaps += 1
        case .failure(.offline):
            confirmNote = String(localized: "You’re offline. Confirm when you’re back online."); confirmTaps += 1
        case .failure:
            confirmNote = String(localized: "We couldn’t confirm yet. Try again."); confirmTaps += 1
        }
        if let note = confirmNote { UIAccessibility.post(notification: .announcement, argument: note) }
    }

    private func title(_ week: ScheduleWeek) -> Text {
        if weekStart == week.currentWeekStart { return Text("This week") }
        if weekStart == CalendarMath.addWeeks(1, to: week.currentWeekStart) { return Text("Next week") }
        if weekStart == CalendarMath.addWeeks(-1, to: week.currentWeekStart) { return Text("Last week") }
        return Text("Week of \(Format.weekRange(weekStart))")
    }
}

/// The week as one card: a row per shift, and a quiet "Day off" row for days without one.
struct DayList: View {
    let week: ScheduleWeek
    let title: Text
    var open: ((Shift) -> Void)? = nil
    /// Shifts added or changed since the person last looked, by shift ID.
    var changes: [String: ShiftChange] = [:]

    var body: some View {
        let today = Format.today(in: week.timeZone)
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: title)
            ForEach(Array(CalendarMath.weekDates(week.weekStart).enumerated()), id: \.element) { index, day in
                let shifts = week.shifts.filter { $0.date == day }
                if index > 0 { RowDivider() }
                if shifts.isEmpty {
                    HStack(spacing: 14) {
                        DayKey(day: day, today: day == today, muted: true)
                        Text("Day off").font(NV.Font.body).foregroundStyle(NV.Color.grey)
                        Spacer()
                    }
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 56)
                    .accessibilityElement(children: .combine)
                } else {
                    ForEach(Array(shifts.enumerated()), id: \.element.id) { i, shift in
                        let row = ShiftRow(day: day, shift: shift, first: i == 0, today: day == today, timeZone: week.timeZone, openable: open != nil && day >= today && shift.calloutApproved != true,
                                           change: changes[shift.id])
                        if let open, row.openable {
                            Button { open(shift) } label: { row }
                                .buttonStyle(RowPressStyle())
                                .accessibilityHint(Text("Opens Swap and Can’t work"))
                                .accessibilityIdentifier("schedule.shift.\(shift.id)")
                        } else { row }
                    }
                }
            }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }
}

/// "MON" over "30"; today in teal (mock `.dayk`).
struct DayKey: View {
    let day: String
    let today: Bool
    var muted = false
    @ScaledMetric(relativeTo: .title3) private var width: CGFloat = 40
    var body: some View {
        VStack(spacing: 1) {
            Text(verbatim: Format.weekday(day, style: .abbreviated).uppercased())
                .font(NV.Font.inter(11.5, .semibold, relativeTo: .caption))
                .foregroundStyle(today ? NV.Color.teal : NV.Color.grey)
            Text(verbatim: Format.dayNumber(day)).font(NV.Font.inter(20, .bold, relativeTo: .title3)).tracking(-0.4).monospacedDigit()
                .foregroundStyle(today ? NV.Color.teal : muted ? NV.Color.grey : NV.Color.ink)
        }
        .fixedSize()
        .frame(minWidth: width)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: Format.longDay(day)))
        .accessibilityValue(today ? Text("Today") : Text(verbatim: ""))
    }
}

struct ShiftRow: View {
    let day: String
    let shift: Shift
    let first: Bool
    let today: Bool
    let timeZone: String
    var openable = false
    /// Added or changed since the person last looked at the week.
    var change: ShiftChange? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let callout = shift.calloutApproved == true
        HStack(spacing: 14) {
            if first { DayKey(day: day, today: today) } else { DayKey(day: day, today: today).hidden() }
            VStack(alignment: .leading, spacing: 2) {
                // The time is laid out first, so "Today" or "Tomorrow" beside it never cuts it short; at accessibility
                // sizes the word moves under the time.
                (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(spacing: 8))) {
                    time.layoutPriority(1)
                    if !callout { marker }
                }
                Text(verbatim: Dotted.join([shift.positionName, shift.locationName])).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                if callout { StatusChip(text: "Can’t work approved", tone: .done).padding(.top, 4) }
                if let change { ChangeLine(change: change, shift: shift).padding(.top, 4) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if openable { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
        }
        .contentShape(Rectangle())
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        .frame(minHeight: 60)
        .accessibilityElement(children: .combine)
    }

    private var time: some View {
        let callout = shift.calloutApproved == true
        return Text(verbatim: Format.shiftRange(shift.startTime, shift.endTime))
            .font(NV.Font.rowTitle).monospacedDigit()
            .foregroundStyle(callout ? NV.Color.grey : NV.Color.ink)
            .strikethrough(callout, color: NV.Color.grey)
    }

    @ViewBuilder private var marker: some View {
        let today = Format.today(in: timeZone)
        if shift.date == today {
            chip("Today", ink: NV.Color.teal, fill: NV.Color.teal50)
        } else if shift.date == CalendarMath.addDays(1, to: today) {
            chip("Tomorrow", ink: NV.Color.teal, fill: NV.Color.teal50)
        } else if shift.designatedLead {
            chip("Lead", ink: NV.Color.ink2, fill: NV.Color.quiet)
        }
    }

    /// A word in the row's colour, no tint behind it (DESIGN.MD: no tint behind words).
    private func chip(_ text: LocalizedStringKey, ink: Color, fill: Color) -> some View {
        Text(text).font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(ink)
            .frame(minHeight: 22)
    }
}

/// "Changed · was 9:00 AM – 5:00 PM": an amber dot and words in ink2 (DESIGN.MD status rule), wrapping at any size.
struct ChangeLine: View {
    let change: ShiftChange
    let shift: Shift

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Circle().fill(NV.Color.amber).frame(width: 6, height: 6).alignmentGuide(.firstTextBaseline) { $0[.bottom] }
                .accessibilityHidden(true)
            text.font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(NV.Color.ink2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityIdentifier("schedule.change.\(shift.id)")
    }

    private var text: Text {
        guard change.kind == .changed else { return Text("New shift") }
        guard let before = change.before else { return Text("Changed") }
        if before.date != shift.date || before.startTime != shift.startTime || before.endTime != shift.endTime {
            let when = before.date == shift.date ? Format.shiftRange(before.startTime, before.endTime)
                : "\(Format.longDay(before.date)) · \(Format.shiftRange(before.startTime, before.endTime))"
            return Text("Changed · was \(when)")
        }
        if !before.locationName.isEmpty, before.locationName != shift.locationName { return Text("Changed · was at \(before.locationName)") }
        return Text("Changed")
    }
}

/// The person's shifts this revision took away, listed under one heading: they no longer work them.
struct RemovedShifts: View {
    let slots: [ShiftSlot]

    var body: some View {
        CardRow(leading: { RowGlyph(name: "calendar", tone: .warning) }, title: Text("Removed from your schedule"), detail: detail, trailing: { EmptyView() })
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("schedule.removed")
    }

    private var detail: Text {
        let lines = slots.map { slot in
            Dotted.join([Format.longDay(slot.date), Format.shiftRange(slot.startTime, slot.endTime), slot.locationName])
        }
        return Text(verbatim: lines.joined(separator: "\n"))
    }
}

struct ScheduleProblem: View {
    let error: APIError
    /// Only Schedule shows the offline drawing; Time and Availability keep the plain panel.
    var drawing = false
    /// What didn't load, in the worker's words: Time loads hours and Availability loads availability.
    var failed = Text("Your schedule didn’t load.")
    var retry: () async -> Void
    var body: some View {
        LoadProblem(error: error, failed: failed, drawing: drawing, retry: retry)
    }
}

/// Placeholder week in its real proportions: one card of day rows.
struct WeekSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Bone(width: 90, height: 15).padding(.horizontal, NV.Space.inset).padding(.top, 18).padding(.bottom, 10)
            ForEach(0..<6, id: \.self) { i in
                if i > 0 { RowDivider() }
                HStack(spacing: 14) {
                    VStack(spacing: 5) { Bone(width: 26, height: 9); Bone(width: 22, height: 16) }.frame(width: 40)
                    VStack(alignment: .leading, spacing: 7) { Bone(width: i.isMultiple(of: 2) ? 150 : 118, height: 14); Bone(width: 170, height: 11) }
                    Spacer()
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12).frame(minHeight: 60)
            }
        }
        .card(padding: 0)
        .modifier(Shimmer())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading"))
    }
}
