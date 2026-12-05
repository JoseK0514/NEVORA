import SwiftUI
import NevoraEmployeeKit

/// One published week per page. Swiping or the ‹ › buttons turn the page; neighbouring weeks are already loaded, so
/// the next page shows content at once (iPhone finding: period navigation should feel like turning pages).
struct ScheduleView: View {
    let store: ScheduleStore
    @State private var visible: String?
    @State private var pageTurns = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 0) {
            header
            if store.pages.isEmpty {
                ScrollView {
                    VStack(spacing: NV.Space.cardGap) {
                        if let error = store.lastError {
                            ScheduleProblem(error: error) { await store.start() }
                        } else {
                            WeekSkeleton()
                        }
                    }
                    .padding(NV.Space.gutter)
                }
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 0) {
                        ForEach(store.pages, id: \.self) { start in
                            WeekPage(weekStart: start, store: store)
                                .containerRelativeFrame(.horizontal)
                                // Page turn: the outgoing week recedes and tilts slightly away; the incoming one comes forward.
                                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                    content
                                        .scaleEffect(reduceMotion || phase.isIdentity ? 1 : 0.94)
                                        .rotation3DEffect(.degrees(reduceMotion ? 0 : phase.value * -8), axis: (x: 0, y: 1, z: 0), anchor: phase.value < 0 ? .trailing : .leading, perspective: 0.6)
                                        .opacity(phase.isIdentity ? 1 : reduceMotion ? 0 : 0.6)
                                }
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.paging)
                .scrollIndicators(.hidden)
                .scrollPosition(id: $visible)
            }
        }
        .background(NV.Color.canvas)
        .sensoryFeedback(.selection, trigger: pageTurns)
        .toolbar(.hidden, for: .navigationBar)
        .task {
            if store.currentWeekStart == nil { await store.start() }
            if visible == nil { visible = store.selectedWeek }
        }
        .onChange(of: visible) { _, week in
            guard let week, week != store.selectedWeek else { return }
            Task { await store.show(week) }
            pageTurns += 1
            UIAccessibility.post(notification: .pageScrolled, argument: Format.weekRange(week))
        }
    }

    private var header: some View {
        let pages = store.pages
        let index = visible.flatMap { pages.firstIndex(of: $0) }
        return VStack(alignment: .leading, spacing: 8) {
            ScreenTitle(text: "Schedule")
            HStack(spacing: 4) {
                pageButton("caretLeft", label: "Previous week", to: index.flatMap { $0 > 0 ? pages[$0 - 1] : nil })
                VStack(spacing: 2) {
                    Text(verbatim: visible.map(Format.weekRange) ?? " ").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink)
                    if let visible, visible == store.currentWeekStart {
                        Text("This week").font(NV.Font.caption).foregroundStyle(NV.Color.teal)
                    } else if let current = store.currentWeekStart {
                        Button { turn(to: current) } label: { Text("Back to this week") }
                            .font(NV.Font.caption).foregroundStyle(NV.Color.teal)
                            .accessibilityIdentifier("schedule.thisWeek")
                    }
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                pageButton("caretRight", label: "Next week", to: index.flatMap { $0 + 1 < pages.count ? pages[$0 + 1] : nil })
            }
            .padding(4)
            .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
        }
        .padding(.horizontal, NV.Space.gutter).padding(.top, 12).padding(.bottom, 8)
    }

    private func pageButton(_ icon: String, label: LocalizedStringKey, to target: String?) -> some View {
        Button { if let target { turn(to: target) } } label: {
            Icon(icon, size: 20).frame(width: NV.touch, height: NV.touch).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .foregroundStyle(target == nil ? NV.Color.disabledText : NV.Color.teal)
        .disabled(target == nil)
        .accessibilityLabel(Text(label))
        .accessibilityIdentifier(icon == "caretLeft" ? "schedule.previous" : "schedule.next")
    }

    private func turn(to week: String) {
        if reduceMotion {
            visible = week
        } else {
            withAnimation(Motion.page) { visible = week }
        }
    }
}

struct WeekPage: View {
    let weekStart: String
    let store: ScheduleStore

    var body: some View {
        let state = store.week(weekStart)
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let week = state.value {
                    if let error = state.error, error != .offline {
                        StatePanel(tone: .warning, title: Text("This week didn’t refresh."), message: Text("You’re seeing what loaded earlier."),
                                   actionTitle: "Try again") { await store.show(weekStart) }
                    }
                    summary(week).arrive(0)
                    if !week.unpublishedLocations.isEmpty {
                        Notice(text: Text("\(ListFormatter.localizedString(byJoining: week.unpublishedLocations)): this week isn’t published yet. Shifts there can still change."))
                            .arrive(1)
                    }
                    if week.acknowledgement.needed && !week.acknowledgement.acknowledged {
                        Notice(tone: .warning, icon: "calendar", text: Text("Your schedule changed. Check the days below."))
                            .arrive(1)
                    }
                    ForEach(Array(CalendarMath.weekDates(weekStart).enumerated()), id: \.element) { index, day in
                        DayRow(day: day, shifts: week.shifts.filter { $0.date == day }, today: day == Format.today(in: week.timeZone))
                            .arrive(2 + index)
                    }
                } else if let error = state.error {
                    ScheduleProblem(error: error) { await store.show(weekStart) }
                } else {
                    WeekSkeleton()
                }
            }
            .padding(.horizontal, NV.Space.gutter)
            .padding(.bottom, 24)
        }
        .refreshable { await store.show(weekStart) }
        .task { if state == .idle { await store.show(weekStart) } }
    }

    private func summary(_ week: ScheduleWeek) -> some View {
        HStack(spacing: 0) {
            stat(value: "\(week.workedShifts.count)", label: week.workedShifts.count == 1 ? "shift" : "shifts")
            Divider().frame(height: 36).overlay(NV.Color.line)
            stat(value: Format.hours(minutes: week.totalMinutes), label: "hours")
        }
        .card(padding: 14)
        .accessibilityElement(children: .combine)
    }

    private func stat(value: String, label: LocalizedStringKey) -> some View {
        VStack(spacing: 2) {
            Text(verbatim: value).font(NV.Font.figure).foregroundStyle(NV.Color.ink)
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
        }
        .frame(maxWidth: .infinity)
    }
}

struct DayRow: View {
    let day: String
    let shifts: [Shift]
    let today: Bool

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(spacing: 2) {
                Text(verbatim: Format.weekday(day, style: .abbreviated)).font(NV.Font.caption)
                Text(verbatim: Format.dayNumber(day)).font(NV.Font.title)
            }
            .foregroundStyle(today ? .white : NV.Color.ink)
            .frame(width: 52, height: 56)
            .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(today ? NV.Color.teal : NV.Color.card))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: Format.longDay(day)))
            .accessibilityValue(today ? Text("Today") : Text(verbatim: ""))

            VStack(alignment: .leading, spacing: 8) {
                if shifts.isEmpty {
                    HStack {
                        Text("No shift").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                        Spacer()
                    }
                    .padding(.horizontal, 14)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                        .strokeBorder(NV.Color.line, style: StrokeStyle(lineWidth: 1, dash: [4, 4])))
                } else {
                    ForEach(shifts) { shift in ShiftTile(shift: shift) }
                }
            }
        }
        .accessibilityElement(children: .contain)
    }
}

struct ShiftTile: View {
    let shift: Shift
    var body: some View {
        let callout = shift.calloutApproved == true
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: Format.timeRange(shift.startTime, shift.endTime))
                    .font(NV.Font.bodyStrong).foregroundStyle(callout ? NV.Color.grey : NV.Color.ink)
                    .strikethrough(callout, color: NV.Color.grey)
                Spacer(minLength: 8)
                if callout { StatusChip(text: "Can’t work approved", tone: .done) }
            }
            ShiftMeta(shift: shift)
        }
        .card(padding: 14)
        .accessibilityElement(children: .combine)
    }
}


struct ScheduleProblem: View {
    let error: APIError
    var retry: () async -> Void
    var body: some View {
        StatePanel(tone: error == .offline ? .warning : .problem, icon: error == .offline ? "offline" : nil,
                   title: error == .offline ? Text("You’re offline.") : Text("Your schedule didn’t load."),
                   message: error == .offline ? Text("Connect to Wi‑Fi or cellular data, then try again.") : Text("Try again in a moment."),
                   actionTitle: "Try again", action: retry)
    }
}

/// Placeholder week: summary strip and day rows in their real proportions.
struct WeekSkeleton: View {
    var body: some View {
        VStack(spacing: NV.Space.cardGap) {
            HStack { VStack(spacing: 6) { Bone(width: 40, height: 22); Bone(width: 48, height: 11) }.frame(maxWidth: .infinity)
                     VStack(spacing: 6) { Bone(width: 40, height: 22); Bone(width: 48, height: 11) }.frame(maxWidth: .infinity) }
                .card(padding: 14)
            ForEach(0..<4, id: \.self) { i in
                HStack(alignment: .top, spacing: 12) {
                    RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card).frame(width: 52, height: 56)
                    VStack(alignment: .leading, spacing: 8) { Bone(width: i.isMultiple(of: 2) ? 150 : 110, height: 15); Bone(width: 120, height: 12) }
                        .frame(maxWidth: .infinity, alignment: .leading).card(padding: 14)
                }
            }
        }
        .modifier(Shimmer())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading"))
    }
}
