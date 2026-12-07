import Foundation

/// What a glance shows at one moment: the shift running then, the next one, and the one after.
public struct GlanceMoment: Equatable, Sendable {
    public let date: Date
    public let freshness: GlanceSnapshot.Freshness
    public let current: GlanceShift?
    public let next: GlanceShift?
    public let following: GlanceShift?
}

/// The widget's timeline from one snapshot: an entry now, at each shift's start and end, and when the data ages and goes
/// stale, so the widget moves to the next shift and stops showing old facts without the app running.
public enum GlanceTimeline {
    /// Entries cover this far ahead; WidgetKit asks again after the last one.
    public static let horizon: TimeInterval = 48 * 3600

    public static func moments(from snapshot: GlanceSnapshot, now: Date) -> [GlanceMoment] {
        let shifts = snapshot.employee?.shifts ?? []
        var dates: Set<Date> = [now, snapshot.agingAt, snapshot.staleAt]
        for shift in shifts { dates.insert(shift.start); dates.insert(shift.end) }
        let end = now.addingTimeInterval(horizon)
        return dates.filter { $0 >= now && $0 <= end }.sorted().map { date in
            let current = shifts.first { $0.contains(date) }
            let later = shifts.filter { $0.start > date }
            return GlanceMoment(date: date, freshness: snapshot.freshness(now: date), current: current,
                                next: later.first, following: later.dropFirst().first)
        }
    }

    /// When WidgetKit should ask for a new timeline: after the last entry, or at the horizon.
    public static func reloadDate(for moments: [GlanceMoment], now: Date) -> Date {
        moments.last.map { max($0.date, now.addingTimeInterval(15 * 60)) } ?? now.addingTimeInterval(horizon)
    }
}
