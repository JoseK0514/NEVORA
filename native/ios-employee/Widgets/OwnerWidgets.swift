import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// On now (Owner): how many people are clocked in, and on the medium widget who. The Lock Screen shows the count only.
struct OnNowWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "OnNow", provider: GlanceProvider()) { OnNowView(entry: $0) }
            .configurationDisplayName("On now")
            .description("Who is clocked in at your company.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

struct OnNowView: View {
    let entry: GlanceEntry
    @Environment(\.widgetFamily) private var family

    var owner: OwnerGlance? { entry.snapshot?.owner }
    /// Names only while the data is fresh or aging; a stale list could name someone who left hours ago.
    var showsFacts: Bool { owner != nil && entry.freshness != .stale }

    var body: some View {
        Group {
            if family == .accessoryCircular { circular } else { home }
        }
        .widgetURL(GlanceLink.home.url)
        .glanceBackground()
    }

    var home: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                GlanceHeader(icon: "team", title: "On now")
                Spacer(minLength: 0)
                if let owner, showsFacts {
                    Text(owner.onNowCount, format: .number).font(GlanceStyle.figure).foregroundStyle(GlanceStyle.ink)
                        .contentTransition(.numericText())
                    if owner.notClockedIn == 1 {
                        Text("1 not clocked in").font(GlanceStyle.meta).foregroundStyle(GlanceStyle.amber).lineLimit(1)
                    } else if owner.notClockedIn > 1 {
                        Text("\(owner.notClockedIn) not clocked in").font(GlanceStyle.meta).foregroundStyle(GlanceStyle.amber).lineLimit(1)
                    }
                    if let snapshot = entry.snapshot { FreshnessLine(snapshot: snapshot, freshness: entry.freshness) }
                } else {
                    OpenAppNote(text: entry.snapshot?.role == .employee ? "For Owners" : "Open NEVORA to see who’s on now.")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spoken)
            if family == .systemMedium, let owner, showsFacts, !owner.onNow.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(owner.onNow.prefix(4), id: \.self) { person in
                        VStack(alignment: .leading, spacing: 0) {
                            Text(person.name).font(GlanceStyle.bodyStrong).foregroundStyle(GlanceStyle.ink).lineLimit(1)
                            Text(person.onBreak ? "On break · \(person.locationName)" : person.locationName)
                                .font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
    }

    var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            if let owner, showsFacts {
                VStack(spacing: 0) {
                    Text(owner.onNowCount, format: .number).font(.system(size: 20, weight: .bold)).widgetAccentable()
                    Text("on now").font(.system(size: 10)).lineLimit(1).minimumScaleFactor(0.7)
                }
            } else {
                GlanceIcon(name: "team", size: 20).widgetAccentable()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    var spoken: Text {
        guard let owner, showsFacts else { return Text("Open NEVORA to see who’s on now.") }
        return owner.onNowCount == 1 ? Text("1 person is clocked in") : Text("\(owner.onNowCount) people are clocked in")
    }
}

/// Needs you (Owner): how many requests wait, by kind. No names, reasons or dates.
struct NeedsYouWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NeedsYou", provider: GlanceProvider()) { NeedsYouView(entry: $0) }
            .configurationDisplayName("Needs you")
            .description("Requests waiting for your decision.")
            .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryInline])
    }
}

struct NeedsYouView: View {
    let entry: GlanceEntry
    @Environment(\.widgetFamily) private var family

    var waiting: OwnerGlance.Waiting? { entry.freshness == .stale ? nil : entry.snapshot?.owner?.waiting }

    var body: some View {
        Group {
            switch family {
            case .accessoryInline: inline
            case .accessoryRectangular: rectangular
            default: small
            }
        }
        .widgetURL(GlanceLink.requests.url)
        .glanceBackground()
    }

    /// One line per kind with something waiting: "2 time-off requests".
    var lines: [Text] {
        guard let waiting else { return [] }
        var lines: [Text] = []
        if let n = waiting.timeOff, n > 0 { lines.append(n == 1 ? Text("1 time-off request") : Text("\(n) time-off requests")) }
        if let n = waiting.shiftChanges, n > 0 { lines.append(n == 1 ? Text("1 shift change") : Text("\(n) shift changes")) }
        if let n = waiting.timeFixes, n > 0 { lines.append(n == 1 ? Text("1 time fix") : Text("\(n) time fixes")) }
        return lines
    }

    var small: some View {
        VStack(alignment: .leading, spacing: 4) {
            GlanceHeader(icon: "requests", title: "Needs you")
            Spacer(minLength: 0)
            if let waiting, let total = waiting.total {
                Text(total, format: .number).font(GlanceStyle.figure).foregroundStyle(GlanceStyle.ink).contentTransition(.numericText())
                if total == 0 {
                    Text("Nothing waiting").font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey)
                } else {
                    ForEach(Array(lines.prefix(2).enumerated()), id: \.offset) { _, line in
                        line.font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
                    }
                }
            } else if waiting != nil {
                // A kind couldn't be read: the total isn't known, so no number stands in for it.
                Text("Couldn’t check every request").font(GlanceStyle.body).foregroundStyle(GlanceStyle.ink)
            } else {
                OpenAppNote(text: entry.snapshot?.role == .employee ? "For Owners" : "Open NEVORA to see what needs you.")
            }
            if let snapshot = entry.snapshot, waiting != nil { FreshnessLine(snapshot: snapshot, freshness: entry.freshness) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Needs you").font(.headline).widgetAccentable()
            if let total = waiting?.total {
                if total == 0 { Text("Nothing waiting") } else { ForEach(Array(lines.prefix(2).enumerated()), id: \.offset) { $0.element } }
            } else {
                Text("Open NEVORA to update")
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    @ViewBuilder var inline: some View {
        if let total = waiting?.total {
            if total == 1 { Text("1 request waiting") } else { Text("\(total) requests waiting") }
        } else {
            Text("Open NEVORA to update")
        }
    }

    var spoken: Text {
        guard let total = waiting?.total else { return Text("Open NEVORA to see what needs you.") }
        if total == 0 { return Text("Nothing waiting") }
        return total == 1 ? Text("1 request waiting") : Text("\(total) requests waiting")
    }
}
