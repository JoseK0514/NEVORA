import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct GlanceTests {
    static let zone = "America/Puerto_Rico"
    static func date(_ text: String) -> Date { ISO8601DateFormatter.plain.date(from: text)! }
    static func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T { try JSONDecoder.nevora.decode(type, from: Data(json.utf8)) }

    static func shift(_ id: String, _ date: String, _ start: String, _ end: String, place: String = "Calle Loíza", cantWork: Bool? = nil) -> String {
        let callout = cantWork.map { "\($0)" } ?? "null"
        return #"{"id":"\#(id)","date":"\#(date)","startTime":"\#(start)","endTime":"\#(end)","locationId":"loc-1","locationName":"\#(place)","locationAddress":"Calle Loíza 1900","positionName":"Barista","designatedLead":false,"calloutApproved":\#(callout)}"#
    }

    static func home(current: String = "null", next: String = "null", attention: String = "[]") -> String {
        #"{"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","timeZone":"\#(zone)","publicationState":"complete","unpublishedLocations":[],"currentShift":\#(current),"nextShift":\#(next),"allSet":false,"attention":\#(attention)}"#
    }

    static func week(_ shifts: [String], state: String = "published") -> String {
        #"{"state":"\#(state)","weekStart":"2026-12-07","currentWeekStart":"2026-12-07","timeZone":"\#(zone)","shifts":[\#(shifts.joined(separator: ","))],"unpublishedLocations":[],"acknowledgement":{"acknowledged":true,"needed":false},"changedShiftCount":0,"revision":"r1"}"#
    }

    // Monday Dec 7, 2026, 9:00 AM in Puerto Rico (UTC-4).
    static let now = date("2026-12-07T13:00:00Z")

    // MARK: Employee

    @Test func employeeSnapshotKeepsTheRunningShiftAndThreeLaterOnes() throws {
        let home = try Self.decode(Home.self, Self.home(current: Self.shift("s1", "2026-12-07", "08:00", "16:00"),
                                                        next: Self.shift("s2", "2026-12-08", "08:00", "16:00")))
        let week = try Self.decode(ScheduleWeek.self, Self.week([
            Self.shift("s0", "2026-12-06", "08:00", "12:00"), // ended yesterday
            Self.shift("s2", "2026-12-08", "08:00", "16:00"), // repeats Home's next shift
            Self.shift("s3", "2026-12-09", "22:00", "06:00"), // crosses midnight
            Self.shift("s4", "2026-12-10", "08:00", "12:00", cantWork: true), // approved can't work
            Self.shift("s5", "2026-12-11", "08:00", "12:00"),
            Self.shift("s6", "2026-12-12", "08:00", "12:00"),
        ]))
        let snapshot = GlanceSnapshot.employee(id: "E1", home: home, weeks: [week], now: Self.now)
        let shifts = try #require(snapshot.employee?.shifts)
        #expect(shifts.map(\.id) == ["s1", "s2", "s3", "s5"])
        #expect(shifts[0].start == Self.date("2026-12-07T12:00:00Z"))
        #expect(shifts[2].end == Self.date("2026-12-10T10:00:00Z"))
        #expect(snapshot.role == .employee && snapshot.employeeId == "E1" && snapshot.timeZone == Self.zone)
    }

    @Test func unpublishedWeeksAddNothing() throws {
        let home = try Self.decode(Home.self, Self.home())
        let draft = try Self.decode(ScheduleWeek.self, Self.week([Self.shift("d1", "2026-12-09", "08:00", "12:00")], state: "draft"))
        #expect(GlanceSnapshot.employee(id: "E1", home: home, weeks: [draft], now: Self.now).employee?.shifts == [])
    }

    @Test func needsYouCountsOnlyRequiredItems() throws {
        let item = { (id: String, required: Bool) in
            #"{"kind":"schedule","id":"\#(id)","label":"x","required":\#(required),"actionable":true,"deadlineAt":null,"changedAt":"2026-12-07T10:00:00Z"}"#
        }
        let home = try Self.decode(Home.self, Self.home(attention: "[\(item("a", true)),\(item("b", false)),\(item("c", true))]"))
        #expect(GlanceSnapshot.employee(id: "E1", home: home, now: Self.now).employee?.needsYou == 2)
    }

    @Test func theOpenPunchBecomesOnShiftWithItsBreak() throws {
        let hours = try Self.decode(HoursNow.self, #"{"state":"ready","timeZone":"\#(Self.zone)","date":"2026-12-07","todaySeconds":3600,"todayBreakSeconds":600,"current":{"id":"t1","locationId":"loc-1","locationName":"Calle Loíza","startAt":"2026-12-07T12:02:00Z","endAt":null,"seconds":3480,"breakSeconds":600,"corrected":false,"canFix":false,"breaks":[{"id":"b1","name":"Rest","startAt":"2026-12-07T12:30:00Z","endAt":"2026-12-07T12:40:00Z"},{"id":"b2","name":"Lunch","startAt":"2026-12-07T12:55:00Z","endAt":null}]}}"#)
        let home = try Self.decode(Home.self, Self.home())
        let glance = try #require(GlanceSnapshot.employee(id: "E1", home: home, hours: hours, now: Self.now).employee)
        let state = try #require(glance.onShift)
        #expect(state.phase == .onBreak)
        #expect(state.clockedInAt == Self.date("2026-12-07T12:02:00Z"))
        #expect(state.breakSeconds == 600)
        #expect(state.breakStartedAt == Self.date("2026-12-07T12:55:00Z"))
        #expect(state.breakName == "Lunch")
        #expect(glance.onShiftLocation == "Calle Loíza")
    }

    // MARK: Owner

    @Test func ownerSnapshotNamesPeopleShortAndKeepsUnknownCountsUnknown() throws {
        let today = try Self.decode(OwnerToday.self, OwnerTests.today)
        let requests = try Self.decode(OwnerRequests.self, OwnerTests.requests)
        let owner = try #require(GlanceSnapshot.owner(id: "O1", today: today, requests: requests, now: Self.now).owner)
        // Luis is on break and Ana clocked in; both are on now, earliest start first.
        #expect(owner.onNow.map(\.name) == ["Ana R.", "Luis O."])
        #expect(owner.onNow.map(\.onBreak) == [false, true])
        #expect(owner.onNowCount == 2 && owner.notClockedIn == 1 && owner.scheduled == 3)
        let waiting = try #require(owner.waiting)
        #expect(waiting.timeOff == 1 && waiting.shiftChanges == 1 && waiting.timeFixes == nil)
        #expect(waiting.total == nil) // A partial sum never reads as the whole.
    }

    @Test func ownerWithoutRequestsHasNoWaitingAndUpdatingAddsIt() throws {
        let today = try Self.decode(OwnerToday.self, OwnerTests.today)
        let snapshot = GlanceSnapshot.owner(id: "O1", today: today, requests: nil, now: Self.now)
        #expect(snapshot.owner?.waiting == nil)
        let requests = try Self.decode(OwnerRequests.self, OwnerTests.requests.replacingOccurrences(of: #""timeFixes":{"state":"unavailable"}"#, with: #""timeFixes":{"state":"ready","items":[]}"#))
        let updated = snapshot.updating(requests: requests)
        #expect(updated.owner?.waiting?.total == 2)
        #expect(updated.observedAt == snapshot.observedAt && updated.owner?.onNow == snapshot.owner?.onNow)
    }

    @Test func onNowIsCappedAtSix() throws {
        let person = { (i: Int) in
            #"{"id":"s\#(i)","employeeId":"E\#(i)","employeeName":"Ana Test\#(i)","locationName":"Main","positionName":null,"startAt":"2026-12-07T12:0\#(i):00Z","endAt":"2026-12-07T20:00:00Z","status":"clocked_in","firstClockInAt":"2026-12-07T12:0\#(i):00Z","late":false,"lateMinutes":0}"#
        }
        let json = #"{"observedAt":"2026-12-07T13:00:00Z","today":"2026-12-07","timeZone":"\#(Self.zone)","clockerRegistered":true,"counts":{"scheduled":8,"clockedIn":8,"late":0,"notClockedIn":0},"shifts":[\#((1...8).map(person).joined(separator: ","))],"missed":[]}"#
        let owner = try #require(GlanceSnapshot.owner(id: "O1", today: try Self.decode(OwnerToday.self, json), requests: nil, now: Self.now).owner)
        #expect(owner.onNow.count == 6 && owner.onNowCount == 8)
        #expect(owner.onNow.first?.name == "Ana T.")
    }

    // MARK: Names

    @Test(arguments: [
        ("Ana Rivera", "Ana R."), ("Ana Rivera Díaz", "Ana R."), ("María de la Cruz", "María C."), ("José del Valle", "José V."),
        ("Luis", "Luis"), ("  Rosa   Díaz ", "Rosa D."), ("Ana R.", "Ana R."), ("Íñigo Ñáñez", "Íñigo Ñ."), ("Lucía écija", "Lucía É."), ("", ""),
    ])
    func shortNames(_ full: String, _ short: String) {
        #expect(GlanceName.short(full) == short)
    }

    // MARK: Freshness and timeline

    @Test func freshnessWindowsDifferByRole() {
        let employee = GlanceSnapshot(employeeId: "E1", role: .employee, observedAt: Self.now, timeZone: Self.zone, employee: EmployeeGlance(shifts: []))
        #expect(employee.freshness(now: Self.now.addingTimeInterval(5 * 3600)) == .fresh)
        #expect(employee.freshness(now: Self.now.addingTimeInterval(6 * 3600)) == .aging)
        #expect(employee.freshness(now: Self.now.addingTimeInterval(24 * 3600)) == .stale)
        let owner = GlanceSnapshot(employeeId: "O1", role: .owner, observedAt: Self.now, timeZone: Self.zone)
        #expect(owner.freshness(now: Self.now.addingTimeInterval(14 * 60)) == .fresh)
        #expect(owner.freshness(now: Self.now.addingTimeInterval(15 * 60)) == .aging)
        #expect(owner.freshness(now: Self.now.addingTimeInterval(2 * 3600)) == .stale)
        // A clock set back can't confirm the data is current.
        #expect(owner.freshness(now: Self.now.addingTimeInterval(-3600)) == .aging)
    }

    @Test func timelineMovesFromShiftToShiftAndMarksStaleness() {
        let a = GlanceShift(id: "a", start: Self.now.addingTimeInterval(3600), end: Self.now.addingTimeInterval(9 * 3600), locationName: "Main")
        let b = GlanceShift(id: "b", start: Self.now.addingTimeInterval(25 * 3600), end: Self.now.addingTimeInterval(33 * 3600), locationName: "Main")
        let snapshot = GlanceSnapshot(employeeId: "E1", role: .employee, observedAt: Self.now, timeZone: Self.zone,
                                      employee: EmployeeGlance(shifts: [a, b]))
        let moments = GlanceTimeline.moments(from: snapshot, now: Self.now)
        #expect(moments.map { $0.date.timeIntervalSince(Self.now) / 3600 } == [0, 1, 6, 9, 24, 25, 33])
        #expect(moments[0].current == nil && moments[0].next == a && moments[0].following == b)
        #expect(moments[1].current == a && moments[1].next == b)
        #expect(moments[3].current == nil && moments[3].next == b)
        #expect(moments[2].freshness == .aging && moments[4].freshness == .stale)
        #expect(moments[6].current == nil && moments[6].next == nil)
        #expect(GlanceTimeline.reloadDate(for: moments, now: Self.now) == Self.now.addingTimeInterval(33 * 3600))
    }

    @Test func timelineSkipsPastDatesAndStaysWithinTheHorizon() {
        let past = GlanceShift(id: "p", start: Self.now.addingTimeInterval(-7200), end: Self.now.addingTimeInterval(-3600), locationName: "Main")
        let far = GlanceShift(id: "f", start: Self.now.addingTimeInterval(72 * 3600), end: Self.now.addingTimeInterval(80 * 3600), locationName: "Main")
        let snapshot = GlanceSnapshot(employeeId: "E1", role: .employee, observedAt: Self.now.addingTimeInterval(-30 * 3600), timeZone: Self.zone,
                                      employee: EmployeeGlance(shifts: [past, far]))
        let moments = GlanceTimeline.moments(from: snapshot, now: Self.now)
        #expect(moments.map(\.date) == [Self.now])
        #expect(moments[0].freshness == .stale && moments[0].next == far)
        #expect(GlanceTimeline.reloadDate(for: moments, now: Self.now) == Self.now.addingTimeInterval(15 * 60))
    }

    // MARK: On shift

    @Test func onShiftWireFormatUsesUnixSecondsForAPlainDecoder() throws {
        let json = #"{"phase":"onBreak","clockedInAt":1796642520,"breakSeconds":600,"breakStartedAt":1796656920,"breakName":"Lunch"}"#
        let state = try JSONDecoder().decode(OnShiftState.self, from: Data(json.utf8))
        #expect(state.clockedInAt == Date(timeIntervalSince1970: 1_796_642_520))
        #expect(state.breakInterval?.lowerBound == Date(timeIntervalSince1970: 1_796_656_920))
        let back = try JSONDecoder().decode(OnShiftState.self, from: try JSONEncoder().encode(state))
        #expect(back == state)
    }

    @Test func onShiftKeepsOnlyWhatItsPhaseNeeds() {
        let start = Self.now
        let working = OnShiftState(phase: .working, clockedInAt: start, breakStartedAt: start, breakName: "Lunch", clockedOutAt: start)
        #expect(working.breakStartedAt == nil && working.breakName == nil && working.clockedOutAt == nil)
        #expect(working.timerInterval.upperBound > start.addingTimeInterval(12 * 3600))
        #expect(working.pastLiveActivityLimit(at: start.addingTimeInterval(8 * 3600)))
        #expect(!working.pastLiveActivityLimit(at: start.addingTimeInterval(8 * 3600 - 1)))
        let ended = OnShiftState(phase: .ended, clockedInAt: start, breakSeconds: 1800, clockedOutAt: start.addingTimeInterval(8.5 * 3600))
        #expect(ended.elapsed(at: start.addingTimeInterval(20 * 3600)) == 8.5 * 3600)
        #expect(ended.timerInterval.upperBound == start.addingTimeInterval(8.5 * 3600))
        #expect(!ended.pastLiveActivityLimit(at: start.addingTimeInterval(9 * 3600)))
    }

    @Test func aClosedPunchIsNotOnShift() throws {
        let entry = try Self.decode(HoursEntry.self, #"{"id":"t1","locationId":null,"locationName":"Main","startAt":"2026-12-07T12:00:00Z","endAt":"2026-12-07T16:00:00Z","seconds":14400,"breakSeconds":0,"breaks":[],"corrected":false,"canFix":true}"#)
        #expect(OnShiftState(entry: entry) == nil)
    }

    // MARK: Store and privacy

    @Test func storeRoundTripsChecksTheOwnerAndClears() throws {
        let store = MemoryGlanceStore()
        let snapshot = GlanceSnapshot(employeeId: "E1", role: .employee, observedAt: Self.now, timeZone: Self.zone, employee: EmployeeGlance(shifts: []))
        try store.save(snapshot)
        #expect(store.read() == snapshot)
        #expect(store.read(for: "E1") == snapshot)
        #expect(store.read(for: "E2") == nil)
        store.clear()
        #expect(store.read() == nil)
    }

    @Test func fileStoreWritesAtomicallyAndRefusesNewerVersions() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("glance-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: url) }
        let store = FileGlanceStore(url: url)
        #expect(store.read() == nil)
        let snapshot = GlanceSnapshot(employeeId: "O1", role: .owner, observedAt: Self.now, timeZone: Self.zone)
        try store.save(snapshot)
        #expect(store.read() == snapshot)
        let newer = try String(contentsOf: url, encoding: .utf8).replacingOccurrences(of: #""version":1"#, with: #""version":2"#)
        try Data(newer.utf8).write(to: url)
        #expect(store.read() == nil)
        try Data("not json".utf8).write(to: url)
        #expect(store.read() == nil)
        store.clear()
        #expect(!FileManager.default.fileExists(atPath: url.path))
    }

    @Test func appGroupIsTheAppsOwnForEveryTarget() {
        #expect(GlanceGroup.identifier(appBundleId: "com.velani.nevora.employee.development") == "group.com.velani.nevora.employee.development")
        #expect(GlanceGroup.identifier(appBundleId: "com.velani.nevora.employee.development.widgets") == "group.com.velani.nevora.employee.development")
        #expect(GlanceGroup.identifier(appBundleId: "com.velani.nevora.employee.notification-service") == "group.com.velani.nevora.employee")
    }

    /// The tripwire: a full snapshot's encoded keys never mention pay, and its values carry no address or reason.
    @Test func aFullSnapshotCarriesNoPayAddressOrReason() throws {
        let home = try Self.decode(Home.self, Self.home(next: Self.shift("s2", "2026-12-08", "08:00", "16:00")))
        let employee = GlanceSnapshot.employee(id: "E1", home: home, hours: nil, now: Self.now)
        let owner = GlanceSnapshot.owner(id: "O1", today: try Self.decode(OwnerToday.self, OwnerTests.today),
                                         requests: try Self.decode(OwnerRequests.self, OwnerTests.requests), now: Self.now)
        let state = OnShiftState(phase: .ended, clockedInAt: Self.now, breakSeconds: 60, clockedOutAt: Self.now.addingTimeInterval(3600))
        for data in [try GlanceCoding.encode(employee), try GlanceCoding.encode(owner), try JSONEncoder().encode(state)] {
            let object = try JSONSerialization.jsonObject(with: data)
            for key in Self.keys(object) {
                let lower = key.lowercased()
                for word in ["pay", "wage", "rate", "salary", "amount", "money", "cost", "tip", "address", "phone", "email", "reason", "note"] {
                    #expect(!lower.contains(word), "\(key) mentions \(word)")
                }
            }
            let text = String(decoding: data, as: UTF8.self)
            #expect(!text.contains("Calle Loíza 1900") && !text.contains("Family visit") && !text.contains("Fever") && !text.contains("$"))
        }
    }

    static func keys(_ object: Any) -> [String] {
        if let dictionary = object as? [String: Any] { return Array(dictionary.keys) + dictionary.values.flatMap(keys) }
        if let array = object as? [Any] { return array.flatMap(keys) }
        return []
    }
}
