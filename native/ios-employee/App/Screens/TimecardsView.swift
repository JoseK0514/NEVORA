import SwiftUI
import NevoraEmployeeKit

/// The Owner's Timecards, one Monday–Sunday week at a time: who's ready to approve, what holds the others back, and
/// "Approve all clean". Only the web's own issues hold a card back; the other chips are information. Each approval is
/// the web's own command, one card at a time. Payroll stays on the web.
struct TimecardsView: View {
    /// The workplace's zone: the week's times are read in it.
    let timeZone: String
    /// The Monday to open on (Home's "Approve timecards" opens last week); nil opens this week.
    var startWeek: String? = nil
    @Environment(AppModel.self) private var app
    @State private var store: TimecardsStore?
    @State private var confirmingAll = false
    /// The clean cards as they were when Approve all clean was tapped: the confirmation names them and only they are sent.
    @State private var confirmed: [OwnerTimecardWeek.Person] = []
    @State private var batch: (tone: Tone, text: String)?
    @State private var approvedAll = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 4) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Timecards"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load(); await store?.loadOffline() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.week.value)
        .motion(Motion.arrive, value: batch?.text)
        .feedback(.done, trigger: approvedAll)
        .task {
            if store == nil { store = TimecardsStore(app: app) }
            if store?.week.value == nil {
                if let startWeek { await store?.show(week: startWeek) } else { await store?.load() }
            }
            // Read here too, so the Clocker checks row can count what's waiting.
            if store?.offline.value == nil { await store?.loadOffline() }
        }
        .accessibilityIdentifier("owner.timecards")
    }

    @ViewBuilder private func content(_ store: TimecardsStore) -> some View {
        WeekSwitcher(weekStart: store.weekStart, busy: store.week.isLoading || !store.approving.isEmpty) { monday in
            batch = nil
            Task { await store.show(week: monday) }
        }
        .arrive(0)
        if let week = store.week.value {
            if let error = store.week.error {
                StaleNote(error: error, stale: Text("Timecards didn’t refresh.")) { await store.load() }
            }
            if week.timeClockSetupNeeded {
                InsetNote(icon: "clock", tone: .warning, title: Text("The time clock isn’t set up yet."),
                          detail: Text("Timecards fill in once people clock in. Set it up on the web."))
                    .card(padding: 0)
            }
            if let batch {
                // A stopped batch says who was approved, who stopped it and who wasn't sent: it sits in a card, like the
                // time clock note, so it reads as something to act on. A clean batch stays a light line.
                if batch.tone == .success {
                    Notice(tone: batch.tone, text: Text(verbatim: batch.text)).dropIn().accessibilityIdentifier("owner.timecards.batch")
                } else {
                    Notice(tone: batch.tone, text: Text(verbatim: batch.text)).card().dropIn().accessibilityIdentifier("owner.timecards.batch")
                }
            }
            if week.people.isEmpty {
                // A whole list with nothing in it: the illustrated empty state (one empty-state rule, Dec 10, 2026).
                Moment(art: .nothingYet, title: Text("No time recorded this week"), message: Text("Hours show up here after people clock in on the Clocker."))
                    .accessibilityIdentifier("owner.timecards.empty")
            } else {
                approveAll(week, store: store).arrive(1).transition(.inPlace)
                people(week, store: store).arrive(2).transition(.inPlace)
            }
            NavigationLink { ClockerRecoveryView(store: store, timeZone: timeZone) } label: {
                CardRow(leading: { RowGlyph(name: "timer") }, title: Text("Clocker checks"), detail: Text("Help requests and punches saved offline"), trailing: {
                    HStack(spacing: 10) {
                        if let held = store.offline.value?.items.count, held > 0 { CountPill(count: held) }
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityValue((store.offline.value?.items.count ?? 0) > 0 ? Text("\(store.offline.value?.items.count ?? 0) to check") : Text(verbatim: ""))
            .card(padding: 0).arrive(3)
            .accessibilityIdentifier("owner.timecards.recovery")
            .transition(.inPlace)
            StillWorking(busy: !store.approving.isEmpty)
        } else if let error = store.week.error {
            LoadProblem(error: error, failed: Text("Timecards didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 5)
        }
    }

    @ViewBuilder private func approveAll(_ week: OwnerTimecardWeek, store: TimecardsStore) -> some View {
        let clean = week.clean
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(clean.isEmpty ? "Nothing ready to approve" : clean.count == 1 ? "1 ready to approve" : "\(clean.count) ready to approve")
                    .font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
                Spacer(minLength: 0)
            }
            if !clean.isEmpty {
                // What the confirmation names is what gets sent: the clean cards as shown now.
                Button { confirmed = clean; confirmingAll = true } label: {
                    CommandLabel(phase: store.approving.isEmpty ? .idle : .busy) { Text("Approve all clean") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: !store.approving.isEmpty))
                .disabled(!store.approving.isEmpty)
                .accessibilityIdentifier("owner.timecards.approveAll")
                .confirmation(Text(confirmed.count == 1 ? "Approve 1 timecard?" : "Approve \(confirmed.count) timecards?"), isPresented: $confirmingAll) {
                    Button("Approve") {
                        let people = confirmed
                        Task { await runBatch(store, confirmed: people, names: Dictionary(week.people.map { ($0.employeeId, $0.name) }, uniquingKeysWith: { first, _ in first })) }
                    }
                    Button("Not now", role: .cancel) {}
                } message: {
                    Text(verbatim: ListFormatter.localizedString(byJoining: confirmed.map(\.name)))
                }
                .transition(.inPlace)
            }
        }
        .card(padding: 18)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.timecards.ready")
    }

    private func people(_ week: OwnerTimecardWeek, store: TimecardsStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("People")) { CountPill(count: week.people.count) }
            ForEach(Array(week.people.enumerated()), id: \.element.id) { index, person in
                if index > 0 { RowDivider() }
                NavigationLink { TimecardPersonView(store: store, employeeId: person.employeeId, timeZone: timeZone) } label: {
                    TimecardRow(person: person, approving: store.approving.contains(person.employeeId))
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.timecard.\(person.employeeId)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.timecards.people")
    }

    private func runBatch(_ store: TimecardsStore, confirmed: [OwnerTimecardWeek.Person], names: [String: String]) async {
        batch = nil
        // The store reloads a stale view first and sends only these people, as they were confirmed.
        let result = await store.approveAll(confirmed)
        let approved = result.approved.count
        var text = approved == 1 ? String(localized: "Approved 1 timecard.") : String(localized: "Approved \(approved) timecards.")
        if let stop = result.stoppedAt {
            let name = names[stop.employeeId] ?? ""
            text += " " + TimecardText.stopped(name, stop.outcome)
            if !result.notSent.isEmpty {
                text += " " + String(localized: "Not sent: \(ListFormatter.localizedString(byJoining: result.notSent.compactMap { names[$0] })).")
            }
        }
        if approved > 0 { approvedAll += 1 }
        withMotion(Motion.arrive) { batch = (result.stoppedAt == nil ? .success : .warning, text) }
        UIAccessibility.post(notification: .announcement, argument: text)
    }
}

/// Back a week, the week shown, forward a week.
struct WeekSwitcher: View {
    let weekStart: String?
    var busy = false
    let show: (String) -> Void
    var body: some View {
        HStack(spacing: 4) {
            step(-7, icon: "caretLeft", label: Text("Previous week"), id: "week.previous")
            Spacer(minLength: 0)
            Text(verbatim: weekStart.map(Format.weekRange) ?? " ").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink)
                .monospacedDigit().multilineTextAlignment(.center)
                .accessibilityIdentifier("week.shown")
            Spacer(minLength: 0)
            step(7, icon: "caretRight", label: Text("Next week"), id: "week.next")
        }
        .padding(.horizontal, 6).frame(minHeight: NV.touch)
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }

    private func step(_ days: Int, icon: String, label: Text, id: String) -> some View {
        Button { if let weekStart, let next = CalendarMath.addDays(days, to: weekStart) { show(next) } } label: {
            Icon(icon, size: 16).foregroundStyle(NV.Color.ink).frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .disabled(weekStart == nil || busy)
        .accessibilityLabel(label)
        .accessibilityIdentifier(id)
    }
}

/// A person's week in the list: name, recorded time, and the chips that matter.
struct TimecardRow: View {
    let person: OwnerTimecardWeek.Person
    let approving: Bool
    var body: some View {
        CardRow(leading: { Initials(first: first, last: last, muted: false) }, title: Text(verbatim: person.name),
                detail: Text(verbatim: Dotted.join([Format.duration(seconds: person.recordedMinutes * 60), shifts])), stacksTrailing: true, trailing: {
            if approving { ProgressView().tint(NV.Color.grey) } else { TimecardChips(person: person, limit: 2) }
        })
        .accessibilityElement(children: .combine)
    }
    private var shifts: String { person.entries.count == 1 ? String(localized: "1 shift") : String(localized: "\(person.entries.count) shifts") }
    private var first: String { String(person.name.split(separator: " ").first ?? "") }
    private var last: String { String(person.name.split(separator: " ").dropFirst().last ?? "") }
}

/// What holds a card back first, then information, then where it stands. Each fact once: a missed punch is already
/// said by "Not clocked out".
struct TimecardChips: View {
    let person: OwnerTimecardWeek.Person
    var limit = 10
    @Environment(AppModel.self) private var app
    var body: some View {
        let chips = TimecardText.chips(person, own: person.employeeId == app.owner?.employee.id)
        VStack(alignment: .trailing, spacing: 2) {
            ForEach(Array(chips.prefix(limit).enumerated()), id: \.offset) { _, chip in StatusChip(text: chip.0, tone: chip.1) }
            if chips.count > limit { Text("\(chips.count - limit) more").font(NV.Font.caption).foregroundStyle(NV.Color.grey) }
        }
    }
}

enum TimecardText {
    /// `issues: false` leaves out what blocks approval, for the person's own page, where "Fix before approving" says it.
    /// `own`: the signed-in Owner's card, marked Yours; it's approved like anyone's.
    static func chips(_ p: OwnerTimecardWeek.Person, issues withIssues: Bool = true, own: Bool = false) -> [(LocalizedStringKey, StatusChip.Tone)] {
        var out: [(LocalizedStringKey, StatusChip.Tone)] = withIssues ? p.issues.map { (issue($0), .stop) } : []
        let saysMissed = p.issues.contains(.openEntry) || p.issues.contains(.openBreak)
        for flag in p.flags {
            switch flag {
            case .missedPunch: if !saysMissed { out.append(("Missed punch", .wait)) }
            case .longShift: out.append(("Shift over 12 h", .wait))
            case .overHours:
                if let limit = p.maximumWeeklyHours {
                    let key: LocalizedStringKey = "Over \(CoverPersonRow.number(limit))\u{00A0}h"
                    out.append((key, .wait))
                } else { out.append(("Over their hours", .wait)) }
            }
        }
        if p.pendingCorrections > 0 && !p.issues.contains(.pendingCorrection) { out.append(("Time fix waiting", .wait)) }
        switch (p.state, p.blockedBy) {
        case (.approved, _): out.append(("Approved", .done))
        case (.finalized, _): out.append(("Final", .done))
        case (_, .yours?): out.append(("Yours", .info))
        default:
            if own { out.append(("Yours", .info)) }
            if p.canApprove { out.append(("Ready", .info)) }
        }
        return out
    }

    static func issue(_ issue: OwnerTimecardWeek.Issue) -> LocalizedStringKey {
        switch issue {
        case .periodOpen: "Week not over"
        case .openEntry: "Not clocked out"
        case .openBreak: "Break not ended"
        case .pendingCorrection: "Time fix waiting"
        case .overlappingTime: "Times overlap"
        case .missingShiftDisposition: "Missed shift to settle"
        case .other: "Check on the web"
        }
    }

    /// What to do about an issue, in the person's detail.
    static func fix(_ issue: OwnerTimecardWeek.Issue) -> LocalizedStringKey {
        switch issue {
        case .periodOpen: "The week isn’t over yet. Approve it once it ends."
        case .openEntry: "A shift has no clock-out. Use Add clock-out on it."
        case .openBreak: "A break has no end. Use Fix time on its shift."
        case .pendingCorrection: "A time fix is waiting. Decide it in Requests first."
        case .overlappingTime: "Two times overlap. Fix one of them first."
        case .missingShiftDisposition: "A scheduled shift has no time. Settle it on the web."
        case .other: "Something needs a look on the web first."
        }
    }

    static func stopped(_ name: String, _ outcome: Result<CommandOutcome, APIError>) -> String {
        switch outcome {
        case .success(.changed): String(localized: "Stopped at \(name): their time changed. Check it and approve again.")
        case .success(.refused(let reason)): String(localized: "Stopped at \(name): \(refusal(reason))")
        case .failure(.offline): String(localized: "Stopped at \(name): you’re offline.")
        default: String(localized: "Stopped at \(name): we couldn’t confirm it. Pull down to check.")
        }
    }

    /// The reasons the server's approve sends (approve/route.ts): the web's own, plus review_on_web for a calendar
    /// change the web has to reconcile.
    static func refusal(_ reason: String) -> String {
        switch reason {
        case "self_review": String(localized: "This is your own time, so someone else approves it.")
        case "payroll_approved": String(localized: "That week is final.")
        case "unresolved_time": String(localized: "Resolve open time, overlaps and waiting fixes first.")
        case "missing_shift_disposition": String(localized: "A published shift needs a time review first.")
        case "approval_required", "period_state": String(localized: "This timecard changed. Check it and approve again.")
        case "overlapping_period": String(localized: "This week overlaps time that’s final. Reopen that week on the web first.")
        case "review_on_web": String(localized: "Review this week on the web first.")
        default: String(localized: "It couldn’t be approved right now.")
        }
    }

    /// A Clocker punch's kind, in the server's codes (migrations 0014 and 0040): one list for the receipts and the checks.
    static func action(_ raw: String) -> LocalizedStringKey {
        switch raw {
        case "CLOCK_IN": "Clock-in"
        case "CLOCK_OUT": "Clock-out"
        case "START_BREAK": "Break start"
        case "END_BREAK": "Break end"
        default: "Punch"
        }
    }
}

/// One person's week: each day's shifts and breaks, what holds it back, Approve, and Fix time on a shift.
struct TimecardPersonView: View {
    let store: TimecardsStore
    let employeeId: String
    let timeZone: String
    /// The Monday to open on, when it isn't the week shown (an offline punch opens the week the tablet saved it).
    var week: String? = nil
    @Environment(AppModel.self) private var app
    @State private var closingEntry: OwnerTimecardWeek.Entry?
    @State private var confirming = false
    @State private var problem: Problem?
    @State private var done = false
    @State private var fixing: OwnerTimecardWeek.Entry?
    @State private var fixSent: String?

    private var person: OwnerTimecardWeek.Person? { store.week.value?.people.first { $0.employeeId == employeeId } }
    /// The signed-in Owner's own card: their fix and approval take effect as saved.
    private var own: Bool { employeeId == app.owner?.employee.id }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let person {
                    header(person).arrive(0)
                    if let fixSent { Notice(tone: .success, text: Text(verbatim: fixSent)).dropIn().accessibilityIdentifier("timecard.fixSent") }
                    if !person.issues.isEmpty { issues(person).arrive(1).transition(.inPlace) }
                    entries(person).arrive(2)
                    if let problem { ProblemNote(problem: problem).dropIn() }
                    action(person).arrive(3)
                    StillWorking(busy: store.approving.contains(employeeId))
                } else if store.week.value == nil, let error = store.week.error {
                    LoadProblem(error: error, failed: Text("Timecards didn’t load.")) { await store.load() }
                } else if store.week.value == nil {
                    RowsSkeleton(rows: 3)
                } else {
                    StatePanel(tone: .info, title: Text("This timecard isn’t in the week shown."))
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text(verbatim: person?.name ?? ""))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: person)
        .motion(Motion.arrive, value: problem)
        .feedback(.done, trigger: done) { _, now in now }
        .problemFeedback(problem)
        .sheet(item: $fixing) { entry in
            if let person {
                OwnerFixTimeSheet(store: store, person: person, entry: entry, timeZone: timeZone, own: own) { text in
                    withMotion(Motion.arrive) { fixSent = text }
                }
            }
        }
        .sheet(item: $closingEntry) { entry in
            PunchCloseSheet(store: store, entry: entry, timeZone: timeZone, own: own) { text in
                withMotion(Motion.arrive) { fixSent = text }
            }
        }
        .task { if let week, store.weekStart != week { await store.show(week: week) } }
        .accessibilityIdentifier("owner.timecard")
    }

    private func header(_ person: OwnerTimecardWeek.Person) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: Format.duration(seconds: person.recordedMinutes * 60)).font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                Spacer(minLength: 8)
                if let start = store.week.value?.week.startDate { Text(verbatim: Format.weekRange(start)).font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
            }
            Text(verbatim: Dotted.join([String(localized: "\(Format.duration(seconds: person.breakMinutes * 60)) in breaks"),
                                        person.maximumWeeklyHours.map { String(localized: "limit \(CoverPersonRow.number($0))\u{00A0}h") }]))
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            FlowChips(person: person, own: own)
        }
        .card(padding: 18)
        .accessibilityElement(children: .combine)
    }

    private func issues(_ person: OwnerTimecardWeek.Person) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Fix before approving"))
            ForEach(Array(person.issues.enumerated()), id: \.offset) { _, issue in
                InsetNote(icon: "warning", tone: .warning, title: Text(TimecardText.issue(issue)), detail: Text(TimecardText.fix(issue)))
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("timecard.issues")
    }

    private func entries(_ person: OwnerTimecardWeek.Person) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Shifts")) { CountPill(count: person.entries.count) }
            if person.entries.isEmpty {
                InsetNote(icon: "clock", title: Text("No time recorded this week."))
            }
            ForEach(Array(person.entries.enumerated()), id: \.element.id) { index, entry in
                if index > 0 { RowDivider(inset: NV.Space.rowText) }
                // An open punch gets its clock-out added directly; Fix time is for times already recorded.
                TimecardEntryRow(entry: entry, timeZone: timeZone, canFix: entry.canFix && !entry.isOpen && person.blockedBy != .yours && person.state.isOpen,
                                 canClose: entry.isOpen && person.state.isOpen, fix: { fixSent = nil; fixing = entry }, close: { fixSent = nil; closingEntry = entry })
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("timecard.entries")
    }

    @ViewBuilder private func action(_ person: OwnerTimecardWeek.Person) -> some View {
        if person.canApprove {
            let busy = store.approving.contains(employeeId)
            Button { confirming = true } label: {
                CommandLabel(phase: done ? .done : busy ? .busy : .idle) { Text("Approve week") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: busy || done))
            .disabled(busy || done)
            .accessibilityIdentifier("timecard.approve")
            .confirmation(own ? Text("Approve your week?") : Text("Approve \(person.name)’s week?"), isPresented: $confirming) {
                Button("Approve") { Task { await approve(person) } }
                Button("Not now", role: .cancel) {}
            } message: {
                Text("\(Format.duration(seconds: person.recordedMinutes * 60)) recorded.")
            }
            .transition(.inPlace)
        } else if person.blockedBy == .yours {
            InsetNote(icon: "profile", title: Text("This is your own time, so someone else approves it.")).card(padding: 0)
                .transition(.inPlace)
        }
    }

    private func approve(_ person: OwnerTimecardWeek.Person) async {
        problem = nil
        if store.isStale() {
            await store.load()
            guard let fresh = store.week.value?.people.first(where: { $0.employeeId == employeeId }),
                  fresh.revision == person.revision, fresh.sourceHash == person.sourceHash, fresh.canApprove else {
                problem = .refused(String(localized: "This timecard changed. Check it and approve again.")); return
            }
        }
        switch await store.approve(person) {
        case .success(.done):
            done = true
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Approved"))
        case .success(.changed): problem = .refused(String(localized: "This timecard changed. Check it and approve again."))
        case .success(.refused(let reason)): problem = .refused(TimecardText.refusal(reason))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was sent."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it. Pull down to check before trying again."))
        }
    }
}

/// Every chip for one person, wrapping onto more lines as needed.
struct FlowChips: View {
    let person: OwnerTimecardWeek.Person
    var own = false
    var body: some View {
        let chips = TimecardText.chips(person, issues: false, own: own)
        if !chips.isEmpty {
            FlowRow(spacing: 14, lineGap: 4) { ForEach(Array(chips.enumerated()), id: \.offset) { _, c in StatusChip(text: c.0, tone: c.1) } }
        }
    }
}

/// One shift: the day, clock in to clock out, place, breaks, and Fix time, or Add clock-out while it's open.
struct TimecardEntryRow: View {
    let entry: OwnerTimecardWeek.Entry
    let timeZone: String
    let canFix: Bool
    var canClose = false
    let fix: () -> Void
    var close: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // At accessibility sizes the date tile sits above the times, as in CardRow, so they keep the row's width.
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 14))) {
            DateKey(iso: Format.instantISODay(entry.startAt, timeZone: timeZone))
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: range).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).monospacedDigit()
                Text(verbatim: Dotted.join([entry.positionName, entry.locationName])).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                ForEach(entry.breaks) { b in
                    Text(verbatim: Dotted.join([b.name, "\(Self.unbroken(Format.clock(b.startAt, timeZone: timeZone)))\(Format.rangeDash)\(b.endAt.map { Self.unbroken(Format.clock($0, timeZone: timeZone)) } ?? String(localized: "no end"))"]))
                        .font(NV.Font.meta).foregroundStyle(b.endAt == nil ? NV.Color.amber : NV.Color.ink2).monospacedDigit()
                }
                if entry.adjusted { Text("Changed by an approved fix").font(NV.Font.meta).foregroundStyle(NV.Color.ink2) }
                if entry.recordedOffline == true {
                    Text("Recorded offline on a Clocker").font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                        .accessibilityIdentifier("timecard.offline.\(entry.id)")
                }
                if canClose {
                    Button(action: close) {
                        Text("Add clock-out").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                            .frame(minHeight: NV.target).contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    .accessibilityLabel(Text("Add clock-out, \(Format.instantDayLong(entry.startAt, timeZone: timeZone))"))
                    .accessibilityIdentifier("timecard.close.\(entry.id)")
                    .transition(.inPlace)
                }
                if canFix {
                    Button(action: fix) {
                        Text("Fix time").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                            .frame(minHeight: NV.target).contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    .accessibilityLabel(Text("Fix time, \(Format.instantDayLong(entry.startAt, timeZone: timeZone))"))
                    .accessibilityIdentifier("timecard.fix.\(entry.id)")
                    .transition(.inPlace)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .accessibilityElement(children: .contain)
    }

    private var range: String {
        let start = Self.unbroken(Format.clock(entry.startAt, timeZone: timeZone))
        guard let end = entry.endAt else { return String(localized: "\(start), not clocked out") }
        let next = Format.instantISODay(entry.startAt, timeZone: timeZone) != Format.instantISODay(end, timeZone: timeZone)
        return "\(start)\(Format.rangeDash)\(Self.unbroken(Format.clock(end, timeZone: timeZone)))" + (next ? "\u{00A0}\(Format.nextDay)" : "")
    }

    /// One time never splits across lines ("12:00 p. m." stays whole); the range can still break at the dash.
    static func unbroken(_ time: String) -> String {
        time.replacingOccurrences(of: " ", with: "\u{00A0}").replacingOccurrences(of: "\u{202F}", with: "\u{00A0}")
    }
}

/// "Fix time" for a shift or break. Someone else's goes to review by someone other than the person and the Owner who
/// filed it, and nothing changes on the timecard until then. The Owner's own (`own`) is saved approved; the server's
/// `waitsForReview` decides which the sheet says.
struct OwnerFixTimeSheet: View {
    let store: TimecardsStore
    let person: OwnerTimecardWeek.Person
    let entry: OwnerTimecardWeek.Entry
    let timeZone: String
    var own = false
    let sent: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    /// nil: the shift's own times; else a break's ID.
    @State private var target: String?
    @State private var start = Date()
    @State private var end = Date()
    @State private var reason = ""
    @State private var problem: Problem?
    @State private var lastDraft: OwnerTimeFixDraft?
    @State private var finished = false
    /// The times the form opened with, to tell an edit from a look.
    @State private var opened: [Date] = []
    @State private var discarding = false
    @FocusState private var reasonFocused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    private var zone: TimeZone { TimeZone(identifier: timeZone) ?? .current }
    /// A typed reason or moved times: Close and swipe-down ask first (independent review, Dec 9, 2026).
    private var dirty: Bool {
        !finished && !store.fixing && (!reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || opened != [start, end])
    }

    var body: some View {
        SheetScaffold(title: Text("Fix time"), close: { if dirty { discarding = true } else { dismiss() } }) {
            if finished, store.lastFixApplied {
                SentPanel(title: "Fix saved", detail: "Your timecard shows the new times.") { dismiss() }
            } else if finished {
                SentPanel(title: "Sent for review", detail: "Someone other than you and \(person.name) reviews it. Nothing changes on the timecard until then.") { dismiss() }
            } else {
                DetailRow(label: "Recorded", value: Text(verbatim: recorded)).card(padding: 0).transition(.inPlace)
                if !entry.breaks.isEmpty { targetPicker.transition(.inPlace) }
                form.transition(.inPlace)
                if let problem { ProblemNote(problem: problem).dropIn() }
                Button { Task { await send() } } label: {
                    CommandLabel(phase: store.fixing ? .busy : .idle) { own ? Text("Save fix") : Text("Send for review") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: store.fixing))
                .disabled(store.fixing || reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("ownerFix.send")
                .transition(.inPlace)
                if own {
                    Text("It’s approved when you save it.").font(NV.Font.meta).foregroundStyle(NV.Color.greyOnFill).frame(maxWidth: .infinity)
                        .transition(.inPlace)
                }
                StillWorking(busy: store.fixing)
            }
        }
        .motion(Motion.arrive, value: finished)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: store.fixing, asking: $discarding) { dismiss() }
        .onAppear { reset() }
        .onChange(of: target) { _, _ in reset() }
    }

    private var recorded: String {
        let day = Format.instantDayLong(entry.startAt, timeZone: timeZone)
        let s = Format.clock(entry.startAt, timeZone: timeZone)
        let e = entry.endAt.map { end in
            Format.clock(end, timeZone: timeZone)
                + (Format.instantISODay(entry.startAt, timeZone: timeZone) != Format.instantISODay(end, timeZone: timeZone) ? "\u{00A0}\(Format.nextDay)" : "")
        } ?? String(localized: "not clocked out")
        return "\(day), \(s)\(Format.rangeDash)\(e)"
    }

    private var targetPicker: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("What to fix").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            SegmentedChoice(label: Text("What to fix"), selection: $target,
                            options: [SegmentedChoice<String?>.Option(value: nil, title: Text("Shift times"))]
                                + entry.breaks.map { SegmentedChoice<String?>.Option(value: $0.id, title: Text(verbatim: $0.name)) },
                            id: "ownerFix.target")
        }
        .card(padding: 18)
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("What it should be").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
            when(target == nil ? "Clock in" : "Break start", $start, in: Date.distantPast...Date.now, id: "ownerFix.start")
            when(target == nil ? "Clock out" : "Break end", $end, in: start...max(start, Date.now), id: "ownerFix.end")
            if end > start {
                Text("\(Format.duration(seconds: Int(end.timeIntervalSince(start)))) in all").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Reason"), count: reason.count, limit: 500)
                TextField(text: $reason, prompt: Text(verbatim: ""), axis: .vertical) { Text("For example, forgot to clock out") }
                    .lineLimit(3...6)
                    .wrappingHint(Text("For example, forgot to clock out"), showing: reason.isEmpty)
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .padding(14)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                    .focused($reasonFocused)
                    .accessibilityIdentifier("ownerFix.reason")
            }
        }
        .font(NV.Font.body)
        .tint(NV.Color.teal)
        .environment(\.timeZone, zone)
        .card(padding: 18)
    }

    @ViewBuilder
    private func when(_ label: LocalizedStringKey, _ date: Binding<Date>, in range: ClosedRange<Date>, id: String) -> some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).accessibilityHidden(true)
                DatePicker(selection: date, in: range) { Text(label) }.labelsHidden().accessibilityLabel(Text(label)).accessibilityIdentifier(id)
            }
        } else {
            DatePicker(selection: date, in: range) { Text(label).font(NV.Font.bodySmallStrong) }.accessibilityIdentifier(id)
        }
    }

    private func reset() {
        // An open entry or break suggests an end, never one after now (as CorrectionSheet does).
        let now = Date.now
        if let id = target, let b = entry.breaks.first(where: { $0.id == id }) {
            start = b.startAt; end = b.endAt ?? max(b.startAt, min(b.startAt.addingTimeInterval(30 * 60), now))
        } else {
            start = entry.startAt; end = entry.endAt ?? max(entry.startAt, min(entry.startAt.addingTimeInterval(8 * 3600), now))
        }
        opened = [start, end]
        problem = nil
    }

    private func draft() -> OwnerTimeFixDraft {
        let make = { (id: UUID) -> OwnerTimeFixDraft in
            let d = target.map { CorrectionDraft(kind: .breakTime, timeEntryId: entry.id, breakEntryId: $0, start: start, end: end, reason: reason, operationId: id) }
                ?? CorrectionDraft(kind: .entry, timeEntryId: entry.id, start: start, end: end, reason: reason, operationId: id)
            return OwnerTimeFixDraft(employeeId: person.employeeId, draft: d)
        }
        // The same fix sent again reuses its operation ID, so a retry after a lost reply files it once.
        if let last = lastDraft, let id = UUID(uuidString: last.draft.operationId), make(id) == last { return last }
        return make(UUID())
    }

    private func send() async {
        let d = draft()
        switch d.draft.problem {
        case .reasonMissing: problem = .refused(String(localized: "Add a reason.")); return
        case .reasonTooLong: problem = .refused(String(localized: "Keep the reason to 500 characters.")); return
        case .endBeforeStart: problem = .refused(String(localized: "The end needs to be after the start.")); return
        case nil: break
        }
        problem = nil
        lastDraft = d
        switch await store.fix(d) {
        case .success(.done):
            reasonFocused = false
            finished = true
            sent(store.lastFixApplied ? String(localized: "Fix saved. Your timecard shows the new times.")
                                      : String(localized: "Fix sent for review. Someone other than you and \(person.name) decides it."))
        case .success(.changed):
            // The server answers 409 "conflict" alike for a fix already waiting, a time that changed and a reused
            // command, so the message covers each, and a new try gets a new operation ID.
            problem = .refused(String(localized: "A fix may already be waiting, or their time changed. Close this and check the timecard."))
            lastDraft = nil
        case .success(.refused(let reason)): problem = .refused(OwnerText.refusal(reason))
        case .success(.unknown): problem = .unconfirmed(String(localized: "We couldn’t confirm it. Send again: it won’t be filed twice."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was sent."))
        case .failure: problem = .unconfirmed(String(localized: "That didn’t go through. Try again."))
        }
    }
}

/// Clocker checks: when a shared Clocker lost its answer, the person asked the Owner to check. Read only, as on the web;
/// to add a punch that didn't happen, use Fix time.
struct ClockerRecoveryView: View {
    let store: TimecardsStore
    let timeZone: String
    @State private var reviewing: ClockerRecoveryPage.Request?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let page = store.recovery.value {
                    if let error = store.recovery.error {
                        StaleNote(error: error, stale: Text("This didn’t refresh.")) { await store.loadRecovery() }
                    }
                    let held = store.offline.value
                    if page.requests.isEmpty, let held, held.items.isEmpty {
                        StatePanel(tone: .success, icon: "checkCircle", title: Text("No Clocker checks"))
                            .accessibilityIdentifier("recovery.empty")
                    } else if !page.requests.isEmpty {
                        list(page).arrive(0).transition(.inPlace)
                        if page.nextCursor != nil {
                            Button("Show older") { Task { await store.loadOlderRecovery() } }
                                .buttonStyle(QuietButtonStyle())
                                .accessibilityIdentifier("recovery.older")
                                .transition(.inPlace)
                        }
                    }
                    if let held, !held.items.isEmpty {
                        if let error = store.offline.error {
                            StaleNote(error: error, stale: Text("Offline punches didn’t refresh.")) { await store.loadOffline() }
                        }
                        OfflinePunchList(store: store, review: held, timeZone: held.timeZone ?? timeZone).arrive(1).transition(.inPlace)
                    } else if held == nil, let error = store.offline.error {
                        StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                                   title: error == .offline ? Text("You’re offline.") : Text("Offline punches didn’t load."),
                                   actionTitle: "Try again") { await store.loadOffline() }
                            .accessibilityIdentifier("offline.failed")
                    } else if held == nil, page.requests.isEmpty {
                        RowsSkeleton(rows: 2)
                    }
                } else if let error = store.recovery.error {
                    LoadProblem(error: error, failed: Text("Clocker checks didn’t load.")) { await store.loadRecovery() }
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Clocker checks"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.loadRecovery(); await store.loadOffline() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.recovery.value)
        .motion(Motion.arrive, value: store.offline.value)
        .sheet(item: $reviewing) { ClockerReviewSheet(store: store, request: $0, timeZone: timeZone) }
        .task {
            if store.recovery.value == nil { await store.loadRecovery() }
            await store.loadOffline()
        }
        .accessibilityIdentifier("owner.recovery")
    }

    private func list(_ page: ClockerRecoveryPage) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(page.requests.enumerated()), id: \.element.id) { index, request in
                if index > 0 { RowDivider(inset: NV.Space.rowText) }
                let detail = Text(verbatim: Dotted.join([request.deviceName, request.locationName,
                                                         // One unbroken date and time, so a narrow row never splits "Dec 6".
                                                         "\(Format.instantDay(request.requestedAt, timeZone: timeZone)), \(Format.clock(request.requestedAt, timeZone: timeZone))"
                                                            .replacingOccurrences(of: " ", with: "\u{00A0}")]))
                if request.commandId != nil {
                    Button { reviewing = request } label: {
                        CardRow(leading: { RowGlyph(name: "timer") }, title: Text(verbatim: request.requesterName), detail: detail, trailing: {
                            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                        })
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("recovery.\(request.requestId)")
                } else {
                    CardRow(leading: { RowGlyph(name: "timer") }, title: Text(verbatim: request.requesterName),
                            detail: detail + Text(verbatim: "\n") + Text("The Clocker didn’t know which punch it was."), trailing: { EmptyView() })
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("recovery.\(request.requestId)")
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }
}

/// Offline punches to check (Dec 8, 2026; Codex contract "Clocker during outages"), as on the web: a tablet saved these
/// during an outage and NEVORA held them instead of adding them to hours. Each row says who and what, why it was held
/// (first, in ink), when the tablet saved it and when it reached NEVORA, and where; it opens that person's timecard on
/// the week the tablet saved it. Read only.
struct OfflinePunchList: View {
    let store: TimecardsStore
    let review: OfflinePunchReview
    let timeZone: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Offline punches to check"), stacksTrailing: true) { CountPill(count: review.items.count) }
            Text("A tablet saved these during an outage. NEVORA didn’t add them to anyone’s hours. If a time is right, add it in their timecard.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            ForEach(review.items) { item in
                RowDivider()
                NavigationLink {
                    TimecardPersonView(store: store, employeeId: item.employeeId, timeZone: timeZone, week: monday(item))
                } label: {
                    CardRow(leading: { RowGlyph(name: "offline") }, title: Text(verbatim: "\(item.employeeName) · ") + Text(TimecardText.action(item.action)),
                            detail: detail(item), trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityHint(Text("Opens their timecard for that week."))
                .accessibilityIdentifier("offline.\(item.commandId)")
                .transition(.inPlace)
            }
            if review.more {
                RowDivider()
                Text("Showing the latest 100.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("recovery.offline")
    }

    private func monday(_ item: OfflinePunchReview.Item) -> String? {
        item.savedAt.flatMap { OwnerScheduleStore.monday(of: Format.instantISODay($0, timeZone: timeZone)) }
    }

    /// One unbroken date and time, so a narrow row never splits "Dec 8".
    private func when(_ date: Date) -> String {
        Format.unbroken("\(Format.instantDay(date, timeZone: timeZone)), \(Format.clock(date, timeZone: timeZone))")
    }

    private func detail(_ item: OfflinePunchReview.Item) -> Text {
        var times: [Text] = []
        if let saved = item.savedAt { times.append(Text("Saved on the tablet \(when(saved))")) }
        if let arrived = item.arrivedAt { times.append(Text("reached NEVORA \(when(arrived))")) }
        let line = times.isEmpty ? Text(verbatim: "") : times.dropFirst().reduce(times[0]) { $0 + Text(verbatim: ", ") + $1 }
        return Text(Self.reason(item.why)).foregroundStyle(NV.Color.ink2)
            + Text(verbatim: "\n") + line
            + Text(verbatim: "\n" + Dotted.join([item.locationName, item.deviceName]))
    }

    static func reason(_ why: OfflinePunchReview.Item.Reason) -> LocalizedStringKey {
        switch why {
        case .clockDisagreement: "NEVORA couldn’t confirm the tablet’s clock."
        case .lateDelivery: "It reached NEVORA more than four hours after it was saved."
        case .stateConflict: "It doesn’t match the time NEVORA already has for this person."
        case .other: "NEVORA held it for you to check."
        }
    }
}

/// What the Clocker recorded for one punch, or that it recorded nothing.
struct ClockerReviewSheet: View {
    let store: TimecardsStore
    let request: ClockerRecoveryPage.Request
    let timeZone: String
    @Environment(\.dismiss) private var dismiss
    @State private var review: Loadable<ClockerRecoveryReview> = .idle

    var body: some View {
        SheetScaffold(title: Text(verbatim: request.requesterName), close: { dismiss() }) {
            switch review {
            case .loaded(let r) where r.receipts.isEmpty:
                InsetNote(icon: "warning", tone: .warning, title: Text("The Clocker recorded nothing for this punch."),
                          detail: Text("If they worked, open their timecard and use Fix time to add it."))
                    .card(padding: 0).accessibilityIdentifier("review.nothing")
            case .loaded(let r):
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("Recorded"))
                    ForEach(Array(r.receipts.enumerated()), id: \.offset) { index, receipt in
                        if index > 0 { RowDivider() }
                        CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(TimecardText.action(receipt.action)),
                                detail: Text(verbatim: Dotted.join(["\(Format.instantDay(receipt.performedAt, timeZone: timeZone)), \(Format.clock(receipt.performedAt, timeZone: timeZone))",
                                                                    receipt.deviceName, receipt.locationName])), trailing: { EmptyView() })
                            .accessibilityElement(children: .combine)
                    }
                    Spacer().frame(height: 6)
                }
                .card(padding: 0).accessibilityIdentifier("review.recorded")
                Text("It’s already on their timecard. Nothing else to do.").font(NV.Font.meta).foregroundStyle(NV.Color.greyOnFill)
            case .failed(let error, _):
                LoadProblem(error: error, failed: Text("This didn’t load.")) { await load() }
            default:
                RowsSkeleton(rows: 2)
            }
        }
        .motion(Motion.arrive, value: review)
        .task { await load() }
    }

    private func load() async {
        guard let id = request.commandId else { return }
        review = .loading(previous: nil)
        switch await store.review(commandId: id) {
        case .success(let r): review = .loaded(r)
        case .failure(let e): review = .failed(e, previous: nil)
        }
    }
}
