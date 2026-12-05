import SwiftUI
import NevoraEmployeeKit

/// Home: the teal hero greets the person and carries two live figures; the next shift, what needs them and the four
/// quick actions follow as cards lifting over it (DESIGN.MD Employee phones, Direction B).
struct HomeView: View {
    let me: Me
    let store: HomeStore
    let schedule: ScheduleStore
    @Binding var tab: AppTab
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var picking: RequestsView.PickMode?

    var body: some View {
        HeroScreen(refresh: { await reload() }) {
            HeroTopBar(initials: initials) { tab = .more }
            HeroTitle(eyebrow: Text(verbatim: eyebrow), title: Text("Hi, \(me.employee.firstName)"))
                .padding(.top, 14).arrive(0)
            HeroFigures(figures: figures).padding(.top, 16).arrive(1)
        } content: {
            content
            if store.home.value != nil || store.home.error != nil {
                QuickActions(tab: $tab, stacked: typeSize.isAccessibilitySize, pick: { picking = RequestsView.PickMode(id: $0) }).arrive(4)
                FreshnessLine(updated: store.updatedAt, offline: store.home.error == .offline)
                    .frame(maxWidth: .infinity).padding(.top, 6)
            }
        }
        .animation(Motion.arrive, value: store.home.value == nil)
        .task {
            async let home: Void = store.home == .idle ? store.load() : ()
            async let week: Void = schedule.currentWeekStart == nil ? schedule.start() : ()
            _ = await (home, week)
        }
        .sheet(item: $picking, onDismiss: { Task { await reload() } }) { ShiftPicker(schedule: schedule, mode: $0.id) }
    }

    private func reload() async {
        async let home: Void = store.load()
        async let week: Void = schedule.refresh()
        _ = await (home, week)
    }

    // MARK: Hero

    private var initials: String { "\(me.employee.firstName.prefix(1))\(me.employee.lastName.prefix(1))".uppercased() }

    /// "Friday, Dec 4 · Main Office" when the person works in one place; the date alone otherwise.
    private var eyebrow: String {
        let day = Format.longDay(Format.today(in: me.profile.timeZone))
        return me.profile.locations.count == 1 ? "\(day) · \(me.profile.locations[0])" : day
    }

    /// Two figures the cards below don't repeat: scheduled hours this week and the shifts still ahead in it.
    private var figures: [HeroFigure] {
        let week = schedule.currentWeekStart.flatMap { schedule.week($0).value }
        let left = week.map { week in week.workedShifts.filter { $0.date >= Format.today(in: week.timeZone) }.count }
        return [
            HeroFigure(id: "week", label: Text("Scheduled this week"),
                       value: week.map { Text(verbatim: Format.hours(minutes: $0.totalMinutes)) }, unit: week == nil ? nil : Text("h"),
                       action: { tab = .schedule }),
            HeroFigure(id: "left", label: Text("Shifts left this week"), value: left.map { Text(verbatim: "\($0)") },
                       action: { tab = .schedule }),
        ]
    }

    // MARK: Cards

    @ViewBuilder private var content: some View {
        if let home = store.home.value {
            if let error = store.home.error, error != .offline {
                StatePanel(tone: .warning, title: Text("Home didn’t refresh."), message: Text("You’re seeing what loaded earlier."),
                           actionTitle: "Try again") { await store.load() }
            }
            NextShiftCard(home: home, open: { tab = .schedule }).arrive(2)
            AttentionCard(home: home, tab: $tab, openWeek: { week in Task { await schedule.show(week) } }).arrive(3)
        } else if let error = store.home.error {
            StatePanel(tone: error == .offline ? .warning : .problem, icon: error == .offline ? "offline" : nil,
                       title: error == .offline ? Text("You’re offline.") : Text("Your next shift didn’t load."),
                       message: error == .offline ? Text("Connect to Wi‑Fi or cellular data, then try again.") : Text("Try again in a moment."),
                       actionTitle: "Try again") { await store.load() }
        } else {
            ShiftCardSkeleton()
            RowsSkeleton(rows: 2)
        }
    }
}

/// The current or next shift: when in large figures, then the day, role and place on one line, then whether the week
/// is final, then the way into the schedule.
struct NextShiftCard: View {
    let home: Home
    var open: () -> Void

    var body: some View {
        let shift = home.currentShift ?? home.nextShift
        let live = home.currentShift != nil
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: live ? Text("On shift now") : Text("Next shift")) {
                if live {
                    LiveChip()
                } else if let shift, let when = Format.relativeDay(shift.date, timeZone: home.timeZone) {
                    Text(when).font(NV.Font.caption).foregroundStyle(NV.Color.teal)
                        .padding(.horizontal, 10).frame(minHeight: 24).background(Capsule().fill(NV.Color.teal50))
                }
            }
            VStack(alignment: .leading, spacing: 16) {
                if let shift {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: Format.timeRange(shift.startTime, shift.endTime))
                            .font(NV.Font.inter(26, .bold, relativeTo: .title)).tracking(-0.5).monospacedDigit()
                            .foregroundStyle(NV.Color.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("\(Format.longDay(shift.date)) · \(Format.hours(minutes: shift.minutes)) h")
                            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).monospacedDigit()
                        Text(verbatim: Dotted.join([shift.positionName, shift.locationName]))
                            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                        if shift.designatedLead {
                            Label { Text("Lead for this shift") } icon: { Icon("lead", size: 15) }
                                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).padding(.top, 4)
                        }
                    }
                    .accessibilityElement(children: .combine)
                } else {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("No upcoming shifts").font(NV.Font.title).foregroundStyle(NV.Color.ink)
                        Text("New shifts show up here once they’re published.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    }
                    .accessibilityElement(children: .combine)
                }
                if !home.unpublishedLocations.isEmpty {
                    InsetNote(icon: "info", title: Text("Not published yet at \(ListFormatter.localizedString(byJoining: home.unpublishedLocations))"),
                              detail: Text("Shifts there can still change."))
                }
                Button(action: open) { Text("View schedule") }
                    .buttonStyle(QuietButtonStyle())
                    .accessibilityIdentifier("home.shift")
            }
            .padding(.horizontal, NV.Space.inset).padding(.top, 8).padding(.bottom, NV.Space.inset)
        }
        .card(padding: 0)
    }
}

/// Green "Now" chip with a slow pulse (none under Reduce Motion).
struct LiveChip: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(NV.Color.green).frame(width: 7, height: 7)
                .overlay(Circle().stroke(NV.Color.green.opacity(0.35), lineWidth: 5).scaleEffect(pulse ? 1.7 : 0.8).opacity(pulse ? 0 : 1))
            Text("Now").font(NV.Font.caption).foregroundStyle(NV.Color.green)
        }
        .padding(.horizontal, 10).frame(minHeight: 24).background(Capsule().fill(NV.Color.green50))
        .onAppear { if !reduceMotion { withAnimation(.easeOut(duration: 1.6).repeatForever(autoreverses: false)) { pulse = true } } }
    }
}

/// What needs the person, one row each, with the one action a row asks for.
struct AttentionCard: View {
    let home: Home
    @Binding var tab: AppTab
    var openWeek: (String) -> Void = { _ in }

    var body: some View {
        if home.attention.isEmpty {
            if home.allSet {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text("You’re all set"),
                        detail: Text("Nothing needs you right now."), trailing: { EmptyView() })
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Needs you")) { CountPill(count: home.attention.count) }
                ForEach(Array(home.attention.enumerated()), id: \.offset) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    Button {
                        if item.kind == "schedule", CalendarMath.date(item.id) != nil { openWeek(item.id) }
                        tab = destination(item)
                    } label: {
                        CardRow(leading: { RowGlyph(name: icon(item.kind), tone: item.required ? .warning : nil) },
                                title: title(item), detail: detail(item), stacksTrailing: item.required && item.actionable, trailing: {
                            if item.required && item.actionable { RowAction(title: "Review") }
                            else { Icon("caretRight", size: 14).foregroundStyle(Color(hex: 0xB5BBBF)) }
                        })
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier(item.kind == "schedule" ? "home.reviewWeek" : "")
                }
                Spacer().frame(height: 4)
            }
            .card(padding: 0)
        }
    }

    private func destination(_ item: AttentionItem) -> AppTab {
        switch item.kind { case "schedule": .schedule; case "time_correction": .time; default: .requests }
    }

    private func icon(_ kind: String) -> String {
        switch kind { case "schedule": "calendar"; case "time_off": "timeOff"; case "time_correction": "fixTime"; default: "swap" }
    }

    /// Schedule alerts are keyed by week, so the app names the week in its own words and two alerts never read the same.
    /// Other kinds keep the server's label, split at " · " into a title and a detail.
    private func title(_ item: AttentionItem) -> Text {
        if item.kind == "schedule", CalendarMath.date(item.id) != nil { return Text("Your schedule changed") }
        return Text(verbatim: parts(item.label).title)
    }

    private func detail(_ item: AttentionItem) -> Text? {
        if item.kind == "schedule", CalendarMath.date(item.id) != nil { return Text("Week of \(Format.weekRange(item.id))") }
        return parts(item.label).detail.map { Text(verbatim: $0) }
    }

    private func parts(_ label: String) -> (title: String, detail: String?) {
        guard let range = label.range(of: " · ") else { return (label, nil) }
        return (String(label[..<range.lowerBound]), String(label[range.upperBound...]))
    }
}

/// Four equal quick actions with their full labels (iPhone finding: balance the four Home buttons). One column of rows
/// at accessibility text sizes.
struct QuickActions: View {
    @Binding var tab: AppTab
    let stacked: Bool
    var pick: (String) -> Void = { _ in }
    @State private var taps = 0

    private let items: [(title: LocalizedStringKey, icon: String, tab: AppTab, mode: String?)] = [
        ("Time off", "timeOff", .requests, nil), ("Can’t work", "cantWork", .requests, "callout"),
        ("Swap shift", "swap", .requests, "swap"), ("Fix my time", "fixTime", .time, nil),
    ]

    private func go(_ item: (title: LocalizedStringKey, icon: String, tab: AppTab, mode: String?)) {
        taps += 1
        if let mode = item.mode { pick(mode) } else { tab = item.tab }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Quick actions"))
            if stacked {
                ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                    Button { go(item) } label: {
                        CardRow(leading: { RowGlyph(name: item.icon, tone: .info) }, title: Text(item.title), trailing: {
                            Icon("caretRight", size: 14).foregroundStyle(Color(hex: 0xB5BBBF))
                        })
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("home.quick.\(index)")
                }
            } else {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                        Button { go(item) } label: {
                            VStack(spacing: 8) {
                                Icon(item.icon, size: 22).foregroundStyle(NV.Color.teal)
                                    .frame(width: 52, height: 52).background(Circle().fill(NV.Color.teal50))
                                Text(item.title).font(NV.Font.inter(13.5, .semibold, relativeTo: .footnote)).foregroundStyle(NV.Color.ink)
                                    .multilineTextAlignment(.center).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 6).contentShape(Rectangle())
                        }
                        .buttonStyle(PressableStyle())
                        .accessibilityIdentifier("home.quick.\(index)")
                    }
                }
                .padding(.horizontal, 8).padding(.top, 6).padding(.bottom, 14)
            }
        }
        .card(padding: 0)
        .sensoryFeedback(.selection, trigger: taps)
    }
}

/// Rows don't shrink when pressed; they take a faint wash instead (mock `.row.press:active`).
struct RowPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? Color(red: 16 / 255, green: 24 / 255, blue: 32 / 255).opacity(0.04) : .clear)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// "Customer Support · Main Office": joins the parts that exist with a middle dot (DESIGN.MD `Dotted`).
enum Dotted {
    static func join(_ parts: [String?]) -> String { parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ") }
}
