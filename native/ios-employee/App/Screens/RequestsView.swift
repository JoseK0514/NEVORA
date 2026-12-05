import SwiftUI
import NevoraEmployeeKit

/// Requests: the hero carries a glass Waiting / Decided switch over one list read, so switching is instant (iPhone
/// finding: the Waiting and Decided tabs were slow). Below it, the ways to ask for something, then the list.
struct RequestsView: View {
    let store: TimeOffStore
    @State private var filter: Filter = .waiting
    @State private var opened: TimeOffRequest?
    @State private var composing = false
    @State private var sentNote: LocalizedStringKey?
    @Namespace private var switcher
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    enum Filter: Hashable { case waiting, decided }

    var body: some View {
        HeroScreen(refresh: { await store.load() }) {
            HeroTopBar()
            HeroTitle(title: Text("Requests"), sub: subtitle).padding(.top, 10)
            filterSwitch.padding(.top, 16)
        } content: {
            if let sentNote {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(sentNote), detail: nil, trailing: { EmptyView() })
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .transition(.opacity.combined(with: .move(edge: .top)))
                    .accessibilityIdentifier("requests.sent")
            }
            if let list = store.list.value {
                if let error = store.list.error, error != .offline {
                    StatePanel(tone: .warning, title: Text("Requests didn’t refresh."), message: Text("You’re seeing what loaded earlier."),
                               actionTitle: "Try again") { await store.load() }
                }
                if list.enabled { AskCard(newTimeOff: { composing = true }).arrive(0) }
                listCard(list).arrive(1)
            } else if let error = store.list.error {
                StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                           title: Text(error == .offline ? "You’re offline." : "Requests didn’t load."),
                           message: Text(error == .offline ? "Connect to see your requests." : "Try again in a moment."),
                           actionTitle: "Try again") { await store.load() }
            } else {
                RequestsSkeleton()
            }
        }
        .task { if store.list == .idle { await store.load() } }
        .sheet(item: $opened) { request in
            TimeOffDetail(request: store.list.value.flatMap { find(request.id, in: $0) } ?? request, timeZone: store.list.value?.timeZone ?? "UTC", store: store)
        }
        .sheet(isPresented: $composing) {
            TimeOffForm(store: store, timeZone: store.list.value?.timeZone ?? TimeZone.current.identifier) {
                filter = .waiting
                show("Request sent. Your manager will see it.")
            }
        }
    }

    private var subtitle: Text {
        guard let list = store.list.value else { return Text(verbatim: " ") }
        return list.waiting.isEmpty ? Text("Nothing waiting") : list.waiting.count == 1 ? Text("1 waiting for a decision") : Text("\(list.waiting.count) waiting for a decision")
    }

    private var filterSwitch: some View {
        let list = store.list.value
        return HStack(spacing: 4) {
            segment(.waiting, title: Text("Waiting"), count: list?.waiting.count)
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
                title
                if let count, count > 0 {
                    Text("\(count)").font(NV.Font.inter(12, .bold, relativeTo: .caption)).monospacedDigit()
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

    @ViewBuilder private func listCard(_ list: TimeOffList) -> some View {
        let rows = filter == .waiting ? list.waiting : list.decided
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
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, request in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                    Button { opened = request } label: { TimeOffRow(request: request) }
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
        withAnimation(Motion.arrive) { sentNote = note }
        UIAccessibility.post(notification: .announcement, argument: String(localized: "Request sent"))
        Task {
            try? await Task.sleep(for: .seconds(5))
            withAnimation(Motion.leave) { sentNote = nil }
        }
    }
}

/// The ways to ask. Time off opens the form; shift changes start from a shift.
struct AskCard: View {
    let newTimeOff: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: newTimeOff) {
                CardRow(leading: { RowGlyph(name: "timeOff", tone: .info) }, title: Text("Request time off"),
                        detail: Text("A day, several days or part of a day"), trailing: {
                    Icon("plus", size: 16).foregroundStyle(NV.Color.teal)
                        .frame(width: 36, height: 36).background(Circle().fill(NV.Color.teal50))
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("requests.newTimeOff")
        }
        .card(padding: 0)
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
            Text(verbatim: Format.monthShort(iso)).font(NV.Font.inter(10.5, .bold, relativeTo: .caption2)).foregroundStyle(NV.Color.grey).tracking(0.4)
            Text(verbatim: Format.dayNumber(iso)).font(NV.Font.inter(17, .bold, relativeTo: .headline)).foregroundStyle(NV.Color.ink).monospacedDigit()
        }
        .frame(width: side, height: side)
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
