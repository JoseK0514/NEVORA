import SwiftUI
import NevoraEmployeeKit

/// One request waiting on the Owner, of any kind.
enum OwnerItem: Identifiable, Equatable {
    case timeOff(OwnerTimeOff), change(OwnerShiftChange), fix(OwnerTimeFix)
    var id: String {
        switch self { case .timeOff(let t): "t-\(t.id)"; case .change(let c): "c-\(c.id)"; case .fix(let f): "f-\(f.id)" }
    }
    var employeeName: String {
        switch self { case .timeOff(let t): t.employeeName; case .change(let c): c.employeeName; case .fix(let f): f.employeeName }
    }
}

/// Owner Requests: what waits on the Owner, by kind, each opened to decide. The server keeps every rule and checks the
/// request again on each decision; a kind it couldn't read says so instead of looking empty.
struct OwnerRequestsView: View {
    let store: OwnerStore
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var opened: OwnerItem?
    @State private var decided: LocalizedStringKey?

    var body: some View {
        HeroScreen(refresh: { await store.loadRequests() }) {
            HeroTopBar()
            HeroTitle(title: Text("Requests"), sub: subtitle).padding(.top, 10)
        } content: {
            if let decided {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text(decided), trailing: { EmptyView() })
                    .card(padding: 0).accessibilityElement(children: .combine).dropIn()
                    .accessibilityIdentifier("owner.requests.decided")
            }
            if let requests = store.requests.value {
                if let error = store.requests.error {
                    StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                               title: Text(error == .offline ? "You’re offline." : "Requests didn’t refresh."),
                               message: Text("You’re seeing what loaded earlier."), actionTitle: "Try again") { await store.loadRequests() }
                }
                if requests.waitingCount == 0 && !hasUnavailable(requests) {
                    StatePanel(tone: .success, title: Text("You’re all caught up"), message: Text("New requests show up here."))
                        .arrive(0).accessibilityIdentifier("owner.requests.empty")
                } else {
                    section(Text("Time off"), requests.timeOff.items.map(OwnerItem.timeOff), unavailable: requests.timeOff == .unavailable, id: "timeOff").arrive(0)
                    section(Text("Shift changes"), requests.shiftChanges.items.map(OwnerItem.change), unavailable: requests.shiftChanges == .unavailable, id: "shiftChanges").arrive(1)
                    section(Text("Time fixes"), requests.timeFixes.items.map(OwnerItem.fix), unavailable: requests.timeFixes == .unavailable, id: "timeFixes").arrive(2)
                }
                history.arrive(3)
                FreshnessLine(updated: requests.observedAt, offline: store.requests.error == .offline).frame(maxWidth: .infinity)
            } else if let error = store.requests.error {
                StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                           title: Text(error == .offline ? "You’re offline." : "Requests didn’t load."),
                           message: Text(error == .offline ? "Connect to see what’s waiting." : "Try again in a moment."),
                           actionTitle: "Try again") { await store.loadRequests() }
            } else {
                RequestsSkeleton()
            }
        }
        .task { if store.requests.value == nil { await store.loadRequests() } }
        .animation(Motion.arrive, value: store.requests.value)
        .animation(Motion.arrive, value: decided)
        .sheet(item: $opened) { item in
            OwnerDecisionSheet(item: item, timeZone: store.requests.value?.timeZone ?? "UTC", store: store) { outcome in
                decided = outcome
                Task { try? await Task.sleep(for: .seconds(4)); withAnimation(Motion.arrive) { decided = nil } }
            }
        }
    }

    private var subtitle: Text {
        guard let count = store.requests.value?.waitingCount else { return Text(verbatim: " ") }
        return count == 0 ? Text("Nothing waiting") : Text("\(count) waiting")
    }

    private func hasUnavailable(_ r: OwnerRequests) -> Bool {
        r.timeOff == .unavailable || r.shiftChanges == .unavailable || r.timeFixes == .unavailable
    }

    @ViewBuilder
    private func section(_ title: Text, _ items: [OwnerItem], unavailable: Bool, id: String) -> some View {
        if unavailable || !items.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: title) { if !items.isEmpty { CountPill(count: items.count) } }
                if unavailable {
                    InsetNote(icon: "warning", tone: .warning, title: Text("These didn’t load."), detail: Text("Pull down to try again."))
                        .padding(.horizontal, 12).padding(.bottom, 12)
                }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                    Button { opened = item } label: { OwnerItemRow(item: item, timeZone: store.requests.value?.timeZone ?? "UTC") }
                        .buttonStyle(RowPressStyle())
                        .accessibilityIdentifier("owner.request.\(item.id)")
                }
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.requests.\(id)")
        }
    }

    private var history: some View {
        Button { openURL(app.client.webOrigin.endpoint("/app/requests/hub")) } label: {
            CardRow(leading: { RowGlyph(name: "requests") }, title: Text("Decided requests"), detail: Text("History and every request on the web"), trailing: {
                Icon("external", size: 15).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .card(padding: 0)
        .accessibilityHint(Text("Opens in Safari"))
        .accessibilityIdentifier("owner.web.requests")
    }
}

/// Date key, who asked, and what for.
struct OwnerItemRow: View {
    let item: OwnerItem
    let timeZone: String
    var body: some View {
        CardRow(leading: { DateKey(iso: date) }, title: Text(verbatim: item.employeeName), detail: Text(verbatim: detail), trailing: {
            if blocked { StatusChip(text: "Check", tone: .wait) } else { Icon("caretRight", size: 14).foregroundStyle(NV.Color.grey) }
        })
        .accessibilityElement(children: .combine)
    }

    private var date: String {
        switch item {
        case .timeOff(let t): t.startDate
        case .change(let c): c.shift.date
        case .fix(let f): Format.instantISODay(f.proposedStartAt, timeZone: timeZone)
        }
    }

    private var blocked: Bool {
        switch item { case .timeOff: false; case .change(let c): !c.canApprove; case .fix(let f): !f.canDecide }
    }

    private var detail: String {
        switch item {
        case .timeOff(let t): Dotted.join([String(localized: "Time off"), Format.dateRange(t.startDate, t.endDate), OwnerText.span(t)])
        case .change(let c): Dotted.join([OwnerText.kind(c), Format.timeRange(c.shift.startTime, c.shift.endTime)])
        case .fix(let f): Dotted.join([OwnerText.fixKind(f.kind), "\(Format.clock(f.proposedStartAt, timeZone: timeZone)) – \(Format.clock(f.proposedEndAt, timeZone: timeZone))"])
        }
    }
}

/// One request to decide: what was asked, then Approve or Decline. Declining time off or a time fix can carry a note
/// to the person. The server checks the request again; what it answers is what the sheet shows.
struct OwnerDecisionSheet: View {
    let item: OwnerItem
    let timeZone: String
    let store: OwnerStore
    let decided: (LocalizedStringKey) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var confirming: Bool?
    @State private var declining = false
    @State private var note = ""
    @State private var problem: String?
    @State private var finished: Bool?
    /// The decision in flight: true for Approve, false for Decline.
    @State private var sending: Bool?
    @State private var operation = UUID()
    @FocusState private var noteFocused: Bool

    var body: some View {
        SheetScaffold(title: Text(verbatim: item.employeeName), close: { dismiss() }) {
            HStack { StatusChip(text: chip, tone: .wait); Spacer() }
            details
            if let notice = blockedNotice {
                InsetNote(icon: "warning", tone: .warning, title: Text(verbatim: notice)).card(padding: 0)
            }
            if declining { noteField.stepIn() }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
            actions
        }
        .animation(Motion.arrive, value: declining)
        .animation(Motion.arrive, value: problem)
        .animation(Motion.arrive, value: finished)
        .sensoryFeedback(.success, trigger: finished) { _, now in now != nil }
        .sensoryFeedback(.warning, trigger: problem) { _, now in now != nil }
        .sensoryFeedback(.impact(weight: .light), trigger: confirming) { _, now in now != nil }
        .confirmationDialog(Text(confirming == true ? "Approve this request?" : "Decline this request?"),
                            isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }), titleVisibility: .visible) {
            if let approve = confirming {
                Button(approve ? "Approve" : "Decline", role: approve ? nil : .destructive) { Task { await decide(approve) } }
                Button("Not now", role: .cancel) {}
            }
        } message: {
            if confirming == true, let other = swapPartner {
                Text("\(item.employeeName) and \(other) get a notification.")
            } else {
                Text("\(item.employeeName) gets a notification.")
            }
        }
    }

    /// The other person in an approved swap; the server notifies both of them.
    private var swapPartner: String? {
        if case .change(let c) = item, c.kind == "swap" { c.otherName } else { nil }
    }

    // MARK: Details

    @ViewBuilder private var details: some View {
        switch item {
        case .timeOff(let t):
            VStack(spacing: 0) {
                DetailRow(label: "When", value: Text(verbatim: Dotted.join([Format.dateRange(t.startDate, t.endDate), OwnerText.span(t)])))
                if let label = t.ptoPolicyLabel {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Paid time off", value: Text(verbatim: Dotted.join([label, t.ptoMinutes.map { String(localized: "\(Format.hours(minutes: $0)) h") }])))
                }
                if let reason = t.reason, !reason.isEmpty {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Their note", value: Text(verbatim: reason))
                }
            }
            .card(padding: 0)
        case .change(let c):
            VStack(alignment: .leading, spacing: 6) {
                Text(c.kind == "swap" ? "\(c.employeeName) gives" : "Shift").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                ShiftSummaryCard(date: c.shift.date, start: c.shift.startTime, end: c.shift.endTime, detail: Dotted.join([c.shift.positionName, c.shift.locationName]))
            }
            if let other = c.otherShift {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(c.otherName ?? String(localized: "Teammate")) gives").font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
                    ShiftSummaryCard(date: other.date, start: other.startTime, end: other.endTime, detail: Dotted.join([other.positionName, other.locationName]))
                }
            }
            if c.kind == "cover" || c.isCantWork {
                VStack(spacing: 0) {
                    if c.kind == "cover", let name = c.otherName { DetailRow(label: "Covered by", value: Text(verbatim: name)) }
                    if let code = c.reasonCode { DetailRow(label: "Reason", value: Text(OwnerText.reason(code))) }
                    if let note = c.note, !note.isEmpty {
                        RowDivider(inset: NV.Space.inset)
                        DetailRow(label: "Their note", value: Text(verbatim: note))
                    }
                }
                .card(padding: 0)
            }
        case .fix(let f):
            VStack(spacing: 0) {
                DetailRow(label: "Day", value: Text(verbatim: Format.instantDayLong(f.proposedStartAt, timeZone: timeZone)))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Recorded", value: Text(verbatim: recorded(f)))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Requested time", value: Text(verbatim: Dotted.join([range(f.proposedStartAt, f.proposedEndAt), f.breakName])))
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Their reason", value: Text(verbatim: f.reason))
            }
            .card(padding: 0)
        }
    }

    private func range(_ a: Date, _ b: Date) -> String { "\(Format.clock(a, timeZone: timeZone)) – \(Format.clock(b, timeZone: timeZone))" }
    private func recorded(_ f: OwnerTimeFix) -> String {
        guard let start = f.originalStartAt, let end = f.originalEndAt else { return String(localized: "Nothing recorded") }
        return range(start, end)
    }

    private var chip: LocalizedStringKey {
        switch item {
        case .timeOff: "Time off"
        case .change(let c): c.isCantWork ? "Can’t work" : c.kind == "swap" ? "Swap" : "Cover"
        case .fix: "Time fix"
        }
    }

    /// Why Approve is off, from the server's own check.
    private var blockedNotice: String? {
        switch item {
        case .timeOff: nil
        case .change(let c): c.canApprove ? nil : (c.notice ?? String(localized: "This can’t be approved right now. Open it on the web to see why."))
        case .fix(let f): f.canDecide ? nil : f.baseChanged ? String(localized: "The recorded time changed after this request was sent. Check it on the web.")
            : String(localized: "This fix is about you, so someone else decides it.")
        }
    }

    private var canApprove: Bool {
        switch item { case .timeOff: true; case .change(let c): c.canApprove; case .fix(let f): f.canDecide }
    }
    private var canDecline: Bool {
        switch item { case .timeOff, .change: true; case .fix(let f): f.canDecide }
    }
    private var takesNote: Bool { if case .change = item { false } else { true } }

    // MARK: Note and actions

    private var noteField: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Note for \(item.employeeName)").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                Text("Optional").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                Spacer()
                Text(verbatim: "\(note.count)/\(OwnerDecision.noteLimit)").font(NV.Font.meta).monospacedDigit()
                    .foregroundStyle(note.count > OwnerDecision.noteLimit ? NV.Color.red : NV.Color.grey)
            }
            TextField(text: $note, axis: .vertical) { Text("Why it can’t be approved") }
                .lineLimit(3...5).focused($noteFocused)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .padding(14)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                .accessibilityIdentifier("owner.decision.note")
        }
        .card(padding: 18)
    }

    @ViewBuilder private var actions: some View {
        let busy = store.working.contains(requestId)
        if declining {
            Button { confirming = false } label: {
                CommandLabel(phase: finished == false ? .done : sending == false ? .busy : .idle, tint: NV.Color.red) { Text("Decline request") }
            }
            .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.35)))
            .disabled(busy || finished != nil || note.count > OwnerDecision.noteLimit)
            .accessibilityIdentifier("owner.decision.confirmDecline")
            Button("Back") { declining = false; noteFocused = false }
                .buttonStyle(QuietButtonStyle()).disabled(busy || finished != nil)
        } else {
            if canApprove {
                Button { confirming = true } label: {
                    CommandLabel(phase: finished == true ? .done : sending == true ? .busy : .idle) { Text("Approve") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: sending == true || finished == true))
                .disabled(busy || finished != nil)
                .accessibilityIdentifier("owner.decision.approve")
            }
            if canDecline {
                Button {
                    if takesNote { declining = true; noteFocused = true } else { confirming = false }
                } label: {
                    CommandLabel(phase: finished == false ? .done : sending == false ? .busy : .idle, tint: NV.Color.red) { Text("Decline") }
                }
                .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
                .disabled(busy || finished != nil)
                .accessibilityIdentifier("owner.decision.decline")
            }
        }
    }

    private var requestId: String {
        switch item { case .timeOff(let t): t.id; case .change(let c): c.id; case .fix(let f): f.id }
    }

    private func decide(_ approve: Bool) async {
        problem = nil
        sending = approve
        defer { sending = nil }
        let decision: OwnerDecision = switch item {
        case .timeOff(let t): .timeOff(requestId: t.id, approve: approve, note: note)
        case .change(let c): .shiftChange(c, approve: approve, operationId: operation)
        case .fix(let f): .timeFix(f, approve: approve, note: approve ? nil : note, operationId: operation)
        }
        switch await store.decide(decision) {
        case .success(.done):
            finished = approve
            UIAccessibility.post(notification: .announcement, argument: approve ? String(localized: "Approved") : String(localized: "Declined"))
            try? await Task.sleep(for: .milliseconds(650))
            if approve, let other = swapPartner {
                decided("Approved. \(item.employeeName) and \(other) get a notification.")
            } else {
                decided(approve ? "Approved. \(item.employeeName) gets a notification." : "Declined. \(item.employeeName) gets a notification.")
            }
            dismiss()
        case .success(.changed):
            operation = UUID()
            problem = String(localized: "This request changed. Close it and check it again.")
        case .success(.refused(let code)):
            operation = UUID()
            problem = OwnerText.refusal(code)
        case .failure(.offline):
            problem = String(localized: "You’re offline. Nothing was sent.")
        default:
            problem = String(localized: "We couldn’t confirm it. Try again. It won’t go through twice.")
        }
    }
}

enum OwnerText {
    static func span(_ t: OwnerTimeOff) -> String {
        if let s = t.startTime, let e = t.endTime { return Format.timeRange(s, e) }
        let days = Calendar.utc.dateComponents([.day], from: day(t.startDate), to: day(t.endDate)).day.map { $0 + 1 } ?? 1
        return days == 1 ? String(localized: "All day") : String(localized: "\(days) days")
    }

    private static func day(_ iso: String) -> Date {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return .now }
        return Calendar.utc.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) ?? .now
    }

    static func kind(_ c: OwnerShiftChange) -> String {
        c.isCantWork ? String(localized: "Can’t work") : c.kind == "swap" ? String(localized: "Swap") : String(localized: "Cover")
    }

    static func fixKind(_ kind: String) -> String {
        switch kind {
        case "BREAK_BOUNDARY": String(localized: "Break time")
        case "MISSING_ENTRY": String(localized: "Missing shift")
        default: String(localized: "Clock in or out")
        }
    }

    static func reason(_ code: String) -> LocalizedStringKey {
        switch code {
        case "ILLNESS": "Illness"
        case "FAMILY_EMERGENCY": "Family emergency"
        case "TRANSPORTATION": "Transportation"
        case "SCHOOL": "School conflict"
        case "PERSONAL_EMERGENCY": "Personal emergency"
        default: "Other"
        }
    }

    static func refusal(_ code: String) -> String {
        switch code {
        case "pto_balance": String(localized: "There isn’t enough paid time off left for this request.")
        case "pto_overlap": String(localized: "This overlaps time off that’s already approved.")
        case "self_review": String(localized: "This request is about you, so someone else decides it.")
        case "stale_source": String(localized: "The recorded time changed. Close it and check it again.")
        case "overlap": String(localized: "That time overlaps other recorded time.")
        case "finalized_period": String(localized: "That week is final, so it can’t change here.")
        case "TERMINAL": String(localized: "This request is already closed.")
        default: String(localized: "This can’t be decided here right now. Open it on the web to see why.")
        }
    }
}
