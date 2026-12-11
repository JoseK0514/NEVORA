import Foundation
import Testing
@testable import NevoraEmployeeKit

@Suite struct HoursTests {
    @Test func weekStartIsMonday() {
        #expect(CalendarMath.weekStart(of: "2026-12-05") == "2026-11-30") // Saturday
        #expect(CalendarMath.weekStart(of: "2026-12-06") == "2026-11-30") // Sunday
        #expect(CalendarMath.weekStart(of: "2026-11-30") == "2026-11-30")
        #expect(CalendarMath.dayOfWeek("2026-12-06") == 0)
        #expect(CalendarMath.dayOfWeek("2026-12-07") == 1)
    }

    @Test func correctionDraftSendsOnlyTheKindsFields() throws {
        let start = Date(timeIntervalSince1970: 1_764_676_800), end = start.addingTimeInterval(8 * 3600)
        let fix = CorrectionDraft(kind: .entry, timeEntryId: "e1", locationId: "loc-1", start: start, end: end, reason: "  Clocked in late  ")
        let json = try #require(String(data: try JSONEncoder().encode(fix), encoding: .utf8))
        #expect(!json.contains("locationId") && !json.contains("breakEntryId"))
        #expect(json.contains("\"reason\":\"Clocked in late\"") && json.contains("ENTRY_BOUNDARY"))
        #expect(fix.problem == nil)
        #expect(CorrectionDraft(kind: .missing, locationId: "loc-1", start: end, end: start, reason: "x").problem == .endBeforeStart)
        #expect(CorrectionDraft(kind: .missing, locationId: "loc-1", start: start, end: end, reason: " ").problem == .reasonMissing)
        #expect(CorrectionDraft(kind: .missing, locationId: "loc-1", start: start, end: end, reason: "x").locationId == "loc-1")
    }

    @Test func availabilityRulesMatchTheWeb() {
        let w = { (d: Int, a: String, b: String) in AvailabilityWindow(dayOfWeek: d, startTime: a, endTime: b) }
        #expect(AvailabilityRules.problem([w(1, "09:00", "13:00"), w(1, "13:00", "24:00")]) == nil)
        #expect(AvailabilityRules.problem([w(1, "09:00", "13:00"), w(1, "12:00", "17:00")]) == .overlap(day: 1))
        #expect(AvailabilityRules.problem([w(2, "17:00", "09:00")]) == .endBeforeStart(day: 2))
        #expect(AvailabilityRules.same([w(2, "09:00", "17:00"), w(1, "09:00", "17:00")], [w(1, "09:00", "17:00"), w(2, "09:00", "17:00")]))
    }

    @Test func decodesTheServersWeek() throws {
        let json = #"{"apiVersion":1,"state":"ready","timeZone":"America/Puerto_Rico","start":"2026-11-30","end":"2026-12-06","status":"DRAFT","seconds":32400,"breakSeconds":1800,"pendingCorrections":0,"entries":[{"id":"e1","locationId":"loc-1","locationName":"Condado","startAt":"2026-12-02T12:00:00.000Z","endAt":null,"seconds":3600,"breakSeconds":0,"breaks":[],"corrected":false,"canFix":false}]}"#
        let week = try JSONDecoder.nevora.decode(HoursWeek.self, from: Data(json.utf8))
        #expect(week.status == .draft && week.entries.first?.endAt == nil)
        // No marker reads as recorded normally; the server sends `true` only for a punch a Clocker saved offline.
        #expect(week.entries.first?.savedOffline == false)
        let offline = try JSONDecoder.nevora.decode(HoursWeek.self, from: Data(json.replacingOccurrences(of: #""canFix":false}"#, with: #""canFix":false,"recordedOffline":true}"#).utf8))
        #expect(offline.entries.first?.savedOffline == true)
    }
    @Test func weekEstimateCountsWhatIsStillAhead() {
        let tz = "America/Puerto_Rico" // UTC-4, no daylight saving
        let shift = { (id: String, date: String, a: String, b: String, off: Bool?) in
            Shift(id: id, date: date, startTime: a, endTime: b, locationId: "loc-1", locationName: "Calle Loíza", calloutApproved: off)
        }
        let shifts = [
            shift("mon", "2026-11-30", "09:00", "17:00", nil),  // worked already
            shift("wed", "2026-12-02", "09:00", "17:00", nil),  // running at noon on Wednesday
            shift("thu", "2026-12-03", "09:00", "17:00", nil),  // ahead: 8 h
            shift("fri", "2026-12-04", "22:00", "06:00", nil),  // ahead, crosses midnight: 8 h
            shift("sat", "2026-12-05", "09:00", "13:00", true), // approved can't-work: not counted
            shift("nxt", "2026-12-07", "09:00", "17:00", nil),  // next week: not counted
        ]
        let noon = Date(timeIntervalSince1970: 1_796_227_200) // 2026-12-02 16:00 UTC, 12:00 in San Juan
        let clockedIn = WeekEstimate.remainingSeconds(shifts, from: "2026-11-30", through: "2026-12-06", timeZone: tz, now: noon, clockedIn: true)
        #expect(clockedIn == (16 + 5) * 3600)
        let notIn = WeekEstimate.remainingSeconds(shifts, from: "2026-11-30", through: "2026-12-06", timeZone: tz, now: noon, clockedIn: false)
        #expect(notIn == 16 * 3600)
        #expect(WeekEstimate.total(recorded: 18 * 3600 + 20 * 60, remaining: 16 * 3600) == 34 * 3600 + 1800)
        #expect(WeekEstimate.total(recorded: 18 * 3600 + 10 * 60, remaining: 16 * 3600) == 34 * 3600)
    }
    @Test func aRepeatedPlaceIsNamedOnce() throws {
        let row = { (id: String, place: String) in
            #"{"id":"\#(id)","locationId":null,"locationName":"\#(place)","startAt":"2026-12-01T13:00:00.000Z","endAt":"2026-12-01T21:00:00.000Z","seconds":28800,"breakSeconds":0,"breaks":[],"corrected":false,"canFix":true}"#
        }
        let rows = [row("a", "Calle Loíza"), row("b", "Calle Loíza"), row("c", "Plaza Las Américas"), row("d", "Calle Loíza")].joined(separator: ",")
        let json = #"{"state":"ready","timeZone":"America/Puerto_Rico","start":"2026-11-30","end":"2026-12-06","status":"DRAFT","seconds":0,"breakSeconds":0,"pendingCorrections":0,"entries":["# + rows + "]}"
        let week = try JSONDecoder.nevora.decode(HoursWeek.self, from: Data(json.utf8))
        #expect((0..<4).map(week.showsLocation(at:)) == [true, false, true, true])
        #expect(!week.showsLocation(at: 4))
    }
}
