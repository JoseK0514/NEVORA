import SwiftUI
import NevoraEmployeeKit

/// Opening and closing checklists (Codex contract section 7, Dec 8, 2026). The Owner makes a checklist for a place and a
/// person; on each day it's due, that person checks every item and marks it done. The Employee sees today's checklists
/// on Home at the places they're on the published schedule. Every rule stays on the server.

// MARK: - Shared words

enum ChecklistWords {
    /// Late first, then still to do by when it's due, then done or skipped; the server's order within each.
    static func byUrgency(_ tasks: [StaffTask], now: Date = .now) -> [StaffTask] {
        let rank: (StaffTask) -> Int = { $0.isClosed ? 2 : $0.isOverdue(now: now) ? 0 : 1 }
        return tasks.enumerated().sorted { a, b in
            let (ra, rb) = (rank(a.element), rank(b.element))
            if ra != rb { return ra < rb }
            if ra == 1, a.element.dueAt != b.element.dueAt { return a.element.dueAt < b.element.dueAt }
            return a.offset < b.offset
        }.map(\.element)
    }

    /// "Due by 9:00 AM", in the company's zone.
    static func due(_ task: StaffTask, timeZone: String) -> String {
        String(localized: "Due by \(Format.clock(task.dueAt, timeZone: timeZone))")
    }

    /// "3 of 8 checked"
    static func progress(_ checked: Int, of total: Int) -> String { String(localized: "\(checked) of \(total) checked") }

    /// The one-line state a row shows beside the title.
    enum State: Equatable { case done(String), skipped, late, started(Int, Int), notStarted }

    static func state(_ task: StaffTask, checked: Int, timeZone: String, now: Date = .now) -> State {
        switch task.status {
        case .completed: return .done(task.completedAt.map { Format.clock($0, timeZone: timeZone) } ?? "")
        case .cancelled: return .skipped
        default:
            if task.isOverdue(now: now) { return .late }
            return checked == 0 ? .notStarted : .started(checked, task.checklist.count)
        }
    }

    static func chip(_ state: State) -> (LocalizedStringKey, StatusChip.Tone) {
        switch state {
        case .done(let time): time.isEmpty ? ("Done", .done) : ("Done at \(time)", .done)
        case .skipped: ("Skipped", .info)
        case .late: ("Late", .stop)
        case .started(let checked, let total): ("\(checked) of \(total)", .info)
        case .notStarted: ("Not started", .info)
        }
    }

    /// The words for a write that didn't land. The screen already shows what the server holds.
    static func problem(_ problem: ChecklistProblem, owner: Bool) -> Problem {
        switch problem {
        case .offline: .offline(String(localized: "You’re offline. Connect to Wi‑Fi or cellular data, then try again."))
        case .changed: .refused(String(localized: "This checklist changed. It’s up to date now."))
        case .unconfirmed: .unconfirmed(String(localized: "NEVORA couldn’t confirm that change. The checklist shows what was saved."))
        case .denied: .refused(owner ? String(localized: "You can’t change this checklist.") : String(localized: "This checklist isn’t assigned to you anymore."))
        case .invalid: .refused(String(localized: "NEVORA couldn’t save that. Check the checklist, then try again."))
        case .unavailable: .unavailable(String(localized: "NEVORA couldn’t save that right now. Try again in a moment."))
        }
    }

    /// "Every day", "Mon, Wed, Fri" or "Once, Tue, Dec 9".
    static func repeats(_ schedule: ChecklistSchedule) -> String {
        switch schedule.frequency {
        case .daily: return String(localized: "Every day")
        case .weekly:
            if schedule.weekdays.sorted() == [1, 2, 3, 4, 5] { return String(localized: "Weekdays") }
            if schedule.weekdays.sorted() == [0, 6] { return String(localized: "Weekends") }
            // Monday first, the way the schedule reads.
            return schedule.weekdays.sorted { ($0 + 6) % 7 < ($1 + 6) % 7 }.map(shortDay).joined(separator: ", ")
        case .once: return String(localized: "Once, \(Format.longDay(schedule.startDate))")
        }
    }

    /// "Mon" for the server's day number (0 is Sunday).
    static func shortDay(_ day: Int) -> String {
        var c = Calendar(identifier: .gregorian)
        c.locale = Format.locale
        let names = c.shortStandaloneWeekdaySymbols
        return names.indices.contains(day) ? names[day].capitalized(with: Format.locale).replacingOccurrences(of: ".", with: "") : ""
    }

    /// "9:00 AM" for "09:00".
    static func dueTime(_ schedule: ChecklistSchedule) -> String { Format.time(schedule.dueTime) }
}

// MARK: - The box

/// A checklist's box: a 24pt rounded square that fills teal and draws its check when ticked. It springs a little on the
/// tap; a plain fade under Reduce Motion.
struct CheckBox: View {
    let checked: Bool
    var locked = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .strokeBorder(checked ? Color.clear : (locked ? NV.Color.chevron : NV.Color.fieldEdge), lineWidth: 1.5)
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .fill(locked ? NV.Color.greyFill : NV.Color.tealFill)
                .scaleEffect(checked || reduceMotion ? 1 : 0.4).opacity(checked ? 1 : 0)
            Icon("check", size: 15).foregroundStyle(.white)
                .scaleEffect(checked || reduceMotion ? 1 : 0.3).opacity(checked ? 1 : 0)
        }
        .frame(width: 24, height: 24)
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.28, dampingFraction: 0.62), value: checked)
        .accessibilityHidden(true)
    }
}

/// A small ring that fills as items are checked, with a check once the checklist is done.
struct ChecklistRing: View {
    let checked: Int
    let total: Int
    var done = false
    var late = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        let share = total == 0 ? 0 : Double(checked) / Double(total)
        ZStack {
            Circle().stroke(NV.Color.line, lineWidth: 3.5)
            Circle().trim(from: 0, to: done ? 1 : share)
                .stroke(done ? NV.Color.green : (late ? NV.Color.amber : NV.Color.teal), style: StrokeStyle(lineWidth: 3.5, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if done { Icon("check", size: 14).foregroundStyle(NV.Color.green) }
            else { Icon("checklist", size: 15).foregroundStyle(late ? NV.Color.amber : NV.Color.teal) }
        }
        .frame(width: 34, height: 34)
        .frame(width: 40, height: 40)
        .animation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.8), value: share)
        .accessibilityHidden(true)
    }
}

// MARK: - Employee, on Home

/// Today's checklists on Home, between the next shift and what needs the person. Shown when there are some, and when
/// they didn't load: a failed read is said with Try again, never left blank under "all caught up" (Codex RC audit,
/// Dec 10, 2026).
struct ChecklistsCard: View {
    let store: ChecklistsStore
    /// Home itself couldn't reach NEVORA, and its own note already says so for the whole screen.
    var appOffline = false

    /// A checklist failure Home shows here. A dropped connection on the checklist read alone, with the rest of Home
    /// loaded, is named here too, as a read that didn't load (release audit, Dec 11, 2026: it was left unsaid).
    private var problem: APIError? {
        guard let error = store.today.error, !(error == .offline && appOffline) else { return nil }
        return error == .offline ? .unavailable : error
    }

    var body: some View {
        let tasks = store.tasks
        if tasks.isEmpty, let error = problem, !store.unsupported {
            LoadProblem(error: error, failed: Text("Your checklists didn’t load.")) { await store.load() }
                .accessibilityIdentifier("home.checklists.failed")
        } else if !tasks.isEmpty {
            if let error = problem {
                StaleNote(error: error, stale: Text("Your checklists didn’t refresh.")) { await store.load() }
                    .accessibilityIdentifier("home.checklists.stale")
            } else if store.moreFailed != nil, !appOffline {
                // Some pages came back and a later one didn't: say how many are here and carry on from there.
                StatePanel(tone: .warning, title: Text("Some of today’s checklists didn’t load."),
                           message: Text("\(tasks.count) loaded so far."), actionTitle: "Try again") { await store.loadMore() }
                    .accessibilityIdentifier("home.checklists.partial")
            }
            let shown = Array(ChecklistWords.byUrgency(tasks).prefix(Self.onHome))
            let overflow = tasks.count > shown.count || store.hasMore
            VStack(alignment: .leading, spacing: 0) {
                // The way to the rest sits beside the heading, not under a long list (Codex review, Dec 11, 2026).
                CardHeader(title: Text("Checklists"), stacksTrailing: true) {
                    HStack(spacing: 12) {
                        let open = tasks.filter { !$0.isClosed }.count
                        if open > 0 { CountPill(count: open) }
                        if overflow {
                            NavigationLink { ChecklistsListView(store: store) } label: {
                                Text("See all").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                                    .frame(minWidth: NV.target, minHeight: NV.target).contentShape(Rectangle())
                            }
                            .buttonStyle(BareButtonStyle())
                            .accessibilityLabel(Text("See all checklists"))
                            .accessibilityIdentifier("home.checklists.all")
                        }
                    }
                }
                ForEach(Array(shown.enumerated()), id: \.element.id) { index, task in
                    if index > 0 { RowDivider(inset: NV.Space.rowText) }
                    NavigationLink { ChecklistView(store: store, taskId: task.id) } label: { ChecklistRow(store: store, task: task) }
                        .buttonStyle(RowPressStyle())
                        .accessibilityIdentifier("home.checklist.\(index)")
                }
                Spacer().frame(height: 6)
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("home.checklists")
        }
    }

    /// Home shows the most urgent few; See all opens the whole day.
    static let onHome = 5
}

/// One of today's checklists as a row: its ring, title, and where it stands.
struct ChecklistRow: View {
    let store: ChecklistsStore
    let task: StaffTask
    var body: some View { row(task) }

    private func row(_ task: StaffTask) -> some View {
        let checked = store.checkedCount(task)
        let state = ChecklistWords.state(task, checked: checked, timeZone: store.timeZone)
        let detail: String = switch state {
        case .done(let time): time.isEmpty ? String(localized: "Done") : String(localized: "Done at \(time)")
        case .skipped: String(localized: "Skipped today")
        case .late: Dotted.join([String(localized: "Late"), ChecklistWords.progress(checked, of: task.checklist.count)])
        default: Dotted.join([ChecklistWords.due(task, timeZone: store.timeZone), ChecklistWords.progress(checked, of: task.checklist.count)])
        }
        return CardRow(leading: { ChecklistRing(checked: checked, total: task.checklist.count, done: task.isDone, late: state == .late) },
                       title: Text(verbatim: task.title), detail: Text(verbatim: detail)) {
            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
        }
    }
}

// MARK: - Employee, all of today's checklists

/// Every checklist for today, past the few on Home. A filter and the way to load more sit at the top, by the heading, so
/// someone with a long day reaches the rest without scrolling to the end (Codex review, Dec 11, 2026).
struct ChecklistsListView: View {
    let store: ChecklistsStore
    enum Filter: Hashable { case toDo, all }
    @State private var filter: Filter = .toDo

    var body: some View {
        let tasks = ChecklistWords.byUrgency(store.tasks)
        let open = tasks.filter { !$0.isClosed }
        let shown = filter == .toDo ? open : tasks
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                SegmentedChoice(label: Text("Show"), selection: $filter, options: [
                    .init(value: .toDo, title: Text("To do \(open.count)")),
                    .init(value: .all, title: Text("All \(tasks.count)")),
                ], id: "checklists.filter")
                if store.hasMore || store.moreFailed != nil { more(loaded: tasks.count) }
                if shown.isEmpty {
                    StatePanel(tone: .success, icon: "checkCircle", title: Text("Everything’s done for today."),
                               message: store.hasMore ? Text("More checklists may still be on the way. Load them above.") : nil)
                        .accessibilityIdentifier("checklists.allDone")
                } else {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(shown.enumerated()), id: \.element.id) { index, task in
                            if index > 0 { RowDivider(inset: NV.Space.rowText) }
                            NavigationLink { ChecklistView(store: store, taskId: task.id) } label: { ChecklistRow(store: store, task: task) }
                                .buttonStyle(RowPressStyle())
                                .accessibilityIdentifier("checklists.row.\(index)")
                        }
                    }
                    .padding(.vertical, 6)
                    .card(padding: 0)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
            .motion(Motion.settle, value: filter)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Today’s checklists"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .accessibilityIdentifier("checklists.list")
    }

    /// How many have loaded so far, and the way to the rest.
    private func more(loaded: Int) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(store.moreFailed != nil ? "\(loaded) loaded so far. The rest didn’t load. Try again." : "\(loaded) loaded so far. There are more for today.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier(store.moreFailed != nil ? "checklists.moreFailed" : "checklists.loaded")
            Button { Task { await store.loadMore() } } label: {
                CommandLabel(phase: store.loadingMore ? .busy : .idle, tint: NV.Color.ink, busyLabel: "Loading") { Text("Show more checklists") }
            }
            .buttonStyle(SurfaceButtonStyle(compact: true))
            .disabled(store.loadingMore)
            .accessibilityIdentifier("checklists.more")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 16)
        .transition(.inPlace)
    }
}

// MARK: - Employee, one checklist

/// One checklist for today: each item to check, then Mark as done. A tap shows at once and saves in the background, one
/// after another; a problem puts the boxes back as the server has them and says why.
struct ChecklistView: View {
    let store: ChecklistsStore
    let taskId: String
    @State private var phase: CommandPhase = .idle
    @State private var justDone = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let task = store.task(taskId) {
                    header(task).arrive(0)
                    if let problem = store.problems[taskId] {
                        ProblemNote(problem: ChecklistWords.problem(problem, owner: false)).dropIn()
                            .accessibilityIdentifier("checklist.problem")
                    }
                    if !task.description.isEmpty {
                        Notice(icon: "info", text: Text(verbatim: task.description)).padding(.horizontal, 4)
                            .accessibilityIdentifier("checklist.note")
                    }
                    items(task).arrive(1)
                    footer(task).arrive(2)
                } else if store.today.value != nil {
                    StatePanel(tone: .info, title: Text("This checklist isn’t on your list today."),
                               message: Text("It may have been reassigned or skipped."))
                        .accessibilityIdentifier("checklist.gone")
                } else if let error = store.today.error {
                    LoadProblem(error: error, failed: Text("This checklist didn’t load.")) { await store.load() }
                } else {
                    RowsSkeleton(rows: 4)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
            .motion(Motion.arrive, value: store.today.value == nil) // Skeleton to list, not a hard cut (E-17).
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Checklist"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.problems[taskId])
        .problemFeedback(store.problems[taskId].map { ChecklistWords.problem($0, owner: false) })
        .feedback(.done, trigger: justDone) { _, new in new }
        .accessibilityIdentifier("checklist.screen")
    }

    private func header(_ task: StaffTask) -> some View {
        let checked = store.checkedCount(task), total = task.checklist.count
        let state = ChecklistWords.state(task, checked: checked, timeZone: store.timeZone)
        let (chip, tone) = ChecklistWords.chip(state)
        return VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: task.title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            InlineOrStacked(spacing: 10, lineGap: 6) { // Due time and status stack at large text (defect E-25).
                Text(verbatim: ChecklistWords.due(task, timeZone: store.timeZone)).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                StatusChip(text: chip, tone: tone)
            }
            VStack(alignment: .leading, spacing: 6) {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(NV.Color.line)
                        Capsule().fill(task.isDone ? NV.Color.green : NV.Color.teal)
                            .frame(width: total == 0 ? 0 : geo.size.width * CGFloat(checked) / CGFloat(total))
                    }
                }
                .frame(height: 6)
                .motion(Motion.settle, value: checked)
                Text(verbatim: ChecklistWords.progress(checked, of: total)).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .monospacedDigit().contentTransition(.numericText(value: Double(checked)))
                    .motion(Motion.settle, value: checked)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: ChecklistWords.progress(checked, of: total)))
        }
        .card(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklist.header")
    }

    private func items(_ task: StaffTask) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(task.checklist.enumerated()), id: \.element.id) { index, item in
                if index > 0 { RowDivider(inset: NV.Space.inset + 38) }
                let checked = store.isChecked(item, in: task)
                Button { store.toggle(item, in: task) } label: {
                    HStack(alignment: .top, spacing: 14) {
                        CheckBox(checked: checked, locked: task.isClosed).padding(.top, 1)
                        Text(verbatim: item.label)
                            .font(NV.Font.body).foregroundStyle(checked && !task.isClosed ? NV.Color.ink2 : NV.Color.ink)
                            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 13)
                    .frame(minHeight: 52)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .disabled(task.isClosed || phase != .idle)
                .feedback(.selection, trigger: checked)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: item.label))
                .accessibilityValue(checked ? Text("Checked") : Text("Not checked"))
                .accessibilityAddTraits(.isToggle)
                .accessibilityIdentifier("checklist.item.\(index)")
            }
        }
        .padding(.vertical, 4)
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklist.items")
    }

    @ViewBuilder private func footer(_ task: StaffTask) -> some View {
        if task.isDone {
            StatePanel(tone: .success, icon: "checkCircle",
                       title: task.completedAt.map { Text("Done at \(Format.clock($0, timeZone: store.timeZone)).") } ?? Text("Done."),
                       message: Text("The owner sees it’s done."))
                .accessibilityIdentifier("checklist.done")
        } else if task.status == .cancelled {
            StatePanel(tone: .info, icon: "prohibit", title: Text("The owner skipped this checklist today."))
                .accessibilityIdentifier("checklist.skipped")
        } else {
            let ready = store.allChecked(task)
            VStack(spacing: 10) {
                Button { Task { await complete() } } label: { CommandLabel(phase: phase) { Text("Mark as done") } }
                    .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                    .disabled(!ready || phase != .idle)
                    .accessibilityIdentifier("checklist.complete")
                StillWorking(busy: phase == .busy)
                Group {
                    if store.saving.contains(taskId) && phase == .idle {
                        HStack(spacing: 8) { ProgressView().controlSize(.mini); Text("Saving") }
                            .accessibilityIdentifier("checklist.saving")
                            .transition(.inPlace)
                    } else if !ready {
                        Text("Check every item to mark it done.").transition(.inPlace)
                    }
                }
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .frame(maxWidth: .infinity).multilineTextAlignment(.center)
                .motion(Motion.settle, value: store.saving.contains(taskId))
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 4)
        }
    }

    private func complete() async {
        phase = .busy
        let done = await store.complete(taskId)
        phase = done ? .done : .idle
        if done {
            justDone = true
            try? await Task.sleep(for: .milliseconds(600))
            phase = .idle
        }
    }
}
