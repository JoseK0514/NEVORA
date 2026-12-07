import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// Next shift (Employee): small, medium and the three Lock Screen families. Time, day and location only; no pay.
struct NextShiftWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NextShift", provider: GlanceProvider()) { entry in
            NextShiftView(entry: entry)
        }
        .configurationDisplayName("Next shift")
        .description("When and where you work next.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
    }
}

struct NextShiftView: View {
    let entry: GlanceEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode

    /// What the widget can say: clocked in now (the open punch, with a running timer), a scheduled shift running now,
    /// the next one, nothing scheduled, or open the app.
    enum Content {
        case onClock(OnShiftState, location: String, shift: GlanceShift?)
        case current(GlanceShift)
        case next(GlanceShift)
        case none
        case openApp(LocalizedStringResource)
    }

    var content: Content {
        guard let snapshot = entry.snapshot else { return .openApp("Open NEVORA to see your next shift.") }
        guard let employee = snapshot.employee else { return .openApp("For employees") }
        if entry.freshness == .stale { return .openApp("Open NEVORA to update your next shift.") }
        // The open punch is only as good as when it was read: past the fresh window the widget falls back to the
        // schedule rather than run a timer for a shift that may have ended at the Clocker.
        if entry.freshness == .fresh, let punch = employee.onShift, punch.phase != .ended {
            let current = entry.moment?.current
            return .onClock(punch, location: employee.onShiftLocation ?? current?.locationName ?? "", shift: current)
        }
        if let current = entry.moment?.current { return .current(current) }
        if let next = entry.moment?.next { return .next(next) }
        return .none
    }

    var format: GlanceFormat { GlanceFormat(timeZone: entry.snapshot?.timeZone ?? TimeZone.current.identifier) }
    var ink: GlanceInk { GlanceInk(mode: mode) }
    var updated: String? { glanceUpdated(entry.snapshot, entry.freshness) }

    var body: some View {
        Group {
            switch family {
            case .accessoryInline: inline
            case .accessoryCircular: circular
            case .accessoryRectangular: rectangular
            case .systemMedium: medium
            default: small
            }
        }
        .widgetURL(link.url)
        .glanceBackground()
    }

    var link: GlanceLink {
        switch content {
        case .onClock: .time
        case .current(let shift), .next(let shift): .schedule(day: Self.isoDay(shift.start, zone: format.zone))
        default: .schedule(day: nil)
        }
    }

    // MARK: Home Screen

    var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            switch content {
            case .onClock(let punch, let location, let shift):
                GlanceEyebrow(live: true, title: punch.phase == .onBreak ? "On break" : "On shift", updated: updated)
                Spacer(minLength: 6)
                OnShiftTimer(state: punch).font(GlanceStyle.heroTimer).tracking(-1.2).foregroundStyle(ink.primary)
                    .lineLimit(1).minimumScaleFactor(0.7)
                Text("Since \(format.time(punch.clockedInAt))").font(GlanceStyle.meta).foregroundStyle(ink.secondary).lineLimit(1)
                Spacer(minLength: 8)
                if let shift { ShiftProgress(shift: shift, format: format) } else { place(location) }
            case .current(let shift):
                GlanceEyebrow(live: true, title: "On shift", updated: updated)
                Spacer(minLength: 6)
                Text("Until \(format.time(shift.end))").font(GlanceStyle.title).foregroundStyle(ink.primary).lineLimit(1)
                Spacer(minLength: 8)
                ShiftProgress(shift: shift, format: format)
            case .next(let shift):
                GlanceEyebrow(icon: "calendar", title: "Next shift", updated: updated)
                Spacer(minLength: 6)
                Text(format.relativeDay(shift.start, now: entry.date)).font(GlanceStyle.lead).foregroundStyle(ink.primary).lineLimit(1)
                GlanceClock(date: shift.start, format: format).foregroundStyle(ink.primary)
                Text(verbatim: "– \(format.time(shift.end))").font(GlanceStyle.meta).foregroundStyle(ink.secondary).lineLimit(1)
                Spacer(minLength: 8)
                place(shift.locationName)
            case .none:
                GlanceEyebrow(icon: "calendar", title: "Next shift", updated: updated)
                Spacer(minLength: 6)
                OpenAppNote(icon: "calendar", text: "No shifts scheduled")
            case .openApp(let text):
                GlanceEyebrow(icon: "calendar", title: "Next shift")
                Spacer(minLength: 6)
                OpenAppNote(icon: "calendar", text: text)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    func place(_ name: String) -> some View {
        HStack(spacing: 4) {
            GlanceIcon(name: "location", size: 12)
            Text(verbatim: name).font(GlanceStyle.meta).lineLimit(1)
        }
        .foregroundStyle(ink.secondary)
    }

    /// The small widget, then the shifts after it, past a hairline. Signed out or stale, the note takes the width.
    @ViewBuilder var medium: some View {
        switch content {
        case .onClock, .current, .next:
            HStack(alignment: .top, spacing: 16) {
                small
                Rectangle().fill(ink.glassEdge).frame(width: 1).padding(.vertical, 2)
                later.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        default:
            small
        }
    }

    /// Shifts after the one the left side shows.
    var laterShifts: [GlanceShift] {
        let shown: Date? = switch content {
        case .onClock(_, _, let shift): shift?.start ?? entry.date
        case .current(let shift), .next(let shift): shift.start
        default: nil
        }
        guard let shown, let shifts = entry.snapshot?.employee?.shifts else { return [] }
        return Array(shifts.filter { $0.start > shown }.prefix(3))
    }

    @ViewBuilder var later: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text("After that").font(GlanceStyle.eyebrow).tracking(0.8).textCase(.uppercase).foregroundStyle(ink.primary)
            if laterShifts.isEmpty {
                Text("No shifts scheduled").font(GlanceStyle.meta).foregroundStyle(ink.secondary)
            }
            ForEach(laterShifts) { shift in
                VStack(alignment: .leading, spacing: 1) {
                    Text(format.relativeDay(shift.start, now: entry.date)).font(GlanceStyle.label).foregroundStyle(ink.primary).lineLimit(1)
                    Text(verbatim: format.range(shift)).font(GlanceStyle.meta).monospacedDigit().foregroundStyle(ink.secondary)
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: Lock Screen: day and time; the location is hidden while the phone is locked.

    var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            switch content {
            case .onClock(let punch, let location, _):
                Text(punch.phase == .onBreak ? "On break" : "On shift").font(.headline).widgetAccentable()
                OnShiftTimer(state: punch)
                Text(verbatim: location).privacySensitive()
            case .current(let shift):
                Text("On shift").font(.headline).widgetAccentable()
                Text("Until \(format.time(shift.end))")
                Text(verbatim: shift.locationName).privacySensitive()
            case .next(let shift):
                Text("Next shift · \(format.relativeDay(shift.start, now: entry.date))").font(.headline).widgetAccentable()
                Text(verbatim: format.range(shift))
                Text(verbatim: shift.locationName).privacySensitive()
            case .none:
                Text("Next shift").font(.headline).widgetAccentable()
                Text("No shifts scheduled")
            case .openApp:
                Text("Next shift").font(.headline).widgetAccentable()
                Text("Open NEVORA to update")
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    @ViewBuilder var inline: some View {
        switch content {
        case .onClock(let punch, _, _): Text("Since \(format.time(punch.clockedInAt))")
        case .current(let shift): Text("On shift until \(format.time(shift.end))")
        case .next(let shift): Text(verbatim: "\(format.relativeDay(shift.start, now: entry.date)) \(format.time(shift.start))")
        case .none: Text("No shifts scheduled")
        case .openApp: Text("Open NEVORA to update")
        }
    }

    var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            switch content {
            case .current(let shift), .next(let shift):
                VStack(spacing: 0) {
                    GlanceIcon(name: "clock", size: 12).widgetAccentable()
                    Text(shift.start, format: Date.FormatStyle(timeZone: format.zone).hour(.defaultDigits(amPM: .omitted)).minute())
                        .font(.system(size: 13, weight: .semibold)).minimumScaleFactor(0.6)
                }
            case .onClock:
                GlanceIcon(name: "clock", size: 20).widgetAccentable()
            default:
                GlanceIcon(name: "calendar", size: 20).widgetAccentable()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    // MARK: VoiceOver

    var spoken: Text {
        switch content {
        case .onClock(let punch, let location, _):
            if punch.phase == .onBreak { return Text("On break at \(location). On shift since \(format.time(punch.clockedInAt))") }
            return Text("On shift at \(location) since \(format.time(punch.clockedInAt))")
        case .current(let shift): return Text("On shift until \(format.time(shift.end)) at \(shift.locationName)")
        case .next(let shift):
            return Text("Next shift \(format.relativeDay(shift.start, now: entry.date)), \(format.time(shift.start)) to \(format.time(shift.end)) at \(shift.locationName)")
        case .none: return Text("No shifts scheduled")
        case .openApp(let text): return Text(text)
        }
    }

    static func isoDay(_ date: Date, zone: TimeZone) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}

/// How far through the scheduled shift: a bar the system fills on its own, the start and end under it.
struct ShiftProgress: View {
    let shift: GlanceShift
    let format: GlanceFormat
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let ink = GlanceInk(mode: mode)
        VStack(alignment: .leading, spacing: 5) {
            ProgressView(timerInterval: shift.start...shift.end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                .progressViewStyle(.linear)
                .tint(ink.onHero ? GlanceStyle.glow : ink.primary)
                .widgetAccentable()
            HStack {
                Text(verbatim: format.time(shift.start))
                Spacer(minLength: 4)
                Text(verbatim: format.time(shift.end))
            }
            .font(GlanceStyle.eyebrow).monospacedDigit().foregroundStyle(ink.secondary).lineLimit(1)
        }
        .accessibilityHidden(true)
    }
}
