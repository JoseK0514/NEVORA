import SwiftUI
import NevoraEmployeeKit

/// Fix these times (a recorded punch), or Fix my time (time that was never recorded). The app only asks: the manager reviews, and the server keeps every rule (overlaps,
/// final weeks, a shift still running). Times are picked in the company's zone, whatever zone the phone is in.
struct CorrectionSheet: View {
    let target: CorrectionTarget
    let store: HoursStore
    @Environment(\.dismiss) private var dismiss
    @State private var start = Date()
    @State private var end = Date()
    @State private var locationId: String?
    @State private var reason = ""
    @State private var phase: CommandPhase = .idle
    @State private var problem: LocalizedStringKey?
    @State private var sent = false
    /// Sent with no signal: it waits on the phone and goes out on its own.
    @State private var waiting = false
    @State private var lastDraft: CorrectionDraft?
    @State private var ready = false
    /// Which time row has its wheel open: one at a time.
    @State private var openTime: String?

    private var timeZoneId: String { store.corrections.value?.timeZone ?? store.now.value?.timeZone ?? "UTC" }
    private var timeZone: TimeZone { TimeZone(identifier: timeZoneId) ?? .current }

    var body: some View {
        SheetScaffold(title: title, close: { dismiss() }) {
            if sent && waiting {
                SentPanel(title: "Saved on this phone", detail: "There’s no signal right now. It goes to your manager on its own when you’re back online.") { dismiss() }
            } else if sent {
                SentPanel(title: "Sent for review", detail: "Your manager reviews it. The decision shows under Your time fixes.") { dismiss() }
            } else {
                if case .entry(let entry) = target { recorded(entry).transition(.inPlace) }
                // The form needs the company's places and the week's rules: while they load it says so, and if they
                // don't load it says that and offers Try again (independent review, Dec 9, 2026).
                if store.corrections.value != nil {
                    form.transition(.inPlace)
                } else if let error = store.corrections.error {
                    LoadProblem(error: error, failed: Text("This form didn’t load.")) { await store.refresh() }.transition(.inPlace)
                } else {
                    RowsSkeleton(rows: 3).transition(.inPlace)
                }
                if let problem { StatePanel(tone: .warning, title: Text(problem)).dropIn() }
                // On the canvas, not a card: grey there is 4.5:1 at best, so the reassurance uses ink2 (8.7:1).
                Text("Your manager sees the times and your reason. Nothing changes on your timecard until they approve it.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                    .transition(.inPlace)
            }
        } action: {
            if !sent {
                Button { Task { await send() } } label: {
                    CommandLabel(phase: phase) { Text("Send for review") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                .disabled(phase != .idle || reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || store.corrections.value == nil)
                .accessibilityIdentifier("fix.send")
                .transition(.inPlace)
                StillWorking(busy: phase == .busy)
            }
        }
        // Dragging the content down puts the keyboard away. Where the sheet's content fits the screen, the same drag
        // goes on to pull the sheet down, so once a reason is typed only Close (or Send) ends the sheet.
        .interactiveDismissDisabled(!sent && !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        .motion(Motion.arrive, value: sent)
        // Places that arrive after a Try again fill in the place for missed time.
        .onChange(of: store.corrections.value?.locations.first?.id) { _, first in
            if locationId == nil, case .missing = target { locationId = first }
        }
        .feedback(.refused, trigger: problem != nil) { _, now in now }
        .task {
            if store.corrections.value == nil { await store.refresh() }
            guard !ready else { return }
            ready = true
            switch target {
            case .entry(let entry):
                start = entry.startAt
                end = entry.endAt ?? entry.startAt.addingTimeInterval(3600)
                locationId = entry.locationId
            case .missing(let day):
                start = at(day, hour: 9); end = at(day, hour: 17)
                locationId = store.corrections.value?.locations.first?.id
            }
        }
    }

    private var title: Text {
        if case .entry = target { return Text("Fix these times") }
        return Text("Fix my time")
    }

    private func recorded(_ entry: HoursEntry) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            DetailRow(label: "Recorded", value: Text(verbatim: "\(Format.instantDayLong(entry.startAt, timeZone: timeZoneId)), \(Format.clock(entry.startAt, timeZone: timeZoneId))\(Format.rangeDash)\(entry.endAt.map { Format.clock($0, timeZone: timeZoneId) } ?? "")"))
            RowDivider()
            DetailRow(label: "Location", value: Text(verbatim: entry.locationName))
        }
        .card(padding: 0)
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(isEntry ? "What it should be" : "When you worked").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
            if !isEntry, let locations = store.corrections.value?.locations, locations.count > 1 {
                InlineOrStacked(spacing: 12, lineGap: 6) { // A long place name goes under its label (defect E-23).
                    Text("Location").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                    Picker(selection: $locationId) {
                        ForEach(locations) { Text(verbatim: $0.name).tag(Optional($0.id)) }
                    } label: { Text("Location") }
                    .tint(NV.Color.teal)
                    .accessibilityIdentifier("fix.location")
                }
            }
            VStack(spacing: 0) {
                TimeRow(label: "Started", date: $start, range: Date.distantPast...latestStart, day: day, timeZone: timeZoneId,
                        id: "fix.start", open: $openTime)
                RowDivider()
                TimeRow(label: "Ended", date: $end, range: start...Date.distantFuture, day: day, timeZone: timeZoneId,
                        id: "fix.end", open: $openTime)
            }
            if end > start {
                Text("\(Format.duration(seconds: Int(end.timeIntervalSince(start)))) in all").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .monospacedDigit().contentTransition(.numericText())
                    .transition(.inPlace)
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Reason"), count: reason.count, limit: 500)
                TextField(text: $reason, axis: .vertical) { Text("For example, I forgot to clock out") }
                    .lineLimit(3...6)
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .padding(14)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.fieldEdge))
                    .accessibilityIdentifier("fix.reason")
            }
        }
        .font(NV.Font.body)
        .tint(NV.Color.teal)
        .environment(\.timeZone, timeZone)
        .card(padding: 18)
    }

    /// Started can't be later than now, except that a recorded start stays as it is: if the phone's clock is behind
    /// the server's, the picker would otherwise show now while the total and what's sent use the recorded start.
    private var latestStart: Date {
        if case .entry(let entry) = target { return max(.now, entry.startAt) }
        return .now
    }

    private var isEntry: Bool { if case .entry = target { true } else { false } }

    /// The business day the request is about, so a time on that day shows without its date.
    private var day: String {
        switch target {
        case .entry(let entry): Format.instantISODay(entry.startAt, timeZone: timeZoneId)
        case .missing(let day): day
        }
    }

    /// 09:00 on a business date in the company's zone.
    private func at(_ day: String, hour: Int) -> Date {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = timeZone
        let p = day.split(separator: "-").compactMap { Int($0) }
        return c.date(from: DateComponents(year: p.first, month: p.dropFirst().first, day: p.last, hour: hour)) ?? .now
    }

    private func draft() -> CorrectionDraft {
        let make = { (id: UUID) -> CorrectionDraft in
            switch target {
            case .entry(let entry): CorrectionDraft(kind: .entry, timeEntryId: entry.id, start: start, end: end, reason: reason, operationId: id)
            case .missing: CorrectionDraft(kind: .missing, locationId: locationId, start: start, end: end, reason: reason, operationId: id)
            }
        }
        // Resending the same request reuses its operation ID, so a retry after a lost reply can't file it twice.
        if let last = lastDraft, let id = UUID(uuidString: last.operationId), make(id) == last { return last }
        return make(UUID())
    }

    private func send() async {
        let d = draft()
        switch d.problem {
        case .reasonMissing: problem = "Add a reason."; return
        case .reasonTooLong: problem = "Keep the reason to 500 characters."; return
        case .endBeforeStart: problem = "The end needs to be after the start."; return
        case nil: break
        }
        if d.kind == .missing && d.locationId == nil { problem = "Choose a location."; return }
        if case .entry(let entry) = target, Self.sameMinute(start, entry.startAt), let recordedEnd = entry.endAt, Self.sameMinute(end, recordedEnd) {
            problem = "These are already the recorded times. Change the start or the end."; return
        }
        problem = nil
        lastDraft = d
        withMotion(Motion.arrive) { phase = .busy }
        let result = await store.send(d)
        switch result {
        case .success(.done):
            withMotion(Motion.arrive) { phase = .done }
            try? await Task.sleep(for: .milliseconds(450))
            sent = true
            return
        case .success(.changed(let reason)) where reason == "conflict":
            problem = "A time fix for these times is already waiting. You’ll see the decision under Your time fixes."
        case .success(.changed): problem = "Your hours changed while you were editing them. Check them and send again."; lastDraft = nil
        case .success(.refused(let reason)): problem = Self.refusal(reason)
        case .success(.unknown): problem = "NEVORA didn’t confirm it yet. Check Your time fixes before sending again."
        case .failure(.offline) where store.isWaiting(d):
            withMotion(Motion.arrive) { phase = .done }
            try? await Task.sleep(for: .milliseconds(450))
            waiting = true
            sent = true
            return
        case .failure(.offline): problem = "You’re offline. Nothing was sent."
        case .failure: problem = "That didn’t go through. Try again."
        }
        withMotion(Motion.arrive) { phase = .idle }
    }

    static func sameMinute(_ a: Date, _ b: Date) -> Bool { Int(a.timeIntervalSince1970 / 60) == Int(b.timeIntervalSince1970 / 60) }

    static func refusal(_ reason: String) -> LocalizedStringKey {
        switch reason {
        case "overlap": "That time overlaps other recorded time."
        case "live_state": "That shift is still running. You can fix its times after you clock out."
        case "invalid_interval": "Check the start and end times."
        case "finalized_period": "That week is final, so it can’t change here. Ask your manager."
        case "self_review": "This request needs a different reviewer. Ask your manager."
        default: "You can’t send this request. Ask your manager."
        }
    }
}
