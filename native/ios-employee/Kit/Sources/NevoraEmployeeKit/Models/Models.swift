import Foundation

// Native Employee API v1 contracts. They mirror src/lib/native-api/projections.ts on the backend.

public enum EmployeeRole: String, Codable, Sendable { case employee = "EMPLOYEE", lead = "LEAD", manager = "MANAGER", owner = "OWNER" }

public struct SignedInEmployee: Codable, Equatable, Sendable {
    public let id: String
    public let firstName: String
    public let lastName: String
    public let role: EmployeeRole
}

public struct EmployeeProfile: Codable, Equatable, Sendable {
    public let name: String
    public let role: String
    public let workspace: String
    public let timeZone: String
    public let locations: [String]
    public let email: String?
    public let phone: String?
}

public struct Features: Codable, Equatable, Sendable {
    public let timeOff: Bool
    public let shiftChanges: Bool
    public let availability: Bool
    public let companyUpdates: Bool
    public let pushNotifications: Bool
}

/// The company's access to NEVORA, from the server's billing record. Absent where the deployment has no billing.
/// `paused` covers a trial that ended, a failed or cancelled payment, and a plan that's too small for the team.
public struct WorkspaceAccess: Codable, Equatable, Sendable {
    public enum State: String, Codable, Sendable { case trial, paid, grace, paused, unknown }
    public let state: State
    public let reason: String?
    public let trialEndsAt: Date?

    public init(state: State, reason: String? = nil, trialEndsAt: Date? = nil) {
        self.state = state; self.reason = reason; self.trialEndsAt = trialEndsAt
    }

    public init(from decoder: Decoder) throws {
        enum Keys: String, CodingKey { case state, reason, trialEndsAt }
        let c = try decoder.container(keyedBy: Keys.self)
        state = (try? c.decode(State.self, forKey: .state)) ?? .unknown
        reason = try c.decodeIfPresent(String.self, forKey: .reason)
        trialEndsAt = try? c.decodeIfPresent(Date.self, forKey: .trialEndsAt)
    }

    public var isPaused: Bool { state == .paused }
    public var trialEnded: Bool { state == .paused && reason == "trial_ended" }
}

public struct Me: Codable, Equatable, Sendable {
    public let employee: SignedInEmployee
    public let profile: EmployeeProfile
    public let savedLanguage: String?
    public let features: Features
    public let release: String
    public let access: WorkspaceAccess?
}

/// The signed-in Owner (GET /api/mobile/v1/owner/me). The profile overlaps EmployeeProfile so More reads the same
/// fields; locationScope is "all" when the Owner oversees the whole company.
public struct OwnerProfile: Codable, Equatable, Sendable {
    public let name: String
    public let role: String
    public let workspace: String
    public let timeZone: String
    public let locations: [String]
    public let locationScope: String
    public let email: String?
    public let phone: String?
}

public struct OwnerMe: Codable, Equatable, Sendable {
    public let employee: SignedInEmployee
    public let profile: OwnerProfile
    public let savedLanguage: String?
    public let release: String
    public let access: WorkspaceAccess?
}

public struct Shift: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let date: String
    public let startTime: String
    public let endTime: String
    public let locationId: String
    public let locationName: String
    public let locationAddress: String?
    public let positionName: String?
    public let designatedLead: Bool
    public let calloutApproved: Bool?
    /// The exact start and end, on Home's current and next shift only (the schedule gives dates and wall times).
    public let startAt: Date?
    public let endAt: Date?

    public init(id: String, date: String, startTime: String, endTime: String, locationId: String, locationName: String,
                locationAddress: String? = nil, positionName: String? = nil, designatedLead: Bool = false, calloutApproved: Bool? = nil,
                startAt: Date? = nil, endAt: Date? = nil) {
        self.id = id; self.date = date; self.startTime = startTime; self.endTime = endTime; self.locationId = locationId
        self.locationName = locationName; self.locationAddress = locationAddress; self.positionName = positionName
        self.designatedLead = designatedLead; self.calloutApproved = calloutApproved; self.startAt = startAt; self.endAt = endAt
    }

    /// When the shift starts and ends: the server's instants when it sent them, otherwise the date and wall times read in
    /// the company's time zone. An end at or before the start is the next day.
    public func interval(timeZone: String) -> DateInterval? {
        if let startAt, let endAt, endAt > startAt { return DateInterval(start: startAt, end: endAt) }
        var calendar = Calendar(identifier: .gregorian)
        guard let zone = TimeZone(identifier: timeZone) else { return nil }
        calendar.timeZone = zone
        let day = date.split(separator: "-").compactMap { Int($0) }
        guard day.count == 3, let midnight = calendar.date(from: DateComponents(year: day[0], month: day[1], day: day[2])),
              let start = calendar.date(byAdding: .minute, value: Self.minutes(startTime), to: midnight) else { return nil }
        return DateInterval(start: start, duration: TimeInterval(minutes * 60))
    }

    /// Paid length in minutes; an end at or before the start crosses midnight.
    public var minutes: Int {
        let start = Self.minutes(startTime), end = Self.minutes(endTime)
        return end > start ? end - start : end + 24 * 60 - start
    }

    static func minutes(_ hhmm: String) -> Int {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        return parts.count >= 2 ? parts[0] * 60 + parts[1] : 0
    }
}

public struct AttentionItem: Codable, Equatable, Sendable, Identifiable {
    public let kind: String
    public let id: String
    public let label: String
    public let required: Bool
    public let actionable: Bool
    public let deadlineAt: Date?
    public let changedAt: Date
    /// For a schedule alert: the places whose shifts changed for the person that week, so two alerts never read the same.
    public let locations: [String]?

    public init(kind: String, id: String, label: String, required: Bool, actionable: Bool, deadlineAt: Date?, changedAt: Date, locations: [String]? = nil) {
        self.kind = kind; self.id = id; self.label = label; self.required = required; self.actionable = actionable
        self.deadlineAt = deadlineAt; self.changedAt = changedAt; self.locations = locations
    }
}

/// Someone else working at the same place during one of the person's shifts, named in the swap list's short form.
public struct Coworker: Codable, Equatable, Hashable, Sendable {
    public let name: String
    public let startTime: String
    public let endTime: String
    public let positionName: String?
    public init(name: String, startTime: String, endTime: String, positionName: String?) {
        self.name = name; self.startTime = startTime; self.endTime = endTime; self.positionName = positionName
    }
}

public struct ShiftCoworkers: Codable, Equatable, Sendable {
    public let coworkers: [Coworker]
    /// More people work then than the server listed.
    public let more: Bool
    public init(coworkers: [Coworker], more: Bool) { self.coworkers = coworkers; self.more = more }
}

/// "Starts in 2 h 15 min": how far off a start is, in whole hours and minutes, rounded up to the next minute. Nil once
/// it has started, and a day or more ahead, where the day says enough.
public enum Countdown {
    public static func until(_ start: Date, from now: Date) -> (hours: Int, minutes: Int)? {
        let seconds = start.timeIntervalSince(now)
        guard seconds > 0, seconds < 24 * 3600 else { return nil }
        let total = Int((seconds / 60).rounded(.up))
        return (total / 60, total % 60)
    }
}

public struct Home: Codable, Equatable, Sendable {
    public let state: String
    public let observedAt: Date
    public let timeZone: String
    public let publicationState: String
    public let unpublishedLocations: [String]
    public let currentShift: Shift?
    public let nextShift: Shift?
    public let allSet: Bool
    public let attention: [AttentionItem]
}

public struct Acknowledgement: Codable, Equatable, Sendable {
    public let acknowledged: Bool
    public let needed: Bool
}

public struct ScheduleWeek: Codable, Equatable, Sendable {
    public let state: String
    public let weekStart: String
    public let currentWeekStart: String
    public let timeZone: String
    public let shifts: [Shift]
    public let unpublishedLocations: [String]
    public let acknowledgement: Acknowledgement
    public let changedShiftCount: Int
    /// The published revision shown; Confirm names it back so a newer revision can't be confirmed unseen.
    public let revision: String?
    /// The person's shifts this revision added or changed, and the ones it took away. Absent from older servers.
    public let changes: [ShiftChange]?
    public let removed: [ShiftSlot]?

    public var isPublished: Bool { state == "published" }
    /// Shifts that count toward the week: an approved can't-work shift stays listed but is not worked (audit F-04).
    public var workedShifts: [Shift] { shifts.filter { $0.calloutApproved != true } }
    public var totalMinutes: Int { workedShifts.reduce(0) { $0 + $1.minutes } }
}

/// A shift as it was: enough to say "Was 9:00 AM – 5:00 PM at Plaza" or what was taken away.
public struct ShiftSlot: Codable, Equatable, Hashable, Sendable {
    public let date: String
    public let startTime: String
    public let endTime: String
    public let locationName: String
    public let positionName: String?
    public init(date: String, startTime: String, endTime: String, locationName: String, positionName: String?) {
        self.date = date; self.startTime = startTime; self.endTime = endTime; self.locationName = locationName; self.positionName = positionName
    }
}

public struct ShiftChange: Codable, Equatable, Hashable, Sendable {
    public enum Kind: String, Codable, Sendable { case added, changed }
    public let shiftId: String
    public let kind: Kind
    /// What a changed shift was before; nil for an added one.
    public let before: ShiftSlot?
    public init(shiftId: String, kind: Kind, before: ShiftSlot?) { self.shiftId = shiftId; self.kind = kind; self.before = before }
}

/// What Schedule marks on a week: changed shifts by ID, and the shifts taken away. Empty once the person has looked at
/// this revision and nothing waits to be confirmed.
public struct WeekMarks: Equatable, Sendable {
    public let changed: [String: ShiftChange]
    public let removed: [ShiftSlot]
    public static let none = WeekMarks(changed: [:], removed: [])
    public var isEmpty: Bool { changed.isEmpty && removed.isEmpty }
}

public enum SignInOutcome: Equatable, Sendable {
    case signedIn(SignedInEmployee)
    case invalid, busy, deleting, roleUnsupported
    /// The company closed its NEVORA account. Said only after the password matched.
    case workspaceClosed
    /// The person still has the temporary password an Owner set on the web. `replacementCode` lets them choose their
    /// own here (it works like a recovery code); nil when NEVORA couldn't issue one.
    case passwordSetupRequired(replacementCode: String?)
}

/// The server's answer to a write. The app never assumes success: only `done` counts as done.
public enum CommandOutcome: Equatable, Sendable {
    case done(id: String?)
    /// What the person saw is no longer current. Reload and let them look again.
    case changed(reason: String)
    /// The rules said no; `reason` picks the copy.
    case refused(reason: String)
    /// No answer yet; retrying with the same operation ID is safe.
    case unknown
}
