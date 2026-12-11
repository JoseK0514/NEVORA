import SwiftUI
import NevoraEmployeeKit

/// The Owner's day as a time grid (docs/native/phase-4-plan.md, decisions 1 to 5, 9 and 10). Hold a shift, then drag
/// it to move it; drag its top or bottom grip to change its start or end. Times land on the 15-minute step, and the new
/// times show beside the shift while it moves. A tap opens the editor, which stays the way to change anything with
/// VoiceOver. The grid only proposes: the screen checks and saves each drop against the version on screen.
struct OwnerDayGrid: View {
    let shifts: [OwnerShift]
    /// Location short names, when the week has more than one location.
    let location: (OwnerShift) -> String?
    /// Drops waiting on the server: shown at their new times with a spinner.
    let placing: [String: ShiftSpan]
    /// A write is on its way; nothing can be dragged.
    let locked: Bool
    let canUndo: Bool
    let open: (OwnerShift) -> Void
    let duplicate: (OwnerShift) -> Void
    let move: (OwnerShift) -> Void
    let delete: (OwnerShift) -> Void
    let undo: () -> Void
    let drop: (OwnerShift, ShiftSpan) -> Void

    @ScaledMetric(relativeTo: .footnote) private var hour: CGFloat = 60
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var drag: Drag?
    @GestureState private var holding = false

    struct Drag: Equatable {
        let id: String
        let handle: ShiftSpan.Handle
        let origin: ShiftSpan
        var span: ShiftSpan
    }

    /// The hour column: wide enough for the longest label ("12 p. m.") at full size in every text size the grid shows,
    /// so a label is never shrunk or cut (the accessibility audit reports scaled text as clipped).
    @ScaledMetric(relativeTo: .caption2) private var axis: CGFloat = 64

    var body: some View {
        let spans: [String: ShiftSpan] = Dictionary(shifts.map { ($0.id, span(of: $0)) }, uniquingKeysWith: { first, _ in first })
        let hours: ClosedRange<Int> = DayGrid.hours(for: Array(spans.values))
        let places: [String: DayGrid.Place] = DayGrid.places(shifts.map { ($0.id, ShiftSpan(startTime: $0.startTime, endTime: $0.endTime)) })
        let height: CGFloat = CGFloat(hours.upperBound - hours.lowerBound) * hour
        let lifted: String? = drag?.id
        let snapped: ShiftSpan? = drag?.span
        return GeometryReader { (proxy: GeometryProxy) in
            grid(spans: spans, hours: hours, places: places, lane: proxy.size.width - axis - 4)
        }
        .frame(height: height)
        .coordinateSpace(name: "dayGrid")
        .preference(key: ScrollLockKey.self, value: lifted != nil)
        .feedback(.threshold, trigger: lifted, condition: Self.lifts)
        .feedback(.selection, trigger: snapped, condition: Self.snaps)
        .onChange(of: holding, holdEnded)
    }

    private static func lifts(_ old: String?, _ new: String?) -> Bool { new != nil && old != new }
    private static func snaps(_ old: ShiftSpan?, _ new: ShiftSpan?) -> Bool { old != nil && new != nil && old != new }
    private func holdEnded(_ was: Bool, _ now: Bool) { if !now { drag = nil } }

    private func grid(spans: [String: ShiftSpan], hours: ClosedRange<Int>, places: [String: DayGrid.Place], lane: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            lines(hours)
            ForEach(shifts) { shift in
                placed(shift, span: spans[shift.id]!, place: places[shift.id] ?? DayGrid.Place(column: 0, columns: 1), hours: hours, lane: lane)
                    .transition(.inPlace)
            }
            if let drag, let place = places[drag.id] {
                liveLabel(drag.span)
                    .offset(x: axis + CGFloat(place.column) * lane / CGFloat(place.columns), y: max(0, y(drag.span.start, hours) - 34))
                    .zIndex(3)
                    .allowsHitTesting(false)
                    .transition(.inPlace)
            }
        }
    }

    private func placed(_ shift: OwnerShift, span: ShiftSpan, place: DayGrid.Place, hours: ClosedRange<Int>, lane: CGFloat) -> some View {
        let width: CGFloat = lane / CGFloat(place.columns)
        let height: CGFloat = max(CGFloat(span.length) / 60 * hour, NV.target)
        let layer: Double = drag?.id == shift.id ? 2 : (placing[shift.id] != nil ? 1 : 0)
        return block(shift, span: span, height: height)
            .frame(width: max(width - 4, 40))
            .offset(x: axis + CGFloat(place.column) * width, y: y(span.start, hours))
            .zIndex(layer)
    }

    /// Where a minute of the day sits, from the grid's first hour.
    private func y(_ minute: Int, _ hours: ClosedRange<Int>) -> CGFloat {
        CGFloat(minute - hours.lowerBound * 60) / 60 * hour
    }

    private func span(of shift: OwnerShift) -> ShiftSpan {
        if let drag, drag.id == shift.id { return drag.span }
        return placing[shift.id] ?? ShiftSpan(startTime: shift.startTime, endTime: shift.endTime)
    }

    // MARK: Hours

    private func lines(_ hours: ClosedRange<Int>) -> some View {
        ForEach(Array(hours), id: \.self) { value in
            HStack(alignment: .center, spacing: 6) {
                Text(verbatim: Self.hourLabel(value))
                    .font(NV.Font.inter(11.5, .medium, relativeTo: .caption2)).foregroundStyle(NV.Color.grey).monospacedDigit()
                    .lineLimit(1).fixedSize()
                    .frame(width: axis - 8, alignment: .trailing)
                Rectangle().fill(value == 24 ? NV.Color.fieldEdge.opacity(0.5) : NV.Color.line).frame(height: 1)
            }
            .frame(height: 16)
            .offset(y: CGFloat(value - hours.lowerBound) * hour - 8)
            .accessibilityHidden(true)
        }
    }

    /// "9 AM", "12 PM"; from midnight on, the next day's hours ("1 AM").
    static func hourLabel(_ value: Int) -> String {
        if value == 24 { return String(localized: "Midnight") }
        let date = Date(timeIntervalSince1970: TimeInterval((value % 24) * 3600))
        var style = Date.FormatStyle(date: .omitted, time: .omitted).hour(.defaultDigits(amPM: .abbreviated))
        style.timeZone = .gmt
        return date.formatted(style)
    }

    // MARK: A shift

    private func block(_ shift: OwnerShift, span: ShiftSpan, height: CGFloat) -> some View {
        let lifted = drag?.id == shift.id
        let saving = placing[shift.id] != nil
        let pending = shift.state != .published
        return VStack(alignment: .leading, spacing: 1) {
            // A block is as wide as its column: the range, or the start alone at accessibility sizes. In a narrow column
            // (shifts side by side) it wraps onto a second line rather than cutting the end time.
            Text(verbatim: typeSize.isAccessibilitySize ? Format.time(span.startTime) : Format.shiftRange(span.startTime, span.endTime))
            .font(NV.Font.inter(13, .semibold, relativeTo: .footnote)).foregroundStyle(NV.Color.ink).monospacedDigit()
            .lineLimit(2)
            .strikethrough(shift.calledOut, color: NV.Color.grey)
            if height >= 52 {
                Text(verbatim: shift.employeeName).font(NV.Font.inter(12.5, .medium, relativeTo: .caption)).foregroundStyle(NV.Color.ink2).lineLimit(1)
                    .transition(.inPlace)
            }
            if height >= 74, let word = stateWord(shift) {
                Text(word).font(NV.Font.inter(11.5, .semibold, relativeTo: .caption2)).foregroundStyle(shift.state == .changed ? NV.Color.amber : NV.Color.grey)
                    .lineLimit(1)
                    .transition(.inPlace)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 8).padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: height, maxHeight: height, alignment: .topLeading)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(lifted ? NV.Color.teal50 : NV.Color.card))
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2, style: .continuous).fill(NV.Color.teal).frame(width: 3).padding(.vertical, 6).padding(.leading, 2)
        }
        .overlay {
            if lifted {
                RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(NV.Color.teal, lineWidth: 2)
            } else if pending {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(shift.state == .draft ? NV.Color.fieldEdge : NV.Color.amber, style: StrokeStyle(lineWidth: 1.5, dash: [6, 4]))
            } else {
                RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(NV.Color.hairline.opacity(0.14), lineWidth: 1)
            }
        }
        .overlay(alignment: .topTrailing) {
            if saving { ProgressView().controlSize(.mini).tint(NV.Color.ink2).padding(6) }
        }
        .shadow(color: NV.Color.shadow.opacity(lifted && !reduceMotion ? 0.18 : 0), radius: 10, y: 4)
        .scaleEffect(lifted && !reduceMotion ? 1.02 : 1)
        .opacity(saving ? 0.7 : 1)
        .animation(reduceMotion ? nil : Motion.swap, value: lifted)
        .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(alignment: .top) { grip(shift, .start, height: height) }
        .overlay(alignment: .bottom) { grip(shift, .end, height: height) }
        .onTapGesture { if !locked { open(shift) } }
        .gesture(locked ? nil : dragGesture(shift, .move))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label(shift))
        .accessibilityAddTraits(.isButton)
        .accessibilityHint(Text("Opens the shift to edit it"))
        .accessibilityAction { if !locked { open(shift) } }
        .accessibilityAction(named: Text("Duplicate")) { duplicate(shift) }
        .accessibilityAction(named: Text("Move")) { move(shift) }
        .accessibilityAction(named: Text("Delete")) { delete(shift) }
        .modifier(UndoAction(available: canUndo, undo: undo))
        .accessibilityIdentifier("owner.schedule.shift.\(shift.id)")
    }

    /// The top or bottom edge: a short bar to see, a 44 pt band to hold.
    private func grip(_ shift: OwnerShift, _ handle: ShiftSpan.Handle, height: CGFloat) -> some View {
        // The band reaches `inside` points into the shift and the rest past its edge; the bar sits 4 pt inside the edge.
        let band = NV.target
        let inside = min(band / 2, height / 4)
        let top = handle == .start
        return Color.clear
            .frame(maxWidth: .infinity, minHeight: band, maxHeight: band)
            .overlay(alignment: top ? .bottom : .top) {
                Capsule().fill(NV.Color.teal.opacity(drag?.id == shift.id ? 1 : 0.55)).frame(width: 22, height: 4)
                    .padding(top ? .bottom : .top, inside - 8)
            }
            .offset(y: top ? inside - band : band - inside)
            .contentShape(Rectangle())
            .gesture(locked ? nil : dragGesture(shift, handle))
            .accessibilityHidden(true)
    }

    // MARK: Dragging

    private func dragGesture(_ shift: OwnerShift, _ handle: ShiftSpan.Handle) -> some Gesture {
        let origin = ShiftSpan(startTime: shift.startTime, endTime: shift.endTime)
        return LongPressGesture(minimumDuration: handle == .move ? 0.25 : 0.15)
            .sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .named("dayGrid")))
            .updating($holding) { value, state, _ in
                if case .second(true, _) = value { state = true }
            }
            .onChanged { value in
                guard case .second(true, let moved) = value else { return }
                let delta = moved.map { minutes($0.translation.height) } ?? 0
                let span = origin.dragged(handle, by: delta)
                if drag?.id != shift.id { drag = Drag(id: shift.id, handle: handle, origin: origin, span: span) }
                else if drag?.span != span { drag?.span = span }
            }
            .onEnded { value in
                drag = nil
                guard case .second(true, let moved?) = value else { return }
                let span = origin.dragged(handle, by: minutes(moved.translation.height))
                if span != origin { drop(shift, span) }
            }
    }

    private func minutes(_ points: CGFloat) -> Int { Int((points / hour * 60).rounded()) }

    private func liveLabel(_ span: ShiftSpan) -> some View {
        let hours = Format.hours(minutes: span.length)
        return HStack(spacing: 6) {
            Icon("clock", size: 13)
            Text(verbatim: "\(Format.shiftRange(span.startTime, span.endTime)) · \(hours)\u{00A0}h")
            .font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).monospacedDigit()
            .lineLimit(1).fixedSize()
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 10).padding(.vertical, 5).frame(minHeight: 28)
        .background(Capsule().fill(NV.Color.tealFill))
        .accessibilityHidden(true)
    }

    // MARK: Words

    private func stateWord(_ shift: OwnerShift) -> LocalizedStringKey? {
        switch shift.state {
        case .draft: "Draft"
        case .changed: "Changed"
        case .published: shift.calledOut ? "Approved: can’t work" : nil
        }
    }

    private func label(_ shift: OwnerShift) -> Text {
        var parts = [Format.shiftRange(shift.startTime, shift.endTime), shift.employeeName]
        if let place = location(shift) { parts.append(place) }
        if let position = shift.positionName { parts.append(position) }
        switch shift.state {
        case .draft: parts.append(String(localized: "Draft"))
        case .changed: parts.append(String(localized: "Changed"))
        case .published: break
        }
        if shift.isLead { parts.append(String(localized: "Lead")) }
        if shift.calledOut { parts.append(String(localized: "Approved: can’t work")) }
        return Text(verbatim: parts.joined(separator: ", "))
    }
}

/// "Undo" as a named VoiceOver action, only while there's an edit to take back.
private struct UndoAction: ViewModifier {
    let available: Bool
    let undo: () -> Void
    func body(content: Content) -> some View {
        if available { content.accessibilityAction(named: Text("Undo")) { undo() } } else { content }
    }
}
