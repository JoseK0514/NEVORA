import SwiftUI
import NevoraEmployeeKit

/// Requests: the hero carries a glass Waiting / Decided switch over one list read, so switching is instant (iPhone
/// finding: the Waiting and Decided tabs were slow). Below it, the ways to ask for something, then the list.
struct RequestsView: View {
    let store: TimeOffStore
    let schedule: ScheduleStore
    /// Set by Home's Time off action: Requests opens the time-off form as it appears.
    var askTimeOff: Binding<Bool> = .constant(false)
    @Environment(ShiftChangeStore.self) private var shifts
    @State private var filter: Filter = .waiting
    @State private var opened: TimeOffRequest?
    @State private var openedChange: ShiftChangeSummary?
    @State private var picking: PickMode?
    @State private var pickingUp: PickUpShift?
    @State private var composing = false
    @State private var sentNote: String?
    @State private var pickUpProblem: String?
    @State private var successes = 0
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
            HeroTopBar(help: "timeOff")
            HeroTitle(title: Text("Requests"), sub: subtitle).padding(.top, 10)
            filterSwitch.padding(.top, 16)
        } content: {
            if let sentNote {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(verbatim: sentNote), detail: nil, trailing: { EmptyView() })
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .dropIn()
                    .accessibilityIdentifier("requests.sent")
            }
            if let list = store.list.value {
                if let error = store.list.error ?? shifts.list.error, error != .offline {
                    StaleNote(error: error, stale: Text("Requests didn’t refresh.")) { await reload() }
                }
                let changes = shifts.list.value
                if !(changes?.incoming.isEmpty ?? true) { incomingCard(changes!).arrive(0).dropIn() }
                AskCard(timeOff: list.enabled, shiftChanges: changes.map { $0.enabled && $0.intakeOpen } ?? false,
                        newTimeOff: { composing = true }, pick: { picking = PickMode(id: $0) }).arrive(0)
                if let changes, changes.enabled, !changes.pickUp.isEmpty { pickUpCard(changes).arrive(1).dropIn() }
                listCard(items(list, changes)).arrive(1)
            } else if let error = store.list.error {
                LoadProblem(error: error, failed: Text("Requests didn’t load.")) { await reload() }
            } else {
                RequestsSkeleton()
            }
        }
        .motion(Motion.arrive, value: shifts.list.value)
        .motion(Motion.arrive, value: store.list.value)
        .motion(Motion.arrive, value: pickUpProblem)
        .feedback(.done, trigger: successes)
        .feedback(.refused, trigger: pickUpProblem) { _, now in now != nil }
        .feedback(.threshold, trigger: pickingUp) { _, now in now != nil }
        .task {
            async let a: Void = store.list == .idle ? store.load() : ()
            async let b: Void = shifts.list == .idle ? shifts.load() : ()
            _ = await (a, b)
        }
        // Home's Time off lands here with the form open, one step instead of two. The form waits for the list so it
        // knows whether time off is on; when it's off, the ask card already says what the person can do.
        // The flag resets last: changing the task's id earlier would cancel the load it waits on.
        .task(id: askTimeOff.wrappedValue) {
            guard askTimeOff.wrappedValue else { return }
            if store.list == .idle { await store.load() }
            while case .loading = store.list {
                do { try await Task.sleep(for: .milliseconds(100)) } catch { askTimeOff.wrappedValue = false; return }
            }
            if store.list.value?.enabled ?? false { composing = true }
            askTimeOff.wrappedValue = false
        }
        .sheet(item: $opened) { request in
            TimeOffDetail(request: store.list.value.flatMap { find(request.id, in: $0) } ?? request, timeZone: store.list.value?.timeZone ?? "UTC", store: store)
        }
        .sheet(item: $openedChange, onDismiss: { Task { await shifts.load() } }) { ShiftChangeDetailSheet(summary: $0) }
        .sheet(item: $picking, onDismiss: { Task { await reload() } }) { ShiftPicker(schedule: schedule, mode: $0.id) }
        .sheet(isPresented: $composing) {
            TimeOffForm(store: store, timeZone: store.list.value?.timeZone ?? TimeZone.current.identifier) {
                filter = .waiting
                show(String(localized: "Request sent. Your manager will review it."))
            }
        }
        .confirmation(Text("Pick up this shift?"), isPresented: Binding(get: { pickingUp != nil }, set: { if !$0 { pickingUp = nil } })) {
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
        // One white pill that slides under the segments. Inserting a new pill on each side made it fade in grey
        // while it moved; this one stays solid the whole way. Under Reduce Motion nothing travels (DESIGN.MD): a pill
        // sits under each side and the chosen one fades in.
        .background(alignment: .leading) {
            GeometryReader { box in
                let width = max((box.size.width - 12) / 2, 0)
                if reduceMotion {
                    ForEach([Filter.waiting, .decided], id: \.self) { side in
                        pill(width: width, height: box.size.height)
                            .offset(x: 4 + (side == .decided ? width + 4 : 0), y: 4)
                            .opacity(filter == side ? 1 : 0)
                    }
                } else {
                    pill(width: width, height: box.size.height)
                        .offset(x: 4 + (filter == .decided ? width + 4 : 0), y: 4)
                }
            }
            .accessibilityHidden(true)
        }
        .heroGlass(Capsule())
        .accessibilityElement(children: .contain)
        .feedback(.selection, trigger: filter) // Once for the switch, not once per segment.
    }

    private func pill(width: CGFloat, height: CGFloat) -> some View {
        Capsule().fill(.white).shadow(color: .black.opacity(0.12), radius: 6, y: 2)
            .frame(width: width, height: max(height - 8, 0))
    }

    private func segment(_ value: Filter, title: Text, count: Int?) -> some View {
        let selected = filter == value
        return Button {
            guard filter != value else { return }
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : Motion.page) { filter = value }
        } label: {
            HStack(spacing: 6) {
                title.lineLimit(1).minimumScaleFactor(0.6) // Never splits a word across lines.
                if let count, count > 0 {
                    // A count inside a segment is a plain numeral, no bubble (DESIGN.MD).
                    Text("\(count)").font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).monospacedDigit()
                        .contentTransition(.numericText(value: Double(count)))
                        .opacity(0.62)
                }
            }
            .font(NV.Font.inter(14.5, .semibold, relativeTo: .subheadline))
            .foregroundStyle(selected ? NV.Color.teal : .white)
            .frame(maxWidth: .infinity, minHeight: 40)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier(value == .waiting ? "requests.waiting" : "requests.decided")
    }

    /// Switching lists keeps the card and lets its height follow the rows. The old rows are gone in 0.1 s and the new
    /// ones start a beat later from the side their segment sits on (Decided from the right, Waiting from the left), so
    /// the two lists never show on top of each other and the list moves with the pill. A fade only under Reduce Motion.
    private var listSwap: AnyTransition {
        guard !reduceMotion else { return .opacity }
        return .asymmetric(insertion: .offset(x: filter == .decided ? 28 : -28).combined(with: .opacity).animation(Motion.page.delay(0.06)),
                           removal: .opacity.animation(.easeOut(duration: 0.1)))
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
                    .transition(.inPlace)
            }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }

    /// Shifts a teammate offered that the server says you can take. The whole row opens the pick-up question (no pill on
    /// each row, Jose, Dec 7, 2026); a row the server won't let you take says why and opens nothing.
    private func pickUpCard(_ changes: ShiftChanges) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Shifts you can pick up"))
            ForEach(Array(changes.pickUp.enumerated()), id: \.element.id) { index, shift in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                let busy = shifts.working.contains(shift.id)
                let row = CardRow(leading: { DateKey(iso: shift.date) }, title: Text(verbatim: Format.timeRange(shift.startTime, shift.endTime)),
                                  detail: Text(verbatim: shift.eligible ? Dotted.join([shift.position, shift.location]) : (shift.notice ?? shift.location)), trailing: {
                    if busy { ProgressView().controlSize(.small).tint(NV.Color.grey).transition(.opacity) }
                    else if shift.eligible { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
                })
                if shift.eligible {
                    Button { pickUpProblem = nil; pickingUp = shift } label: { row.animation(.easeOut(duration: 0.15), value: busy) }
                        .buttonStyle(RowPressStyle())
                        .disabled(busy)
                        .accessibilityHint(Text("Asks before you pick it up"))
                        .accessibilityIdentifier("requests.pickUp.\(index)")
                        .transition(.inPlace)
                } else {
                    row.accessibilityElement(children: .combine)
                        .transition(.inPlace)
                }
            }
            if let pickUpProblem { InsetNote(icon: "warning", tone: .warning, title: Text(verbatim: pickUpProblem)).padding(.horizontal, 12).padding(.bottom, 12).dropIn() }
            Spacer().frame(height: 4)
        }
        .card(padding: 0)
    }

    private func pickUp(_ shift: PickUpShift) async {
        switch await shifts.send(.respond("ACCEPT", requestId: shift.id, revision: shift.revision), key: shift.id) {
        case .success(.done): filter = .waiting; show(String(localized: "Picked up. Your manager will confirm it."))
        case .success(.changed): pickUpProblem = String(localized: "This shift changed or was taken. The list is up to date now.")
        case .success(.refused(let code)): pickUpProblem = ShiftChangeText.refusal(code)
        case .failure(.offline): pickUpProblem = String(localized: "You’re offline. Nothing was sent.")
        default: pickUpProblem = String(localized: "We couldn’t confirm it. Try again. It won’t go through twice.")
        }
    }

    @ViewBuilder private func listCard(_ rows: [Item]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(filter == .waiting ? "Waiting" : "Decided"))
            listBody(rows)
                .id(filter)
                .transition(listSwap)
        }
        // Rows sliding in stay inside the card's corners; the clip sits under the card, so its shadow isn't cut.
        .frame(maxWidth: .infinity, alignment: .leading)
        .clipShape(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous))
        .card(padding: 0)
    }

    @ViewBuilder private func listBody(_ rows: [Item]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if rows.isEmpty {
                VStack(spacing: 6) {
                    // The drawing only when nothing at all waits on the Employee, not beside a coworker's swap request.
                    if filter == .waiting && (shifts.list.value?.incoming.isEmpty ?? true) {
                        Illustration(art: .nothingWaiting, width: 150).entrance().padding(.bottom, 8)
                    }
                    Text(filter == .waiting ? "Nothing waiting" : "No decisions yet").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text(filter == .waiting ? "Requests you send stay here until your manager decides." : "Approved and declined requests show here.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity).padding(.horizontal, NV.Space.inset).padding(.top, 6).padding(.bottom, 22)
                .accessibilityElement(children: .combine)
                .transition(.inPlace)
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
                    .transition(.inPlace)
                }
                Spacer().frame(height: 4)
            }
        }
    }

    private func find(_ id: String, in list: TimeOffList) -> TimeOffRequest? {
        (list.waiting + list.decided).first { $0.id == id }
    }

    private func show(_ note: String) {
        successes += 1
        withMotion(Motion.arrive) { sentNote = note }
        // VoiceOver hears the line that shows, not a fixed "Request sent" (a pick-up isn't a request).
        UIAccessibility.post(notification: .announcement, argument: note)
        Task {
            try? await Task.sleep(for: .seconds(5))
            withMotion(Motion.leave) { sentNote = nil }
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
            Text(text).font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(NV.Color.ink2)
        }
        .frame(minHeight: 22)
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
                    Capsule().fill(NV.Color.quiet).frame(width: 56, height: 12) // The status is dot and words now.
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
