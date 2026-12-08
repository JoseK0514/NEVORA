import SwiftUI
import NevoraEmployeeKit

/// One punch, opened from its row on Time: the day as the title, what's waiting on it, the total and the place, then the
/// punch as a short timeline (clock-in, each break, clock-out). One way on, pinned to the bottom: Ask to change these
/// times, which opens the correction flow. Breaks are shown, never deducted.
struct PunchDetailSheet: View {
    let entry: HoursEntry
    let timeZone: String
    let store: HoursStore
    @Environment(\.dismiss) private var dismiss
    @State private var asking = false

    private var day: String { Format.instantISODay(entry.startAt, timeZone: timeZone) }
    private var running: Bool { entry.endAt == nil }
    private var waiting: Bool { PunchChange.isWaiting(entry, in: store.corrections.value?.waiting ?? []) }
    private var canAsk: Bool { PunchChange.canAsk(entry, waiting: waiting) }

    var body: some View {
        SheetScaffold(title: Text(verbatim: Format.longDay(day)), close: { dismiss() }) {
            if entry.corrected || waiting || running {
                HStack(spacing: 14) {
                    if running { StatusChip(text: "Clocked in", tone: .done) }
                    if entry.corrected { StatusChip(text: "Corrected", tone: .info) }
                    if waiting { StatusChip(text: "Change requested", tone: .wait) }
                }
                .padding(.top, -6)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("punch.status")
            }
            total
            PunchTimeline(entry: entry, timeZone: timeZone)
            if entry.savedOffline {
                InsetNote(icon: "offline", title: Text("Recorded offline"),
                          detail: Text("A Clocker tablet saved this during an outage, by its own clock."))
                    .card(padding: 0).accessibilityElement(children: .combine).accessibilityIdentifier("punch.offline")
            }
            if !canAsk { reason }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { if canAsk { askButton } }
        // Full height, like the request sheet it opens: at three quarters Apple's audit reads every line as clipped.
        .presentationDetents([.large])
        // The request flow stacks on top; once it's sent, both close and the row on Time shows the change requested.
        .sheet(isPresented: $asking, onDismiss: { if waiting { dismiss() } }) {
            CorrectionSheet(target: .entry(entry), store: store)
        }
    }

    /// The figure first, then the place. A running punch counts up to when it loaded.
    private var total: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(running ? "So far" : "Total").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            Text(verbatim: Format.duration(seconds: entry.seconds))
                .font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Icon("location", size: 14).foregroundStyle(NV.Color.grey)
                Text(verbatim: entry.locationName).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 18)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("punch.total")
    }

    /// Why there's no button: still running, a change already waiting, or a week the app can't change.
    private var reason: some View {
        let words: Text = running ? Text("You can ask to change these times after you clock out.")
            : waiting ? Text("You can ask for another change after your manager decides.")
            : Text("To change these times, talk to your manager.")
        return Note(tone: .info, glyph: running ? "clock" : waiting ? "wait" : "info", title: words)
            .padding(.horizontal, 4).padding(.top, 2)
            .accessibilityIdentifier("punch.reason")
    }

    private var askButton: some View {
        Button { asking = true } label: { Text("Ask to change these times") }
            .buttonStyle(PrimaryButtonStyle())
            .accessibilityLabel(Text("Ask to change the times on \(Format.longDay(day))"))
            .accessibilityIdentifier("punch.ask")
            .padding(.horizontal, NV.Space.gutter + 4).padding(.top, 14).padding(.bottom, 10)
            .frame(maxWidth: .infinity)
            .background {
                // The scrolled content fades out under the button instead of meeting a hard edge.
                LinearGradient(stops: [.init(color: NV.Color.canvas.opacity(0), location: 0), .init(color: NV.Color.canvas, location: 0.35)],
                               startPoint: .top, endPoint: .bottom)
                    .ignoresSafeArea(edges: .bottom)
            }
    }
}

/// Who may ask to change a punch, shared by the row, its menu and the sheet: a finished recorded punch with no change
/// already waiting. The server keeps every other rule.
enum PunchChange {
    static func isWaiting(_ entry: HoursEntry, in waiting: [Correction]) -> Bool {
        waiting.contains { $0.kind == .entry && $0.originalStartAt == entry.startAt && $0.originalEndAt == entry.endAt }
    }
    static func canAsk(_ entry: HoursEntry, waiting: Bool) -> Bool { entry.canFix && entry.endAt != nil && !waiting }
}

/// The punch as steps on a teal rail: clock-in (an open ring), each break (a small grey dot, with its length), and
/// clock-out (a filled dot), or "Not yet" while it runs. Times line up on one edge with tabular figures.
struct PunchTimeline: View {
    let entry: HoursEntry
    let timeZone: String

    struct Step: Identifiable {
        enum Mark { case start, pause, end, open }
        let id: String
        let mark: Mark
        let label: Text
        let time: Text
        var length: String? = nil
        var spoken: String
    }

    private var steps: [Step] {
        let clock = { (date: Date) in Format.clock(date, timeZone: timeZone) }
        var steps = [Step(id: "in", mark: .start, label: Text("Clock-in"), time: Text(verbatim: clock(entry.startAt)),
                          spoken: "\(String(localized: "Clock-in")), \(clock(entry.startAt))")]
        for b in entry.breaks {
            let name = b.name ?? String(localized: "Break")
            let span = "\(clock(b.startAt))\(Format.rangeDash)\(b.endAt.map(clock) ?? String(localized: "now"))"
            let length = b.endAt.map { Format.duration(seconds: Int($0.timeIntervalSince(b.startAt))) }
            steps.append(Step(id: "break.\(b.id)", mark: .pause, label: Text(verbatim: name), time: Text(verbatim: span), length: length,
                              spoken: [name, span, length].compactMap { $0 }.joined(separator: ", ")))
        }
        if let end = entry.endAt {
            steps.append(Step(id: "out", mark: .end, label: Text("Clock-out"), time: Text(verbatim: clock(end)),
                              spoken: "\(String(localized: "Clock-out")), \(clock(end))"))
        } else {
            steps.append(Step(id: "out", mark: .open, label: Text("Clock-out"), time: Text("Not yet"),
                              spoken: "\(String(localized: "Clock-out")), \(String(localized: "Not yet"))"))
        }
        return steps
    }

    var body: some View {
        let all = steps
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(all.enumerated()), id: \.element.id) { index, step in
                PunchStepRow(step: step, first: index == 0, last: index == all.count - 1)
                    .accessibilityIdentifier("punch.step.\(index)")
            }
        }
        .padding(.vertical, 8)
        .card(padding: 0)
    }
}

private struct PunchStepRow: View {
    let step: PunchTimeline.Step
    let first: Bool
    let last: Bool
    @ScaledMetric(relativeTo: .body) private var markSide: CGFloat = 22

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            mark.frame(width: 22, height: min(markSide, 34))
            VStack(alignment: .leading, spacing: 2) {
                step.label.font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                step.time.font(NV.Font.rowTitle).foregroundStyle(step.mark == .open ? NV.Color.grey : NV.Color.ink).monospacedDigit()
                if let length = step.length {
                    Text(verbatim: length).font(NV.Font.meta).foregroundStyle(NV.Color.ink2).monospacedDigit()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        // The rail runs from the step above to the step below, through this step's mark, behind it.
        .background(alignment: .topLeading) {
            VStack(spacing: 0) {
                Rectangle().fill(first ? .clear : NV.Color.tealEdge).frame(width: 2, height: 10 + min(markSide, 34) / 2)
                Rectangle().fill(last ? .clear : NV.Color.tealEdge).frame(width: 2).frame(maxHeight: .infinity)
            }
            .frame(width: 22)
            .padding(.leading, NV.Space.inset)
            .accessibilityHidden(true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: step.spoken))
    }

    @ViewBuilder private var mark: some View {
        switch step.mark {
        case .start:
            Circle().strokeBorder(NV.Color.teal, lineWidth: 2.5).background(Circle().fill(NV.Color.card)).frame(width: 14, height: 14)
        case .pause:
            Circle().fill(NV.Color.grey).frame(width: 8, height: 8).padding(3).background(Circle().fill(NV.Color.card))
        case .end:
            Circle().fill(NV.Color.teal).frame(width: 14, height: 14).padding(2).background(Circle().fill(NV.Color.card))
        case .open:
            Circle().strokeBorder(NV.Color.grey, style: StrokeStyle(lineWidth: 2, dash: [2.5, 2.5])).background(Circle().fill(NV.Color.card))
                .frame(width: 14, height: 14)
        }
    }
}
