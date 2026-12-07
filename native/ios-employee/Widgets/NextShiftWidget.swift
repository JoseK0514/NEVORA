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

    /// What the widget can say: a shift running now, the next one, nothing scheduled, or open the app.
    enum Content {
        case current(GlanceShift, then: GlanceShift?)
        case next(GlanceShift, then: GlanceShift?)
        case none
        case openApp(LocalizedStringResource)
    }

    var content: Content {
        guard let snapshot = entry.snapshot else { return .openApp("Open NEVORA to see your next shift.") }
        guard snapshot.employee != nil else { return .openApp("For employees") }
        if entry.freshness == .stale { return .openApp("Open NEVORA to update your next shift.") }
        if let current = entry.moment?.current { return .current(current, then: entry.moment?.next) }
        if let next = entry.moment?.next { return .next(next, then: entry.moment?.following) }
        return .none
    }

    var opensApp: Bool { if case .openApp = content { true } else { false } }

    var format: GlanceFormat { GlanceFormat(timeZone: entry.snapshot?.timeZone ?? TimeZone.current.identifier) }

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
        case .current(let shift, _), .next(let shift, _): .schedule(day: Self.isoDay(shift.start, zone: format.zone))
        default: .schedule(day: nil)
        }
    }

    // MARK: Home Screen

    var small: some View {
        VStack(alignment: .leading, spacing: 4) {
            switch content {
            case .current(let shift, _):
                GlanceHeader(icon: "clock", title: "On shift")
                Spacer(minLength: 0)
                Text("Until \(format.time(shift.end))").font(GlanceStyle.title).foregroundStyle(GlanceStyle.ink).lineLimit(2)
                Text(shift.locationName).font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
            case .next(let shift, _):
                GlanceHeader(icon: "calendar", title: "Next shift")
                Spacer(minLength: 0)
                Text(format.relativeDay(shift.start, now: entry.date)).font(GlanceStyle.title).foregroundStyle(GlanceStyle.ink).lineLimit(1)
                Text(format.range(shift)).font(GlanceStyle.bodyStrong).foregroundStyle(GlanceStyle.ink).lineLimit(1).minimumScaleFactor(0.8)
                Text(shift.locationName).font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
            case .none:
                GlanceHeader(icon: "calendar", title: "Next shift")
                Spacer(minLength: 0)
                Text("No shifts scheduled").font(GlanceStyle.bodyStrong).foregroundStyle(GlanceStyle.ink)
            case .openApp(let text):
                GlanceHeader(icon: "calendar", title: "Next shift")
                Spacer(minLength: 0)
                OpenAppNote(text: text)
            }
            if let snapshot = entry.snapshot, !opensApp {
                FreshnessLine(snapshot: snapshot, freshness: entry.freshness)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    var medium: some View {
        HStack(alignment: .top, spacing: 16) {
            small
            if case .next(_, let then?) = content { following(then) }
            else if case .current(_, let then?) = content { following(then) }
        }
    }

    func following(_ shift: GlanceShift) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("After that").font(GlanceStyle.label).foregroundStyle(GlanceStyle.grey)
            Spacer(minLength: 0)
            Text(format.relativeDay(shift.start, now: entry.date)).font(GlanceStyle.bodyStrong).foregroundStyle(GlanceStyle.ink).lineLimit(1)
            Text(format.range(shift)).font(GlanceStyle.body).foregroundStyle(GlanceStyle.ink).lineLimit(1).minimumScaleFactor(0.8)
            Text(shift.locationName).font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(.leading, 16)
        .overlay(alignment: .leading) { Rectangle().fill(GlanceStyle.teal50).frame(width: 1) }
        .accessibilityElement(children: .combine)
    }

    // MARK: Lock Screen: day and time; the location is hidden while the phone is locked.

    var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            switch content {
            case .current(let shift, _):
                Text("On shift").font(.headline).widgetAccentable()
                Text("Until \(format.time(shift.end))")
                Text(shift.locationName).privacySensitive()
            case .next(let shift, _):
                Text("Next shift · \(format.relativeDay(shift.start, now: entry.date))").font(.headline).widgetAccentable()
                Text(format.range(shift))
                Text(shift.locationName).privacySensitive()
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

    var inline: some View {
        switch content {
        case .current(let shift, _): Text("On shift until \(format.time(shift.end))")
        case .next(let shift, _): Text("\(format.relativeDay(shift.start, now: entry.date)) \(format.time(shift.start))")
        case .none: Text("No shifts scheduled")
        case .openApp: Text("Open NEVORA to update")
        }
    }

    var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            switch content {
            case .current(let shift, _), .next(let shift, _):
                VStack(spacing: 0) {
                    GlanceIcon(name: "clock", size: 12).widgetAccentable()
                    Text(shift.start, format: Date.FormatStyle(timeZone: format.zone).hour(.defaultDigits(amPM: .omitted)).minute())
                        .font(.system(size: 13, weight: .semibold)).minimumScaleFactor(0.6)
                }
            default:
                GlanceIcon(name: "clock", size: 20).widgetAccentable()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    // MARK: VoiceOver

    var spoken: Text {
        switch content {
        case .current(let shift, _): Text("On shift until \(format.time(shift.end)) at \(shift.locationName)")
        case .next(let shift, _):
            Text("Next shift \(format.relativeDay(shift.start, now: entry.date)), \(format.time(shift.start)) to \(format.time(shift.end)) at \(shift.locationName)")
        case .none: Text("No shifts scheduled")
        case .openApp(let text): Text(text)
        }
    }

    static func isoDay(_ date: Date, zone: TimeZone) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}
