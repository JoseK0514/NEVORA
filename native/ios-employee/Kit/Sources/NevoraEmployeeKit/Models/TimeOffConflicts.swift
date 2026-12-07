import Foundation

/// The shifts a time-off request lands on, read from the Owner's schedule weeks, so the Owner sees them before approving.
/// It's a warning only: the server decides the request and keeps its own rules.
///
/// The requests feed names the person but carries no Employee ID, so a name counts only when exactly one person in the
/// weeks has it. When two people share the name, the answer is nil ("can't tell"), never a guess.
public enum TimeOffConflicts {
    /// The Mondays of the weeks the request covers, at most `limit` of them.
    public static func weeks(for request: OwnerTimeOff, limit: Int = 6) -> [String] {
        guard var monday = CalendarMath.weekStart(of: request.startDate), let last = CalendarMath.weekStart(of: request.endDate) else { return [] }
        var mondays: [String] = []
        while monday <= last, mondays.count < limit {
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
            .filter { $0.employeeId == id && !$0.calledOut && seen.insert($0.id).inserted }
            .filter { $0.date >= request.startDate && $0.date <= request.endDate && overlaps($0, request) }
            .sorted { ($0.date, $0.startTime) < ($1.date, $1.startTime) }
    }

    /// A whole-day request covers every shift that day. A part-day request covers a shift whose time crosses it.
    static func overlaps(_ shift: OwnerShift, _ request: OwnerTimeOff) -> Bool {
        guard let from = request.startTime.flatMap(minutes), let to = request.endTime.flatMap(minutes),
              let start = minutes(shift.startTime), var end = minutes(shift.endTime) else { return true }
        if end <= start { end += 1440 }
        return start < to && from < end
    }

    static func minutes(_ time: String) -> Int? {
        let parts = time.split(separator: ":").prefix(2).compactMap { Int($0) }
        return parts.count == 2 ? parts[0] * 60 + parts[1] : nil
    }
}
