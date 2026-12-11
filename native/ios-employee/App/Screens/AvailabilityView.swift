import SwiftUI
import NevoraEmployeeKit

/// Availability: when you can work, for one week or your usual week. Monday first, one shared card with a row per day, each day with any
/// number of periods. Rows grow with the text instead of cropping (iPhone finding), and the save bar stays reachable.
/// The server keeps the deadline, the lock and the basis check.
struct AvailabilityView: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let store: AvailabilityStore
    @State private var mode: Mode = .week
    @State private var week: String?
    @State private var draft: [AvailabilityWindow] = []
    @State private var loadedBasis: String?
    /// Which week (or "normal") the draft holds. The week label and save target change at once on a week change, so the
    /// editor and Save show only while the draft is that week's: one week's hours never save into another
    /// (Codex inspection, Dec 10).
    @State private var draftFor: String?
    @State private var phase: CommandPhase = .idle
    @State private var message: (tone: Tone, text: LocalizedStringKey)?
    @State private var confirmEmpty = false
    @State private var saves = 0

    enum Mode: Hashable { case week, usual }

    private var selection: String? { mode == .usual ? "normal" : week }
    private var read: Availability? { selection.flatMap { store.read($0).value } }
    /// The selected week's hours, only once the draft holds them.
    private var shown: Availability? { draftFor == selection ? read : nil }
    private var locked: Bool { read?.locked ?? true }
    private var changed: Bool { read.map { !AvailabilityRules.same($0.windows, draft) } ?? false }
    /// A week still "Not submitted" can be submitted as it stands, even when its hours match the usual week.
    private var canSubmitAsIs: Bool { mode == .week && shown.map { !$0.submitted && !$0.locked } == true }
    private var problem: AvailabilityProblem? { AvailabilityRules.problem(draft) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                // NEVORA's own switch, in Inter, that stacks at accessibility sizes (defect E-24).
                QuietSegments(selection: modeChoice, options: [(.week, "One week"), (.usual, "Usual week")], label: "Which hours")
                    .accessibilityIdentifier("availability.mode")

                // The week bar and the status line go at once and the new ones fade in (the app's in-place rule), so
                // "Dec 14 – 20" never shows through the usual-week note while the rows move up.
                if mode == .week, let week { weekBar(week).transition(.inPlace) }
                if let read = shown {
                    status(read).id(mode).transition(.inPlace)
                    if let message { Notice(tone: message.tone, text: Text(message.text)).dropIn() }
                    // One card for the week, a hairline between days, like a settings list: seven separate cards read
                    // as seven unrelated things. Each selection has its own card, which fades in whole at its final
                    // size: swapped inside one card, each day's time boxes dropped in or folded away while the card
                    // resized, and the switch jumped (Jose, Dec 10, 2026).
                    CardGroup(dividerInset: NV.Space.inset) {
                        ForEach([1, 2, 3, 4, 5, 6, 0], id: \.self) { day in
                            DayHours(day: day, windows: binding(day), locked: locked, problem: problem)
                        }
                    }
                    .id(draftFor)
                    .transition(.inPlace)
                    .arrive()
                // One week can't be picked until the usual week has been read (it names next week): if that read
                // failed, its error shows here, with Try again, instead of a skeleton that never ends.
                } else if let error = store.read(selection ?? "normal").error {
                    ScheduleProblem(error: error, failed: Text("Your availability didn’t load.")) { await load() }
                } else {
                    RowsSkeleton()
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Availability"))
        .navigationBarTitleDisplayMode(typeSize.isAccessibilitySize ? .inline : .large) // A large title truncates there.
        .toolbar(.visible, for: .navigationBar)
        .safeAreaInset(edge: .bottom) { if shown != nil && !locked { saveBar.background(.regularMaterial) } }
        .refreshable { await Task { await load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .feedback(.done, trigger: saves)
        .confirmation("Unavailable all week?", isPresented: $confirmEmpty) {
            Button("Save as unavailable", role: .destructive) { Task { await save(confirmEmpty: true) } }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Your manager sees that you can’t work any day this week.") }
        .task {
            if let asked = store.requestedWeek { store.requestedWeek = nil; mode = .week; week = asked }
            else if store.showingUsual { mode = .usual }
            if week == nil { week = store.read("normal").value?.nextWeek }
            await load()
        }
        // The switch and the week arrows swap the draft in the same tap (modeChoice, go(to:)); this catches any other
        // week change, such as a reminder opening a week.
        .onChange(of: selection) { _, _ in if draftFor != selection { swap() }; Task { await load() } }
        // Leaving with Back keeps unsaved edits; opening Availability again brings them back. Each edit is kept as it's
        // made, so closing the app or a restart doesn't lose it either (Codex review, Dec 11, 2026).
        .onDisappear { hold() }
        .onChange(of: draft) { _, _ in hold() }
    }

    /// One week / Usual week. The other selection's saved hours go into the draft in the same update as the switch, so
    /// they move with the switch's animation. Swapped later, in onChange, the hours and status snapped into place while
    /// the week bar was still fading, and the words overlapped (Jose, Dec 10, 2026: the switch felt buggy; seen on a
    /// screen recording). Only a selection never read yet shows the loading rows.
    private var modeChoice: Binding<Mode> {
        Binding(get: { mode }, set: { new in
            guard new != mode else { return }
            hold()
            mode = new
            store.showingUsual = new == .usual
            swap()
        })
    }

    private func go(to start: String?) {
        guard let start else { return }
        hold()
        week = start
        swap()
    }

    private func binding(_ day: Int) -> Binding<[AvailabilityWindow]> {
        Binding(get: { draft.filter { $0.dayOfWeek == day } },
                set: { new in draft = (draft.filter { $0.dayOfWeek != day } + new).sorted { ($0.dayOfWeek, $0.startTime) < ($1.dayOfWeek, $1.startTime) } })
    }

    private func load() async {
        // A refresh clears earlier results, but not the note that edits from an earlier visit aren't saved yet.
        if case .info? = message?.tone {} else { message = nil }
        if selection == nil {
            // One week needs the usual week first (it says which week is next).
            await store.load("normal")
            if week == nil { week = store.read("normal").value?.nextWeek }
            return // Picking the week loads it (onChange of selection).
        }
        guard let selection else { return }
        await store.load(selection)
        adopt()
    }

    /// Takes the server's hours into the draft, unless the person is part-way through editing the same read. On opening
    /// the screen, edits kept from an earlier visit come back first.
    private func adopt() {
        guard let read else { return }
        if draftFor != selection, let selection, store.drafts[selection] != nil { takeCached(); return }
        if draftFor != selection || loadedBasis != read.basis || !changed { draft = read.windows; loadedBasis = read.basis; draftFor = selection }
    }

    /// The selection's hours go in without animating: the new card fades in whole (see the CardGroup above), so the day
    /// rows don't grow or fold one by one inside the switch's animation.
    private func swap() {
        var quiet = Transaction(); quiet.disablesAnimations = true
        withTransaction(quiet) { takeCached() }
    }

    /// Keeps the selection's unsaved edits before the switch moves away from it.
    private func hold() {
        guard let selection, draftFor == selection else { return }
        store.drafts[selection] = changed ? AvailabilityDraft(windows: draft, basis: loadedBasis) : nil
    }

    /// On a switch, the selection's unsaved edits come back as they were left; otherwise its saved hours replace the draft
    /// at once, or the editor waits for them. Edits made against hours that changed elsewhere since are not brought back
    /// over the newer hours: the person is told and sees the current ones.
    private func takeCached() {
        message = nil
        guard let read else { draftFor = nil; return }
        if let selection, let kept = store.drafts[selection] {
            if kept.basis == read.basis {
                draft = kept.windows; loadedBasis = kept.basis; draftFor = selection
                if changed { message = (.info, "Your changes aren’t saved yet.") }
                return
            }
            store.drafts[selection] = nil
            message = (.warning, "Your saved hours changed somewhere else. Check them and save again.")
        }
        draft = read.windows; loadedBasis = read.basis; draftFor = selection
    }

    private func weekBar(_ start: String) -> some View {
        HStack {
            Button { go(to: CalendarMath.addWeeks(-1, to: start)) } label: { Icon("caretLeft", size: 16).frame(width: NV.target, height: NV.target) }
                .accessibilityLabel(Text("Previous week")).accessibilityIdentifier("availability.previous")
            Spacer()
            Text(verbatim: Format.weekRange(start)).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink).monospacedDigit()
                .accessibilityAddTraits(.isHeader)
            Spacer()
            Button { go(to: CalendarMath.addWeeks(1, to: start)) } label: { Icon("caretRight", size: 16).frame(width: NV.target, height: NV.target) }
                .accessibilityLabel(Text("Next week")).accessibilityIdentifier("availability.next")
        }
        .foregroundStyle(NV.Color.ink2)
        .card(padding: 4)
    }

    @ViewBuilder private func status(_ read: Availability) -> some View {
        HStack(spacing: 8) {
            if mode == .usual {
                Text("Your usual hours apply to any week you don’t set separately.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            } else if read.locked {
                StatusChip(text: "Closed", tone: .stop)
                Text("This week can’t change now. Ask your manager.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            } else if read.submitted {
                StatusChip(text: "Submitted", tone: .done)
                if let due = read.deadline { Text("You can change it until \(Format.longDay(String(due.prefix(10)))).").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2) }
            } else if let due = read.deadline {
                StatusChip(text: "Not submitted", tone: .wait)
                Text("Due \(Format.longDay(String(due.prefix(10)))).").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("availability.status")
    }

    private var saveBar: some View {
        VStack(spacing: 6) {
            if let problem {
                Text(Self.problemText(problem)).font(NV.Font.meta).foregroundStyle(NV.Color.red).frame(maxWidth: .infinity, alignment: .leading)
                    .transition(.inPlace)
            }
            Button { if draft.isEmpty { confirmEmpty = true } else { Task { await save(confirmEmpty: false) } } } label: {
                CommandLabel(phase: phase) { Text("Save availability") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
            .disabled(!(changed || canSubmitAsIs) || problem != nil || phase != .idle || draftFor != selection)
            .accessibilityIdentifier("availability.save")
            StillWorking(busy: phase == .busy)
        }
        .padding(.horizontal, NV.Space.gutter + 4).padding(.top, 10).padding(.bottom, 6)
    }

    private func save(confirmEmpty: Bool) async {
        guard let selection, draftFor == selection else { return }
        withMotion(Motion.arrive) { phase = .busy }
        let result = await store.save(selection, windows: draft, confirmEmpty: confirmEmpty)
        switch result {
        case .success(.done):
            withMotion(Motion.arrive) { phase = .done }
            saves += 1
            message = (.success, "Saved. Your manager sees these hours.")
            store.drafts[selection] = nil
            if let read { draft = read.windows; loadedBasis = read.basis }
            try? await Task.sleep(for: .milliseconds(700))
        case .success(.changed):
            message = (.warning, "Your saved hours changed somewhere else. Check them and save again.")
            loadedBasis = nil
            adopt()
        case .success(.refused(let reason)):
            message = (.warning, reason == "locked" ? "This week closed before you saved. Ask your manager." : reason == "disabled" ? "Availability is turned off at your workplace." : "You can’t change these hours.")
        case .success(.unknown):
            message = (.warning, "NEVORA didn’t confirm the save yet. Pull to refresh before saving again.")
        case .failure(.offline):
            message = (.warning, "You’re offline. Nothing was saved.")
        case .failure:
            message = (.warning, "That didn’t save. Try again.")
        }
        withMotion(Motion.arrive) { phase = .idle }
    }

    static func problemText(_ p: AvailabilityProblem) -> LocalizedStringKey {
        switch p {
        case .endBeforeStart(let day): "\(Format.dayName(day)): each period needs to end after it starts."
        case .overlap(let day): "\(Format.dayName(day)): two periods overlap."
        }
    }
}

/// One day: available or not, and its periods. Times are wall-clock "HH:mm"; an end of midnight is stored as 24:00.
struct DayHours: View {
    let day: Int
    @Binding var windows: [AvailabilityWindow]
    let locked: Bool
    let problem: AvailabilityProblem?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Toggle(isOn: Binding(get: { !windows.isEmpty }, set: { on in
                withMotion(Motion.arrive) { windows = on ? [AvailabilityWindow(dayOfWeek: day, startTime: "09:00", endTime: "17:00")] : [] }
            })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: Format.dayName(day)).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text(windows.isEmpty ? "Not available" : "Available").font(NV.Font.meta).foregroundStyle(windows.isEmpty ? NV.Color.grey : NV.Color.green)
                }
            }
            .tint(NV.Color.teal)
            .disabled(locked)
            .accessibilityIdentifier("availability.day.\(day)")
            ForEach(windows.indices, id: \.self) { i in
                period(i).dropIn()
            }
            if !windows.isEmpty && !locked {
                Button {
                    let last = windows.last?.endTime ?? "09:00"
                    let start = last >= "23:00" ? "09:00" : last
                    withMotion(Motion.arrive) { windows.append(AvailabilityWindow(dayOfWeek: day, startTime: start, endTime: Self.later(start))) }
                } label: { HStack(spacing: 6) { Icon("plus", size: 14); Text("Add another period") } }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .frame(minHeight: NV.target)
                .accessibilityIdentifier("availability.add.\(day)")
                .transition(.inPlace)
            }
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        // The day with a problem tints pale red inside the shared card; the save bar says what is wrong.
        .background(hasProblem ? NV.Color.red50 : .clear)
        .motion(Motion.arrive, value: hasProblem)
        .rowCard()
    }

    private var hasProblem: Bool {
        switch problem {
        case .endBeforeStart(let d), .overlap(let d): d == day
        case nil: false
        }
    }

    /// From and To stack under large text instead of squeezing into one cropped line.
    private func period(_ i: Int) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { fields(i); Spacer(minLength: 0); remove(i) }
            VStack(alignment: .leading, spacing: 6) { fields(i); remove(i) }
        }
    }

    // A closed week is read-only: its times show but don't open a picker (Codex RC audit, Dec 10, 2026).
    @ViewBuilder private func fields(_ i: Int) -> some View {
        TimeField(label: "From", hhmm: Binding(get: { windows[i].startTime }, set: { windows[i].startTime = $0 }), end: false)
            .disabled(locked)
        TimeField(label: "To", hhmm: Binding(get: { windows[i].endTime }, set: { windows[i].endTime = $0 }), end: true)
            .disabled(locked)
    }

    private func remove(_ i: Int) -> some View {
        Button { withMotion(Motion.arrive) { _ = windows.remove(at: i) } } label: {
            Icon("trash", size: 15).foregroundStyle(NV.Color.grey).frame(width: NV.target, height: NV.target)
        }
        .accessibilityLabel(Text("Remove this period"))
        .disabled(locked)
        .opacity(locked ? 0 : 1)
    }

    static func later(_ hhmm: String) -> String {
        let h = Int(hhmm.prefix(2)) ?? 9
        return h + 4 >= 24 ? "24:00" : String(format: "%02d:%@", h + 4, String(hhmm.suffix(2)))
    }
}

/// A compact wall-clock picker over an "HH:mm" string. For an end time, midnight means the end of the day (24:00).
struct TimeField: View {
    let label: LocalizedStringKey
    @Binding var hhmm: String
    let end: Bool
    private static let utc = TimeZone(identifier: "UTC")!

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) { caption.fixedSize(); picker }
            VStack(alignment: .leading, spacing: 4) { caption; picker }
        }
    }

    private var caption: some View { Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey) }

    private var picker: some View {
        DatePicker(selection: date, displayedComponents: .hourAndMinute) { Text(label) }
            .labelsHidden()
            .environment(\.timeZone, Self.utc)
    }

    private var date: Binding<Date> {
        Binding(get: {
            let value = hhmm == "24:00" ? "00:00" : hhmm
            let h = Int(value.prefix(2)) ?? 0, m = Int(value.suffix(2)) ?? 0
            return Date(timeIntervalSince1970: TimeInterval(h * 3600 + m * 60))
        }, set: { d in
            let minutes = Int(d.timeIntervalSince1970.truncatingRemainder(dividingBy: 86400)) / 60
            let value = String(format: "%02d:%02d", minutes / 60, minutes % 60)
            hhmm = end && value == "00:00" ? "24:00" : value
        })
    }
}
