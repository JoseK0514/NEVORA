import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct ShiftTimesTests {
    static let path = "/api/mobile/v1/owner/shift-times"
    static let version = "0123456789abcdef0123456789abcdef"
    static let list = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-10T12:00:00.000Z","locations":[{"id":"loc-1","name":"Calle Loíza","defaultPeople":2,"version":"\#(version)","shiftTimes":[{"startTime":"06:00","endTime":"14:30","people":2,"mixedPeople":false,"days":[1,2,3,4,5]},{"startTime":"14:30","endTime":"24:00","people":3,"mixedPeople":true,"days":[6,0]}]},{"id":"loc 2","name":"Plaza","defaultPeople":null,"version":"d41d8cd98f00b204e9800998ecf8427e","shiftTimes":[]}]}"#

    func app(_ transport: StubTransport) -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
    }

    @Test func readsEachLocationsShiftTimesWithItsVersion() throws {
        let read = try JSONDecoder.nevora.decode(OwnerShiftTimes.self, from: Data(Self.list.utf8))
        let loiza = try #require(read.location("loc-1"))
        #expect(loiza.defaultPeople == 2 && loiza.version == Self.version && loiza.shiftTimes.count == 2)
        #expect(loiza.shiftTimes[1].endTime == "24:00" && loiza.shiftTimes[1].mixedPeople && loiza.shiftTimes[1].days == [6, 0])
        #expect(read.location("loc 2")?.defaultPeople == nil && read.location("loc 2")?.shiftTimes.isEmpty == true)
    }

    @Test func aDraftChecksQuarterHoursNoOvernightPeopleAndDays() {
        let ok = ShiftTimeDraft(locationId: "loc-1", version: Self.version, startTime: "06:00", endTime: "24:00", people: 2, days: [0, 1, 5])
        #expect(ok.problem == nil && ok.days == [1, 5, 0])
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "06:10", endTime: "14:00", people: 2, days: [1]).problem == "hours")
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "22:00", endTime: "06:00", people: 2, days: [1]).problem == "hours")
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "24:00", endTime: "24:00", people: 2, days: [1]).problem == "hours")
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "06:00", endTime: "14:00", people: 0, days: [1]).problem == "people")
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "06:00", endTime: "14:00", people: 101, days: [1]).problem == "people")
        #expect(ShiftTimeDraft(locationId: "l", version: "v", startTime: "06:00", endTime: "14:00", people: 2, days: []).problem == "days")
        let shift = OwnerShiftTimes.ShiftTime(startTime: "06:00", endTime: "14:30", people: 2, days: [1, 2])
        let remove = ShiftTimeDraft.removing(shift, locationId: "l", version: "v")
        #expect(remove.problem == nil && remove.isRemoval && remove.previous == .init(startTime: "06:00", endTime: "14:30"))
    }

    @Test func savesWithTheVersionSeenAndOneOperationIdAcrossRetries() async throws {
        let transport = StubTransport()
        let store = ShiftTimesStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        let read = try #require(store.times.value?.location("loc 2"))
        let draft = ShiftTimeDraft(locationId: read.id, version: read.version, startTime: "07:00", endTime: "15:00", people: 2, days: [1, 2, 3])
        let post = Self.path + "/loc%202"
        transport.on("POST", post, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", post, 200, #"{"apiVersion":1,"state":"done"}"#) }
        #expect(await store.save(draft) == .success(.done(id: nil)))
        let sent = transport.calls(post).map(\.json)
        #expect(sent.count >= 2 && Set(sent.map { $0["operationId"] as? String }).count == 1)
        #expect(Set(sent[0].keys) == ["operationId", "expectedVersion", "previous", "startTime", "endTime", "people", "days"])
        #expect(sent[0]["previous"] is NSNull && sent[0]["expectedVersion"] as? String == "d41d8cd98f00b204e9800998ecf8427e")
        #expect(sent[0]["days"] as? [Int] == [1, 2, 3] && sent[0]["people"] as? Int == 2)
        #expect(store.saving == nil && transport.calls(Self.path).count == 2)
    }

    @Test func aStaleListComesBackChangedAndADuplicateIsRefused() async throws {
        let transport = StubTransport()
        let store = ShiftTimesStore(app: app(transport))
        transport.on("GET", Self.path, 200, Self.list)
        await store.load()
        let loiza = try #require(store.times.value?.location("loc-1"))
        let edit = ShiftTimeDraft(locationId: "loc-1", version: loiza.version, editing: loiza.shiftTimes[0], startTime: "07:00", endTime: "15:00", people: 4, days: [1])
        transport.on("POST", Self.path + "/loc-1", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.save(edit) == .success(.changed(reason: "conflict")))
        let sent = try #require(transport.calls(Self.path + "/loc-1").first?.json)
        #expect((sent["previous"] as? [String: String]) == ["startTime": "06:00", "endTime": "14:30"])
        transport.on("POST", Self.path + "/loc-1", 422, #"{"apiVersion":1,"state":"refused","reason":"duplicate"}"#)
        #expect(await store.save(edit) == .success(.refused(reason: "duplicate")))
        let calls = transport.calls(Self.path + "/loc-1").count
        #expect(await store.save(ShiftTimeDraft(locationId: "loc-1", version: "v", startTime: "08:00", endTime: "07:00", people: 1, days: [1])) == .failure(.invalid))
        #expect(transport.calls(Self.path + "/loc-1").count == calls)
    }
}
