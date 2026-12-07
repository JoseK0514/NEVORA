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

    @ViewBuilder var home: some View {
        if let owner, showsFacts {
            if family == .systemMedium { medium(owner) } else { small(owner) }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                GlanceEyebrow(icon: "team", title: "On now")
                Spacer(minLength: 6)
                OpenAppNote(icon: "team", text: entry.snapshot?.role == .employee ? "For Owners" : "Open NEVORA to see who’s on now.")
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spoken)
        }
    }

    /// The label, the count against the day's plan, the plan as a track, then the one thing that may need the Owner
    /// (who hasn't clocked in) or, when nobody is missing, who is on.
    func small(_ owner: OwnerGlance) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            GlanceEyebrow(icon: "team", title: "On now", updated: glanceUpdated(entry.snapshot, entry.freshness))
            Spacer(minLength: 6)
            count(owner)
            if owner.scheduled > 0 { steps(owner).padding(.top, 9) }
            Spacer(minLength: 10)
            if owner.notClockedIn > 0 {
                missing(owner.notClockedIn)
            } else if !owner.onNow.isEmpty {
                faces(owner, limit: 3)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    /// The reference's card: label and status pill, the figure with the faces beside it, the track, a hairline, and
    /// who they are.
    func medium(_ owner: OwnerGlance) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            GlanceEyebrow(icon: "team", title: "On now", updated: glanceUpdated(entry.snapshot, entry.freshness),
                          pill: owner.notClockedIn > 0 ? missing(owner.notClockedIn) : nil)
            Spacer(minLength: 4)
            HStack(alignment: .center, spacing: 12) {
                count(owner)
                Spacer(minLength: 0)
                if !owner.onNow.isEmpty { faces(owner, limit: 4) }
            }
            if owner.scheduled > 0 { steps(owner).padding(.top, 8) }
            Spacer(minLength: 8)
            GlanceHairline()
            names(owner).padding(.top, 9)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    /// "2 of 3": the count, and the day's plan on its baseline when something was scheduled.
    func count(_ owner: OwnerGlance) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text(owner.onNowCount, format: .number).font(GlanceStyle.hero).tracking(-1.6).monospacedDigit()
                .contentTransition(.numericText()).widgetAccentable()
            if owner.scheduled > 0 { Text("of \(owner.scheduled)").font(GlanceStyle.lead).monospacedDigit() }
        }
        .foregroundStyle(ink.primary).lineLimit(1).minimumScaleFactor(0.8)
    }

    /// One segment per scheduled person: clocked in glows, not clocked in is amber, still to start is the track.
    func steps(_ owner: OwnerGlance) -> some View {
        GlanceSteps(done: min(owner.onNowCount, owner.scheduled), attention: owner.notClockedIn, total: owner.scheduled)
    }

    /// Up to `limit` faces, each ringed in the hero's colour so the overlap never cuts a letter, and "+2" for the rest
    /// on a disc of the same size.
    func faces(_ owner: OwnerGlance, limit: Int) -> some View {
        let rest = owner.onNowCount - min(owner.onNow.count, limit)
        return HStack(spacing: -7) {
            ForEach(owner.onNow.prefix(limit), id: \.self) { GlanceAvatar(name: $0.name) }
            if rest > 0 {
                Text(verbatim: "+\(rest)").font(GlanceStyle.inter(11, .bold, relativeTo: .caption2))
                    .dynamicTypeSize(...DynamicTypeSize.large)
                    .foregroundStyle(ink.primary)
                    .frame(width: 28, height: 28).background(Circle().fill(ink.glass))
                    .padding(2).background(Circle().fill(ink.onHero ? GlanceStyle.teal : .clear))
            }
        }
        .accessibilityHidden(true)
    }

    func missing(_ count: Int) -> GlancePill {
        GlancePill(text: count == 1 ? "1 not clocked in" : "\(count) not clocked in", icon: "warning", tone: .attention)
    }

    /// Who is working, by name, and at the right who is on a break: one name when it is one person, else how many.
    func names(_ owner: OwnerGlance) -> some View {
        let working = owner.onNow.filter { !$0.onBreak }.prefix(3).map(\.name)
        let resting = owner.onNow.filter(\.onBreak)
        return HStack(spacing: 8) {
            if !working.isEmpty {
                Text(verbatim: working.formatted(.list(type: .and, width: .short))).font(GlanceStyle.meta).lineLimit(1)
            }
            Spacer(minLength: 4)
            if let first = resting.first {
                HStack(spacing: 4) {
                    GlanceIcon(name: "timer", size: 12)
                    Group { resting.count == 1 ? Text("\(first.name) on break") : Text("\(resting.count) on break") }
                        .font(GlanceStyle.meta).lineLimit(1)
                }
                .layoutPriority(1)
            }
            GlanceIcon(name: "caretRight", size: 11)
        }
        .foregroundStyle(ink.primary)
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
