import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The Day grid's drag maths and layout (docs/native/phase-4-plan.md, decisions 3 and 4).
struct ShiftGridTests {
    let day = ShiftSpan(startTime: "09:00", endTime: "17:00")

    @Test func readsTheWebsTimesAndOvernightEnds() {
        #expect(day == ShiftSpan(start: 540, end: 1020))
        #expect(day.length == 480 && !day.endsNextDay)
        let night = ShiftSpan(startTime: "22:00", endTime: "06:00")
        #expect(night == ShiftSpan(start: 1320, end: 1800))
        #expect(night.endsNextDay && night.endTime == "06:00")
        #expect(ShiftSpan(startTime: "16:00", endTime: "00:00").endsNextDay)
        #expect(ShiftSpan(startTime: "07:00:00", endTime: "15:30:00") == ShiftSpan(start: 420, end: 930))
    }

    @Test func snapsToTheNearestStep() {
        #expect(ShiftSpan.snap(547) == 540)
        #expect(ShiftSpan.snap(548) == 555)
        #expect(ShiftSpan.snap(0) == 0)
        #expect(ShiftSpan.snap(-7) == 0)
        #expect(ShiftSpan.snap(-8) == -15)
    }

    @Test func movesKeepTheLengthAndLandOnTheStep() {
        let moved = day.dragged(.move, by: 50)
        #expect(moved == ShiftSpan(start: 585, end: 1065))
        #expect(moved.startTime == "09:45" && moved.endTime == "17:45")
        // An off-step start lands on the step once the finger moves.
        let odd = ShiftSpan(startTime: "09:07", endTime: "17:07")
        #expect(odd.dragged(.move, by: 9) == ShiftSpan(start: 555, end: 1035))
    }

    @Test func aTinyDragChangesNothing() {
        let odd = ShiftSpan(startTime: "09:07", endTime: "17:07")
        #expect(odd.dragged(.move, by: 7) == odd)
        #expect(odd.dragged(.start, by: -7) == odd)
        #expect(day.dragged(.end, by: 3) == day)
    }

    @Test func aMoveStaysOnItsDay() {
        #expect(day.dragged(.move, by: -900) == ShiftSpan(start: 0, end: 480))
        let late = day.dragged(.move, by: 1200)
        #expect(late.start == 1425 && late.length == 480 && late.endsNextDay)
        #expect(late.startTime == "23:45" && late.endTime == "07:45")
    }

    @Test func movesAcrossMidnight() {
        let moved = ShiftSpan(startTime: "20:00", endTime: "23:00").dragged(.move, by: 120)
        #expect(moved == ShiftSpan(start: 1320, end: 1500))
        #expect(moved.endsNextDay && moved.startTime == "22:00" && moved.endTime == "01:00")
        let back = ShiftSpan(startTime: "22:00", endTime: "02:00").dragged(.move, by: -240)
        #expect(back.startTime == "18:00" && back.endTime == "22:00" && !back.endsNextDay)
    }

    @Test func resizingKeepsTheMinimumLength() {
        #expect(day.dragged(.end, by: -600) == ShiftSpan(start: 540, end: 570))
        #expect(day.dragged(.start, by: 600) == ShiftSpan(start: 990, end: 1020))
        #expect(day.dragged(.start, by: -60) == ShiftSpan(start: 480, end: 1020))
        #expect(day.dragged(.end, by: 30) == ShiftSpan(start: 540, end: 1050))
    }

    @Test func resizingKeepsItUnderADay() {
        #expect(day.dragged(.end, by: 2000) == ShiftSpan(start: 540, end: 540 + ShiftSpan.maximum))
        let overnight = ShiftSpan(startTime: "22:00", endTime: "06:00")
        #expect(overnight.dragged(.end, by: 2000).length == ShiftSpan.maximum)
        // The start can't go before midnight of its own day.
        #expect(day.dragged(.start, by: -900) == ShiftSpan(start: 0, end: 1020))
    }

    @Test func resizingTheEndCrossesMidnight() {
        let late = ShiftSpan(startTime: "18:00", endTime: "23:00").dragged(.end, by: 90)
        #expect(late == ShiftSpan(start: 1080, end: 1470))
        #expect(late.endsNextDay && late.endTime == "00:30")
        // The start of an overnight shift stays on its day.
        let night = ShiftSpan(startTime: "22:00", endTime: "06:00").dragged(.start, by: 180)
        #expect(night.start == ShiftSpan.latestStart)
    }

    @Test func aShortShiftKeepsItsStartWhenItCantShrink() {
        let short = ShiftSpan(startTime: "09:00", endTime: "09:15")
        #expect(short.dragged(.start, by: 30) == short)
        #expect(short.dragged(.end, by: 15) == ShiftSpan(start: 540, end: 570))
        #expect(short.dragged(.end, by: -15) == short)
    }

    @Test func showsTheWorkingDayAndEveryShift() {
        #expect(DayGrid.hours(for: []) == 8...18)
        #expect(DayGrid.hours(for: [day]) == 8...18)
        #expect(DayGrid.hours(for: [ShiftSpan(startTime: "05:30", endTime: "13:00")]) == 4...18)
        #expect(DayGrid.hours(for: [ShiftSpan(startTime: "14:00", endTime: "22:30")]) == 8...24)
        #expect(DayGrid.hours(for: [ShiftSpan(startTime: "22:00", endTime: "06:00")]) == 8...31)
        #expect(DayGrid.hours(for: [ShiftSpan(startTime: "00:00", endTime: "23:45")]) == 0...25)
    }

    @Test func overlappingShiftsShareTheWidth() {
        let places = DayGrid.places([
            ("a", ShiftSpan(startTime: "07:00", endTime: "15:00")),
            ("b", ShiftSpan(startTime: "09:00", endTime: "17:00")),
            ("c", ShiftSpan(startTime: "15:00", endTime: "20:00")),
            ("d", ShiftSpan(startTime: "21:00", endTime: "23:00")),
        ])
        #expect(places["a"] == DayGrid.Place(column: 0, columns: 2))
        #expect(places["b"] == DayGrid.Place(column: 1, columns: 2))
        // c starts when a ends, so it reuses a's column; it overlaps b, so it's in the same group.
        #expect(places["c"] == DayGrid.Place(column: 0, columns: 2))
        #expect(places["d"] == DayGrid.Place(column: 0, columns: 1))
    }

    @Test func threeAtOnceTakeThreeColumns() {
        let places = DayGrid.places([
            ("x", ShiftSpan(startTime: "08:00", endTime: "12:00")),
            ("y", ShiftSpan(startTime: "08:00", endTime: "16:00")),
            ("z", ShiftSpan(startTime: "10:00", endTime: "11:00")),
        ])
        #expect(places["y"] == DayGrid.Place(column: 0, columns: 3))
        #expect(places["x"] == DayGrid.Place(column: 1, columns: 3))
        #expect(places["z"] == DayGrid.Place(column: 2, columns: 3))
    }
}
