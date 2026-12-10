import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct ScheduleTests {
    @Test func weekTotalsSkipApprovedCantWorkAndHandleOvernight() throws {
        let week = try JSONDecoder.nevora.decode(ScheduleWeek.self, from: Data(Fixtures.week("2026-12-07").utf8))
        #expect(week.shifts.count == 2)
        #expect(week.workedShifts.map(\.id) == ["s1"])
        #expect(week.totalMinutes == 8 * 60)
        #expect(week.shifts[1].minutes == 4 * 60)
    }

    @Test func calendarMathIsDSTSafe() {
        #expect(CalendarMath.addWeeks(1, to: "2026-03-02") == "2026-03-09")
        #expect(CalendarMath.addWeeks(-1, to: "2026-11-02") == "2026-10-26")
        #expect(CalendarMath.weekDates("2026-12-28").last == "2027-01-03")
    }

    @Test func pagerPrefetchesNeighboursAndKeepsCurrentWeek() async throws {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 200, Fixtures.week("2026-12-07"))
        for week in ["2026-11-30", "2026-12-14", "2026-12-21"] {
            transport.on("GET", "/api/mobile/v1/employee/schedule/\(week)", 200, Fixtures.week(week))
        }
        let neighbours = ["2026-11-30", "2026-12-14"]
        for week in neighbours { transport.hold("GET", "/api/mobile/v1/employee/schedule/\(week)") }
        defer { for week in neighbours { transport.release("GET", "/api/mobile/v1/employee/schedule/\(week)") } }
        let store = ScheduleStore(app: app)
        await store.start()
        #expect(store.selectedWeek == "2026-12-07")
        #expect(store.pages.first == "2026-11-09" && store.pages.count == 13)
        // start returns while neighbour replies are held; observe requests, then release them explicitly.
        try await waitForPrefetch { neighbours.allSatisfy { !transport.calls("/api/mobile/v1/employee/schedule/\($0)").isEmpty } }
        #expect(neighbours.allSatisfy { store.week($0).isLoading })
        for week in neighbours { transport.release("GET", "/api/mobile/v1/employee/schedule/\(week)") }
        try await waitForPrefetch { neighbours.allSatisfy { store.week($0).value != nil } }
        #expect(store.selectedWeek == "2026-12-07")
        #expect(store.week("2026-11-30").value != nil)
        #expect(store.week("2026-12-14").value != nil)
        await store.show("2026-12-14")
        try await waitForPrefetch { store.week("2026-12-21").value != nil }
        #expect(store.selectedWeek == "2026-12-14")
        #expect(store.week("2026-12-21").value?.weekStart == "2026-12-21")
    }

    /// Background prefetch has no fixed latency, especially with the entire suite running concurrently.
    /// The deadline bounds a broken prefetch; it is not a delay that assumes the work has completed.
    private func waitForPrefetch(_ completed: () -> Bool) async throws {
        let clock = ContinuousClock(), deadline = ContinuousClock.now.advanced(by: .seconds(5))
        while !completed(), clock.now < deadline { try await Task.sleep(for: .milliseconds(5)) }
        try #require(completed(), "Neighbour prefetch completed before the deadline")
    }

    @Test func sessionEndedDuringScheduleSignsOut() async {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.launch()
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 401, Fixtures.ended)
        let store = ScheduleStore(app: app)
        await store.start()
        #expect(app.phase == .signedOut(.sessionEnded))
        #expect(tokens.read() == nil)
    }

    @Test func confirmNamesTheShownRevisionAndRetriesWithOneOperationId() async throws {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 200, Fixtures.week("2026-12-07"))
        transport.on("GET", "/api/mobile/v1/employee/schedule/2026-12-07", 200, Fixtures.week("2026-12-07"))
        let store = ScheduleStore(app: app)
        await store.start()
        transport.on("POST", "/api/mobile/v1/employee/schedule/2026-12-07/confirm", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", "/api/mobile/v1/employee/schedule/2026-12-07/confirm", 200, #"{"apiVersion":1,"state":"done","id":"2026-12-07"}"#) }
        let result = await store.confirm("2026-12-07")
        #expect(result == .success(.done(id: "2026-12-07")))
        let posts = transport.calls.filter { $0.method == "POST" }
        #expect(posts.count >= 2)
        struct Sent: Decodable { let revision: String; let operationId: String }
        let sent = try posts.map { try JSONDecoder().decode(Sent.self, from: $0.body!) }
        #expect(Set(sent.map(\.operationId)).count == 1)
        #expect(sent.allSatisfy { $0.revision == "rev-2026-12-07" })
    }

    /// A page the pager lays out off screen loads its week but never selects it: selecting would turn the pager to it.
    @Test func offScreenPageLoadsWithoutSelecting() async throws {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/schedule/current", 200, Fixtures.week("2026-12-07"))
        for week in ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"] {
            transport.on("GET", "/api/mobile/v1/employee/schedule/\(week)", 200, Fixtures.week(week))
        }
        let store = ScheduleStore(app: app)
        await store.start()
        await store.ensure("2026-12-21")
        #expect(store.selectedWeek == "2026-12-07")
        #expect(store.week("2026-12-21").value?.weekStart == "2026-12-21")
        let calls = transport.calls.count
        await store.ensure("2026-12-21")
        #expect(transport.calls.count == calls)
    }
}
