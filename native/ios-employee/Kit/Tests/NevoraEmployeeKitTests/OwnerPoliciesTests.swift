import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct OwnerPoliciesTests {
    static let breaks = "/api/mobile/v1/owner/break-types"
    static let policies = "/api/mobile/v1/owner/time-off/policies"
    static let lunch = #"{"id":"bt-1","name":"Lunch","category":"MEAL","targetMinutes":30,"active":true,"version":2}"#
    static let rest = #"{"id":"bt-2","name":"Rest","category":"REST","targetMinutes":null,"active":false,"version":1}"#
    static let vacation = #"{"code":"VACATION","revision":4,"label":"Vacation","enabled":true,"fullDayMinutes":480,"earnedMinutesPer100Hours":500,"carryoverCapMinutes":2400}"#

    func store(_ transport: StubTransport) -> OwnerPoliciesStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        return OwnerPoliciesStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!,
                                                                  transport: transport, tokens: tokens, appVersion: "t")))
    }

    @Test func readsBreakTypesAndTurnedOff() async {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.breaks, 200, #"{"apiVersion":1,"state":"ready","breakTypes":[\#(Self.lunch),\#(Self.rest)]}"#)
        await store.loadBreakTypes()
        #expect(store.breakTypes.value?.map(\.name) == ["Lunch", "Rest"])
        #expect(store.breakTypes.value?.last?.targetMinutes == nil)
        transport.on("GET", Self.breaks, 404, #"{"apiVersion":1,"state":"unsupported"}"#)
        await store.loadBreakTypes()
        #expect(store.breaksOff && store.breakTypes.value == [])
    }

    @Test func aNewBreakTypeSendsExactlyTheWebFieldsWithNulls() async throws {
        let transport = StubTransport()
        let store = store(transport)
        var draft = BreakTypeDraft()
        draft.name = "  Coffee "
        #expect(draft.problem == nil)
        transport.on("POST", Self.breaks, 200, #"{"apiVersion":1,"state":"done","breakType":\#(Self.rest)}"#)
        transport.on("GET", Self.breaks, 200, #"{"apiVersion":1,"state":"ready","breakTypes":[\#(Self.rest)]}"#)
        #expect(await store.save(draft) == .success(.done(id: nil)))
        let body = try #require(transport.calls(Self.breaks).first { $0.method == "POST" }?.json)
        #expect(Set(body.keys) == ["operationId", "id", "expectedVersion", "name", "category", "targetMinutes", "active"])
        #expect(body["id"] is NSNull && body["targetMinutes"] is NSNull)
        #expect(body["expectedVersion"] as? Int == 0 && body["name"] as? String == "Coffee" && body["category"] as? String == "REST")
        #expect(store.breakTypes.value?.count == 1, "Reloaded after the save")
    }

    @Test func anEditKeepsItsVersionAndAnUnknownAnswerSendsTheSameBodyAgain() async throws {
        let transport = StubTransport()
        let store = store(transport)
        let type = BreakType(id: "bt-1", name: "Lunch", category: .meal, targetMinutes: 30, active: true, version: 2)
        var draft = BreakTypeDraft(editing: type)
        draft.targetMinutes = 45
        transport.on("POST", Self.breaks, 202, #"{"apiVersion":1,"state":"unknown"}"#)
        #expect(await store.save(draft) == .success(.unknown))
        transport.on("POST", Self.breaks, 200, #"{"apiVersion":1,"state":"done","breakType":\#(Self.lunch)}"#)
        transport.on("GET", Self.breaks, 200, #"{"apiVersion":1,"state":"ready","breakTypes":[\#(Self.lunch)]}"#)
        #expect(await store.save(draft) == .success(.done(id: nil)))
        let sent = transport.calls(Self.breaks).filter { $0.method == "POST" }
        #expect(sent.count == 2 && sent[0].body == sent[1].body, "The same operation and body")
        #expect(sent[0].json["expectedVersion"] as? Int == 2 && sent[0].json["targetMinutes"] as? Int == 45)
        transport.on("POST", Self.breaks, 422, #"{"apiVersion":1,"state":"refused","reason":"duplicate_name"}"#)
        #expect(await store.save(draft) == .success(.refused(reason: "duplicate_name")))
    }

    @Test func draftProblems() {
        var draft = BreakTypeDraft()
        #expect(draft.problem == .name)
        draft.name = String(repeating: "x", count: 81)
        #expect(draft.problem == .name)
        draft.name = "Rest"
        draft.targetMinutes = 0
        #expect(draft.problem == .minutes)
        draft.targetMinutes = 1441
        #expect(draft.problem == .minutes)
        draft.targetMinutes = 15
        #expect(draft.problem == nil)
    }

    @Test func aPolicyEditSendsOnlyWhatThePhoneMayChange() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.policies, 200, #"{"apiVersion":1,"state":"ready","policies":[\#(Self.vacation)]}"#)
        await store.loadPolicies()
        let policy = try #require(store.policies.value?.first)
        #expect(policy.earnedMinutesPer100Hours == 500 && policy.carryoverCapMinutes == 2400)
        var draft = TimeOffPolicyDraft(editing: policy)
        draft.label = " Vacaciones "
        draft.fullDayMinutes = 420
        draft.enabled = false
        #expect(draft.isValid)
        transport.on("POST", Self.policies, 200, #"{"apiVersion":1,"state":"done","revision":5}"#)
        #expect(await store.save(draft) == .success(.done(id: nil)))
        let body = try #require(transport.calls(Self.policies).first { $0.method == "POST" }?.json)
        #expect(Set(body.keys) == ["operationId", "code", "expectedRevision", "label", "enabled", "fullDayMinutes"])
        #expect(body["label"] as? String == "Vacaciones" && body["expectedRevision"] as? Int == 4 && body["fullDayMinutes"] as? Int == 420)
        transport.on("POST", Self.policies, 409, #"{"apiVersion":1,"state":"changed","reason":"conflict"}"#)
        #expect(await store.save(draft) == .success(.changed(reason: "conflict")))
        draft.fullDayMinutes = 0
        #expect(!draft.isValid)
    }
}
