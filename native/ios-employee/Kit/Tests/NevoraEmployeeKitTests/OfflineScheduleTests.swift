import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The schedule that opens with no signal: only the Employee's own published weeks (this one and next), only for the
/// person and workplace that saved it, gone at every sign-out, and never for an Owner.
@MainActor
struct OfflineScheduleTests {
    let origin = BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!

    func week(_ start: String, current: String = "2026-12-07", state: String = "published") throws -> ScheduleWeek {
        let json = Fixtures.week(start, current: current).replacingOccurrences(of: #""state":"published""#, with: #""state":"\#(state)""#)
        return try JSONDecoder.nevora.decode(ScheduleWeek.self, from: Data(json.utf8))
    }

    func make(_ store: OfflineScheduleStore, role: EmployeeRole? = .employee, transport: StubTransport = StubTransport()) -> (AppModel, StubTransport, MemoryTokenStore) {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E", role: role))
        let client = APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "t")
        return (AppModel(client: client, offlineSchedule: store), transport, tokens)
    }

    @Test func keepsOnlyPublishedWeeksFromThisWeekThroughNext() throws {
        let store = MemoryOfflineScheduleStore()
        for start in ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"] {
            store.keep(try week(start), employeeId: "AUDIT-E", workplace: nil)
        }
        store.keep(try week("2026-12-14", state: "draft"), employeeId: "AUDIT-E", workplace: nil)
        let saved = try #require(store.read(for: "AUDIT-E", workplace: nil))
        #expect(saved.weeks.map(\.weekStart) == ["2026-12-07", "2026-12-14"], "Last week, a draft and the week after next aren't kept")
        #expect(saved.weeks[1].isPublished, "A draft never replaces the published week")
    }

    @Test func aNewWeekDropsTheOneThatPassed() throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        store.keep(try week("2026-12-14"), employeeId: "AUDIT-E", workplace: nil)
        store.keep(try week("2026-12-21", current: "2026-12-14"), employeeId: "AUDIT-E", workplace: nil)
        #expect(store.read()?.weeks.map(\.weekStart) == ["2026-12-14", "2026-12-21"])
    }

    @Test func showsOnlyWeeksThatHaventEnded() throws {
        let saved = OfflineSchedule(employeeId: "AUDIT-E", workplace: nil, savedAt: .now, weeks: [try week("2026-12-07"), try week("2026-12-14")])
        #expect(saved.weeks(from: "2026-12-13").map(\.weekStart) == ["2026-12-07", "2026-12-14"], "Sunday is still in the week")
        #expect(saved.weeks(from: "2026-12-14").map(\.weekStart) == ["2026-12-14"])
        #expect(saved.weeks(from: "2026-12-21").isEmpty)
    }

    @Test func belongsToOnePersonAtOneWorkplace() throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: "https://a.example.invalid")
        #expect(store.read(for: "OTHER", workplace: "https://a.example.invalid") == nil)
        #expect(store.read(for: "AUDIT-E", workplace: "https://b.example.invalid") == nil)
        #expect(store.read(for: "AUDIT-E", workplace: nil) == nil)
        store.keep(try week("2026-12-14"), employeeId: "OTHER", workplace: "https://a.example.invalid")
        #expect(store.read()?.employeeId == "OTHER")
        #expect(store.read()?.weeks.map(\.weekStart) == ["2026-12-14"], "Someone else's weeks are never mixed in")
    }

    @Test func aScheduleLoadKeepsItAndNoSignalShowsIt() async throws {
        let store = MemoryOfflineScheduleStore()
        let (app, transport, _) = make(store)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 200, Fixtures.week("2026-12-07"))
        for start in ["2026-11-30", "2026-12-14"] {
            transport.on("GET", "/api/mobile/v1/employee/schedule/\(start)", 200, Fixtures.week(start))
        }
        await app.launch()
        let schedule = ScheduleStore(app: app)
        await schedule.start()
        try await Task.sleep(for: .milliseconds(150))
        #expect(store.read()?.weeks.map(\.weekStart) == ["2026-12-07", "2026-12-14"])
        #expect(app.savedSchedule == nil, "Nothing saved shows while NEVORA answers")

        // The next launch, with no signal.
        let offline = StubTransport(); offline.offline = true
        let (again, _, tokens) = make(store, transport: offline)
        await again.launch()
        #expect(again.phase == .unreachable)
        #expect(again.savedSchedule?.weeks.count == 2)
        #expect(again.shownId == "AUDIT-E", "The Face ID cover and the app-switcher cover follow it")
        #expect(tokens.read() != nil, "Still signed in")

        // Back online: the saved copy steps aside for the real schedule.
        offline.offline = false
        offline.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await again.confirm()
        #expect(again.me != nil)
        #expect(again.savedSchedule == nil)
        #expect(store.read() != nil, "Kept for the next outage")
    }

    @Test func signingOutDeletesIt() async throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        let (app, transport, _) = make(store)
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        transport.on("POST", "/api/mobile/v1/auth/sign-out", 200, #"{"apiVersion":1,"state":"signed_out"}"#)
        await app.launch()
        await app.signOut()
        #expect(store.read() == nil)
    }

    @Test func anEndedSessionDeletesIt() async throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        let (app, transport, _) = make(store)
        transport.on("GET", "/api/mobile/v1/employee/me", 401, Fixtures.ended)
        await app.launch()
        #expect(app.phase == .signedOut(.sessionEnded))
        #expect(store.read() == nil)
    }

    @Test func signingOutWithNoSignalStillDeletesIt() async throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        let transport = StubTransport(); transport.offline = true
        let (app, _, _) = make(store, transport: transport)
        await app.launch()
        #expect(app.savedSchedule != nil)
        await app.signOut()
        #expect(store.read() == nil)
        #expect(app.savedSchedule == nil)
        #expect(app.shownId == nil)
    }

    @Test func anOwnerNeverGetsOne() async throws {
        let store = MemoryOfflineScheduleStore()
        store.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        let transport = StubTransport(); transport.offline = true
        let (app, _, _) = make(store, role: .owner, transport: transport)
        await app.launch()
        #expect(app.phase == .unreachable)
        #expect(app.savedSchedule == nil)
        #expect(app.shownId == nil)
    }

    @Test func theFileIsNotBackedUpAndClearsCompletely() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("offline-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: folder) }
        let file = FileOfflineScheduleStore(url: folder.appendingPathComponent("offline-schedule-v1.json"))
        file.keep(try week("2026-12-07"), employeeId: "AUDIT-E", workplace: nil)
        #expect(file.read(for: "AUDIT-E", workplace: nil)?.weeks.count == 1)
        let values = try file.url.resourceValues(forKeys: [.isExcludedFromBackupKey])
        #expect(values.isExcludedFromBackup == true)
        let text = try String(contentsOf: file.url, encoding: .utf8)
        #expect(!text.contains(Fixtures.token), "No session token in the file")
        file.clear()
        #expect(!FileManager.default.fileExists(atPath: file.url.path))
        #expect(file.read() == nil)
    }

    @Test func aNewerFormatIsIgnored() throws {
        let saved = OfflineSchedule(employeeId: "AUDIT-E", workplace: nil, savedAt: .now, weeks: [try week("2026-12-07")])
        var json = try JSONSerialization.jsonObject(with: OfflineScheduleCoding.encode(saved)) as! [String: Any]
        json["version"] = OfflineSchedule.currentVersion + 1
        #expect(OfflineScheduleCoding.decode(try JSONSerialization.data(withJSONObject: json)) == nil)
        #expect(OfflineScheduleCoding.decode(Data("not json".utf8)) == nil)
    }
}
