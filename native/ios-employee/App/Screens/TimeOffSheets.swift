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
                    DetailRow(label: "Paid time off", value: Text(verbatim: Dotted.join([pto.label, String(localized: "\(Format.hours(minutes: pto.minutes))\u{00A0}h")])))
                }
                if let note = request.note, !note.isEmpty {
                    RowDivider(inset: NV.Space.inset)
                    DetailRow(label: "Your note", value: Text(verbatim: note))
                }
                RowDivider(inset: NV.Space.inset)
                DetailRow(label: store.own ? "Saved" : "Requested", value: Text(verbatim: Format.instantDay(request.requestedAt, timeZone: timeZone)))
            }
            .card(padding: 0)

            if request.status != .pending {
                VStack(spacing: 0) {
                    // The Owner's own time off was approved as they saved it: by them.
                    DetailRow(label: decisionLabel, value: Text(verbatim: Dotted.join([request.decidedAt.map { Format.instantDay($0, timeZone: timeZone) },
                                                                                        request.isOwnChange ? String(localized: "by you") : request.decidedBy])))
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
        .feedback(.refused, trigger: withdrawTaps)
        .feedback(.done, trigger: withdrawn) { _, now in now }
        .feedback(.threshold, trigger: askWithdraw) { _, now in now }
        .motion(Motion.arrive, value: problem)
        .confirmation(Text("Withdraw this request?"), isPresented: $askWithdraw) {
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
/// The Owner's own (`store.own`) is saved approved, so the form says Save and nothing about a manager.
struct TimeOffForm: View {
    let store: TimeOffStore
    let timeZone: String
    /// The Employee's request went out with no signal and now waits on the phone; the list says so.
    var waiting: () -> Void = {}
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
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        SheetScaffold(title: store.own ? Text("Add time off") : Text("Request time off"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 18) {
                DayKindToggle(partOfDay: $partOfDay)
                if partOfDay {
                    FormDate(label: "Day", date: $start, minimum: today).transition(.inPlace)
                    // From and To on rows of their own, label on the left and the time on the right like Day above
                    // them, so the three line up (Jose, Dec 10, 2026); each stacks when it can't fit (defect E-22).
                    FormTime(label: "From", time: $from).transition(.inPlace)
                    FormTime(label: "To", time: $to).transition(.inPlace)
                } else {
                    FormDate(label: "First day", date: $start, minimum: today).transition(.inPlace)
                    FormDate(label: "Last day", date: $end, minimum: start).transition(.inPlace)
                }
                VStack(alignment: .leading, spacing: 6) {
                    FieldHeader(title: store.own ? Text("Note") : Text("Note for your manager"), tag: Text("Optional"), count: note.count, limit: 250)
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
            .motion(Motion.arrive, value: partOfDay)
            // In the form, so the pinned bar holds only the button (independent check M8).
            if store.own {
                Text("It’s approved when you save it.").font(NV.Font.meta).foregroundStyle(NV.Color.greyOnFill)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let problem {
                StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn()
            }
        } action: {
            Button { Task { await send() } } label: {
                CommandLabel(phase: delivered ? .done : sending ? .busy : .idle) { store.own ? Text("Save time off") : Text("Send request") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: sending || delivered))
            .disabled(sending || delivered)
            .accessibilityLabel(store.own ? Text(sending ? "Saving time off" : "Save time off") : Text(sending ? "Sending request" : "Send request"))
            .accessibilityIdentifier("timeOff.send")
            StillWorking(busy: sending)
        }
        // A typed note survives a stray swipe down; Close still leaves on purpose.
        .interactiveDismissDisabled(sending || (!delivered && !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
        // An Employee's request starts tomorrow: the manager needs time to decide, and today's absence is Can't work. The
        // Owner's own time off is saved approved, so it starts today. Today stays one tap away in the picker.
        .onAppear { start = store.own ? today : firstDay; end = start }
        .feedback(.refused, trigger: refusals)
        .feedback(.selection, trigger: partOfDay)
        .motion(Motion.arrive, value: problem)
        .onChange(of: start) { _, value in if end < value { end = value } }
        .onChange(of: draftKey) { _, _ in requestId = UUID(); problem = nil }
    }

    private var today: Date { CalendarMath.date(Format.today(in: timeZone)) ?? .now }
    private var firstDay: Date { CalendarMath.addDays(1, to: Format.today(in: timeZone)).flatMap(CalendarMath.date) ?? today }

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
            refuse(store.own ? String(localized: "Something changed. Check the dates and save again.") : String(localized: "Something changed. Check the dates and send again."))
            requestId = UUID()
        case .success(.refused(let reason)) where store.own:
            refuse(Self.ownRefusal(reason))
        case .success(.refused(let reason)):
            refuse(reason == "disabled" ? String(localized: "Time-off requests are turned off at your workplace.") : String(localized: "This request can’t be sent. Check the dates."))
        case .failure(.denied) where store.own:
            refuse(String(localized: "Time off is turned off for your company."))
        case .failure(.offline) where store.isWaiting(draft.requestId):
            delivered = true // Requests shows and announces "Saved on this phone".
            try? await Task.sleep(for: .milliseconds(450))
            waiting()
            dismiss()
        case .failure(.offline):
            refuse(store.own ? String(localized: "You’re offline. Nothing was saved.") : String(localized: "You’re offline. Your request wasn’t sent."))
        case .failure(.invalid):
            refuse(store.own ? String(localized: "Check the dates and times, then save again.") : String(localized: "Check the dates and times, then send again."))
        default:
            refuse(store.own ? String(localized: "We couldn’t confirm it was saved. Save again: it won’t be saved twice.")
                             : String(localized: "We couldn’t confirm it was sent. Send again: it won’t be sent twice."))
        }
    }

    /// The server's reasons for the Owner's own time off (own-time-off/route.ts).
    static func ownRefusal(_ reason: String) -> String {
        switch reason {
        case "pto_overlap": String(localized: "You already have approved time off on these days.")
        case "pto_balance": String(localized: "There isn’t enough paid time off left for this.")
        case "pto_policy": String(localized: "The paid time-off rules changed. Check the dates and save again.")
        case "invalid_interval": String(localized: "Check the dates and times, then save again.")
        default: String(localized: "This time off can’t be saved. Check the dates.")
        }
    }

    private func refuse(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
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
    @Environment(\.dynamicTypeSize) private var typeSize
    /// At accessibility sizes the two options stack, so neither label wraps inside a pill (defect E-22).
    private var stacked: Bool { typeSize.isAccessibilitySize }
    var body: some View {
        (stacked ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 0))) {
            option(false, "All day")
            option(true, "Part of day")
        }
        .padding(.horizontal, 4).padding(.vertical, stacked ? 4 : 0)
        .background(RoundedRectangle(cornerRadius: stacked ? 24 : 100, style: .continuous).fill(NV.Color.quiet))
    }

    private func option(_ value: Bool, _ title: LocalizedStringKey) -> some View {
        let selected = partOfDay == value
        return Button { withAnimation(reduceMotion ? nil : .snappy(duration: 0.25)) { partOfDay = value } } label: {
            Text(title).font(NV.Font.bodySmallStrong).lineLimit(1)
                .foregroundStyle(selected ? NV.Color.ink : NV.Color.greyOnFill)
                .padding(.vertical, stacked ? 8 : 0)
                // Each option is a full 44 pt target; on one line the thumb sits 4 pt inside it, as QuietSegments (recheck N2).
                .frame(maxWidth: .infinity, minHeight: NV.target)
                .background { if selected { RoundedRectangle(cornerRadius: stacked ? 20 : 100, style: .continuous).fill(NV.Color.thumb).padding(.vertical, stacked ? 0 : 4).matchedGeometryEffect(id: "thumb", in: thumb).shadow(color: .black.opacity(0.1), radius: 4, y: 1) } }
                .contentShape(Rectangle())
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
        // Label and date on one line when they fit; the date under its label when they don't (defect E-23).
        InlineOrStacked(spacing: 12, lineGap: 6) {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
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
        // The same row as FormDate: label on the left, time on the right; the time under its label when they don't fit.
        InlineOrStacked(spacing: 12, lineGap: 6) {
            Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            DatePicker(selection: $time, displayedComponents: .hourAndMinute) { Text(label) }
                .labelsHidden()
                .tint(NV.Color.teal)
                .environment(\.timeZone, TimeZone(identifier: "UTC")!)
        }
        .frame(minHeight: NV.touch)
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

/// Phone sheet: canvas, a large title with a close button, content in cards, and an optional main action pinned to the
/// bottom edge.
struct SheetScaffold<Content: View, Action: View>: View {
    let title: Text
    let close: () -> Void
    /// For a one-word title ("Notificaciones", "Accesibilidad"): at the largest text it shrinks to fit one line
    /// instead of breaking the word.
    var oneLineTitle = false
    @ViewBuilder var content: Content
    /// The sheet's main button (Send, Save). It stays at the bottom edge at every text size, in the thumb's reach and
    /// above the keyboard, and the content scrolls under it (usability pick P4, approved by Jose, Dec 8, 2026). The bar
    /// holds the button only, never body copy, so at accessibility sizes it stays a strip, not half the screen
    /// (independent check M8, Dec 9, 2026): notes about the action go in the form.
    @ViewBuilder var action: Action
    private var pinned: Bool { Action.self != EmptyView.self }
    @State private var position = ScrollPosition(edge: .top)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.sheetCloseHeld) private var closeHeld
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    title.font(NV.Font.display).foregroundStyle(NV.Color.ink)
                        .lineLimit(oneLineTitle ? 1 : nil).minimumScaleFactor(oneLineTitle ? 0.5 : 1)
                        .accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 16) // A clear gap before the close mark at the largest text sizes.
                    // A bare close mark with a 44 pt target (defect E-21: no grey circle behind it).
                    Button(action: close) {
                        Icon("close", size: 18).foregroundStyle(NV.Color.ink2)
                            .frame(width: NV.target, height: NV.target)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    .disabled(closeHeld)
                    .padding(.trailing, -10)
                    .accessibilityLabel(Text("Close"))
                    .accessibilityIdentifier("sheet.close")
                }
                .padding(.top, 8)
                content
            }
            .padding(.horizontal, NV.Space.gutter + 4).padding(.bottom, 28)
            // The field being typed in stays above the keyboard and, when there is one, the pinned bar and its fade.
            .background(KeepFocusedFieldVisible(clearance: pinned ? 36 : 12, scrollTo: { [position = $position, reduceMotion] y in
                if reduceMotion { position.wrappedValue.scrollTo(y: y) }
                else { withAnimation(.easeOut(duration: 0.25)) { position.wrappedValue.scrollTo(y: y) } }
            }))
        }
        .scrollPosition($position)
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if pinned {
                VStack(spacing: 8) { action }
                    .padding(.horizontal, NV.Space.gutter + 4).padding(.top, 14).padding(.bottom, 10)
                    .frame(maxWidth: .infinity)
                    // A container, so UI tests can tell what scrolls under the pinned action; its buttons keep their own IDs.
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("sheet.pinned")
                    .background {
                        NV.Color.canvas.ignoresSafeArea(edges: .bottom)
                    }
                    // A 28 pt fade above the bar, so rows scrolling under it clear the button instead of touching it
                    // (Jose's screenshot, Dec 9, 2026). Drawn over the content, not part of the bar, so it never takes
                    // a tap meant for a field under it.
                    .overlay(alignment: .top) {
                        LinearGradient(colors: [NV.Color.canvas.opacity(0), NV.Color.canvas], startPoint: .top, endPoint: .bottom)
                            .frame(height: 28).offset(y: -28).allowsHitTesting(false).accessibilityHidden(true)
                    }
            }
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
    }
}

extension SheetScaffold where Action == EmptyView {
    /// A sheet without a main action (reading, a list, a choice that acts on tap).
    init(title: Text, close: @escaping () -> Void, oneLineTitle: Bool = false, @ViewBuilder content: () -> Content) {
        self.init(title: title, close: close, oneLineTitle: oneLineTitle, content: content, action: { EmptyView() })
    }
}
