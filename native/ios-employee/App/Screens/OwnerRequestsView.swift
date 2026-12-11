import SwiftUI
import NevoraEmployeeKit

/// One request waiting on the Owner, of any kind.
enum OwnerItem: Identifiable, Equatable {
    case timeOff(OwnerTimeOff), change(OwnerShiftChange), fix(OwnerTimeFix)
    var id: String {
        switch self { case .timeOff(let t): "t-\(t.id)"; case .change(let c): "c-\(c.id)"; case .fix(let f): "f-\(f.id)" }
    }
    var employeeName: String {
        switch self { case .timeOff(let t): t.employeeName; case .change(let c): c.employeeName; case .fix(let f): f.employeeName }
    }
    /// The server's own check says this can't be decided as it stands.
    var blocked: Bool {
        switch self { case .timeOff: false; case .change(let c): !c.canApprove; case .fix(let f): !f.canDecide }
    }
}

/// Owner Requests: what waits on the Owner, by kind, each opened to decide. The server keeps every rule and checks the
/// request again on each decision; a kind it couldn't read says so instead of looking empty.
struct OwnerRequestsView: View {
    let store: OwnerStore
    /// Read for the shifts a time-off request lands on, shown before Approve.
    let schedule: OwnerScheduleStore
    /// Set by Home's For you today: the request to open as Requests appears, by its `OwnerItem` id.
    var openItem: Binding<String?> = .constant(nil)
    @State private var opened: Opened?
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var decided: LocalizedStringKey?
    /// A can't-work just approved: its shift needs someone else, so Find cover stays offered until it's opened.
    @State private var needsCover: NeedsCover?

    struct NeedsCover: Equatable, Hashable { let calloutId: String; let name: String; let date: String; let timeZone: String }

    var body: some View {
        HeroScreen(refresh: { await store.loadRequests() }) {
            HeroTopBar(profile: true, help: "requests")
            HeroTitle(title: Text("Requests"), sub: subtitle, reserveSub: true).padding(.top, 10)
        } content: {
            if let decided {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(decided), trailing: { EmptyView() })
                    .card(padding: 0).accessibilityElement(children: .combine).dropIn()
                    .accessibilityIdentifier("owner.requests.decided")
            }
            if let requests = store.requests.value {
                if let error = store.requests.error {
                    StaleNote(error: error, stale: Text("Requests didn’t refresh.")) { await store.loadRequests() }
                }
                if requests.waitingCount == 0 && !hasUnavailable(requests) {
                    // Find cover heads the Shift changes card, which stays for it after the last request is decided.
                    section(Text("Shift changes"), [], unavailable: false, id: "shiftChanges").transition(.inPlace)
                    Moment(art: .allCaughtUp, title: Text("You’re all caught up"), message: Text("New requests show up here."))
                        .arrive(0).accessibilityIdentifier("owner.requests.empty")
                        .transition(.inPlace)
                } else {
                    section(Text("Time off"), requests.timeOff.items.map(OwnerItem.timeOff), unavailable: requests.timeOff == .unavailable, id: "timeOff").arrive(0).transition(.inPlace)
                    section(Text("Shift changes"), requests.shiftChanges.items.map(OwnerItem.change), unavailable: requests.shiftChanges == .unavailable, id: "shiftChanges").arrive(1).transition(.inPlace)
                    section(Text("Time fixes"), requests.timeFixes.items.map(OwnerItem.fix), unavailable: requests.timeFixes == .unavailable, id: "timeFixes").arrive(2).transition(.inPlace)
                }
                history.arrive(3)
                FreshnessLine(updated: requests.observedAt, offline: store.requests.error == .offline).frame(maxWidth: .infinity)
            } else if let error = store.requests.error {
                LoadProblem(error: error, failed: Text("Requests didn’t load."), drawing: true) { await store.loadRequests() }
            } else {
                RequestsSkeleton()
            }
        }
        .task { if store.requests.value == nil { await store.loadRequests() } }
        // For you today opens the one request it named, once the list is here.
        .task(id: openItem.wrappedValue) {
            guard let id = openItem.wrappedValue else { return }
            if store.requests.value == nil { await store.loadRequests() }
            if let requests = store.requests.value {
                let all = requests.timeOff.items.map(OwnerItem.timeOff) + requests.shiftChanges.items.map(OwnerItem.change)
                    + requests.timeFixes.items.map(OwnerItem.fix)
                if let item = all.first(where: { $0.id == id }) { opened = Opened(item: item) }
            }
            openItem.wrappedValue = nil
        }
        .motion(Motion.arrive, value: store.requests.value)
        .motion(Motion.arrive, value: decided)
        // Opening Find cover clears the row: from then on History has the cover.
        .navigationDestination(for: NeedsCover.self) { route in
            OwnerCoverView(calloutId: route.calloutId, timeZone: route.timeZone).onAppear { needsCover = nil }
        }
        .navigationDestination(for: HistoryRoute.self) { _ in OwnerHistoryView() }
        .navigationDestination(for: OwnTimeOffRoute.self) { _ in OwnTimeOffView() }
        .sheet(item: $opened) { open in
            OwnerDecisionSheet(item: open.item, timeZone: store.requests.value?.timeZone ?? "UTC", store: store, schedule: schedule,
                               initialDecision: open.intent, approvedCantWork: { change in
                let zone = store.requests.value?.timeZone ?? TimeZone.current.identifier
                withMotion(Motion.arrive) { needsCover = NeedsCover(calloutId: change.id, name: change.employeeName, date: change.shift.date, timeZone: zone) }
            }) { outcome in
                decided = outcome
                Task { try? await Task.sleep(for: .seconds(4)); withMotion(Motion.arrive) { decided = nil } }
            }
        }
    }

    /// A request opened to decide. A swipe opens it on Approve (true) or Decline (false) instead of the details alone.
    struct Opened: Identifiable {
        let item: OwnerItem
        var intent: Bool? = nil
        var id: String { item.id }
    }

    private var subtitle: Text? {
        guard let count = store.requests.value?.waitingCount else { return nil }
        return count == 0 ? Text("Nothing waiting") : Text("\(count) waiting")
    }

    private func hasUnavailable(_ r: OwnerRequests) -> Bool {
        r.timeOff == .unavailable || r.shiftChanges == .unavailable || r.timeFixes == .unavailable
    }

    @ViewBuilder
    private func section(_ title: Text, _ items: [OwnerItem], unavailable: Bool, id: String) -> some View {
        // A can't-work just approved puts Find cover at the head of Shift changes, not in a one-row card of its own.
        let cover = id == "shiftChanges" ? needsCover : nil
        if unavailable || !items.isEmpty || cover != nil {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: title) { if !items.isEmpty { CountPill(count: items.count) } }
                if unavailable {
                    InsetNote(icon: "warning", tone: .warning, title: Text("These didn’t load."), detail: Text("Pull down to try again."))
                        .padding(.horizontal, 12).padding(.bottom, 12)
                }
                if let cover {
                    NavigationLink(value: cover) {
                        // Amber: the shift has no one yet. The tone means something here.
                        NavRowLabel(icon: "pickUp", tone: .warning, title: Text("Find cover for \(cover.name)"),
                                    detail: Text(verbatim: Format.longDay(cover.date)))
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("owner.requests.findCover")
                    .dropIn()
                    if !items.isEmpty { RowDivider(inset: typeSize.isAccessibilitySize ? NV.Space.inset : NV.Space.rowText) }
                }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: typeSize.isAccessibilitySize ? NV.Space.inset : NV.Space.rowText) }
                    row(item)
                }
            }
            // Rows clip to the card's own shape, so a swiped row's action meets the rounded corner cleanly.
            .clipShape(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous))
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.requests.\(id)")
            .transition(.inPlace)
        }
    }

    /// Requests the server lets the Owner decide can be swiped: right to approve, left to decline. Either swipe opens
    /// the request on that decision, so the Owner still sees what they're deciding and confirms it. At accessibility
    /// text sizes a swipe would cover most of the name, so Approve and Decline sit under the request instead, and open
    /// the same sheet and confirmation.
    @ViewBuilder private func row(_ item: OwnerItem) -> some View {
        let label = OwnerItemRow(item: item, timeZone: store.requests.value?.timeZone ?? "UTC")
        if !item.blocked && typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 0) {
                Button { opened = Opened(item: item) } label: { label }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("owner.request.\(item.id)")
                // Accessibility sizes only: the two answers stack, each full width.
                VStack(spacing: 10) { decide(item, approve: true); decide(item, approve: false) }
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
            }
            .transition(.inPlace)
        } else if item.blocked {
            Button { opened = Opened(item: item) } label: { label }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.request.\(item.id)")
                .transition(.inPlace)
        } else {
            SwipeRow(
                leading: .init(title: "Approve", icon: "check", tint: NV.Color.tealFill) { opened = Opened(item: item, intent: true) },
                trailing: .init(title: "Decline", icon: "close", tint: NV.Color.redFill) { opened = Opened(item: item, intent: false) },
                tap: { opened = Opened(item: item) },
                identifier: "owner.request.\(item.id)"
            ) { label }
            .transition(.inPlace)
        }
    }

    private func decide(_ item: OwnerItem, approve: Bool) -> some View {
        let tint = approve ? NV.Color.teal : NV.Color.red
        return Button { opened = Opened(item: item, intent: approve) } label: { Text(approve ? "Approve" : "Decline") }
            .buttonStyle(SecondaryButtonStyle(tint: tint, edge: tint.opacity(0.35)))
            .accessibilityLabel(approve ? Text("Approve, \(item.employeeName)") : Text("Decline, \(item.employeeName)"))
            .accessibilityInputLabels([Text(approve ? "Approve" : "Decline")])
            .accessibilityIdentifier("owner.request.\(item.id).\(approve ? "approve" : "decline")")
    }

    /// The Owner's own time off, then History: one card, two ways on.
    private var history: some View {
        VStack(spacing: 0) {
            NavigationLink(value: OwnTimeOffRoute.list) {
                NavRowLabel(icon: "timeOff", title: Text("Your time off"), detail: Text("Add your own. It’s approved when you save it."))
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("owner.requests.ownTimeOff")
            RowDivider(inset: typeSize.isAccessibilitySize ? NV.Space.inset : NV.Space.rowText)
            NavigationLink(value: HistoryRoute.history) {
                NavRowLabel(icon: "requests", title: Text("History"), detail: Text("Decided requests, by person and type"))
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("owner.requests.history")
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }
}

/// Date key, who asked, and what for.
struct OwnerItemRow: View {
    let item: OwnerItem
    let timeZone: String
    var body: some View {
        CardRow(leading: { DateKey(iso: date) }, title: Text(verbatim: item.employeeName), detail: Text(verbatim: detail), trailing: {
            if item.blocked { StatusChip(text: "Check", tone: .wait) } else { Icon("caretRight", size: 14).foregroundStyle(NV.Color.grey) }
        })
        .accessibilityElement(children: .combine)
    }

    private var date: String {
        switch item {
        case .timeOff(let t): t.startDate
        case .change(let c): c.shift.date
        case .fix(let f): Format.instantISODay(f.proposedStartAt, timeZone: timeZone)
        }
    }

    private var detail: String {
        switch item {
        case .timeOff(let t): Dotted.join([String(localized: "Time off"), Format.dateRange(t.startDate, t.endDate), OwnerText.span(t)])
        case .change(let c): Dotted.join([OwnerText.kind(c), Format.shiftRange(c.shift.startTime, c.shift.endTime)])
        case .fix(let f): Dotted.join([OwnerText.fixKind(f.kind), Format.clockRange(f.proposedStartAt, f.proposedEndAt, timeZone: timeZone)])
        }
    }
}

/// One request to decide: what was asked, then Approve or Decline. Declining time off or a time fix can carry a note
/// to the person. The server checks the request again; what it answers is what the sheet shows.
struct OwnerDecisionSheet: View {
    let item: OwnerItem
    let timeZone: String
    let store: OwnerStore
    /// Where a time-off request's conflicts are read from.
    var schedule: OwnerScheduleStore? = nil
    /// Opened by a swipe: go straight to Approve (true) or Decline (false).
    var initialDecision: Bool? = nil
    /// Called once a can't-work is approved, so the screen behind can offer Find cover.
    var approvedCantWork: ((OwnerShiftChange) -> Void)? = nil
    let decided: (LocalizedStringKey) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var confirming: Bool?
    @State private var declining = false
    @State private var note = ""
    @State private var problem: Problem?
    @State private var finished: Bool?
    /// The decision in flight: true for Approve, false for Decline.
    @State private var sending: Bool?
    @State private var operation = UUID()
    @State private var conflicts: Conflicts = .checking
    @State private var discarding = false
    @FocusState private var noteFocused: Bool
    /// A typed decline note: Close and swipe-down ask first. While a decision sends, neither ends the sheet
    /// (independent review, Dec 9, 2026).
    private var dirty: Bool { finished == nil && sending == nil && declining && !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// The person's shifts during a time-off request, read from the schedule before the Owner approves.
    enum Conflicts: Equatable {
        case checking, none, shifts([OwnerShift], places: [String: String]), unclear, unavailable
        /// No shifts in the weeks checked, but the request runs past them.
        case noneChecked(weeks: Int)
    }

    var body: some View {
        SheetScaffold(title: Text(verbatim: item.employeeName), close: { if dirty { discarding = true } else { dismiss() } }) {
            HStack { StatusChip(text: chip, tone: .wait); Spacer() }
            details
            if case .timeOff = item { conflictNote }
            if let notice = blockedNotice {
                InsetNote(icon: "warning", tone: .warning, title: Text(verbatim: notice)).card(padding: 0)
            }
            if declining { noteField.stepIn() }
            if let problem { ProblemNote(problem: problem).dropIn() }
            actions
            StillWorking(busy: sending != nil)
        }
        .motion(Motion.arrive, value: declining)
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: finished)
        .feedback(.done, trigger: finished) { _, now in now != nil }
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: sending != nil, asking: $discarding) { dismiss() }
        .task {
            // Time off: read the person's shifts first, so a swipe to Approve asks only once the warning is known.
            async let settle: Void = { try? await Task.sleep(for: .milliseconds(650)) }()
            await checkConflicts()
            await settle
            // A swipe opened this sheet on a decision: let the sheet settle, then ask.
            guard let approve = initialDecision else { return }
            if approve, canApprove { confirming = true } else if !approve, canDecline { startDecline() }
        }
        .feedback(.threshold, trigger: confirming) { _, now in now != nil }
        .confirmation(Text(confirming == true ? "Approve this request?" : "Decline this request?"),
                            isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } })) {
            if let approve = confirming {
                Button(approve ? "Approve" : "Decline", role: approve ? nil : .destructive) { Task { await decide(approve) } }
                Button("Not now", role: .cancel) {}
            }
        } message: {
            if confirming == true, let other = swapPartner {
                Text("\(item.employeeName) and \(other) get a notification.")
            } else if confirming == true, case .shifts(let list, _) = conflicts {
                conflictTitle(list.count) + Text(verbatim: " ") + Text("\(item.employeeName) gets a notification.")
            } else {
                Text("\(item.employeeName) gets a notification.")
            }
        }
    }

    // MARK: Conflicts

    private func checkConflicts() async {
        let found = await readConflicts()
        withMotion(Motion.arrive) { conflicts = found }
    }

    private func readConflicts() async -> Conflicts {
        guard case .timeOff(let request) = item, let schedule else { return .none }
        let mondays = TimeOffConflicts.weeks(for: request)
        for monday in mondays { await schedule.load(monday) }
        let weeks = mondays.compactMap { schedule.week($0).value }
        guard weeks.count == mondays.count, mondays.allSatisfy({ schedule.week($0).error == nil }) else { return .unavailable }
        guard let shifts = TimeOffConflicts.shifts(for: request, in: weeks) else { return .unclear }
        var places: [String: String] = [:]
        for week in weeks { for location in week.locations { places[location.id] = location.name } }
        if shifts.isEmpty { return TimeOffConflicts.fitsCheck(request) ? .none : .noneChecked(weeks: mondays.count) }
        return .shifts(shifts, places: places)
    }

    private func conflictTitle(_ count: Int) -> Text {
        count == 1 ? Text("\(item.employeeName) has 1 shift during this time off.") : Text("\(item.employeeName) has \(count) shifts during this time off.")
    }

    /// A warning, not a rule: the server decides the request. Each shift on its own line: day, time and place.
    @ViewBuilder private var conflictNote: some View {
        switch conflicts {
        case .checking:
            HStack(spacing: 10) {
                ProgressView().tint(NV.Color.grey)
                Text("Checking their shifts for these days").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            }
            .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
            .padding(.horizontal, 14)
            .card(padding: 0)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("owner.decision.conflicts.checking")
            .transition(.inPlace)
        case .none:
            InsetNote(icon: "checkCircle", tone: .success, title: Text("No shifts during this time off."))
                .card(padding: 0).accessibilityIdentifier("owner.decision.conflicts.none")
        case .shifts(let list, let places):
            InsetNote(icon: "warning", tone: .warning, title: conflictTitle(list.count),
                      detail: Text(verbatim: list.map { Dotted.join([Format.longDay($0.date), Format.shiftRange($0.startTime, $0.endTime), places[$0.locationId]]) }
                                                    .joined(separator: "\n")))
                .card(padding: 0)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("owner.decision.conflicts")
        case .noneChecked(let weeks):
            InsetNote(icon: "warning", tone: .warning, title: Text("No shifts in the first \(weeks) weeks of this time off."),
                      detail: Text("Check the later weeks on Schedule before you approve."))
                .card(padding: 0).accessibilityElement(children: .combine).accessibilityIdentifier("owner.decision.conflicts.partial")
        case .unclear:
            InsetNote(icon: "warning", tone: .warning, title: Text("More than one person is named \(item.employeeName), so their shifts aren’t shown here."))
                .card(padding: 0).accessibilityIdentifier("owner.decision.conflicts.unclear")
        case .unavailable:
            InsetNote(icon: "warning", tone: .warning, title: Text("The schedule didn’t load, so their shifts for these days aren’t shown."))
                .card(padding: 0).accessibilityIdentifier("owner.decision.conflicts.unavailable")
        }
    }

    /// The other person in an approved swap; the server notifies both of them.
    private var swapPartner: String? {
        if case .change(let c) = item, c.kind == "swap" { c.otherName } else { nil }
    }

    // MARK: Details

    @ViewBuilder private var details: some View {
        switch item {
        case .timeOff(let t):
            VStack(spacing: 0) {
                DetailRow(label: "When", value: Text(verbatim: Dotted.join([Format.dateRange(t.startDate, t.endDate), OwnerText.span(t)])))
                if let label = t.ptoPolicyLabel {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Paid time off", value: Text(verbatim: Dotted.join([label, t.ptoMinutes.map { String(localized: "\(Format.hours(minutes: $0))\u{00A0}h") }])))
                }
                if let reason = t.reason, !reason.isEmpty {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Their note", value: Text(verbatim: reason))
                }
            }
            .card(padding: 0)
        case .change(let c):
            VStack(alignment: .leading, spacing: 6) {
                Text(c.kind == "swap" ? "\(c.employeeName) gives" : "Shift").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                ShiftSummaryCard(date: c.shift.date, start: c.shift.startTime, end: c.shift.endTime, detail: Dotted.join([c.shift.positionName, c.shift.locationName]))
            }
            if let other = c.otherShift {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(c.otherName ?? String(localized: "Teammate")) gives").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                    ShiftSummaryCard(date: other.date, start: other.startTime, end: other.endTime, detail: Dotted.join([other.positionName, other.locationName]))
                }
            }
            if c.kind == "cover" || c.isCantWork {
                VStack(spacing: 0) {
                    if c.kind == "cover", let name = c.otherName { DetailRow(label: "Covered by", value: Text(verbatim: name)) }
                    if let code = c.reasonCode { DetailRow(label: "Reason", value: Text(OwnerText.reason(code))) }
                    if let note = c.note, !note.isEmpty {
                        RowDivider(inset: NV.Space.inset)
                        DetailRow(label: "Their note", value: Text(verbatim: note))
                    }
                }
                .card(padding: 0)
            }
        case .fix(let f):
            VStack(spacing: 0) {
                DetailRow(label: "Day", value: Text(verbatim: Format.instantDayLong(f.proposedStartAt, timeZone: timeZone)))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Recorded", value: Text(verbatim: recorded(f)))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Requested time", value: Text(verbatim: Dotted.join([range(f.proposedStartAt, f.proposedEndAt), f.breakName])))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Their reason", value: Text(verbatim: f.reason))
            }
            .card(padding: 0)
        }
    }

    private func range(_ a: Date, _ b: Date) -> String { Format.clockRange(a, b, timeZone: timeZone) }
    private func recorded(_ f: OwnerTimeFix) -> String {
        guard let start = f.originalStartAt, let end = f.originalEndAt else { return String(localized: "Nothing recorded") }
        return range(start, end)
    }

    private var chip: LocalizedStringKey {
        switch item {
        case .timeOff: "Time off"
        case .change(let c): c.isCantWork ? "Can’t work" : c.kind == "swap" ? "Swap" : "Cover"
        case .fix: "Time fix"
        }
    }

    /// Why Approve is off, from the server's own check.
    private var blockedNotice: String? {
        switch item {
        case .timeOff: nil
        // No notice means the server couldn't run its check just now, not that the request is refused.
        case .change(let c): c.canApprove ? nil : (c.notice ?? String(localized: "We couldn’t check this request. Close this and pull down on Requests to check again."))
        case .fix(let f): f.canDecide ? nil : f.baseChanged && f.declinable ? String(localized: "The recorded time changed after this was sent, so it can’t be approved as it is. Decline it, and \(f.employeeName) can send a new fix from Time.")
            : String(localized: "This fix is about you, so someone else decides it.")
        }
    }

    private var canApprove: Bool {
        switch item { case .timeOff: true; case .change(let c): c.canApprove; case .fix(let f): f.canDecide }
    }
    private var canDecline: Bool {
        // A fix whose recorded time changed can still be declined (only approval checks the time); the Owner's own fix can't.
        switch item { case .timeOff, .change: true; case .fix(let f): f.declinable }
    }
    private var takesNote: Bool { if case .change = item { false } else { true } }

    // MARK: Note and actions

    private var noteField: some View {
        VStack(alignment: .leading, spacing: 10) {
            FieldHeader(title: Text("Note for \(item.employeeName)"), tag: Text("Optional"), count: note.count, limit: OwnerDecision.noteLimit)
            TextField(text: $note, prompt: Text(verbatim: ""), axis: .vertical) { Text("Why it can’t be approved") }
                .lineLimit(3...5).focused($noteFocused)
                .wrappingHint(Text("Why it can’t be approved"), showing: note.isEmpty)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .padding(14)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                .accessibilityIdentifier("owner.decision.note")
        }
        .card(padding: 18)
    }

    @ViewBuilder private var actions: some View {
        let busy = store.working.contains(requestId)
        if declining {
            Button { noteFocused = false; confirming = false } label: {
                CommandLabel(phase: finished == false ? .done : sending == false ? .busy : .idle, tint: NV.Color.red) { Text("Decline request") }
            }
            .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.35)))
            .disabled(busy || finished != nil || note.count > OwnerDecision.noteLimit)
            .accessibilityIdentifier("owner.decision.confirmDecline")
            .transition(.inPlace)
            Button("Back") { declining = false; noteFocused = false }
                .buttonStyle(QuietButtonStyle()).disabled(busy || finished != nil)
                .transition(.inPlace)
        } else {
            if canApprove {
                Button { confirming = true } label: {
                    CommandLabel(phase: finished == true ? .done : sending == true ? .busy : .idle) { Text("Approve") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: sending == true || finished == true))
                .disabled(busy || finished != nil || conflicts == .checking)
                .accessibilityIdentifier("owner.decision.approve")
                .transition(.inPlace)
            }
            if canDecline {
                Button { startDecline() } label: {
                    CommandLabel(phase: finished == false ? .done : sending == false ? .busy : .idle, tint: NV.Color.red) { Text("Decline") }
                }
                .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
                .disabled(busy || finished != nil)
                .accessibilityIdentifier("owner.decision.decline")
                .transition(.inPlace)
            }
        }
    }

    private func startDecline() {
        if takesNote { declining = true; noteFocused = true } else { confirming = false }
    }

    private var requestId: String {
        switch item { case .timeOff(let t): t.id; case .change(let c): c.id; case .fix(let f): f.id }
    }

    private func decide(_ approve: Bool) async {
        problem = nil
        sending = approve
        defer { sending = nil }
        let decision: OwnerDecision = switch item {
        case .timeOff(let t): .timeOff(requestId: t.id, approve: approve, note: note)
        case .change(let c): .shiftChange(c, approve: approve, operationId: operation)
        case .fix(let f): .timeFix(f, approve: approve, note: approve ? nil : note, operationId: operation)
        }
        switch await store.decide(decision) {
        case .success(.done):
            finished = approve
            if approve, case .change(let c) = item, c.isCantWork { approvedCantWork?(c) }
            UIAccessibility.post(notification: .announcement, argument: approve ? String(localized: "Approved") : String(localized: "Declined"))
            try? await Task.sleep(for: .milliseconds(650))
            if approve, let other = swapPartner {
                decided("Approved. \(item.employeeName) and \(other) get a notification.")
            } else {
                decided(approve ? "Approved. \(item.employeeName) gets a notification." : "Declined. \(item.employeeName) gets a notification.")
            }
            dismiss()
        case .success(.changed):
            operation = UUID()
            problem = .refused(String(localized: "This request changed. Close it and check it again."))
        case .success(.refused(let code)):
            operation = UUID()
            problem = .refused(OwnerText.refusal(code))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. Nothing was sent."))
        default:
            problem = .unconfirmed(String(localized: "We couldn’t confirm it. Try again. It won’t go through twice."))
        }
    }
}

enum OwnerText {
    static func span(_ t: OwnerTimeOff) -> String {
        if let s = t.startTime, let e = t.endTime { return Format.shiftRange(s, e) }
        let days = Calendar.utc.dateComponents([.day], from: day(t.startDate), to: day(t.endDate)).day.map { $0 + 1 } ?? 1
        return days == 1 ? String(localized: "All day") : String(localized: "\(days) days")
    }

    private static func day(_ iso: String) -> Date {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return .now }
        return Calendar.utc.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) ?? .now
    }

    static func kind(_ c: OwnerShiftChange) -> String {
        c.isCantWork ? String(localized: "Can’t work") : c.kind == "swap" ? String(localized: "Swap") : String(localized: "Cover")
    }

    static func fixKind(_ kind: String) -> String {
        switch kind {
        case "BREAK_BOUNDARY": String(localized: "Break time")
        case "MISSING_ENTRY": String(localized: "Missing shift")
        default: String(localized: "Clock in or out")
        }
    }

    static func reason(_ code: String) -> LocalizedStringKey {
        switch code {
        case "ILLNESS": "Illness"
        case "FAMILY_EMERGENCY": "Family emergency"
        case "TRANSPORTATION": "Transportation"
        case "SCHOOL": "School conflict"
        case "PERSONAL_EMERGENCY": "Personal emergency"
        default: "Other"
        }
    }

    static func refusal(_ code: String) -> String {
        switch code {
        case "pto_balance": String(localized: "There isn’t enough paid time off left for this request.")
        case "pto_overlap": String(localized: "This overlaps time off that’s already approved.")
        case "self_review": String(localized: "This request is about you, so someone else decides it.")
        case "stale_source": String(localized: "The recorded time changed. Close it and check it again.")
        case "overlap": String(localized: "That time overlaps other recorded time.")
        case "finalized_period": String(localized: "That week is final, so its time can’t change.")
        case "payroll_approved": String(localized: "Payroll for that week is approved, so its time can’t change.")
        case "live_state": String(localized: "They’re clocked in right now. Decide this after they clock out.")
        case "invalid_interval": String(localized: "Those times don’t make a valid shift. Decline it and ask for a new fix.")
        case "TERMINAL": String(localized: "This request is already closed.")
        default: String(localized: "This couldn’t be decided right now. Try again in a moment.")
        }
    }
}
