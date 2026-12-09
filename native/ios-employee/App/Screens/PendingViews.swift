import SwiftUI
import NevoraEmployeeKit

/// Requests made with no signal (usability P8, Dec 8, 2026): a card above the list while any wait on this phone. Each row
/// says what it is, its day, and that it goes out on its own. One NEVORA didn't take says so. A tap offers Try now and
/// Remove from this phone; nothing is removed without that second tap.
struct PendingCard: View {
    let kinds: Set<PendingRequest.Kind>
    let timeZone: String
    /// Accessibility identifiers: `<prefix>.pending`, `<prefix>.pending.<n>`.
    let prefix: String
    @Environment(AppModel.self) private var app
    @State private var chosen: PendingRequest?
    @State private var trying = false

    var body: some View {
        let items = app.pending.filter { kinds.contains($0.kind) }
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("Waiting to send")) { CountPill(count: items.count) }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                    Button { chosen = item } label: { PendingRow(request: item, timeZone: timeZone) }
                        .buttonStyle(RowPressStyle())
                        .accessibilityIdentifier("\(prefix).pending.\(index)")
                        .accessibilityHint(Text("Opens Try now and Remove"))
                        .transition(.inPlace)
                }
                Spacer().frame(height: 4)
            }
            .card(padding: 0)
            // A container, so its identifier doesn't replace each row's own.
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("\(prefix).pending")
            .confirmationDialog(dialogTitle, isPresented: Binding(get: { chosen != nil }, set: { if !$0 { chosen = nil } }),
                                titleVisibility: .visible, presenting: chosen) { item in
                if item.isWaiting {
                    Button("Try now") { Task { trying = true; await app.sendPending(); trying = false } }
                }
                Button("Remove from this phone", role: .destructive) { withMotion(Motion.arrive) { app.removePending(item.id) } }
                Button("Keep it", role: .cancel) {}
            } message: { item in
                message(item)
            }
            .disabled(trying)
        }
    }

    private var dialogTitle: Text {
        chosen?.isWaiting == false ? Text("NEVORA didn’t take this request") : Text("This request is waiting on your phone")
    }

    private func message(_ item: PendingRequest) -> Text {
        switch item.problem {
        case nil:
            return Text("It goes out on its own when you’re back online. If you remove it, it won’t be sent.")
        case .changed?:
            return Text("Something changed since you asked. Remove it, then ask again if you still need it.")
        case .refused(let reason)?:
            switch item.kind {
            case .timeOff:
                return reason == "disabled" ? Text("Time-off requests are turned off at your workplace.") : Text("This request can’t be sent. Check the dates.")
            case .callout:
                return Text(verbatim: ShiftChangeText.refusal(reason))
            case .timeFix:
                return Text(CorrectionSheet.refusal(reason))
            }
        }
    }
}

/// One waiting request: what it is, its day and times, and whether it is still on its way.
struct PendingRow: View {
    let request: PendingRequest
    let timeZone: String

    var body: some View {
        CardRow(leading: { RowGlyph(name: glyph, tone: request.isWaiting ? nil : .warning) },
                title: title,
                detail: Text(verbatim: when) + Text(verbatim: " · ") + status,
                trailing: { EmptyView() })
            .accessibilityElement(children: .combine)
    }

    private var glyph: String {
        switch request.kind {
        case .timeOff: "timeOff"
        case .callout: "cantWork"
        case .timeFix: "fixTime"
        }
    }

    private var title: Text {
        switch request.kind {
        case .timeOff: Text("Time off")
        case .callout: Text("Can’t work")
        case .timeFix: Text("Fix my time")
        }
    }

    private var status: Text {
        request.isWaiting ? Text("Sends when you’re back online") : Text("Not sent")
    }

    private var when: String {
        switch request.kind {
        case .timeOff:
            let days = Format.dateRange(request.date, request.endDate ?? request.date)
            guard let a = request.startTime, let b = request.endTime else { return days }
            return "\(days), \(Format.timeRange(a, b))"
        case .callout:
            let day = Format.dateRange(request.date, request.date)
            guard let a = request.startTime, let b = request.endTime else { return day }
            return "\(day), \(Format.shiftRange(a, b))"
        case .timeFix:
            guard let a = request.startAt, let b = request.endAt else { return request.date }
            return "\(Format.instantDayLong(a, timeZone: timeZone)), \(Format.clock(a, timeZone: timeZone))\(Format.rangeDash)\(Format.clock(b, timeZone: timeZone))"
        }
    }
}
