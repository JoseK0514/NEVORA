import SwiftUI
import NevoraEmployeeKit

/// Shift times (Dec 10, 2026, the web's Schedule > Shift times): each location's shifts (start, end, people on the shift,
/// days), set once. Fill the week, the week's empty seats and the staffing warnings read these. Published weeks don't
/// change. Every save names the version it was made from, so a change made on the web meanwhile is never overwritten.
struct ShiftTimesView: View {
    /// Open straight to one location (from Fill the week's "Needs setup").
    var focus: String? = nil
    @Environment(AppModel.self) private var app
    @State private var store: ShiftTimesStore?
    @State private var editing: Editing?
    @State private var saved: String?

    struct Editing: Identifiable {
        let location: OwnerShiftTimes.Location
        let shift: OwnerShiftTimes.ShiftTime?
        var id: String { location.id + (shift?.id ?? "+") }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Shift times"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value }
        .motion(Motion.arrive, value: store?.times.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .sheet(item: $editing) { item in
            if let store { ShiftTimeSheet(store: store, location: item.location, shift: item.shift) { text in withMotion(Motion.arrive) { saved = text } } }
        }
        .task {
            if store == nil { store = ShiftTimesStore(app: app) }
            if store?.times.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.shiftTimes")
    }

    @ViewBuilder private func content(_ store: ShiftTimesStore) -> some View {
        if let read = store.times.value {
            if let error = store.times.error {
                StaleNote(error: error, stale: Text("Shift times didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("shiftTimes.saved") }
            Text("Fill the week and the staffing warnings use these. Weeks you already published don’t change.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
            if read.locations.isEmpty {
                StatePanel(tone: .info, icon: "location", title: Text("Add a location first."),
                           message: Text("Shift times belong to a location. Add one in More, under Locations."))
            } else {
                let ordered = focus.flatMap { id in read.locations.first { $0.id == id } }.map { [$0] + read.locations.filter { $0.id != focus } } ?? read.locations
                ForEach(Array(ordered.enumerated()), id: \.element.id) { index, location in
                    card(location, store: store).arrive(min(index, 3))
                }
            }
        } else if let error = store.times.error {
            LoadProblem(error: error, failed: Text("Shift times didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    private func card(_ location: OwnerShiftTimes.Location, store: ShiftTimesStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: location.name), stacksTrailing: true) {
                if store.saving == location.id { ProgressView().controlSize(.small).tint(NV.Color.ink2).accessibilityLabel(Text("Saving")) }
            }
            if location.shiftTimes.isEmpty {
                InsetNote(icon: "clock", title: Text("No shift times yet."),
                          detail: Text("Fill the week can’t staff this location until it has at least one."))
            }
            ForEach(Array(location.shiftTimes.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider() }
                Button { saved = nil; editing = Editing(location: location, shift: shift) } label: {
                    CardRow(leading: { EmptyView() }, title: Text(verbatim: Clock.range(shift.startTime, shift.endTime)),
                            detail: Text(verbatim: detail(shift)), stacksTrailing: true) {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                }
                .buttonStyle(RowPressStyle())
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: "\(Clock.range(shift.startTime, shift.endTime)), \(detail(shift))"))
                .accessibilityHint(Text("Change or remove this shift time"))
                .accessibilityAddTraits(.isButton)
                .accessibilityIdentifier("shiftTimes.\(location.id).\(index)")
            }
            RowDivider()
            Button { saved = nil; editing = Editing(location: location, shift: nil) } label: {
                HStack(spacing: 8) { Icon("plus", size: 16); Text("Add shift time").fixedSize(horizontal: false, vertical: true) }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 6)
                    .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .disabled(store.saving != nil)
            .accessibilityLabel(Text("Add a shift time at \(location.name)"))
            .accessibilityIdentifier("shiftTimes.add.\(location.id)")
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("shiftTimes.location.\(location.id)")
    }

    private func detail(_ shift: OwnerShiftTimes.ShiftTime) -> String {
        let people = shift.people == 1 ? String(localized: "1 person") : String(localized: "\(shift.people) people")
        let mixed = shift.mixedPeople ? String(localized: "Some days differ") : nil
        return Dotted.join([people, DayText.summary(shift.days), mixed])
    }
}

/// Add, change or remove one shift time: start and end in quarter hours (no overnight), people on this shift, and days.
struct ShiftTimeSheet: View {
    let store: ShiftTimesStore
    let location: OwnerShiftTimes.Location
    let shift: OwnerShiftTimes.ShiftTime?
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var start = 6 * 60
    @State private var end = 14 * 60
    @State private var people = 1
    @State private var days: Set<Int> = []
    @State private var problem: Problem?
    @State private var lastDraft: ShiftTimeDraft?
    @State private var confirmingRemove = false
    @State private var discarding = false
    @State private var loaded = false

    private var draft: ShiftTimeDraft {
        ShiftTimeDraft(locationId: location.id, version: location.version, editing: shift, startTime: Clock.hhmm(start), endTime: Clock.hhmm(end),
                       people: people, days: Array(days))
    }
    private var changed: Bool {
        guard loaded else { return false }
        guard let shift else { return true }
        return Clock.hhmm(start) != shift.startTime || Clock.hhmm(end) != shift.endTime || people != shift.people || days != Set(shift.days)
    }
    private var busy: Bool { store.saving != nil }

    var body: some View {
        SheetScaffold(title: shift == nil ? Text("New shift time") : Text("Shift time"),
                      close: { if changed && !busy { discarding = true } else { dismiss() } }) {
            Text(verbatim: location.name).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink2)
            VStack(alignment: .leading, spacing: 0) {
                timeRow(Text("Starts"), $start, end: false, id: "shiftTime.start")
                RowDivider(inset: 0)
                timeRow(Text("Ends"), $end, end: true, id: "shiftTime.end")
                Text(verbatim: length).font(NV.Font.meta).foregroundStyle(end > start ? NV.Color.grey : NV.Color.red).monospacedDigit()
                    .padding(.top, 2).padding(.bottom, 4)
                    .accessibilityIdentifier("shiftTime.length")
            }
            .card(padding: 18)
            VStack(alignment: .leading, spacing: 8) {
                CountStepper(label: Text("People on this shift"), detail: Text("How many people work these hours."),
                             value: $people, range: 1...100, identifier: "shiftTime.people")
                if shift?.mixedPeople == true {
                    Text("Some days need a different number of people. Saving sets every day to \(people).")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.amber).fixedSize(horizontal: false, vertical: true)
                }
            }
            .card(padding: 18)
            DayChecklist(days: $days, identifier: "shiftTime.day").card(padding: 18)
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("shiftTime.problem") }
            if shift != nil {
                Button(role: .destructive) { confirmingRemove = true } label: { Text("Remove shift time") }
                    .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.3)))
                    .disabled(busy)
                    .accessibilityIdentifier("shiftTime.remove")
            }
        } action: {
            Button { Task { await send(draft) } } label: {
                CommandLabel(phase: busy ? .busy : .idle) { Text("Save shift time") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: busy))
            .disabled(busy || draft.problem != nil || !changed)
            .accessibilityIdentifier("shiftTime.save")
            StillWorking(busy: busy)
        }
        .confirmation(Text("Remove this shift time?"), isPresented: $confirmingRemove) {
            Button("Remove shift time", role: .destructive) { if let shift { Task { await send(.removing(shift, locationId: location.id, version: location.version)) } } }
            Button("Keep it", role: .cancel) {}
        } message: { Text("Fill the week stops staffing these hours at \(location.name). Weeks you already published don’t change.") }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: changed, busy: busy, asking: $discarding) { dismiss() }
        .onAppear {
            guard !loaded else { return }
            if let shift {
                start = Clock.minutes(shift.startTime); end = Clock.minutes(shift.endTime); people = max(1, min(100, shift.people)); days = Set(shift.days)
            } else {
                people = location.defaultPeople ?? 1; days = Set(ShiftTimeDraft.mondayFirst)
            }
            loaded = true
        }
    }

    private var length: String {
        guard end > start else { return String(localized: "Ends before it starts. A shift time can’t run past midnight.") }
        return String(localized: "\(Format.hours(minutes: end - start))\u{00A0}h")
    }

    private func timeRow(_ label: Text, _ value: Binding<Int>, end: Bool, id: String) -> some View {
        HStack(spacing: 12) {
            label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            QuarterHourPicker(minutes: value, end: end, label: end ? String(localized: "Ends") : String(localized: "Starts"), identifier: id)
                .fixedSize()
        }
        .frame(minHeight: NV.target)
    }

    private func send(_ next: ShiftTimeDraft) async {
        problem = nil
        // The same change sent again (after a lost reply) keeps its operation ID.
        let draft = lastDraft.flatMap { last in
            last.expectedVersion == next.expectedVersion && last.previous == next.previous && last.startTime == next.startTime
                && last.endTime == next.endTime && last.people == next.people && last.days == next.days ? last : nil
        } ?? next
        lastDraft = draft
        let range = Clock.range(draft.startTime, draft.endTime)
        switch await store.save(draft) {
        case .success(.done):
            saved(draft.isRemoval ? String(localized: "Removed \(range) at \(location.name).")
                  : shift == nil ? String(localized: "Added \(range) at \(location.name).")
                  : String(localized: "Saved \(range) at \(location.name)."))
            dismiss()
        case .success(.changed):
            lastDraft = nil
            problem = .refused(String(localized: "Someone changed this location’s shift times after they loaded. Nothing was saved. Close this and check the latest times."))
        case .success(.refused(let reason)) where reason == "duplicate":
            problem = .refused(String(localized: "\(location.name) already has a shift time at these hours on one of these days. Change the hours or the days."))
        case .success(.refused):
            problem = .refused(String(localized: "\(location.name) is closed, so its shift times can’t change."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can change shift times."))
        case .failure(.invalid): problem = .refused(String(localized: "Check the hours, people and days, then try again."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be saved twice."))
        }
    }
}
