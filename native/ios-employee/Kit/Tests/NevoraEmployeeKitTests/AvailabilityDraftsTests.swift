import Foundation
import Testing
@testable import NevoraEmployeeKit

/// Unsaved Availability edits (Codex review, Dec 11, 2026): kept on the phone across a restart, for the same Employee at
/// the same workplace only, dropped when too old, and deleted on sign-out.
@MainActor
struct AvailabilityDraftsTests {
    let origin = BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!
    static let monday = AvailabilityWindow(dayOfWeek: 1, startTime: "09:00", endTime: "17:00")

    func make(_ drafts: AvailabilityDraftStore) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "AUDIT-E", role: .employee))
        let transport = StubTransport()
        transport.on("GET", "/api/mobile/v1/employee/me", 200, Fixtures.me)
        transport.on("GET", "/api/mobile/v1/employee/time-off", 200, TimeOffTests.list)
        let app = AppModel(client: APIClient(origin: origin, transport: transport, tokens: tokens, appVersion: "t"), availabilityDrafts: drafts)
        await app.launch()
        return app
    }

    @Test func anEditComesBackAfterARestartForTheSamePerson() async throws {
        let saved = MemoryAvailabilityDraftStore()
        let first = AvailabilityStore(app: await make(saved))
        first.drafts["normal"] = AvailabilityDraft(windows: [Self.monday], basis: "a1")
        first.showingUsual = true
        let person = try #require(saved.read()?.employeeId)

        let again = AvailabilityStore(app: await make(saved))
        #expect(again.drafts["normal"] == AvailabilityDraft(windows: [Self.monday], basis: "a1"))
        #expect(again.showingUsual)
        #expect(saved.read(for: person, workplace: "https://b.example.invalid") == nil, "Another workplace sees nothing")

        again.drafts["normal"] = nil
        again.showingUsual = false
        #expect(saved.read() == nil, "Saved or undone: nothing left on the phone")
    }

    @Test func someoneElsesOrAnOldEditIsDeletedNotShown() async {
        let other = MemoryAvailabilityDraftStore(SavedAvailabilityDrafts(employeeId: "OTHER", workplace: nil, savedAt: .now,
                                                                          drafts: ["normal": AvailabilityDraft(windows: [Self.monday], basis: "a1")], showingUsual: true))
        let mine = AvailabilityStore(app: await make(other))
        #expect(mine.drafts.isEmpty && !mine.showingUsual)
        #expect(other.read() == nil)

        let app = await make(MemoryAvailabilityDraftStore())
        let person = app.me?.employee.id ?? ""
        let old = MemoryAvailabilityDraftStore(SavedAvailabilityDrafts(employeeId: person, workplace: nil, savedAt: .now.addingTimeInterval(-15 * 24 * 3600),
                                                                        drafts: ["normal": AvailabilityDraft(windows: [Self.monday], basis: "a1")], showingUsual: false))
        let stale = AvailabilityStore(app: await make(old))
        #expect(stale.drafts.isEmpty, "Two weeks on, an edit isn't brought back")
    }

    @Test func signingOutDeletesThem() async {
        let saved = MemoryAvailabilityDraftStore()
        let app = await make(saved)
        AvailabilityStore(app: app).drafts["normal"] = AvailabilityDraft(windows: [Self.monday], basis: "a1")
        #expect(saved.read() != nil)
        await app.signOut()
        #expect(saved.read() == nil)
    }
}
