import Foundation

/// The notifications inbox (docs/native/notifications-inbox-contract.md). The server sends facts; the app writes the
/// sentence in the person's language, following the web's rules (`notifications-list.tsx` for Employees,
/// `notification-inbox-view.ts` for Owners). Nothing here is guessed: a missing fact says nothing.
public struct Inbox: Codable, Equatable, Sendable {
    public let timeZone: String?
    public let complete: Bool
    public let unread: Int
    public let items: [InboxItem]

    public init(timeZone: String?, complete: Bool, unread: Int, items: [InboxItem]) {
        self.timeZone = timeZone; self.complete = complete; self.unread = unread; self.items = items
    }

    /// The list without one item, after the server said it is gone.
    public func removing(_ id: String) -> Inbox {
        let kept = items.filter { $0.id != id }
        return Inbox(timeZone: timeZone, complete: complete, unread: kept.filter { !$0.read }.count, items: kept)
    }

    /// The list with one item marked read, after an Owner opened it.
    public func markingRead(_ id: String) -> Inbox {
        let marked = items.map { $0.id == id ? $0.marked() : $0 }
        return Inbox(timeZone: timeZone, complete: complete, unread: marked.filter { !$0.read }.count, items: marked)
    }
}

public struct InboxSubject: Codable, Equatable, Sendable {
    public let kind: String
    public let startDate: String
    public let endDate: String
    public init(kind: String, startDate: String, endDate: String) { self.kind = kind; self.startDate = startDate; self.endDate = endDate }
    public var isWeek: Bool { kind == "scheduleWeek" }
}

public struct InboxItem: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let kind: String?
    public let type: String?
    public let at: Date
    public let read: Bool
    public let action: String?
    public let outcome: String?
    public let names: [String]
    public let count: Int?
    public let subject: InboxSubject?

    public init(id: String, kind: String?, type: String?, at: Date, read: Bool, action: String?, outcome: String? = nil,
                names: [String] = [], count: Int? = nil, subject: InboxSubject? = nil) {
        self.id = id; self.kind = kind; self.type = type; self.at = at; self.read = read; self.action = action
        self.outcome = outcome; self.names = names; self.count = count; self.subject = subject
    }

    func marked() -> InboxItem {
        InboxItem(id: id, kind: kind, type: type, at: at, read: true, action: action, outcome: outcome, names: names, count: count, subject: subject)
    }

    /// The item still asks something of the person: confirm a week, send availability, acknowledge an update.
    public var needsAction: Bool { action == "required" }
    /// The first name the list may show.
    public var name: String? { names.first { !$0.trimmingCharacters(in: .whitespaces).isEmpty } }
    /// A swap or cover request waiting for this person's answer.
    public var forYou: Bool { action == "available" && (type == "SWAP_RESPONSE_REQUIRED" || type == "COVERAGE_INVITATION") }

    /// A decision notice whose request has since moved on ("Now cancelled"); nil when it hasn't or the status is unknown.
    public var later: InboxStatus? {
        guard let type, let decided = ["_APPROVED": "APPROVED", "_DENIED": "DENIED"].first(where: { type.hasSuffix($0.key) })?.value,
              let outcome, outcome != decided else { return nil }
        return InboxStatus(rawValue: outcome)
    }

    /// The count the list sends: a schedule notice counts the reader's own shifts, a manager summary what it gathered.
    public var tally: InboxTally? {
        guard let count, count >= 0 else { return nil }
        if type?.hasPrefix("SCHEDULE_") == true { return .shifts(count) }
        if type == "MANAGER_REVIEW" || type == "COVERAGE_ATTENTION" { return .waiting(count) }
        return nil
    }

    /// What the row's title says. Employees read their own news; Owners read what changed in the company, by kind, as
    /// the web Owner list does (its fixed labels name the kind, not the decision).
    public func headline(owner: Bool) -> InboxHeadline { owner ? ownerHeadline : employeeHeadline }

    private var employeeHeadline: InboxHeadline {
        if !needsAction, let decided = Self.decisions[type ?? ""] { return decided }
        if let name, action == "available" {
            if type == "SWAP_RESPONSE_REQUIRED" { return .swapAsk(name: name) }
            if type == "COVERAGE_INVITATION" { return .coverAsk(name: name) }
        }
        switch resolvedKind {
        case "SCHEDULE": return needsAction ? .scheduleConfirm : .scheduleUpdated
        case "TIME_OFF": return .timeOffAnswered
        case "CALLOUT": return .calloutAnswered
        case "EXCHANGE": return action == "available" ? .requestAvailable : action == "complete" ? .requestClosed : .requestUpdated
        case "AVAILABILITY": return needsAction ? .availabilityDue : action == "complete" ? .availabilitySent : .availabilityReminder
        case "STAFF_TASK": return type == "CHECKLIST_LATE" ? .checklistLate : .checklistDue
        case "COMMUNICATION": return needsAction ? .updateToConfirm : .updateShared
        case "PAYROLL_STATEMENT": return .payStatementShared
        case "SELF_TEST": return .selfTest
        default: return .other
        }
    }

    private var ownerHeadline: InboxHeadline {
        switch type ?? "" {
        case "CHECKLIST_DUE": return .checklistDue
        case "CHECKLIST_LATE": return .checklistLate
        case "OPEN_SHIFT_CLAIM": return .openShiftClaim
        case "MANAGER_REVIEW", "COVERAGE_ATTENTION": return .thingsWaiting
        case "PAYROLL_PREPARATION": return .payrollPreparation
        case "PAYROLL_STATEMENT": return .payStatementUpdate
        case "COMMUNICATION": return .teamUpdate
        default: break
        }
        switch resolvedKind {
        case "SCHEDULE": return .scheduleUpdate
        case "TIME_OFF": return .timeOffUpdate
        case "CALLOUT": return .calloutUpdate
        case "EXCHANGE": return .shiftRequestUpdate
        case "AVAILABILITY": return .availabilityUpdate
        case "COMMUNICATION": return .teamUpdate
        case "PAYROLL_STATEMENT": return .payStatementUpdate
        case "MANAGER_SUMMARY": return .thingsWaiting
        case "PAYROLL_PREPARATION": return .payrollPreparation
        case "MISSED_CLOCK_IN": return .missedClockIn
        case "CLOCKER_PHOTO": return .clockerPhoto
        case "SELF_TEST": return .selfTest
        default: return .other
        }
    }

    /// The kind, or the one the event type names when the server sent none (the web's `notificationKindFor`).
    var resolvedKind: String? {
        if let kind { return kind }
        let event = type ?? ""
        if ["CHECKLIST_DUE", "CHECKLIST_LATE"].contains(event) { return "STAFF_TASK" }
        if event.hasPrefix("SCHEDULE_") { return "SCHEDULE" }
        if event.hasPrefix("TIME_OFF_") { return "TIME_OFF" }
        if event.hasPrefix("CALLOUT_") { return "CALLOUT" }
        if event.hasPrefix("SWAP_") || ["COVERAGE_INVITATION", "COVERAGE_APPROVED", "COVERAGE_DENIED"].contains(event) { return "EXCHANGE" }
        if event.hasPrefix("AVAILABILITY_") { return "AVAILABILITY" }
        if ["PAYROLL_STATEMENT", "COMMUNICATION"].contains(event) { return event }
        return nil
    }

    private static let decisions: [String: InboxHeadline] = [
        "SCHEDULE_PUBLISHED": .schedulePublished, "TIME_OFF_APPROVED": .timeOffApproved, "TIME_OFF_DENIED": .timeOffDeclined,
        "TIME_OFF_CANCELLED": .timeOffCancelled, "CALLOUT_APPROVED": .calloutApproved, "CALLOUT_DENIED": .calloutDeclined,
        "SWAP_APPROVED": .swapApproved, "SWAP_DENIED": .swapDeclined, "COVERAGE_APPROVED": .coverApproved, "COVERAGE_DENIED": .coverDeclined,
    ]
}

public enum InboxHeadline: Equatable, Sendable {
    // Employee: decisions
    case schedulePublished, timeOffApproved, timeOffDeclined, timeOffCancelled, calloutApproved, calloutDeclined
    case swapApproved, swapDeclined, coverApproved, coverDeclined
    // Employee: the rest
    case swapAsk(name: String), coverAsk(name: String)
    case scheduleConfirm, scheduleUpdated, timeOffAnswered, calloutAnswered, requestAvailable, requestClosed, requestUpdated
    case availabilityDue, availabilitySent, availabilityReminder, updateToConfirm, updateShared, payStatementShared
    // Owner
    case thingsWaiting, payrollPreparation, payStatementUpdate, teamUpdate, scheduleUpdate, timeOffUpdate, calloutUpdate
    case shiftRequestUpdate, availabilityUpdate, missedClockIn, clockerPhoto, openShiftClaim
    // Either
    case selfTest, other, checklistDue, checklistLate
}

/// A request's current status, when a decision notice's request has moved on.
public enum InboxStatus: String, Equatable, Sendable {
    case pending = "PENDING", open = "OPEN", employeePending = "EMPLOYEE_PENDING", managerPending = "MANAGER_PENDING"
    case approved = "APPROVED", denied = "DENIED", cancelled = "CANCELLED"
}

public enum InboxTally: Equatable, Sendable { case shifts(Int), waiting(Int) }

/// Where an opened item leads in the app. `none` keeps the person in the inbox.
public enum InboxDestination: Equatable, Sendable {
    case home, requests, schedule(week: String), availability(week: String), none
    case requestItem(id: String)
    /// Team updates, opened at one update when the notice names it.
    case updates(id: String?)
    /// The Employee's pay stubs (Time → Pay).
    case pay
}

public enum InboxOpenOutcome: Equatable, Sendable { case opened(InboxDestination), gone }

struct InboxOpenReply: Decodable {
    struct Destination: Decodable { let screen: String; let week: String?; let id: String? }
    let state: String
    let destination: Destination?

    var outcome: InboxOpenOutcome? {
        guard state == "opened", let destination else { return state == "gone" ? .gone : nil }
        switch (destination.screen, destination.week) {
        case ("home", _): return .opened(.home)
        case ("requests", _): return .opened(destination.id.map(InboxDestination.requestItem) ?? .requests)
        case ("schedule", let week?): return .opened(.schedule(week: week))
        case ("availability", let week?): return .opened(.availability(week: week))
        case ("updates", _): return .opened(.updates(id: destination.id))
        case ("pay", _): return .opened(.pay)
        default: return .opened(.none)
        }
    }
}
