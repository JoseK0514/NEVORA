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
        return unbroken(date.formatted(style))
    }

    /// The dash between two times, so "1:00 PM – 5:00 PM" never wraps inside the range. Text may break after an en
    /// dash even before a no-break space, so a word joiner (U+2060) holds the dash to the second time.
    static let rangeDash = "\u{00A0}–\u{2060}\u{00A0}"
    /// A time keeps its parts on one line ("5:00 p. m." never leaves "p. m." on the next line).
    static func unbroken(_ text: String) -> String { text.replacingOccurrences(of: " ", with: "\u{00A0}") }

    /// A time that ends a sentence. Spanish times end in "p. m.", whose period also closes the sentence, so the sentence's
    /// own period would make "p. m.."; this drops the time's last period. English times are unchanged.
    static func sentenceEnd(_ time: String) -> String { time.hasSuffix(".") ? String(time.dropLast()) : time }

    static func timeRange(_ start: String, _ end: String) -> String { "\(time(start))\(rangeDash)\(time(end))" }

    /// A shift that ends before it starts ends the next day (an overnight shift).
    static func endsNextDay(_ start: String, _ end: String) -> Bool {
        func minutes(_ hhmm: String) -> Int? {
            let parts = hhmm.split(separator: ":").compactMap { Int($0) }
            return parts.count >= 2 ? parts[0] * 60 + parts[1] : nil
        }
        guard let s = minutes(start), let e = minutes(end) else { return false }
        return e < s
    }

    /// "+1 day", kept on one line, for an end time on the next day.
    static var nextDay: String { unbroken(String(localized: "+1 day")) }

    /// A shift's times; an overnight end says it's the next day ("10:00 PM – 6:00 AM +1 day").
    static func shiftRange(_ start: String, _ end: String) -> String {
        endsNextDay(start, end) ? "\(timeRange(start, end))\u{00A0}\(nextDay)" : timeRange(start, end)
    }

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

    /// "Dec 7 – 13" / "7–13 dic"; across New Year "Dec 28 – Jan 3" / "28 dic – 3 ene", without the years.
    static func weekRange(_ weekStart: String) -> String {
        guard let start = CalendarMath.date(weekStart), let end = CalendarMath.addDays(6, to: weekStart).flatMap(CalendarMath.date) else { return weekStart }
        return shortRange(start, end, startKey: weekStart, endKey: CalendarMath.addDays(6, to: weekStart) ?? weekStart)
    }

    /// A range in month and day. The interval formatter adds both years when a range crosses New Year
    /// ("28 de dic de 2026–3 de ene de 2027"), which wraps on a phone; a range of a month or less reads clearly without them.
    private static func shortRange(_ start: Date, _ end: Date, startKey: String, endKey: String) -> String {
        if startKey.prefix(4) != endKey.prefix(4), end.timeIntervalSince(start) <= 31 * 86_400 {
            // Spanish ranges read "30 de nov – 6 de dic", so each end keeps its "de".
            let day = DateFormatter()
            day.locale = locale
            day.timeZone = utc
            day.dateFormat = locale.language.languageCode == .spanish ? "d 'de' MMM" : DateFormatter.dateFormat(fromTemplate: "MMMd", options: 0, locale: locale)
            return "\(day.string(from: start))\(rangeDash)\(day.string(from: end))"
        }
        let f = DateIntervalFormatter()
        f.locale = locale
        f.timeZone = utc
        f.dateTemplate = "MMMd"
        return f.string(from: start, to: end)
    }

    /// "Monday, Dec 8" / "Lunes, 8 dic". Inside a sentence ("Día de pago: martes, 20 nov") Spanish keeps the weekday
    /// lowercase, so pass `midSentence`.
    static func longDay(_ iso: String, midSentence: Bool = false) -> String {
        guard let date = CalendarMath.date(iso) else { return iso }
        var f = Date.FormatStyle(locale: locale).weekday(.wide).month(.abbreviated).day()
        f.timeZone = utc
        let text = date.formatted(f)
        return midSentence ? text : text.prefix(1).uppercased(with: locale) + text.dropFirst()
    }

    /// "Dec 20 – 22", "Dec 30 – Jan 2" or one day as "Thu, Dec 10".
    static func dateRange(_ start: String, _ end: String) -> String {
        guard let a = CalendarMath.date(start), let b = CalendarMath.date(end) else { return start }
        if start == end {
            var f = Date.FormatStyle(locale: locale).weekday(.abbreviated).month(.abbreviated).day()
            f.timeZone = utc
            return a.formatted(f)
        }
        return shortRange(a, b, startKey: start, endKey: end)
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
    // MARK: Instants in the company's zone

    private static func zone(_ id: String) -> TimeZone { TimeZone(identifier: id) ?? .current }

    /// "7:58 AM" for an instant, in the company's zone.
    static func clock(_ date: Date, timeZone: String) -> String {
        var f = Date.FormatStyle(date: .omitted, time: .shortened, locale: locale)
        f.timeZone = zone(timeZone)
        return unbroken(date.formatted(f))
    }

    /// The business date ("2026-12-02") an instant falls on in the company's zone.
    static func instantISODay(_ date: Date, timeZone: String) -> String {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone(timeZone)
        let d = c.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
    }

    /// "January 4, 2027" for an instant, in the company's zone: the day a company closes.
    static func instantFullDay(_ date: Date, timeZone: String) -> String {
        var f = Date.FormatStyle(locale: locale).month(.wide).day().year()
        f.timeZone = zone(timeZone)
        return date.formatted(f)
    }

    /// "Wed, Dec 2" for an instant, in the company's zone.
    static func instantDayLong(_ date: Date, timeZone: String) -> String {
        var f = Date.FormatStyle(locale: locale).weekday(.abbreviated).month(.abbreviated).day()
        f.timeZone = zone(timeZone)
        return date.formatted(f)
    }

    /// "8 h 2 min", "45 min" or "0 min": recorded time as the web shows it.
    static func duration(seconds: Int) -> String {
        let minutes = max(0, seconds) / 60, h = minutes / 60, m = minutes % 60
        if h == 0 { return String(localized: "\(m)\u{00A0}min") }
        return m == 0 ? String(localized: "\(h)\u{00A0}h") : String(localized: "\(h)\u{00A0}h \(m)\u{00A0}min")
    }

    /// "Monday" for the server's day number (0 = Sunday), in the person's language.
    static func dayName(_ dayOfWeek: Int) -> String {
        var c = Calendar(identifier: .gregorian)
        c.locale = locale
        let names = c.standaloneWeekdaySymbols
        return names.indices.contains(dayOfWeek) ? names[dayOfWeek].capitalized(with: locale) : ""
    }
}

extension Calendar {
    static let utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

}
