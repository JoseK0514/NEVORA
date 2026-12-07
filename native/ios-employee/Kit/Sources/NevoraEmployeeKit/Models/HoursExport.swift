import Foundation

/// The hours export: the web's Reports CSV for 1 to 31 days (GET /owner/hours-export/{start}/{end}/{en|es}), shared from
/// the phone. Recorded hours, not payroll.
public struct HoursExportRequest: Equatable, Sendable {
    public enum Language: String, Sendable { case en, es }
    /// The workplace's dates, inclusive.
    public let startDate: String
    public let endDate: String
    public let language: Language

    public init(startDate: String, endDate: String, language: Language) {
        self.startDate = startDate; self.endDate = endDate; self.language = language
    }

    /// The name the web gives the same file.
    public var filename: String { "nevora-reports-\(startDate)-\(endDate).csv" }

    /// Why this can't be sent, if anything: a date that isn't real, or a period that isn't 1 to 31 days.
    public var problem: String? {
        guard let start = Self.day(startDate), let end = Self.day(endDate) else { return "date" }
        let days = Self.calendar.dateComponents([.day], from: start, to: end).day ?? -1
        return (0...30).contains(days) ? nil : "period"
    }

    static let calendar: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }()
    static func day(_ text: String) -> Date? {
        guard text.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil else { return nil }
        let f = DateFormatter()
        f.calendar = calendar; f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = calendar.timeZone
        f.dateFormat = "yyyy-MM-dd"; f.isLenient = false
        // Round trip, so 2026-02-30 is refused rather than rolled into March.
        guard let date = f.date(from: text), f.string(from: date) == text else { return nil }
        return date
    }
}
