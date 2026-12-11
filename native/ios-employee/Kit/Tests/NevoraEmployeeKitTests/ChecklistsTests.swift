import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Opening and closing checklists against a stub of the native staff-task API. Fictional people and places only.
@MainActor
struct ChecklistsTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    static let owner = "/api/mobile/v1/owner/staff-tasks/"
    static let employee = "/api/mobile/v1/employee/staff-tasks/"
    static let authority = String(repeating: "a", count: 64)
    static let task1 = "11111111-1111-4111-8111-111111111111"
    static let template1 = "22222222-2222-4222-8222-222222222222"
    static let item1 = "aaaaaaaa-0000-4000-8000-000000000001"
    static let item2 = "aaaaaaaa-0000-4000-8000-000000000002"
    /// Operation IDs the stores use, in order.
    static func op(_ n: Int) -> UUID { UUID(uuidString: String(format: "00000000-0000-4000-8000-%012d", n))! }
    static func opText(_ n: Int) -> String { op(n).uuidString.lowercased() }

    static func task(id: String = task1, revision: Int = 1, checked: [String] = [], status: String = "OPEN") -> String {
        let ids = checked.map { "\"\($0)\"" }.joined(separator: ",")
        let done = status == "COMPLETED" ? #""completedBy":"ANA","completedAt":"2026-12-08T12:58:00.000Z""# : #""completedBy":null,"completedAt":null"#
        return #"{"id":"\#(id)","templateId":"\#(template1)","businessDate":"2026-12-08","locationId":"loc-1","assigneeId":"ANA","title":"Opening","description":"","checklist":[{"id":"\#(item1)","label":"Lights on"},{"id":"\#(item2)","label":"Count the drawer"}],"checkedItemIds":[\#(ids)],"dueAt":"2026-12-08T13:00:00.000Z","revision":\#(revision),"status":"\#(status)",\#(done),"assigneeActive":true,"reminder":null}"#
    }
    static func page(_ tasks: [String], templates: [String] = [], nextTask: String? = nil, nextTemplate: String? = nil) -> String {
        let cursor = nextTask.map { #"{"businessDate":"2026-12-08","id":"\#($0)"}"# } ?? "null"
        let template = nextTemplate.map { "\"\($0)\"" } ?? "null"
        return #"{"state":"ready","tasks":[\#(tasks.joined(separator: ","))],"templates":[\#(templates.joined(separator: ","))],"hasMore":\#(nextTask != nil || nextTemplate != nil),"nextTaskCursor":\#(cursor),"nextTemplateCursor":\#(template),"authority":"\#(authority)","observedAt":"2026-12-08T12:00:00.000Z","timeZone":"America/Puerto_Rico","validForMs":15000}"#
    }
    static func committed(_ n: Int, template: String = template1, task: String? = task1, revision: Int, more: Bool? = nil) -> String {
        let taskPart = task.map { #","taskId":"\#($0)""# } ?? ""
        let sync = more.map { #","createdCount":1,"nextDate":"2026-12-20","more":\#($0)"# } ?? ""
        return #"{"status":"committed","operationId":"\#(opText(n))","templateId":"\#(template)"\#(taskPart),"revision":\#(revision)\#(sync)}"#
    }
    static func templateJSON(id: String = template1, nextDate: String) -> String {
        #"{"id":"\#(id)","revision":4,"draft":{"title":"Closing","description":"","locationId":"loc-1","assigneeId":"ANA","checklist":[{"id":"\#(item1)","label":"Lock up"}],"schedule":{"frequency":"DAILY","startDate":"2026-12-01","endDate":null,"weekdays":[],"dueTime":"22:00"},"reminderMinutesBefore":null},"archived":false,"nextDate":"\#(nextDate)"}"#
    }
    static let context = #"{"state":"ready","management":true,"authority":"\#(authority)","timeZone":"America/Puerto_Rico","locations":[{"id":"loc-1","name":"Main Office"}],"employees":[{"id":"ANA","firstName":"Ana","lastName":"Rivera","primaryLocationId":"loc-1","eligibleLocationIds":[]}],"hasMore":true,"nextEmployeeCursor":"ANA","nextLocationCursor":null,"observedAt":"2026-12-08T12:00:00.000Z","validForMs":15000}"#
    static let contextPage2 = #"{"state":"ready","management":true,"authority":"\#(authority)","timeZone":"America/Puerto_Rico","locations":[{"id":"loc-1","name":"Main Office"}],"employees":[{"id":"BEN","firstName":"Ben","lastName":"Soto","primaryLocationId":"loc-2","eligibleLocationIds":["loc-1"]}],"hasMore":false,"nextEmployeeCursor":null,"nextLocationCursor":null,"observedAt":"2026-12-08T12:00:00.000Z","validForMs":15000}"#

    func signedIn(role: EmployeeRole = .employee) -> (AppModel, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "ANA", role: role))
        let transport = StubTransport()
        return (AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test")), transport)
    }

    func employeeStore(_ app: AppModel) -> ChecklistsStore {
        let store = ChecklistsStore(app: app)
        var n = 0
        store.makeID = { n += 1; return Self.op(n) }
        return store
    }

    func commands(_ transport: StubTransport, owner: Bool = false) -> [[String: Any]] {
        transport.calls((owner ? Self.owner : Self.employee) + "commands").map(\.json)
    }

    /// Waits for the store's queued writes to settle.
    func settle(_ store: ChecklistsStore) async {
        for _ in 0..<400 where !store.saving.isEmpty { try? await Task.sleep(for: .milliseconds(5)) }
    }

    @Test func todayFollowsItsCursor() async {
        let (app, transport) = signedIn()
        let second = "33333333-3333-4333-8333-333333333333"
        // The backend pages today with a path segment, today/{taskId}: native routes answer 400 to any query string.
        transport.then("GET", Self.employee + "today", 200, Self.page([Self.task()], nextTask: Self.task1))
        transport.then("GET", Self.employee + "today/" + Self.task1, 200, Self.page([Self.task(id: second)]))
        let store = employeeStore(app)
        await store.load()
        #expect(Set(store.tasks.map(\.id)) == [Self.task1, second])
        #expect(transport.calls(Self.employee + "today").map(\.query) == [nil])
        #expect(transport.calls(Self.employee + "today/" + Self.task1).map(\.query) == [nil])
        #expect(store.today.value?.hasMore == false)
    }

    /// Past 21 pages (525 tasks) the list stops with its cursor kept, and Show more carries on from it (Codex RC audit,
    /// Dec 10, 2026: the app stopped at 525 with no way to the rest).
    @Test func pastTwentyOnePagesShowMoreCarriesOn() async {
        let (app, transport) = signedIn()
        func id(_ n: Int) -> String { String(format: "33333333-3333-4333-8333-%012d", n) }
        transport.then("GET", Self.employee + "today", 200, Self.page([Self.task(id: id(0))], nextTask: id(0)))
        for n in 1...21 {
            transport.then("GET", Self.employee + "today/" + id(n - 1), 200, Self.page([Self.task(id: id(n))], nextTask: n == 21 ? nil : id(n)))
        }
        let store = employeeStore(app)
        await store.load()
        #expect(store.tasks.count == 21)
        #expect(store.hasMore)
        #expect(store.today.value?.nextTaskCursor?.id == id(20))
        await store.loadMore()
        #expect(store.tasks.count == 22)
        #expect(Set(store.tasks.map(\.id)).count == 22)
        #expect(!store.hasMore)
        #expect(store.moreFailed == nil)
    }

    /// A failed second page keeps the first page's rows, says the rest didn't load, and Show more carries on from the
    /// page that failed without listing anything twice (release audit, Dec 11, 2026). Never an empty day.
    @Test func aFailedLaterPageKeepsWhatLoadedAndCarriesOn() async {
        let (app, transport) = signedIn()
        let second = "33333333-3333-4333-8333-333333333333"
        transport.then("GET", Self.employee + "today", 200, Self.page([Self.task()], nextTask: Self.task1))
        transport.then("GET", Self.employee + "today/" + Self.task1, 503, #"{"state":"unavailable","reason":"read_failed"}"#)
        let store = employeeStore(app)
        await store.load()
        #expect(store.tasks.map(\.id) == [Self.task1])
        #expect(store.hasMore)
        #expect(store.moreFailed == .unavailable)
        transport.then("GET", Self.employee + "today/" + Self.task1, 200, Self.page([Self.task(), Self.task(id: second)]))
        await store.loadMore()
        #expect(store.tasks.map(\.id).sorted() == [Self.task1, second].sorted())
        #expect(!store.hasMore)
        #expect(store.moreFailed == nil)
    }

    /// The connection drops on page two: the same, with the failure named as no connection.
    @Test func aDroppedSecondPageKeepsWhatLoaded() async {
        let (app, transport) = signedIn()
        let second = "33333333-3333-4333-8333-333333333333"
        transport.then("GET", Self.employee + "today", 200, Self.page([Self.task()], nextTask: Self.task1))
        transport.drop("GET", Self.employee + "today/" + Self.task1)
        let store = employeeStore(app)
        await store.load()
        #expect(store.tasks.map(\.id) == [Self.task1])
        #expect(store.moreFailed == .offline)
        #expect(store.today.error == nil)
        transport.then("GET", Self.employee + "today/" + Self.task1, 200, Self.page([Self.task(id: second)]))
        await store.loadMore()
        #expect(store.tasks.count == 2)
        #expect(store.moreFailed == nil)
    }

    /// A dropped first page is a failure Home names, never an empty day.
    @Test func aDroppedFirstPageIsAnError() async {
        let (app, transport) = signedIn()
        transport.drop("GET", Self.employee + "today")
        let store = employeeStore(app)
        await store.load()
        #expect(store.today.error == .offline)
        #expect(store.tasks.isEmpty)
    }

    @Test func quickTapsShowAtOnceAndEachSendsTheRevisionTheLastReceiptReturned() async throws {
        let (app, transport) = signedIn()
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task()]))
        let store = employeeStore(app)
        await store.load()
        let task = try #require(store.task(Self.task1))
        let path = Self.employee + "commands"
        transport.then("POST", path, 200, Self.committed(1, revision: 7))
        transport.then("POST", path, 200, Self.committed(2, revision: 8))
        transport.hold("POST", path)
        store.toggle(task.checklist[0], in: task)
        store.toggle(task.checklist[1], in: task)
        #expect(store.checkedCount(task) == 2 && store.allChecked(task), "Both boxes show before any answer")
        #expect(store.saving.contains(Self.task1))
        transport.release("POST", path)
        await settle(store)
        let bodies = commands(transport)
        #expect(bodies.count == 2)
        #expect(Set(bodies[0].keys) == ["kind", "operationId", "authority", "taskId", "expectedRevision", "itemId", "checked"])
        #expect(bodies[0]["kind"] as? String == "CHECK_ITEM" && bodies[0]["checked"] as? Bool == true && bodies[0]["authority"] as? String == Self.authority)
        #expect(bodies.map { $0["expectedRevision"] as? Int } == [1, 7])
        #expect(bodies.map { $0["itemId"] as? String } == [Self.item1, Self.item2])
        #expect(store.task(Self.task1)?.revision == 8 && store.task(Self.task1)?.status == .inProgress && store.pending.isEmpty)

        // Done sends COMPLETE with the latest revision. Its answer is unreadable, so it's looked up by its ID, once.
        transport.on("POST", path, 200, "{}")
        transport.on("GET", Self.employee + "operations/" + Self.opText(3), 200, Self.committed(3, revision: 9))
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task(revision: 9, checked: [Self.item1, Self.item2], status: "COMPLETED")]))
        #expect(await store.complete(Self.task1))
        let last = try #require(commands(transport).last)
        #expect(last["kind"] as? String == "COMPLETE" && last["expectedRevision"] as? Int == 8 && Set(last.keys) == ["kind", "operationId", "authority", "taskId", "expectedRevision"])
        #expect(commands(transport).count == 3, "Looked up, not sent again")
        #expect(store.task(Self.task1)?.isDone == true)
    }

    @Test func aTapUndoneBeforeItLeavesSendsNothing() async throws {
        let (app, transport) = signedIn()
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task()]))
        let store = employeeStore(app)
        await store.load()
        let task = try #require(store.task(Self.task1))
        let path = Self.employee + "commands"
        store.toggle(task.checklist[0], in: task)
        store.toggle(task.checklist[0], in: task)
        #expect(!store.isChecked(task.checklist[0], in: task))
        await settle(store)
        #expect(transport.calls(path).isEmpty, "Checked and unchecked again: the server already has it unchecked")
        // Once the first is on its way, the second goes after it.
        transport.then("POST", path, 200, Self.committed(1, revision: 2))
        transport.then("POST", path, 200, Self.committed(2, revision: 3))
        transport.hold("POST", path)
        store.toggle(task.checklist[0], in: task)
        for _ in 0..<200 where transport.calls(path).isEmpty { try? await Task.sleep(for: .milliseconds(5)) }
        store.toggle(task.checklist[0], in: try #require(store.task(Self.task1)))
        transport.release("POST", path)
        await settle(store)
        #expect(commands(transport).map { $0["checked"] as? Bool } == [true, false])
        #expect(commands(transport).map { $0["expectedRevision"] as? Int } == [1, 2])
        #expect(store.task(Self.task1)?.checkedItemIds == [] && store.task(Self.task1)?.status == .open && store.pending.isEmpty)
    }

    @Test func aConflictReadsAgainAndAnUnconfirmedWriteIsLookedUpNotResent() async throws {
        let (app, transport) = signedIn()
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task()]))
        let store = employeeStore(app)
        await store.load()
        let task = try #require(store.task(Self.task1))
        transport.on("POST", Self.employee + "commands", 409, #"{"status":"conflict","reason":"state_changed"}"#)
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task(revision: 3, checked: [Self.item2])]))
        store.toggle(task.checklist[0], in: task)
        await settle(store)
        #expect(store.problems[Self.task1] == .changed && store.pending.isEmpty)
        #expect(store.task(Self.task1)?.revision == 3 && store.task(Self.task1)?.checkedItemIds == [Self.item2])
        // An unknown answer: one lookup by the same ID, no second write, and the screen reads the server again.
        transport.on("POST", Self.employee + "commands", 503, #"{"status":"outcome_unknown","operationId":"\#(Self.opText(2))"}"#)
        transport.on("GET", Self.employee + "operations/" + Self.opText(2), 503, #"{"status":"outcome_unknown","operationId":"\#(Self.opText(2))"}"#)
        store.toggle(task.checklist[0], in: try #require(store.task(Self.task1)))
        await settle(store)
        #expect(commands(transport).count == 2)
        #expect(transport.calls(Self.employee + "operations/" + Self.opText(2)).count == 1)
        #expect(store.problems[Self.task1] == .unconfirmed && store.pending.isEmpty)
    }

    @Test func aReceiptForAnotherTaskIsNotTrustedAndOfflineLeavesTheBoxAsItWas() async throws {
        let (app, transport) = signedIn()
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task()]))
        let store = employeeStore(app)
        await store.load()
        let task = try #require(store.task(Self.task1))
        let command = StaffTaskCommand(operationId: Self.op(1), authority: Self.authority,
                                       action: .check(taskId: Self.task1, revision: 1, itemId: Self.item1, checked: true))
        let wrong = Self.committed(1, task: "99999999-9999-4999-8999-999999999999", revision: 2)
        #expect(try APIClient.staffTaskOutcome(status: 200, data: Data(wrong.utf8), command: command) == .unknown)
        let otherOperation = Self.committed(5, revision: 2)
        #expect(try APIClient.staffTaskOutcome(status: 200, data: Data(otherOperation.utf8), command: command) == .unknown)
        guard case .committed(let receipt) = try APIClient.staffTaskOutcome(status: 200, data: Data(Self.committed(1, revision: 2).utf8), command: command) else {
            Issue.record("not committed"); return
        }
        #expect(receipt.revision == 2 && receipt.taskId == Self.task1)
        transport.offline = true
        store.toggle(task.checklist[0], in: task)
        await settle(store)
        #expect(store.problems[Self.task1] == .offline)
        #expect(!store.isChecked(task.checklist[0], in: try #require(store.task(Self.task1))))
        #expect(await store.complete(Self.task1) == false, "Done needs every item checked")
    }

    @Test func refusalsClearWhatWasShownAndAServerWithoutChecklistsShowsNothing() async {
        let (app, transport) = signedIn()
        let store = employeeStore(app)
        await store.load()
        #expect(store.unsupported && store.tasks.isEmpty)
        transport.on("GET", Self.employee + "today", 200, Self.page([Self.task()]))
        await store.load()
        #expect(store.tasks.count == 1 && !store.unsupported)
        transport.on("GET", Self.employee + "today", 403, #"{"state":"blocked","reason":"tasks_unavailable"}"#)
        await store.load()
        #expect(store.today.error == .denied && store.tasks.isEmpty)
    }

    @Test func createSendsTheExactDraftThenAddsDaysUntilNoneAreLeft() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.context)
        transport.on("POST", Self.owner + "context", 200, Self.contextPage2)
        transport.on("POST", Self.owner + "query", 200, Self.page([]))
        let store = OwnerChecklistsStore(app: app)
        var n = 0
        store.makeID = { n += 1; return Self.op(n) }
        await store.load(date: "2026-12-08")
        #expect(store.context.value?.employees.map(\.id) == ["ANA", "BEN"])
        #expect(store.context.value?.employees.last?.works(at: "loc-1") == true)
        let page = try #require(transport.calls(Self.owner + "context").last).json
        #expect(Set(page.keys) == ["employeeCursor", "locationCursor"] && page["employeeCursor"] as? String == "ANA" && page["locationCursor"] is NSNull)
        let query = try #require(transport.calls(Self.owner + "query").first).json
        #expect(Set(query.keys) == ["fromDate", "toDate", "view", "locationId"] && query["view"] as? String == "TEAM")
        #expect(query["locationId"] is NSNull && query["fromDate"] as? String == "2026-12-08")

        let draft = ChecklistDraft(title: "Opening", locationId: "loc-1", assigneeId: "BEN",
                                   checklist: [ChecklistItem(label: "Lights on"), ChecklistItem(label: "Count the drawer")],
                                   schedule: ChecklistSchedule(frequency: .weekly, startDate: "2026-12-08", weekdays: [5, 1], dueTime: "09:00"))
        // IDs: 1 the checklist, 2 its creation, 3 and 4 the two rounds of days.
        let templateId = Self.opText(1)
        let path = Self.owner + "commands"
        transport.then("POST", path, 200, Self.committed(2, template: templateId, task: nil, revision: 1))
        transport.then("POST", path, 200, Self.committed(3, template: templateId, task: nil, revision: 2, more: true))
        transport.then("POST", path, 200, Self.committed(4, template: templateId, task: nil, revision: 3, more: false))
        #expect(await store.create(draft).problem == nil)
        let sent = commands(transport, owner: true)
        #expect(sent.map { $0["kind"] as? String } == ["CREATE_TEMPLATE", "SYNC_TEMPLATE", "SYNC_TEMPLATE"])
        #expect(Set(sent[0].keys) == ["kind", "operationId", "authority", "templateId", "draft"] && sent[0]["templateId"] as? String == templateId)
        let body = try #require(sent[0]["draft"] as? [String: Any])
        #expect(Set(body.keys) == ["title", "description", "locationId", "assigneeId", "checklist", "schedule", "reminderMinutesBefore"])
        #expect(body["reminderMinutesBefore"] is NSNull)
        let schedule = try #require(body["schedule"] as? [String: Any])
        #expect(schedule["endDate"] is NSNull && schedule["weekdays"] as? [Int] == [1, 5] && schedule["frequency"] as? String == "WEEKLY")
        #expect(sent[1]["expectedRevision"] as? Int == 1 && sent[2]["expectedRevision"] as? Int == 2 && sent[1]["templateId"] as? String == templateId)
        #expect(store.writing == nil && store.addingDays == 0)
    }

    @Test func anUnconfirmedCreateKeepsItsIdsForTheNextTap() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.context)
        transport.on("POST", Self.owner + "context", 200, Self.contextPage2)
        transport.on("POST", Self.owner + "query", 200, Self.page([]))
        let store = OwnerChecklistsStore(app: app)
        var n = 0
        store.makeID = { n += 1; return Self.op(n) }
        await store.load(date: "2026-12-08")
        let draft = ChecklistDraft(title: "Closing", locationId: "loc-1", assigneeId: "ANA", checklist: [ChecklistItem(label: "Lock up")],
                                   schedule: ChecklistSchedule(frequency: .once, startDate: "2026-12-09", dueTime: "22:00"))
        let path = Self.owner + "commands"
        transport.on("POST", path, 503, #"{"status":"outcome_unknown","operationId":"\#(Self.opText(2))"}"#)
        transport.on("GET", Self.owner + "operations/" + Self.opText(2), 503, #"{"status":"outcome_unknown","operationId":"\#(Self.opText(2))"}"#)
        #expect(await store.create(draft).problem == .unconfirmed)
        transport.on("POST", path, 409, #"{"status":"conflict","reason":"state_changed"}"#)
        #expect(await store.create(draft).problem == .changed)
        let sent = commands(transport, owner: true)
        #expect(sent.count == 2 && sent[0]["operationId"] as? String == sent[1]["operationId"] as? String)
        #expect(sent[0]["templateId"] as? String == sent[1]["templateId"] as? String)
        // A change starts over: the next tap gets new IDs.
        transport.on("POST", path, 403, #"{"status":"blocked","reason":"access_denied"}"#)
        #expect(await store.create(draft).problem == .denied)
        #expect(commands(transport, owner: true).last?["operationId"] as? String != sent[0]["operationId"] as? String)
    }

    /// The checklist was made but adding its days failed: Create again adds the days, never a second checklist
    /// (independent review, Dec 9, 2026).
    @Test func createAgainAfterTheDaysFailedAddsTheDaysOnly() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.context)
        transport.on("POST", Self.owner + "context", 200, Self.contextPage2)
        transport.on("POST", Self.owner + "query", 200, Self.page([]))
        let store = OwnerChecklistsStore(app: app)
        var n = 0
        store.makeID = { n += 1; return Self.op(n) }
        await store.load(date: "2026-12-08")
        let draft = ChecklistDraft(title: "Opening", locationId: "loc-1", assigneeId: "BEN", checklist: [ChecklistItem(label: "Lights on")],
                                   schedule: ChecklistSchedule(frequency: .daily, startDate: "2026-12-08", dueTime: "09:00"))
        // IDs: 1 the checklist, 2 its creation, 3 the first round of days (refused), 4 the round on the next tap.
        let templateId = Self.opText(1)
        let path = Self.owner + "commands"
        transport.then("POST", path, 200, Self.committed(2, template: templateId, task: nil, revision: 1))
        transport.then("POST", path, 409, #"{"status":"conflict","reason":"state_changed"}"#)
        #expect(await store.create(draft).problem == .changed)
        transport.then("POST", path, 200, Self.committed(4, template: templateId, task: nil, revision: 2, more: false))
        #expect(await store.create(draft).problem == nil)
        let sent = commands(transport, owner: true)
        #expect(sent.map { $0["kind"] as? String } == ["CREATE_TEMPLATE", "SYNC_TEMPLATE", "SYNC_TEMPLATE"])
        #expect(sent[2]["templateId"] as? String == templateId && sent[2]["expectedRevision"] as? Int == 1)
        // Done: the next Create, even of the same draft, is a new checklist.
        transport.then("POST", path, 403, #"{"status":"blocked","reason":"access_denied"}"#)
        _ = await store.create(draft)
        #expect(commands(transport, owner: true).last?["kind"] as? String == "CREATE_TEMPLATE")
        #expect(commands(transport, owner: true).last?["templateId"] as? String != templateId)
    }

    /// Stop, then the list page reloading at the same time: the read that started first and answers last must not put
    /// the stopped checklist back (Owner Phase 2 test 18, Dec 9, 2026).
    @Test func anOlderReadAnsweringLastDoesNotWin() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.context)
        transport.on("POST", Self.owner + "context", 200, Self.contextPage2)
        transport.then("POST", Self.owner + "query", 200, Self.page([], templates: [Self.templateJSON(nextDate: "2027-02-01")]))
        transport.on("POST", Self.owner + "query", 200, Self.page([]))
        let store = OwnerChecklistsStore(app: app)
        transport.holdNext("POST", Self.owner + "query")
        let older = Task { await store.load(date: "2026-12-08") }
        while transport.calls(Self.owner + "query").isEmpty { try await Task.sleep(for: .milliseconds(5)) }
        await store.load(date: "2026-12-08")
        #expect(store.templates.isEmpty)
        transport.releaseHeld("POST", Self.owner + "query")
        await older.value
        #expect(store.templates.isEmpty, "The newer read stands")
    }

    @Test func templatesThatRepeatPastTheirDaysAreToppedUp() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.context)
        transport.on("POST", Self.owner + "context", 200, Self.contextPage2)
        let other = "44444444-4444-4444-8444-444444444444"
        transport.then("POST", Self.owner + "query", 200, Self.page([], templates: [Self.templateJSON(nextDate: "2026-12-20")], nextTemplate: Self.template1))
        transport.on("POST", Self.owner + "query", 200, Self.page([], templates: [Self.templateJSON(id: other, nextDate: "2027-02-01")]))
        let store = OwnerChecklistsStore(app: app)
        var n = 0
        store.makeID = { n += 1; return Self.op(n) }
        await store.load(date: "2026-12-08")
        #expect(store.templates.count == 2)
        let second = try #require(transport.calls(Self.owner + "query").last).json
        #expect(second["templateCursor"] as? String == Self.template1 && second["taskCursor"] == nil, "A finished stream isn't asked for again")
        let due = store.templatesNeedingDays(today: "2026-12-08")
        #expect(due.map(\.id) == [Self.template1])
        transport.then("POST", Self.owner + "commands", 200, Self.committed(1, task: nil, revision: 5, more: false))
        #expect(await store.addDays(due).problem == nil)
        let sync = try #require(commands(transport, owner: true).first)
        #expect(sync["kind"] as? String == "SYNC_TEMPLATE" && sync["expectedRevision"] as? Int == 4)
    }

    @Test func revisionUsesExistingTemplateAndRetainsOperationAcrossUnconfirmedRetry() async throws {
        let (app, transport) = signedIn(role: .owner)
        transport.on("GET", Self.owner + "context", 200, Self.contextPage2)
        transport.on("POST", Self.owner + "query", 200, Self.page([], templates: [Self.templateJSON(nextDate: "2027-01-08")]))
        let store = OwnerChecklistsStore(app: app)
        store.makeID = { Self.op(1) }
        await store.load(date: "2026-12-08")
        let template = try #require(store.templates.first)
        var draft = template.draft; draft.title = "Closing revised"
        transport.on("POST", Self.owner + "commands", 200, "{}")
        transport.on("GET", Self.owner + "operations/" + Self.opText(1), 200, "{}")
        #expect(await store.revise(template, draft: draft).problem == .unconfirmed)
        transport.on("POST", Self.owner + "commands", 200, Self.committed(1, task: nil, revision: 5))
        #expect(await store.revise(template, draft: draft).problem == nil)
        let sent = commands(transport, owner: true)
        #expect(sent.count == 2)
        #expect(sent[0]["kind"] as? String == "REVISE_TEMPLATE")
        #expect(sent[0]["templateId"] as? String == template.id)
        #expect(sent[0]["expectedRevision"] as? Int == 4)
        #expect(sent[0]["operationId"] as? String == sent[1]["operationId"] as? String)
        #expect((sent[0]["draft"] as? [String: Any])?["title"] as? String == "Closing revised")
    }

    @Test func draftsFollowTheServersTextRules() {
        #expect(ChecklistDraft.clean("  Count\tthe\n drawer \u{202E} ") == "Count the drawer")
        #expect(ChecklistDraft.clean(" Line one \n\n line two ", multiline: true) == "Line one\n\nline two")
        let schedule = ChecklistSchedule(frequency: .weekly, startDate: "2026-12-08", dueTime: "09:00")
        let draft = ChecklistDraft(title: String(repeating: "a", count: 121), locationId: "", assigneeId: "ANA", checklist: [], schedule: schedule)
        #expect(draft.problems == [.title, .place, .items, .weekdays])
        let template = ChecklistTemplate(id: "t", draft: draft, nextDate: "2026-12-30")
        #expect(template.needsDays(today: "2026-12-08") && !template.needsDays(today: "2026-11-01"))
        #expect(OwnerChecklistsStore.today(in: "America/Puerto_Rico", now: ISO8601DateFormatter().date(from: "2026-12-09T03:30:00Z")!) == "2026-12-08")
    }
}

extension Result where Success == Void, Failure == ChecklistProblem {
    var problem: ChecklistProblem? { if case .failure(let p) = self { p } else { nil } }
}
