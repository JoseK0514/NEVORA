import SwiftUI
import NevoraEmployeeKit

/// Requests: the hero carries a glass Waiting / Decided switch over one list read, so switching is instant (iPhone
/// finding: the Waiting and Decided tabs were slow). Below it, the ways to ask for something, then the list.
struct RequestsView: View {
    let store: TimeOffStore
    let schedule: ScheduleStore
    @Environment(ShiftChangeStore.self) private var shifts
    @State private var filter: Filter = .waiting
    @State private var opened: TimeOffRequest?
    @State private var openedChange: ShiftChangeSummary?
    @State private var picking: PickMode?
    @State private var pickingUp: PickUpShift?
    @State private var composing = false
    @State private var sentNote: LocalizedStringKey?
    @State private var pickUpProblem: String?
    @State private var successes = 0
    @Namespace private var switcher
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    enum Filter: Hashable { case waiting, decided }
    struct PickMode: Identifiable { let id: String }

    /// One row in the list: a time off request or a shift change, sorted together by date.
    enum Item: Identifiable {
        case timeOff(TimeOffRequest), change(ShiftChangeSummary)
        var id: String { switch self { case .timeOff(let r): "t-\(r.id)"; case .change(let c): "c-\(c.id)" } }
        var date: String { switch self { case .timeOff(let r): r.startDate; case .change(let c): c.date } }
    }

    var body: some View {
        HeroScreen(refresh: reload) {
            HeroTopBar()
            HeroTitle(title: Text("Requests"), sub: subtitle).padding(.top, 10)
            filterSwitch.padding(.top, 16)
        } content: {
            if let sentNote {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(sentNote), detail: nil, trailing: { EmptyView() })
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .dropIn()
                    .accessibilityIdentifier("requests.sent")
            }
            if let list = store.list.value {
                if let error = store.list.error ?? shifts.list.error, error != .offline {
                    StatePanel(tone: .warning, title: Text("Requests didn’t refresh."), message: Text("You’re seeing what loaded earlier."),
                               actionTitle: "Try again") { await reload() }
                }
                let changes = shifts.list.value
                if !(changes?.incoming.isEmpty ?? true) { incomingCard(changes!).arrive(0).dropIn() }
                AskCard(timeOff: list.enabled, shiftChanges: changes.map { $0.enabled && $0.intakeOpen } ?? false,
                        newTimeOff: { composing = true }, pick: { picking = PickMode(id: $0) }).arrive(0)
                if let changes, changes.enabled, !changes.pickUp.isEmpty { pickUpCard(changes).arrive(1).dropIn() }
                listCard(items(list, changes)).arrive(1)
            } else if let error = store.list.error {
                StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                           title: Text(error == .offline ? "You’re offline." : "Requests didn’t load."),
                           message: Text(error == .offline ? "Connect to see your requests." : "Try again in a moment."),
                           actionTitle: "Try again") { await reload() }
            } else {
                RequestsSkeleton()
            }
        }
        .animation(reduceMotion ? .easeOut(duration: 0.15) : Motion.arrive, value: shifts.list.value)
        .animation(reduceMotion ? .easeOut(duration: 0.15) : Motion.arrive, value: store.list.value)
        .animation(Motion.arrive, value: pickUpProblem)
        .sensoryFeedback(.success, trigger: successes)
        .sensoryFeedback(.warning, trigger: pickUpProblem) { _, now in now != nil }
        .sensoryFeedback(.impact(weight: .light), trigger: pickingUp) { _, now in now != nil }
        .task {
            async let a: Void = store.list == .idle ? store.load() : ()
            async let b: Void = shifts.list == .idle ? shifts.load() : ()
            _ = await (a, b)
        }
        .sheet(item: $opened) { request in
            TimeOffDetail(request: store.list.value.flatMap { find(request.id, in: $0) } ?? request, timeZone: store.list.value?.timeZone ?? "UTC", store: store)
        }
        .sheet(item: $openedChange, onDismiss: { Task { await shifts.load() } }) { ShiftChangeDetailSheet(summary: $0) }
        .sheet(item: $picking, onDismiss: { Task { await reload() } }) { ShiftPicker(schedule: schedule, mode: $0.id) }
        .sheet(isPresented: $composing) {
            TimeOffForm(store: store, timeZone: store.list.value?.timeZone ?? TimeZone.current.identifier) {
                filter = .waiting
                show("Request sent. Your manager will see it.")
            }
        }
        .confirmationDialog(Text("Pick up this shift?"), isPresented: Binding(get: { pickingUp != nil }, set: { if !$0 { pickingUp = nil } }), titleVisibility: .visible) {
            if let shift = pickingUp {
                Button("Pick up") { Task { await pickUp(shift) } }
                Button("Not now", role: .cancel) {}
            }
        } message: {
            if let shift = pickingUp { Text(verbatim: Dotted.join([Format.longDay(shift.date), Format.timeRange(shift.startTime, shift.endTime), shift.location])) }
        }
    }

    private func reload() async {
        async let a: Void = store.load()
        async let b: Void = shifts.load()
        _ = await (a, b)
    }

    private func items(_ list: TimeOffList, _ changes: ShiftChanges?) -> [Item] {
        let incoming = Set(changes?.incoming.map(\.id) ?? [])
        let activity = (changes?.activity ?? []).filter { !incoming.contains($0.id) }
        if filter == .waiting {
            return (list.waiting.map(Item.timeOff) + activity.filter(\.isWaiting).map(Item.change)).sorted { $0.date < $1.date }
        }
        return (list.decided.map(Item.timeOff) + activity.filter { !$0.isWaiting }.map(Item.change)).sorted { $0.date > $1.date }
    }

    private var waitingCount: Int {
        let incoming = Set(shifts.list.value?.incoming.map(\.id) ?? [])
        return (store.list.value?.waiting.count ?? 0) + (shifts.list.value?.activity.filter { $0.isWaiting && !incoming.contains($0.id) }.count ?? 0)
    }

    private var subtitle: Text {
        guard store.list.value != nil else { return Text(verbatim: " ") }
        let answers = shifts.list.value?.incoming.count ?? 0
        if answers == 1 { return Text("1 needs your answer") }
        if answers > 1 { return Text("\(answers) need your answer") }
        let n = waitingCount
        return n == 0 ? Text("Nothing waiting") : n == 1 ? Text("1 waiting for a decision") : Text("\(n) waiting for a decision")
    }

    private var filterSwitch: some View {
        HStack(spacing: 4) {
            segment(.waiting, title: Text("Waiting"), count: store.list.value == nil ? nil : waitingCount)
            segment(.decided, title: Text("Decided"), count: nil)
        }
        .padding(4)
        .heroGlass(Capsule())
        .accessibilityElement(children: .contain)
    }

    private func segment(_ value: Filter, title: Text, count: Int?) -> some View {
        let selected = filter == value
        return Button {
            if reduceMotion { filter = value } else { withAnimation(.snappy(duration: 0.28)) { filter = value } }
        } label: {
            HStack(spacing: 6) {
                title.lineLimit(1).minimumScaleFactor(0.6) // Never splits a word across lines.
                if let count, count > 0 {
                    Text("\(count)").font(NV.Font.inter(12, .bold, relativeTo: .caption)).monospacedDigit()
                        .contentTransition(.numericText(value: Double(count)))
                        .padding(.horizontal, 6).frame(minHeight: 18)
                        .background(Capsule().fill(selected ? NV.Color.teal50 : Color.white.opacity(0.18)))
                }
            }
            .font(NV.Font.inter(14.5, .semibold, relativeTo: .subheadline))
            .foregroundStyle(selected ? NV.Color.teal : .white)
            .frame(maxWidth: .infinity, minHeight: 40)
            .background {
                if selected { Capsule().fill(.white).matchedGeometryEffect(id: "segment", in: switcher).shadow(color: .black.opacity(0.12), radius: 6, y: 2) }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier(value == .waiting ? "requests.waiting" : "requests.decided")
        .sensoryFeedback(.selection, trigger: filter)
    }

    /// Swaps a teammate asked you about. These come first: someone is waiting on your answer.
    private func incomingCard(_ changes: ShiftChanges) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Needs your answer"))
            ForEach(Array(changes.incoming.enumerated()), id: \.element.id) { index, change in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                Button { openedChange = change } label: { ShiftChangeRow(change: change, answer: true) }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("requests.incoming.\(index)")
            }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }

    /// Shifts a teammate offered that the server says you can take. Picking one up asks first.
    private func pickUpCard(_ changes: ShiftChanges) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Shifts you can pick up"))
            ForEach(Array(changes.pickUp.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                let busy = shifts.working.contains(shift.id)
                CardRow(leading: { DateKey(iso: shift.date) }, title: Text(verbatim: Format.timeRange(shift.startTime, shift.endTime)),
                        detail: Text(verbatim: shift.eligible ? Dotted.join([shift.position, shift.location]) : (shift.notice ?? shift.location)), stacksTrailing: shift.eligible, trailing: {
                    if shift.eligible {
                        Button { pickUpProblem = nil; pickingUp = shift } label: {
                            ZStack {
                                RowAction(title: "Pick up").opacity(busy ? 0.55 : 1)
                                if busy { ProgressView().controlSize(.small).tint(.white).transition(.opacity) }
                            }
                            .animation(.easeOut(duration: 0.15), value: busy)
                        }
                        .buttonStyle(PressableStyle())
                        .disabled(busy)
                        .accessibilityIdentifier("requests.pickUp.\(index)")
                    }
                })
            }
            if let pickUpProblem { InsetNote(icon: "warning", tone: .warning, title: Text(verbatim: pickUpProblem)).padding(.horizontal, 12).padding(.bottom, 12).dropIn() }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }

    private func pickUp(_ shift: PickUpShift) async {
        switch await shifts.send(.respond("ACCEPT", requestId: shift.id, revision: shift.revision), key: shift.id) {
        case .success(.done): filter = .waiting; show("Picked up. Your manager will confirm it.")
        case .success(.changed): pickUpProblem = String(localized: "This shift changed or was taken. The list is up to date now.")
        case .success(.refused(let code)): pickUpProblem = ShiftChangeText.refusal(code)
        case .failure(.offline): pickUpProblem = String(localized: "You’re offline. Nothing was sent.")
        default: pickUpProblem = String(localized: "We couldn’t confirm it. Try again: it won’t run twice.")
        }
    }

    @ViewBuilder private func listCard(_ rows: [Item]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(filter == .waiting ? "Waiting" : "Decided"))
            if rows.isEmpty {
                VStack(spacing: 6) {
                    Text(filter == .waiting ? "Nothing waiting" : "No decisions yet").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text(filter == .waiting ? "Requests you send stay here until your manager decides." : "Approved and declined requests show here.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity).padding(.horizontal, NV.Space.inset).padding(.top, 6).padding(.bottom, 22)
                .accessibilityElement(children: .combine)
            } else {
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                    Group {
                        switch item {
                        case .timeOff(let request): Button { opened = request } label: { TimeOffRow(request: request) }
                        case .change(let change): Button { openedChange = change } label: { ShiftChangeRow(change: change) }
                        }
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("requests.row.\(index)")
                }
                Spacer().frame(height: 4)
            }
        }
        .card(padding: 0)
        .id(filter)
        .transition(.opacity)
    }

    private func find(_ id: String, in list: TimeOffList) -> TimeOffRequest? {
        (list.waiting + list.decided).first { $0.id == id }
    }

    private func show(_ note: LocalizedStringKey) {
        successes += 1
        withAnimation(Motion.arrive) { sentNote = note }
        UIAccessibility.post(notification: .announcement, argument: String(localized: "Request sent"))
        Task {
            try? await Task.sleep(for: .seconds(5))
            withAnimation(Motion.leave) { sentNote = nil }
        }
    }
}

/// The ways to ask: time off opens the form; can't work and swap start by choosing a shift.
struct AskCard: View {
    var timeOff = true
    var shiftChanges = false
    let newTimeOff: () -> Void
    let pick: (String) -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if timeOff {
                row(icon: "timeOff", title: "Request time off", detail: "A day, several days or part of a day", id: "requests.newTimeOff", action: newTimeOff)
            }
            if shiftChanges {
                if timeOff { RowDivider(inset: NV.Space.inset + 48) }
                row(icon: "cantWork", title: "Can’t work a shift", detail: "Tell your manager you can’t make it", id: "requests.cantWork") { pick("callout") }
                RowDivider(inset: NV.Space.inset + 48)
                row(icon: "swap", title: "Swap a shift", detail: "Trade a shift with a teammate", id: "requests.swap") { pick("swap") }
            }
        }
        .card(padding: 0)
    }

    private func row(icon: String, title: LocalizedStringKey, detail: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            CardRow(leading: { RowGlyph(name: icon, tone: .info) }, title: Text(title), detail: Text(detail), trailing: {
                Icon("plus", size: 16).foregroundStyle(NV.Color.teal)
                    .frame(width: 36, height: 36).background(Circle().fill(NV.Color.teal50))
            })
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier(id)
    }
}

/// A shift change in a list: date key, what it is, who else is in it, and where it stands.
struct ShiftChangeRow: View {
    let change: ShiftChangeSummary
    var answer = false
    var body: some View {
        CardRow(leading: { DateKey(iso: change.date) }, title: Text(verbatim: ShiftChangeText.title(change)),
                detail: Text(verbatim: Format.longDay(change.date)), trailing: {
            if answer { StatusChip(text: "Your answer", tone: .wait) } else { ShiftChangeChip(status: change.status) }
        })
        .accessibilityElement(children: .combine)
    }
}

/// Date key, dates, what kind of day, and the status in words.
struct TimeOffRow: View {
    let request: TimeOffRequest
    var body: some View {
        CardRow(leading: { DateKey(iso: request.startDate) }, title: Text(verbatim: Format.dateRange(request.startDate, request.endDate)),
                detail: Text(verbatim: TimeOffText.span(request)), trailing: { TimeOffChip(status: request.status) })
            .accessibilityElement(children: .combine)
    }
}

/// Month over day number in a quiet square, the mock's date key.
struct DateKey: View {
    let iso: String
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 40
    var body: some View {
        VStack(spacing: 0) {
            Text(verbatim: Format.monthShort(iso)).font(NV.Font.inter(10.5, .bold, relativeTo: .caption)).foregroundStyle(NV.Color.greyOnFill)
            Text(verbatim: Format.dayNumber(iso)).font(NV.Font.inter(17, .bold, relativeTo: .headline)).foregroundStyle(NV.Color.ink).monospacedDigit()
        }
        .fixedSize()
        .padding(4)
        .frame(minWidth: side, minHeight: side)
        .background(RoundedRectangle(cornerRadius: 11, style: .continuous).fill(NV.Color.quiet))
        .accessibilityHidden(true)
    }
}

/// Status ladder (DESIGN.MD): amber waiting, green approved, grey for the other decisions; always words.
struct TimeOffChip: View {
    let status: TimeOffRequest.Status
    var body: some View {
        switch status {
        case .pending: StatusChip(text: "Waiting", tone: .wait)
        case .approved: StatusChip(text: "Approved", tone: .done)
        case .denied: NeutralChip(text: "Declined")
        case .withdrawn: NeutralChip(text: "Withdrawn")
        case .cancelled: NeutralChip(text: "Cancelled")
        }
    }
}

struct NeutralChip: View {
    let text: LocalizedStringKey
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(NV.Color.grey).frame(width: 6, height: 6).accessibilityHidden(true)
            Text(text).font(NV.Font.caption).foregroundStyle(NV.Color.ink2)
        }
        .padding(.horizontal, 9).frame(minHeight: 22)
        .background(Capsule().fill(NV.Color.quiet))
    }
}

enum TimeOffText {
    /// "3 days", "All day" or "9:00 AM – 1:00 PM", then the paid time off label.
    static func span(_ r: TimeOffRequest) -> String {
        let when: String
        if let s = r.startTime, let e = r.endTime { when = Format.timeRange(s, e) }
        else if r.days == 1 { when = String(localized: "All day") }
        else { when = String(localized: "\(r.days) days") }
        return Dotted.join([when, r.paidTimeOff?.label])
    }
}

struct RequestsSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(0..<4, id: \.self) { index in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                HStack(spacing: 14) {
                    RoundedRectangle(cornerRadius: 11).fill(NV.Color.quiet).frame(width: 40, height: 40)
                    VStack(alignment: .leading, spacing: 8) {
                        Capsule().fill(NV.Color.quiet).frame(width: 130, height: 12)
                        Capsule().fill(NV.Color.quiet).frame(width: 90, height: 10)
                    }
                    Spacer()
                    Capsule().fill(NV.Color.quiet).frame(width: 64, height: 22)
                }
                .padding(.horizontal, NV.Space.inset).frame(minHeight: 64)
            }
        }
        .card(padding: 0)
        .modifier(Shimmer())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading requests"))
    }
}
