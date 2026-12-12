import SwiftUI
import NevoraEmployeeKit

/// One person's paid time off: each balance, its history, and adjustments. Only adjustments are made from the phone;
/// opening balances, earned time and carryover stay on the web.
struct TimeOffBalanceView: View {
    let employeeId: String
    let name: String
    @Environment(AppModel.self) private var app
    @State private var store: TimeOffBalanceStore?
    @State private var adjusting: OwnerTimeOffBalance.Balance?
    @State private var saved: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Time off balance"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.balance.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .sheet(item: $adjusting) { balance in
            if let store, let read = store.balance.value {
                AdjustTimeOffSheet(store: store, balance: balance, name: name, checkedOn: read.checkedOn) { text in
                    withMotion(Motion.arrive) { saved = text }
                }
            }
        }
        .task {
            if store == nil { store = TimeOffBalanceStore(app: app, employeeId: employeeId) }
            if store?.balance.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.balance")
    }

    @ViewBuilder private func content(_ store: TimeOffBalanceStore) -> some View {
        if let read = store.balance.value {
            if let error = store.balance.error {
                StaleNote(error: error, stale: Text("This didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("balance.saved") }
            let shown = read.balances.filter(\.enabled)
            if shown.isEmpty {
                StatePanel(tone: .info, title: Text("Paid time off isn’t set up for your company."), message: Text("Set it up on the web."))
            } else {
                balances(shown).arrive(0)
                history(read).arrive(1)
            }
        } else if let error = store.balance.error {
            if error == .notFound {
                StatePanel(tone: .info, title: Text("\(name) has no time off balance."))
            } else {
                LoadProblem(error: error, failed: Text("The balance didn’t load.")) { await store.load() }
            }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    private func balances(_ list: [OwnerTimeOffBalance.Balance]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: name))
            ForEach(Array(list.enumerated()), id: \.element.id) { index, balance in
                if index > 0 { RowDivider() }
                // The whole row opens Adjust (Jose, Dec 7: no white pill at the row's end). A row that can't be
                // adjusted here has no chevron and says why below.
                let row = HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: balance.label).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(verbatim: BalanceText.amount(balance.balanceMinutes, fullDay: balance.fullDayMinutes))
                            .font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                            .contentTransition(.numericText())
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if balance.canAdjust { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                .frame(minHeight: NV.target)
                .contentShape(Rectangle())
                if balance.canAdjust {
                    Button { saved = nil; adjusting = balance } label: { row }
                        .buttonStyle(RowPressStyle())
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(verbatim: "\(balance.label), \(BalanceText.amount(balance.balanceMinutes, fullDay: balance.fullDayMinutes))"))
                        .accessibilityHint(Text("Add or remove time"))
                        .accessibilityInputLabels([Text("Adjust \(balance.label)"), Text(verbatim: balance.label)])
                        .accessibilityAddTraits(.isButton)
                        .accessibilityIdentifier("balance.adjust.\(balance.code)")
                } else {
                    row.accessibilityElement(children: .combine)
                }
                if !balance.canAdjust {
                    Text("This policy changed. Adjust it on the web.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        .padding(.horizontal, NV.Space.inset).padding(.bottom, 10)
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("balance.list")
    }

    private func history(_ read: OwnerTimeOffBalance) -> some View {
        let labels = Dictionary(read.balances.map { ($0.code, $0.label) }, uniquingKeysWith: { first, _ in first })
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("History"))
            if read.entries.isEmpty { InsetNote(icon: "timeOff", title: Text("Nothing recorded yet.")) }
            ForEach(Array(read.entries.enumerated()), id: \.element.id) { index, entry in
                if index > 0 { RowDivider() }
                // At accessibility sizes the amount moves under the words, so "Vacaciones" keeps whole words.
                CardRow(leading: { EmptyView() }, title: Text(verbatim: Dotted.join([BalanceText.kind(entry.kind), labels[entry.policyCode]])),
                        detail: Text(verbatim: [Format.longDay(entry.effectiveDate), entry.note].compactMap { $0 }.joined(separator: "\n")), stacksTrailing: true, trailing: {
                    Text(verbatim: BalanceText.signed(entry.minutes)).font(NV.Font.bodyStrong).monospacedDigit()
                        .foregroundStyle(entry.minutes < 0 ? NV.Color.red : NV.Color.green)
                })
                .accessibilityElement(children: .combine)
            }
            if read.historyTruncated {
                Text("Older entries are on the web.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("balance.history")
    }
}

enum BalanceText {
    /// "48 h (6 days)" when a full day is known, else hours.
    static func amount(_ minutes: Int, fullDay: Int?) -> String {
        let hours = String(localized: "\(Format.hours(minutes: minutes))\u{00A0}h")
        guard let fullDay, fullDay > 0, minutes % fullDay == 0 else { return hours }
        let days = minutes / fullDay
        return days == 1 ? String(localized: "\(hours) (1 day)") : String(localized: "\(hours) (\(days) days)")
    }

    static func signed(_ minutes: Int) -> String {
        (minutes < 0 ? "−" : "+") + String(localized: "\(Format.hours(minutes: abs(minutes)))\u{00A0}h")
    }

    static func kind(_ raw: String) -> String {
        switch raw.lowercased() {
        case "opening": String(localized: "Opening balance")
        case "earned", "accrual": String(localized: "Earned")
        case "carryover": String(localized: "Carried over")
        case "adjustment": String(localized: "Adjustment")
        case "used", "usage": String(localized: "Used")
        default: String(localized: "Change")
        }
    }
}

/// Adds time to a balance or removes it, with a note and the date it counts from (today or earlier).
struct AdjustTimeOffSheet: View {
    let store: TimeOffBalanceStore
    let balance: OwnerTimeOffBalance.Balance
    let name: String
    let checkedOn: String
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var adding = true
    @State private var hours = ""
    @State private var date = Date()
    @State private var note = ""
    @State private var problem: Problem?
    @State private var confirming = false
    @State private var lastDraft: TimeOffAdjustmentDraft?
    @State private var openDate: String?
    @State private var discarding = false

    private static let utc = TimeZone(identifier: "UTC")!
    /// Hours or a note typed: Close and swipe-down ask first (independent review, Dec 9, 2026).
    private var dirty: Bool {
        !store.adjusting && !(hours.trimmingCharacters(in: .whitespaces).isEmpty && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    var body: some View {
        SheetScaffold(title: Text(verbatim: balance.label), close: { if dirty { discarding = true } else { dismiss() } }) {
            Text("\(name) has \(BalanceText.amount(balance.balanceMinutes, fullDay: balance.fullDayMinutes)).")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink2)
            VStack(alignment: .leading, spacing: 14) {
                SegmentedChoice(label: Text("Adjust"), selection: $adding,
                                options: [.init(value: true, title: Text("Add time")), .init(value: false, title: Text("Remove time"))],
                                id: "adjust.direction")
                VStack(alignment: .leading, spacing: 6) {
                    Text("Hours").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                    // The hint wraps instead of iOS's one-line placeholder, which the accessibility audit read as
                    // clipped on an iPhone SE (UI-12, Dec 12, 2026), as on the note below.
                    TextField("", text: $hours)
                        .keyboardType(.decimalPad)
                        .wrappingHint(Text("For example, 8"), showing: hours.isEmpty)
                        .font(NV.Font.body).foregroundStyle(NV.Color.ink).monospacedDigit()
                        .padding(.horizontal, 14).padding(.vertical, 12).frame(minHeight: NV.touch)
                        .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                        .accessibilityIdentifier("adjust.hours")
                }
                // One row in the field style, like Hours and Note: the day in teal opens a day wheel (no grey pill).
                TimeRow(label: "Counts from", date: $date, range: Date.distantPast...maxDate, day: "", timeZone: "UTC",
                        id: "adjust.date", open: $openDate, dateOnly: true)
                    .padding(.horizontal, 14)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                .environment(\.timeZone, Self.utc)
                .tint(NV.Color.teal)
                VStack(alignment: .leading, spacing: 6) {
                    FieldHeader(title: Text("Note"), tag: Text("Required"), count: note.count, limit: 500)
                    TextField(text: $note, prompt: Text(verbatim: ""), axis: .vertical) { Text("For example, an agreed day off") }
                        .lineLimit(2...4)
                        .wrappingHint(Text("For example, an agreed day off"), showing: note.isEmpty)
                        .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        .padding(14)
                        .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                        .accessibilityIdentifier("adjust.note")
                }
            }
            .card(padding: 18)
            if let problem { ProblemNote(problem: problem).dropIn() }
            Button { confirming = true } label: {
                CommandLabel(phase: store.adjusting ? .busy : .idle) { Text(adding ? "Add time" : "Remove time") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.adjusting))
            .disabled(store.adjusting || minutes == nil || note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .accessibilityIdentifier("adjust.save")
            .confirmation(Text(adding ? "Add \(hours) h to \(balance.label)?" : "Remove \(hours) h from \(balance.label)?"), isPresented: $confirming) {
                Button(adding ? "Add time" : "Remove time") { Task { await send() } }
                Button("Not now", role: .cancel) {}
            } message: { Text("It shows in \(name)’s history with your note.") }
            StillWorking(busy: store.adjusting)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: store.adjusting, asking: $discarding) { dismiss() }
        .onAppear { date = maxDate }
    }

    /// The workplace's today, as read with the balance: an adjustment can't be dated after it.
    private var maxDate: Date {
        var c = Calendar(identifier: .gregorian); c.timeZone = Self.utc
        let p = checkedOn.split(separator: "-").compactMap { Int($0) }
        return p.count == 3 ? c.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) ?? .now : .now
    }

    /// Whole minutes from the hours typed, in the person's own decimal style; nil until it's a positive amount.
    private var minutes: Int? {
        let f = NumberFormatter(); f.locale = Format.locale; f.numberStyle = .decimal
        guard let value = f.number(from: hours.trimmingCharacters(in: .whitespaces))?.doubleValue ?? Double(hours), value > 0, value <= 8760 else { return nil }
        return Int((value * 60).rounded())
    }

    private func dayString() -> String {
        var c = Calendar(identifier: .gregorian); c.timeZone = Self.utc
        let d = c.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
    }

    private func send() async {
        problem = nil
        guard let minutes else { problem = .refused(String(localized: "Enter the hours.")); return }
        let signedMinutes = adding ? minutes : -minutes
        let make = { (id: UUID) in TimeOffAdjustmentDraft(employeeId: store.employeeId, balance: balance, effectiveDate: dayString(), minutes: signedMinutes, note: note, operationId: id) }
        // The same adjustment sent again reuses its operation ID, so it's added once.
        let draft = lastDraft.flatMap { make($0.operationId) == $0 ? $0 : nil } ?? make(UUID())
        lastDraft = draft
        if draft.problem == "note" { problem = .refused(String(localized: "Add a note of up to 500 characters.")); return }
        switch await store.adjust(draft) {
        case .success(.done):
            saved(adding ? String(localized: "Added \(Format.hours(minutes: minutes)) h to \(balance.label).")
                         : String(localized: "Removed \(Format.hours(minutes: minutes)) h from \(balance.label)."))
            dismiss()
        case .success(.changed):
            lastDraft = nil
            problem = .refused(String(localized: "It didn’t save. The balance can’t go below zero or be dated after today. Check and try again."))
        case .success(.refused): problem = .refused(String(localized: "This adjustment can’t be made from the phone. Use the web."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be added twice."))
        }
    }
}
