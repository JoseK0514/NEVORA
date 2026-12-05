import SwiftUI
import NevoraEmployeeKit

/// One request: what was asked, what was decided, and Withdraw while it waits. Every change comes from the server.
struct TimeOffDetail: View {
    let request: TimeOffRequest
    let timeZone: String
    let store: TimeOffStore
    @Environment(\.dismiss) private var dismiss
    @State private var askWithdraw = false
    @State private var problem: String?
    @State private var withdrawTaps = 0
    @State private var withdrawn = false

    var body: some View {
        SheetScaffold(title: Text(verbatim: Format.dateRange(request.startDate, request.endDate)), close: { dismiss() }) {
            HStack { TimeOffChip(status: request.status); Spacer() }
            VStack(spacing: 0) {
                DetailRow(label: "When", value: Text(verbatim: TimeOffText.span(request)))
                if let pto = request.paidTimeOff {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Paid time off", value: Text(verbatim: Dotted.join([pto.label, String(localized: "\(Format.hours(minutes: pto.minutes)) h")])))
                }
                if let note = request.note, !note.isEmpty {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Your note", value: Text(verbatim: note))
                }
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: "Requested", value: Text(verbatim: Format.instantDay(request.requestedAt, timeZone: timeZone)))
            }
            .card(padding: 0)

            if request.status != .pending {
                VStack(spacing: 0) {
                    DetailRow(label: decisionLabel, value: Text(verbatim: Dotted.join([request.decidedAt.map { Format.instantDay($0, timeZone: timeZone) }, request.decidedBy])))
                    if let note = request.declineNote, !note.isEmpty {
                        RowDivider(inset: NV.Space.inset)
                        DetailRow(label: "Manager’s note", value: Text(verbatim: note))
                    }
                }
                .card(padding: 0)
            }

            if let problem {
                StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn()
            }

            if request.canWithdraw {
                let busy = store.working.contains(request.id)
                Button { askWithdraw = true } label: {
                    CommandLabel(phase: withdrawn ? .done : busy ? .busy : .idle, tint: NV.Color.red) {
                        HStack(spacing: 8) { Icon("trash", size: 17); Text("Withdraw request") }
                    }
                }
                .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
                .disabled(busy || withdrawn)
                .accessibilityIdentifier("timeOff.withdraw")
                Text("Your manager won’t need to decide it.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .frame(maxWidth: .infinity)
            }
        }
        .sensoryFeedback(.warning, trigger: withdrawTaps)
        .sensoryFeedback(.success, trigger: withdrawn) { _, now in now }
        .sensoryFeedback(.impact(weight: .light), trigger: askWithdraw) { _, now in now }
        .animation(Motion.arrive, value: problem)
        .confirmationDialog(Text("Withdraw this request?"), isPresented: $askWithdraw, titleVisibility: .visible) {
            Button("Withdraw request", role: .destructive) { Task { await withdraw() } }
            Button("Keep request", role: .cancel) {}
        } message: {
            Text(verbatim: Format.dateRange(request.startDate, request.endDate))
        }
    }

    private var decisionLabel: LocalizedStringKey {
        switch request.status {
        case .approved: "Approved"
        case .denied: "Declined"
        case .withdrawn: "Withdrawn"
        default: "Cancelled"
        }
    }

    private func withdraw() async {
        problem = nil
        switch await store.withdraw(request) {
        case .success(.done):
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Request withdrawn"))
            withdrawn = true
            try? await Task.sleep(for: .milliseconds(650))
            dismiss()
        case .success(.changed):
            problem = String(localized: "This request changed. Check it again."); withdrawTaps += 1
        case .success(.refused):
            problem = String(localized: "This request can’t be withdrawn now."); withdrawTaps += 1
        case .failure(.offline):
            problem = String(localized: "You’re offline. Try again when you’re back online."); withdrawTaps += 1
        default:
            problem = String(localized: "We couldn’t withdraw it yet. Try again."); withdrawTaps += 1
        }
    }
}

/// Ask for time off: all day or part of a day, the dates, an optional note. The app checks what it can; the server decides.
struct TimeOffForm: View {
    let store: TimeOffStore
    let timeZone: String
    let sent: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var partOfDay = false
    @State private var start = Date.now
    @State private var end = Date.now
    @State private var from = TimeOffForm.clock(9)
    @State private var to = TimeOffForm.clock(13)
    @State private var note = ""
    /// One request ID per form, so every retry of this request is the same request.
    @State private var requestId = UUID()
    @State private var problem: String?
    @State private var sending = false
    @State private var delivered = false
    @State private var refusals = 0

    var body: some View {
        SheetScaffold(title: Text("Request time off"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 18) {
                DayKindToggle(partOfDay: $partOfDay)
                if partOfDay {
                    FormDate(label: "Day", date: $start, minimum: today)
                    HStack(spacing: 12) {
                        FormTime(label: "From", time: $from)
                        FormTime(label: "To", time: $to)
                    }
                } else {
                    FormDate(label: "First day", date: $start, minimum: today)
                    FormDate(label: "Last day", date: $end, minimum: start)
                }
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text("Note for your manager").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                        Text("Optional").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        Spacer()
                        Text("\(note.count)/250").font(NV.Font.meta).monospacedDigit()
                            .foregroundStyle(note.count > 250 ? NV.Color.red : NV.Color.grey)
                            .contentTransition(.numericText(value: Double(note.count))).animation(.snappy(duration: 0.2), value: note.count)
                    }
                    TextField(text: $note, axis: .vertical) { Text("A short reason") }
                        .lineLimit(3...5)
                        .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        .padding(14)
                        .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                        .accessibilityIdentifier("timeOff.note")
                }
            }
            .card(padding: 18)
            .animation(Motion.arrive, value: partOfDay)

            if let problem {
                StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn()
            }

            Button { Task { await send() } } label: {
                CommandLabel(phase: delivered ? .done : sending ? .busy : .idle) { Text("Send request") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: sending || delivered))
            .disabled(sending || delivered)
            .accessibilityLabel(Text(sending ? "Sending request" : "Send request"))
            .accessibilityIdentifier("timeOff.send")
        }
        .interactiveDismissDisabled(sending)
        .onAppear { start = today; end = today }
        .sensoryFeedback(.warning, trigger: refusals)
        .sensoryFeedback(.selection, trigger: partOfDay)
        .animation(Motion.arrive, value: problem)
        .onChange(of: start) { _, value in if end < value { end = value } }
        .onChange(of: draftKey) { _, _ in requestId = UUID(); problem = nil }
    }

    private var today: Date { CalendarMath.date(Format.today(in: timeZone)) ?? .now }

    /// Any change to what is asked makes it a new request.
    private var draftKey: String { "\(partOfDay)|\(iso(start))|\(iso(end))|\(hhmm(from))|\(hhmm(to))|\(note)" }

    private var draft: TimeOffDraft {
        partOfDay
            ? TimeOffDraft(requestId: requestId, startDate: iso(start), endDate: iso(start), startTime: hhmm(from), endTime: hhmm(to), note: note)
            : TimeOffDraft(requestId: requestId, startDate: iso(start), endDate: iso(end), note: note)
    }

    private func send() async {
        let draft = draft
        switch draft.problem {
        case .endBeforeStart?: return refuse(String(localized: partOfDay ? "End after the start time." : "Pick a last day on or after the first day."))
        case .partialDayNeedsOneDate?: return refuse(String(localized: "For part of a day, pick a single day."))
        case .noteTooLong?: return refuse(String(localized: "Keep the note to 250 characters."))
        case nil: break
        }
        sending = true
        defer { sending = false }
        switch await store.submit(draft) {
        case .success(.done):
            delivered = true
            try? await Task.sleep(for: .milliseconds(450))
            sent()
            dismiss()
        case .success(.changed):
            refuse(String(localized: "Something changed. Check the dates and send again."))
            requestId = UUID()
        case .success(.refused(let reason)):
            refuse(reason == "disabled" ? String(localized: "Time-off requests are turned off at your workplace.") : String(localized: "This request can’t be sent. Check the dates."))
        case .failure(.offline):
            refuse(String(localized: "You’re offline. Your request wasn’t sent."))
        case .failure(.invalid):
            refuse(String(localized: "Check the dates and times, then send again."))
        default:
            refuse(String(localized: "We couldn’t confirm it was sent. Send again: it won’t be sent twice."))
        }
    }

    private func refuse(_ message: String) {
        withAnimation(Motion.arrive) { problem = message }
        refusals += 1
        UIAccessibility.post(notification: .announcement, argument: message)
    }

    private func iso(_ date: Date) -> String { CalendarMath.iso(date) }
    private func hhmm(_ date: Date) -> String {
        let c = Calendar.utc.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
    static func clock(_ hour: Int) -> Date { Calendar.utc.date(from: DateComponents(year: 2026, month: 1, day: 1, hour: hour)) ?? .now }
}

// MARK: Form parts

/// All day / Part of day, a two-segment control (DESIGN.MD: the thumb stays inside the 44pt track).
struct DayKindToggle: View {
    @Binding var partOfDay: Bool
    @Namespace private var thumb
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        HStack(spacing: 0) {
            option(false, "All day")
            option(true, "Part of day")
        }
        .padding(4)
        .frame(minHeight: NV.target)
        .background(Capsule().fill(NV.Color.quiet))
    }

    private func option(_ value: Bool, _ title: LocalizedStringKey) -> some View {
        let selected = partOfDay == value
        return Button { withAnimation(reduceMotion ? .easeOut(duration: 0.15) : .snappy(duration: 0.25)) { partOfDay = value } } label: {
            Text(title).font(NV.Font.bodySmallStrong)
                .foregroundStyle(selected ? NV.Color.ink : NV.Color.grey)
                .frame(maxWidth: .infinity, minHeight: 36)
                .background { if selected { Capsule().fill(.white).matchedGeometryEffect(id: "thumb", in: thumb).shadow(color: .black.opacity(0.1), radius: 4, y: 1) } }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }
}

/// A labelled date field. Business dates are calendar days, so the picker runs in UTC like the rest of the app.
struct FormDate: View {
    let label: LocalizedStringKey
    @Binding var date: Date
    let minimum: Date
    var body: some View {
        HStack {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            Spacer()
            DatePicker(selection: $date, in: minimum..., displayedComponents: .date) { Text(label) }
                .labelsHidden()
                .tint(NV.Color.teal)
                .environment(\.timeZone, TimeZone(identifier: "UTC")!)
        }
        .frame(minHeight: NV.touch)
    }
}

struct FormTime: View {
    let label: LocalizedStringKey
    @Binding var time: Date
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            DatePicker(selection: $time, displayedComponents: .hourAndMinute) { Text(label) }
                .labelsHidden()
                .tint(NV.Color.teal)
                .environment(\.timeZone, TimeZone(identifier: "UTC")!)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Label over value, for read-only details.
struct DetailRow: View {
    let label: LocalizedStringKey
    let value: Text
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            value.font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 13)
        .accessibilityElement(children: .combine)
    }
}

/// Phone sheet: canvas, a large title with a close button, content in cards.
struct SheetScaffold<Content: View>: View {
    let title: Text
    let close: () -> Void
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    title.font(NV.Font.display).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Button(action: close) {
                        Icon("close", size: 16).foregroundStyle(NV.Color.ink2)
                            .frame(width: 34, height: 34).background(Circle().fill(NV.Color.quiet))
                            .frame(width: NV.target, height: NV.target)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel(Text("Close"))
                    .accessibilityIdentifier("sheet.close")
                }
                .padding(.top, 8)
                content
            }
            .padding(.horizontal, NV.Space.gutter + 4).padding(.bottom, 28)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(NV.Color.canvas.ignoresSafeArea())
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
    }
}
