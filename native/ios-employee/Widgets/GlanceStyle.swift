import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// The Direction B tokens the widgets use (the app's `NV` in App/Design/Theme.swift; same values, light only). Kept small
/// on purpose: widgets are one card, one figure, a few lines.
enum GlanceStyle {
    static let teal = Color(red: 11 / 255, green: 110 / 255, blue: 105 / 255)        // #0B6E69
    static let teal50 = Color(red: 232 / 255, green: 243 / 255, blue: 241 / 255)     // #E8F3F1
    static let ink = Color(red: 17 / 255, green: 21 / 255, blue: 23 / 255)           // #111517
    static let grey = Color(red: 106 / 255, green: 113 / 255, blue: 118 / 255)       // #6A7176
    static let amber = Color(red: 138 / 255, green: 75 / 255, blue: 0)               // #8A4B00
    static let card = Color.white

    static func inter(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle) -> Font {
        .custom("Inter", size: size, relativeTo: style).weight(weight)
    }
    static let label = inter(13, .semibold, relativeTo: .footnote)
    static let title = inter(17, .bold, relativeTo: .headline)
    static let body = inter(15, .regular, relativeTo: .body)
    static let bodyStrong = inter(15, .semibold, relativeTo: .body)
    static let meta = inter(13, .regular, relativeTo: .footnote)
    static let figure = inter(34, .bold, relativeTo: .largeTitle)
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

/// The small label at the top of each widget: a teal icon and the widget's name.
struct GlanceHeader: View {
    let icon: String
    let title: LocalizedStringResource
    var body: some View {
        HStack(spacing: 6) {
            GlanceIcon(name: icon, size: 15).foregroundStyle(GlanceStyle.teal).widgetAccentable()
            Text(title).font(GlanceStyle.label).foregroundStyle(GlanceStyle.grey).lineLimit(1)
        }
    }
}

/// Days and times in the company's time zone and the person's language: "Tue, Dec 8" · "mar, 8 dic", "8:00 AM" ·
/// "8:00 a. m.". Calendar days from the server (yyyy-MM-dd) are read as days, never shifted by a zone.
struct GlanceFormat {
    let zone: TimeZone

    init(timeZone: String) { zone = TimeZone(identifier: timeZone) ?? .current }

    func day(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).weekday(.abbreviated).month(.abbreviated).day()) }
    func time(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).hour().minute()) }
    func range(_ shift: GlanceShift) -> String { "\(time(shift.start)) – \(time(shift.end))" }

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

/// The line under a widget when its data is aging, and the whole body when it is stale or missing.
struct FreshnessLine: View {
    let snapshot: GlanceSnapshot
    let freshness: GlanceSnapshot.Freshness
    var body: some View {
        if freshness != .fresh {
            Text("Updated \(GlanceFormat(timeZone: snapshot.timeZone).time(snapshot.observedAt))")
                .font(GlanceStyle.meta).foregroundStyle(GlanceStyle.grey).lineLimit(1)
        }
    }
}

struct OpenAppNote: View {
    let text: LocalizedStringResource
    var body: some View {
        Text(text).font(GlanceStyle.body).foregroundStyle(GlanceStyle.ink).fixedSize(horizontal: false, vertical: true)
    }
}

extension View {
    /// White card on the Home Screen; iOS removes it in tinted, clear and Lock Screen modes.
    func glanceBackground() -> some View { containerBackground(for: .widget) { GlanceStyle.card } }
}
