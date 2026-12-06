import Foundation
import Observation

/// The published schedule, one week per page. Neighbouring weeks are fetched ahead so a page turn shows content at
/// once; each week is cached for the session and refreshed whenever it comes back into view.
@MainActor @Observable
public final class ScheduleStore {
    public private(set) var weeks: [String: Loadable<ScheduleWeek>] = [:]
    public private(set) var currentWeekStart: String?
    public var selectedWeek: String?
    /// The latest failure, including the first load before the current week is known.
    public private(set) var lastError: APIError?
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func week(_ start: String) -> Loadable<ScheduleWeek> { weeks[start] ?? .idle }

    /// Page order for the pager: four weeks back, eight ahead of the company's current week.
    public var pages: [String] {
        guard let current = currentWeekStart else { return [] }
        return (-4...8).compactMap { CalendarMath.addWeeks($0, to: current) }
    }

    public func start() async {
        await load(nil)
        if selectedWeek == nil { selectedWeek = currentWeekStart }
        if let selectedWeek { prefetch(around: selectedWeek) }
    }

    public func show(_ start: String) async {
        selectedWeek = start
        await load(start)
        prefetch(around: start)
    }

    public func refresh() async {
        await load(selectedWeek)
    }

    /// Loads a week a page needs without selecting it. The pager lays out neighbouring pages before they are on screen,
    /// so a page that selected itself here would turn the pager to it, and its neighbour would do the same.
    public func ensure(_ start: String) async {
        guard weeks[start] == nil else { return }
        await load(start)
    }

    /// Reloads one week without selecting it, for another screen's pull to refresh (Time's estimate).
    public func reload(_ start: String) async { await load(start) }

    /// Weeks with a confirm in flight, so the button can't send twice.
    public private(set) var confirming: Set<String> = []

    /// Confirm the revision on screen. One operation ID covers the tap and its retries; any outcome reloads the week, so
    /// the screen shows the server's state rather than an assumed one.
    public func confirm(_ weekStart: String) async -> Result<CommandOutcome, APIError> {
        guard let revision = week(weekStart).value?.revision, !confirming.contains(weekStart) else { return .success(.changed(reason: "stale")) }
        confirming.insert(weekStart)
        defer { confirming.remove(weekStart) }
        let operationId = UUID()
        let result = await Retry.command(app: app) { try await self.app.client.confirmWeek(weekStart, revision: revision, operationId: operationId) }
        await load(weekStart)
        return result
    }

    /// Loads the current week (when needed) and the week after it, without moving the pager. Used by the shift picker.
    public func ensureUpcoming() async {
        if currentWeekStart == nil { await load(nil) }
        guard let current = currentWeekStart else { return }
        if weeks[current]?.value == nil { await load(current) }
        if let next = CalendarMath.addWeeks(1, to: current), weeks[next]?.value == nil { await load(next) }
    }

    func prefetch(around start: String) {
        for offset in [-1, 1] {
            guard let neighbour = CalendarMath.addWeeks(offset, to: start), weeks[neighbour]?.value == nil,
                  weeks[neighbour]?.isLoading != true else { continue }
            Task { await load(neighbour) }
        }
    }

    func load(_ start: String?) async {
        let key = start ?? currentWeekStart
        if let key { weeks[key] = .loading(previous: weeks[key]?.value) }
        do {
            let week = try await app.client.schedule(week: start)
            currentWeekStart = week.currentWeekStart
            weeks[week.weekStart] = .loaded(week)
            lastError = nil
        } catch let error as APIError {
            app.handle(error)
            lastError = error
            if let key { weeks[key] = .failed(error, previous: weeks[key]?.value) }
        } catch {
            lastError = .unavailable
            if let key { weeks[key] = .failed(.unavailable, previous: weeks[key]?.value) }
        }
    }
}

public enum CalendarMath {
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        c.firstWeekday = 2
        return c
    }()

    static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.calendar = calendar
        f.timeZone = calendar.timeZone
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// Business dates are calendar days, not instants, so all math runs in UTC to avoid DST shifts.
    public static func date(_ iso: String) -> Date? { isoDay.date(from: iso) }
    public static func iso(_ date: Date) -> String { isoDay.string(from: date) }

    public static func addDays(_ days: Int, to iso: String) -> String? {
        guard let d = date(iso), let r = calendar.date(byAdding: .day, value: days, to: d) else { return nil }
        return Self.iso(r)
    }

    public static func addWeeks(_ weeks: Int, to iso: String) -> String? { addDays(weeks * 7, to: iso) }

    public static func weekDates(_ weekStart: String) -> [String] { (0..<7).compactMap { addDays($0, to: weekStart) } }

    /// The Monday of the week that holds `iso`.
    public static func weekStart(of iso: String) -> String? {
        guard let d = date(iso) else { return nil }
        let weekday = calendar.component(.weekday, from: d) // Sunday = 1
        return addDays(-((weekday + 5) % 7), to: iso)
    }

    /// 0 = Sunday … 6 = Saturday, the server's day numbering.
    public static func dayOfWeek(_ iso: String) -> Int? { date(iso).map { calendar.component(.weekday, from: $0) - 1 } }
}
