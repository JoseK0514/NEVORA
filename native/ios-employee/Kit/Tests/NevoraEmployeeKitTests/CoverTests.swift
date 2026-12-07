import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct CoverTests {
    static let path = "/api/mobile/v1/owner/cover/c1"
    static let open = #"{"apiVersion":1,"state":"ready","observedAt":"2026-12-07T12:00:00.000Z","calloutId":"c1","requestId":"r1","revision":1,"status":"open","shift":{"date":"2026-12-09","startTime":"07:00","endTime":"15:00","locationId":"loc-1","locationName":"Calle Loíza","positionName":"Barista","isLead":false},"calledOut":{"employeeId":"2","name":"Luis Ortiz"},"takenBy":null,"deadline":"2026-12-09T11:00:00.000Z","eligibilityUnverified":false,"people":[{"employeeId":"6","name":"Sofía Marrero","needsYourOk":false,"weekHours":16,"afterHours":24,"limit":40,"targetHours":32,"reasons":["under_target","home_location","something_new"],"invitedAt":null},{"employeeId":"3","name":"Pedro Santiago","needsYourOk":true,"weekHours":38,"afterHours":46,"limit":48,"targetHours":null,"reasons":[],"invitedAt":"2026-12-07T11:30:00.000Z"}]}"#
    static let covered = #"{"apiVersion":1,"state":"ready","calloutId":"c1","requestId":"r1","revision":3,"status":"covered","shift":{"date":"2026-12-09","startTime":"07:00","endTime":"15:00","locationId":"loc-1","locationName":"Calle Loíza","positionName":null,"isLead":false},"calledOut":{"employeeId":"2","name":"Luis Ortiz"},"takenBy":{"employeeId":"6","name":"Sofía Marrero"},"deadline":null,"eligibilityUnverified":false,"people":[]}"#

    func store(_ transport: StubTransport) -> CoverStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        return CoverStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")), calloutId: "c1")
    }

    @Test func readsTheRankedPeopleWithReasonsAndDropsUnknownOnes() throws {
        let cover = try JSONDecoder.nevora.decode(OwnerCover.self, from: Data(Self.open.utf8))
        #expect(cover.status == .open && cover.canOffer)
        #expect(cover.people.map(\.employeeId) == ["6", "3"])
        #expect(cover.people[0].reasons == [.underTarget, .homeLocation])
        #expect(cover.people[0].invitedAt == nil && cover.people[1].invitedAt != nil)
        #expect(cover.people[1].needsYourOk && cover.people[1].targetHours == nil && cover.people[1].afterHours == 46)
        #expect(cover.calledOut?.name == "Luis Ortiz" && cover.shift?.locationName == "Calle Loíza")
        #expect(cover.deadline != nil)
    }

    @Test func aStatusThisAppDoesNotKnowReadsAsClosed() throws {
        let cover = try JSONDecoder.nevora.decode(OwnerCover.self, from: Data(#"{"calloutId":"c1","status":"archived"}"#.utf8))
        #expect(cover.status == .closed && !cover.canOffer && cover.people.isEmpty)
        let notOpen = try JSONDecoder.nevora.decode(OwnerCover.self, from: Data(#"{"calloutId":"c1","status":"not_open"}"#.utf8))
        #expect(notOpen.status == .notOpen)
    }

    @Test func offerRetriesUnknownWithTheSameOperationThenReloads() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.open)
        transport.on("POST", Self.path + "/offer", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", Self.path + "/offer", 200, #"{"apiVersion":1,"state":"done","offered":["6"],"skipped":[{"employeeId":"9","reason":"recently_offered"},{"employeeId":"4","reason":"left_the_company"}]}"#) }
        let result = await store.offer(["6", "9", "4"])
        // An unknown skip reason from a newer server reads as "can't take it".
        #expect(result == .success(.offered(offered: ["6"], skipped: [CoverSkip(employeeId: "9", reason: .recentlyOffered), CoverSkip(employeeId: "4", reason: .notEligible)])))
        struct Sent: Decodable { let operationId: String; let employeeIds: [String] }
        let sent = try transport.calls(Self.path + "/offer").compactMap(\.body).map { try JSONDecoder().decode(Sent.self, from: $0) }
        #expect(sent.count >= 2 && Set(sent.map(\.operationId)).count == 1)
        #expect(sent[0].employeeIds == ["6", "9", "4"] && sent[0].operationId == sent[0].operationId.lowercased())
        #expect(store.cover.value?.status == .open)
        #expect(!store.offering)
    }

    @Test func refusalsAndChangesComeBackAsTheyAre() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.covered)
        transport.on("POST", Self.path + "/offer", 422, #"{"apiVersion":1,"state":"refused","reason":"taken"}"#)
        #expect(await store.offer(["6"]) == .success(.refused(reason: "taken")))
        transport.on("POST", Self.path + "/offer", 422, #"{"apiVersion":1,"state":"refused","reason":"recently_offered"}"#)
        #expect(await store.offer(["6"]) == .success(.refused(reason: "recently_offered")))
        transport.on("POST", Self.path + "/offer", 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.offer(["6"]) == .success(.changed))
        #expect(store.cover.value?.takenBy?.name == "Sofía Marrero")
        #expect(await store.offer([]) == .failure(.invalid))
    }

    @Test func followsWhileOpenAndStopsOnceCovered() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.open)
        await store.load()
        #expect(store.isLive)
        transport.on("GET", Self.path, 200, Self.covered)
        await store.follow(every: .milliseconds(10))
        // One refresh found it covered, and following stopped by itself.
        #expect(store.cover.value?.status == .covered && !store.isLive)
        #expect(transport.calls(Self.path).count == 2)
    }

    @Test func aFailedReadKeepsWhatLoaded() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.path, 200, Self.open)
        await store.load()
        transport.on("GET", Self.path, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        await store.load()
        #expect(store.cover.error == .unavailable && store.cover.value?.people.count == 2)
    }
}
