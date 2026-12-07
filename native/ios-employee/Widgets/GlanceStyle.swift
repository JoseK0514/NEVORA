import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// The Direction B tokens the widgets use (the app's `NV` in App/Design/Theme.swift; same values, light only).
///
/// Every widget is a piece of the app's Home hero: the same teal ramp, top-right light, bottom-left shade and ruled
/// lines, white Inter, one large figure and frosted glass for what supports it. On the Home Screen it reads as NEVORA
/// before the name under it does. In tinted and clear modes iOS removes the hero and the text follows the system.
enum GlanceStyle {
    static let teal = Color(hex: 0x0B6E69)
    static let teal50 = Color(hex: 0xE8F3F1)
    static let ink = Color(hex: 0x111517)
    static let grey = Color(hex: 0x6A7176)
    static let amber = Color(hex: 0x8A4B00)
    static let amber50 = Color(hex: 0xFDF3E4)
    static let card = Color.white
    /// The hero's own top-right light (HeroBackground's #3FB3A8), lifted so a live dot reads on teal.
    static let glow = Color(hex: 0x8FE3D8)
    /// A deeper teal set into the hero, for neutral pills (white text at 9:1).
    static let inset = Color(hex: 0x05302E).opacity(0.5)
    /// The avatar disc: white initials at 8.9:1.
    static let disc = Color(hex: 0x13524E)
    /// Amber lifted to read on teal, for the track's "not clocked in" segments.
    static let amberGlow = Color(hex: 0xF5C27A)

    static func inter(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle) -> Font {
        .custom("Inter", size: size, relativeTo: style).weight(weight)
    }
    static let eyebrow = inter(11, .semibold, relativeTo: .caption2)
    static let label = inter(13, .semibold, relativeTo: .footnote)
    static let title = inter(17, .bold, relativeTo: .headline)
    static let body = inter(15, .regular, relativeTo: .body)
    static let bodyStrong = inter(15, .semibold, relativeTo: .body)
    static let lead = inter(15, .semibold, relativeTo: .subheadline)
    static let meta = inter(12.5, .medium, relativeTo: .footnote)
    static let pill = inter(11, .semibold, relativeTo: .caption2)
    static let note = inter(14, .semibold, relativeTo: .subheadline)
    /// The one large figure: a time, a count or a running timer.
    static let hero = inter(40, .bold, relativeTo: .largeTitle)
    static let heroTimer = inter(34, .bold, relativeTo: .largeTitle)
    static let figure = inter(34, .bold, relativeTo: .largeTitle)
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// The app's hero surface (App/Design/Hero.swift `HeroBackground`), at the same scale, as the widget's background.
struct GlanceHero: View {
    var body: some View {
        ZStack {
            LinearGradient(stops: [.init(color: Color(hex: 0x0E7A74), location: 0),
                                   .init(color: Color(hex: 0x0B6E69), location: 0.4),
                                   .init(color: Color(hex: 0x06403C), location: 1)],
                           startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
            RadialGradient(colors: [Color(hex: 0x3FB3A8).opacity(0.32), .clear], center: .topTrailing, startRadius: 0, endRadius: 220)
            RadialGradient(colors: [Color(hex: 0x05302E).opacity(0.8), .clear], center: .bottomLeading, startRadius: 0, endRadius: 200)
            Rules().stroke(Color.white.opacity(0.05), lineWidth: 1)
                .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.4), .init(color: .clear, location: 1)],
                                     startPoint: .top, endPoint: .bottom))
        }
        .accessibilityHidden(true)
    }

    private struct Rules: Shape {
        func path(in rect: CGRect) -> Path {
            var path = Path()
            var y: CGFloat = 28
            while y < rect.maxY {
                path.move(to: CGPoint(x: rect.minX, y: y)); path.addLine(to: CGPoint(x: rect.maxX, y: y)); y += 28
            }
            return path
        }
    }
}

/// White on the hero; the system's own colours once iOS tints the widget or shows it on the Lock Screen.
struct GlanceInk {
    let mode: WidgetRenderingMode
    var onHero: Bool { mode == .fullColor }
    var primary: Color { onHero ? .white : .primary }
    /// Supporting lines keep white on the hero (DESIGN.MD `--b-on-band-2`): hierarchy comes from size and weight.
    var secondary: Color { onHero ? .white : .secondary }
    var glass: Color { onHero ? .white.opacity(0.14) : .primary.opacity(0.1) }
    var glassEdge: Color { onHero ? .white.opacity(0.18) : .clear }
}

/// A Phosphor icon from the widget's asset catalog (copies of the app's, see tools/icons.mjs). Decorative.
struct GlanceIcon: View {
    let name: String
    var size: CGFloat = 16
    var body: some View {
        Image("Icons/\(name)").renderingMode(.template).resizable().scaledToFit()
            .frame(width: size, height: size).accessibilityHidden(true)
    }
}

/// The quiet label at the top of each widget (the reference's "Paycheck estimate"): an icon, or the live dot while a
/// shift runs, and the widget's name in sentence case. A status pill can sit at the right; once the data is aging
/// the pill says when it was read instead.
struct GlanceEyebrow: View {
    var icon: String? = nil
    var live = false
    let title: LocalizedStringResource
    var updated: String? = nil
    var pill: GlancePill? = nil
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let ink = GlanceInk(mode: mode)
        HStack(spacing: 6) {
            if live {
                Circle().fill(ink.onHero ? GlanceStyle.glow : ink.primary).frame(width: 7, height: 7)
                    .overlay(Circle().stroke(GlanceStyle.glow.opacity(ink.onHero ? 0.35 : 0), lineWidth: 4))
                    .padding(.horizontal, 2).widgetAccentable()
            } else if let icon {
                GlanceIcon(name: icon, size: 13).widgetAccentable()
            }
            Text(title).font(GlanceStyle.label).lineLimit(1).layoutPriority(1)
            Spacer(minLength: 6)
            if let updated {
                GlancePill(text: "\(updated)", icon: "refresh")
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text("Updated \(updated)"))
            } else if let pill {
                pill
            }
        }
        .foregroundStyle(ink.primary)
    }
}

/// A status pill (the reference's "Payroll processing"): a word, never colour alone, since iOS may draw the widget in
/// one colour. Neutral is a deeper teal inset on the hero; attention is the app's amber on cream.
struct GlancePill: View {
    enum Tone { case neutral, attention }
    let text: LocalizedStringResource
    var icon: String? = nil
    var tone: Tone = .neutral
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let ink = GlanceInk(mode: mode)
        let attention = tone == .attention && ink.onHero
        HStack(spacing: 4) {
            if let icon { GlanceIcon(name: icon, size: 10) }
            Text(text).font(GlanceStyle.pill).monospacedDigit().lineLimit(1)
        }
        .foregroundStyle(attention ? GlanceStyle.amber : ink.primary)
        .padding(.horizontal, 8).frame(height: 21)
        .background(Capsule().fill(attention ? GlanceStyle.amber50 : ink.onHero ? GlanceStyle.inset : ink.glass))
        .overlay(Capsule().strokeBorder(attention || !ink.onHero ? .clear : Color.white.opacity(0.12), lineWidth: 1))
        .fixedSize()
    }
}

/// "X of Y" as a track of equal segments (the reference's step track), drawn from shapes and redrawn with each
/// timeline entry. Done segments glow; segments that need attention are amber; the rest are the empty track. Past
/// twelve, one continuous bar, so the segments never shrink to slivers.
struct GlanceSteps: View {
    let done: Int
    var attention: Int = 0
    let total: Int
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let ink = GlanceInk(mode: mode)
        let empty = ink.onHero ? Color.white.opacity(0.2) : ink.primary.opacity(0.2)
        let full = ink.onHero ? GlanceStyle.glow : ink.primary
        let warm = ink.onHero ? GlanceStyle.amberGlow : ink.primary.opacity(0.55)
        Group {
            if total <= 12 {
                HStack(spacing: 3) {
                    ForEach(0..<max(total, 1), id: \.self) { index in
                        Capsule().fill(index < done ? full : index < done + attention ? warm : empty)
                            .widgetAccentable(index < done)
                    }
                }
            } else {
                GeometryReader { proxy in
                    let unit = proxy.size.width / CGFloat(total)
                    ZStack(alignment: .leading) {
                        Capsule().fill(empty)
                        Capsule().fill(warm).frame(width: unit * CGFloat(min(done + attention, total)))
                        Capsule().fill(full).frame(width: unit * CGFloat(min(done, total))).widgetAccentable()
                    }
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

/// Initials on a disc, with a ring in the hero's own colour so neighbours in a stack stay apart without cutting each
/// other's letters (initials at ~40% of the diameter, never under 11pt).
struct GlanceAvatar: View {
    let name: String
    var size: CGFloat = 28
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let ink = GlanceInk(mode: mode)
        Text(verbatim: Self.initials(name)).font(GlanceStyle.inter(max(11, size * 0.4), .bold, relativeTo: .caption2))
            .dynamicTypeSize(...DynamicTypeSize.large)
            .foregroundStyle(ink.primary)
            .frame(width: size, height: size)
            .background(Circle().fill(ink.onHero ? GlanceStyle.disc : ink.glass))
            .padding(2)
            .background(Circle().fill(ink.onHero ? GlanceStyle.teal : .clear))
            .accessibilityHidden(true)
    }

    /// "Ana R." → "AR"; one letter for one name.
    static func initials(_ name: String) -> String {
        String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased()
    }
}

/// The reference's divider between the figure and the row under it.
struct GlanceHairline: View {
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        Rectangle().fill(GlanceInk(mode: mode).onHero ? Color.white.opacity(0.16) : Color.primary.opacity(0.15)).frame(height: 1)
    }
}

/// Frosted glass from the hero (mock `.glass`), for the supporting panel and chips.
struct GlanceGlass<S: InsettableShape>: ViewModifier {
    let shape: S
    @Environment(\.widgetRenderingMode) private var mode
    func body(content: Content) -> some View {
        let ink = GlanceInk(mode: mode)
        content.background(shape.fill(ink.glass)).overlay(shape.strokeBorder(ink.glassEdge, lineWidth: 1))
    }
}

extension View {
    func glanceGlass<S: InsettableShape>(_ shape: S) -> some View { modifier(GlanceGlass(shape: shape)) }
}

/// Days and times in the company's time zone and the person's language: "Tue, Dec 8" · "mar, 8 dic", "8:00 AM" ·
/// "8:00 a. m.". Calendar days from the server (yyyy-MM-dd) are read as days, never shifted by a zone.
struct GlanceFormat {
    let zone: TimeZone

    init(timeZone: String) { zone = TimeZone(identifier: timeZone) ?? .current }

    func day(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).weekday(.abbreviated).month(.abbreviated).day()) }
    func time(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).hour().minute()) }
    func range(_ shift: GlanceShift) -> String { "\(time(shift.start)) – \(time(shift.end))" }

    /// The time split for the hero: "9:00" large, "AM" small beside it. Locales on a 24-hour clock get no period.
    func clock(_ date: Date) -> (time: String, period: String?) {
        let formatter = DateFormatter()
        formatter.timeZone = zone
        formatter.setLocalizedDateFormatFromTemplate("jmm")
        let pattern = formatter.dateFormat ?? "H:mm"
        guard pattern.contains("a") else { return (formatter.string(from: date), nil) }
        formatter.dateFormat = pattern.replacingOccurrences(of: "a", with: "").trimmingCharacters(in: .whitespaces)
        let time = formatter.string(from: date).trimmingCharacters(in: .whitespaces)
        formatter.dateFormat = "a"
        return (time, formatter.string(from: date))
    }

    /// "Today", "Tomorrow" or the short day, in the company's zone.
    func relativeDay(_ date: Date, now: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        if calendar.isDate(date, inSameDayAs: now) { return String(localized: "Today") }
        if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now), calendar.isDate(date, inSameDayAs: tomorrow) {
            return String(localized: "Tomorrow")
        }
        return day(date)
    }

    static func calendarDay(_ text: String) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let parts = text.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return text }
        return date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.abbreviated).month(.abbreviated).day())
    }
}

/// "9:00" large with "AM" beside it on the baseline.
struct GlanceClock: View {
    let date: Date
    let format: GlanceFormat
    var body: some View {
        let parts = format.clock(date)
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(verbatim: parts.time).font(GlanceStyle.hero).tracking(-1.6).monospacedDigit()
            if let period = parts.period { Text(verbatim: period).font(GlanceStyle.lead) }
        }
        .lineLimit(1).minimumScaleFactor(0.7)
    }
}

/// The time the data was read, for the eyebrow, once it is aging (fresh data needs no stamp).
func glanceUpdated(_ snapshot: GlanceSnapshot?, _ freshness: GlanceSnapshot.Freshness) -> String? {
    guard let snapshot, freshness == .aging else { return nil }
    return GlanceFormat(timeZone: snapshot.timeZone).time(snapshot.observedAt)
}

/// When there is nothing to show: the widget's glyph on glass and one line that says what to do.
struct OpenAppNote: View {
    let icon: String
    let text: LocalizedStringResource
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        let ink = GlanceInk(mode: mode)
        VStack(alignment: .leading, spacing: 10) {
            GlanceIcon(name: icon, size: 17).foregroundStyle(ink.primary).frame(width: 36, height: 36).glanceGlass(Circle()).widgetAccentable()
            Text(text).font(GlanceStyle.note).foregroundStyle(ink.primary).lineLimit(3).fixedSize(horizontal: false, vertical: true)
        }
    }
}

extension View {
    /// The hero on the Home Screen; iOS removes it in tinted, clear and Lock Screen modes.
    func glanceBackground() -> some View { containerBackground(for: .widget) { GlanceHero() } }
}
