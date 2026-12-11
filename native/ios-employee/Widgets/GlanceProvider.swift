import WidgetKit
import NevoraEmployeeKit

/// One widget entry: the snapshot as it was read and what it shows at `date`.
struct GlanceEntry: TimelineEntry {
    let date: Date
    let snapshot: GlanceSnapshot?
    let moment: GlanceMoment?

    var freshness: GlanceSnapshot.Freshness { moment?.freshness ?? snapshot?.freshness(now: date) ?? .stale }
}

/// Reads the App Group snapshot the app writes. Never calls the network and never holds the session token. Without the
/// App Group (the entitlement isn't on yet) there is no snapshot and every widget asks the person to open NEVORA.
struct GlanceProvider: TimelineProvider {
    var store: GlanceStore? {
        FileGlanceStore(appGroup: GlanceGroup.identifier(appBundleId: Bundle.main.bundleIdentifier ?? ""))
    }

    func placeholder(in context: Context) -> GlanceEntry { GlanceEntry(date: .now, snapshot: nil, moment: nil) }

    func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
        completion(context.isPreview ? Self.sample(now: .now) : entries(now: .now).first ?? placeholder(in: context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
        let now = Date.now
        let list = entries(now: now)
        let moments = list.compactMap(\.moment)
        completion(Timeline(entries: list, policy: .after(GlanceTimeline.reloadDate(for: moments, now: now))))
    }

    func entries(now: Date) -> [GlanceEntry] {
        guard let snapshot = store?.read() else { return [GlanceEntry(date: now, snapshot: nil, moment: nil)] }
        return GlanceTimeline.moments(from: snapshot, now: now).map { GlanceEntry(date: $0.date, snapshot: snapshot, moment: $0) }
    }

    /// The widget gallery's sample: fictional, never the person's own data.
    static func sample(now: Date) -> GlanceEntry {
        let start = Calendar.current.date(bySettingHour: 8, minute: 0, second: 0, of: now.addingTimeInterval(24 * 3600)) ?? now
        let shift = GlanceShift(id: "sample", start: start, end: start.addingTimeInterval(8 * 3600), locationName: "Calle Loíza", positionName: nil)
        let later = GlanceShift(id: "sample2", start: start.addingTimeInterval(24 * 3600), end: start.addingTimeInterval(32 * 3600), locationName: "Calle Loíza")
        let people = [GlancePerson(name: "Ana R.", locationName: "Calle Loíza", since: now.addingTimeInterval(-3600), onBreak: false),
                      GlancePerson(name: "Luis O.", locationName: "Calle Loíza", since: now.addingTimeInterval(-1800), onBreak: true)]
        let snapshot = GlanceSnapshot(employeeId: "sample", role: .employee, observedAt: now, timeZone: TimeZone.current.identifier,
                                      employee: EmployeeGlance(shifts: [shift, later]),
                                      owner: OwnerGlance(scheduled: 4, onNowCount: 2, notClockedIn: 1, onNow: people,
                                                         waiting: .init(timeOff: 2, shiftChanges: 1, timeFixes: 0)))
        return GlanceEntry(date: now, snapshot: snapshot, moment: GlanceTimeline.moments(from: snapshot, now: now).first)
    }
}
