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
    }
}
