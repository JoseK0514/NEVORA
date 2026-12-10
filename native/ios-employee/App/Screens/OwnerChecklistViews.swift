import SwiftUI
import NevoraEmployeeKit

// MARK: - Owner, the list

/// The Owner's checklists: a day's results for the team (today first), the checklists themselves, and New checklist.
struct OwnerChecklistsView: View {
    let store: OwnerChecklistsStore
    let timeZone: String
    @State private var editing = false
    @State private var outcome: Outcome?

    private var today: String { OwnerChecklistsStore.today(in: timeZone) }
    private var date: String { store.date ?? today }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                dayPager.arrive(0)
                if let outcome { ChecklistResult(outcome: outcome).dropIn().accessibilityIdentifier("checklists.outcome") }
                if store.unsupported {
                    StatePanel(tone: .info, icon: "checklist", title: Text("Checklists aren’t ready yet"),
                               message: Text("Your company’s NEVORA doesn’t have checklists yet. They’ll show here once it does."))
                        .accessibilityIdentifier("checklists.unsupported")
                } else if let page = store.day.value {
                    if let error = store.day.error {
                        StaleNote(error: error, stale: Text("Checklists didn’t refresh.")) { await store.load() }
                    }
                    let due = date == today ? store.templatesNeedingDays(today: today) : []
                    if !due.isEmpty { needsDays(due).dropIn() }
                    if page.templates.isEmpty && store.tasks.isEmpty {
                        Moment(art: .nothingYet, title: Text("No checklists yet"),
                               message: Text("Make an opening or closing checklist. The person you choose checks each item on their phone, and you see when it’s done."),
                               actionTitle: "New checklist", action: { editing = true })
                            .padding(.top, 8)
                            .accessibilityIdentifier("checklists.empty")
                    } else {
                        dayCard.arrive(1).transition(.inPlace)
                        templatesCard.arrive(2).transition(.inPlace)
                    }
                } else if let error = store.day.error {
                    LoadProblem(error: error, failed: Text("Checklists didn’t load.")) { await store.load() }
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Checklists"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { editing = true } label: { Icon("plus", size: 18).frame(width: NV.target, height: NV.target) }
                    .accessibilityLabel(Text("New checklist"))
                    .accessibilityIdentifier("checklists.new")
                    .disabled(store.unsupported)
            }
        }
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.day.value)
        .motion(Motion.arrive, value: outcome)
        .feedback(.done, trigger: outcome) { _, new in if case .done = new { true } else { false } }
        .problemFeedback(problem)
        .task { await store.load() }
        .sheet(isPresented: $editing) { ChecklistEditorSheet(store: store, today: today) { outcome = $0 } }
        .accessibilityIdentifier("owner.checklists")
    }

    private var problem: Problem? { if case .problem(let problem) = outcome { problem } else { nil } }

    // MARK: Day

    private var dayPager: some View {
        HStack(spacing: 4) {
            pagerButton("caretLeft", label: Text("Previous day"), to: -1, id: "checklists.day.previous")
            VStack(spacing: 1) {
                Group {
                    if let relative = relative(date) { Text(relative) } else { Text(verbatim: Format.weekday(date)) }
                }
                .font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                Text(verbatim: Format.dayMonth(date)).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("checklists.day")
            pagerButton("caretRight", label: Text("Next day"), to: 1, id: "checklists.day.next")
        }
        .padding(.horizontal, 6).padding(.vertical, 6)
        .card(padding: 0)
    }

    private func relative(_ day: String) -> LocalizedStringKey? {
        if day == today { return "Today" }
        if day == ChecklistDates.add(1, to: today) { return "Tomorrow" }
        if day == ChecklistDates.add(-1, to: today) { return "Yesterday" }
        return nil
    }

    private func pagerButton(_ icon: String, label: Text, to step: Int, id: String) -> some View {
        let target = ChecklistDates.add(step, to: date)
        let allowed = target.map { abs(ChecklistDates.days(from: today, to: $0)) <= 30 } ?? false
        return Button {
            guard let target else { return }
            outcome = nil
            Task { await store.load(date: target) }
        } label: {
            Icon(icon, size: 16).foregroundStyle(allowed ? NV.Color.teal : NV.Color.chevron)
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(BareButtonStyle())
        .disabled(!allowed)
        .accessibilityLabel(label)
        .accessibilityIdentifier(id)
        .feedback(.selection, trigger: store.date)
    }

    private var dayCard: some View {
        let tasks = store.tasks
        let places = Array(Set(tasks.map(\.locationId))).sorted { (store.place($0) ?? $0) < (store.place($1) ?? $1) }
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: date == today ? Text("Today’s checklists") : Text("Checklists this day"), stacksTrailing: true) {
                let late = tasks.filter { $0.isOverdue() }.count
                if late > 0 { StatusChip(text: late == 1 ? "1 late" : "\(late) late", tone: .stop) }
            }
            if store.day.isLoading && tasks.isEmpty {
                RowsSkeleton(rows: 2).padding(.horizontal, 6).padding(.bottom, 8)
            } else if tasks.isEmpty {
                Text("No checklists are due this day.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
                    .accessibilityIdentifier("checklists.day.none")
                    .transition(.inPlace)
            } else {
                ForEach(places, id: \.self) { place in
                    if places.count > 1 {
                        Text(verbatim: store.place(place) ?? "").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                            .padding(.horizontal, NV.Space.inset).padding(.top, place == places.first ? 0 : 10).padding(.bottom, 2)
                            .accessibilityAddTraits(.isHeader)
                            .transition(.inPlace)
                    }
                    let here = tasks.filter { $0.locationId == place }
                    ForEach(Array(here.enumerated()), id: \.element.id) { index, task in
                        if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                        NavigationLink { OwnerChecklistTaskView(store: store, taskId: task.id, report: { outcome = $0 }) } label: { taskRow(task) }
                            .buttonStyle(RowPressStyle())
                            .accessibilityIdentifier("checklists.task.\(task.title)")
                            .transition(.inPlace)
                    }
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklists.dayCard")
    }

    private func taskRow(_ task: StaffTask) -> some View {
        let state = ChecklistWords.state(task, checked: task.checkedCount, timeZone: store.timeZone)
        let (chip, tone) = ChecklistWords.chip(state)
        let who = store.person(task.assigneeId)?.name ?? String(localized: "Someone")
        return CardRow(leading: { ChecklistRing(checked: task.checkedCount, total: task.checklist.count, done: task.isDone, late: state == .late) },
                       title: Text(verbatim: task.title),
                       detail: Text(verbatim: Dotted.join([who, ChecklistWords.due(task, timeZone: store.timeZone)])), stacksTrailing: true) {
            StatusChip(text: chip, tone: tone)
        }
    }

    // MARK: Checklists

    private var templatesCard: some View {
        let templates = store.templates
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your checklists"))
            Button { editing = true } label: {
                CardRow(leading: { RowGlyph(name: "plus") }, title: Text("New checklist"),
                        detail: Text("Opening, closing or any routine")) {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                }
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("checklists.newRow")
            ForEach(templates) { template in
                RowDivider(inset: NV.Space.inset + 52)
                NavigationLink { OwnerChecklistTemplateView(store: store, templateId: template.id, report: { outcome = $0 }) } label: {
                    CardRow(leading: { RowGlyph(name: "checklist") }, title: Text(verbatim: template.draft.title),
                            detail: Text(verbatim: Dotted.join([
                                ChecklistWords.repeats(template.draft.schedule),
                                String(localized: "by \(ChecklistWords.dueTime(template.draft.schedule))"),
                                store.person(template.draft.assigneeId)?.name,
                            ]))) {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("checklists.template.\(template.draft.title)")
                .transition(.inPlace)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklists.templates")
    }

    /// NEVORA adds 30 days at a time. A checklist that keeps repeating needs its next days added, by the Owner's tap.
    private func needsDays(_ due: [ChecklistTemplate]) -> some View {
        StatePanel(tone: .info, icon: "checklist",
                   title: due.count == 1 ? Text("1 checklist needs its next days") : Text("\(due.count) checklists need their next days"),
                   message: Text("NEVORA plans 30 days at a time. Add the next days so people keep seeing them."),
                   actionTitle: "Add the next days") {
            switch await store.addDays(due) {
            case .success: outcome = .done(String(localized: "Next days added."))
            case .failure(let problem): outcome = .problem(ChecklistWords.problem(problem, owner: true))
            }
        }
        .accessibilityIdentifier("checklists.needsDays")
    }
}

/// The screen's last result: the green line with a tick, or the problem with its mark.
struct ChecklistResult: View {
    let outcome: Outcome
    var body: some View {
        switch outcome {
        case .done(let text): StatePanel(tone: .success, icon: "checkCircle", title: Text(verbatim: text))
        case .problem(let problem): ProblemNote(problem: problem)
        }
    }
}

enum ChecklistDates {
    private static let iso: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian); f.timeZone = .gmt; f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        return f
    }()
    static func date(_ day: String) -> Date? { iso.date(from: day) }
    static func string(_ date: Date) -> String { iso.string(from: date) }
    static func add(_ days: Int, to day: String) -> String? {
        date(day).flatMap { Calendar.utc.date(byAdding: .day, value: days, to: $0) }.map(string)
    }
    static func days(from a: String, to b: String) -> Int {
        guard let a = date(a), let b = date(b) else { return 0 }
        return Calendar.utc.dateComponents([.day], from: a, to: b).day ?? 0
    }
}

// MARK: - Owner, one day's checklist

struct OwnerChecklistTaskView: View {
    let store: OwnerChecklistsStore
    let taskId: String
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var confirmingReopen = false
    @State private var confirmingSkip = false
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?

    private var task: StaffTask? { store.day.value?.tasks.first { $0.id == taskId } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let task {
                    header(task)
                    if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("checklistTask.problem") }
                    if !task.description.isEmpty { Notice(icon: "info", text: Text(verbatim: task.description)).padding(.horizontal, 4) }
                    items(task)
                    actions(task)
                } else if store.day.isLoading {
                    RowsSkeleton(rows: 3)
                } else if let error = store.day.error {
                    LoadProblem(error: error, failed: Text("This checklist didn’t load.")) { await store.load() }
                } else {
                    StatePanel(tone: .info, title: Text("This checklist isn’t on this day anymore."))
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Checklist"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .confirmation(Text("Reopen this checklist?"), isPresented: $confirmingReopen) {
            Button("Reopen") { Task { await act(reopen: true) } }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("Every item is unchecked, and \(name) checks them again.")
        }
        .confirmation(Text("Skip this checklist today?"), isPresented: $confirmingSkip) {
            Button("Skip today", role: .destructive) { Task { await act(reopen: false) } }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("\(name) won’t need to do it today. Other days don’t change.")
        }
        .accessibilityIdentifier("owner.checklistTask")
    }

    private var name: String { task.flatMap { store.person($0.assigneeId)?.firstName } ?? String(localized: "They") }

    private func header(_ task: StaffTask) -> some View {
        let state = ChecklistWords.state(task, checked: task.checkedCount, timeZone: store.timeZone)
        // Done says its time on the line below ("Done at 7:18 AM by Rosa"), so the chip just says Done.
        let (chip, tone) = ChecklistWords.chip(task.isDone ? .done("") : state)
        return VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: task.title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            StatusChip(text: chip, tone: tone)
            fact("profile", Text(verbatim: store.person(task.assigneeId)?.name ?? String(localized: "Someone")))
            if let place = store.place(task.locationId) { fact("location", Text(verbatim: place)) }
            fact("clock", Text(verbatim: Dotted.join([Format.longDay(task.businessDate), ChecklistWords.due(task, timeZone: store.timeZone)])))
            if task.isDone, let at = task.completedAt {
                let by = task.completedBy.flatMap { store.person($0)?.firstName }
                fact("checkCircle", by.map { Text("Done at \(Format.clock(at, timeZone: store.timeZone)) by \($0)") }
                     ?? Text("Done at \(Format.clock(at, timeZone: store.timeZone))"))
            }
            if !task.assigneeActive {
                Notice(tone: .warning, text: Text("This person isn’t active anymore. Skip today’s checklist, or stop the checklist."))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklistTask.header")
    }

    private func fact(_ icon: String, _ text: Text) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Icon(icon, size: 15).foregroundStyle(NV.Color.grey).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }.accessibilityHidden(true)
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private func items(_ task: StaffTask) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: ChecklistWords.progress(task.checkedCount, of: task.checklist.count)))
            ForEach(Array(task.checklist.enumerated()), id: \.element.id) { index, item in
                if index > 0 { RowDivider(inset: NV.Space.inset + 38) }
                HStack(alignment: .top, spacing: 14) {
                    CheckBox(checked: task.isChecked(item)).padding(.top, 1)
                    Text(verbatim: item.label).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: item.label))
                .accessibilityValue(task.isChecked(item) ? Text("Checked") : Text("Not checked"))
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("checklistTask.items")
    }

    @ViewBuilder private func actions(_ task: StaffTask) -> some View {
        VStack(spacing: 10) {
            if task.isClosed {
                Button { confirmingReopen = true } label: { CommandLabel(phase: phase, tint: NV.Color.ink) { Text("Reopen") } }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("checklistTask.reopen")
            } else {
                Button { confirmingSkip = true } label: { CommandLabel(phase: phase, tint: NV.Color.red) { Text("Skip today") } }
                    .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.45)))
                    .accessibilityIdentifier("checklistTask.skip")
            }
            StillWorking(busy: phase == .busy)
        }
        .disabled(phase != .idle)
        .padding(.top, 4)
    }

    private func act(reopen: Bool) async {
        guard let task else { return }
        problem = nil
        phase = .busy
        let result = reopen ? await store.reopen(task) : await store.cancel(task)
        switch result {
        case .success:
            phase = .done
            try? await Task.sleep(for: .milliseconds(500))
            report(.done(reopen ? String(localized: "Checklist reopened. \(name) can check it again.") : String(localized: "Checklist skipped today.")))
            dismiss()
        case .failure(let found):
            phase = .idle
            problem = ChecklistWords.problem(found, owner: true)
        }
    }
}

// MARK: - Owner, one checklist

struct OwnerChecklistTemplateView: View {
    @ScaledMetric(relativeTo: .caption) private var indexWidth = 18
    let store: OwnerChecklistsStore
    let templateId: String
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var editing = false
    @State private var confirmingStop = false
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?

    private var template: ChecklistTemplate? { store.templates.first { $0.id == templateId } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let template {
                    let draft = template.draft
                    VStack(alignment: .leading, spacing: 8) {
                        Text(verbatim: draft.title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                            .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                        fact("profile", Text(verbatim: store.person(draft.assigneeId)?.name ?? String(localized: "Someone")))
                        if let place = store.place(draft.locationId) { fact("location", Text(verbatim: place)) }
                        fact("calendar", Text(verbatim: ChecklistWords.repeats(draft.schedule)))
                        fact("clock", Text("Due by \(ChecklistWords.dueTime(draft.schedule))"))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .card(padding: 16)
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("checklistTemplate.facts")
                    if let problem { ProblemNote(problem: problem).dropIn() }
                    if !draft.description.isEmpty { Notice(icon: "info", text: Text(verbatim: draft.description)).padding(.horizontal, 4) }
                    VStack(alignment: .leading, spacing: 0) {
                        CardHeader(title: draft.checklist.count == 1 ? Text("1 item") : Text("\(draft.checklist.count) items"))
                        ForEach(Array(draft.checklist.enumerated()), id: \.element.id) { index, item in
                            if index > 0 { RowDivider(inset: NV.Space.inset + 30) }
                            HStack(alignment: .firstTextBaseline, spacing: 12) {
                                Text(verbatim: "\(index + 1)").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey).monospacedDigit()
                                    .frame(minWidth: indexWidth, alignment: .trailing)
                                Text(verbatim: item.label).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                                    .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(.horizontal, NV.Space.inset).padding(.vertical, 11)
                            .accessibilityElement(children: .combine)
                        }
                        Spacer().frame(height: 6)
                    }
                    .card(padding: 0)
                    VStack(spacing: 10) {
                        Button("Edit checklist") { editing = true }
                            .buttonStyle(SecondaryButtonStyle())
                            .disabled(phase != .idle)
                            .accessibilityIdentifier("checklistTemplate.edit")
                        Button { confirmingStop = true } label: { CommandLabel(phase: phase, tint: NV.Color.red) { Text("Stop this checklist") } }
                            .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.45)))
                            .disabled(phase != .idle)
                            .accessibilityIdentifier("checklistTemplate.stop")
                        StillWorking(busy: phase == .busy)
                    }
                    .padding(.top, 4)
                } else {
                    StatePanel(tone: .info, title: Text("This checklist was stopped."))
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Checklist"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .confirmation(Text("Stop this checklist?"), isPresented: $confirmingStop) {
            Button("Stop checklist", role: .destructive) { Task { await stop() } }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("Future days that haven’t started will be removed. Today and work already started stay unchanged.")
        }
        .sheet(isPresented: $editing) { ChecklistEditorSheet(store: store, today: OwnerChecklistsStore.today(in: store.timeZone), template: template, report: report) }
        .accessibilityIdentifier("owner.checklistTemplate")
    }

    private func fact(_ icon: String, _ text: Text) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Icon(icon, size: 15).foregroundStyle(NV.Color.grey).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }.accessibilityHidden(true)
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private func stop() async {
        guard let template else { return }
        problem = nil
        phase = .busy
        switch await store.archive(template) {
        case .success:
            phase = .done
            try? await Task.sleep(for: .milliseconds(500))
            report(.done(String(localized: "Checklist stopped.")))
            dismiss()
        case .failure(let found):
            phase = .idle
            problem = ChecklistWords.problem(found, owner: true)
        }
    }
}
