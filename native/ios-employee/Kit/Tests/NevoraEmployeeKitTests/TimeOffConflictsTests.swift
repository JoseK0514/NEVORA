import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Shifts a time-off request lands on, from the Owner's weeks. Fictional people and places only.
@MainActor
struct TimeOffConflictsTests {
    static func request(_ start: String, _ end: String, from: String? = nil, to: String? = nil, name: String = "Luis Ortiz") throws -> OwnerTimeOff {
        let times = from.map { #""startTime":"\#($0)","endTime":"\#(to!)""# } ?? #""startTime":null,"endTime":null"#
        let json = #"{"id":"to-1","employeeName":"\#(name)","startDate":"\#(start)","endDate":"\#(end)",\#(times),"reason":null,"ptoMinutes":null,"ptoPolicyLabel":null,"createdAt":"2026-12-04T14:00:00.000Z"}"#
        return try JSONDecoder().decode(OwnerTimeOff.self, from: Data(json.utf8))
    }

    static func shift(_ id: String, employee: String = "2", name: String = "Luis Ortiz", date: String, start: String = "07:00", end: String = "15:00", calledOut: Bool = false) -> String {
        #"{"id":"\#(id)","version":"v","employeeId":"\#(employee)","employeeName":"\#(name)","locationId":"loc-1","date":"\#(date)","startTime":"\#(start)","endTime":"\#(end)","positionId":null,"positionName":null,"notes":null,"isLead":false,"calledOut":\#(calledOut),"state":"published"}"#
    }

    static func week(_ monday: String, shifts: [String], people: [(String, String)] = [("2", "Luis Ortiz"), ("3", "Pedro Santiago")]) async -> OwnerWeek {
        let (store, transport) = OwnerScheduleTests().signedIn()
        let list = people.map { #"{"id":"\#($0.0)","name":"\#($0.1)","minutes":0,"locationIds":["loc-1"],"positionIds":[]}"# }.joined(separator: ",")
        let body = #"{"apiVersion":1,"state":"ready","weekStart":"\#(monday)","currentWeekStart":"2026-12-07","today":"2026-12-08","timeZone":"America/Puerto_Rico","locations":[{"id":"loc-1","name":"Calle Loíza","shortName":"Loíza","status":"published"}],"positions":[],"people":[\#(list)],"shifts":[\#(shifts.joined(separator: ","))],"removed":[],"publish":{"draftLocations":0,"heldChanges":0,"needed":false}}"#
        transport.on("GET", "\(OwnerScheduleTests.base)/weeks/\(monday)", 200, body)
        await store.load(monday)
        return store.week(monday).value!
    }

    @Test func coversEachWeekOfTheRequest() throws {
        #expect(TimeOffConflicts.weeks(for: try Self.request("2026-12-12", "2026-12-15")) == ["2026-12-07", "2026-12-14"])
        #expect(TimeOffConflicts.weeks(for: try Self.request("2026-12-08", "2026-12-08")) == ["2026-12-07"])
        #expect(TimeOffConflicts.weeks(for: try Self.request("2026-12-07", "2027-03-01"), limit: 3).count == 3)
    }

    @Test func findsThePersonsShiftsOnTheDaysOff() async throws {
        let w1 = await Self.week("2026-12-07", shifts: [Self.shift("a", date: "2026-12-11"), Self.shift("b", date: "2026-12-13"),
                                                        Self.shift("c", employee: "3", name: "Pedro Santiago", date: "2026-12-12")])
        let w2 = await Self.week("2026-12-14", shifts: [Self.shift("d", date: "2026-12-14", start: "09:00"), Self.shift("e", date: "2026-12-16")])
        let found = TimeOffConflicts.shifts(for: try Self.request("2026-12-12", "2026-12-15"), in: [w1, w2])
        #expect(found?.map(\.id) == ["b", "d"])
    }

    @Test func leavesOutCalledOutShifts() async throws {
        let w = await Self.week("2026-12-07", shifts: [Self.shift("a", date: "2026-12-08", calledOut: true)])
        #expect(TimeOffConflicts.shifts(for: try Self.request("2026-12-08", "2026-12-08"), in: [w]) == [])
    }

    @Test func aPartDayCountsOnlyShiftsThatCrossIt() async throws {
        let w = await Self.week("2026-12-07", shifts: [Self.shift("morning", date: "2026-12-08", start: "07:00", end: "12:00"),
                                                       Self.shift("evening", date: "2026-12-08", start: "16:00", end: "22:00"),
                                                       Self.shift("night", date: "2026-12-08", start: "22:00", end: "06:00")])
        let afternoon = try Self.request("2026-12-08", "2026-12-08", from: "13:00", to: "17:00")
        #expect(TimeOffConflicts.shifts(for: afternoon, in: [w])?.map(\.id) == ["evening"])
        let lateNight = try Self.request("2026-12-08", "2026-12-08", from: "23:00", to: "23:59")
        #expect(TimeOffConflicts.shifts(for: lateNight, in: [w])?.map(\.id) == ["night"])
    }

    /// Codex inspection, Dec 10: a Sunday overnight shift runs into Monday's time off, and Monday starts a new week.
    @Test func anOvernightShiftFromTheDayBeforeCounts() async throws {
        let monday = try Self.request("2026-12-14", "2026-12-14")
        #expect(TimeOffConflicts.weeks(for: monday) == ["2026-12-07", "2026-12-14"])
        let before = await Self.week("2026-12-07", shifts: [Self.shift("night", date: "2026-12-13", start: "22:00", end: "06:00"),
                                                            Self.shift("day", date: "2026-12-13", start: "07:00", end: "15:00")])
        let w = await Self.week("2026-12-14", shifts: [])
        #expect(TimeOffConflicts.shifts(for: monday, in: [before, w])?.map(\.id) == ["night"])
        // Ending at midnight exactly doesn't touch the next day.
        let toMidnight = await Self.week("2026-12-07", shifts: [Self.shift("late", date: "2026-12-13", start: "16:00", end: "00:00")])
        #expect(TimeOffConflicts.shifts(for: monday, in: [toMidnight, w]) == [])
    }

    /// Codex inspection, Dec 10: a request longer than the check never reads as clear.
    @Test func aRequestLongerThanTheCheckIsNotClear() async throws {
        let long = try Self.request("2026-12-07", "2027-01-31")
        #expect(!TimeOffConflicts.fitsCheck(long))
        #expect(TimeOffConflicts.fitsCheck(try Self.request("2026-12-07", "2026-12-20")))
        var weeks: [OwnerWeek] = []
        for monday in TimeOffConflicts.weeks(for: long) { weeks.append(await Self.week(monday, shifts: [])) }
        #expect(TimeOffConflicts.shifts(for: long, in: weeks) == [])
        #expect(!TimeOffConflicts.covered(long, by: weeks))
        #expect(!OutsideApproval.timeOffClear(long, weeks: weeks))
    }

    @Test func aSharedNameIsNotGuessed() async throws {
        let w = await Self.week("2026-12-07", shifts: [Self.shift("a", date: "2026-12-08"), Self.shift("b", employee: "9", date: "2026-12-08")],
                                people: [("2", "Luis Ortiz"), ("9", "Luis Ortiz")])
        #expect(TimeOffConflicts.shifts(for: try Self.request("2026-12-08", "2026-12-08"), in: [w]) == nil)
    }

    @Test func noShiftsMeansAnEmptyList() async throws {
        let w = await Self.week("2026-12-07", shifts: [], people: [])
        #expect(TimeOffConflicts.shifts(for: try Self.request("2026-12-08", "2026-12-08"), in: [w]) == [])
    }
}
