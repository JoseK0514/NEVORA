import Foundation

/// The Employee's own published schedule kept on this phone, so it still opens when NEVORA can't be reached (a power
/// cut, no signal). Only the person's own shifts as the schedule already shows them: no pay, no coworkers, no notes.
/// It belongs to one person at one workplace, and every sign-out or session end deletes it.
public struct OfflineSchedule: Codable, Equatable, Sendable {
    public static let currentVersion = 1
    /// How many weeks are kept: the company's current week and the next one.
    public static let weeksKept = 2

    public let version: Int
    public let employeeId: String
    /// The workplace's address when NEVORA hosts several companies; nil on a single server.
    public let workplace: String?
    /// When the newest week here was read from NEVORA.
    public let savedAt: Date
    /// Published weeks, earliest first.
    public let weeks: [ScheduleWeek]

    public init(employeeId: String, workplace: String?, savedAt: Date, weeks: [ScheduleWeek]) {
        version = Self.currentVersion
        self.employeeId = employeeId; self.workplace = workplace; self.savedAt = savedAt; self.weeks = weeks
    }

    /// This copy with `week` added or replaced, keeping only published weeks from the company's current week onward.
    func keeping(_ week: ScheduleWeek, at now: Date) -> OfflineSchedule {
        let current = week.currentWeekStart
        let last = CalendarMath.addWeeks(Self.weeksKept - 1, to: current) ?? current
        var byStart = Dictionary(weeks.map { ($0.weekStart, $0) }, uniquingKeysWith: { _, newer in newer })
        byStart[week.weekStart] = week
        let kept = byStart.values.filter { $0.isPublished && $0.weekStart >= current && $0.weekStart <= last }
            .sorted { $0.weekStart < $1.weekStart }
        // "Saved" moves only when this week is one the copy keeps: opening a past week changes nothing saved
        // (Codex inspection, Dec 10).
        let keepsThis = kept.contains { $0.weekStart == week.weekStart }
        return OfflineSchedule(employeeId: employeeId, workplace: workplace, savedAt: keepsThis ? now : savedAt, weeks: kept)
    }

    /// The weeks that still matter on `day` (the company's date, yyyy-MM-dd): a week whose last day has passed is gone.
    public func weeks(from day: String) -> [ScheduleWeek] {
        weeks.filter { (CalendarMath.addDays(6, to: $0.weekStart) ?? $0.weekStart) >= day }
    }
}

/// Where the saved schedule lives. The app keeps one file in its own container; tests use memory.
public protocol OfflineScheduleStore: Sendable {
    func read() -> OfflineSchedule?
    func save(_ schedule: OfflineSchedule) throws
    func clear()
}

public extension OfflineScheduleStore {
    /// The saved schedule only when it belongs to this person at this workplace, so nobody sees someone else's shifts.
    func read(for employeeId: String, workplace: String?) -> OfflineSchedule? {
        guard let saved = read(), saved.employeeId == employeeId, saved.workplace == workplace else { return nil }
        return saved
    }

    /// Adds a week the person just read. A published week of theirs is kept; anything else changes nothing. A different
    /// person or workplace starts a new copy.
    func keep(_ week: ScheduleWeek, employeeId: String, workplace: String?, now: Date = .now) {
        guard week.isPublished else { return }
        let base = read(for: employeeId, workplace: workplace)
            ?? OfflineSchedule(employeeId: employeeId, workplace: workplace, savedAt: now, weeks: [])
        let next = base.keeping(week, at: now)
        guard !next.weeks.isEmpty else { return }
        try? save(next)
    }
}

enum OfflineScheduleCoding {
    static func encode(_ schedule: OfflineSchedule) throws -> Data { try JSONEncoder.nevora.encode(schedule) }
    /// Nil for unreadable data and for a version this build doesn't know.
    static func decode(_ data: Data) -> OfflineSchedule? {
        guard let saved = try? JSONDecoder.nevora.decode(OfflineSchedule.self, from: data),
              saved.version <= OfflineSchedule.currentVersion else { return nil }
        return saved
    }
}

/// One JSON file in Application Support, written atomically, readable after the first unlock and never backed up.
public struct FileOfflineScheduleStore: OfflineScheduleStore {
    public let url: URL

    public init(url: URL) { self.url = url }

    /// The app's own file (not the App Group: widgets keep their smaller snapshot).
    public init() {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        url = folder.appendingPathComponent("offline-schedule-v1.json")
    }

    public func read() -> OfflineSchedule? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return OfflineScheduleCoding.decode(data)
    }

    public func save(_ schedule: OfflineSchedule) throws {
        let data = try OfflineScheduleCoding.encode(schedule)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: [.atomic])
        #endif
        var location = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? location.setResourceValues(values)
    }

    public func clear() { try? FileManager.default.removeItem(at: url) }
}

public final class MemoryOfflineScheduleStore: OfflineScheduleStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    public init(_ schedule: OfflineSchedule? = nil) { data = schedule.flatMap { try? OfflineScheduleCoding.encode($0) } }
    public func read() -> OfflineSchedule? { lock.withLock { data }.flatMap(OfflineScheduleCoding.decode) }
    public func save(_ schedule: OfflineSchedule) throws { let encoded = try OfflineScheduleCoding.encode(schedule); lock.withLock { data = encoded } }
    public func clear() { lock.withLock { data = nil } }
}
