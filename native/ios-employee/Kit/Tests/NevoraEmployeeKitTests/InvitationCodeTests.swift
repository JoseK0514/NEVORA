import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Invite by QR code (docs/native/phase-4-plan.md, decision 11) against a stub of the proposed native route. Fictional
/// people and companies only; the proof below is a dummy of the right shape.
@MainActor
struct InvitationCodeTests {
    let path = "/api/mobile/v1/owner/team/8/invitation/link"
    let proof = String(repeating: "Q", count: 42) + "A"
    var link: String { "https://north-bakery.example.invalid/activate#proof=\(proof)" }

    func loaded() async -> (TeamStore, StubTransport) {
        let (_, store, transport) = TeamTests().signedIn()
        transport.on("GET", "/api/mobile/v1/owner/team/8", 200, TeamTests.person(TeamTests.invitable))
        await store.loadPerson("8")
        return (store, transport)
    }

    @Test func returnsTheLinkToShowAndSendsTheVersionsShown() async throws {
        let (store, transport) = await loaded()
        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"done","link":"\#(link)","expiresAt":"2026-12-14T10:00:00.000Z"}"#)
        let result = await store.makeInvitationCode(for: "8")
        guard case .success(.ready(let code)) = result else { Issue.record("Expected a code, got \(result)"); return }
        #expect(code.url.absoluteString == link)
        #expect(code.expiresAt == ISO8601DateFormatter().date(from: "2026-12-14T10:00:00Z"))
        let body = try #require(transport.calls(path).first?.json)
        #expect(body["action"] as? String == "ISSUE")
        #expect(body["expectedEmployeeVersion"] as? String == "v3")
        #expect(body["expectedInvitationRevision"] as? Int == 0)
        // The person reloads, so the card shows the new invitation.
        #expect(transport.calls("/api/mobile/v1/owner/team/8").count == 2)
        #expect(store.inviting == nil)
    }

    @Test func neverPrintsTheLink() async {
        let code = InvitationCode(link: link, expiresAt: .now)!
        #expect(!String(describing: code).contains(proof))
        #expect(!String(reflecting: code).contains(proof))
        #expect(!"\(InvitationCodeOutcome.ready(code))".contains(proof))
    }

    @Test func drawsOnlyAnActivationLink() {
        #expect(InvitationCode(link: link, expiresAt: .now) != nil)
        #expect(InvitationCode(link: "http://127.0.0.1:4880/activate#proof=\(proof)", expiresAt: .now) != nil)
        #expect(InvitationCode(link: "http://north-bakery.example.invalid/activate#proof=\(proof)", expiresAt: .now) == nil)
        #expect(InvitationCode(link: "https://north-bakery.example.invalid/reset-access#proof=\(proof)", expiresAt: .now) == nil)
        #expect(InvitationCode(link: "https://north-bakery.example.invalid/activate#proof=short", expiresAt: .now) == nil)
        #expect(InvitationCode(link: proof, expiresAt: .now) == nil)
    }

    @Test func aLostReplyIsReplayedAndTheLinkIsntShownTwice() async {
        let (store, transport) = await loaded()
        transport.drop("POST", path)
        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"done","link":null,"expiresAt":"2026-12-14T10:00:00.000Z"}"#)
        #expect(await store.makeInvitationCode(for: "8") == .success(.notShown))
        let ids = transport.calls(path).compactMap { $0.json["operationId"] as? String }
        #expect(ids.count == 2 && Set(ids).count == 1)
    }

    @Test func aMalformedLinkIsntDrawn() async {
        let (store, transport) = await loaded()
        transport.on("POST", path, 200, #"{"apiVersion":1,"state":"done","link":"https://elsewhere.example.invalid/login","expiresAt":"2026-12-14T10:00:00.000Z"}"#)
        #expect(await store.makeInvitationCode(for: "8") == .success(.notShown))
    }

    @Test func saysWhenTheServerRefuses() async {
        let (store, transport) = await loaded()
        transport.on("POST", path, 429, #"{"apiVersion":1,"state":"limited","retryAfterSeconds":300}"#)
        #expect(await store.makeInvitationCode(for: "8") == .success(.limited(retryAfterSeconds: 300)))
        transport.on("POST", path, 409, #"{"apiVersion":1,"state":"changed","reason":"invitation_changed"}"#)
        #expect(await store.makeInvitationCode(for: "8") == .success(.changed))
        transport.on("POST", path, 503, #"{"apiVersion":1,"state":"unavailable","reason":"qr_unavailable"}"#)
        #expect(await store.makeInvitationCode(for: "8") == .success(.off))
        transport.on("POST", path, 404, "<html>Not found</html>")
        #expect(await store.makeInvitationCode(for: "8") == .success(.off))
        transport.on("POST", path, 404, #"{"apiVersion":1,"state":"not_found"}"#)
        #expect(await store.makeInvitationCode(for: "8") == .failure(.notFound))
    }

    @Test func needsThePersonOnScreen() async {
        let (_, store, _) = TeamTests().signedIn()
        #expect(await store.makeInvitationCode(for: "8") == .failure(.invalid))
    }
}
