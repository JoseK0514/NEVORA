import Foundation

// The glance snapshot (docs/native/phase-3-plan.md, "The shared data layer"). A small, pay-free summary the app writes to
// the App Group container after it reads Home, Hours now, Owner Today or Owner Requests. Widgets, Siri answers and
// Spotlight read it; they never call the network or hold the session token.
//
// Privacy by construction: there is no field for pay, rates, balances, addresses, phone numbers, emails, notes or request
// reasons, and GlanceTests fails if an encoded key ever mentions pay.

/// One shift as a glance shows it: exact times, the location and the position.
public struct GlanceShift: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let start: Date
    public let end: Date
    public let locationName: String
    public let positionName: String?

    public init(id: String, start: Date, end: Date, locationName: String, positionName: String? = nil) {
        self.id = id; self.start = start; self.end = end; self.locationName = locationName; self.positionName = positionName
    }

    public func contains(_ date: Date) -> Bool { start <= date && date < end }
}

/// The Employee's side: their own shifts and open punch.
public struct EmployeeGlance: Codable, Equatable, Sendable {
    /// The shift running at `observedAt` (if any) first, then up to `upcomingLimit` later ones, earliest first.
    public let shifts: [GlanceShift]
    /// The open punch when the person was clocked in at `observedAt`.
    public let onShift: OnShiftState?
    public let onShiftLocation: String?
    /// Required things on Home that wait on the person.
    public let needsYou: Int

    public static let upcomingLimit = 3

    public init(shifts: [GlanceShift], onShift: OnShiftState? = nil, onShiftLocation: String? = nil, needsYou: Int = 0) {
        self.shifts = shifts; self.onShift = onShift; self.onShiftLocation = onShiftLocation; self.needsYou = needsYou
    }
}

/// Someone clocked in now, in the Owner's short form ("Ana R.").
public struct GlancePerson: Codable, Equatable, Hashable, Sendable {
    public let name: String
    public let locationName: String
    public let since: Date?
    public let onBreak: Bool

    public init(name: String, locationName: String, since: Date?, onBreak: Bool) {
        self.name = name; self.locationName = locationName; self.since = since; self.onBreak = onBreak
    }
}

/// The Owner's side: today's counts, who is on now, and what waits on them. A count the server couldn't read is nil
/// ("—" on screen), never 0.
public struct OwnerGlance: Codable, Equatable, Sendable {
    public struct Waiting: Codable, Equatable, Sendable {
        public let timeOff: Int?
        public let shiftChanges: Int?
        public let timeFixes: Int?
        public init(timeOff: Int?, shiftChanges: Int?, timeFixes: Int?) {
            self.timeOff = timeOff; self.shiftChanges = shiftChanges; self.timeFixes = timeFixes
        }
        /// The total when every kind was read; nil when any kind is unknown, so a partial sum never reads as the whole.
        public var total: Int? {
            guard let timeOff, let shiftChanges, let timeFixes else { return nil }
            return timeOff + shiftChanges + timeFixes
        }
    }

    public let scheduled: Int
    /// Clocked in or on break now, in all.
    public let onNowCount: Int
    public let notClockedIn: Int
    /// Up to `onNowLimit` people, earliest start first; `onNowCount` says how many there are in all.
    public let onNow: [GlancePerson]
    /// Nil when Requests hasn't been read since sign-in.
    public let waiting: Waiting?

    public static let onNowLimit = 6

    public init(scheduled: Int, onNowCount: Int, notClockedIn: Int, onNow: [GlancePerson], waiting: Waiting?) {
        self.scheduled = scheduled; self.onNowCount = onNowCount; self.notClockedIn = notClockedIn; self.onNow = onNow; self.waiting = waiting
    }
}

public struct GlanceSnapshot: Codable, Equatable, Sendable {
    public enum Role: String, Codable, Sendable { case employee, owner }
    public enum Freshness: Equatable, Sendable { case fresh, aging, stale }

    public static let currentVersion = 1

    public let version: Int
    /// Whose snapshot this is. The app clears it at sign-out; a reader that knows the person can also check it.
    public let employeeId: String
    public let role: Role
    public let observedAt: Date
    /// The company's time zone, for day names and times.
    public let timeZone: String
    public let employee: EmployeeGlance?
    public let owner: OwnerGlance?

    public init(employeeId: String, role: Role, observedAt: Date, timeZone: String, employee: EmployeeGlance? = nil, owner: OwnerGlance? = nil) {
        version = Self.currentVersion
        self.employeeId = employeeId; self.role = role; self.observedAt = observedAt; self.timeZone = timeZone
        self.employee = employee; self.owner = owner
    }

    // MARK: Freshness

    /// How long each body stays useful. Shifts change rarely, so the Employee's stay good for a day; who is on now changes
    /// by the minute, so the Owner's ages fast and, once stale, the widget stops naming people.
    public enum Window {
        public static let employeeAging: TimeInterval = 6 * 3600
        public static let employeeStale: TimeInterval = 24 * 3600
        public static let ownerAging: TimeInterval = 15 * 60
        public static let ownerStale: TimeInterval = 2 * 3600
    }

    public var agingAt: Date { observedAt.addingTimeInterval(role == .owner ? Window.ownerAging : Window.employeeAging) }
    public var staleAt: Date { observedAt.addingTimeInterval(role == .owner ? Window.ownerStale : Window.employeeStale) }

    public func freshness(now: Date) -> Freshness {
        // A snapshot from the future (the clock moved back) is treated as aging: it can't be confirmed as current.
        if now < observedAt.addingTimeInterval(-60) { return .aging }
        if now >= staleAt { return .stale }
        return now >= agingAt ? .aging : .fresh
    }
}

// MARK: Building from the API

public extension GlanceSnapshot {
    /// The Employee's snapshot from Home, plus the open punch from Hours now and any published schedule weeks the app has.
    /// Approved can't-work shifts are left out, shifts that have ended are dropped, and at most the running shift and
    /// three later ones are kept.
    static func employee(id: String, home: Home, hours: HoursNow? = nil, weeks: [ScheduleWeek] = [], now: Date) -> GlanceSnapshot {
        var byId: [String: GlanceShift] = [:]
        let candidates = [home.currentShift, home.nextShift].compactMap { $0 } + weeks.filter(\.isPublished).flatMap(\.shifts)
        for shift in candidates where shift.calloutApproved != true {
            guard byId[shift.id] == nil, let interval = shift.interval(timeZone: home.timeZone), interval.end > now else { continue }
            byId[shift.id] = GlanceShift(id: shift.id, start: interval.start, end: interval.end, locationName: shift.locationName,
                                         positionName: shift.positionName)
        }
        let sorted = byId.values.sorted { ($0.start, $0.id) < ($1.start, $1.id) }
        let running = sorted.filter { $0.contains(now) }.prefix(1)
        let later = sorted.filter { $0.start > now }.prefix(EmployeeGlance.upcomingLimit)
        let open = hours?.current.flatMap(OnShiftState.init(entry:))
        let needsYou = home.attention.filter(\.required).count
        return GlanceSnapshot(employeeId: id, role: .employee, observedAt: now, timeZone: home.timeZone,
                              employee: EmployeeGlance(shifts: Array(running) + Array(later), onShift: open,
                                                       onShiftLocation: open == nil ? nil : hours?.current?.locationName, needsYou: needsYou))
    }

    /// The Owner's snapshot from Today and, when read, Requests. People on now are named in the short form.
    static func owner(id: String, today: OwnerToday, requests: OwnerRequests?, now: Date) -> GlanceSnapshot {
        let working = today.working
        let people = working.prefix(OwnerGlance.onNowLimit).map {
            GlancePerson(name: GlanceName.short($0.employeeName), locationName: $0.locationName, since: $0.firstClockInAt,
                         onBreak: $0.status == "on_break")
        }
        let waiting = requests.map { r in
            OwnerGlance.Waiting(timeOff: count(r.timeOff), shiftChanges: count(r.shiftChanges), timeFixes: count(r.timeFixes))
        }
        return GlanceSnapshot(employeeId: id, role: .owner, observedAt: now, timeZone: today.timeZone,
                              owner: OwnerGlance(scheduled: today.counts.scheduled, onNowCount: working.count,
                                                 notClockedIn: today.counts.notClockedIn, onNow: Array(people), waiting: waiting))
    }

    /// The same snapshot with newer request counts, keeping when Today was read.
    func updating(requests: OwnerRequests) -> GlanceSnapshot {
        guard let owner else { return self }
        let waiting = OwnerGlance.Waiting(timeOff: Self.count(requests.timeOff), shiftChanges: Self.count(requests.shiftChanges),
                                          timeFixes: Self.count(requests.timeFixes))
        return GlanceSnapshot(employeeId: employeeId, role: role, observedAt: observedAt, timeZone: timeZone, employee: employee,
                              owner: OwnerGlance(scheduled: owner.scheduled, onNowCount: owner.onNowCount, notClockedIn: owner.notClockedIn,
                                                 onNow: owner.onNow, waiting: waiting))
    }

    private static func count<Item>(_ section: OwnerSection<Item>) -> Int? {
        if case .ready(let items) = section { return items.count }
        return nil
    }
}

// MARK: Names

/// The Owner's short form for a person: first name and the first surname's initial ("Ana Rivera Díaz" → "Ana R.").
/// Particles such as "de la" are skipped ("María de la Cruz" → "María C."); a single name stays whole.
public enum GlanceName {
    static let particles: Set<String> = ["de", "del", "la", "las", "los", "y", "da", "das", "do", "dos", "di", "van", "von", "der", "e"]

    public static func short(_ full: String) -> String {
        let words = full.split(whereSeparator: \.isWhitespace).map(String.init)
        guard let first = words.first else { return "" }
        guard let surname = words.dropFirst().first(where: { !particles.contains($0.lowercased()) }),
              let initial = surname.first(where: \.isLetter) else { return first }
        return "\(first) \(String(initial).uppercased())."
    }
}
