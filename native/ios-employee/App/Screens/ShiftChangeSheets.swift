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

    enum Step: Equatable { case menu, callout(ShiftChangeStart), swap(ShiftChangeStart), sent(LocalizedStringKey, LocalizedStringKey) }

    var body: some View {
        SheetScaffold(title: title, close: { dismiss() }) {
            ShiftSummaryCard(date: shift.date, start: shift.startTime, end: shift.endTime, detail: Dotted.join([shift.positionName, shift.locationName]))
            switch step {
            case .menu:
                menu
            case .callout(let start):
                CalloutForm(start: start) { step = .sent("Sent to your manager", "They’ll find cover or let you know.") }
            case .swap(let start):
                SwapForm(start: start) { person in step = .sent("Swap request sent", "\(person) will see it first, then your manager.") }
            case .sent(let title, let detail):
                SentPanel(title: title, detail: detail) { dismiss() }
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).transition(.opacity) }
        }
        .animation(Motion.arrive, value: step)
        .task { if let mode, step == .menu { await open(mode) } }
    }

    private var title: Text {
        switch step {
        case .callout: Text("Can’t work")
        case .swap: Text("Swap shift")
        default: Text(verbatim: Format.longDay(shift.date))
        }
    }

    private var menu: some View {
        VStack(spacing: 0) {
            actionRow("callout", icon: "cantWork", title: "Can’t work", detail: "Tell your manager you can’t make it")
            RowDivider(inset: NV.Space.inset + 48)
            actionRow("swap", icon: "swap", title: "Swap shift", detail: "Trade this shift with a teammate")
        }
        .card(padding: 0)
    }

    private func actionRow(_ mode: String, icon: String, title: LocalizedStringKey, detail: LocalizedStringKey) -> some View {
        Button { Task { await open(mode) } } label: {
            CardRow(leading: { RowGlyph(name: icon, tone: .info) }, title: Text(title), detail: Text(detail), trailing: {
                if loading == mode { ProgressView().controlSize(.small).tint(NV.Color.teal) }
                else { Icon("caretRight", size: 14).foregroundStyle(Color(hex: 0xB5BBBF)) }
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
                Text(verbatim: Format.timeRange(start, end)).font(NV.Font.inter(19, .bold, relativeTo: .title3)).foregroundStyle(NV.Color.ink).monospacedDigit()
                Text(verbatim: Dotted.join([Format.longDay(date), detail])).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            Spacer(minLength: 0)
        }
        .card(padding: 16)
        .accessibilityElement(children: .combine)
    }
}

struct CalloutForm: View {
    let start: ShiftChangeStart
    let sent: () -> Void
    @Environment(ShiftChangeStore.self) private var store
    @State private var reason: CalloutReason?
    @State private var note = ""
    @State private var operationId = UUID()
    @State private var problem: String?
    @State private var refusals = 0

    var body: some View {
        let busy = store.working.contains(operationId.uuidString)
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Why can’t you work?"))
            ForEach(Array(CalloutReason.allCases.enumerated()), id: \.element) { index, item in
                if index > 0 { RowDivider(inset: NV.Space.inset) }
                Button { reason = item; operationId = UUID() } label: {
                    HStack {
                        Text(label(item)).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        Spacer()
                        Circle().strokeBorder(reason == item ? NV.Color.teal : NV.Color.fieldEdge, lineWidth: reason == item ? 6 : 1.5)
                            .frame(width: 22, height: 22)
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
        .sensoryFeedback(.selection, trigger: reason)

        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Details").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                Text(reason == .other ? "Required" : "Optional").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                Spacer()
                Text("\(note.count)/300").font(NV.Font.meta).monospacedDigit().foregroundStyle(note.count > 300 ? NV.Color.red : NV.Color.grey)
            }
            TextField(text: $note, axis: .vertical) { Text("Anything your manager should know") }
                .lineLimit(2...4).font(NV.Font.body).padding(14)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                .onChange(of: note) { _, _ in operationId = UUID() }
        }

        if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).transition(.opacity) }

        Button { Task { await send() } } label: {
            ZStack { Text("Send to your manager").opacity(busy ? 0 : 1); if busy { ProgressView().controlSize(.small).tint(.white) } }
        }
        .buttonStyle(PrimaryButtonStyle())
        .disabled(busy)
        .accessibilityIdentifier("callout.send")
        .sensoryFeedback(.warning, trigger: refusals)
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
        guard let reason, let source = start.source else { return refuse(String(localized: "Choose a reason.")) }
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        if reason == .other && trimmed.count < 3 { return refuse(String(localized: "Add a few words about what happened.")) }
        if trimmed.count > 300 { return refuse(String(localized: "Keep the details to 300 characters.")) }
        problem = nil
        let command = ShiftChangeCommand.callout(source, reason: reason, note: note, operationId: operationId)
        switch await store.send(command, key: operationId.uuidString) {
        case .success(.done): sent()
        case .success(.refused(let code)): refuse(ShiftChangeText.refusal(code))
        case .success(.changed): refuse(String(localized: "This shift changed. Close and open it again."))
        case .failure(.offline): refuse(String(localized: "You’re offline. Nothing was sent."))
        default: refuse(String(localized: "We couldn’t confirm it was sent. Send again: it won’t be sent twice."))
        }
    }

    private func refuse(_ message: String) {
        withAnimation(Motion.arrive) { problem = message }
        refusals += 1
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

struct SwapForm: View {
    let start: ShiftChangeStart
    let sent: (String) -> Void
    @Environment(ShiftChangeStore.self) private var store
    @State private var chosen: ReviewedShift?
    @State private var operationId = UUID()
    @State private var problem: String?
    @State private var refusals = 0

    var body: some View {
        let busy = store.working.contains(operationId.uuidString)
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Swap with"))
            if start.targets.isEmpty {
                Text("No teammate has a shift you can trade for right now.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 20)
            }
            ForEach(Array(start.targets.enumerated()), id: \.element.id) { index, target in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                Button { chosen = target; operationId = UUID() } label: {
                    CardRow(leading: { DateKey(iso: target.date) }, title: Text(verbatim: target.person ?? ""),
                            detail: Text(verbatim: Dotted.join([Format.timeRange(target.startTime, target.endTime), target.location])), trailing: {
                        Circle().strokeBorder(chosen == target ? NV.Color.teal : NV.Color.fieldEdge, lineWidth: chosen == target ? 6 : 1.5).frame(width: 22, height: 22)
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
        .sensoryFeedback(.selection, trigger: chosen)

        if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).transition(.opacity) }

        if !start.targets.isEmpty {
            Button { Task { await send() } } label: {
                ZStack {
                    Group { if let chosen { Text("Ask \(chosen.person ?? "") to swap") } else { Text("Choose a shift") } }.opacity(busy ? 0 : 1)
                    if busy { ProgressView().controlSize(.small).tint(.white) }
                }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(busy || chosen == nil)
            .accessibilityIdentifier("swap.send")
            .sensoryFeedback(.warning, trigger: refusals)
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
        withAnimation(Motion.arrive) { problem = message }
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
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 12) {
            Icon("check", size: 28).foregroundStyle(.white)
                .frame(width: 64, height: 64).background(Circle().fill(NV.Color.green))
                .scaleEffect(shown || reduceMotion ? 1 : 0.6).opacity(shown ? 1 : 0)
            Text(title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
            Text(detail).font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
            Button("Done", action: done).buttonStyle(QuietButtonStyle()).padding(.top, 8).accessibilityIdentifier("sent.done")
        }
        .frame(maxWidth: .infinity)
        .card(padding: 24)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("shiftChange.sent")
        .sensoryFeedback(.success, trigger: shown)
        .onAppear {
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .spring(response: 0.45, dampingFraction: 0.62)) { shown = true }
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
                if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).transition(.opacity) }
                ForEach(d.actions.filter(\.allowed), id: \.kind) { action in
                    let busy = store.working.contains(summary.id)
                    Button { confirming = action } label: {
                        ZStack { Text(ShiftChangeText.action(action.kind)).opacity(busy ? 0 : 1); if busy { ProgressView().controlSize(.small) } }
                    }
                    .buttonStyle(ActionStyle(kind: action.kind))
                    .disabled(busy)
                    .accessibilityIdentifier("shiftChange.\(action.kind)")
                }
            } else if detail.error != nil {
                StatePanel(tone: .warning, title: Text("This request didn’t load."), actionTitle: "Try again") { await load() }
            } else {
                ProgressView().tint(NV.Color.teal).frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task { await load() }
        .confirmationDialog(Text(confirming.map { ShiftChangeText.action($0.kind) } ?? ""), isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }), titleVisibility: .visible) {
            if let action = confirming {
                Button(ShiftChangeText.action(action.kind), role: ["DECLINE", "CANCEL", "WITHDRAW", "CANCEL_CALLOUT"].contains(action.kind) ? .destructive : nil) { Task { await run(action) } }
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
        case .success(.done): dismiss()
        case .success(.changed): problem = String(localized: "This request changed. Check it again."); await load()
        case .success(.refused(let code)): problem = ShiftChangeText.refusal(code); await load()
        case .failure(.offline): problem = String(localized: "You’re offline. Nothing was sent.")
        default: problem = String(localized: "We couldn’t confirm it. Try again: it won’t run twice.")
        }
    }
}

struct ActionStyle: ButtonStyle {
    let kind: String
    func makeBody(configuration: Configuration) -> some View {
        Group {
            if kind == "ACCEPT" { PrimaryButtonStyle().makeBody(configuration: configuration) }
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
        case "CANCEL_CALLOUT": String(localized: "Cancel can’t work")
        default: String(localized: "Cancel request")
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
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: Shift?

    var body: some View {
        if let chosen {
            ShiftFlow(shift: chosen, mode: mode)
        } else {
            SheetScaffold(title: Text(mode == "swap" ? "Swap a shift" : "Can’t work a shift"), close: { dismiss() }) {
                Text("Choose the shift.").font(NV.Font.body).foregroundStyle(NV.Color.grey)
                let shifts = upcoming
                if !shifts.isEmpty {
                    VStack(spacing: 0) {
                        ForEach(Array(shifts.enumerated()), id: \.element.id) { index, shift in
                            if index > 0 { RowDivider(inset: NV.Space.inset + 54) }
                            Button { withAnimation(Motion.arrive) { chosen = shift } } label: {
                                CardRow(leading: { DateKey(iso: shift.date) }, title: Text(verbatim: Format.timeRange(shift.startTime, shift.endTime)),
                                        detail: Text(verbatim: Dotted.join([Format.longDay(shift.date), shift.positionName, shift.locationName])), trailing: {
                                    Icon("caretRight", size: 14).foregroundStyle(Color(hex: 0xB5BBBF))
                                })
                            }
                            .buttonStyle(RowPressStyle())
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
            .task { await schedule.ensureUpcoming() }
        }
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
            return week.shifts.filter { $0.date >= today && $0.calloutApproved != true }
        }
        .sorted { ($0.date, $0.startTime) < ($1.date, $1.startTime) }
    }
}
