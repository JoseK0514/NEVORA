import SwiftUI
import NevoraEmployeeKit

// MARK: - Shift editor

/// Add, edit, duplicate or move a shift. The web's checks run as the values change, before anything is saved; a
/// blocking conflict keeps Save off and says why. An edit is saved against the version the sheet opened with, so a
/// change someone made in the meantime is never overwritten: the sheet shows the latest and says so.
struct ShiftEditorSheet: View {
    let request: EditorRequest
    let store: OwnerScheduleStore
    let report: (Outcome) -> Void
    let delete: (OwnerShift) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.dismiss) private var dismiss
    @State private var week: OwnerWeek
    @State private var base: OwnerShift?
    @State private var draft: ShiftDraft
    @State private var issues: [ShiftIssue]?
    @State private var checking = false
    @State private var checkFailed = false
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    /// The shift was deleted by someone else while this sheet was open.
    @State private var gone = false
    /// The values the sheet opened with, to ask before discarding typed changes.
    @State private var opened: ShiftDraft?
    @State private var discarding = false

    init(request: EditorRequest, week: OwnerWeek, store: OwnerScheduleStore, report: @escaping (Outcome) -> Void, delete: @escaping (OwnerShift) -> Void) {
        self.request = request; self.store = store; self.report = report; self.delete = delete
        _week = State(initialValue: week)
        switch request.kind {
        case .add(let date, let locationId):
            let location = locationId ?? (week.locations.count == 1 ? week.locations[0].id : "")
            _draft = State(initialValue: ShiftDraft(locationId: location, date: date ?? ""))
        case .edit(let shift), .move(let shift):
            _base = State(initialValue: shift)
            _draft = State(initialValue: shift.draft)
        case .duplicate(let shift):
            var copy = shift.draft
            // The next day in the same week, so the copy doesn't start as an overlap with its original.
            if let next = CalendarMath.addDays(1, to: shift.date), CalendarMath.weekDates(week.weekStart).contains(next) { copy.date = next }
            _draft = State(initialValue: copy)
        }
    }

    private var title: Text {
        switch request.kind {
        case .add: Text("Add shift")
        case .edit: Text("Edit shift")
        case .duplicate: Text("Duplicate shift")
        case .move: Text("Move shift")
        }
    }

    private var blocking: Bool { issues?.contains { $0.blocking } ?? false }
    private var unchanged: Bool { base.map { $0.draft == draft } ?? false }
    private var dirty: Bool { !gone && phase == .idle && opened.map { $0 != draft } ?? false }
    private var canSave: Bool { draft.isComplete && !blocking && !unchanged && !gone && phase == .idle }

    var body: some View {
        SheetScaffold(title: title, close: { if dirty { discarding = true } else { dismiss() } }) {
            if case .move = request.kind {
                Text("Choose the new day or person. The times stay the same unless you change them.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            }
            if let base, base.state != .draft {
                Notice(tone: .info, icon: "eye", text: Text("People see this change after you publish the week."))
            }
            fields
            checks
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("owner.schedule.editor.problem") }
            VStack(spacing: 10) {
                Button { Task { await save() } } label: {
                    CommandLabel(phase: phase) { Text(saveTitle) }
                }
                .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                .disabled(!canSave)
                .accessibilityIdentifier("owner.schedule.editor.save")
                StillWorking(busy: phase == .busy)
                if let base, !gone {
                    Button { delete(base); dismiss() } label: { Text("Delete shift") }
                        .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.45)))
                        .disabled(phase != .idle)
                        .accessibilityIdentifier("owner.schedule.editor.delete")
                }
            }
            .padding(.top, 4)
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.swap, value: issues)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .discardGuard(dirty: dirty, busy: phase != .idle, asking: $discarding) { dismiss() }
        .onAppear { if opened == nil { opened = draft } }
        .task(id: draft) { await check() }
    }

    private var saveTitle: LocalizedStringKey {
        switch request.kind {
        case .add, .duplicate: "Add shift"
        case .edit: "Save changes"
        case .move: "Move shift"
        }
    }

    // MARK: Fields

    private var fields: some View {
        VStack(alignment: .leading, spacing: 0) {
            menuField("Person", value: draft.employeeId.isEmpty ? nil : week.person(draft.employeeId)?.name ?? draft.employeeId,
                      placeholder: "Choose a person", id: "owner.schedule.editor.person") {
                Picker(selection: $draft.employeeId) {
                    ForEach(people) { person in Text(verbatim: person.name).tag(person.id) }
                } label: { EmptyView() }
            }
            RowDivider()
            if week.locations.count > 1 {
                menuField("Location", value: week.location(draft.locationId)?.name, placeholder: "Choose a location", id: "owner.schedule.editor.location") {
                    Picker(selection: $draft.locationId) {
                        ForEach(week.locations) { location in Text(verbatim: location.name).tag(location.id) }
                    } label: { EmptyView() }
                }
                RowDivider()
            }
            menuField("Day", value: draft.date.isEmpty ? nil : Format.longDay(draft.date), placeholder: "Choose a day", id: "owner.schedule.editor.date") {
                Picker(selection: $draft.date) {
                    ForEach(CalendarMath.weekDates(week.weekStart), id: \.self) { day in Text(verbatim: Format.longDay(day)).tag(day) }
                } label: { EmptyView() }
            }
            RowDivider()
            timeRow
            RowDivider()
            menuField("Position", value: draft.positionId.flatMap { id in week.positions.first { $0.id == id }?.name } ?? String(localized: "No position"),
                      placeholder: "No position", id: "owner.schedule.editor.position") {
                Picker(selection: $draft.positionId) {
                    Text("No position").tag(String?.none)
                    ForEach(week.positions) { position in Text(verbatim: position.name).tag(Optional(position.id)) }
                } label: { EmptyView() }
            }
            RowDivider()
            Toggle(isOn: $draft.isLead) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Lead").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text("In charge during this shift").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
            }
            .tint(NV.Color.teal)
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
            .accessibilityIdentifier("owner.schedule.editor.lead")
            RowDivider()
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Note"), tag: Text("Optional"), count: (draft.notes ?? "").count, limit: 1000)
                TextField(text: Binding(get: { draft.notes ?? "" }, set: { draft.notes = $0.isEmpty ? nil : $0 }), prompt: Text(verbatim: ""), axis: .vertical) {
                    Text("Anything the person should know")
                }
                .wrappingHint(Text("Anything the person should know"), showing: (draft.notes ?? "").isEmpty)
                .font(NV.Font.body).lineLimit(2...5)
                .accessibilityIdentifier("owner.schedule.editor.note")
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        }
        .card(padding: 0)
    }

    /// Everyone who can work at the chosen location first, then the rest (the checks say if they can't work there).
    private var people: [WeekPerson] {
        let here = week.people.filter { draft.locationId.isEmpty || $0.locationIds.contains(draft.locationId) }
        return here + week.people.filter { !here.contains($0) }
    }

    private func menuField<Items: View>(_ label: LocalizedStringKey, value: String?, placeholder: LocalizedStringKey, id: String,
                                        @ViewBuilder items: () -> Items) -> some View {
        Menu { items() } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    Group { if let value { Text(verbatim: value) } else { Text(placeholder) } }
                        .font(NV.Font.rowTitle).foregroundStyle(value == nil ? NV.Color.teal : NV.Color.ink)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
            .contentShape(Rectangle())
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(label))
        .accessibilityValue(value.map { Text(verbatim: $0) } ?? Text(placeholder))
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier(id)
    }

    /// Starts and Ends on rows of their own, label on the left and the time on the right, like Day above them and the
    /// Shift time sheet (Jose, Dec 10, 2026: side by side, the two pickers sat at uneven gaps and didn't line up).
    private var timeRow: some View {
        VStack(alignment: .leading, spacing: 0) {
            timePicker("Starts", \.startTime, id: "owner.schedule.editor.start")
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 8).frame(minHeight: 60)
            RowDivider(inset: NV.Space.inset)
            VStack(alignment: .leading, spacing: 4) {
                timePicker("Ends", \.endTime, id: "owner.schedule.editor.end")
                duration
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        }
    }

    private var duration: some View {
        Group {
            let hours = Format.hours(minutes: draft.minutes)
            Group {
                if ShiftDraft.minutes(draft.startTime, draft.endTime) > 0 && draft.endTime < draft.startTime {
                    Text("\(hours)\u{00A0}h · ends the next day")
                } else {
                    Text("\(hours)\u{00A0}h")
                }
            }
            .font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
        }
    }

    @ViewBuilder
    private func timePicker(_ label: LocalizedStringKey, _ key: WritableKeyPath<ShiftDraft, String>, id: String) -> some View {
        let time = Binding(get: { Self.date(draft[keyPath: key]) }, set: { draft[keyPath: key] = Self.hhmm($0) })
        if typeSize.isAccessibilitySize {
            // The picker lays out its own label beside the time pill and breaks it mid-word at these sizes, so the label
            // goes above it, the way the other fields read. The picker keeps its own accessibility label too.
            VStack(alignment: .leading, spacing: 4) {
                Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("\(id).label")
                DatePicker(selection: time, displayedComponents: .hourAndMinute) { Text(label) }
                    .labelsHidden()
                    .environment(\.timeZone, .gmt)
                    .accessibilityLabel(Text(label))
                    .accessibilityIdentifier(id)
            }
        } else {
            DatePicker(selection: time, displayedComponents: .hourAndMinute) {
                Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            }
            .environment(\.timeZone, .gmt)
            .accessibilityIdentifier(id)
        }
    }

    private static func date(_ hhmm: String) -> Date {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        return Date(timeIntervalSince1970: TimeInterval(((parts.first ?? 0) * 60 + (parts.dropFirst().first ?? 0)) * 60))
    }

    private static func hhmm(_ date: Date) -> String {
        let minutes = (Int(date.timeIntervalSince1970) / 60) % 1440
        return String(format: "%02d:%02d", (minutes + 1440) % 1440 / 60, (minutes + 1440) % 60)
    }

    // MARK: Checks

    private var checks: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Schedule checks").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                Spacer()
                if checking { ProgressView().controlSize(.small).tint(NV.Color.ink2).accessibilityLabel(Text("Checking the schedule")) }
            }
            if !draft.isComplete {
                Text(draft.employeeId.isEmpty ? "Choose a person and a day to check this shift." : "Choose a day to check this shift.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .transition(.inPlace)
            } else if checkFailed {
                Notice(tone: .info, icon: "offline", text: Text("The checks didn’t run. They run again when you save."))
            } else if let issues {
                if issues.isEmpty {
                    Notice(tone: .success, icon: "checkCircle", text: Text("No conflicts with this week’s schedule."))
                        .accessibilityIdentifier("owner.schedule.editor.clear")
                } else {
                    ForEach(issues, id: \.code) { issue in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Icon(issue.blocking ? "prohibit" : "warning", size: 16)
                                .foregroundStyle(issue.blocking ? NV.Color.red : NV.Color.amber)
                                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }
                            VStack(alignment: .leading, spacing: 1) {
                                Text(verbatim: ShiftWords.reason(issue.code)).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                                Text(issue.blocking ? "Can’t save while this is true" : "You can still save")
                                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            }
                            .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("owner.schedule.issue.\(issue.code)")
                        .transition(.inPlace)
                    }
                }
            } else {
                Text("Checking the schedule").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .transition(.inPlace)
            }
        }
        .card(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.editor.checks")
    }

    private func check() async {
        guard draft.isComplete, !gone else { issues = nil; checking = false; return }
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled else { return }
        checking = true
        let result = await store.check(draft, week: week.weekStart, editing: base?.id)
        guard !Task.isCancelled else { return }
        checking = false
        switch result {
        case .success(let found): issues = found; checkFailed = false
        case .failure: issues = nil; checkFailed = true
        }
    }

    // MARK: Save

    private func save() async {
        problem = nil
        phase = .busy
        let wasPublished = base.map { $0.state != .draft } ?? (week.location(draft.locationId)?.status == .published)
        let result = await store.save(draft, week: week.weekStart, editing: base)
        switch result {
        case .success(.saved):
            phase = .done
            try? await Task.sleep(for: .milliseconds(600))
            report(.done(wasPublished ? String(localized: "Shift saved. People see the change after you publish.") : String(localized: "Shift saved as a draft.")))
            dismiss()
        case .success(.changed):
            phase = .idle
            if let latest = store.week(week.weekStart).value {
                week = latest
                if let base, let fresh = latest.shifts.first(where: { $0.id == base.id }) {
                    self.base = fresh
                    draft = fresh.draft
                    opened = fresh.draft
                    problem = .refused(String(localized: "Someone changed this shift while you were editing. The editor now shows their version."))
                } else {
                    gone = true
                    problem = .refused(String(localized: "Someone deleted this shift while you were editing."))
                }
            } else {
                problem = .refused(String(localized: "Someone changed this shift while you were editing. Close this and open it again."))
            }
        case .success(.refused(let reason)):
            phase = .idle
            problem = .refused(ShiftWords.reason(reason))
        case .success(.unknown):
            phase = .idle
            problem = .unconfirmed(String(localized: "We couldn’t confirm the save. Saving again is safe: it never adds the shift twice."))
        case .failure(let error):
            phase = .idle
            problem = ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was saved."))
        }
    }
}

// MARK: - Copy last week

/// Copy last week: what it adds ("12 shifts · 96 h · 7 people"), what's already here, and what won't copy and why,
/// before anything is written. Copies arrive as drafts.
struct CopyWeekSheet: View {
    let weekStart: String
    let store: OwnerScheduleStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var preview: Loadable<CopySummary> = .idle
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?

    private var lastWeek: String { CalendarMath.addWeeks(-1, to: weekStart) ?? weekStart }

    var body: some View {
        SheetScaffold(title: Text("Copy last week"), close: { dismiss() }) {
            Text("Copies the shifts from \(Format.weekRange(lastWeek)) into \(Format.weekRange(weekStart)) as drafts. No one sees them until you publish.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            if let summary = preview.value {
                figures(summary)
                if !summary.skipped.isEmpty { rows(Text("Won’t copy"), summary.skipped, id: "owner.schedule.copy.skipped", blocking: true) }
                if !summary.warnings.isEmpty { rows(Text("Copies with warnings"), summary.warnings, id: "owner.schedule.copy.warnings", blocking: false) }
                if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("owner.schedule.copy.problem") }
                VStack(spacing: 10) {
                    Button { Task { await copy() } } label: {
                        CommandLabel(phase: phase) {
                            summary.shifts == 1 ? Text("Copy 1 shift") : Text("Copy \(summary.shifts) shifts")
                        }
                    }
                    .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                    .disabled(summary.shifts == 0 || phase != .idle)
                    .accessibilityIdentifier("owner.schedule.copy.confirm")
                    StillWorking(busy: phase == .busy)
                }
                .padding(.top, 4)
            } else if let error = preview.error {
                LoadProblem(error: error, failed: Text("The copy preview didn’t load.")) { await load() }
            } else {
                RowsSkeleton(rows: 3)
            }
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase != .idle)
        .task { await load() }
    }

    private func load() async {
        preview = .loading(previous: preview.value)
        switch await store.copyPreview(weekStart) {
        case .success(let summary): withMotion { preview = .loaded(summary) }
        case .failure(let error): preview = .failed(error, previous: preview.value)
        }
    }

    private func figures(_ summary: CopySummary) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if summary.shifts == 0 {
                Note(tone: .info, glyph: "info", title: Text("Nothing to copy"),
                     detail: summary.already > 0 ? Text("Last week’s shifts are already in this week.") : Text("Last week has no shifts to copy."))
            } else {
                let shifts = summary.shifts == 1 ? String(localized: "1 shift") : String(localized: "\(summary.shifts) shifts")
                let people = summary.people == 1 ? String(localized: "1 person") : String(localized: "\(summary.people) people")
                Text(verbatim: Dotted.join([shifts, String(localized: "\(Format.hours(minutes: summary.minutes))\u{00A0}h"), people]))
                    .font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("owner.schedule.copy.figures")
            }
            if summary.already > 0 && summary.shifts > 0 {
                Text(summary.already == 1 ? "1 shift is already in this week and isn’t copied again." : "\(summary.already) shifts are already in this week and aren’t copied again.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            }
        }
        .card(padding: 18)
    }

    private func rows(_ title: Text, _ list: [CopyRow], id: String, blocking: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: title) { CountPill(count: list.count) }
            ForEach(Array(list.enumerated()), id: \.offset) { index, row in
                if index > 0 { RowDivider() }
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: row.employeeName ?? String(localized: "Open shift")).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text(verbatim: Dotted.join([row.date.map { Format.weekday($0, style: .abbreviated) },
                                                row.startTime.flatMap { s in row.endTime.map { Format.shiftRange(s, $0) } }, row.locationName]))
                        .font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Icon(blocking ? "prohibit" : "warning", size: 13).foregroundStyle(blocking ? NV.Color.red : NV.Color.amber)
                        Text(verbatim: reasons(row)).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(id)
    }

    private func reasons(_ row: CopyRow) -> String {
        let codes = row.codes ?? row.reason.map { [$0] } ?? []
        return ListFormatter.localizedString(byJoining: codes.map(ShiftWords.reason))
    }

    private func copy() async {
        problem = nil
        phase = .busy
        switch await store.copyLastWeek(into: weekStart) {
        case .success(.copied(let summary)):
            phase = .done
            try? await Task.sleep(for: .milliseconds(600))
            report(.done(summary.shifts == 0 ? String(localized: "Nothing new to copy. This week already has last week’s shifts.")
                         : summary.shifts == 1 ? String(localized: "Copied 1 shift as a draft. Publish when the week is ready.")
                         : String(localized: "Copied \(summary.shifts) shifts as drafts. Publish when the week is ready.")))
            dismiss()
        case .success(.unknown):
            phase = .idle
            problem = .unconfirmed(String(localized: "We couldn’t confirm the copy. Copying again is safe: it never adds a shift twice."))
        case .failure(let error):
            phase = .idle
            problem = ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was copied."))
        }
    }
}

// MARK: - Publish review

/// Before publishing: what changes for each person, the web's warnings, and who will see it. Publish is checked against
/// the version this review shows; if the week changed since, nothing is published and the review shows the latest.
struct PublishReviewSheet: View {
    let weekStart: String
    let store: OwnerScheduleStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var review: Loadable<PublishReview> = .idle
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    @State private var appeared = false

    var body: some View {
        let week = store.week(weekStart).value
        SheetScaffold(title: Text("Publish week of \(Format.weekRange(weekStart))"), close: { dismiss() }) {
            if let value = review.value {
                let changing = value.people.filter { $0.count > 0 }
                Text(changing.count == 1 ? "1 person sees changes in their schedule when you publish." : "\(changing.count) people see changes in their schedule when you publish.")
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("owner.schedule.publish.who")
                if !value.warnings.isEmpty { warnings(value.warnings, week: week) }
                people(changing, week: week)
                if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("owner.schedule.publish.problem") }
                VStack(spacing: 10) {
                    Button { Task { await publish(value) } } label: { CommandLabel(phase: phase) { Text("Publish schedule") } }
                        .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                        .disabled((!value.hasChanges && value.draftLocationIds.isEmpty) || phase != .idle)
                        .accessibilityIdentifier("owner.schedule.publish.confirm")
                    StillWorking(busy: phase == .busy)
                }
                .padding(.top, 4)
            } else if let error = review.error {
                LoadProblem(error: error, failed: Text("The review didn’t load.")) { await load() }
            } else {
                RowsSkeleton(rows: 3)
            }
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.weighty, trigger: appeared) { _, new in new }
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase != .idle)
        .onAppear { appeared = true }
        .task { await load() }
    }

    private func load() async {
        review = .loading(previous: review.value)
        switch await store.publishReview(weekStart) {
        case .success(let value): withMotion { review = .loaded(value) }
        case .failure(let error): review = .failed(error, previous: review.value)
        }
    }

    private func warnings(_ list: [ReadinessWarning], week: OwnerWeek?) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Before you publish").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
            ForEach(list, id: \.locationId) { warning in
                let facts = Self.facts(warning)
                if !facts.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        if (week?.locations.count ?? 0) > 1 {
                            Text(verbatim: week?.location(warning.locationId)?.name ?? warning.locationId).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                        }
                        ForEach(facts, id: \.self) { fact in Notice(tone: .warning, icon: "warning", text: Text(verbatim: fact)) }
                    }
                }
            }
            Text("You can still publish. People see the week as it is.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
        }
        .card(padding: 16)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.publish.warnings")
    }

    static func facts(_ w: ReadinessWarning) -> [String] {
        var facts: [String] = []
        if w.needsSetup { facts.append(String(localized: "Coverage isn’t set up for this location, so gaps can’t be checked.")) }
        if w.coverageGaps > 0 { facts.append(w.coverageGaps == 1 ? String(localized: "1 time without enough people") : String(localized: "\(w.coverageGaps) times without enough people")) }
        if w.missingLeads > 0 { facts.append(w.missingLeads == 1 ? String(localized: "1 time without a lead") : String(localized: "\(w.missingLeads) times without a lead")) }
        if w.underTarget > 0 { facts.append(w.underTarget == 1 ? String(localized: "1 person under their weekly target") : String(localized: "\(w.underTarget) people under their weekly target")) }
        if w.overTarget > 0 { facts.append(w.overTarget == 1 ? String(localized: "1 person over their weekly target") : String(localized: "\(w.overTarget) people over their weekly target")) }
        return facts
    }

    private func people(_ list: [PublishPerson], week: OwnerWeek?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("What changes")) { CountPill(count: list.count) }
            if list.isEmpty {
                Text("No one’s shifts change.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
            }
            ForEach(Array(list.enumerated()), id: \.element.id) { index, person in
                if index > 0 { RowDivider() }
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: person.name ?? person.employeeId).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    ForEach(Array(person.added.enumerated()), id: \.offset) { _, line in change(Text("Added"), Self.line(line, week: week), tone: .done) }
                    ForEach(Array(person.changed.enumerated()), id: \.offset) { _, change in
                        self.change(Text("Changed"), "\(Self.line(change.before, week: week)) → \(Self.line(change.after, week: week))", tone: .wait)
                    }
                    ForEach(Array(person.removed.enumerated()), id: \.offset) { _, line in change(Text("Removed"), Self.line(line, week: week), tone: .stop) }
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("owner.schedule.publish.person.\(person.employeeId)")
            }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }

    private func change(_ kind: Text, _ text: String, tone: StatusChip.Tone) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            kind.font(NV.Font.metaStrong).foregroundStyle(NV.Color.ink2)
            Text(verbatim: text).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink).monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    static func line(_ line: ShiftLine, week: OwnerWeek?) -> String {
        let location = (week?.locations.count ?? 0) > 1 ? week?.location(line.locationId)?.shortName : nil
        return Dotted.join(["\(Format.weekday(line.date, style: .abbreviated)) \(Format.shiftRange(line.startTime, line.endTime))", location])
    }

    private func publish(_ value: PublishReview) async {
        problem = nil
        phase = .busy
        switch await store.publish(weekStart, review: value) {
        case .success(.published(_, let people)):
            phase = .done
            try? await Task.sleep(for: .milliseconds(600))
            report(.done(people == 0 ? String(localized: "Schedule published.")
                         : people == 1 ? String(localized: "Schedule published. 1 person can see their changes.")
                         : String(localized: "Schedule published. \(people) people can see their changes.")))
            dismiss()
        case .success(.changed):
            phase = .idle
            await load()
            problem = .refused(String(localized: "The week changed after this review opened. Nothing was published. Check the updated review, then publish again."))
        case .success(.refused(let reason)):
            phase = .idle
            problem = .refused(ShiftWords.reason(reason))
        case .success(.unknown):
            phase = .idle
            problem = .unconfirmed(String(localized: "We couldn’t confirm the publish. Publishing again is safe: it never publishes twice."))
        case .failure(let error):
            phase = .idle
            problem = ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was published."))
        }
    }
}
