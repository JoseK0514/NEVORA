import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct HoursExportTests {
    func store(_ transport: StubTransport, folder: URL) -> HoursExportStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "OWNER", role: .owner))
        return HoursExportStore(app: AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t")), folder: folder)
    }

    @Test func takesOneToThirtyOneRealDays() {
        #expect(HoursExportRequest(startDate: "2026-12-01", endDate: "2026-12-31", language: .en).problem == nil)
        #expect(HoursExportRequest(startDate: "2026-12-07", endDate: "2026-12-07", language: .es).problem == nil)
        #expect(HoursExportRequest(startDate: "2026-12-01", endDate: "2027-01-01", language: .en).problem == "period")
        #expect(HoursExportRequest(startDate: "2026-12-07", endDate: "2026-12-06", language: .en).problem == "period")
        #expect(HoursExportRequest(startDate: "2026-02-30", endDate: "2026-03-01", language: .en).problem == "date")
        #expect(HoursExportRequest(startDate: "12/01/2026", endDate: "2026-12-02", language: .en).problem == "date")
    }

    @Test func writesTheWebsFileForTheShareSheetAndClearsIt() async throws {
        let transport = StubTransport()
        let folder = FileManager.default.temporaryDirectory.appending(path: "hx-\(UUID().uuidString)", directoryHint: .isDirectory)
        let store = store(transport, folder: folder)
        let path = "/api/mobile/v1/owner/hours-export/2026-12-01/2026-12-07/es"
        transport.on("GET", path, 200, "\u{FEFF}\"model_version\",\"workspace_id\"\r\n\"1\",\"w\"\r\n")
        let file = try await store.export(HoursExportRequest(startDate: "2026-12-01", endDate: "2026-12-07", language: .es)).get()
        #expect(file.lastPathComponent == "nevora-reports-2026-12-01-2026-12-07.csv")
        #expect(try String(contentsOf: file, encoding: .utf8).contains("model_version"))
        transport.on("GET", path, 403, #"{"apiVersion":1,"state":"denied"}"#)
        if case .success = await store.export(HoursExportRequest(startDate: "2026-12-01", endDate: "2026-12-07", language: .es)) { Issue.record("a refused export must fail") }
        // A period the server would refuse never leaves the phone.
        let sent = transport.calls(path).count
        #expect(await store.export(HoursExportRequest(startDate: "2026-12-01", endDate: "2027-01-05", language: .en)) == .failure(.invalid))
        #expect(transport.calls(path).count == sent)
        store.clear()
        #expect(!FileManager.default.fileExists(atPath: folder.path))
    }
}
