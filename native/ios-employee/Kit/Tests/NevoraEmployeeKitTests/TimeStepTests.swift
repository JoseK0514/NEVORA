import XCTest
@testable import NevoraEmployeeKit

/// The time stepper reaches any minute (Ask to change these times at accessibility text sizes).
final class TimeStepTests: XCTestCase {
    private let zone = TimeZone(identifier: "America/Puerto_Rico")!
    private func at(_ hour: Int, _ minute: Int, day: Int = 11) -> Date {
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = zone
        return calendar.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
    }
    private var shift: ClosedRange<Date> { at(0, 0)...at(23, 59, day: 12) }

    func testTapsReachFourFortySeven() {
        var time = at(16, 30)
        for _ in 0..<17 { time = TimeStep.next(time, direction: 1, in: shift)! }
        XCTAssertEqual(time, at(16, 47), "17 taps on Later from 4:30 PM land on 4:47 PM")
        time = TimeStep.next(time, direction: -1, in: shift)!
        XCTAssertEqual(time, at(16, 46), "Earlier moves back one minute")
    }

    func testHoldingSpeedsUpAfterASecond() {
        XCTAssertEqual(TimeStep.next(at(16, 30), direction: 1, in: shift, heldFor: 0.5), at(16, 31), "Under a second: 1 minute")
        XCTAssertEqual(TimeStep.next(at(16, 30), direction: 1, in: shift, heldFor: 1.2), at(16, 35), "After a second: 5 minutes")
        XCTAssertEqual(TimeStep.next(at(16, 30), direction: -1, in: shift, heldFor: 3), at(16, 25))
    }

    func testStopsOnTheRangeEdge() {
        let range = at(8, 0)...at(16, 32)
        XCTAssertEqual(TimeStep.next(at(16, 30), direction: 1, in: range, heldFor: 2), at(16, 32), "A 5-minute step stops on the edge")
        XCTAssertNil(TimeStep.next(at(16, 32), direction: 1, in: range), "No step past the edge")
        XCTAssertNil(TimeStep.next(at(8, 0), direction: -1, in: range))
        XCTAssertNil(TimeStep.next(at(12, 0), direction: 0, in: range))
    }

    func testDateOnlyMovesADay() {
        let range = at(0, 0, day: 1)...at(0, 0, day: 31)
        XCTAssertEqual(TimeStep.next(at(0, 0, day: 10), direction: 1, in: range, dateOnly: true, heldFor: 5), at(0, 0, day: 11))
    }
}
