import Foundation

// Opening and closing checklists (Codex contract "Opening and closing checklists", section 7 of
// docs/handoffs/2026-12-08-codex-gap-picks-contracts.md, over the web's staff-task API of Nov 11, 2026). The Owner makes a
// checklist (a template: place, person, due time, schedule, items) and the server writes one copy per day it's due. The
// person checks each item on that day's copy and marks it done. Every write carries an operation ID, the authority the
// last read returned, and the revision the screen showed; the server keeps every rule.

/// One line of a checklist. Its ID stays the same when the list is reordered or renamed.
public struct ChecklistItem: Codable, Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public var label: String
    public init(id: String = UUID().uuidString.lowercased(), label: String) { self.id = id; self.label = label }
}

/// When a checklist is due: once on a date, every day, or on some weekdays (0 is Sunday), by a time of day in the
/// company's time zone.
public struct ChecklistSchedule: Codable, Equatable, Sendable {
    public enum Frequency: String, Codable, Sendable, CaseIterable { case once = "ONCE", daily = "DAILY", weekly = "WEEKLY" }
    public var frequency: Frequency
    /// "2026-12-09"
    public var startDate: String
    public var endDate: String?
    public var weekdays: [Int]
    /// "09:00"
    public var dueTime: String

    public init(frequency: Frequency, startDate: String, endDate: String? = nil, weekdays: [Int] = [], dueTime: String) {
        self.frequency = frequency; self.startDate = startDate; self.endDate = endDate; self.weekdays = weekdays; self.dueTime = dueTime
    }

    enum CodingKeys: String, CodingKey { case frequency, startDate, endDate, weekdays, dueTime }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(frequency, forKey: .frequency)
        try c.encode(startDate, forKey: .startDate)
        try c.encode(endDate, forKey: .endDate) // The server wants the key, null when there's no end.
        try c.encode(weekdays.sorted(), forKey: .weekdays)
        try c.encode(dueTime, forKey: .dueTime)
    }
}

/// A checklist as the Owner writes it.
public struct ChecklistDraft: Codable, Equatable, Sendable {
    public var title: String
    public var description: String
    public var locationId: String
    public var assigneeId: String
    public var checklist: [ChecklistItem]
    public var schedule: ChecklistSchedule
    /// In-app reminder lead time, 0 to 1440 minutes, or none.
    public var reminderMinutesBefore: Int?

    public init(title: String, description: String = "", locationId: String, assigneeId: String, checklist: [ChecklistItem],
                schedule: ChecklistSchedule, reminderMinutesBefore: Int? = nil) {
        self.title = title; self.description = description; self.locationId = locationId; self.assigneeId = assigneeId
        self.checklist = checklist; self.schedule = schedule; self.reminderMinutesBefore = reminderMinutesBefore
    }

    enum CodingKeys: String, CodingKey { case title, description, locationId, assigneeId, checklist, schedule, reminderMinutesBefore }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(title, forKey: .title)
        try c.encode(description, forKey: .description)
        try c.encode(locationId, forKey: .locationId)
        try c.encode(assigneeId, forKey: .assigneeId)
        try c.encode(checklist, forKey: .checklist)
        try c.encode(schedule, forKey: .schedule)
        try c.encode(reminderMinutesBefore, forKey: .reminderMinutesBefore)
    }

    /// The server's text rule: no spaces at either end, no line breaks or control characters. Titles and items run 1
    /// to 120 characters; the note, up to 2,000, may have line breaks.
    public static func clean(_ text: String, multiline: Bool = false) -> String {
        let kept = text.unicodeScalars.map { scalar -> String in
            if multiline && scalar == "\n" { return "\n" }
            if CharacterSet.whitespacesAndNewlines.contains(scalar) { return " " }
            if CharacterSet.controlCharacters.contains(scalar) || scalar.properties.generalCategory == .format { return "" }
            return String(scalar)
        }.joined()
        let lines = kept.components(separatedBy: "\n").map { line in
            line.split(separator: " ", omittingEmptySubsequences: true).joined(separator: " ")
        }
        return (multiline ? lines.joined(separator: "\n") : lines.joined(separator: " "))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// What's wrong with the draft before it's sent, if anything.
    public enum Problem: Equatable, Sendable { case title, place, person, items, itemTooLong, weekdays, note }
    public var problems: [Problem] {
        var found: [Problem] = []
        if title.isEmpty || title.utf16.count > 120 { found.append(.title) }
        if locationId.isEmpty { found.append(.place) }
        if assigneeId.isEmpty { found.append(.person) }
        if checklist.isEmpty || checklist.count > 30 { found.append(.items) }
        if checklist.contains(where: { $0.label.isEmpty || $0.label.utf16.count > 120 }) { found.append(.itemTooLong) }
        if schedule.frequency == .weekly && schedule.weekdays.isEmpty { found.append(.weekdays) }
        if description.utf16.count > 2000 { found.append(.note) }
        return found
    }
}

/// One day's copy of a checklist, for the person it's assigned to.
public struct StaffTask: Decodable, Equatable, Sendable, Identifiable {
    public enum Status: String, Decodable, Sendable {
        case open = "OPEN", inProgress = "IN_PROGRESS", completed = "COMPLETED", cancelled = "CANCELLED", unknown
        public init(from decoder: Decoder) throws {
            self = Status(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
        }
    }
    public struct Reminder: Decodable, Equatable, Sendable { public let id: String; public let dueAt: Date; public let unread: Bool }

    public let id: String
    public let templateId: String
    public let businessDate: String
    public let locationId: String
    public let assigneeId: String
    public let title: String
    public let description: String
    public let checklist: [ChecklistItem]
    public var checkedItemIds: [String]
    public let dueAt: Date
    public var revision: Int
    public var status: Status
    public let completedBy: String?
    public let completedAt: Date?
    public let assigneeActive: Bool
    public let reminder: Reminder?

    public init(id: String, templateId: String = "t", businessDate: String, locationId: String = "loc-1", assigneeId: String = "ANA",
                title: String, description: String = "", checklist: [ChecklistItem], checkedItemIds: [String] = [], dueAt: Date,
                revision: Int = 1, status: Status = .open, completedBy: String? = nil, completedAt: Date? = nil,
                assigneeActive: Bool = true, reminder: Reminder? = nil) {
        self.id = id; self.templateId = templateId; self.businessDate = businessDate; self.locationId = locationId
        self.assigneeId = assigneeId; self.title = title; self.description = description; self.checklist = checklist
        self.checkedItemIds = checkedItemIds; self.dueAt = dueAt; self.revision = revision; self.status = status
        self.completedBy = completedBy; self.completedAt = completedAt; self.assigneeActive = assigneeActive; self.reminder = reminder
    }

    public func isChecked(_ item: ChecklistItem) -> Bool { checkedItemIds.contains(item.id) }
    public var checkedCount: Int { checklist.filter { checkedItemIds.contains($0.id) }.count }
    public var allChecked: Bool { !checklist.isEmpty && checkedCount == checklist.count }
    public var isDone: Bool { status == .completed }
    public var isClosed: Bool { status == .completed || status == .cancelled }
    /// Past its due time and not done or skipped.
    public func isOverdue(now: Date = .now) -> Bool { !isClosed && dueAt < now }
}

/// A checklist the Owner made, and when its next days will be added.
public struct ChecklistTemplate: Decodable, Equatable, Sendable, Identifiable {
    public let id: String
    public let revision: Int
    public let draft: ChecklistDraft
    public let archived: Bool
    /// The first day not yet added to the team's days; none once the schedule has ended.
    public let nextDate: String?

    public init(id: String, revision: Int = 1, draft: ChecklistDraft, archived: Bool = false, nextDate: String? = nil) {
        self.id = id; self.revision = revision; self.draft = draft; self.archived = archived; self.nextDate = nextDate
    }

    /// The server adds days up to 30 ahead. A checklist that still repeats past what's been added needs topping up.
    public func needsDays(today: String) -> Bool {
        guard !archived, let nextDate, let horizon = ChecklistTemplate.add(days: 30, to: today) else { return false }
        return nextDate <= horizon
    }

    static func add(days: Int, to day: String) -> String? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let f = DateFormatter()
        f.calendar = calendar; f.timeZone = calendar.timeZone; f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        guard let date = f.date(from: day), let later = calendar.date(byAdding: .day, value: days, to: date) else { return nil }
        return f.string(from: later)
    }
}

public struct StaffTaskCursor: Codable, Equatable, Sendable { public let businessDate: String; public let id: String }

/// A page of checklists: the days asked for, and (for the Owner) the checklists themselves.
/// Today's checklists stopped part way: `read` holds the pages that came back, its cursor the page that didn't.
public struct ChecklistsInterrupted: Error, Sendable {
    public let read: StaffTaskPage
    public let error: APIError
}

public struct StaffTaskPage: Decodable, Equatable, Sendable {
    public let tasks: [StaffTask]
    public let templates: [ChecklistTemplate]
    public let hasMore: Bool
    public let nextTaskCursor: StaffTaskCursor?
    public let nextTemplateCursor: String?
    public let authority: String
    public let observedAt: Date
    public let timeZone: String
}

/// Where the Owner can put a checklist and who can do it there.
public struct StaffTaskContext: Decodable, Equatable, Sendable {
    public struct Place: Decodable, Equatable, Sendable, Identifiable { public let id: String; public let name: String }
    public struct Person: Decodable, Equatable, Sendable, Identifiable {
        public let id: String
        public let firstName: String
        public let lastName: String
        public let primaryLocationId: String
        public let eligibleLocationIds: [String]
        public var name: String { [firstName, lastName].filter { !$0.isEmpty }.joined(separator: " ") }
        public func works(at locationId: String) -> Bool { primaryLocationId == locationId || eligibleLocationIds.contains(locationId) }
        public init(id: String, firstName: String, lastName: String, primaryLocationId: String, eligibleLocationIds: [String] = []) {
            self.id = id; self.firstName = firstName; self.lastName = lastName
            self.primaryLocationId = primaryLocationId; self.eligibleLocationIds = eligibleLocationIds
        }
    }
    public let management: Bool
    public let authority: String
    public let timeZone: String
    public var locations: [Place]
    public var employees: [Person]
    public let hasMore: Bool
    public let nextEmployeeCursor: String?
    public let nextLocationCursor: String?
}

/// What a write asks for. Each one is a deliberate tap with its own operation ID.
public enum StaffTaskAction: Equatable, Sendable {
    case create(templateId: String, draft: ChecklistDraft)
    case revise(templateId: String, revision: Int, draft: ChecklistDraft)
    case sync(templateId: String, revision: Int)
    case archive(templateId: String, revision: Int)
    case check(taskId: String, revision: Int, itemId: String, checked: Bool)
    case complete(taskId: String, revision: Int)
    case reopen(taskId: String, revision: Int)
    case cancel(taskId: String, revision: Int)

    var kind: String {
        switch self {
        case .create: "CREATE_TEMPLATE"
        case .revise: "REVISE_TEMPLATE"
        case .sync: "SYNC_TEMPLATE"
        case .archive: "ARCHIVE_TEMPLATE"
        case .check: "CHECK_ITEM"
        case .complete: "COMPLETE"
        case .reopen: "REOPEN"
        case .cancel: "CANCEL"
        }
    }
}

/// One write, ready to send again unchanged after an unknown answer.
public struct StaffTaskCommand: Encodable, Equatable, Sendable {
    public let operationId: String
    public let authority: String
    public let action: StaffTaskAction

    public init(operationId: UUID = UUID(), authority: String, action: StaffTaskAction) {
        self.operationId = operationId.uuidString.lowercased(); self.authority = authority; self.action = action
    }

    enum CodingKeys: String, CodingKey { case kind, operationId, authority, templateId, taskId, expectedRevision, draft, itemId, checked }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(action.kind, forKey: .kind)
        try c.encode(operationId, forKey: .operationId)
        try c.encode(authority, forKey: .authority)
        switch action {
        case .create(let id, let draft):
            try c.encode(id.lowercased(), forKey: .templateId)
            try c.encode(draft, forKey: .draft)
        case .revise(let id, let revision, let draft):
            try c.encode(id.lowercased(), forKey: .templateId)
            try c.encode(revision, forKey: .expectedRevision)
            try c.encode(draft, forKey: .draft)
        case .sync(let id, let revision), .archive(let id, let revision):
            try c.encode(id.lowercased(), forKey: .templateId)
            try c.encode(revision, forKey: .expectedRevision)
        case .check(let id, let revision, let item, let checked):
            try c.encode(id.lowercased(), forKey: .taskId)
            try c.encode(revision, forKey: .expectedRevision)
            try c.encode(item, forKey: .itemId)
            try c.encode(checked, forKey: .checked)
        case .complete(let id, let revision), .reopen(let id, let revision), .cancel(let id, let revision):
            try c.encode(id.lowercased(), forKey: .taskId)
            try c.encode(revision, forKey: .expectedRevision)
        }
    }

    /// The task or checklist this write is about.
    public var target: String {
        switch action {
        case .create(let id, _), .revise(let id, _, _), .sync(let id, _), .archive(let id, _): id.lowercased()
        case .check(let id, _, _, _), .complete(let id, _), .reopen(let id, _), .cancel(let id, _): id.lowercased()
        }
    }
}

/// What the server did with a write.
public enum StaffTaskOutcome: Equatable, Sendable {
    public struct Receipt: Equatable, Sendable {
        public let templateId: String
        public let taskId: String?
        /// The task's or checklist's revision after the write.
        public let revision: Int
        /// For adding days: how many were added, and whether more are waiting.
        public let more: Bool
    }
    case committed(Receipt)
    /// The task or checklist changed since the screen read it (or is done, skipped or stopped). Read it again.
    case conflict
    /// The server couldn't say. The same command may be sent again, or its operation looked up.
    case unknown
}

struct StaffTaskReply: Decodable {
    let status: String?
    let state: String?
    let operationId: String?
    let templateId: String?
    let taskId: String?
    let revision: Int?
    let more: Bool?
}

extension APIClient {
    static func staffTasks(_ owner: Bool, _ path: String) -> String {
        "api/mobile/v1/\(owner ? "owner" : "employee")/staff-tasks/\(path)"
    }

    /// The Owner's places and people for a checklist, every page of them.
    public func staffTaskContext(owner: Bool) async throws -> StaffTaskContext {
        var context: StaffTaskContext = try await get(Self.staffTasks(owner, "context"))
        struct Body: Encodable {
            let employeeCursor: String?; let locationCursor: String?
            enum CodingKeys: String, CodingKey { case employeeCursor, locationCursor }
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(employeeCursor, forKey: .employeeCursor); try c.encode(locationCursor, forKey: .locationCursor)
            }
        }
        var people = context.nextEmployeeCursor, places = context.nextLocationCursor
        var pages = 0
        // Five people a page. 60 pages covers a 300-person company; the server's own limits are lower.
        while people != nil || places != nil, pages < 60 {
            pages += 1
            let page: StaffTaskContext = try await read(Self.staffTasks(owner, "context"),
                                                        body: Body(employeeCursor: people, locationCursor: places))
            if people != nil { context.employees += page.employees.filter { p in !context.employees.contains { $0.id == p.id } } }
            if places != nil { context.locations += page.locations.filter { p in !context.locations.contains { $0.id == p.id } } }
            people = people == nil ? nil : page.nextEmployeeCursor
            places = places == nil ? nil : page.nextLocationCursor
        }
        return context
    }

    /// Checklists between two days, inclusive (at most 31): the team's for the Owner, or the person's own.
    public func staffTasks(owner: Bool, from: String, to: String, locationId: String? = nil) async throws -> StaffTaskPage {
        struct Body: Encodable {
            let fromDate: String; let toDate: String; let view: String; let locationId: String?
            let taskCursor: StaffTaskCursor?; let templateCursor: String?
            enum CodingKeys: String, CodingKey { case fromDate, toDate, view, locationId, taskCursor, templateCursor }
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(fromDate, forKey: .fromDate); try c.encode(toDate, forKey: .toDate); try c.encode(view, forKey: .view)
                try c.encode(locationId, forKey: .locationId)
                if let taskCursor { try c.encode(taskCursor, forKey: .taskCursor) }
                if let templateCursor { try c.encode(templateCursor, forKey: .templateCursor) }
            }
        }
        let view = owner ? "TEAM" : "MINE"
        var page: StaffTaskPage = try await read(Self.staffTasks(owner, "query"),
                                                 body: Body(fromDate: from, toDate: to, view: view, locationId: locationId, taskCursor: nil, templateCursor: nil))
        var tasks = page.tasks, templates = page.templates
        var taskCursor = page.nextTaskCursor, templateCursor = page.nextTemplateCursor
        var pages = 0
        // Each stream moves on its own; a finished one isn't asked for again (null would restart it).
        while taskCursor != nil || templateCursor != nil, pages < 20 {
            pages += 1
            page = try await read(Self.staffTasks(owner, "query"), body: Body(fromDate: from, toDate: to, view: view, locationId: locationId,
                                                                               taskCursor: taskCursor, templateCursor: templateCursor))
            if taskCursor != nil { tasks += page.tasks.filter { t in !tasks.contains { $0.id == t.id } } }
            if templateCursor != nil { templates += page.templates.filter { t in !templates.contains { $0.id == t.id } } }
            taskCursor = taskCursor == nil ? nil : page.nextTaskCursor
            templateCursor = templateCursor == nil ? nil : page.nextTemplateCursor
        }
        return StaffTaskPage(tasks: tasks, templates: templates, hasMore: taskCursor != nil || templateCursor != nil,
                             nextTaskCursor: taskCursor, nextTemplateCursor: templateCursor, authority: page.authority,
                             observedAt: page.observedAt, timeZone: page.timeZone)
    }

    /// The Employee's checklists for today at the places they're on the published schedule. Up to 21 pages (525 tasks)
    /// a call; `after` carries on from where an earlier call stopped, so Show more reaches the rest (Codex RC audit,
    /// Dec 10, 2026: the app stopped at 525 with no way on).
    ///
    /// A page after the first that fails throws `ChecklistsInterrupted` with the pages read so far and the cursor that
    /// failed, so the rows already read stay and the next call carries on from there (release audit, Dec 11, 2026).
    public func todaysChecklists(after start: StaffTaskCursor? = nil) async throws -> StaffTaskPage {
        var page: StaffTaskPage = try await get(Self.staffTasks(false, start.map { "today/\($0.id.lowercased())" } ?? "today"))
        var tasks = page.tasks
        var pages = 0
        func gathered(next: StaffTaskCursor?) -> StaffTaskPage {
            StaffTaskPage(tasks: tasks, templates: [], hasMore: next != nil, nextTaskCursor: next, nextTemplateCursor: nil,
                          authority: page.authority, observedAt: page.observedAt, timeZone: page.timeZone)
        }
        while let cursor = page.nextTaskCursor, pages < 20 {
            pages += 1
            // The cursor is a path segment, today/{taskId}: native routes refuse any query string with 400 (Codex Build 9
            // verification, Dec 10, 2026).
            do { page = try await get(Self.staffTasks(false, "today/\(cursor.id.lowercased())")) }
            catch let error as APIError where [.offline, .unavailable, .unreadable].contains(error) {
                // A refusal, a paused workspace or a gone route still ends the whole read.
                throw ChecklistsInterrupted(read: gathered(next: cursor), error: error)
            }
            tasks += page.tasks.filter { t in !tasks.contains { $0.id == t.id } }
        }
        return gathered(next: page.nextTaskCursor)
    }

    /// Sends one write. A dropped connection or an unreadable answer is unknown, never a guess.
    public func sendStaffTask(_ command: StaffTaskCommand, owner: Bool) async throws -> StaffTaskOutcome {
        let data: Data, status: Int
        do { (data, status) = try await perform(Self.staffTasks(owner, "commands"), method: "POST", body: command, authorized: true) }
        catch APIError.offline { return .unknown }
        return try Self.staffTaskOutcome(status: status, data: data, command: command)
    }

    /// Looks up a write whose answer was lost. Missing means the server hasn't seen it, or hasn't finished it.
    public func staffTaskOperation(_ command: StaffTaskCommand, owner: Bool) async throws -> StaffTaskOutcome {
        let (data, status) = try await perform(Self.staffTasks(owner, "operations/\(command.operationId)"), method: "GET",
                                               body: Optional<String>.none, authorized: true)
        return try Self.staffTaskOutcome(status: status, data: data, command: command)
    }

    static func staffTaskOutcome(status: Int, data: Data, command: StaffTaskCommand) throws -> StaffTaskOutcome {
        let reply = try? JSONDecoder.nevora.decode(StaffTaskReply.self, from: data)
        switch (status, reply?.status ?? reply?.state) {
        case (200, "committed"):
            // A receipt must be for this write: the same operation and the same task or checklist.
            guard let reply, let revision = reply.revision, let templateId = reply.templateId,
                  reply.operationId?.lowercased() == command.operationId,
                  (reply.taskId ?? templateId).lowercased() == command.target else { return .unknown }
            return .committed(.init(templateId: templateId.lowercased(), taskId: reply.taskId?.lowercased(), revision: revision, more: reply.more ?? false))
        case (409, _): return .conflict
        case (503, "outcome_unknown"), (200, _), (202, _): return .unknown
        case (503, _): throw APIError.unavailable
        case (400, _): throw APIError.invalid
        default: throw Self.error(status: status, data: data)
        }
    }

    /// A POST that only reads.
    func read<T: Decodable, B: Encodable>(_ path: String, body: B) async throws -> T {
        let (data, status) = try await perform(path, method: "POST", body: body, authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        do { return try JSONDecoder.nevora.decode(T.self, from: data) } catch { throw APIError.unreadable }
    }
}
