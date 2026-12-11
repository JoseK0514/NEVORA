import Foundation
import Observation

/// Why a checklist write didn't land, in the words the screen picks.
public enum ChecklistProblem: Error, Equatable, Sendable {
    case offline
    /// Someone else changed it first (or it was done, skipped or stopped). The screen now shows what the server holds.
    case changed
    /// The server may or may not have saved it. The screen now shows what the server holds.
    case unconfirmed
    case denied
    case invalid
    case unavailable
}

/// Sends one write and settles it: a lost answer is looked up once by its operation ID, never sent as a new write.
@MainActor
struct StaffTaskWriter {
    let app: AppModel
    let owner: Bool

    func settle(_ command: StaffTaskCommand) async -> Result<StaffTaskOutcome.Receipt, ChecklistProblem> {
        do {
            var outcome = try await app.client.sendStaffTask(command, owner: owner)
            if outcome == .unknown {
                // Offline here means the phone can't ask; what happened stays unknown until it can.
                do { outcome = try await app.client.staffTaskOperation(command, owner: owner) }
                catch APIError.offline { return .failure(.offline) }
                catch { outcome = .unknown }
            }
            switch outcome {
            case .committed(let receipt): return .success(receipt)
            case .conflict: return .failure(.changed)
            case .unknown: return .failure(.unconfirmed)
            }
        } catch let error as APIError {
            app.handle(error)
            switch error {
            case .offline: return .failure(.offline)
            case .denied, .sessionEnded, .roleUnsupported, .notFound: return .failure(.denied)
            case .invalid: return .failure(.invalid)
            default: return .failure(.unavailable)
            }
        } catch { return .failure(.unavailable) }
    }
}

/// The Employee's checklists for today. A tap shows at once; the writes for one checklist go one after another, each
/// with the revision the last one returned, so quick taps never trip over each other.
@MainActor @Observable
public final class ChecklistsStore {
    public private(set) var today: Loadable<StaffTaskPage> = .idle
    /// The server's route isn't there yet: Home shows nothing for checklists.
    public private(set) var unsupported = false
    /// Items tapped and not yet saved, with the state they were tapped to.
    public private(set) var pending: [String: Bool] = [:]
    /// Checklists with a write on its way.
    public private(set) var saving: Set<String> = []
    /// The last problem, per checklist.
    public private(set) var problems: [String: ChecklistProblem] = [:]
    private var tails: [String: Task<Void, Never>] = [:]
    let app: AppModel
    var writer: StaffTaskWriter { StaffTaskWriter(app: app, owner: false) }
    /// A new operation ID per tap. Tests give fixed ones.
    var makeID: () -> UUID = { UUID() }

    public init(app: AppModel) { self.app = app }

    public var tasks: [StaffTask] {
        (today.value?.tasks ?? []).sorted { ($0.isClosed ? 1 : 0, $0.dueAt, $0.title) < ($1.isClosed ? 1 : 0, $1.dueAt, $1.title) }
    }
    public func task(_ id: String) -> StaffTask? { today.value?.tasks.first { $0.id == id } }
    public var timeZone: String { today.value?.timeZone ?? TimeZone.current.identifier }

    public func load() async {
        moreFailed = nil
        today = .loading(previous: today.value)
        do {
            let page = try await app.client.todaysChecklists()
            unsupported = false
            today = .loaded(page)
        } catch let stopped as ChecklistsInterrupted {
            // Some pages came back: keep them, and Show more carries on from the one that failed.
            app.handle(stopped.error)
            unsupported = false
            today = .loaded(stopped.read)
            moreFailed = stopped.error
        } catch APIError.notFound {
            unsupported = true
            today = .loaded(StaffTaskPage(tasks: [], templates: [], hasMore: false, nextTaskCursor: nil, nextTemplateCursor: nil,
                                          authority: "", observedAt: .now, timeZone: TimeZone.current.identifier))
        } catch let error as APIError {
            app.handle(error)
            // A refusal means these may no longer be the person's to see.
            today = .failed(error, previous: error == .denied ? nil : today.value)
        } catch is CancellationError { today = .cancelled(previous: today.value) }
        catch { today = .failed(.unavailable, previous: today.value) }
    }

    /// More of today's checklists are on the server than the list holds.
    public var hasMore: Bool { today.value?.nextTaskCursor != nil }
    /// Show more is reading the next pages.
    public private(set) var loadingMore = false
    /// The last Show more failed; the list keeps what it had.
    public private(set) var moreFailed: APIError?

    /// Reads the next pages after the list's last cursor and adds them, keeping what is already there.
    public func loadMore() async {
        guard !loadingMore, let current = today.value, let cursor = current.nextTaskCursor else { return }
        loadingMore = true
        moreFailed = nil
        defer { loadingMore = false }
        do {
            add(try await app.client.todaysChecklists(after: cursor), to: current)
        } catch let stopped as ChecklistsInterrupted {
            app.handle(stopped.error)
            add(stopped.read, to: current)
            moreFailed = stopped.error
        } catch let error as APIError {
            app.handle(error)
            moreFailed = error
        } catch { moreFailed = .unavailable }
    }

    /// Adds pages after the list's last cursor, skipping any checklist already listed.
    private func add(_ next: StaffTaskPage, to current: StaffTaskPage) {
        let added = next.tasks.filter { t in !current.tasks.contains { $0.id == t.id } }
        today = .loaded(StaffTaskPage(tasks: current.tasks + added, templates: [], hasMore: next.nextTaskCursor != nil,
                                      nextTaskCursor: next.nextTaskCursor, nextTemplateCursor: nil, authority: next.authority,
                                      observedAt: next.observedAt, timeZone: next.timeZone))
    }

    /// What the box shows: the tap, until the server answers.
    public func isChecked(_ item: ChecklistItem, in task: StaffTask) -> Bool { pending[key(task.id, item.id)] ?? task.isChecked(item) }
    public func checkedCount(_ task: StaffTask) -> Int { task.checklist.filter { isChecked($0, in: task) }.count }
    public func allChecked(_ task: StaffTask) -> Bool { !task.checklist.isEmpty && checkedCount(task) == task.checklist.count }

    public func toggle(_ item: ChecklistItem, in task: StaffTask) {
        guard !task.isClosed else { return }
        let id = key(task.id, item.id)
        pending[id] = !isChecked(item, in: task)
        problems[task.id] = nil
        saving.insert(task.id)
        let previous = tails[task.id]
        let next = Task { [weak self] in
            await previous?.value
            await self?.sendCheck(taskId: task.id, itemId: item.id)
        }
        tails[task.id] = next
        Task { [weak self] in
            await next.value
            guard let self, self.tails[task.id] == next else { return }
            self.tails[task.id] = nil
            self.saving.remove(task.id)
        }
    }

    private func sendCheck(taskId: String, itemId: String) async {
        let id = key(taskId, itemId)
        guard let wanted = pending[id] else { return }
        guard let task = task(taskId), !task.isClosed, let authority = today.value?.authority else { pending[id] = nil; return }
        if task.checkedItemIds.contains(itemId) == wanted { pending[id] = nil; return }
        let command = StaffTaskCommand(operationId: makeID(), authority: authority, action: .check(taskId: taskId, revision: task.revision, itemId: itemId, checked: wanted))
        switch await writer.settle(command) {
        case .success(let receipt):
            update(taskId) { task in
                task.revision = receipt.revision
                task.checkedItemIds.removeAll { $0 == itemId }
                if wanted { task.checkedItemIds.append(itemId) }
                task.status = task.checkedItemIds.isEmpty ? .open : .inProgress
            }
            // A later tap on the same item may have changed what's wanted; it's sent next.
            if pending[id] == wanted { pending[id] = nil }
        case .failure(let problem):
            pending = pending.filter { !$0.key.hasPrefix(taskId + "|") }
            problems[taskId] = problem
            if problem != .offline { await load() }
        }
    }

    /// Marks a checklist done once every item is checked. Waits for its checks to finish first.
    public func complete(_ taskId: String) async -> Bool {
        await tails[taskId]?.value
        guard let task = task(taskId), allChecked(task), !task.isClosed, let authority = today.value?.authority else { return false }
        problems[taskId] = nil
        saving.insert(taskId)
        defer { saving.remove(taskId) }
        switch await writer.settle(StaffTaskCommand(operationId: makeID(), authority: authority, action: .complete(taskId: taskId, revision: task.revision))) {
        case .success:
            await load()
            return true
        case .failure(let problem):
            problems[taskId] = problem
            if problem != .offline { await load() }
            return false
        }
    }

    public func clearProblem(_ taskId: String) { problems[taskId] = nil }

    private func update(_ taskId: String, _ change: (inout StaffTask) -> Void) {
        guard var page = today.value, let index = page.tasks.firstIndex(where: { $0.id == taskId }) else { return }
        var tasks = page.tasks
        change(&tasks[index])
        page = StaffTaskPage(tasks: tasks, templates: page.templates, hasMore: page.hasMore, nextTaskCursor: page.nextTaskCursor,
                             nextTemplateCursor: page.nextTemplateCursor, authority: page.authority, observedAt: page.observedAt,
                             timeZone: page.timeZone)
        today = .loaded(page)
    }

    private func key(_ task: String, _ item: String) -> String { "\(task)|\(item)" }
}

/// The Owner's checklists: a day's results for the team, the checklists themselves, and making a new one.
@MainActor @Observable
public final class OwnerChecklistsStore {
    public private(set) var day: Loadable<StaffTaskPage> = .idle
    public private(set) var context: Loadable<StaffTaskContext> = .idle
    /// The day shown, "2026-12-08".
    public private(set) var date: String?
    public private(set) var unsupported = false
    /// The checklist or task a write is being sent for.
    public private(set) var writing: String?
    /// While a new checklist's days are being added: how many rounds so far.
    public private(set) var addingDays = 0
    /// Repeated over an unknown answer, a new checklist keeps its IDs. Once made, it's kept until its days are added
    /// too, so Create tapped again after the days failed adds the days instead of making a second checklist
    /// (independent review, Dec 9, 2026).
    private var draftOperation: (draft: ChecklistDraft, templateId: String, operation: UUID, made: (id: String, revision: Int)?)?
    private var revisionOperation: StaffTaskCommand?
    let app: AppModel
    var writer: StaffTaskWriter { StaffTaskWriter(app: app, owner: true) }
    /// A new operation ID per deliberate write. Tests give fixed ones.
    var makeID: () -> UUID = { UUID() }

    /// Counts reads of the day: only the newest one writes it, so a read that started before a change landed and
    /// answered last can't put the old list back (Stop, then the list page reloading at the same time).
    private var dayReads = 0

    public init(app: AppModel) { self.app = app }

    public var timeZone: String { day.value?.timeZone ?? context.value?.timeZone ?? TimeZone.current.identifier }
    public var tasks: [StaffTask] { (day.value?.tasks ?? []).filter { $0.businessDate == date }.sorted { ($0.dueAt, $0.title) < ($1.dueAt, $1.title) } }
    public var templates: [ChecklistTemplate] { (day.value?.templates ?? []).filter { !$0.archived }.sorted { $0.draft.title < $1.draft.title } }
    public func templatesNeedingDays(today: String) -> [ChecklistTemplate] { templates.filter { $0.needsDays(today: today) } }
    public func place(_ id: String) -> String? { context.value?.locations.first { $0.id == id }?.name }
    public func person(_ id: String) -> StaffTaskContext.Person? { context.value?.employees.first { $0.id == id } }

    /// Reads a day (today when none is given) and the places and people.
    public func load(date: String? = nil) async {
        let date = date ?? self.date ?? Self.today(in: timeZone)
        let moved = date != self.date
        self.date = date
        dayReads += 1
        let read = dayReads
        day = .loading(previous: moved ? nil : day.value)
        let needsPlaces = context.value == nil || context.error != nil
        async let places: Void = needsPlaces ? loadContext() : ()
        do {
            let page = try await app.client.staffTasks(owner: true, from: date, to: date)
            unsupported = false
            guard self.date == date, read == dayReads else { await places; return }
            day = .loaded(page)
        } catch APIError.notFound {
            unsupported = true
            if read == dayReads { day = .failed(.notFound, previous: nil) }
        } catch let error as APIError {
            app.handle(error)
            if read == dayReads { day = .failed(error, previous: error == .denied ? nil : day.value) }
        } catch is CancellationError { if read == dayReads { day = .cancelled(previous: day.value) } }
        catch { if read == dayReads { day = .failed(.unavailable, previous: day.value) } }
        await places
    }

    public func loadContext() async {
        context = .loading(previous: context.value)
        do { context = .loaded(try await app.client.staffTaskContext(owner: true)) }
        catch let error as APIError { app.handle(error); context = .failed(error, previous: context.value) }
        catch is CancellationError { context = .cancelled(previous: context.value) }
        catch { context = .failed(.unavailable, previous: context.value) }
    }

    /// The company's business day now, "2026-12-08".
    public static func today(in timeZone: String, now: Date = .now) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timeZone) ?? .current
        let parts = calendar.dateComponents([.year, .month, .day], from: now)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    private var authority: String? { day.value?.authority ?? context.value?.authority }

    /// Makes a checklist, then adds its days (the server adds up to 30 days ahead, a month at a time).
    public func create(_ draft: ChecklistDraft) async -> Result<Void, ChecklistProblem> {
        guard writing == nil, draft.problems.isEmpty else { return .failure(.invalid) }
        if context.value == nil { await loadContext() }
        guard let authority else { return .failure(context.error == .offline ? .offline : .unavailable) }
        if draftOperation?.draft != draft { draftOperation = (draft, makeID().uuidString.lowercased(), makeID(), nil) }
        let ids = draftOperation!
        writing = ids.templateId
        defer { writing = nil; addingDays = 0 }
        let made: (id: String, revision: Int)
        if let earlier = ids.made {
            // Made on an earlier tap whose days didn't all land: from the newest revision the list knows.
            let known = day.value?.templates.first { $0.id == earlier.id }?.revision ?? earlier.revision
            made = (earlier.id, max(known, earlier.revision))
        } else {
            let command = StaffTaskCommand(operationId: ids.operation, authority: authority, action: .create(templateId: ids.templateId, draft: draft))
            switch await writer.settle(command) {
            case .success(let receipt):
                made = (receipt.templateId, receipt.revision)
                draftOperation?.made = made
            case .failure(let problem):
                // A refusal or a change starts over with new IDs; an unconfirmed one keeps them for the next tap.
                if problem != .unconfirmed && problem != .offline { draftOperation = nil }
                return .failure(problem)
            }
        }
        let added = await addDays(templateId: made.id, revision: made.revision, authority: authority)
        if case .success = added { draftOperation = nil }
        await load()
        return added
    }

    /// Adds the next days to checklists that repeat past what the server has added.
    public func addDays(_ templates: [ChecklistTemplate]) async -> Result<Void, ChecklistProblem> {
        guard writing == nil, let authority else { return .failure(.unavailable) }
        writing = "days"
        defer { writing = nil; addingDays = 0 }
        var result: Result<Void, ChecklistProblem> = .success(())
        for template in templates {
            if case .failure(let problem) = await addDays(templateId: template.id, revision: template.revision, authority: authority) {
                result = .failure(problem)
                break
            }
        }
        await load()
        return result
    }

    private func addDays(templateId: String, revision: Int, authority: String) async -> Result<Void, ChecklistProblem> {
        var revision = revision
        // Each round covers up to 31 days; three rounds reach any start in the next 60 days and 30 days past it.
        for round in 1...3 {
            addingDays = round
            switch await writer.settle(StaffTaskCommand(operationId: makeID(), authority: authority, action: .sync(templateId: templateId, revision: revision))) {
            case .success(let receipt):
                revision = receipt.revision
                if !receipt.more { return .success(()) }
            case .failure(let problem): return .failure(problem)
            }
        }
        return .success(())
    }

    public func revise(_ template: ChecklistTemplate, draft: ChecklistDraft) async -> Result<Void, ChecklistProblem> {
        guard writing == nil, draft.problems.isEmpty, let authority else { return .failure(.invalid) }
        let action = StaffTaskAction.revise(templateId: template.id, revision: template.revision, draft: draft)
        if revisionOperation?.action != action { revisionOperation = StaffTaskCommand(operationId: makeID(), authority: authority, action: action) }
        writing = template.id
        defer { writing = nil }
        let result = await writer.settle(revisionOperation!)
        switch result {
        case .success: revisionOperation = nil; await load()
        case .failure(let problem):
            if problem != .offline && problem != .unconfirmed { revisionOperation = nil }
            if problem == .changed { await load() }
        }
        return result.map { _ in () }
    }

    /// Stops a checklist from repeating. Today and any started day retain their results.
    public func archive(_ template: ChecklistTemplate) async -> Result<Void, ChecklistProblem> {
        await write(template.id, .archive(templateId: template.id, revision: template.revision))
    }

    /// Opens a done or skipped day again, with every item unchecked.
    public func reopen(_ task: StaffTask) async -> Result<Void, ChecklistProblem> {
        await write(task.id, .reopen(taskId: task.id, revision: task.revision))
    }

    /// Skips a day's checklist.
    public func cancel(_ task: StaffTask) async -> Result<Void, ChecklistProblem> {
        await write(task.id, .cancel(taskId: task.id, revision: task.revision))
    }

    private func write(_ key: String, _ action: StaffTaskAction) async -> Result<Void, ChecklistProblem> {
        guard writing == nil, let authority else { return .failure(.unavailable) }
        writing = key
        defer { writing = nil }
        let result = await writer.settle(StaffTaskCommand(operationId: makeID(), authority: authority, action: action))
        if case .failure(.offline) = result { return .failure(.offline) }
        await load()
        return result.map { _ in () }
    }
}
