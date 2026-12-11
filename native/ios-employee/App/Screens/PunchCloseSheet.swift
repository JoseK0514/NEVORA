import SwiftUI
import NevoraEmployeeKit

/// Add clock-out: the web's management close for an open punch (Codex contract, Dec 8, 2026). It changes the timecard
/// as soon as it's saved, so the Owner confirms the time first. An open break ends at the same time. The read's authority
/// expires; a save after that reads again first. A reply that never came keeps the same operation, so saving again
/// closes the punch once.
struct PunchCloseSheet: View {
    let store: TimecardsStore
    let entry: OwnerTimecardWeek.Entry
    let timeZone: String
    /// The Owner's own punch.
    let own: Bool
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var context: Loadable<PunchCloseContext> = .idle
    @State private var readAt = Date.distantPast
    @State private var end = Date()
    @State private var reason = ""
    @State private var problem: Problem?
    @State private var confirming = false
    @State private var finished = false
    /// The close already sent once, and what it closes, kept until the server answers so a retry is the same close.
    @State private var pending: PunchCloseDraft?
    @State private var pendingTarget: PunchCloseContext.Target?
    @State private var suggested = false
    @FocusState private var reasonFocused: Bool

    private var zone: TimeZone { TimeZone(identifier: timeZone) ?? .current }

    var body: some View {
        SheetScaffold(title: Text("Add clock-out"), close: { dismiss() }) {
            if finished {
                SentPanel(title: "Clock-out saved", detail: own ? "Your timecard shows the new end." : "The timecard shows the new end.") { dismiss() }
            } else {
                switch context {
                case .loaded(let c) where c.closed && pending == nil:
                    InsetNote(icon: "checkCircle", tone: .success, title: Text("This shift already has a clock-out."),
                              detail: Text("Close this to see it on the timecard."))
                        .card(padding: 0).accessibilityIdentifier("close.already")
                        .transition(.inPlace)
                case .loaded(let c):
                    if let target = c.target ?? pendingTarget { form(target).transition(.inPlace) }
                case .failed(.denied, _), .failed(.notFound, _):
                    InsetNote(icon: "warning", tone: .warning, title: Text("This shift can’t be changed here."), detail: Text("Check it on NEVORA on the web."))
                        .card(padding: 0).accessibilityIdentifier("close.denied")
                case .failed(let error, _):
                    LoadProblem(error: error, failed: Text("This shift didn’t load.")) { await load() }
                default:
                    RowsSkeleton(rows: 2)
                }
            }
        }
        .interactiveDismissDisabled(store.closing)
        .motion(Motion.arrive, value: finished)
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: context)
        .feedback(.done, trigger: finished) { _, now in now }
        .feedback(.threshold, trigger: confirming) { _, now in now }
        .problemFeedback(problem)
        .task { await load() }
        .confirmation(Text("Save the clock-out at \(clock(end))?"), isPresented: $confirming) {
            Button("Save clock-out") { Task { await save() } }
            Button("Not now", role: .cancel) {}
        } message: {
            own ? Text("Your timecard changes now.") : Text("This changes the timecard now.")
        }
    }

    @ViewBuilder private func form(_ target: PunchCloseContext.Target) -> some View {
        DetailRow(label: "Clocked in", value: Text(verbatim: Dotted.join(["\(Format.instantDayLong(target.clockInAt, timeZone: timeZone)), \(clock(target.clockInAt))",
                                                                          target.locationName])))
            .card(padding: 0)
        if let breakStart = target.openBreakStartedAt {
            InsetNote(icon: "timer", title: Text("The break that started at \(clock(breakStart)) ends at the same time."))
                .card(padding: 0).accessibilityIdentifier("close.break")
        }
        VStack(alignment: .leading, spacing: 14) {
            when(earliest(target)...max(earliest(target), Date.now))
            if end > target.clockInAt {
                Text("\(Format.duration(seconds: Int(end.timeIntervalSince(target.clockInAt)))) in all").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Reason"), count: reason.count, limit: 500)
                TextField(text: $reason, prompt: Text(verbatim: ""), axis: .vertical) { Text("For example, forgot to clock out") }
                    .lineLimit(2...4)
                    .wrappingHint(Text("For example, forgot to clock out"), showing: reason.isEmpty)
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .padding(14)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                    .focused($reasonFocused)
                    .accessibilityIdentifier("close.reason")
            }
        }
        .font(NV.Font.body)
        .tint(NV.Color.teal)
        .environment(\.timeZone, zone)
        .card(padding: 18)
        if let problem { ProblemNote(problem: problem).dropIn() }
        Button { ask(target) } label: {
            CommandLabel(phase: store.closing ? .busy : .idle) { Text("Save clock-out") }
        }
        .buttonStyle(PrimaryButtonStyle(busy: store.closing))
        .disabled(store.closing || reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        .accessibilityIdentifier("close.save")
        StillWorking(busy: store.closing)
    }

    @ViewBuilder private func when(_ range: ClosedRange<Date>) -> some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                Text("Clock out").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).accessibilityHidden(true)
                DatePicker(selection: $end, in: range) { Text("Clock out") }.labelsHidden().accessibilityLabel(Text("Clock out")).accessibilityIdentifier("close.end")
            }
        } else {
            DatePicker(selection: $end, in: range) { Text("Clock out").font(NV.Font.bodySmallStrong) }.accessibilityIdentifier("close.end")
        }
    }

    /// The first minute the clock-out can be: after the clock-in and any open break's start.
    private func earliest(_ target: PunchCloseContext.Target) -> Date {
        minute(max(target.clockInAt, target.openBreakStartedAt ?? target.clockInAt).addingTimeInterval(60))
    }

    private func minute(_ date: Date) -> Date { Date(timeIntervalSince1970: (date.timeIntervalSince1970 / 60).rounded(.down) * 60) }
    private func clock(_ date: Date) -> String { Format.clock(date, timeZone: timeZone) }

    private func load() async {
        context = .loading(previous: context.value)
        switch await store.closeContext(entryId: entry.id) {
        case .success(let read):
            readAt = Date()
            if !suggested, let target = read.target {
                // A suggested end: eight hours after the clock-in, never later than now.
                end = max(earliest(target), minute(min(target.clockInAt.addingTimeInterval(8 * 3600), Date.now)))
                suggested = true
            }
            context = .loaded(read)
        case .failure(let error):
            context = .failed(error, previous: context.value)
        }
    }

    private func draft(_ target: PunchCloseContext.Target, sourceHash: String) -> PunchCloseDraft {
        let fresh = PunchCloseDraft(target: target, sourceHash: sourceHash, closedAt: end, reason: reason)
        // The same close asked again keeps its operation ID.
        if let pending, pending.closedAt == fresh.closedAt, pending.reason == fresh.reason { return pending }
        return fresh
    }

    private func ask(_ target: PunchCloseContext.Target) {
        guard case .loaded(let c) = context else { return }
        let d = draft(target, sourceHash: pending?.expectedSourceHash ?? c.sourceHash ?? "")
        switch d.problem(target) {
        case .reasonMissing: problem = .refused(String(localized: "Add a reason.")); return
        case .reasonTooLong: problem = .refused(String(localized: "Keep the reason to 500 characters.")); return
        case .beforeClockIn, .beforeBreak: problem = .refused(String(localized: "Pick a time after the clock-in and any break start.")); return
        case .inFuture: problem = .refused(String(localized: "Pick a time that isn’t later than now.")); return
        case nil: break
        }
        problem = nil
        reasonFocused = false
        confirming = true
    }

    private func save() async {
        guard case .loaded(var c) = context, let target = c.target ?? pendingTarget else { return }
        // The read's authority lasts `validForMs`; after that, read again first.
        if Date().timeIntervalSince(readAt) * 1000 >= Double(c.validForMs) {
            await load()
            guard case .loaded(let fresh) = context else { problem = .unconfirmed(String(localized: "This shift didn’t load. Try again.")); return }
            if pending == nil, fresh.closed || fresh.sourceHash != c.sourceHash {
                problem = .refused(String(localized: "This shift changed. Close this and check the timecard.")); return
            }
            c = fresh
        }
        let d = draft(c.target ?? target, sourceHash: pending?.expectedSourceHash ?? c.sourceHash ?? "")
        pending = d
        pendingTarget = c.target ?? target
        switch await store.close(d, authority: c.authority) {
        case .success(.done):
            pending = nil; pendingTarget = nil
            finished = true
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Clock-out saved"))
            saved(own ? String(localized: "Clock-out saved. Your timecard shows the new end.") : String(localized: "Clock-out saved. The timecard shows the new end."))
        case .success(.changed):
            pending = nil; pendingTarget = nil
            problem = .refused(String(localized: "This shift changed. Close this and check the timecard."))
        case .success(.refused(let reason)):
            pending = nil; pendingTarget = nil
            problem = .refused(Self.refusal(reason))
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm it. Save again: it won’t be saved twice."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. Save again when you’re back online: it won’t be saved twice."))
        case .failure(.denied):
            pending = nil; pendingTarget = nil
            problem = .refused(String(localized: "This shift can’t be changed here. Check it on NEVORA on the web."))
        case .failure:
            problem = .unconfirmed(String(localized: "We couldn’t confirm it. Save again: it won’t be saved twice."))
        }
    }

    /// The reasons the server gives (management-close service).
    static func refusal(_ reason: String) -> String {
        switch reason {
        case "self_review": String(localized: "Another manager has to add your clock-out.")
        case "stale_source": String(localized: "This shift changed. Close this and check the timecard.")
        case "invalid_interval": String(localized: "Pick a time after the clock-in and any break start, and not later than now.")
        case "overlap": String(localized: "That time overlaps other recorded time. Check the timecard first.")
        case "finalized_period", "payroll_approved": String(localized: "That week is final. Reopen it on the web first.")
        default: String(localized: "It couldn’t be saved right now.")
        }
    }
}
