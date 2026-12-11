import EventKit
import EventKitUI
import SwiftUI
import NevoraEmployeeKit

// Home's next shift, Phase 1 (Dec 6, 2026): how long until it starts, who else works then, and Add to Calendar through
// the system's event editor. The editor runs outside the app, so NEVORA never asks for calendar
// access and never reads the person's calendar.

/// "2 h 15 min" for the dial's countdown and its spoken label. Each number and its unit stay on one line.
enum StartsIn {
    /// "2 h 15 min", "3 h", "45 min". The units read the same in English and Spanish.
    static func duration(_ left: (hours: Int, minutes: Int)) -> String {
        let nbsp = "\u{00A0}"
        let hours = left.hours > 0 ? "\(left.hours)\(nbsp)h" : nil
        let minutes = left.minutes > 0 || left.hours == 0 ? "\(left.minutes)\(nbsp)min" : nil
        return [hours, minutes].compactMap { $0 }.joined(separator: " ")
    }
}

/// The system's new-event editor, filled in with the shift. It runs outside the app (iOS 17 and later), so it needs no
/// calendar permission; the person picks the calendar and saves or cancels there. UIKit presents it straight from the
/// top screen: inside a SwiftUI sheet its out-of-process view comes up blank.
@MainActor
enum CalendarEditor {
    struct Draft {
        let title: String
        let location: String
        let interval: DateInterval
        let timeZone: TimeZone?
    }

    /// "Shift at Calle Loíza", at the shift's address (or the place's name), in the company's time zone. No coworker
    /// names, notes or IDs go into the person's calendar.
    static func draft(_ shift: Shift, timeZone: String) -> Draft? {
        guard let interval = shift.interval(timeZone: timeZone) else { return nil }
        let address = shift.locationAddress?.trimmingCharacters(in: .whitespacesAndNewlines)
        return Draft(title: String(localized: "Shift at \(shift.locationName)"),
                     location: address?.isEmpty == false ? address! : shift.locationName,
                     interval: interval, timeZone: TimeZone(identifier: timeZone))
    }

    /// The delegate for the editor on screen; held until it closes.
    private static var open: Closer?

    static func present(_ draft: Draft, done: @escaping (Bool) -> Void) {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        let store = EKEventStore()
        let event = EKEvent(eventStore: store)
        event.title = draft.title
        event.location = draft.location
        event.startDate = draft.interval.start
        event.endDate = draft.interval.end
        event.timeZone = draft.timeZone
        let editor = EKEventEditViewController()
        editor.eventStore = store
        editor.event = event
        let closer = Closer { saved in open = nil; done(saved) }
        editor.editViewDelegate = closer
        open = closer
        top.present(editor, animated: true)
    }

    @MainActor
    final class Closer: NSObject, @preconcurrency EKEventEditViewDelegate {
        let finish: @MainActor (Bool) -> Void
        init(_ finish: @escaping @MainActor (Bool) -> Void) { self.finish = finish }
        func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
            controller.dismiss(animated: true)
            finish(action == .saved)
        }
    }
}

/// Who else works at the same place during the shift: "Sofía M." with their position and times. Loading, failure and
/// nobody else each say so in place.
struct CoworkersList: View {
    let store: HomeStore
    let shift: Shift
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.surfaceInk) private var surface

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Working with you").font(NV.Font.metaStrong).foregroundStyle(surface.grey)
                .accessibilityAddTraits(.isHeader)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home.coworkers")
        .motion(Motion.arrive, value: phase)
    }

    @ViewBuilder private var content: some View {
        let state = store.coworkersShift == shift.id ? store.coworkers : .idle
        if let read = state.value {
            if read.coworkers.isEmpty {
                Text("No one else is scheduled at \(shift.locationName) during this shift.")
                    .font(NV.Font.bodySmall).foregroundStyle(surface.ink2).fixedSize(horizontal: false, vertical: true)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(read.coworkers.enumerated()), id: \.offset) { index, person in
                        if index > 0 { Rectangle().fill(surface.line).frame(height: 1) }
                        row(person).accessibilityIdentifier("home.coworker.\(index)")
                    }
                    if read.more {
                        Text("More people work this shift than shown here.")
                            .font(NV.Font.meta).foregroundStyle(surface.grey).fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 6)
                    }
                }
            }
            if state.error != nil {
                retry(Text("Coworkers didn’t refresh."))
            }
        } else if state.error != nil {
            retry(state.error == .offline ? Text("You’re offline. Coworkers didn’t load.") : Text("Coworkers didn’t load."))
        } else {
            VStack(alignment: .leading, spacing: 8) { Bone(width: 180, height: 13); Bone(width: 120, height: 13) }
                .padding(.vertical, 11)
                .modifier(Shimmer())
                .accessibilityHidden(true)
                .transition(.inPlace)
        }
    }

    /// Which of loading, list, nobody or retry is showing, so the swap between them animates.
    private var phase: Int {
        let state = store.coworkersShift == shift.id ? store.coworkers : .idle
        if let read = state.value { return (read.coworkers.isEmpty ? 2 : 1) + (state.error == nil ? 0 : 10) }
        return state.error == nil ? 0 : 3
    }

    /// One line per person, like a pass's detail table: the name and role on the left, the hours aligned on the right.
    /// When the line doesn't fit (Spanish times, long names, large text) the hours sit under the name instead.
    /// The name and the role are two texts, each in one colour: Apple's contrast audit misreads one text drawn in white
    /// and grey on the deep teal card. They sit side by side when they fit, else the role goes under the name.
    @ViewBuilder private func who(_ person: Coworker) -> some View {
        let name = Text(verbatim: person.name).font(NV.Font.bodySmallStrong).foregroundStyle(surface.ink)
            .fixedSize(horizontal: false, vertical: true)
        if let role = person.positionName, !role.isEmpty {
            InlineOrStacked(spacing: 8, lineGap: 0) {
                name
                Text(verbatim: role).font(NV.Font.bodySmall).foregroundStyle(surface.grey).fixedSize(horizontal: false, vertical: true)
            }
        } else {
            name
        }
    }

    private func row(_ person: Coworker) -> some View {
        InlineOrStacked {
            who(person)
            Text(verbatim: Format.shiftRange(person.startTime, person.endTime))
                .font(NV.Font.bodySmall).foregroundStyle(surface.ink2).monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 11)
        .accessibilityElement(children: .combine)
    }

    /// The words wrap beside Try again; at accessibility sizes the button moves under them. Never squeezed to one line.
    private func retry(_ text: Text) -> some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
        return layout {
            text.font(NV.Font.bodySmall).foregroundStyle(surface.ink2).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            retryButton.fixedSize()
        }
    }

    private var retryButton: some View {
        Button { Task { await store.loadCoworkers() } } label: { Text("Try again") }
            .buttonStyle(SurfaceButtonStyle(compact: true))
            .frame(minHeight: NV.target)
            .accessibilityIdentifier("home.coworkers.retry")
    }
}

// MARK: - The shift dial

/// The next shift on a 24-hour dial (Jose, Dec 8, 2026: "lets do the dial"). Midnight sits at the top and noon at the
/// bottom, as on the Clock app's bedtime dial, so a shift past midnight wraps the way it feels. Your shift is the one
/// teal arc; the list under the dial names who works with you, so the dial stays a single clean mark (Jose, Dec 8: "clean
/// and premium"). A coral dot marks now while the shift is under a day away; the centre counts down, or shows the day
/// when it's further off. The card's words carry every fact, so VoiceOver hears the countdown and skips the
/// drawing. The arc draws in once when Home opens; under Reduce Motion it is simply there.
struct ShiftDial: View {
    let shift: Shift
    let live: Bool
    let timeZone: String
    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 136
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var drawn: CGFloat = 0
    @Environment(\.surfaceInk) private var surface

    /// The ring's width and the gap between the arcs inside it.
    private static let ring: CGFloat = 10

    var body: some View {
        let side = typeSize.isAccessibilitySize ? min(max(scaled, 168), 200) : min(scaled, 152)
        let outer = side / 2 - Self.ring / 2
        TimelineView(.periodic(from: .now, by: 30)) { context in
            let now = context.date
            // At accessibility sizes the words outgrow any ring that fits the card, so they sit under it at full width
            // and the ring keeps only the day (independent check M7, Dec 9, 2026; the type is never capped).
            VStack(spacing: 12) {
            ZStack {
                Circle().stroke(surface.quiet, lineWidth: Self.ring)
                ForEach(0..<4, id: \.self) { quarter in mark(quarter, radius: outer - Self.ring - 3) }
                DialArc(start: Self.fraction(shift.startTime), length: Self.length(shift.startTime, shift.endTime), radius: outer)
                    .trim(from: 0, to: drawn)
                    .stroke(surface.accent, style: StrokeStyle(lineWidth: Self.ring, lineCap: .round))
                    .animation(reduceMotion ? nil : Motion.settle, value: shift.id)
                if let at = nowFraction(now) {
                    nowDot(at, radius: outer)
                        .animation(reduceMotion ? nil : Motion.settle, value: at)
                }
                if !typeSize.isAccessibilitySize { centre(now) }
            }
            .frame(width: side, height: side)
            if typeSize.isAccessibilitySize { centre(now).frame(maxWidth: .infinity) }
            }
        }
        .onAppear {
            guard drawn == 0 else { return }
            if reduceMotion { drawn = 1 } else { withAnimation(.easeOut(duration: 0.9).delay(0.2)) { drawn = 1 } }
        }
    }

    // MARK: Centre

    /// "starts in 2 h / 15 min", "ends in …" while on shift, or the weekday and date when the shift is a day or more away.
    @ViewBuilder private func centre(_ now: Date) -> some View {
        let interval = shift.interval(timeZone: timeZone)
        // Under way counts as live even in the minutes before Home reloads and says so.
        let underway = live || interval.map { $0.start <= now && now < $0.end } == true
        if underway, let end = interval?.end, let left = Countdown.until(end, from: now) {
            countdown(caption: Text("ends in"), left: left)
                .accessibilityLabel(Text("Ends in \(StartsIn.duration(left))"))
                .accessibilityIdentifier("home.endsIn")
        } else if !underway, let start = interval?.start, let left = Countdown.until(start, from: now) {
            countdown(caption: Text("starts in"), left: left)
                .accessibilityLabel(Text("Starts in \(StartsIn.duration(left))"))
                .accessibilityIdentifier("home.startsIn")
        } else {
            VStack(spacing: 0) {
                Text(verbatim: Format.weekday(shift.date, style: .abbreviated))
                    .font(NV.Font.inter(12, .semibold, relativeTo: .caption)).foregroundStyle(surface.grey)
                Text(verbatim: Self.dayNumber(shift.date))
                    .font(NV.Font.inter(30, .bold, relativeTo: .title)).tracking(-0.5).monospacedDigit()
                    .foregroundStyle(surface.ink)
            }
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .accessibilityHidden(true)
        }
    }

    /// The caption, then the time left with figures bold and units light: "2 h 13 min" on one line, as Jose approved on
    /// the green card. When a value can't fit the ring at full size (long times, large text) the minutes move under the
    /// hours instead; nothing ever shrinks, so the size never jumps from one tick to the next (defect E-06).
    private func countdown(caption: Text, left: (hours: Int, minutes: Int)) -> some View {
        let figure = NV.Font.inter(24, .bold, relativeTo: .title2)
        let unit = NV.Font.inter(14, .semibold, relativeTo: .footnote)
        // Figure and unit are two single-colour texts on one baseline: Apple's contrast audit misreads one text drawn
        // in two colours on the green card.
        func part(_ value: Int, _ suffix: String) -> some View {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(verbatim: "\(value)").font(figure).foregroundStyle(surface.ink)
                    .contentTransition(.numericText(countsDown: true))
                Text(verbatim: suffix).font(unit).foregroundStyle(surface.grey)
            }
            .tracking(-0.3).monospacedDigit().lineLimit(1).fixedSize()
        }
        return VStack(spacing: 2) {
            // Wraps between words at the largest sizes instead of clipping ("empieza / en").
            caption.font(NV.Font.inter(12, .medium, relativeTo: .caption)).foregroundStyle(surface.grey)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            CenteredInlineOrStacked(spacing: 5) {
                if left.hours > 0 { part(left.hours, "h") }
                if left.minutes > 0 || left.hours == 0 { part(left.minutes, "min") }
            }
        }
        .padding(.horizontal, 18)
        .animation(reduceMotion ? nil : Motion.settle, value: left.hours * 60 + left.minutes)
        .accessibilityElement(children: .ignore)
    }

    // MARK: Marks

    /// Midnight, 6, noon and 6 as four quiet points just inside the track, enough to place the arc on the day.
    private func mark(_ quarter: Int, radius: CGFloat) -> some View {
        Circle().fill(surface.chevron.opacity(0.7))
            .frame(width: 3, height: 3)
            .offset(y: -radius)
            .rotationEffect(.degrees(Double(quarter) * 90))
            .accessibilityHidden(true)
    }

    /// Now, as a coral dot ringed in the card’s colour on the track.
    private func nowDot(_ at: Double, radius: CGFloat) -> some View {
        let angle = Angle.degrees(at * 360 - 90)
        return Circle().fill(NV.Color.coral)
            .frame(width: 9, height: 9)
            .overlay(Circle().stroke(surface.nowRing, lineWidth: 2.5))
            .offset(x: cos(angle.radians) * radius, y: sin(angle.radians) * radius)
            .accessibilityHidden(true)
    }

    /// Where now falls on the dial, shown only while the shift is under a day away or under way.
    private func nowFraction(_ now: Date) -> Double? {
        guard let interval = shift.interval(timeZone: timeZone) else { return nil }
        let soon = interval.start.timeIntervalSince(now) < 24 * 3600 && interval.end > now
        guard soon, let zone = TimeZone(identifier: timeZone) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.hour, .minute], from: now)
        return Double((parts.hour ?? 0) * 60 + (parts.minute ?? 0)) / 1440
    }

    // MARK: Clock math

    /// "19:36" as a share of the day, from midnight.
    static func fraction(_ hhmm: String) -> Double {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2 else { return 0 }
        return Double(parts[0] * 60 + parts[1]) / 1440
    }

    /// The share of the day a shift covers; an end at or before the start is the next day.
    static func length(_ start: String, _ end: String) -> Double {
        let from = fraction(start), to = fraction(end)
        return to > from ? to - from : to + 1 - from
    }

    private static func dayNumber(_ iso: String) -> String {
        let parts = iso.split(separator: "-")
        guard parts.count == 3, let day = Int(parts[2]) else { return "" }
        return "\(day)"
    }
}

/// An arc on the dial: from `start` (a share of the day, midnight at the top) clockwise for `length`.
struct DialArc: Shape {
    var start: Double
    var length: Double
    let radius: CGFloat

    /// Animatable, so a new next shift sweeps the arc to its place.
    var animatableData: AnimatablePair<Double, Double> {
        get { AnimatablePair(start, length) }
        set { start = newValue.first; length = newValue.second }
    }

    func path(in rect: CGRect) -> Path {
        var path = Path()
        // In SwiftUI's flipped coordinates `clockwise: false` runs clockwise on screen.
        path.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: radius,
                    startAngle: .degrees(start * 360 - 90), endAngle: .degrees((start + length) * 360 - 90), clockwise: false)
        return path
    }
}

/// The card's two quiet ways on, side by side under a hairline: Add to Calendar and View schedule. No icon circles and
/// no second button; at accessibility sizes each takes the full width, one above the other.
struct ShiftActions: View {
    let shift: Shift
    let timeZone: String
    let open: () -> Void
    @State private var added = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.surfaceInk) private var surface

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        VStack(spacing: 0) {
            Rectangle().fill(surface.line).frame(height: 1)
            layout {
                Button(action: add) {
                    HStack(spacing: 8) {
                        Icon(added ? "checkCircle" : "calendar", size: 17)
                            .foregroundStyle(added ? surface.success : surface.accent)
                            .contentTransition(.opacity)
                            .accessibilityHidden(true)
                        // One label whose words change in place, not two labels fading through each other (E-26).
                        Text(added ? LocalizedStringKey("In your calendar") : LocalizedStringKey("Add to Calendar"))
                            .contentTransition(.interpolate)
                            .font(NV.Font.bodySmallStrong)
                            .foregroundStyle(added ? surface.success : surface.link)
                    }
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(surface.rowFill)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .disabled(shift.interval(timeZone: timeZone) == nil)
                .accessibilityIdentifier("home.addToCalendar")
                .accessibilityHint(added ? Text("Adds it again") : Text(verbatim: ""))
                Rectangle().fill(surface.line)
                    .frame(width: typeSize.isAccessibilitySize ? nil : 1, height: typeSize.isAccessibilitySize ? 1 : 28)
                Button(action: open) {
                    HStack(spacing: 6) {
                        Text("View schedule").font(NV.Font.bodySmallStrong).foregroundStyle(surface.link)
                        Icon("caretRight", size: 13).foregroundStyle(surface.accent).accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(surface.rowFill)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("home.shift")
            }
            // Clear of the card's rounded corners, so each row's frame sits wholly on the card.
            .padding(.horizontal, 8).padding(.bottom, 8)
        }
        .motion(Motion.arrive, value: added)
    }

    private func add() {
        guard let draft = CalendarEditor.draft(shift, timeZone: timeZone) else { return }
        CalendarEditor.present(draft) { saved in
            guard saved else { return }
            withMotion(Motion.arrive) { added = true }
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Added to your calendar."))
        }
    }
}

/// Two views on one line, the first at the leading edge and the second at the trailing edge, when both fit at their
/// natural width; otherwise the second sits under the first. Unlike ViewThatFits it keeps one copy of each view, so
/// VoiceOver and the accessibility audit see the row once.
struct InlineOrStacked: Layout {
    var spacing: CGFloat = 12
    var lineGap: CGFloat = 2

    private func inline(_ subviews: Subviews, width: CGFloat?) -> Bool {
        guard subviews.count == 2, let width else { return subviews.count == 2 }
        let a = subviews[0].sizeThatFits(.unspecified), b = subviews[1].sizeThatFits(.unspecified)
        return a.width + spacing + b.width <= width
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return .zero }
        if inline(subviews, width: proposal.width) {
            let a = subviews[0].sizeThatFits(.unspecified), b = subviews[1].sizeThatFits(.unspecified)
            return CGSize(width: proposal.width ?? a.width + spacing + b.width, height: max(a.height, b.height))
        }
        let column = ProposedViewSize(width: proposal.width, height: nil)
        let a = subviews[0].sizeThatFits(column), b = subviews[1].sizeThatFits(column)
        return CGSize(width: proposal.width ?? max(a.width, b.width), height: a.height + lineGap + b.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        if inline(subviews, width: bounds.width) {
            let b = subviews[1].sizeThatFits(.unspecified)
            subviews[0].place(at: CGPoint(x: bounds.minX, y: bounds.minY), proposal: .unspecified)
            subviews[1].place(at: CGPoint(x: bounds.maxX - b.width, y: bounds.minY), proposal: .unspecified)
        } else {
            let column = ProposedViewSize(width: bounds.width, height: nil)
            let a = subviews[0].sizeThatFits(column)
            subviews[0].place(at: CGPoint(x: bounds.minX, y: bounds.minY), proposal: column)
            subviews[1].place(at: CGPoint(x: bounds.minX, y: bounds.minY + a.height + lineGap), proposal: column)
        }
    }
}

/// One or two views centred on a line when they fit side by side at their natural size; otherwise centred one above the
/// other. Never scales text, so a countdown keeps one size from tick to tick.
struct CenteredInlineOrStacked: Layout {
    var spacing: CGFloat = 5
    var lineGap: CGFloat = 0

    private func sizes(_ subviews: Subviews) -> [CGSize] { subviews.map { $0.sizeThatFits(.unspecified) } }
    private func inline(_ sizes: [CGSize], width: CGFloat?) -> Bool {
        guard sizes.count > 1 else { return true }
        let total = sizes.reduce(0) { $0 + $1.width } + spacing * CGFloat(sizes.count - 1)
        return width.map { total <= $0 } ?? true
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let all = sizes(subviews)
        guard !all.isEmpty else { return .zero }
        if inline(all, width: proposal.width) {
            return CGSize(width: all.reduce(0) { $0 + $1.width } + spacing * CGFloat(all.count - 1), height: all.map(\.height).max() ?? 0)
        }
        let lines = stacked(subviews, all, width: proposal.width)
        return CGSize(width: lines.map(\.width).max() ?? 0, height: lines.reduce(0) { $0 + $1.height } + lineGap * CGFloat(lines.count - 1))
    }

    /// One above the other, each held to the width there is: a part longer than the line (Spanish "Política de
    /// privacidad" at the largest sizes) wraps instead of pushing the whole page past the screen's edge.
    private func stacked(_ subviews: Subviews, _ ideal: [CGSize], width: CGFloat?) -> [CGSize] {
        zip(subviews, ideal).map { view, size in
            guard let width, size.width > width else { return size }
            return view.sizeThatFits(ProposedViewSize(width: width, height: nil))
        }
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let all = sizes(subviews)
        if inline(all, width: bounds.width) {
            let total = all.reduce(0) { $0 + $1.width } + spacing * CGFloat(all.count - 1)
            var x = bounds.midX - total / 2
            for (view, size) in zip(subviews, all) {
                // Baselines line up when both parts share a font, which they do; centre each vertically on the line.
                view.place(at: CGPoint(x: x, y: bounds.midY - size.height / 2), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
        } else {
            var y = bounds.minY
            for (view, size) in zip(subviews, stacked(subviews, all, width: bounds.width)) {
                view.place(at: CGPoint(x: bounds.midX - size.width / 2, y: y), proposal: ProposedViewSize(size))
                y += size.height + lineGap
            }
        }
    }
}
