import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct SignInHelpTests {
    static let base = "/api/mobile/v1/owner/team/6"

    func store(_ transport: StubTransport) -> SignInHelpStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return SignInHelpStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")), employeeId: "6")
    }

    @Test func thePinRuleMatchesTheWeb() {
        for pin in ["1111", "1234", "4321", "0123", "9876"] { #expect(ClockerPinRule.isGuessable(pin)) }
        for pin in ["8902", "8901", "1357", "0000x"] { #expect(!ClockerPinRule.isGuessable(pin)) }
        #expect(!ClockerPinRule.isValid("123") && !ClockerPinRule.isValid("12a4") && !ClockerPinRule.isValid("١٢٣٥") && ClockerPinRule.isValid("8902"))
        for _ in 0..<200 { #expect(ClockerPinRule.isValid(ClockerPinRule.suggestion())) }
    }

    @Test func setsThePinAgainstTheVersionShownAndRetriesUnknownWithTheSameOperation() async throws {
        let transport = StubTransport()
        let store = store(transport)
        transport.on("GET", Self.base + "/clocker-pin", 200, #"{"apiVersion":1,"state":"ready","employeeId":"6","configured":true,"version":3}"#)
        await store.loadPin()
        #expect(await store.setPin("1234") == .failure(.invalid))
        transport.on("POST", Self.base + "/clocker-pin", 202, #"{"apiVersion":1,"state":"unknown"}"#)
        Task { try? await Task.sleep(for: .milliseconds(150)); transport.on("POST", Self.base + "/clocker-pin", 200, #"{"apiVersion":1,"state":"done","version":4}"#) }
        #expect(await store.setPin("8902") == .success(.done(id: nil)))
        let sent = transport.calls(Self.base + "/clocker-pin").filter { $0.method == "POST" }.map(\.json)
        #expect(sent.count >= 2 && Set(sent.map { $0["operationId"] as? String }).count == 1)
        #expect(sent[0]["pin"] as? String == "8902" && sent[0]["expectedVersion"] as? Int == 3)
        transport.on("POST", Self.base + "/clocker-pin", 422, #"{"apiVersion":1,"state":"refused","reason":"pin_taken"}"#)
        #expect(await store.setPin("5830") == .success(.refused(reason: "pin_taken")))
    }

    @Test func aResetCodeBecomesTheWebsLinkAndIsForgottenWhenItExpires() async throws {
        let transport = StubTransport()
        let store = store(transport)
        let code = String(repeating: "A", count: 42) + "E"
        transport.on("POST", Self.base + "/recovery", 200, #"{"apiVersion":1,"state":"done","employeeId":"6","code":"\#(code)","expiresAt":"2026-12-07T12:15:00.000Z"}"#)
        #expect(await store.issueResetCode(attestation: "short") == .failure(.invalid))
        guard case .success(.issued(let issued)) = await store.issueResetCode(attestation: "  Checked their badge in person.  ") else { Issue.record("expected a code"); return }
        #expect(issued.link?.absoluteString == "http://127.0.0.1:1/reset-access#proof=\(code)")
        #expect(transport.calls(Self.base + "/recovery").first?.json["attestation"] as? String == "Checked their badge in person.")
        let before = Date(timeIntervalSince1970: 1_796_644_400)  // 2026-12-07T11:53:20Z
        #expect(store.currentResetCode(now: before)?.code == code)
        #expect(store.currentResetCode(now: issued.expiresAt) == nil)
        store.forget()
        #expect(store.currentResetCode(now: before) == nil)
        transport.on("POST", Self.base + "/recovery", 422, #"{"apiVersion":1,"state":"refused","reason":"self"}"#)
        #expect(await store.issueResetCode(attestation: "Checked my own badge.") == .success(.refused(reason: "self")))
        transport.on("POST", Self.base + "/recovery", 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        #expect(await store.issueResetCode(attestation: "Checked their badge in person.") == .failure(.unavailable))
        #expect(store.resetCode == nil)
    }

    @Test func aCodeThatArrivesAfterTheAppLetItGoIsDropped() async throws {
        let transport = StubTransport()
        let store = store(transport)
        let code = String(repeating: "B", count: 42) + "E"
        transport.on("POST", Self.base + "/recovery", 200, #"{"apiVersion":1,"state":"done","employeeId":"6","code":"\#(code)","expiresAt":"2099-12-07T12:15:00.000Z"}"#)
        transport.hold("POST", Self.base + "/recovery")
        let issuing = Task { await store.issueResetCode(attestation: "Checked their badge in person.") }
        while transport.calls(Self.base + "/recovery").isEmpty { try await Task.sleep(for: .milliseconds(5)) }
        // The app leaves the foreground while the request is in flight.
        store.forget()
        transport.release("POST", Self.base + "/recovery")
        #expect(await issuing.value == .success(.dropped))
        #expect(store.resetCode == nil && store.currentResetCode() == nil)
        // The next one, with the app in front, is kept.
        guard case .success(.issued) = await store.issueResetCode(attestation: "Checked their badge in person.") else { Issue.record("expected a code"); return }
        #expect(store.currentResetCode()?.code == code)
    }
}
