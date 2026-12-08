import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Fill the week against a stub of the native API. Fictional people and places only.
@MainActor
struct FillWeekTests {
    let origin = BackendOrigin("http://127.0.0.1:4000", allowDevelopmentHTTP: true)!
    static let base = "/api/mobile/v1/owner/schedule"
    static let path = "\(base)/weeks/2026-12-14/generate"

    func signedIn() -> (OwnerScheduleStore, StubTransport) {
        let tokens = MemoryTokenStore()
        try? tokens.save(StoredSession(token: Fixtures.token, expiresAt: .now.addingTimeInterval(3600), employeeId: "ANA", role: .owner))
        let transport = StubTransport()
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "test"))
        transport.on("GET", "\(Self.base)/weeks/2026-12-14", 200, OwnerScheduleTests.week("2026-12-14"))
        return (OwnerScheduleStore(app: app, pause: { _ in }), transport)
    }

    static let partial = #"{"apiVersion":1,"state":"done","result":{"status":"PARTIAL","changed":true,"weekStart":"2026-12-14","mode":"FILL_GAPS_ONLY","locationIds":["loc-1"],"summary":{"added":9,"removed":0,"preserved":4,"createdSchedules":0,"changedScheduleIds":["s1"],"coverage":{"basis":"fully_covered_period_minutes_v1","unit":"nominal_location_minutes","requiredMinutes":4200,"coveredMinutes":3612,"percentage":86.04,"unavailable":false}},"gaps":[{"locationId":"loc-1","date":"2026-12-19","startTime":"16:00","endTime":"22:00","missingStaff":1,"missingLead":true,"positions":[{"positionId":"pos-1","missing":1}]},{"locationId":"loc-1","date":"2026-12-15","startTime":"07:00","endTime":"11:00","missingStaff":1,"missingLead":false,"positions":[]},{"broken":true}],"warnings":[{"code":"PROJECTED_OVERTIME_REVIEW","severity":"warning","message":"x"}],"setupExceptions":[{"locationId":"loc-2","state":"NOT_READY","issues":[{"code":"STAFFING_NOT_CONFIGURED","message":"x"}]}]}}"#

    @Test func sendsTheModeAndScopeAndReadsWhatThePlannerDid() async throws {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 200, Self.partial)
        guard case .success(.done(let result)) = await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) else {
            Issue.record("not done"); return
        }
        let body = try #require(transport.calls(Self.path).first { $0.method == "POST" }).json
        #expect(Set(body.keys) == ["mode", "scope"] && body["mode"] as? String == "FILL_GAPS_ONLY" && body["scope"] as? String == "ALL")
        #expect(result.status == .partial && result.changed && result.mode == .fillGaps)
        #expect(result.summary.added == 9 && result.summary.preserved == 4 && result.summary.coverage.shown == 86)
        #expect(result.gaps.count == 2, "One gap the app can't read is dropped, not the whole answer")
        #expect(result.orderedGaps.first?.date == "2026-12-15" && result.orderedGaps.last?.missingLead == true)
        #expect(result.warnings.map(\.code) == ["PROJECTED_OVERTIME_REVIEW"])
        #expect(result.setupExceptions.first?.issues.first?.code == "STAFFING_NOT_CONFIGURED")
        // The week reloads so the draft below shows the new shifts.
        #expect(transport.calls("\(Self.base)/weeks/2026-12-14").count == 1)
        #expect(store.writing == nil)
    }

    @Test func oneLocationSendsItsIdAndBuildWeek() async throws {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 200, Self.partial)
        _ = await store.fill("2026-12-14", mode: .buildWeek, locationId: "loc-1")
        let body = try #require(transport.calls(Self.path).first { $0.method == "POST" }).json
        #expect(body["mode"] as? String == "BUILD_WEEK" && body["scope"] as? String == "SELECTED" && body["locationId"] as? String == "loc-1")
    }

    @Test func noStaffingNeedsReadsAsNothingMeasured() throws {
        let json = #"{"status":"INVALID","changed":false,"locationIds":[],"summary":{"added":0,"removed":0,"preserved":0,"coverage":{"requiredMinutes":0,"coveredMinutes":0,"percentage":null,"unavailable":true}},"gaps":[],"warnings":[],"setupExceptions":[]}"#
        let result = try JSONDecoder.nevora.decode(FillResult.self, from: Data(json.utf8))
        #expect(result.status == .invalid && result.summary.coverage.shown == nil && !result.changed)
        let odd = try JSONDecoder.nevora.decode(FillResult.self, from: Data(json.replacingOccurrences(of: "INVALID", with: "SOMETHING_NEW").utf8))
        #expect(odd.status == .unknown)
    }

    @Test func refusalsAndAnUnknownAnswerAreNeverSentAgain() async {
        let (store, transport) = signedIn()
        transport.on("POST", Self.path, 422, #"{"apiVersion":1,"state":"refused","reason":"TARGET_NOT_DRAFT","locations":["Calle Loíza"]}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .success(.notDraft(locations: ["Calle Loíza"])))
        transport.on("POST", Self.path, 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .success(.changed))
        transport.on("POST", Self.path, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .success(.unknown))
        #expect(transport.calls(Self.path).filter { $0.method == "POST" }.count == 3, "One send per tap")
        #expect(transport.calls("\(Self.base)/weeks/2026-12-14").count == 3, "Each answer reads the week")
        transport.on("POST", Self.path, 403, #"{"apiVersion":1,"state":"denied"}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .failure(.denied))
        transport.on("POST", Self.path, 400, #"{"apiVersion":1,"state":"invalid"}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .failure(.invalid))
        transport.on("POST", Self.path, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        #expect(await store.fill("2026-12-14", mode: .fillGaps, locationId: nil) == .failure(.unavailable))
    }

    @Test func offlineSendsNothingAndKeepsTheWeek() async {
        let (store, transport) = signedIn()
        await store.load("2026-12-14")
        transport.offline = true
        #expect(await store.fill("2026-12-14", mode: .buildWeek, locationId: nil) == .failure(.offline))
        #expect(store.week("2026-12-14").value != nil)
    }
    @Test func undoUsesTheSameReceiptAfterUnknownAndRefreshes() async throws {
        let (store, transport) = signedIn()
        let token = UUID().uuidString.lowercased()
        let filled = Self.partial.replacingOccurrences(of: "\"changed\":true", with: "\"changed\":true,\"undoToken\":\"\(token)\"")
        transport.on("POST", Self.path, 200, filled)
        _ = await store.fill("2026-12-14", mode: .buildWeek, locationId: nil)
        #expect(store.fillUndo?.token == token)
        transport.on("POST", Self.path + "/undo", 202, #"{"state":"unknown"}"#)
        #expect(await store.undoFill() == .success(.unknown))
        #expect(store.fillUndo?.token == token)
        transport.on("POST", Self.path + "/undo", 200, #"{"state":"done"}"#)
        #expect(await store.undoFill() == .success(.saved(id: token, warnings: [])))
        #expect(store.fillUndo == nil)
        for call in transport.calls(Self.path + "/undo") {
            #expect(call.json["undoToken"] as? String == token)
        }
    }

}
