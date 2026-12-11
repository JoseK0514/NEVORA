import SwiftUI
import NevoraEmployeeKit

/// The Owner's Schedule (docs/native/ios-app-roadmap.md, Phase 1): the week on glass in the hero (range, ‹ ›, the seven
/// days), the week's state and its one next step, then the shifts by day, for one day, or by person. Drafts and changes
/// people haven't seen carry a dashed edge and a word, never colour alone. Every rule stays on the server: the editor
/// shows the web's conflicts before saving, and each write is checked against the version this screen showed.
struct OwnerScheduleView: View {
    let owner: OwnerMe
    let store: OwnerScheduleStore
    /// Open shifts: posted, claimed, and claims waiting for the Owner's confirmation. Shared with Home (OwnerTabs).
    let openShifts: OpenShiftsStore
    @Binding var tab: OwnerTab
    /// A week to open, from a notification.
    @Binding var openWeek: String?
    /// A day to open in the day view, from Home's Today card.
    var openDay: Binding<String?> = .constant(nil)
    @State private var week: String?
    @State private var mode: ScheduleMode = .week
    @State private var day: String?
    /// nil: every location.
    @State private var locationId: String?
    @State private var editor: EditorRequest?
    @State private var copying = false
    @State private var reviewing = false
    @State private var filling = false
    @State private var deleting: OwnerShift?
    @State private var confirmingDelete = false
    /// A delete asked for from inside the editor, confirmed once the editor has closed.
    @State private var deleteAfterEditor: OwnerShift?
    @State private var outcome: Outcome?
    @State private var turns = 0
    /// Day grid drops waiting on the server, at their new times.
    @State private var placing: [String: ShiftSpan] = [:]
    /// Counts the drops and undos the server saved, for the success haptic.
    @State private var landed = 0
    /// What went wrong with the last drop or undo, for the warning haptic.
    @State private var gridProblem: Problem?
    /// The problem Undo ran into, so its panel offers Undo again.
    @State private var undoProblem: Problem?
    @State private var undoing = false
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let monday = week ?? store.currentWeek
        let state: Loadable<OwnerWeek> = monday.map { store.week($0) } ?? .idle
        HeroScreen(refresh: refresh) {
            HeroTopBar(profile: true, help: "publish")
            HeroTitle(title: Text("Schedule"), sub: state.value.map(summary), reserveSub: true).padding(.top, 10)
            if let monday { weekCard(monday, state.value).padding(.top, 16) }
        } content: {
            if let monday, let value = state.value {
                if let error = state.error {
                    StaleNote(error: error, stale: Text("This week didn’t refresh.")) { await store.load(monday) }
                }
                if let outcome { outcomeView(outcome).dropIn().accessibilityIdentifier("owner.schedule.outcome") }
                // Right after a publish, the result line already says the week is published; the card would repeat it.
                if !(justSucceeded && !value.isEmpty && !value.publish.needed) { statusCard(value).arrive(0).transition(.inPlace) }
                OpenShiftsEntry(store: openShifts) { OwnerOpenShiftsView(store: openShifts, schedule: store) }.arrive(1).transition(.inPlace)
                // This week or a later one: past places can't be filled.
                if (CalendarMath.addDays(6, to: monday) ?? monday) >= value.today {
                    CoverageEntry(schedule: store, week: monday).arrive(1).transition(.inPlace)
                }
                ScheduleSetupEntry(schedule: store).arrive(1).transition(.inPlace)
                // An empty week says so once, with its two next steps; views and filters arrive with the first shift.
                if !value.isEmpty {
                    controls(value).arrive(1).transition(.inPlace)
                    Group {
                        switch mode {
                        case .week: weekList(value)
                        case .day where !typeSize.isAccessibilitySize: dayGrid(value, day: selectedDay(value))
                        case .day: dayCard(value, day: selectedDay(value))
                        case .people: peopleCard(value)
                        }
                    }
                    .arrive(2)
                    .id("\(monday)-\(mode)")
                    .transition(.inPlace)
                }
            } else if let monday, let error = state.error {
                LoadProblem(error: error, failed: Text("The schedule didn’t load.")) { await store.load(monday) }
            } else if monday == nil, let error = store.firstLoadError {
                LoadProblem(error: error, failed: Text("The schedule didn’t load.")) { await start() }
            } else {
                RowsSkeleton(rows: 2)
                WeekSkeleton()
            }
        }
        .motion(Motion.arrive, value: outcome)
        .feedback(.selection, trigger: turns)
        .feedback(.selection, trigger: mode)
        .feedback(.done, trigger: landed)
        .problemFeedback(gridProblem)
        .onDisappear { store.forgetUndo() }
        .task {
            let open = openShifts
            Task { await open.load() }
            await start()
        }
        .onChange(of: openWeek, initial: true) { _, target in
            guard let target, let monday = OwnerScheduleStore.monday(of: target) else { return }
            openWeek = nil
            if monday != week { go(to: monday) }
        }
        .onChange(of: openDay.wrappedValue, initial: true) { _, target in
            guard let target, let monday = OwnerScheduleStore.monday(of: target) else { return }
            openDay.wrappedValue = nil
            if monday != week { go(to: monday) }
            withMotion(Motion.swap) { mode = .day; day = target }
        }
        .task(id: week) {
            guard let week, store.week(week).value == nil else { return }
            await store.load(week)
        }
        .sheet(item: $editor, onDismiss: {
            store.discardDraft()
            if let shift = deleteAfterEditor { deleteAfterEditor = nil; deleting = shift; confirmingDelete = true }
        }) { request in
            if let monday, let value = store.week(monday).value {
                ShiftEditorSheet(request: request, week: value, store: store, report: { outcome = $0 },
                                 delete: { deleteAfterEditor = $0 })
            }
        }
        .sheet(isPresented: $copying) {
            if let monday { CopyWeekSheet(weekStart: monday, store: store, report: { outcome = $0 }) }
        }
        .sheet(isPresented: $filling) {
            if let monday, let value = store.week(monday).value { FillWeekSheet(week: value, store: store, report: { outcome = $0 }) }
        }
        .sheet(isPresented: $reviewing) {
            if let monday { PublishReviewSheet(weekStart: monday, store: store, report: { outcome = $0 }) }
        }
        .confirmation(Text("Delete this shift?"), isPresented: $confirmingDelete) {
            Button("Delete shift", role: .destructive) { if let shift = deleting { Task { await delete(shift) } } }
            Button("Keep the shift", role: .cancel) { deleting = nil }
        } message: {
            if deleting?.state == .draft {
                Text("No one has seen this draft.")
            } else {
                Text("People keep seeing this shift until you publish the week.")
            }
        }
    }

    // MARK: Loading and navigation

    private var justSucceeded: Bool { if case .done = outcome { return true } else { return false } }

    private func start() async {
        if week == nil { week = await store.loadCurrent() }
    }

    private func refresh() async {
        if let monday = week ?? store.currentWeek { await store.load(monday) } else { await start() }
        await openShifts.load()
    }

    private func go(to target: String?) {
        guard let target else { return }
        withMotion(Motion.page) { week = target; outcome = nil; day = nil }
        store.forgetUndo()
        turns += 1
        UIAccessibility.post(notification: .pageScrolled, argument: Format.weekRange(target))
    }

    private func selectedDay(_ value: OwnerWeek) -> String {
        if let day, CalendarMath.weekDates(value.weekStart).contains(day) { return day }
        return CalendarMath.weekDates(value.weekStart).contains(value.today) ? value.today : value.weekStart
    }

    private func visibleShifts(_ value: OwnerWeek) -> [OwnerShift] {
        value.shifts(at: locationId).sorted { ($0.date, $0.startTime, $0.employeeName) < ($1.date, $1.startTime, $1.employeeName) }
    }

    private func summary(_ value: OwnerWeek) -> Text {
        let shifts = visibleShifts(value)
        let hours = Format.hours(minutes: shifts.reduce(0) { $0 + $1.minutes })
        return shifts.count == 1 ? Text("1 shift · \(hours)\u{00A0}h") : Text("\(shifts.count) shifts · \(hours)\u{00A0}h")
    }

    // MARK: Hero

    private func weekCard(_ monday: String, _ value: OwnerWeek?) -> some View {
        let current = store.currentWeek
        return VStack(spacing: 6) {
            HStack(spacing: 4) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: Format.weekRange(monday)).font(NV.Font.inter(15.5, .bold, relativeTo: .headline))
                        .foregroundStyle(.white).monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    if monday == current {
                        Text("This week").font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                            .transition(.inPlace)
                    } else if let current {
                        Button { go(to: current) } label: {
                            HStack(spacing: 3) { Text("Back to this week"); Icon("caretRight", size: 11) }
                                .frame(minHeight: 28)
                                .padding(.vertical, 8).contentShape(Rectangle()).padding(.vertical, -8)
                        }
                        .font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                        .accessibilityIdentifier("owner.schedule.thisWeek")
                        .transition(.inPlace)
                    }
                }
                Spacer(minLength: 8)
                pageButton("caretLeft", label: "Previous week", id: "owner.schedule.previous") { go(to: CalendarMath.addWeeks(-1, to: monday)) }
                pageButton("caretRight", label: "Next week", id: "owner.schedule.next") { go(to: CalendarMath.addWeeks(1, to: monday)) }
            }
            .padding(.leading, 8)
            OwnerDayStrip(weekStart: monday, week: value, locationId: locationId,
                          selected: mode == .day ? value.map(selectedDay) : nil) { picked in
                withMotion(Motion.swap) { mode = .day; day = picked }
            }
        }
        .padding(.horizontal, 8).padding(.vertical, 10)
        .weekWell(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func pageButton(_ icon: String, label: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Icon(icon, size: 16).foregroundStyle(.white)
                .frame(width: 34, height: 34).background(Circle().fill(Color.white.opacity(0.12)))
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel(Text(label))
        .accessibilityIdentifier(id)
    }

    // MARK: The week's state and its next step

    @ViewBuilder private func statusCard(_ value: OwnerWeek) -> some View {
        let busy = store.writing != nil
        if value.isEmpty {
            // Copying only helps once last week has shifts. Before that (a new workplace's first week) the first step is
            // adding a shift, so it leads (Codex review, Dec 11, 2026). Last week is read in the background to decide.
            let lastWeek = CalendarMath.addWeeks(-1, to: value.weekStart).flatMap { store.week($0).value }
            let canCopy = lastWeek.map { !$0.shifts.isEmpty } ?? false
            let nothingToCopy = lastWeek?.shifts.isEmpty == true
            VStack(alignment: .leading, spacing: 14) {
                if canCopy {
                    Note(tone: .info, glyph: "calendar", title: Text("Nothing is scheduled this week"),
                         detail: Text("Start from last week’s shifts, let NEVORA draft the week from your staffing needs, or add shifts one at a time."))
                } else {
                    Note(tone: .info, glyph: "calendar", title: Text("Nothing is scheduled this week"),
                         detail: Text("Add your first shift, or let NEVORA draft the week from your staffing needs."))
                }
                VStack(spacing: 10) {
                    if canCopy {
                        Button { copying = true } label: { HStack(spacing: 8) { Icon("swap", size: 18); Text("Copy last week") } }
                            .buttonStyle(PrimaryButtonStyle())
                            .disabled(busy)
                            .accessibilityIdentifier("owner.schedule.copy")
                        PairOrStack { fillButton(busy: busy, size: 18); addEmptyButton(value, busy: busy) }
                    } else {
                        addEmptyButton(value, busy: busy, primary: true)
                        if nothingToCopy {
                            fillButton(busy: busy, size: 18)
                        } else {
                            PairOrStack {
                                fillButton(busy: busy, size: 18)
                                Button { copying = true } label: { HStack(spacing: 8) { Icon("swap", size: 18); Text("Copy last week") } }
                                    .buttonStyle(SecondaryButtonStyle())
                                    .disabled(busy)
                                    .accessibilityIdentifier("owner.schedule.copy")
                            }
                        }
                    }
                }
                .motion(Motion.settle, value: canCopy)
            }
            .card(padding: 18)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.schedule.status")
            .transition(.inPlace)
            .task(id: value.weekStart) {
                if let previous = CalendarMath.addWeeks(-1, to: value.weekStart), store.week(previous).value == nil { await store.load(previous) }
            }
        } else if value.publish.needed {
            let held = value.publish.heldChanges
            VStack(alignment: .leading, spacing: 14) {
                if value.publish.draftLocations > 0 {
                    Note(tone: .warning, glyph: "eyeSlash", title: Text("This week is a draft"),
                         detail: Text("People don’t see draft shifts until you publish."))
                } else {
                    Note(tone: .warning, glyph: "eyeSlash",
                         title: held == 1 ? Text("1 change isn’t published") : Text("\(held) changes aren’t published"),
                         detail: Text("People still see the schedule you published last."))
                }
                VStack(spacing: 10) {
                    Button { reviewing = true } label: { Text("Review and publish") }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(busy)
                        .accessibilityIdentifier("owner.schedule.review")
                    if value.publish.draftLocations > 0 {
                        // The card's one main action is Review and publish; copying is the quieter surface action.
                        PairOrStack { draftCopyButton(busy: busy); draftFillButton(busy: busy) }
                        .transition(.inPlace)
                    }
                }
            }
            .card(padding: 18)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.schedule.status")
            .transition(.inPlace)
        } else {
            Note(tone: .success, glyph: "checkCircle", title: Text("Published"), detail: Text("Everyone on the schedule sees this week."))
                .card(padding: 16)
                .accessibilityIdentifier("owner.schedule.status")
                .transition(.inPlace)
        }
    }

    private func fillButton(busy: Bool, size: CGFloat) -> some View {
        Button { filling = true } label: { HStack(spacing: 8) { Icon("fillWeek", size: size); Text("Fill the week") } }
            .buttonStyle(SecondaryButtonStyle())
            .disabled(busy)
            .accessibilityIdentifier("owner.schedule.fill")
    }

    @ViewBuilder private func addEmptyButton(_ value: OwnerWeek, busy: Bool, primary: Bool = false) -> some View {
        let button = Button { editor = EditorRequest(.add(date: mode == .day ? selectedDay(value) : nil, locationId: locationId)) } label: {
            HStack(spacing: 8) { Icon("plus", size: 18); primary ? Text("Add a shift") : Text("Add shift") }
        }
        Group {
            if primary { button.buttonStyle(PrimaryButtonStyle()) } else { button.buttonStyle(SecondaryButtonStyle()) }
        }
        .disabled(busy)
        .accessibilityIdentifier("owner.schedule.addEmpty")
    }

    // The draft card's one main action is Review and publish; copying and filling are the quieter surface actions.
    private func draftCopyButton(busy: Bool) -> some View {
        Button { copying = true } label: { HStack(spacing: 6) { Icon("swap", size: 16); Text("Copy last week") } }
            .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
            .disabled(busy)
            .accessibilityIdentifier("owner.schedule.copy")
    }

    private func draftFillButton(busy: Bool) -> some View {
        Button { filling = true } label: { HStack(spacing: 6) { Icon("fillWeek", size: 16); Text("Fill the week") } }
            .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
            .disabled(busy)
            .accessibilityIdentifier("owner.schedule.fill")
    }

    @ViewBuilder private func outcomeView(_ outcome: Outcome) -> some View {
        switch outcome {
        case .done(let text) where store.undo != nil || store.fillUndo != nil:
            // The last edit can be taken back (docs/native/phase-4-plan.md, decisions 7 and 8).
            VStack(alignment: .leading, spacing: 12) {
                Note(tone: .success, title: Text(verbatim: text))
                undoButton
            }
            .card(padding: 16)
            .onAppear { UIAccessibility.post(notification: .announcement, argument: text) }
        case .done(let text): StatePanel(tone: .success, title: Text(verbatim: text))
        case .problem(let problem) where problem == undoProblem && (store.undo != nil || store.fillUndo != nil):
            VStack(alignment: .leading, spacing: 12) {
                Note(tone: problem.tone, glyph: problem.icon, title: Text(verbatim: problem.text))
                undoButton
            }
            .card(padding: 16)
            .onAppear { UIAccessibility.post(notification: .announcement, argument: problem.text) }
        case .problem(let problem): ProblemNote(problem: problem)
        }
    }

    private var undoButton: some View {
        Button { Task { await undoLast() } } label: {
            HStack(spacing: 6) {
                if undoing { ProgressView().controlSize(.small).tint(NV.Color.teal) } else { Icon("undo", size: 16) }
                Text("Undo")
            }
        }
        .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
        .disabled(store.writing != nil)
        .padding(.leading, 48)
        .accessibilityLabel(undoing ? Text("Undoing") : Text("Undo"))
        .accessibilityIdentifier("owner.schedule.undo")
    }

    // MARK: Controls

    private func controls(_ value: OwnerWeek) -> some View {
        let stacked = typeSize >= .xxLarge
        return VStack(alignment: .leading, spacing: 12) {
            ModePicker(mode: $mode)
            (stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))) {
                locationMenu(value)
                if !stacked { Spacer(minLength: 0) }
                addButton(value)
            }
        }
        .card(padding: 14)
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private func locationMenu(_ value: OwnerWeek) -> some View {
        if value.locations.count > 1 {
            Menu {
                Picker(selection: $locationId) {
                    Text("All locations").tag(String?.none)
                    ForEach(value.locations) { location in Text(verbatim: location.name).tag(Optional(location.id)) }
                } label: { EmptyView() }
            } label: {
                HStack(spacing: 6) {
                    Icon("location", size: 16)
                    Text(verbatim: locationId.flatMap { value.location($0)?.name } ?? String(localized: "All locations"))
                        .fixedSize(horizontal: false, vertical: true)
                    Icon("caretDown", size: 12)
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                .padding(.horizontal, 14).frame(minHeight: NV.target)
                .background(Capsule().fill(NV.Color.quiet))
            }
            .accessibilityLabel(Text("Location"))
            .accessibilityValue(Text(verbatim: locationId.flatMap { value.location($0)?.name } ?? String(localized: "All locations")))
            .accessibilityIdentifier("owner.schedule.location")
        } else if let only = value.locations.first {
            HStack(spacing: 6) {
                Icon("location", size: 16).foregroundStyle(NV.Color.grey)
                Text(verbatim: only.name).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink2)
            }
            .frame(minHeight: NV.target)
            .accessibilityElement(children: .combine)
        }
    }

    private func addButton(_ value: OwnerWeek) -> some View {
        Button { editor = EditorRequest(.add(date: mode == .day ? selectedDay(value) : nil, locationId: locationId)) } label: {
            // Teal words with a plus, no white pill (Jose, Dec 7): the toolbar's one way to add, 44 pt tall.
            HStack(spacing: 6) { Icon("plus", size: 16); Text("Add shift").fixedSize(horizontal: false, vertical: true) }
                .font(NV.Font.bodySmallStrong).foregroundStyle(store.writing == nil ? NV.Color.teal : NV.Color.grey)
                .padding(.horizontal, 4).frame(minHeight: NV.target)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .disabled(store.writing != nil)
        .accessibilityIdentifier("owner.schedule.add")
    }

    // MARK: Week, Day and People

    private func weekList(_ value: OwnerWeek) -> some View {
        let shifts = visibleShifts(value)
        let removed = value.removed.filter { locationId == nil || $0.locationId == locationId }
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(CalendarMath.weekDates(value.weekStart).enumerated()), id: \.element) { index, date in
                if index > 0 { RowDivider() }
                DaySection(date: date, today: date == value.today) {
                    let onDay = shifts.filter { $0.date == date }
                    let gone = removed.filter { $0.date == date }
                    if onDay.isEmpty && gone.isEmpty {
                        Text("No shifts").font(NV.Font.body).foregroundStyle(NV.Color.grey).frame(minHeight: 40)
                            .transition(.inPlace)
                    }
                    ForEach(onDay) { shift in shiftButton(shift, value: value, who: true) }
                    ForEach(Array(gone.enumerated()), id: \.offset) { _, shift in RemovedRow(shift: shift, who: true) }
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.week")
    }

    private func dayCard(_ value: OwnerWeek, day: String) -> some View {
        let shifts = visibleShifts(value).filter { $0.date == day }
        let gone = value.removed.filter { $0.date == day && (locationId == nil || $0.locationId == locationId) }
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: Format.longDay(day))) { CountPill(count: shifts.count) }
            VStack(alignment: .leading, spacing: 8) {
                if shifts.isEmpty && gone.isEmpty {
                    // One empty-state rule: a note inside a card, not bare grey words (clean-up pass, Dec 10, 2026).
                    InsetNote(icon: "calendar", title: Text("No shifts on this day."))
                        .transition(.inPlace)
                }
                ForEach(shifts) { shift in shiftButton(shift, value: value, who: true) }
                ForEach(Array(gone.enumerated()), id: \.offset) { _, shift in RemovedRow(shift: shift, who: true) }
            }
            .padding(.horizontal, 12).padding(.bottom, 14)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.day")
    }

    /// Day view as a time grid (docs/native/phase-4-plan.md, decision 1). At accessibility text sizes Day view keeps
    /// the list, because the grid's blocks can't hold large text; the editor changes the times there.
    private func dayGrid(_ value: OwnerWeek, day: String) -> some View {
        let shifts = visibleShifts(value).filter { $0.date == day }
        let gone = value.removed.filter { $0.date == day && (locationId == nil || $0.locationId == locationId) }
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: Format.longDay(day))) { CountPill(count: shifts.count) }
            if shifts.isEmpty {
                if gone.isEmpty {
                    InsetNote(icon: "calendar", title: Text("No shifts on this day.")).padding(.horizontal, 12).padding(.bottom, 12)
                        .transition(.inPlace)
                }
            } else {
                Text("Hold a shift, then drag it to move it. Drag its top or bottom edge to change its times.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 14)
                    .accessibilityHidden(true)
                    .transition(.inPlace)
                OwnerDayGrid(
                    shifts: shifts,
                    location: { value.locations.count > 1 ? value.location($0.locationId)?.shortName : nil },
                    placing: placing,
                    locked: store.writing != nil || !placing.isEmpty,
                    canUndo: store.undo != nil && store.writing == nil,
                    open: { editor = EditorRequest(.edit($0)) },
                    duplicate: { editor = EditorRequest(.duplicate($0)) },
                    move: { editor = EditorRequest(.move($0)) },
                    delete: { deleting = $0; confirmingDelete = true },
                    undo: { Task { await undoLast() } },
                    drop: { shift, span in Task { await drop(shift, to: span) } }
                )
                .padding(.leading, 4).padding(.trailing, 12).padding(.top, 8).padding(.bottom, 14)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("owner.schedule.dayGrid")
                .transition(.inPlace)
            }
            if !gone.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(gone.enumerated()), id: \.offset) { _, shift in RemovedRow(shift: shift, who: true) }
                }
                .padding(.horizontal, 12).padding(.bottom, 14)
                .transition(.inPlace)
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.day")
    }

    private func peopleCard(_ value: OwnerWeek) -> some View {
        let shifts = visibleShifts(value)
        let people = value.people.filter { person in locationId.map { person.locationIds.contains($0) } ?? true || shifts.contains { $0.employeeId == person.id } }
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("People")) { CountPill(count: people.count) }
            if people.isEmpty {
                InsetNote(icon: "team", title: Text("No one works at this location yet.")).padding(.horizontal, 12).padding(.bottom, 12)
                    .transition(.inPlace)
            }
            ForEach(Array(people.enumerated()), id: \.element.id) { index, person in
                if index > 0 { RowDivider() }
                let theirs = shifts.filter { $0.employeeId == person.id }
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(verbatim: person.name).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Spacer(minLength: 8)
                        Text("\(Format.hours(minutes: theirs.reduce(0) { $0 + $1.minutes }))\u{00A0}h")
                            .font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey).monospacedDigit()
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)
                    if theirs.isEmpty {
                        Text("No shifts this week").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            .transition(.inPlace)
                    }
                    ForEach(theirs) { shift in shiftButton(shift, value: value, who: false) }
                    ForEach(Array(value.removed.filter { $0.employeeId == person.id && (locationId == nil || $0.locationId == locationId) }.enumerated()), id: \.offset) { _, shift in
                        RemovedRow(shift: shift, who: false)
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 12)
                .transition(.inPlace)
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.schedule.people")
    }

    /// A shift: a tap edits it; a long press offers Edit, Duplicate, Move and Delete, which are also named actions for
    /// VoiceOver and Voice Control.
    private func shiftButton(_ shift: OwnerShift, value: OwnerWeek, who: Bool) -> some View {
        let location = value.locations.count > 1 ? value.location(shift.locationId)?.shortName : nil
        let deletingThis = store.writing == .deleting(shift.id)
        return Button { editor = EditorRequest(.edit(shift)) } label: {
            OwnerShiftRow(shift: shift, who: who, location: location, busy: deletingThis)
        }
        .buttonStyle(PressableStyle())
        .disabled(store.writing != nil)
        .contextMenu {
            Button { editor = EditorRequest(.edit(shift)) } label: { Label { Text("Edit") } icon: { Image("Icons/fixTime") } }
            Button { editor = EditorRequest(.duplicate(shift)) } label: { Label { Text("Duplicate") } icon: { Image("Icons/plus") } }
            Button { editor = EditorRequest(.move(shift)) } label: { Label { Text("Move") } icon: { Image("Icons/calendar") } }
            Button(role: .destructive) { deleting = shift; confirmingDelete = true } label: { Label { Text("Delete") } icon: { Image("Icons/trash") } }
        }
        .accessibilityAction(named: Text("Duplicate")) { editor = EditorRequest(.duplicate(shift)) }
        .accessibilityAction(named: Text("Move")) { editor = EditorRequest(.move(shift)) }
        .accessibilityAction(named: Text("Delete")) { deleting = shift; confirmingDelete = true }
        .accessibilityHint(Text("Opens the shift to edit it"))
        .accessibilityIdentifier("owner.schedule.shift.\(shift.id)")
        .transition(.inPlace)
    }

    // MARK: Drag and undo

    /// A shift dropped at new times: the editor's checks first, then the same save against the version on screen.
    private func drop(_ shift: OwnerShift, to span: ShiftSpan) async {
        guard let monday = week ?? store.currentWeek, store.writing == nil, placing.isEmpty else { return }
        var draft = shift.draft
        draft.startTime = span.startTime
        draft.endTime = span.endTime
        gridProblem = nil
        withMotion(Motion.swap) { placing[shift.id] = span; outcome = nil }
        if case .success(let issues) = await store.check(draft, week: monday, editing: shift.id),
           let blocking = issues.first(where: \.blocking) {
            settle(shift.id, .refused(String(localized: "\(ShiftWords.reason(blocking.code)). The shift wasn’t changed.")))
            return
        }
        // If the checks couldn't run, the save still goes: the server runs them again before writing.
        switch await store.save(draft, week: monday, editing: shift) {
        case .success(.saved(_, let warnings)):
            withMotion(Motion.swap) { placing[shift.id] = nil }
            landed += 1
            let range = Format.shiftRange(span.startTime, span.endTime)
            var text = shift.state == .draft ? String(localized: "Shift changed to \(range).")
                                             : String(localized: "Shift changed to \(range). People see it after you publish.")
            if let warning = warnings.first { text += " " + String(localized: "Check: \(ShiftWords.reason(warning)).") }
            withMotion { outcome = .done(text) }
        case .success(.changed):
            settle(shift.id, .refused(String(localized: "Someone changed this shift after it loaded. Nothing was changed. The schedule now shows their change.")))
        case .success(.refused(let reason)):
            settle(shift.id, .refused(String(localized: "\(ShiftWords.reason(reason)). The shift wasn’t changed.")))
        case .success(.unknown):
            settle(shift.id, .unconfirmed(String(localized: "We couldn’t confirm the change. Pull to refresh to see the shift’s times.")))
        case .failure(let error):
            settle(shift.id, ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was changed.")))
        }
    }

    /// The drop didn't save: the shift goes back to its times and the screen says why.
    private func settle(_ id: String, _ problem: Problem) {
        withMotion(Motion.leave) { placing[id] = nil }
        gridProblem = problem
        withMotion { outcome = .problem(problem) }
    }

    private func undoFill() async {
        guard !undoing else { return }
        undoing = true
        defer { undoing = false }
        switch await store.undoFill() {
        case .success(.saved): outcome = .done(String(localized: "Fill undone. Review the draft before publishing."))
        case .success(.changed): outcome = .problem(.refused(String(localized: "The schedule changed after filling, so it wasn’t undone. Review the current draft.")))
        case .success(.unknown):
            let problem = Problem.unconfirmed(String(localized: "We couldn’t confirm the undo. Refresh the schedule to check it."))
            undoProblem = problem; outcome = .problem(problem)
        case .success(.refused): outcome = .problem(.refused(String(localized: "The draft couldn’t be restored. Review the current schedule.")))
        case .failure(let error):
            let problem = ShiftWords.writeProblem(error, nothing: String(localized: "Check the schedule before trying again."))
            undoProblem = problem; outcome = .problem(problem)
        }
    }

    private func undoLast() async {
        if store.fillUndo != nil { await undoFill(); return }
        guard let before = store.undo?.before, !undoing else { return }
        undoing = true
        defer { undoing = false }
        gridProblem = nil
        let result = await store.undoLast()
        undoProblem = nil
        let problem: Problem
        switch result {
        case .success(.saved):
            landed += 1
            withMotion { outcome = .done(String(localized: "Change undone. The shift is back to \(Format.shiftRange(before.startTime, before.endTime)).")) }
            return
        case .success(.changed):
            problem = .refused(String(localized: "Someone changed this shift after your change, so it wasn’t undone. The schedule shows their version."))
        case .success(.refused(let reason)):
            problem = .refused(String(localized: "\(ShiftWords.reason(reason)). The change wasn’t undone."))
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm the undo. Pull to refresh to check the shift."))
        case .failure(.invalid):
            return
        case .failure(let error):
            problem = ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was undone."))
        }
        undoProblem = problem
        gridProblem = problem
        withMotion { outcome = .problem(problem) }
    }

    private func delete(_ shift: OwnerShift) async {
        guard let monday = week ?? store.currentWeek else { return }
        deleting = nil
        let wasDraft = shift.state == .draft
        switch await store.delete(shift, week: monday) {
        case .success(.saved):
            withMotion { outcome = .done(wasDraft ? String(localized: "Shift deleted.") : String(localized: "Shift removed. It leaves people’s schedules when you publish.")) }
        case .success(.changed):
            withMotion { outcome = .problem(.refused(String(localized: "Someone changed this shift after it loaded. Nothing was deleted. The schedule now shows their change."))) }
        case .success(.refused(let reason)):
            withMotion { outcome = .problem(.refused(ShiftWords.reason(reason))) }
        case .success(.unknown):
            withMotion { outcome = .problem(.unconfirmed(String(localized: "We couldn’t confirm the delete. Pull to refresh to see if the shift is gone."))) }
        case .failure(let error):
            withMotion { outcome = .problem(ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was deleted."))) }
        }
    }
}

// MARK: - Parts

enum ScheduleMode: Hashable, CaseIterable { case day, week, people }

/// What a write left on the screen: one calm line saying what happened.
enum Outcome: Equatable {
    case done(String)
    case problem(Problem)
}

/// What the editor opens for.
struct EditorRequest: Identifiable {
    enum Kind { case add(date: String?, locationId: String?), edit(OwnerShift), duplicate(OwnerShift), move(OwnerShift) }
    let id = UUID()
    let kind: Kind
    init(_ kind: Kind) { self.kind = kind }
}

/// Day, Week, People. Three words in a row; one under another when they don't fit.
struct ModePicker: View {
    @Binding var mode: ScheduleMode
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 4))) {
            segments
        }
        .padding(4)
        .background(track.fill(NV.Color.quiet))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text("View"))
    }

    /// A capsule like every other segmented control; stacked at accessibility sizes, rounded corners hold the column.
    private var track: AnyShape { typeSize.isAccessibilitySize ? AnyShape(RoundedRectangle(cornerRadius: 14, style: .continuous)) : AnyShape(Capsule()) }
    private var thumb: AnyShape { typeSize.isAccessibilitySize ? AnyShape(RoundedRectangle(cornerRadius: 11, style: .continuous)) : AnyShape(Capsule()) }

    @ViewBuilder private var segments: some View {
        segment(.day, "Day", id: "owner.schedule.mode.day")
        segment(.week, "Week", id: "owner.schedule.mode.week")
        segment(.people, "People", id: "owner.schedule.mode.people")
    }

    private func segment(_ value: ScheduleMode, _ title: LocalizedStringKey, id: String) -> some View {
        let on = mode == value
        return Button { withMotion(Motion.swap) { mode = value } } label: {
            Text(title).font(NV.Font.bodySmallStrong).foregroundStyle(on ? NV.Color.ink : NV.Color.ink2)
                .fixedSize()
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: NV.target)
                .background(thumb.fill(on ? NV.Color.thumb : .clear)
                    .shadow(color: NV.Color.shadow.opacity(on ? 0.10 : 0), radius: 3, y: 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(BareButtonStyle())
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier(id)
    }
}

/// The seven days on glass. A dot marks a day with shifts; the chosen day (in Day view) is the white chip. Each day is
/// a button that opens it in Day view.
struct OwnerDayStrip: View {
    let weekStart: String
    let week: OwnerWeek?
    let locationId: String?
    let selected: String?
    let pick: (String) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        // Seven across. At accessibility sizes the row scrolls sideways, so each day grows with the text and nothing is
        // capped or clipped.
        if typeSize.isAccessibilitySize {
            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 4) { days(fill: false) }.padding(.horizontal, 2)
                }
                .onAppear { if let focus = selected ?? week?.today { proxy.scrollTo(focus, anchor: .center) } }
            }
        } else {
            HStack(spacing: 2) { days(fill: true) }
        }
    }

    @ViewBuilder private func days(fill: Bool) -> some View {
        ForEach(CalendarMath.weekDates(weekStart), id: \.self) { day in
            let count = week?.shifts(at: locationId).filter { $0.date == day }.count ?? 0
            let on = day == selected
            let today = day == week?.today
            Button { pick(day) } label: {
                VStack(spacing: 3) {
                    Text(verbatim: Format.weekday(day, style: .abbreviated)).font(NV.Font.inter(12, .medium, relativeTo: .caption))
                        .foregroundStyle(on ? NV.Color.bandPillInk : .white)
                    Text(verbatim: Format.dayNumber(day)).font(NV.Font.inter(17, today ? .heavy : .semibold, relativeTo: .body)).monospacedDigit()
                        .foregroundStyle(on ? NV.Color.Band.dayInk : .white)
                        .underline(today && !on, color: .white)
                    Circle().fill(count > 0 ? (on ? NV.Color.bandPillInk : Color.white.opacity(0.7)) : .clear).frame(width: 5, height: 5)
                }
                .fixedSize()
                .padding(.horizontal, fill ? 0 : 12)
                .frame(maxWidth: fill ? .infinity : nil, minHeight: NV.target).padding(.vertical, 4)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(on ? NV.Color.bandPill : .clear))
                .contentShape(Rectangle())
            }
            .buttonStyle(PressableStyle())
            .accessibilityLabel(Text(verbatim: Format.longDay(day)))
            .accessibilityValue(dayValue(count: count, today: today))
            .accessibilityAddTraits(on ? .isSelected : [])
            .accessibilityIdentifier("owner.schedule.day.\(day)")
        }
    }

    private func dayValue(count: Int, today: Bool) -> Text {
        let shifts = count == 1 ? Text("1 shift") : Text("\(count) shifts")
        return today ? Text("Today") + Text(verbatim: ", ") + shifts : shifts
    }
}

/// A day in the week list: its key on the left, its shifts beside it; the key goes above at the largest text sizes.
struct DaySection<Content: View>: View {
    let date: String
    let today: Bool
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))) {
            DayKey(day: date, today: today).padding(.top, 8)
            VStack(alignment: .leading, spacing: 8) { content }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
    }
}

/// One shift. A draft or a change people haven't seen has a dashed edge and says so in words.
struct OwnerShiftRow: View {
    let shift: OwnerShift
    /// Show the person (Week and Day); People view shows the day instead.
    let who: Bool
    let location: String?
    var busy = false

    var body: some View {
        let pending = shift.state != .published
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: who ? Format.shiftRange(shift.startTime, shift.endTime)
                                   : "\(Format.weekday(shift.date, style: .abbreviated)) \(Format.shiftRange(shift.startTime, shift.endTime))")
                    .font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).monospacedDigit()
                    .strikethrough(shift.calledOut, color: NV.Color.grey)
                if who { Text(verbatim: shift.employeeName).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink2) }
                let detail = Dotted.join([shift.positionName, location])
                if !detail.isEmpty { Text(verbatim: detail).font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
                chips
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if busy { ProgressView().controlSize(.small).tint(NV.Color.ink2) }
            else { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .frame(minHeight: NV.touch)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(NV.Color.card))
        .overlay {
            if pending {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(shift.state == .draft ? NV.Color.fieldEdge : NV.Color.amber,
                                  style: StrokeStyle(lineWidth: 1.5, dash: [6, 4]))
            } else {
                RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(NV.Color.hairline.opacity(0.12), lineWidth: 1)
            }
        }
        .opacity(busy ? 0.6 : 1)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var chips: some View {
        let words = chipWords
        if !words.isEmpty {
            FlowRow(spacing: 12, lineGap: 6) {
                ForEach(Array(words.enumerated()), id: \.offset) { _, chip in StatusChip(text: chip.0, tone: chip.1) }
            }
            .padding(.top, 2)
            .transition(.inPlace)
        }
    }

    private var chipWords: [(LocalizedStringKey, StatusChip.Tone)] {
        var words: [(LocalizedStringKey, StatusChip.Tone)] = []
        switch shift.state {
        case .draft: words.append(("Draft", .info))
        case .changed: words.append(("Changed", .wait))
        case .published: break
        }
        if shift.isLead { words.append(("Lead", .done)) }
        if shift.calledOut { words.append(("Approved: can’t work", .stop)) }
        return words
    }
}

/// A shift removed from a published week: it leaves people’s schedules once the week is published again.
struct RemovedRow: View {
    let shift: RemovedShift
    let who: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(verbatim: who ? Format.shiftRange(shift.startTime, shift.endTime)
                               : "\(Format.weekday(shift.date, style: .abbreviated)) \(Format.shiftRange(shift.startTime, shift.endTime))")
                .font(NV.Font.rowTitle).foregroundStyle(NV.Color.grey).monospacedDigit()
                .strikethrough(true, color: NV.Color.grey)
            if who { Text(verbatim: shift.employeeName).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.grey) }
            StatusChip(text: "Removed, not published yet", tone: .wait).padding(.top, 2)
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(NV.Color.amber, style: StrokeStyle(lineWidth: 1.5, dash: [6, 4])))
        .accessibilityElement(children: .combine)
        .transition(.inPlace)
    }
}

// MARK: - Words for the web's codes

/// The web's reason codes in plain words (src/components/copy-receipt-copy.ts, with the Owner's write reasons).
enum ShiftWords {
    static func reason(_ code: String) -> String {
        switch code {
        case "SHIFT_OVERLAP": String(localized: "Overlaps another shift")
        case "MULTIPLE_SHIFTS_SAME_DAY": String(localized: "Already has a shift that day")
        case "APPROVED_TIME_OFF": String(localized: "Approved time off")
        case "AVAILABILITY_HOURS_MISSING": String(localized: "No working hours on file")
        case "OUTSIDE_AVAILABILITY": String(localized: "Outside their availability")
        case "WEEKLY_AVAILABILITY_CONFLICT": String(localized: "Conflicts with an availability change")
        case "AGREED_RESTRICTION": String(localized: "Conflicts with an agreed restriction")
        case "MAX_WEEKLY_HOURS": String(localized: "Over their weekly hours limit")
        case "MAX_DAILY_HOURS": String(localized: "Over the daily hours limit")
        case "MAX_SHIFT_HOURS": String(localized: "Longer than the shift length limit")
        case "MIN_REST": String(localized: "Not enough rest between shifts")
        case "BREAK_REQUIREMENT": String(localized: "Missing a required break")
        case "EMPLOYEE_INACTIVE": String(localized: "The person isn’t active")
        case "LOCATION_INACTIVE": String(localized: "The location isn’t active")
        case "LOCATION_NOT_ELIGIBLE": String(localized: "Not set up for this location")
        case "POSITION_INELIGIBLE": String(localized: "Not qualified for the position")
        case "POSITION_INACTIVE": String(localized: "The position isn’t active")
        case "ROLE_INELIGIBLE": String(localized: "Their role can’t take this shift")
        case "LEAD_REQUIREMENT": String(localized: "Needs a qualified lead")
        case "RULE_UNVERIFIABLE": String(localized: "A scheduling rule couldn’t be checked")
        case "AVAILABILITY_NOT_SUBMITTED": String(localized: "Availability not confirmed")
        case "TARGET_HOURS_EXCEEDED": String(localized: "Goes over their weekly target")
        case "PREFERENCE_NOT_MET": String(localized: "Outside their preferred hours")
        case "PROJECTED_OVERTIME_REVIEW": String(localized: "May go into overtime")
        case "INVALID_LOCAL_TIME", "INVALID_SHIFT_TIMES": String(localized: "The time doesn’t exist that day (clock change)")
        case "EMPLOYEE_NOT_FOUND", "ASSIGNMENT_UNAVAILABLE": String(localized: "The person or location isn’t available anymore")
        case "EMPLOYEE_UNAVAILABLE": String(localized: "Open shifts aren’t copied")
        case "DESTINATION_ARCHIVED": String(localized: "This location’s week is archived. Choose another week.")
        case "MOVE_NEEDS_PUBLICATION": String(localized: "Publish this week before moving a shift to another location.")
        case "SHIFT_HAS_EXCHANGE_HISTORY": String(localized: "This shift was part of a swap or a pickup, so it stays. Change it instead.")
        case "NOTHING_TO_PUBLISH": String(localized: "There’s nothing new to publish.")
        case "OPEN_SHIFT_CONFIRMATION": String(localized: "A claimed open shift is waiting for your confirmation. Review the week again, then publish.")
        case "INVALID_SHIFT": String(localized: "This shift can’t be saved as it is. Check the day and times.")
        default: String(localized: "Didn’t pass the schedule checks")
        }
    }

    /// A write that failed before the server answered.
    static func writeProblem(_ error: APIError, nothing: String) -> Problem {
        if error == .offline { return .offline(String(localized: "You’re offline. \(nothing) Connect, then try again.")) }
        return .unavailable(String(localized: "NEVORA couldn’t do this right now. \(nothing) Try again in a moment."))
    }
}
