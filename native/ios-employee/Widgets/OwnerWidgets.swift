import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// On now (Owner): how many people are clocked in and, as initials, who; the medium widget names them. The Lock Screen
/// shows the count only.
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
    @Environment(\.widgetRenderingMode) private var mode

    var owner: OwnerGlance? { entry.snapshot?.owner }
    /// Names only while the data is fresh or aging; a stale list could name someone who left hours ago.
    var showsFacts: Bool { owner != nil && entry.freshness != .stale }
    var ink: GlanceInk { GlanceInk(mode: mode) }

    var body: some View {
        Group {
            if family == .accessoryCircular { circular } else { home }
        }
        .widgetURL(GlanceLink.home.url)
        .glanceBackground()
    }

    var home: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                GlanceEyebrow(icon: "team", title: "On now", updated: showsFacts ? glanceUpdated(entry.snapshot, entry.freshness) : nil)
                Spacer(minLength: 6)
                if let owner, showsFacts {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(owner.onNowCount, format: .number).font(GlanceStyle.hero).tracking(-1.6).monospacedDigit()
                            .contentTransition(.numericText()).widgetAccentable()
                        // Against the day's plan: "2 of 3" says more than "2". Only when something was scheduled.
                        if owner.scheduled > 0 { Text("of \(owner.scheduled)").font(GlanceStyle.lead).monospacedDigit() }
                    }
                    .foregroundStyle(ink.primary).lineLimit(1).minimumScaleFactor(0.8)
                    if family != .systemMedium, !owner.onNow.isEmpty { faces(owner.onNow).padding(.top, 4) }
                    Spacer(minLength: 8)
                    if owner.notClockedIn > 0 { missing(owner.notClockedIn) }
                } else {
                    OpenAppNote(icon: "team", text: entry.snapshot?.role == .employee ? "For Owners" : "Open NEVORA to see who’s on now.")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spoken)
            if family == .systemMedium, let owner, showsFacts, !owner.onNow.isEmpty {
                Rectangle().fill(ink.glassEdge).frame(width: 1).padding(.vertical, 2)
                people(owner.onNow)
            }
        }
    }

    /// Up to four initials, overlapping, and "+2" for the rest.
    func faces(_ people: [GlancePerson]) -> some View {
        HStack(spacing: -7) {
            ForEach(people.prefix(4), id: \.self) { person in
                Text(verbatim: Self.initials(person.name)).font(GlanceStyle.inter(10, .bold, relativeTo: .caption2))
                    .dynamicTypeSize(...DynamicTypeSize.xLarge)
                    .foregroundStyle(ink.primary)
                    .frame(width: 26, height: 26)
                    // A deep teal disc (white initials at 8.9:1) with a light rim, so overlapping faces stay apart.
                    .background(Circle().fill(ink.onHero ? Color(hex: 0x13524E) : ink.glass))
                    .overlay(Circle().strokeBorder(ink.onHero ? Color.white.opacity(0.4) : .clear, lineWidth: 1.5))
            }
            if people.count > 4 {
                Text(verbatim: "+\(people.count - 4)").font(GlanceStyle.inter(10, .bold, relativeTo: .caption2))
                    .foregroundStyle(ink.primary).padding(.leading, 11)
            }
        }
        .accessibilityHidden(true)
    }

    /// "1 not clocked in" on a warm chip: the one thing on this widget that may need the Owner.
    func missing(_ count: Int) -> some View {
        HStack(spacing: 4) {
            GlanceIcon(name: "warning", size: 11)
            Group { count == 1 ? Text("1 not clocked in") : Text("\(count) not clocked in") }
                .font(GlanceStyle.inter(11.5, .semibold, relativeTo: .caption)).lineLimit(1).minimumScaleFactor(0.85)
        }
        .foregroundStyle(ink.onHero ? GlanceStyle.amber : ink.primary)
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(Capsule().fill(ink.onHero ? GlanceStyle.amber50 : ink.glass))
    }

    /// Who is on, on glass: initials, the name, and where (or that they are on a break).
    func people(_ people: [GlancePerson]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(people.prefix(3), id: \.self) { person in
                HStack(spacing: 8) {
                    Text(verbatim: Self.initials(person.name)).font(GlanceStyle.inter(10, .bold, relativeTo: .caption2))
                        .dynamicTypeSize(...DynamicTypeSize.xLarge)
                        .frame(width: 26, height: 26).glanceGlass(Circle())
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: person.name).font(GlanceStyle.label).lineLimit(1)
                        Group { if person.onBreak { Text("On break") } else { Text(verbatim: person.locationName) } }
                            .font(GlanceStyle.meta).lineLimit(1)
                    }
                }
                .foregroundStyle(ink.primary)
            }
            if people.count > 3 {
                Text(verbatim: "+\(people.count - 3)").font(GlanceStyle.label).foregroundStyle(ink.secondary).padding(.leading, 34)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .combine)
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
        let count = owner.onNowCount == 1 ? Text("1 person is clocked in") : Text("\(owner.onNowCount) people are clocked in")
        return owner.scheduled > 0 ? Text("\(count), of \(owner.scheduled) scheduled") : count
    }

    /// "Ana R." → "AR"; one letter for one name.
    static func initials(_ name: String) -> String {
        String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased()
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
    @Environment(\.widgetRenderingMode) private var mode

    var waiting: OwnerGlance.Waiting? { entry.freshness == .stale ? nil : entry.snapshot?.owner?.waiting }
    var ink: GlanceInk { GlanceInk(mode: mode) }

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

    /// One line per kind with something waiting, with the kind's icon from Requests: "2 time-off requests".
    var lines: [(icon: String, text: Text)] {
        guard let waiting else { return [] }
        var lines: [(icon: String, text: Text)] = []
        if let n = waiting.timeOff, n > 0 { lines.append(("timeOff", n == 1 ? Text("1 time-off request") : Text("\(n) time-off requests"))) }
        if let n = waiting.shiftChanges, n > 0 { lines.append(("swap", n == 1 ? Text("1 shift change") : Text("\(n) shift changes"))) }
        if let n = waiting.timeFixes, n > 0 { lines.append(("fixTime", n == 1 ? Text("1 time fix") : Text("\(n) time fixes"))) }
        return lines
    }

    var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            GlanceEyebrow(icon: "requests", title: "Needs you", updated: waiting != nil ? glanceUpdated(entry.snapshot, entry.freshness) : nil)
            Spacer(minLength: 6)
            if let waiting, let total = waiting.total {
                if total == 0 {
                    OpenAppNote(icon: "checkCircle", text: "Nothing waiting")
                } else {
                    Text(total, format: .number).font(GlanceStyle.hero).tracking(-1.6).monospacedDigit()
                        .foregroundStyle(ink.primary).contentTransition(.numericText()).widgetAccentable()
                    Spacer(minLength: 6)
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(lines.prefix(3).enumerated()), id: \.offset) { _, line in
                            HStack(spacing: 6) {
                                GlanceIcon(name: line.icon, size: 12)
                                line.text.font(GlanceStyle.meta).lineLimit(1).minimumScaleFactor(0.85)
                            }
                            .foregroundStyle(ink.secondary)
                        }
                    }
                }
            } else if waiting != nil {
                // A kind couldn't be read: the total isn't known, so no number stands in for it.
                OpenAppNote(icon: "warning", text: "Couldn’t check every request")
            } else {
                OpenAppNote(icon: "requests", text: entry.snapshot?.role == .employee ? "For Owners" : "Open NEVORA to see what needs you.")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Needs you").font(.headline).widgetAccentable()
            if let total = waiting?.total {
                if total == 0 { Text("Nothing waiting") } else { ForEach(Array(lines.prefix(2).enumerated()), id: \.offset) { $0.element.text } }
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
