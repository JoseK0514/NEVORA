import SwiftUI
import NevoraEmployeeKit

/// Open shifts (Codex contract "Open shifts on iPhone", Dec 8, 2026). The Owner posts a shift no one has and sees who took
/// each one; a claim the company's rules hold waits for the Owner, who confirms it by publishing that week, here in the
/// app. An Employee sees the shifts they can work and claims one. Every rule stays on the server.

// MARK: - Shared words

enum OpenShiftWords {
    /// "Fri, Dec 12 · 2:00 PM – 8:00 PM", unbroken inside the day and the times.
    static func when(_ shift: OpenShift) -> String {
        "\(Format.unbroken(Format.longDay(shift.date))) · \(Format.shiftRange(shift.startTime, shift.endTime))"
    }

    static func place(_ shift: OpenShift) -> String { Dotted.join([shift.positionName, shift.locationName]) }

    /// The Employee rows lead with the hours, like Schedule and the swap sheet, and put the day with the place beneath:
    /// "Wednesday, Dec 16 · 9:00 AM – 3:00 PM" as one title broke after its dot on a phone.
    static func hours(_ shift: OpenShift) -> String { Format.shiftRange(shift.startTime, shift.endTime) }
    static func dayAndPlace(_ shift: OpenShift) -> String {
        Dotted.join([Format.unbroken(Format.longDay(shift.date)), shift.positionName, shift.locationName])
    }

    static func outcome(_ outcome: OpenShiftOutcome, owner: Bool) -> Outcome {
        switch outcome {
        case .posted: .done(String(localized: "Open shift posted. People who can work it can claim it now."))
        case .withdrawn: .done(String(localized: "Shift withdrawn. No one can claim it now."))
        case .claimed(.published): .done(String(localized: "Shift claimed. It’s on your schedule."))
        case .claimed(.pending): .done(String(localized: "Shift reserved. The owner confirms it when they publish the schedule."))
        case .claimed(.draft): .done(String(localized: "Shift claimed. It shows on your schedule once the week is published."))
        case .filled: .problem(.refused(String(localized: "Someone already took this shift.")))
        case .expired: .problem(.refused(String(localized: "This shift has already started.")))
        case .gone: .problem(.refused(String(localized: "The owner withdrew this shift.")))
        case .conflict: .problem(.refused(String(localized: "This shift or the schedule changed. The list is up to date now.")))
        case .ineligible(let reason): .problem(.refused(ineligible(reason, owner: owner)))
        case .unknown: .problem(.unconfirmed(String(localized: "NEVORA couldn’t confirm this. Trying again is safe: it never happens twice.")))
        }
    }

    static func ineligible(_ reason: String, owner: Bool) -> String {
        switch reason {
        case "SHIFT_OVERLAP": String(localized: "You already have a shift at that time.")
        case "PUBLICATION_REVIEW_REQUIRED":
            owner ? String(localized: "Publish this location’s week first. Then you can post this shift.")
                  : String(localized: "The owner needs to publish this location’s schedule before you can claim this shift.")
        case "POSTING_TIME_CHANGED": String(localized: "This shift’s time changed. Check it, then try again.")
        case "SCHEDULE_ARCHIVED": String(localized: "This week’s schedule is archived.")
        default: owner ? ShiftWords.reason(reason) : String(localized: "The schedule changed, so you can’t claim this shift now.")
        }
    }

    static func failure(_ error: APIError, owner: Bool) -> Outcome {
        switch error {
        case .denied: .problem(.refused(owner ? String(localized: "Open shifts are turned off.") : String(localized: "You can’t claim this shift.")))
        case .notFound: .problem(.refused(String(localized: "This shift isn’t available anymore.")))
        default: .problem(ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was sent.")))
        }
    }
}

/// The screen's last result: the green line with a tick, or the problem with its mark.
private struct OpenShiftResult: View {
    let outcome: Outcome
    var body: some View {
        switch outcome {
        case .done(let text): StatePanel(tone: .success, icon: "checkCircle", title: Text(verbatim: text))
        case .problem(let problem): ProblemNote(problem: problem)
        }
    }
}

// MARK: - The way in, on Schedule

/// One row on Schedule: "Open shifts", what's waiting, and the way to the list. Hidden while open shifts are off.
struct OpenShiftsEntry<Destination: View>: View {
    let store: OpenShiftsStore
    /// Only the page on screen carries the identifier, so UI tests find exactly one.
    var identifier = "openShifts.entry"
    @ViewBuilder var destination: () -> Destination

    var body: some View {
        // An Employee sees the row only when there's something to claim or waiting; the Owner always has a way to post.
        if let board = store.board.value, !store.off, store.owner || !board.open.isEmpty || !board.waiting.isEmpty {
            NavigationLink { destination() } label: {
                CardRow(leading: { RowGlyph(name: "pickUp", tone: board.waiting.isEmpty || !store.owner ? nil : .warning) },
                        title: Text("Open shifts"), detail: detail(board)) {
                    HStack(spacing: 10) {
                        if board.waiting.count + board.open.count > 0 { CountPill(count: board.waiting.count + board.open.count) }
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                }
            }
            .buttonStyle(RowPressStyle())
            .card(padding: 0)
            .accessibilityIdentifier(identifier)
        }
    }

    private func detail(_ board: OpenShiftBoard) -> Text {
        let waiting = board.waiting.count, open = board.open.count
        if store.owner {
            if waiting > 0 {
                let claims = waiting == 1 ? Text("1 claim to confirm") : Text("\(waiting) claims to confirm")
                return claims.foregroundStyle(NV.Color.ink2) + (open > 0 ? Text(verbatim: " · ") + Text("\(open) posted") : Text(verbatim: ""))
            }
            return open == 0 ? Text("Post a shift no one has") : open == 1 ? Text("1 posted, no one has it yet") : Text("\(open) posted, no one has them yet")
        }
        let parts: [Text] = [open == 0 ? nil : open == 1 ? Text("1 you can claim") : Text("\(open) you can claim"),
                             waiting == 0 ? nil : Text("\(waiting) waiting for the owner")].compactMap { $0 }
        guard let first = parts.first else { return Text("None right now") }
        return parts.dropFirst().reduce(first) { $0 + Text(verbatim: " · ") + $1 }
    }
}

// MARK: - Owner

struct OwnerOpenShiftsView: View {
    let store: OpenShiftsStore
    let schedule: OwnerScheduleStore
    @Environment(AppModel.self) private var app
    @State private var posting = false
    @State private var reviewing: ReviewWeek?
    @State private var withdrawing: OpenShift?
    @State private var confirmingWithdraw = false
    @State private var outcome: Outcome?
    @State private var settledShown = 5

    struct ReviewWeek: Identifiable { let weekStart: String; var id: String { weekStart } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let board = store.board.value {
                    if let error = store.board.error {
                        StaleNote(error: error, stale: Text("Open shifts didn’t refresh.")) { await store.load() }
                    }
                    if let outcome { OpenShiftResult(outcome: outcome).dropIn().accessibilityIdentifier("openShifts.outcome") }
                    if store.off {
                        StatePanel(tone: .info, icon: "prohibit", title: Text("Open shifts are turned off"),
                                   message: Text("Turn on Shift swaps and cover on the web, in Settings, to post shifts here."))
                            .accessibilityIdentifier("openShifts.off")
                    } else {
                        if !board.waiting.isEmpty { waitingCard(board).arrive(0).transition(.inPlace) }
                        postAction(board).arrive(1).transition(.inPlace)
                        if board.shifts.isEmpty {
                            Moment(art: .noOpenShifts, title: Text("No open shifts"),
                                   message: Text("Post a shift no one has. People who can work it claim it, and you see who took it."))
                                .padding(.top, 12)
                                .accessibilityIdentifier("openShifts.empty")
                        } else {
                            if !board.open.isEmpty { openCard(board).arrive(2).transition(.inPlace) }
                            if !board.settled.isEmpty { settledCard(board).arrive(3).transition(.inPlace) }
                        }
                    }
                } else if let error = store.board.error {
                    LoadProblem(error: error, failed: Text("Open shifts didn’t load.")) { await store.load() }
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Open shifts"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.board.value)
        .motion(Motion.arrive, value: outcome)
        .feedback(.done, trigger: outcome) { _, new in if case .done = new { true } else { false } }
        .problemFeedback(problem)
        .task { await store.load() }
        .sheet(isPresented: $posting) {
            if let board = store.board.value {
                PostOpenShiftSheet(board: board, today: today, store: store) { outcome = $0 }
            }
        }
        .sheet(item: $reviewing, onDismiss: { Task { await store.load() } }) { week in
            PublishReviewSheet(weekStart: week.weekStart, store: schedule) { outcome = $0 }
        }
        .confirmation(Text("Withdraw this shift?"), isPresented: $confirmingWithdraw) {
            Button("Withdraw shift", role: .destructive) { if let shift = withdrawing { Task { await withdraw(shift) } } }
            Button("Keep it posted", role: .cancel) { withdrawing = nil }
        } message: {
            if let shift = withdrawing { Text("\(OpenShiftWords.when(shift)). No one can claim it after this.") }
        }
        .accessibilityIdentifier("owner.openShifts")
    }

    private var problem: Problem? { if case .problem(let problem) = outcome { problem } else { nil } }

    /// Today in the company's zone, from the Schedule's current week when it has one.
    private var today: String {
        schedule.currentWeek.flatMap { schedule.week($0).value?.today } ?? Format.today(in: app.owner?.profile.timeZone ?? TimeZone.current.identifier)
    }

    // MARK: Waiting for the Owner

    private func waitingCard(_ board: OpenShiftBoard) -> some View {
        let weeks = Array(Set(board.waiting.compactMap(\.weekStart))).sorted()
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Waiting for you"), stacksTrailing: true) { CountPill(count: board.waiting.count) }
            Text("They claimed these shifts. Publishing the week confirms them and puts each shift on their schedule.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            ForEach(board.waiting) { shift in
                RowDivider()
                CardRow(leading: { person(shift.claimant) },
                        title: Text(verbatim: shift.claimant?.name ?? String(localized: "Someone")),
                        detail: Text(verbatim: OpenShiftWords.when(shift)) + Text(verbatim: "\n" + OpenShiftWords.place(shift))) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("openShifts.waiting.\(shift.id)")
            }
            VStack(spacing: 10) {
                ForEach(weeks, id: \.self) { week in
                    Button { Task { await review(week) } } label: {
                        Text(weeks.count == 1 ? String(localized: "Review and publish")
                                              : String(localized: "Review week of \(Format.weekRange(week))"))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(schedule.writing != nil)
                    .accessibilityIdentifier("openShifts.review.\(week)")
                    .transition(.inPlace)
                }
            }
            .padding(.horizontal, NV.Space.inset).padding(.top, 6).padding(.bottom, 16)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("openShifts.waiting")
    }

    private func review(_ week: String) async {
        outcome = nil
        if schedule.week(week).value == nil { await schedule.load(week) }
        reviewing = ReviewWeek(weekStart: week)
    }

    @ViewBuilder private func person(_ claimant: OpenShift.Claimant?) -> some View {
        if let claimant {
            let parts = claimant.name.split(separator: " ", maxSplits: 1).map(String.init)
            Initials(first: parts.first ?? "", last: parts.dropFirst().first ?? "")
        } else {
            RowGlyph(name: "profile")
        }
    }

    // MARK: Post

    @ViewBuilder private func postAction(_ board: OpenShiftBoard) -> some View {
        if board.locations.isEmpty {
            NoLocationNote(text: Text("Add a location before posting a shift."), identifier: "openShifts.addLocation") { await store.load() }
                .padding(.horizontal, 4)
        } else if board.positions.isEmpty {
            Notice(tone: .info, icon: "position", text: Text("Add a position on the web before posting a shift. A posted shift needs one."))
                .padding(.horizontal, 4)
        } else {
            Button { outcome = nil; posting = true } label: { HStack(spacing: 8) { Icon("plus", size: 18); Text("Post a shift") } }
                .buttonStyle(board.waiting.isEmpty ? AnyButtonStyle(PrimaryButtonStyle()) : AnyButtonStyle(SecondaryButtonStyle()))
                .disabled(store.writing != nil)
                .accessibilityIdentifier("openShifts.post")
        }
    }

    // MARK: Posted and earlier

    private func openCard(_ board: OpenShiftBoard) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Posted"), stacksTrailing: true) { CountPill(count: board.open.count) }
            ForEach(Array(board.open.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                CardRow(leading: { RowGlyph(name: "pickUp") }, title: Text(verbatim: OpenShiftWords.when(shift)),
                        detail: Text(verbatim: OpenShiftWords.place(shift)) + Text(verbatim: "\n") + Text("No one has claimed it"),
                        stacksTrailing: true) {
                    Button { withdrawing = shift; confirmingWithdraw = true } label: {
                        ZStack {
                            Text("Withdraw").opacity(store.writing == shift.id ? 0 : 1)
                            if store.writing == shift.id { ProgressView().controlSize(.small).tint(NV.Color.ink) }
                        }
                    }
                    .buttonStyle(SurfaceButtonStyle(compact: true))
                    .disabled(store.writing != nil)
                    .accessibilityLabel(Text("Withdraw \(shift.positionName) shift, \(OpenShiftWords.when(shift))"))
                    .accessibilityIdentifier("openShifts.withdraw.\(shift.id)")
                }
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("openShifts.open.\(shift.id)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("openShifts.open")
    }

    private func settledCard(_ board: OpenShiftBoard) -> some View {
        let shown = Array(board.settled.prefix(settledShown))
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Earlier"))
            ForEach(Array(shown.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                CardRow(leading: { settledMark(shift) }, title: Text(verbatim: OpenShiftWords.when(shift)),
                        detail: Text(verbatim: OpenShiftWords.place(shift)) + Text(verbatim: "\n") + settledWord(shift)) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("openShifts.settled.\(shift.id)")
            }
            if board.settled.count > shown.count {
                RowDivider()
                Button { withMotion(Motion.arrive) { settledShown += 10 } } label: {
                    Text("Show more").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("openShifts.more")
                .transition(.inPlace)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("openShifts.settled")
    }

    @ViewBuilder private func settledMark(_ shift: OpenShift) -> some View {
        if shift.isTaken, let claimant = shift.claimant { person(claimant) } else { RowGlyph(name: shift.isTaken ? "checkCircle" : "prohibit") }
    }

    private func settledWord(_ shift: OpenShift) -> Text {
        switch shift.state {
        case .filled: shift.claimant.map { Text("Taken by \($0.name)") } ?? Text("Taken")
        case .withdrawn: Text("You withdrew it")
        case .expired: Text("Started with no one")
        case .open, .unknown: Text("No longer open")
        }
    }

    private func withdraw(_ shift: OpenShift) async {
        outcome = nil
        withdrawing = nil
        switch await store.withdraw(shift) {
        case .success(let result): outcome = OpenShiftWords.outcome(result, owner: true)
        case .failure(let error): outcome = OpenShiftWords.failure(error, owner: true)
        }
        if let outcome, case .done(let text) = outcome { UIAccessibility.post(notification: .announcement, argument: text) }
    }
}

/// Post an open shift: where, which position, the day and the times. The posting's ID is made when the sheet opens, so
/// sending again after a lost answer never posts it twice.
struct PostOpenShiftSheet: View {
    let board: OpenShiftBoard
    let today: String
    let store: OpenShiftsStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(AppModel.self) private var app
    @State private var draft = OpenShiftDraft()
    @State private var opened: OpenShiftDraft?
    @State private var discarding = false
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?

    private var dirty: Bool { phase == .idle && opened.map { $0 != draft } ?? false }

    var body: some View {
        SheetScaffold(title: Text("Post an open shift"), close: { if dirty { discarding = true } else { dismiss() } }) {
            Text("People who can work this position at this location see it on their Schedule and can claim it.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            fields
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("openShifts.sheet.problem") }
            VStack(spacing: 10) {
                Button { Task { await post() } } label: { CommandLabel(phase: phase) { Text("Post shift") } }
                    .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                    .disabled(!draft.isComplete || startPassed || phase != .idle)
                    .accessibilityIdentifier("openShifts.sheet.post")
                StillWorking(busy: phase == .busy)
            }
            .padding(.top, 4)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .discardGuard(dirty: dirty, busy: phase != .idle, asking: $discarding) { dismiss() }
        .onAppear {
            if draft.locationId.isEmpty, board.locations.count == 1 { draft.locationId = board.locations[0].id }
            if draft.positionId.isEmpty, board.positions.count == 1 { draft.positionId = board.positions[0].id }
            // After the default start has passed today, the form opens on tomorrow.
            if draft.date.isEmpty { draft.date = draft.startTime <= nowClock ? Self.iso(Self.nextDay(today)) : today }
            // What the sheet fills in itself isn't a change to ask about.
            if opened == nil { opened = draft }
        }
    }

    /// The time now in the company's zone, "14:05".
    private var nowClock: String {
        let f = DateFormatter()
        f.timeZone = TimeZone(identifier: app.owner?.profile.timeZone ?? "") ?? .current
        f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "HH:mm"
        return f.string(from: .now)
    }

    /// A shift posted for today has to start later than now: no one can claim a shift that has begun.
    private var startPassed: Bool { draft.date == today && draft.startTime <= nowClock }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 0) {
            if board.locations.count > 1 {
                menuField("Location", value: board.locations.first { $0.id == draft.locationId }?.name, placeholder: "Choose a location",
                          id: "openShifts.sheet.location") {
                    Picker(selection: $draft.locationId) {
                        ForEach(board.locations) { Text(verbatim: $0.name).tag($0.id) }
                    } label: { EmptyView() }
                }
            } else if let only = board.locations.first {
                fixedField("Location", value: only.name)
            }
            RowDivider()
            menuField("Position", value: board.positions.first { $0.id == draft.positionId }?.name, placeholder: "Choose a position",
                      id: "openShifts.sheet.position") {
                Picker(selection: $draft.positionId) {
                    ForEach(board.positions) { Text(verbatim: $0.name).tag($0.id) }
                } label: { EmptyView() }
            }
            RowDivider()
            dayField
            RowDivider()
            timeRow
        }
        .card(padding: 0)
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

    /// The business day, picked on a calendar read in UTC so the day never shifts with the phone's zone.
    private var dayField: some View {
        let first = Self.day(today) ?? .now
        let range = first...(Calendar.utc.date(byAdding: .day, value: 365, to: first) ?? first)
        let picked = Binding(get: { Self.day(draft.date) ?? first }, set: { draft.date = Self.iso($0) })
        return Group {
            if typeSize.isAccessibilitySize {
                // At the largest sizes the label sits above the date, so neither one is squeezed.
                VStack(alignment: .leading, spacing: 4) {
                    Text("Day").font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    DatePicker(selection: picked, in: range, displayedComponents: .date) { Text("Day") }
                        .labelsHidden().accessibilityLabel(Text("Day")).accessibilityIdentifier("openShifts.sheet.day")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                DatePicker(selection: picked, in: range, displayedComponents: .date) {
                    Text("Day").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                }
                .accessibilityIdentifier("openShifts.sheet.day")
            }
        }
        .environment(\.timeZone, .gmt)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
    }

    /// Starts and Ends on rows of their own, label on the left and the time on the right, like Day above them and the
    /// Shift time sheet (Jose, Dec 10, 2026: side by side, the two pickers sat at uneven gaps and didn't line up).
    private var timeRow: some View {
        VStack(alignment: .leading, spacing: 0) {
            timePicker("Starts", \.startTime, id: "openShifts.sheet.start")
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 8).frame(minHeight: 60)
            RowDivider(inset: NV.Space.inset)
            VStack(alignment: .leading, spacing: 4) {
                timePicker("Ends", \.endTime, id: "openShifts.sheet.end")
                endNotes
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        }
    }

    @ViewBuilder private var endNotes: some View {
        let minutes = ShiftDraft.minutes(draft.startTime, draft.endTime)
        Group {
            if minutes > 0 && draft.endTime < draft.startTime && draft.endTime != "00:00" {
                Text("\(Format.hours(minutes: minutes))\u{00A0}h · ends the next day")
            } else {
                Text("\(Format.hours(minutes: minutes))\u{00A0}h")
            }
        }
        .font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
        if startPassed {
            Text("This start time has passed. Pick a later time or another day.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.amber).fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("openShifts.sheet.startPassed")
        }
    }

    @ViewBuilder
    private func timePicker(_ label: LocalizedStringKey, _ key: WritableKeyPath<OpenShiftDraft, String>, id: String) -> some View {
        let time = Binding(get: { Self.clock(draft[keyPath: key]) }, set: { draft[keyPath: key] = Self.hhmm($0) })
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 4) {
                Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                DatePicker(selection: time, displayedComponents: .hourAndMinute) { Text(label) }
                    .labelsHidden().environment(\.timeZone, .gmt)
                    .accessibilityLabel(Text(label)).accessibilityIdentifier(id)
            }
        } else {
            DatePicker(selection: time, displayedComponents: .hourAndMinute) {
                Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            }
            .environment(\.timeZone, .gmt)
            .accessibilityIdentifier(id)
        }
    }

    private static func clock(_ hhmm: String) -> Date {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        return Date(timeIntervalSince1970: TimeInterval(((parts.first ?? 0) * 60 + (parts.dropFirst().first ?? 0)) * 60))
    }

    private static func hhmm(_ date: Date) -> String {
        let minutes = ((Int(date.timeIntervalSince1970) / 60) % 1440 + 1440) % 1440
        return String(format: "%02d:%02d", minutes / 60, minutes % 60)
    }

    private static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian); f.timeZone = .gmt; f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        return f
    }()
    private static func day(_ iso: String) -> Date? { isoDay.date(from: iso) }
    private static func nextDay(_ iso: String) -> Date {
        let first = day(iso) ?? .now
        return Calendar.utc.date(byAdding: .day, value: 1, to: first) ?? first
    }
    private static func iso(_ date: Date) -> String { isoDay.string(from: date) }

    private func post() async {
        problem = nil
        phase = .busy
        switch await store.post(draft) {
        case .success(.posted):
            phase = .done
            try? await Task.sleep(for: .milliseconds(600))
            report(OpenShiftWords.outcome(.posted, owner: true))
            dismiss()
        case .success(let result):
            phase = .idle
            if case .problem(let found) = OpenShiftWords.outcome(result, owner: true) { problem = found }
        case .failure(let error):
            phase = .idle
            if case .problem(let found) = OpenShiftWords.failure(error, owner: true) { problem = found }
        }
    }
}

// MARK: - Employee

/// Every shift an Employee can take, in one list reached from Schedule and from Requests (usability pass, Dec 8, 2026):
/// shifts a teammate offered, and open shifts the owner posted, with claims waiting for the owner.
struct EmployeeOpenShiftsView: View {
    let store: OpenShiftsStore
    @Environment(ShiftChangeStore.self) private var shifts
    @State private var claiming: OpenShift?
    @State private var confirmingClaim = false
    @State private var outcome: Outcome?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                let offers = TeammatePickUps.offers(shifts.list.value)
                if store.board.value != nil, let error = store.board.error {
                    StaleNote(error: error, stale: Text("Open shifts didn’t refresh.")) { await store.load() }
                }
                if let outcome { OpenShiftResult(outcome: outcome).dropIn().accessibilityIdentifier("openShifts.outcome") }
                if !offers.isEmpty {
                    TeammatePickUps(offers: offers) { text in
                        outcome = .done(text)
                        UIAccessibility.post(notification: .announcement, argument: text)
                    }
                    .arrive(0).transition(.inPlace)
                }
                if let board = store.board.value {
                    if store.off {
                        if offers.isEmpty {
                            StatePanel(tone: .info, icon: "prohibit", title: Text("Open shifts are turned off"),
                                       message: Text("Your workplace doesn’t post open shifts right now."))
                                .accessibilityIdentifier("openShifts.off")
                        }
                    } else {
                        if !board.waiting.isEmpty { waitingCard(board).arrive(0).transition(.inPlace) }
                        if !board.open.isEmpty {
                            openCard(board).arrive(1).transition(.inPlace)
                        } else if offers.isEmpty {
                            Moment(art: .noOpenShifts, title: Text("No open shifts right now"),
                                   message: Text("When the owner posts a shift you can work, it shows here."))
                                .padding(.top, 12)
                                .accessibilityIdentifier("openShifts.empty")
                        }
                    }
                } else if let error = store.board.error {
                    LoadProblem(error: error, failed: Text("Open shifts didn’t load.")) { await store.load() }
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Shifts to pick up"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.board.value)
        .motion(Motion.arrive, value: shifts.list.value)
        .motion(Motion.arrive, value: outcome)
        .feedback(.done, trigger: outcome) { _, new in if case .done = new { true } else { false } }
        .problemFeedback(problem)
        .task { await load() }
        .confirmation(Text("Claim this shift?"), isPresented: $confirmingClaim) {
            Button("Claim shift") { if let shift = claiming { Task { await claim(shift) } } }
            Button("Not now", role: .cancel) { claiming = nil }
        } message: {
            if let shift = claiming { Text(verbatim: "\(OpenShiftWords.when(shift))\n\(OpenShiftWords.place(shift))") }
        }
        .accessibilityIdentifier("employee.openShifts")
    }

    private var problem: Problem? { if case .problem(let problem) = outcome { problem } else { nil } }

    private func load() async {
        async let board: Void = store.load()
        async let offers: Void = shifts.load()
        _ = await (board, offers)
    }

    private func waitingCard(_ board: OpenShiftBoard) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Waiting for the owner"), stacksTrailing: true) { CountPill(count: board.waiting.count) }
            Text("You claimed these. They go on your schedule once the owner confirms them.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            ForEach(Array(board.waiting.enumerated()), id: \.element.id) { index, shift in
                RowDivider(inset: index == 0 ? NV.Space.inset : NV.Space.inset + 48)
                CardRow(leading: { RowGlyph(name: "hourglass", tone: .warning) }, title: Text(verbatim: OpenShiftWords.hours(shift)),
                        detail: Text(verbatim: OpenShiftWords.dayAndPlace(shift))) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("openShifts.waiting.\(shift.id)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("openShifts.waiting")
    }

    private func openCard(_ board: OpenShiftBoard) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("You can claim"), stacksTrailing: true) { CountPill(count: board.open.count) }
            ForEach(Array(board.open.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                CardRow(leading: { RowGlyph(name: "pickUp") }, title: Text(verbatim: OpenShiftWords.hours(shift)),
                        detail: Text(verbatim: OpenShiftWords.dayAndPlace(shift)), stacksTrailing: true) {
                    Button { outcome = nil; claiming = shift; confirmingClaim = true } label: {
                        CommandLabel(phase: store.writing == shift.id ? .busy : .idle, tint: NV.Color.teal) { Text("Claim") }
                    }
                    .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
                    .disabled(store.writing != nil)
                    .accessibilityLabel(Text("Claim \(shift.positionName) shift, \(OpenShiftWords.when(shift))"))
                    .accessibilityIdentifier("openShifts.claim.\(shift.id)")
                }
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("openShifts.open.\(shift.id)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("openShifts.open")
    }

    private func claim(_ shift: OpenShift) async {
        claiming = nil
        switch await store.claim(shift) {
        case .success(let result): outcome = OpenShiftWords.outcome(result, owner: false)
        case .failure(let error): outcome = OpenShiftWords.failure(error, owner: false)
        }
        if let outcome, case .done(let text) = outcome { UIAccessibility.post(notification: .announcement, argument: text) }
    }
}

// MARK: - Shifts to pick up, the way in (Employee)

/// One row on Schedule and on Requests: "Shifts to pick up", what's there, and the way to the one list. Hidden when there's
/// nothing to pick up, claim or wait for.
struct PickUpEntry: View {
    let store: OpenShiftsStore
    /// Only the page on screen carries the identifier, so UI tests find exactly one.
    var identifier = "openShifts.entry"
    @Environment(ShiftChangeStore.self) private var shifts

    var body: some View {
        let board = store.off ? nil : store.board.value
        let open = board?.open.count ?? 0, waiting = board?.waiting.count ?? 0
        let offers = TeammatePickUps.offers(shifts.list.value).count
        if open + waiting + offers > 0 {
            NavigationLink { EmployeeOpenShiftsView(store: store) } label: {
                CardRow(leading: { RowGlyph(name: "pickUp") }, title: Text("Shifts to pick up"),
                        detail: detail(open: open, offers: offers, waiting: waiting)) {
                    HStack(spacing: 10) {
                        CountPill(count: open + offers + waiting)
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                }
            }
            .buttonStyle(RowPressStyle())
            .card(padding: 0)
            .accessibilityIdentifier(identifier)
        }
    }

    private func detail(open: Int, offers: Int, waiting: Int) -> Text {
        let parts: [Text] = [open == 0 ? nil : open == 1 ? Text("1 you can claim") : Text("\(open) you can claim"),
                             offers == 0 ? nil : offers == 1 ? Text("1 from a teammate") : Text("\(offers) from teammates"),
                             waiting == 0 ? nil : Text("\(waiting) waiting for the owner")].compactMap { $0 }
        guard let first = parts.first else { return Text("None right now") }
        return parts.dropFirst().reduce(first) { $0 + Text(verbatim: " · ") + $1 }
    }
}

/// Shifts a teammate offered that the server says this person can see. The whole row opens the pick-up question (no pill
/// on each row, Jose, Dec 7, 2026); a row the server won't let them take says why and opens nothing. Moved here from
/// Requests so every shift to pick up sits in one list.
struct TeammatePickUps: View {
    let offers: [PickUpShift]
    let done: (String) -> Void
    @Environment(ShiftChangeStore.self) private var shifts
    @State private var pickingUp: PickUpShift?
    @State private var problem: String?

    static func offers(_ changes: ShiftChanges?) -> [PickUpShift] {
        guard let changes, changes.enabled else { return [] }
        return changes.pickUp
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("From teammates"), stacksTrailing: true) { CountPill(count: offers.count) }
            ForEach(Array(offers.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.rowText) }
                let busy = shifts.working.contains(shift.id)
                let row = CardRow(leading: { DateKey(iso: shift.date) }, title: Text(verbatim: Format.shiftRange(shift.startTime, shift.endTime)),
                                  detail: Text(verbatim: shift.eligible ? Dotted.join([shift.position, shift.location]) : (shift.notice ?? shift.location)), trailing: {
                    if busy { ProgressView().controlSize(.small).tint(NV.Color.grey).transition(.opacity) }
                    else if shift.eligible { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
                })
                if shift.eligible {
                    Button { problem = nil; pickingUp = shift } label: { row.animation(.easeOut(duration: 0.15), value: busy) }
                        .buttonStyle(RowPressStyle())
                        .disabled(busy)
                        .accessibilityHint(Text("Asks before you pick it up"))
                        .accessibilityIdentifier("pickUp.teammate.\(index)")
                        .transition(.inPlace)
                } else {
                    row.accessibilityElement(children: .combine)
                        .transition(.inPlace)
                }
            }
            if let problem { InsetNote(icon: "warning", tone: .warning, title: Text(verbatim: problem)).padding(.horizontal, 12).padding(.bottom, 12).dropIn() }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("pickUp.teammates")
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .feedback(.threshold, trigger: pickingUp) { _, now in now != nil }
        .confirmation(Text("Pick up this shift?"), isPresented: Binding(get: { pickingUp != nil }, set: { if !$0 { pickingUp = nil } })) {
            if let shift = pickingUp {
                Button("Pick up") { Task { await pickUp(shift) } }
                Button("Not now", role: .cancel) {}
            }
        } message: {
            if let shift = pickingUp { Text(verbatim: Dotted.join([Format.longDay(shift.date), Format.shiftRange(shift.startTime, shift.endTime), shift.location])) }
        }
    }

    private func pickUp(_ shift: PickUpShift) async {
        switch await shifts.send(.respond("ACCEPT", requestId: shift.id, revision: shift.revision), key: shift.id) {
        case .success(.done): done(String(localized: "Picked up. Your manager will confirm it."))
        case .success(.changed): problem = String(localized: "This shift changed or was taken. The list is up to date now.")
        case .success(.refused(let code)): problem = ShiftChangeText.refusal(code)
        case .failure(.offline): problem = String(localized: "You’re offline. Nothing was sent.")
        default: problem = String(localized: "We couldn’t confirm it. Try again. It won’t go through twice.")
        }
    }
}
