import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct HomeShiftTests {
    static let shift = #"{"id":"s9","date":"2026-12-07","startTime":"22:00","endTime":"06:00","locationId":"loc-1","locationName":"Calle Loíza","locationAddress":"Calle Loíza 1900, San Juan","positionName":"Barista","designatedLead":false,"startAt":"2026-12-08T02:00:00.000Z","endAt":"2026-12-08T10:00:00.000Z","weekStart":"2026-12-07"}"#
    static func home(_ next: String = shift, attention: String = "[]") -> String {
        #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","timeZone":"America/Puerto_Rico","publicationState":"complete","unpublishedLocations":[],"currentShift":null,"nextShift":\#(next),"allSet":false,"attention":\#(attention)}"#
    }

    func signedIn(_ transport: StubTransport) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E"))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        await app.confirm()
        return app
    }

    @Test func countdownRoundsUpAndStopsAtTheStartAndADayOut() {
        let start = Date(timeIntervalSince1970: 100_000)
        let left = { (seconds: TimeInterval) in Countdown.until(start, from: start.addingTimeInterval(-seconds)).map { [$0.hours, $0.minutes] } }
        #expect(left(2 * 3600 + 15 * 60) == [2, 15])
        #expect(left(2 * 3600 + 14 * 60 + 1) == [2, 15])
        #expect(left(30) == [0, 1])
        #expect(Countdown.until(start, from: start) == nil)
        #expect(Countdown.until(start, from: start.addingTimeInterval(60)) == nil)
        #expect(Countdown.until(start, from: start.addingTimeInterval(-24 * 3600)) == nil)
    }

    @Test func aShiftsTimesComeFromTheServerOrTheCompanysTimeZone() throws {
        let decoded = try JSONDecoder.nevora.decode(Shift.self, from: Data(Self.shift.utf8))
        let exact = try #require(decoded.interval(timeZone: "America/Puerto_Rico"))
        #expect(exact.start == ISO8601DateFormatter().date(from: "2026-12-08T02:00:00Z"))
        #expect(exact.duration == 8 * 3600)
        // From the schedule, which has no instants: 10 PM in Puerto Rico (UTC-4) and over midnight.
        let wall = Shift(id: "s", date: "2026-12-07", startTime: "22:00", endTime: "06:00", locationId: "l", locationName: "L")
        let read = try #require(wall.interval(timeZone: "America/Puerto_Rico"))
        #expect(read.start == ISO8601DateFormatter().date(from: "2026-12-08T02:00:00Z"))
        #expect(read.duration == 8 * 3600)
        #expect(wall.interval(timeZone: "Not/AZone") == nil)
    }

    @Test func homeLoadsCoworkersForTheShiftItShows() async throws {
        let transport = StubTransport()
        let app = await signedIn(transport)
        transport.on("GET", "/api/mobile/v1/employee/home", 200, Self.home())
        transport.on("GET", "/api/mobile/v1/employee/shifts/s9/coworkers", 200,
                     #"{"apiVersion":1,"state":"ready","coworkers":[{"name":"Sofía M.","startTime":"22:00","endTime":"04:00","positionName":"Barista"}],"more":false}"#)
        let store = HomeStore(app: app)
        await store.load()
        #expect(store.coworkersShift == "s9")
        #expect(store.coworkers.value?.coworkers.map(\.name) == ["Sofía M."])
        #expect(store.shownShift?.locationAddress == "Calle Loíza 1900, San Juan")
    }

    @Test func coworkersFailingLeavesHomeAndTheSessionAlone() async {
        let transport = StubTransport()
        let app = await signedIn(transport)
        transport.on("GET", "/api/mobile/v1/employee/home", 200, Self.home())
        transport.on("GET", "/api/mobile/v1/employee/shifts/s9/coworkers", 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        let store = HomeStore(app: app)
        await store.load()
        #expect(store.home.value != nil)
        #expect(store.coworkers.error == .unavailable)
        #expect(app.me != nil)
    }

    @Test func noShiftMeansNoCoworkerRead() async {
        let transport = StubTransport()
        let app = await signedIn(transport)
        transport.on("GET", "/api/mobile/v1/employee/home", 200, Self.home("null"))
        let store = HomeStore(app: app)
        await store.load()
        #expect(store.coworkers == .idle)
        #expect(store.coworkersShift == nil)
        #expect(!transport.calls.contains { $0.path.hasSuffix("/coworkers") == true })
    }

    @Test func scheduleAlertsCarryTheirPlaces() async throws {
        let transport = StubTransport()
        let app = await signedIn(transport)
        let alert = #"[{"kind":"schedule","id":"2026-12-07","label":"Schedule updated — review required","required":true,"actionable":true,"deadlineAt":null,"changedAt":"2026-12-06T12:00:00.000Z","locations":["Loíza","Plaza"]},{"kind":"time_off","id":"r1","label":"Time off approved","required":false,"actionable":false,"deadlineAt":null,"changedAt":"2026-12-06T12:00:00.000Z"}]"#
        transport.on("GET", "/api/mobile/v1/employee/home", 200, Self.home("null", attention: alert))
        let store = HomeStore(app: app)
        await store.load()
        #expect(store.home.value?.attention.map(\.locations) == [["Loíza", "Plaza"], nil])
    }
}
