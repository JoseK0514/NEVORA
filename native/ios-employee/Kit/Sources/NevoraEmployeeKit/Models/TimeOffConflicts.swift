import Foundation

/// The shifts a time-off request lands on, read from the Owner's schedule weeks, so the Owner sees them before approving.
/// It's a warning only: the server decides the request and keeps its own rules.
///
/// The requests feed names the person but carries no Employee ID, so a name counts only when exactly one person in the
/// weeks has it. When two people share the name, the answer is nil ("can't tell"), never a guess.
public enum TimeOffConflicts {
    /// How many weeks the Owner's check reads. A longer request is checked only that far, and says so.
    public static let checkedWeeks = 6

    /// The Mondays of the weeks the request covers, at most `limit` of them. It starts the day before the request: an
    /// overnight shift that starts then can run into its first day (Codex inspection, Dec 10).
    public static func weeks(for request: OwnerTimeOff, limit: Int = checkedWeeks) -> [String] {
        Array(allWeeks(request).prefix(limit))
    }

    /// Whether the check reads every week the request covers, so "no shifts" holds for all of it.
    public static func fitsCheck(_ request: OwnerTimeOff, limit: Int = checkedWeeks) -> Bool {
        allWeeks(request).count <= limit
    }

    /// Whether these weeks include every week the request covers.
    public static func covered(_ request: OwnerTimeOff, by weeks: [OwnerWeek]) -> Bool {
        let needed = allWeeks(request)
        return !needed.isEmpty && Set(needed).isSubset(of: Set(weeks.map(\.weekStart)))
    }

    static func allWeeks(_ request: OwnerTimeOff) -> [String] {
        guard let dayBefore = CalendarMath.addDays(-1, to: request.startDate),
              var monday = CalendarMath.weekStart(of: dayBefore), let last = CalendarMath.weekStart(of: request.endDate) else { return [] }
        var mondays: [String] = []
        while monday <= last, mondays.count < 520 {
            mondays.append(monday)
            guard let next = CalendarMath.addWeeks(1, to: monday) else { break }
            monday = next
        }
        return mondays
    }

    /// The person's shifts during the request, earliest first, leaving out shifts already called out. Nil when the name
    /// belongs to more than one person in these weeks.
    public static func shifts(for request: OwnerTimeOff, in weeks: [OwnerWeek]) -> [OwnerShift]? {
        let name = request.employeeName
        var ids = Set<String>()
        for week in weeks {
            ids.formUnion(week.people.filter { $0.name == name }.map(\.id))
            ids.formUnion(week.shifts.filter { $0.employeeName == name }.map(\.employeeId))
        }
        guard ids.count <= 1 else { return nil }
        guard let id = ids.first else { return [] }
        var seen = Set<String>()
        return weeks.flatMap(\.shifts)
            .filter { $0.employeeId == id && !$0.calledOut && seen.insert($0.id).inserted && overlaps($0, request) }
            .sorted { ($0.date, $0.startTime) < ($1.date, $1.startTime) }
    }

    /// Compared as real time, so an overnight shift counts on both days it touches. A whole-day request covers every
    /// minute from its first day to the end of its last. A part-day request covers its hours on each of its days.
    static func overlaps(_ shift: OwnerShift, _ request: OwnerTimeOff) -> Bool {
        guard let first = day(request.startDate), let last = day(request.endDate), first <= last else { return false }
        guard let shiftDay = day(shift.date), let start = minutes(shift.startTime), var end = minutes(shift.endTime) else {
            return shift.date >= request.startDate && shift.date <= request.endDate
        }
        if end <= start { end += 1440 }
        let from = shiftDay * 1440 + start, to = shiftDay * 1440 + end
        if let offStart = request.startTime.flatMap(minutes), var offEnd = request.endTime.flatMap(minutes) {
            if offEnd <= offStart { offEnd += 1440 }
            return (first...last).contains { d in from < d * 1440 + offEnd && d * 1440 + offStart < to }
        }
        return from < (last + 1) * 1440 && first * 1440 < to
    }

    /// Whole days since a fixed point, for comparing dates as numbers.
    static func day(_ iso: String) -> Int? {
        CalendarMath.date(iso).map { Int(($0.timeIntervalSinceReferenceDate / 86_400).rounded()) }
    }

    static func minutes(_ time: String) -> Int? {
        let parts = time.split(separator: ":").prefix(2).compactMap { Int($0) }
        return parts.count == 2 ? parts[0] * 60 + parts[1] : nil
    }
}
