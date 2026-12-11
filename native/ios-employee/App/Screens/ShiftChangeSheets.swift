import SwiftUI
import NevoraEmployeeKit

/// What a person can do with one of their shifts: can't work or swap. Each step reads the server first, so the form only
/// offers what the rules allow now, and the request carries the exact terms that were on screen.
struct ShiftFlow: View {
    let shift: Shift
    var mode: String? = nil
    @Environment(ShiftChangeStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var step: Step = .menu
    @State private var loading: String?
    @State private var problem: String?

    /// A can't-work with no start is one made with no signal: it waits on the phone and the rules are read when it goes.
    enum Step: Equatable { case menu, callout(ShiftChangeStart?), swap(ShiftChangeStart), sent(LocalizedStringKey, LocalizedStringKey) }

    var body: some View {
        // The two forms carry their own sheet, so their Send button can sit pinned at the bottom edge.
        Group {
            switch step {
            case .callout(let start):
                CalloutForm(start: start, shift: shift, close: { dismiss() },
                            waiting: { step = .sent("Saved on this phone", "There’s no signal right now. It goes to your manager on its own when you’re back online.") }) {
                    step = .sent("Sent to your manager", "They’ll find cover or let you know.")
                }
            case .swap(let start):
                SwapForm(start: start, shift: shift, close: { dismiss() }) { person in step = .sent("Swap request sent", "\(person) will see it first, then your manager.") }
            default:
                SheetScaffold(title: title, close: { dismiss() }) {
                    summary
                    switch step {
                    case .sent(let title, let detail): SentPanel(title: title, detail: detail) { dismiss() }.stepIn()
                    default: menu.stepIn()
                    }
                    if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
                }
            }
        }
        .motion(Motion.arrive, value: step)
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .task { if let mode, step == .menu { await open(mode) } }
    }

    private var title: Text { Text(verbatim: Format.longDay(shift.date)) }

    private var summary: some View { ShiftSummaryCard(shift: shift) }

    private var menu: some View {
        VStack(spacing: 0) {
            actionRow("callout", icon: "cantWork", title: "Can’t work", detail: "Tell your manager you can’t make it")
            RowDivider(inset: NV.Space.inset + 48)
            actionRow("swap", icon: "swap", title: "Swap a shift", detail: "Trade this shift with a teammate")
        }
        .card(padding: 0)
    }

    private func actionRow(_ mode: String, icon: String, title: LocalizedStringKey, detail: LocalizedStringKey) -> some View {
        Button { Task { await open(mode) } } label: {
            // A bare glyph: a tinted circle only where the tone means something (RowGlyph).
            CardRow(leading: { RowGlyph(name: icon) }, title: Text(title), detail: Text(detail), trailing: {
                if loading == mode { ProgressView().controlSize(.small).tint(NV.Color.teal) }
                else { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
            })
        }
        .buttonStyle(RowPressStyle())
        .disabled(loading != nil)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("shift.\(mode)")
    }

    private func open(_ mode: String) async {
        problem = nil
        loading = mode
        defer { loading = nil }
        switch await store.start(shiftId: shift.id, mode: mode) {
        case .success(let start):
            if !start.enabled { problem = String(localized: "Shift changes are turned off at your workplace.") }
            else if !start.allowed || start.source == nil { problem = start.notice ?? String(localized: "This shift can’t be changed right now.") }
            else { step = mode == "callout" ? .callout(start) : .swap(start) }
        // With no signal a can't-work can still be written: it waits on the phone (P8). A swap needs the teammates' shifts.
        case .failure(.offline) where mode == "callout": step = .callout(nil)
        case .failure(.offline): problem = String(localized: "You’re offline. Try again when you’re back online.")
        case .failure: problem = String(localized: "This shift couldn’t be checked. Try again.")
        }
    }
}

/// Day, hours and place of a shift in one quiet card.
struct ShiftSummaryCard: View {
    let date: String
    let start: String
    let end: String
    let detail: String
    var body: some View {
        HStack(spacing: 14) {
            DateKey(iso: date)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Format.shiftRange(start, end)).font(NV.Font.inter(19, .bold, relativeTo: .title3)).foregroundStyle(NV.Color.ink).monospacedDigit()
                Text(verbatim: Dotted.join([Format.longDay(date), detail])).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            Spacer(minLength: 0)
        }
        .card(padding: 16)
        .accessibilityElement(children: .combine)
    }
}

extension ShiftSummaryCard {
    init(shift: Shift) {
        self.init(date: shift.date, start: shift.startTime, end: shift.endTime, detail: Dotted.join([shift.positionName, shift.locationName]))
    }
}

struct CalloutForm: View {
    /// Nil when there was no signal to read the shift's rules: Send saves it on the phone.
    let start: ShiftChangeStart?
    let shift: Shift
    let close: () -> Void
    /// Sent with no signal: it waits on the phone and goes out on its own.
    var waiting: () -> Void = {}
    let sent: () -> Void
    @Environment(ShiftChangeStore.self) private var store
    @State private var reason: CalloutReason?
    @State private var note = ""
    @State private var operationId = UUID()
    @State private var problem: String?
    @State private var refusals = 0

    var body: some View {
        let busy = store.working.contains(operationId.uuidString)
        SheetScaffold(title: Text("Can’t work"), close: close) {
        // First, above the shift, so it's seen before Send at the largest text sizes too (recheck N3).
        if start == nil {
            StatePanel(tone: .info, icon: "offline", title: Text("No signal right now"),
                       message: Text("You can still send it. It waits on this phone and goes to your manager on its own when you’re back online."))
                .accessibilityIdentifier("callout.noSignal")
        }
        ShiftSummaryCard(shift: shift)
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Why can’t you work?"))
            ForEach(Array(CalloutReason.allCases.enumerated()), id: \.element) { index, item in
                if index > 0 { RowDivider(inset: NV.Space.inset) }
                Button { reason = item; operationId = UUID() } label: {
                    HStack {
                        Text(label(item)).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        Spacer()
                        RadioMark(selected: reason == item)
                    }
                    .padding(.horizontal, NV.Space.inset).frame(minHeight: NV.touch).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityAddTraits(reason == item ? [.isSelected] : [])
                .accessibilityIdentifier("callout.reason.\(item.rawValue)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .feedback(.selection, trigger: reason)

        VStack(alignment: .leading, spacing: 6) {
            FieldHeader(title: Text("Details"), tag: Text(reason == .other ? "Required" : "Optional"), count: note.count, limit: 300)
            TextField(text: $note, axis: .vertical) { Text("Anything your manager should know") }
                .lineLimit(2...4).font(NV.Font.body).padding(14)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                .onChange(of: note) { _, _ in operationId = UUID() }
            // Who reads it, and that health details aren't needed: NEVORA keeps no more than the request needs (Dec 10,
            // 2026, with the Health entry in PrivacyInfo.xcprivacy).
            Text("Your manager sees this. You don’t need to share medical details.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("callout.privacy")
        }

        if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        } action: {
        Button { Task { await send() } } label: {
            CommandLabel(phase: busy ? .busy : .idle) { Text("Send to your manager") }
        }
        .buttonStyle(PrimaryButtonStyle(busy: busy))
        .disabled(busy)
        .accessibilityIdentifier("callout.send")
        .feedback(.refused, trigger: refusals)
        StillWorking(busy: busy)
        }
        // A swipe down doesn't drop words the person typed; Close still leaves on purpose (as Ask to change these times).
        .interactiveDismissDisabled(busy || !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    private func label(_ r: CalloutReason) -> LocalizedStringKey {
        switch r {
        case .illness: "Illness"
        case .familyEmergency: "Family emergency"
        case .transportation: "Transportation"
        case .school: "School conflict"
        case .personalEmergency: "Personal emergency"
        case .other: "Other"
        }
    }

    private func send() async {
        guard let reason else { return refuse(String(localized: "Choose a reason.")) }
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        if reason == .other && trimmed.count < 3 { return refuse(String(localized: "Add a few words about what happened.")) }
        if trimmed.count > 300 { return refuse(String(localized: "Keep the details to 300 characters.")) }
        problem = nil
        guard let source = start?.source else {
            if store.saveForLater(shift, reason: reason, note: note, operationId: operationId) { return waiting() }
            return refuse(String(localized: "You’re offline. Nothing was sent."))
        }
        let command = ShiftChangeCommand.callout(source, reason: reason, note: note, operationId: operationId)
        switch await store.send(command, key: operationId.uuidString, waitsFor: source) {
        case .success(.done): sent()
        case .success(.refused(let code)): refuse(ShiftChangeText.refusal(code))
        case .success(.changed): refuse(String(localized: "This shift changed. Close and open it again."))
        case .failure(.offline) where store.isWaiting(command): waiting()
        case .failure(.offline): refuse(String(localized: "You’re offline. Nothing was sent."))
        default: refuse(String(localized: "We couldn’t confirm it was sent. Send again: it won’t be sent twice."))
        }
    }

    private func refuse(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        refusals += 1
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

struct SwapForm: View {
    let start: ShiftChangeStart
    let shift: Shift
    let close: () -> Void
    let sent: (String) -> Void
    @Environment(ShiftChangeStore.self) private var store
    @State private var chosen: ReviewedShift?
    @State private var operationId = UUID()
    @State private var problem: String?
    @State private var refusals = 0

    /// The button's words: what to do next, then whom it asks (defect E-15).
    private var swapTitle: Text {
        guard let chosen else { return Text("Choose a shift") }
        if let person = chosen.person, !person.isEmpty { return Text("Ask \(person) to swap") }
        return Text("Ask for the swap")
    }

    var body: some View {
        let busy = store.working.contains(operationId.uuidString)
        SheetScaffold(title: Text("Swap shift"), close: close) {
        ShiftSummaryCard(shift: shift)
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Swap with"))
            if start.targets.isEmpty {
                Text("No teammate has a shift you can trade for right now.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 20)
            }
            ForEach(Array(start.targets.enumerated()), id: \.element.id) { index, target in
                if index > 0 { RowDivider(inset: NV.Space.rowText) }
                Button { chosen = target; operationId = UUID() } label: {
                    CardRow(leading: { DateKey(iso: target.date) }, title: Text(verbatim: target.person ?? ""),
                            detail: Text(verbatim: Dotted.join([Format.shiftRange(target.startTime, target.endTime), target.location])), trailing: {
                        RadioMark(selected: chosen == target)
                    })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(chosen == target ? [.isSelected] : [])
                .accessibilityIdentifier("swap.target.\(index)")
            }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
        .feedback(.selection, trigger: chosen)

        if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        } action: {
        if !start.targets.isEmpty {
            Button { Task { await send() } } label: {
                CommandLabel(phase: busy ? .busy : .idle) {
                    swapTitle.contentTransition(.interpolate).motion(Motion.settle, value: chosen)
                }
            }
            .buttonStyle(PrimaryButtonStyle(busy: busy))
            .disabled(busy || chosen == nil)
            .accessibilityIdentifier("swap.send")
            .feedback(.refused, trigger: refusals)
            StillWorking(busy: busy)
        }
        }
    }

    private func send() async {
        guard let chosen, let source = start.source else { return }
        problem = nil
        switch await store.send(.swap(source, with: chosen, operationId: operationId), key: operationId.uuidString) {
        case .success(.done): sent(chosen.person ?? "")
        case .success(.refused(let code)): refuse(ShiftChangeText.refusal(code))
        case .success(.changed): refuse(String(localized: "One of these shifts changed. Close and open it again."))
        case .failure(.offline): refuse(String(localized: "You’re offline. Nothing was sent."))
        default: refuse(String(localized: "We couldn’t confirm it was sent. Send again: it won’t be sent twice."))
        }
    }

    private func refuse(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        refusals += 1
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// The quiet success moment: a green check that settles in, what happens next, and Done.
struct SentPanel: View {
    let title: LocalizedStringKey
    let detail: LocalizedStringKey
    let done: () -> Void
    @State private var shown = false
    @State private var halo = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 12) {
            Icon("check", size: 28).foregroundStyle(.white)
                .frame(width: 64, height: 64).background(Circle().fill(NV.Color.greenFill))
                .background {
                    if !reduceMotion {
                        Circle().stroke(NV.Color.green.opacity(0.4), lineWidth: 2)
                            .scaleEffect(halo ? 1.7 : 1).opacity(halo ? 0 : 1)
                    }
                }
                .scaleEffect(shown || reduceMotion ? 1 : 0.6).opacity(shown ? 1 : 0)
            Text(title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
            Text(detail).font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
            Button("Done", action: done).buttonStyle(QuietButtonStyle()).padding(.top, 8).accessibilityIdentifier("sent.done")
        }
        .frame(maxWidth: .infinity)
        .card(padding: 24)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("shiftChange.sent")
        .feedback(.done, trigger: shown)
        .onAppear {
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .spring(response: 0.45, dampingFraction: 0.62)) { shown = true }
            if !reduceMotion { withAnimation(.easeOut(duration: 0.9).delay(0.18)) { halo = true } }
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Sent"))
        }
    }
}

/// One shift change request: what was offered and asked, where it stands, and what the server lets you do now.
struct ShiftChangeDetailSheet: View {
    let summary: ShiftChangeSummary
    @Environment(ShiftChangeStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var detail: Loadable<ShiftChangeDetail> = .idle
    @State private var problem: String?
    @State private var confirming: ShiftChangeDetail.Action?
    @State private var finished: String?
    @State private var confirmingKind: String?

    var body: some View {
        SheetScaffold(title: Text(ShiftChangeText.title(summary)), close: { dismiss() }) {
            HStack { ShiftChangeChip(status: summary.status); Spacer() }
            if let d = detail.value {
                if let offered = d.offered {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(summary.kind == "callout" ? "Shift" : summary.role == "recipient" ? "You’d take" : "You’d give").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                        ShiftSummaryCard(date: offered.date, start: offered.startTime, end: offered.endTime, detail: Dotted.join([offered.position, offered.location]))
                    }
                }
                if let requested = d.requested {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(summary.role == "recipient" ? "You’d give" : "You’d take").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                        ShiftSummaryCard(date: requested.date, start: requested.startTime, end: requested.endTime, detail: Dotted.join([requested.position, requested.location]))
                    }
                }
                if let note = d.notice ?? d.reason { InsetNote(icon: "info", title: Text(verbatim: note)).card(padding: 0) }
                if !d.history.isEmpty {
                    VStack(alignment: .leading, spacing: 0) {
                        CardHeader(title: Text("History"))
                        ForEach(Array(d.history.enumerated()), id: \.offset) { index, event in
                            if index > 0 { RowDivider(inset: NV.Space.inset) }
                            DetailRow(label: LocalizedStringKey(Format.instantDay(event.at, timeZone: d.timeZone)), value: Text(verbatim: event.label))
                        }
                        Spacer().frame(height: 4)
                    }
                    .card(padding: 0)
                }
                if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
                ForEach(d.actions.filter(\.allowed), id: \.kind) { action in
                    let busy = store.working.contains(summary.id)
                    let phase: CommandPhase = finished == action.kind ? .done : busy && confirmingKind == action.kind ? .busy : .idle
                    Button { confirming = action } label: {
                        CommandLabel(phase: phase, tint: action.kind == "ACCEPT" ? .white : NV.Color.red) { Text(ShiftChangeText.action(action.kind)) }
                    }
                    .buttonStyle(ActionStyle(kind: action.kind, busy: phase != .idle))
                    .disabled(busy || finished != nil)
                    .opacity(finished != nil && finished != action.kind ? 0.4 : 1)
                    .accessibilityIdentifier("shiftChange.\(action.kind)")
                }
            } else if detail.error != nil {
                StatePanel(tone: .warning, title: Text("This request didn’t load."), actionTitle: "Try again") { await load() }
            } else {
                ProgressView().tint(NV.Color.teal).frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task { await load() }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: finished)
        .feedback(.done, trigger: finished) { _, now in now != nil }
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .feedback(.threshold, trigger: confirming?.kind) { _, now in now != nil }
        .confirmation(Text(confirming.map { ShiftChangeText.action($0.kind) } ?? ""), isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } })) {
            if let action = confirming {
                Button(ShiftChangeText.action(action.kind), role: ["DECLINE", "CANCEL", "WITHDRAW", "CANCEL_CALLOUT"].contains(action.kind) ? .destructive : nil) { confirmingKind = action.kind; Task { await run(action) } }
                Button("Not now", role: .cancel) {}
            }
        } message: {
            if let notice = confirming?.notice { Text(verbatim: notice) }
        }
    }

    private func load() async {
        detail = .loading(previous: detail.value)
        switch await store.detail(summary.id) {
        case .success(let d): detail = .loaded(d)
        case .failure(let e): detail = .failed(e, previous: detail.value)
        }
    }

    private func run(_ action: ShiftChangeDetail.Action) async {
        guard let revision = detail.value?.request.revision else { return }
        problem = nil
        switch await store.send(.respond(action.kind, requestId: summary.id, revision: revision), key: summary.id) {
        case .success(.done):
            finished = action.kind
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Done"))
            try? await Task.sleep(for: .milliseconds(650))
            dismiss()
        case .success(.changed): problem = String(localized: "This request changed. Check it again."); await load()
        case .success(.refused(let code)): problem = ShiftChangeText.refusal(code); await load()
        case .failure(.offline): problem = String(localized: "You’re offline. Nothing was sent.")
        default: problem = String(localized: "We couldn’t confirm it. Try again. It won’t go through twice.")
        }
    }
}

struct ActionStyle: ButtonStyle {
    let kind: String
    /// Sending or done: Accept keeps its teal so the white spinner and check stay visible while the button is disabled.
    var busy = false
    func makeBody(configuration: Configuration) -> some View {
        Group {
            if kind == "ACCEPT" { PrimaryButtonStyle(busy: busy).makeBody(configuration: configuration) }
            else { SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)).makeBody(configuration: configuration) }
        }
    }
}

struct ShiftChangeChip: View {
    let status: String
    var body: some View {
        switch status {
        case "EMPLOYEE_PENDING": StatusChip(text: "With teammate", tone: .wait)
        case "MANAGER_PENDING": StatusChip(text: "With manager", tone: .wait)
        case "OPEN", "PENDING": StatusChip(text: "Waiting", tone: .wait)
        case "APPROVED", "RECORDED": StatusChip(text: "Approved", tone: .done)
        case "DENIED": NeutralChip(text: "Declined")
        case "EXPIRED": NeutralChip(text: "Expired")
        default: NeutralChip(text: "Cancelled")
        }
    }
}

enum ShiftChangeText {
    static func title(_ s: ShiftChangeSummary) -> String {
        switch s.kind {
        case "callout": String(localized: "Can’t work")
        case "coverage": s.role == "requester" ? String(localized: "Shift offered") : String(localized: "Shift pick-up")
        default: s.with.map { String(localized: "Swap with \($0)") } ?? String(localized: "Shift swap")
        }
    }

    static func action(_ kind: String) -> String {
        switch kind {
        case "ACCEPT": String(localized: "Accept")
        case "DECLINE": String(localized: "Decline")
        case "WITHDRAW": String(localized: "Withdraw my answer")
        default: String(localized: "Withdraw request")
        }
    }

    /// Server refusal codes in plain words; unknown codes get the general sentence.
    static func refusal(_ code: String) -> String {
        switch code {
        case "DEADLINE": String(localized: "It’s too close to the shift to change it here. Call your manager.")
        case "disabled": String(localized: "Shift changes are turned off at your workplace.")
        case "CONSENT_REQUIRED": String(localized: "Your teammate needs to accept first.")
        case "TERMINAL": String(localized: "This request is already closed.")
        default: String(localized: "This change isn’t allowed right now.")
        }
    }
}

/// Choose which shift a request is about: upcoming shifts this week and next, today first. Choosing one continues in
/// the same sheet with Can't work or Swap.
struct ShiftPicker: View {
    let schedule: ScheduleStore
    let mode: String
    @Environment(ShiftChangeStore.self) private var changes
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: Shift?

    var body: some View {
        Group {
        if let chosen {
            ShiftFlow(shift: chosen, mode: mode).stepIn()
        } else {
            SheetScaffold(title: Text(mode == "swap" ? "Swap a shift" : "Can’t work a shift"), close: { dismiss() }) {
                Text("Choose the shift.").font(NV.Font.body).foregroundStyle(NV.Color.grey)
                let shifts = upcoming
                if !shifts.isEmpty {
                    VStack(spacing: 0) {
                        ForEach(Array(shifts.enumerated()), id: \.element.id) { index, shift in
                            if index > 0 { RowDivider(inset: NV.Space.rowText) }
                            let asked = waiting.contains(shift.date)
                            Button { chosen = shift } label: {
                                CardRow(leading: { DateKey(iso: shift.date) }, title: Text(verbatim: Format.shiftRange(shift.startTime, shift.endTime)),
                                        detail: Text(verbatim: Dotted.join([Format.longDay(shift.date), shift.positionName, shift.locationName])), trailing: {
                                    if asked { StatusChip(text: "Already asked", tone: .wait) }
                                    else { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
                                })
                                .opacity(asked ? 0.6 : 1)
                            }
                            .buttonStyle(RowPressStyle())
                            .disabled(asked)
                            .accessibilityElement(children: .combine)
                            .accessibilityIdentifier("picker.shift.\(index)")
                        }
                    }
                    .card(padding: 0)
                } else if loading {
                    ProgressView().tint(NV.Color.teal).frame(maxWidth: .infinity).padding(.vertical, 40)
                } else if schedule.lastError != nil && weeks.isEmpty {
                    StatePanel(tone: .warning, title: Text("Your shifts didn’t load."), actionTitle: "Try again") { await schedule.ensureUpcoming() }
                } else {
                    VStack(spacing: 6) {
                        Text("No upcoming shifts").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("Shifts for this week and next show here once they’re published.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity).padding(22).card(padding: 0)
                    .accessibilityElement(children: .combine)
                }
            }
            .task {
                async let weeks: Void = schedule.ensureUpcoming()
                async let list: Void = changes.list == .idle ? changes.load() : ()
                _ = await (weeks, list)
            }
            .transition(.inPlace)
        }
        }
        .motion(Motion.arrive, value: chosen)
        .feedback(.selection, trigger: chosen)
    }

    /// Days that already have a request of this kind waiting, so the picker says so instead of letting the server refuse.
    private var waiting: Set<String> {
        let kind = mode == "swap" ? "swap" : "callout"
        return Set((changes.list.value?.activity ?? []).filter { $0.kind == kind && $0.isWaiting && $0.role == "requester" }.map(\.date))
    }

    private var weeks: [ScheduleWeek] {
        guard let current = schedule.currentWeekStart else { return [] }
        return [current, CalendarMath.addWeeks(1, to: current)].compactMap { $0 }.compactMap { schedule.week($0).value }
    }

    private var loading: Bool {
        guard let current = schedule.currentWeekStart else { return schedule.lastError == nil }
        return [current, CalendarMath.addWeeks(1, to: current)].compactMap { $0 }.contains { schedule.week($0).value == nil && schedule.week($0).error == nil }
    }

    private var upcoming: [Shift] {
        weeks.flatMap { week in
            let today = Format.today(in: week.timeZone)
            // A shift that has started can't be called out, swapped or given away (recheck N6).
            return week.shifts.filter {
                $0.date >= today && $0.calloutApproved != true && ($0.interval(timeZone: week.timeZone)?.start ?? .distantFuture) > .now
            }
        }
        .sorted { ($0.date, $0.startTime) < ($1.date, $1.startTime) }
    }
}
