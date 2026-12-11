import SwiftUI
import NevoraEmployeeKit

/// Home: the teal hero greets the person and carries two live figures; the next shift, what needs them, the four quick
/// actions and today's checklists follow as cards lifting over it (DESIGN.MD Employee phones, Direction B).
struct HomeView: View {
    let me: Me
    let store: HomeStore
    let schedule: ScheduleStore
    @Binding var tab: AppTab
    let inbox: InboxStore
    let checklists: ChecklistsStore
    let openInbox: () -> Void
    /// Home's Time off: opens Requests with the time-off form showing.
    var askTimeOff: () -> Void = {}
    /// Home's Fix my time: opens the missed-time form.
    var fixMyTime: () -> Void = {}
    /// Needs you: opens a request on Requests, by its list id ("t-" time off, "c-" shift change).
    var openRequest: (String) -> Void = { _ in }
    /// Needs you: opens a time fix on Time, by its id.
    var openFix: (String) -> Void = { _ in }
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var picking: RequestsView.PickMode?

    var body: some View {
        HeroScreen(refresh: { await reload() }) {
            HeroTopBar(profile: true, bell: (inbox.unread, openInbox), help: "")
            HeroTitle(eyebrow: Text(verbatim: eyebrow), title: Text("Hi, \(me.employee.firstName)"))
                .padding(.top, 14).arrive(0)
            HeroFigures(figures: figures).padding(.top, 16).arrive(1)
        } content: {
            content
            if store.home.value != nil || store.home.error != nil {
                FreshnessLine(updated: store.updatedAt, offline: store.home.error == .offline)
                    .frame(maxWidth: .infinity).padding(.top, 6)
            }
        }
        .motion(Motion.arrive, value: store.home.value == nil)
        .task {
            async let home: Void = store.home == .idle ? store.load() : ()
            async let week: Void = schedule.currentWeekStart == nil ? schedule.start() : ()
            async let notices: Void = inbox.inbox == .idle ? inbox.load() : ()
            async let lists: Void = checklists.today == .idle ? checklists.load() : ()
            _ = await (home, week, notices, lists)
        }
        .sheet(item: $picking, onDismiss: { Task { await reload() } }) { ShiftPicker(schedule: schedule, mode: $0.id) }
    }

    private func reload() async {
        async let home: Void = store.load()
        async let week: Void = schedule.refresh()
        async let notices: Void = inbox.load()
        async let lists: Void = checklists.load()
        _ = await (home, week, notices, lists)
    }

    // MARK: Hero


    /// "Friday, Dec 4 · Main Office" when the person works in one place; the date alone otherwise.
    private var eyebrow: String {
        let day = Format.longDay(Format.today(in: me.profile.timeZone))
        return me.profile.locations.count == 1 ? "\(day) · \(me.profile.locations[0])" : day
    }

    /// Two figures the cards below don't repeat: scheduled hours this week and the shifts still ahead in it.
    private var figures: [HeroFigure] {
        let week = schedule.currentWeekStart.flatMap { schedule.week($0).value }
        // Shifts that haven't ended yet: one that finished this morning no longer counts (Codex inspection, Dec 10).
        let now = Date.now
        let left = week.map { week in
            week.workedShifts.filter { shift in
                shift.interval(timeZone: week.timeZone).map { $0.end > now } ?? (shift.date >= Format.today(in: week.timeZone))
            }.count
        }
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
            if let error = store.home.error {
                // Offline too: Home is showing saved data, so it says so and how old it is (release audit, Dec 11, 2026).
                StaleNote(error: error, stale: Text("Home didn’t refresh."), updated: store.updatedAt) { await reload() }
                    .accessibilityIdentifier("home.stale")
            }
            // Most-used first (usability proposal P6, Jose, Dec 8, 2026): the next shift, anything that needs review, then
            // the four quick actions so they sit as near the first screen as the shift card allows, then checklists.
            // "You're all caught up" says nothing to act on, so it goes last.
            NextShiftCard(home: home, store: store, open: { tab = .schedule }).arrive(2)
            if !home.attention.isEmpty { attention(home).arrive(3) }
            quickActions.arrive(3)
            ChecklistsCard(store: checklists, appOffline: store.home.error == .offline).arrive(4)
            if home.attention.isEmpty { attention(home).arrive(4) }
        } else if let error = store.home.error {
            LoadProblem(error: error, failed: Text("Your next shift didn’t load.")) { await store.load() }
            quickActions.arrive(4)
        } else {
            ShiftCardSkeleton(feature: true)
            RowsSkeleton(rows: 2)
        }
    }

    private func attention(_ home: Home) -> some View {
        AttentionCard(home: home, tab: $tab, openWeek: { week in Task { await schedule.show(week) } },
                      openRequest: openRequest, openFix: openFix, checklistsUnknown: checklists.today.error != nil)
    }

    private var quickActions: some View {
        QuickActions(tab: $tab, stacked: typeSize.isAccessibilitySize, pick: { mode in
            switch mode {
            case "timeOff": askTimeOff()
            case "fixTime": fixMyTime()
            default: picking = RequestsView.PickMode(id: mode)
            }
        })
    }
}

/// The current or next shift: the dial and the facts beside it, who works with you, whether the week is final, then
/// Add to Calendar and the way into the schedule.
struct NextShiftCard: View {
    let home: Home
    /// Coworkers for the shift come from Home's store; without one the card shows the shift alone.
    var store: HomeStore? = nil
    var open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    /// This card is always the feature card; `featureCard()` sets the colours for its children, not for this view.
    private let surface = SurfaceInk.feature

    var body: some View {
        let shift = home.currentShift ?? home.nextShift
        let live = home.currentShift != nil
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: live ? Text("On shift now") : Text("Next shift")) {
                if live {
                    LiveChip()
                } else if let shift, let when = Format.relativeDay(shift.date, timeZone: home.timeZone) {
                    Text(when).font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(surface.accent)
                        .frame(minHeight: 24)
                }
            }
            if let shift {
                // The dial beside the facts (Jose, Dec 8, 2026); at accessibility sizes the dial sits above them.
                (large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16)) : AnyLayout(HStackLayout(alignment: .center, spacing: 18))) {
                    ShiftDial(shift: shift, live: live, timeZone: home.timeZone)
                    facts(shift)
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 6).padding(.bottom, 20)
                // The dial, then who's with you, then the actions: three bands split by hairlines, one rhythm.
                Rectangle().fill(surface.line).frame(height: 1).padding(.horizontal, NV.Space.inset)
                VStack(alignment: .leading, spacing: 16) {
                    if let store { CoworkersList(store: store, shift: shift) }
                    unpublished
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 16).padding(.bottom, 12)
                ShiftActions(shift: shift, timeZone: home.timeZone, open: open)
            } else {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("No upcoming shifts").font(NV.Font.title).foregroundStyle(surface.ink)
                        Text("New shifts show up here once they’re published.").font(NV.Font.bodySmall).foregroundStyle(surface.grey)
                    }
                    .accessibilityElement(children: .combine)
                    unpublished
                    Button(action: open) { Text("View schedule") }
                        .buttonStyle(QuietButtonStyle())
                        .accessibilityIdentifier("home.shift")
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 8).padding(.bottom, NV.Space.inset)
            }
        }
        .featureCard(padding: 0)
    }

    private var large: Bool { typeSize.isAccessibilitySize }

    /// Starts and Ends, each a small caption over the time, then the day and length and the role and place: one element
    /// for VoiceOver, as before the dial. Two labelled times read cleaner beside the dial than a range that wraps.
    private func facts(_ shift: Shift) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 8) {
                time(Text("Starts"), shift.startTime)
                // An overnight end says so in the caption, in the caption's own style (Jose, Dec 8, 2026).
                time(Format.endsNextDay(shift.startTime, shift.endTime) ? Text("Ends") + Text(verbatim: " · \(Format.nextDay)") : Text("Ends"),
                     shift.endTime)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text("\(Format.longDay(shift.date)) · \(Format.hours(minutes: shift.minutes))\u{00A0}h")
                    .font(NV.Font.bodySmall).foregroundStyle(surface.ink2).monospacedDigit()
                    .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: Dotted.join([shift.positionName, shift.locationName]))
                    .font(NV.Font.bodySmall).foregroundStyle(surface.grey)
                    .fixedSize(horizontal: false, vertical: true)
                if shift.designatedLead {
                    Label { Text("Lead for this shift") } icon: { Icon("lead", size: 15) }
                        .font(NV.Font.bodySmall).foregroundStyle(surface.ink2).padding(.top, 4)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("home.shiftDetails")
    }

    private func time(_ caption: Text, _ hhmm: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            caption.font(NV.Font.inter(12, .medium, relativeTo: .caption)).foregroundStyle(surface.grey)
            Text(verbatim: Format.time(hhmm))
                .font(NV.Font.inter(20, .bold, relativeTo: .title3)).tracking(-0.3).monospacedDigit()
                .foregroundStyle(surface.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder private var unpublished: some View {
        if !home.unpublishedLocations.isEmpty {
            InsetNote(icon: "info", title: Text("Not published yet at \(ListFormatter.localizedString(byJoining: home.unpublishedLocations))"),
                      detail: Text("Shifts there can still change."))
        }
    }

}

/// "Now": a live green dot with a slow pulse and the word in ink2, no pill (DESIGN.MD status rule). No pulse under Reduce Motion.
struct LiveChip: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false
    @Environment(\.surfaceInk) private var surface
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(surface.success).frame(width: 7, height: 7)
                .overlay(Circle().stroke(surface.success.opacity(0.35), lineWidth: 5).scaleEffect(pulse ? 1.7 : 0.8).opacity(pulse ? 0 : 1))
            Text("Now").font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(surface.ink2)
        }
        .frame(minHeight: 24)
        // Two pulses to say "live", then still: a dot that never stops reads as an alert, and keeps the screen busy.
        .onAppear { if !reduceMotion { withAnimation(.easeOut(duration: 1.6).repeatCount(2, autoreverses: false)) { pulse = true } } }
    }
}

/// What needs the person (Jose, Dec 6, 2026: "more premium, clean and elevated"; Jose picked "B, solid teal Review").
/// A single required item gets its own card: a "Needs you" status, the change as the card's headline, the week and
/// places, and one solid teal Review, the only filled action on the card, which sets it apart from View schedule. Two or more items, or one that only informs, stay a list of pressable rows with a teal
/// "Review" and chevron, and the count shows in the header.
struct AttentionCard: View {
    let home: Home
    @Binding var tab: AppTab
    var openWeek: (String) -> Void = { _ in }
    var openRequest: (String) -> Void = { _ in }
    var openFix: (String) -> Void = { _ in }
    /// Today's checklists didn't load, so "all caught up" can't be said.
    var checklistsUnknown = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        if home.attention.isEmpty {
            if home.allSet && !checklistsUnknown {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text("You’re all caught up"),
                        detail: Text("Nothing needs you right now."), trailing: { EmptyView() })
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
            }
        } else if home.attention.count == 1, let item = home.attention.first, item.required && item.actionable {
            spotlightCard(item)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Needs you")) {
                    if home.attention.count > 1 { CountPill(count: home.attention.count) }
                }
                ForEach(Array(home.attention.enumerated()), id: \.offset) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.rowText) }
                    Button { go(item) } label: { row(item) }
                        .buttonStyle(RowPressStyle())
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier(item.kind == "schedule" ? "home.reviewWeek" : "")
                }
                Spacer().frame(height: 4)
            }
            .card(padding: 0)
        }
    }

    /// Opens the item itself, not just its tab (clean-up pass, Dec 10, 2026): the week, the request or the time fix.
    private func go(_ item: AttentionItem) {
        switch item.kind {
        case "schedule":
            if CalendarMath.date(item.id) != nil { openWeek(item.id) }
            tab = .schedule
        case "time_off": openRequest("t-\(item.id)")
        case "shift_change": openRequest("c-\(item.id)")
        case "time_correction": openFix(item.id)
        default: tab = destination(item)
        }
    }

    /// Glyph, title and one detail line; "Review" in teal words with the chevron, or the chevron alone. At accessibility
    /// sizes "Review" moves under the words so the title keeps whole words.
    private func row(_ item: AttentionItem) -> some View {
        let review = item.required && item.actionable
        return CardRow(leading: { RowGlyph(name: icon(item.kind), tone: item.required ? .warning : nil) },
                       title: title(item), detail: detail(item), stacksTrailing: review, trailing: {
            HStack(spacing: 4) {
                if review { Text("Review").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal) }
                Icon("caretRight", size: 14).foregroundStyle(review ? NV.Color.teal : NV.Color.chevron)
            }
            .frame(minHeight: NV.target)
        })
    }

    /// The one required item as its own card. An amber dot and "Needs you" over the title, the week and places, then
    /// one solid teal Review.
    private func spotlightCard(_ item: AttentionItem) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    StatusChip(text: "Needs you", tone: .wait)
                    title(item).font(NV.Font.title).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                    if let detail = detail(item) {
                        detail.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !typeSize.isAccessibilitySize { RowGlyph(name: icon(item.kind), tone: .warning) }
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("home.attention")
            Button { go(item) } label: { Text("Review") }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier(item.kind == "schedule" ? "home.reviewWeek" : "")
        }
        .padding(NV.Space.inset)
        .card(padding: 0)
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
        if item.kind == "schedule", CalendarMath.date(item.id) != nil {
            // Week and place, so two schedule alerts never read the same (roadmap: no vague status).
            if let places = item.locations, !places.isEmpty {
                return Text("Week of \(Format.weekRange(item.id)) · \(ListFormatter.localizedString(byJoining: places))")
            }
            return Text("Week of \(Format.weekRange(item.id))")
        }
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
        ("Time off", "timeOff", .requests, "timeOff"), ("Can’t work", "cantWork", .requests, "callout"),
        ("Swap a shift", "swap", .requests, "swap"), ("Fix my time", "fixTime", .time, "fixTime"),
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
                        // Rows at large text: bare glyphs, as every list row. The grid's circles stay: there they are
                        // the large touch target.
                        NavRowLabel(icon: item.icon, title: Text(item.title))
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
        .feedback(.selection, trigger: taps)
    }
}

/// Rows don't shrink when pressed; they take a faint wash instead (mock `.row.press:active`).
struct RowPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration) }
    // The environment is read in the returned view (see PressableStyle).
    private struct Look: View {
        let configuration: Configuration
        @Environment(\.surfaceInk) private var surface
        var body: some View {
            configuration.label
                .background(configuration.isPressed ? surface.press : .clear)
                .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
        }
    }
}

/// "Customer Support · Main Office": joins the parts that exist with a middle dot (DESIGN.MD `Dotted`).
enum Dotted {
    static func join(_ parts: [String?]) -> String { parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ") }
}
