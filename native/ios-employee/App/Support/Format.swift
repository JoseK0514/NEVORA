import Foundation
import SwiftUI
import NevoraEmployeeKit

/// Locale-aware formatting of business dates ("yyyy-MM-dd") and wall-clock times ("HH:mm"). Business dates are
/// calendar days in the company's zone, so they are formatted in UTC to avoid any device-zone shift.
enum Format {
    static var locale: Locale { Locale.autoupdatingCurrent }
    private static let utc = TimeZone(identifier: "UTC")!

    static func time(_ hhmm: String) -> String {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2, let date = Calendar.utc.date(from: DateComponents(year: 2026, month: 1, day: 1, hour: parts[0], minute: parts[1])) else { return hhmm }
        var style = Date.FormatStyle(date: .omitted, time: .shortened, locale: locale)
        style.timeZone = utc
        return date.formatted(style)
    }

    static func timeRange(_ start: String, _ end: String) -> String { "\(time(start)) – \(time(end))" }

    static func weekday(_ iso: String, style: Date.FormatStyle.Symbol.Weekday = .wide) -> String {
        guard let date = CalendarMath.date(iso) else { return iso }
        var f = Date.FormatStyle(locale: locale).weekday(style)
        f.timeZone = utc
        return date.formatted(f).capitalized(with: locale)
    }

    static func dayMonth(_ iso: String) -> String {
        guard let date = CalendarMath.date(iso) else { return iso }
        var f = Date.FormatStyle(locale: locale).month(.abbreviated).day()
        f.timeZone = utc
        return date.formatted(f)
    }

    static func dayNumber(_ iso: String) -> String { String(Int(iso.suffix(2)) ?? 0) }

    /// "Dec 7 – 13" / "7–13 dic".
    static func weekRange(_ weekStart: String) -> String {
        guard let start = CalendarMath.date(weekStart), let end = CalendarMath.addDays(6, to: weekStart).flatMap(CalendarMath.date) else { return weekStart }
        let f = DateIntervalFormatter()
        f.locale = locale
        f.timeZone = utc
        f.dateTemplate = "MMMd"
        return f.string(from: start, to: end)
    }

    /// "Monday, Dec 8" / "lunes, 8 dic".
    static func longDay(_ iso: String) -> String {
        guard let date = CalendarMath.date(iso) else { return iso }
        var f = Date.FormatStyle(locale: locale).weekday(.wide).month(.abbreviated).day()
        f.timeZone = utc
        let text = date.formatted(f)
        return text.prefix(1).uppercased(with: locale) + text.dropFirst()
    }

    /// "Dec 20 – 22", "Dec 30 – Jan 2" or one day as "Thu, Dec 10".
    static func dateRange(_ start: String, _ end: String) -> String {
        guard let a = CalendarMath.date(start), let b = CalendarMath.date(end) else { return start }
        if start == end {
            var f = Date.FormatStyle(locale: locale).weekday(.abbreviated).month(.abbreviated).day()
            f.timeZone = utc
            return a.formatted(f)
        }
        let f = DateIntervalFormatter()
        f.locale = locale
        f.timeZone = utc
        f.dateTemplate = "MMMd"
        return f.string(from: a, to: b)
    }

    /// Month abbreviation for a date key ("DEC").
    static func monthShort(_ iso: String) -> String {
        guard let date = CalendarMath.date(iso) else { return "" }
        var f = Date.FormatStyle(locale: locale).month(.abbreviated)
        f.timeZone = utc
        return date.formatted(f).replacingOccurrences(of: ".", with: "").uppercased(with: locale)
    }

    /// An instant as a date in the company's zone ("Dec 3").
    static func instantDay(_ date: Date, timeZone: String) -> String {
        var f = Date.FormatStyle(locale: locale).month(.abbreviated).day()
        f.timeZone = TimeZone(identifier: timeZone) ?? .current
        return date.formatted(f)
    }

    /// Hours as "7.5 h" with locale decimal.
    static func hours(minutes: Int) -> String {
        let value = Double(minutes) / 60
        return value.formatted(.number.precision(.fractionLength(0...1)).locale(locale))
    }

    /// "Today", "Tomorrow" or "In 3 days" for the next week; nil further out or in the past.
    static func relativeDay(_ iso: String, timeZone: String) -> LocalizedStringKey? {
        guard let day = CalendarMath.date(iso), let today = CalendarMath.date(today(in: timeZone)),
              let days = Calendar.utc.dateComponents([.day], from: today, to: day).day else { return nil }
        switch days {
        case 0: return "Today"
        case 1: return "Tomorrow"
        case 2...6: return "In \(days) days"
        default: return nil
        }
    }

    static func today(in timeZone: String) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timeZone) ?? .current
        let c = calendar.dateComponents([.year, .month, .day], from: .now)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

extension Calendar {
    static let utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()
}
