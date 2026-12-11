import SwiftUI
import NevoraEmployeeKit

/// New checklist: what it's called, where and who, when it's due, and its items. A starter fills a typical opening or
/// closing list to edit. Nothing is sent until every field is there; then NEVORA makes the checklist and plans its days.
struct ChecklistEditorSheet: View {
    let store: OwnerChecklistsStore
    let today: String
    var template: ChecklistTemplate? = nil
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var loadedInitial = false
    @State private var title = ""
    @State private var placeId = ""
    @State private var personId = ""
    @State private var frequency: ChecklistSchedule.Frequency = .daily
    @State private var weekdays: Set<Int> = []
    @State private var startDate = ""
    @State private var dueTime = "09:00"
    @State private var items: [ChecklistItem] = [ChecklistItem(label: "")]
    @State private var note = ""
    @State private var reminder = 60
    @State private var showErrors = false
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    @State private var discarding = false
    @FocusState private var focus: Field?

    enum Field: Hashable { case title, item(String), note }
    enum Starter { case opening, closing }

    private var context: StaffTaskContext? { store.context.value }
    private var places: [StaffTaskContext.Place] { context?.locations.sorted { $0.name < $1.name } ?? [] }
    private var people: [StaffTaskContext.Person] {
        (context?.employees ?? []).filter { placeId.isEmpty || $0.works(at: placeId) }.sorted { $0.name < $1.name }
    }

    var body: some View {
        SheetScaffold(title: template == nil ? Text("New checklist") : Text("Edit checklist"), close: {
            if touched && phase == .idle { discarding = true } else { dismiss() }
        }) {
            if context == nil {
                if let error = store.context.error {
                    LoadProblem(error: error, failed: Text("Your locations and team didn’t load.")) { await store.loadContext() }
                } else {
                    RowsSkeleton(rows: 3).task { await store.loadContext() }
                }
            } else {
                if template != nil { Notice(icon: "info", text: Text("Changes apply to unstarted days from tomorrow. Today and work already started stay unchanged.")) }
                starters
                nameField
                whereWho
                whenCard
                itemsCard
                noteField
                Picker("Due reminder", selection: $reminder) {
                    Text("No advance reminder").tag(-1)
                    ForEach([15,30,60], id: \.self) { minutes in Text("\(minutes) minutes before").tag(minutes) }
                }.pickerStyle(.menu).font(NV.Font.body).tint(NV.Color.teal)
                    .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("checklistEditor.problem") }
                VStack(spacing: 10) {
                    Button { Task { await save() } } label: { CommandLabel(phase: phase) { Text(template == nil ? "Create checklist" : "Save changes") } }
                        .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                        .disabled(phase != .idle)
                        .accessibilityIdentifier("checklistEditor.save")
                    if store.addingDays > 0 {
                        Text("Planning the next 30 days").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            .frame(maxWidth: .infinity).accessibilityIdentifier("checklistEditor.planning")
                    }
                    StillWorking(busy: phase == .busy)
                }
                .padding(.top, 4)
            }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: showErrors)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .discardGuard(dirty: touched && phase == .idle, busy: phase != .idle, asking: $discarding) { dismiss() }
        .onAppear {
            if !loadedInitial, let draft = template?.draft {
                title = draft.title; placeId = draft.locationId; personId = draft.assigneeId
                frequency = draft.schedule.frequency; weekdays = Set(draft.schedule.weekdays)
                startDate = draft.schedule.startDate; dueTime = draft.schedule.dueTime
                items = draft.checklist; note = draft.description; reminder = draft.reminderMinutesBefore ?? -1
            }
            loadedInitial = true
            if startDate.isEmpty { startDate = today }
            if placeId.isEmpty, places.count == 1 { placeId = places[0].id }
        }
        .onChange(of: context) {
            if placeId.isEmpty, places.count == 1 { placeId = places[0].id }
        }
        .onChange(of: placeId) {
            guard context != nil else { return }
            if !personId.isEmpty, !people.contains(where: { $0.id == personId }) { personId = "" }
            if personId.isEmpty, people.count == 1 { personId = people[0].id }
        }
    }

    private var touched: Bool {
        guard let draft = template?.draft else { return !title.isEmpty || items.contains { !$0.label.isEmpty } || !note.isEmpty }
        guard loadedInitial else { return false }
        return title != draft.title || placeId != draft.locationId || personId != draft.assigneeId
            || frequency != draft.schedule.frequency || weekdays != Set(draft.schedule.weekdays)
            || startDate != draft.schedule.startDate || dueTime != draft.schedule.dueTime
            || items != draft.checklist || note != draft.description || reminder != (draft.reminderMinutesBefore ?? -1)
    }

    // MARK: Starters

    private var starters: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Start from").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
            HStack(spacing: 8) {
                starterChip(.opening, label: Text("Opening"))
                starterChip(.closing, label: Text("Closing"))
                Spacer(minLength: 0)
            }
        }
    }

    private func starterChip(_ starter: Starter, label: Text) -> some View {
        Button { apply(starter) } label: {
            label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .padding(.horizontal, 16).frame(minHeight: NV.target)
                .background(Capsule().fill(NV.Color.teal50))
                .overlay(Capsule().strokeBorder(NV.Color.tealEdge, lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(BareButtonStyle())
        .accessibilityIdentifier(starter == .opening ? "checklistEditor.starter.opening" : "checklistEditor.starter.closing")
    }

    /// Fills the name, time and items with a typical list, without replacing anything the Owner typed.
    private func apply(_ starter: Starter) {
        let (name, time, labels): (String, String, [String]) = switch starter {
        case .opening: (String(localized: "Opening"), "09:00", [
            String(localized: "Open the doors and turn on the lights"), String(localized: "Turn on the equipment"),
            String(localized: "Count the cash drawer"), String(localized: "Check today’s schedule")])
        case .closing: (String(localized: "Closing"), "21:00", [
            String(localized: "Clean and restock"), String(localized: "Count the cash drawer"),
            String(localized: "Turn off the equipment"), String(localized: "Lock the doors and set the alarm")])
        }
        let starterNames = [String(localized: "Opening"), String(localized: "Closing")]
        withMotion(Motion.arrive) {
            if title.isEmpty || starterNames.contains(title) { title = name; dueTime = time }
            if !items.contains(where: { !$0.label.isEmpty }) || startersLabels.contains(items.map(\.label)) {
                items = labels.map { ChecklistItem(label: $0) }
            }
        }
    }

    private var startersLabels: [[String]] {
        [[String(localized: "Open the doors and turn on the lights"), String(localized: "Turn on the equipment"),
          String(localized: "Count the cash drawer"), String(localized: "Check today’s schedule")],
         [String(localized: "Clean and restock"), String(localized: "Count the cash drawer"),
          String(localized: "Turn off the equipment"), String(localized: "Lock the doors and set the alarm")]]
    }

    // MARK: Name

    private var nameField: some View {
        VStack(alignment: .leading, spacing: 6) {
            FieldHeader(title: Text("Name"), count: title.utf16.count, limit: 120)
            // Wraps at the largest text sizes instead of cutting the name or the hint off: iOS ends a one-line field's
            // placeholder in "…" there (Apple's audit reads it as clipped). A name is one line, so Return finishes it.
            // The hint is drawn apart because iOS cuts a field's own placeholder to one line; VoiceOver still hears "Name".
            ZStack(alignment: .topLeading) {
                Text("For example, Opening").foregroundStyle(Color(uiColor: .placeholderText))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .opacity(title.isEmpty ? 1 : 0)
                    .padding(.vertical, 13)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                // Two lines tall from the start, as on Clocker setup: a vertical field's target is its text view, and one
                // line of it is under 44 pt however much padding the box has.
                TextField(text: Binding(get: { title }, set: { new in
                    if new.contains("\n") { title = String(new.replacingOccurrences(of: "\n", with: "").prefix(120)); focus = nil }
                    else { title = String(new.prefix(120)) }
                }), prompt: Text(verbatim: ""), axis: .vertical) { Text("Name") }
                    .lineLimit(2...3)
                    .padding(.vertical, 13)
                    .focused($focus, equals: .title)
                    .submitLabel(.done)
                    .accessibilityLabel(Text("Name"))
                    .accessibilityValue(showErrors && clean(title).isEmpty ? Text("Give the checklist a name.") : Text(verbatim: title))
                    .accessibilityHint(showErrors && clean(title).isEmpty ? Text("Give the checklist a name.") : Text(""))
                    .textInputAutocapitalization(.sentences)
                    .accessibilityIdentifier("checklistEditor.name")
            }
            .font(NV.Font.body).foregroundStyle(NV.Color.ink)
            .padding(.horizontal, 14).frame(minHeight: 50)
            .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card))
            .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                .strokeBorder(focus == .title ? NV.Color.teal : NV.Color.fieldEdge.opacity(0.5), lineWidth: focus == .title ? 2 : 1))
            // The field's own frame is its text; a tap anywhere in the box focuses it (as on sign-in). Once focused, the
            // box's tap is off, so the field keeps its own press for the cursor and the edit menu.
            .contentShape(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
            .gesture(TapGesture().onEnded { focus = .title }, including: focus == .title ? .subviews : .all)
            if showErrors && clean(title).isEmpty { fieldError(Text("Give the checklist a name."), id: "checklistEditor.name.error") }
        }
    }

    // MARK: Where and who

    private var whereWho: some View {
        VStack(alignment: .leading, spacing: 6) {
            VStack(alignment: .leading, spacing: 0) {
                if places.count > 1 {
                    menuField("Location", value: places.first { $0.id == placeId }?.name, placeholder: "Choose a location", id: "checklistEditor.place") {
                        Picker(selection: $placeId) { ForEach(places) { Text(verbatim: $0.name).tag($0.id) } } label: { EmptyView() }
                    }
                } else if let only = places.first {
                    fixedField("Location", value: only.name)
                }
                RowDivider()
                if people.isEmpty {
                    fixedField("Who does it", value: placeId.isEmpty ? String(localized: "Choose a location first") : String(localized: "No one works here yet"))
                } else {
                    menuField("Who does it", value: people.first { $0.id == personId }?.name, placeholder: "Choose a person", id: "checklistEditor.person") {
                        Picker(selection: $personId) { ForEach(people) { Text(verbatim: $0.name).tag($0.id) } } label: { EmptyView() }
                    }
                }
                RowDivider()
                Text("It shows on their phone on the days they’re on the published schedule at this location.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .card(padding: 0)
            if showErrors && placeId.isEmpty { fieldError(Text("Choose where it’s done."), id: "checklistEditor.place.error") }
            else if showErrors && personId.isEmpty { fieldError(Text("Choose who does it."), id: "checklistEditor.person.error") }
        }
    }

    // MARK: When

    private var whenCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            VStack(alignment: .leading, spacing: 0) {
                choice(.daily, title: Text("Every day"))
                RowDivider(inset: NV.Space.inset + 36)
                choice(.weekly, title: Text("Some days"))
                if frequency == .weekly {
                    weekdayChips.padding(.horizontal, NV.Space.inset).padding(.bottom, 12).dropIn()
                }
                RowDivider(inset: NV.Space.inset + 36)
                choice(.once, title: Text("Once"))
                RowDivider()
                dayField
                RowDivider()
                timeField
            }
            .card(padding: 0)
            if showErrors && frequency == .weekly && weekdays.isEmpty { fieldError(Text("Pick at least one day."), id: "checklistEditor.days.error") }
        }
    }

    private func choice(_ value: ChecklistSchedule.Frequency, title: Text) -> some View {
        let selected = frequency == value
        return Button { withMotion(Motion.arrive) { frequency = value } } label: {
            HStack(spacing: 14) {
                RadioMark(selected: selected)
                title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, NV.Space.inset).frame(minHeight: 52).contentShape(Rectangle())
        }
        .buttonStyle(BareButtonStyle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("checklistEditor.repeat.\(value.rawValue.lowercased())")
        .feedback(.selection, trigger: selected) { _, now in now }
    }

    /// Monday first, the way the schedule reads. Day chips are capsules: they're choices, not buttons.
    private var weekdayChips: some View {
        let columns = [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 110 : 62), spacing: 8)]
        return LazyVGrid(columns: columns, alignment: .leading, spacing: 8) {
            ForEach([1, 2, 3, 4, 5, 6, 0], id: \.self) { day in
                let on = weekdays.contains(day)
                Button {
                    withMotion(Motion.arrive) { if on { weekdays.remove(day) } else { weekdays.insert(day) } }
                } label: {
                    Text(verbatim: ChecklistWords.shortDay(day))
                        .font(NV.Font.bodySmallStrong).foregroundStyle(on ? .white : NV.Color.ink)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 6)
                        .frame(maxWidth: .infinity, minHeight: NV.target)
                        .background(Capsule().fill(on ? NV.Color.tealFill : NV.Color.card))
                        .overlay(Capsule().strokeBorder(on ? Color.clear : NV.Color.fieldEdge.opacity(0.6), lineWidth: 1))
                        .contentShape(Capsule())
                }
                .buttonStyle(BareButtonStyle())
                .accessibilityLabel(Text(verbatim: Format.dayName(day)))
                .accessibilityAddTraits(on ? [.isSelected] : [])
                .accessibilityIdentifier("checklistEditor.day.\(day)")
                .feedback(.selection, trigger: on)
            }
        }
    }

    private var dayField: some View {
        let first = ChecklistDates.date(today) ?? .now
        let range = first...(Calendar.utc.date(byAdding: .day, value: 365, to: first) ?? first)
        let picked = Binding(get: { ChecklistDates.date(startDate) ?? first }, set: { startDate = ChecklistDates.string($0) })
        let label = frequency == .once ? Text("Day") : Text("Starts")
        return Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    label.font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    DatePicker(selection: picked, in: range, displayedComponents: .date) { label }
                        .labelsHidden().accessibilityLabel(label).accessibilityIdentifier("checklistEditor.start")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                DatePicker(selection: picked, in: range, displayedComponents: .date) {
                    label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                }
                .accessibilityIdentifier("checklistEditor.start")
            }
        }
        .environment(\.timeZone, .gmt)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
    }

    private var timeField: some View {
        let time = Binding(get: { Self.clock(dueTime) }, set: { dueTime = Self.hhmm($0) })
        return Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Due by").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    DatePicker(selection: time, displayedComponents: .hourAndMinute) { Text("Due by") }
                        .labelsHidden().accessibilityLabel(Text("Due by")).accessibilityIdentifier("checklistEditor.due")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                DatePicker(selection: time, displayedComponents: .hourAndMinute) {
                    Text("Due by").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                }
                .accessibilityIdentifier("checklistEditor.due")
            }
        }
        .environment(\.timeZone, .gmt)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
    }

    private static func clock(_ hhmm: String) -> Date {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        return Date(timeIntervalSince1970: TimeInterval(((parts.first ?? 0) * 60 + (parts.dropFirst().first ?? 0)) * 60))
    }

    private static func hhmm(_ date: Date) -> String {
        let minutes = ((Int(date.timeIntervalSince1970) / 60) % 1440 + 1440) % 1440
        return String(format: "%02d:%02d", minutes / 60, minutes % 60)
    }

    // MARK: Items

    private var itemsCard: some View {
        let filled = items.filter { !clean($0.label).isEmpty }.count
        return VStack(alignment: .leading, spacing: 6) {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Items"), stacksTrailing: true) {
                    Text(verbatim: "\(filled)/30").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit().fixedSize()
                        .accessibilityLabel(Text("\(filled) of 30 items"))
                }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 30) }
                    itemRow(index, item).transition(.inPlace)
                }
                if items.count < 30 {
                    RowDivider()
                    Button { addItem(after: items.count - 1) } label: {
                        HStack(spacing: 10) {
                            Icon("plus", size: 15).foregroundStyle(NV.Color.teal)
                            Text("Add an item").font(NV.Font.bodyStrong).foregroundStyle(NV.Color.teal)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, NV.Space.inset).frame(minHeight: 52).contentShape(Rectangle())
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("checklistEditor.addItem")
                    .transition(.inPlace)
                }
            }
            .card(padding: 0)
            if showErrors && filled == 0 { fieldError(Text("Add at least one item."), id: "checklistEditor.items.error") }
        }
    }

    private func itemRow(_ index: Int, _ item: ChecklistItem) -> some View {
        let label = Binding(get: { items.first { $0.id == item.id }?.label ?? "" }, set: { typed in
            guard let at = items.firstIndex(where: { $0.id == item.id }) else { return }
            // Return moves to the next item, or adds one after the last.
            if typed.contains("\n") {
                items[at].label = String(typed.replacingOccurrences(of: "\n", with: "").prefix(120))
                if at == items.count - 1 { addItem(after: at) } else { focus = .item(items[at + 1].id) }
                return
            }
            items[at].label = String(typed.prefix(120))
        })
        // Top-aligned on a 30-point first line: an empty vertical field reports no baseline, which dropped the number above it.
        return HStack(alignment: .top, spacing: 10) {
            Text(verbatim: "\(index + 1)").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey).monospacedDigit()
                .frame(minWidth: 18, minHeight: 30, alignment: .trailing).accessibilityHidden(true)
            TextField(text: label, prompt: Text("Item"), axis: .vertical) { Text("Item \(index + 1)") }
                .lineLimit(1...3)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .textInputAutocapitalization(.sentences)
                .focused($focus, equals: .item(item.id))
                .submitLabel(.next)
                .frame(minHeight: 30, alignment: .leading)
                .accessibilityIdentifier("checklistEditor.item.\(index)")
            if items.count > 1 {
                Button { remove(item) } label: {
                    Icon("minus", size: 16).foregroundStyle(NV.Color.ink2)
                        .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(BareButtonStyle())
                .alignmentGuide(.top) { $0[.top] + 7 }
                .accessibilityLabel(Text("Remove item \(index + 1)"))
                .accessibilityIdentifier("checklistEditor.removeItem.\(index)")
            }
        }
        .padding(.leading, NV.Space.inset).padding(.trailing, 6).padding(.vertical, 4)
        .frame(minHeight: 52)
        .contextMenu {
            if index > 0 { Button { move(index, by: -1) } label: { Label { Text("Move up") } icon: { Icon("arrowUp", size: 16) } } }
            if index < items.count - 1 { Button { move(index, by: 1) } label: { Label { Text("Move down") } icon: { Icon("arrowDown", size: 16) } } }
        }
        .accessibilityActions {
            if index > 0 { Button("Move up") { move(index, by: -1) } }
            if index < items.count - 1 { Button("Move down") { move(index, by: 1) } }
        }
    }

    private func addItem(after index: Int) {
        guard items.count < 30 else { return }
        let new = ChecklistItem(label: "")
        withMotion(Motion.arrive) { items.insert(new, at: min(index + 1, items.count)) }
        focus = .item(new.id)
    }

    private func remove(_ item: ChecklistItem) {
        withMotion(Motion.leave) { items.removeAll { $0.id == item.id } }
    }

    private func move(_ index: Int, by step: Int) {
        let target = index + step
        guard items.indices.contains(index), items.indices.contains(target) else { return }
        withMotion(Motion.arrive) { items.swapAt(index, target) }
    }

    // MARK: Note

    private var noteField: some View {
        VStack(alignment: .leading, spacing: 6) {
            FieldHeader(title: Text("Note"), tag: Text("Optional"), count: note.utf16.count, limit: 2000)
            TextField(text: Binding(get: { note }, set: { note = String($0.prefix(2000)) }),
                      prompt: Text("Anything they should know"), axis: .vertical) { Text("Note") }
                .lineLimit(2...6)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .padding(.horizontal, 14).padding(.vertical, 12)
                .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                    .strokeBorder(focus == .note ? NV.Color.teal : NV.Color.fieldEdge.opacity(0.5), lineWidth: focus == .note ? 2 : 1))
                .textInputAutocapitalization(.sentences)
                .focused($focus, equals: .note)
                .accessibilityIdentifier("checklistEditor.note")
        }
    }

    // MARK: Shared bits

    private func fieldError(_ text: Text, id: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Icon("warning", size: 13).foregroundStyle(NV.Color.red).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
            text.font(NV.Font.meta).foregroundStyle(NV.Color.red).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 4)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier(id)
        .dropIn()
    }

    private func fixedField(_ label: LocalizedStringKey, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            Text(verbatim: value).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
        }
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        .accessibilityElement(children: .combine)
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

    private func clean(_ text: String, multiline: Bool = false) -> String { ChecklistDraft.clean(text, multiline: multiline) }

    /// The words of a field's note, as it shows under the field.
    private static func spoken(_ problem: ChecklistDraft.Problem) -> String? {
        switch problem {
        case .title: String(localized: "Give the checklist a name.")
        case .place: String(localized: "Choose where it’s done.")
        case .person: String(localized: "Choose who does it.")
        case .items: String(localized: "Add at least one item.")
        case .weekdays: String(localized: "Pick at least one day.")
        case .itemTooLong, .note: nil
        }
    }

    // MARK: Save

    private var draft: ChecklistDraft {
        ChecklistDraft(title: clean(title), description: clean(note, multiline: true), locationId: placeId, assigneeId: personId,
                       checklist: items.map { ChecklistItem(id: $0.id, label: clean($0.label)) }.filter { !$0.label.isEmpty },
                       schedule: ChecklistSchedule(frequency: frequency, startDate: startDate.isEmpty ? today : startDate,
                                                   endDate: template?.draft.schedule.endDate, weekdays: frequency == .weekly ? Array(weekdays) : [], dueTime: dueTime),
                       reminderMinutesBefore: reminder < 0 ? nil : reminder)
    }

    private func save() async {
        focus = nil
        problem = nil
        let draft = draft
        guard draft.problems.isEmpty else {
            withMotion(Motion.arrive) { showErrors = true }
            // The notes under the fields show for sight; VoiceOver hears the first one (independent review, Dec 9, 2026).
            if let first = draft.problems.lazy.compactMap(Self.spoken).first {
                UIAccessibility.post(notification: .announcement, argument: first)
            }
            return
        }
        phase = .busy
        let result = if let template { await store.revise(template, draft: draft) } else { await store.create(draft) }
        switch result {
        case .success:
            phase = .done
            try? await Task.sleep(for: .milliseconds(600))
            let who = store.person(draft.assigneeId)?.firstName ?? ""
            report(.done(template != nil ? String(localized: "Checklist updated.") : who.isEmpty ? String(localized: "Checklist created.")
                                     : String(localized: "Checklist created. \(who) sees it on the days it’s due.")))
            dismiss()
        case .failure(let found):
            if template != nil && found == .changed { report(.problem(ChecklistWords.problem(found, owner: true))); dismiss(); return }
            phase = .idle
            problem = ChecklistWords.problem(found, owner: true)
        }
    }
}
