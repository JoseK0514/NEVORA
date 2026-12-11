import CryptoKit
import Foundation
import Testing
@testable import NevoraEmployeeKit

/// My pay with fictional stubs only: a made-up PDF, no real pay document.
@MainActor
struct PayStubsTests {
    static let base = "/api/mobile/v1/employee/pay/statements"
    static let pdf = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"
    static var digest: String { SHA256.hash(data: Data(pdf.utf8)).map { String(format: "%02x", $0) }.joined() }
    static let first = "11111111-1111-4111-8111-111111111111"
    static let second = "22222222-2222-4222-8222-222222222222"

    static func stub(_ id: String, payday: String, sha: String = digest) -> String {
        #"{"id":"\#(id)","issuer":"Fictional Payroll Co","reference":null,"startDate":"2035-11-01","endDate":"2035-11-15","payday":"\#(payday)","issuedAt":"2035-11-20T12:00:00.000Z","sha256":"\#(sha)"}"#
    }

    static func page(_ stubs: [String], older: String? = nil) -> String {
        #"{"apiVersion":1,"state":"ready","stubs":[\#(stubs.joined(separator: ","))],"olderCursor":\#(older.map { "\"\($0)\"" } ?? "null")}"#
    }

    func store(_ transport: StubTransport, folder: URL) -> PayStubsStore {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAEMP", role: .employee))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport,
                                             tokens: tokens, appVersion: "t"))
        return PayStubsStore(app: app, folder: folder)
    }

    func folder() -> URL { FileManager.default.temporaryDirectory.appending(path: "pay-stubs-test-\(UUID().uuidString)", directoryHint: .isDirectory) }

    @Test func listsStubsDropsOneItCantReadAndPagesOlder() async {
        let transport = StubTransport()
        let store = store(transport, folder: folder())
        transport.on("GET", Self.base, 200, Self.page([Self.stub(Self.second, payday: "2035-12-05"), #"{"id":"broken"}"#], older: "eyJpZCI6IngifQ"))
        await store.load()
        #expect(store.list.value?.map(\.id) == [Self.second])
        #expect(store.list.value?.first?.issuer == "Fictional Payroll Co")
        #expect(store.list.value?.first?.issuedAt != nil)
        #expect(store.olderCursor == "eyJpZCI6IngifQ")
        transport.on("GET", Self.base + "/older/eyJpZCI6IngifQ", 200, Self.page([Self.stub(Self.first, payday: "2035-11-20"), Self.stub(Self.second, payday: "2035-12-05")]))
        #expect(await store.loadOlder() == nil)
        #expect(store.list.value?.map(\.id) == [Self.second, Self.first], "Older stubs follow, without repeats")
        #expect(store.olderCursor == nil)
    }

    @Test func turnedOffReadsAsOffAndAnOutageKeepsTheList() async {
        let transport = StubTransport()
        let store = store(transport, folder: folder())
        transport.on("GET", Self.base, 404, #"{"apiVersion":1,"state":"unsupported"}"#)
        await store.load()
        #expect(store.off && store.list.value == [])
        transport.on("GET", Self.base, 200, Self.page([Self.stub(Self.first, payday: "2035-11-20")]))
        await store.load()
        #expect(!store.off && store.list.value?.count == 1)
        transport.on("GET", Self.base, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        await store.load()
        #expect(store.list.error == .unavailable && store.list.value?.count == 1, "The last list stays with a note")
    }

    @Test func opensAMatchingPdfIntoAProtectedFileAndRemovesItOnClose() async throws {
        let transport = StubTransport()
        let place = folder()
        let store = store(transport, folder: place)
        let stub = PayStub(id: Self.first, startDate: "2035-11-01", endDate: "2035-11-15", payday: "2035-11-20", sha256: Self.digest)
        transport.on("GET", Self.base + "/" + Self.first, 200, Self.pdf)
        guard case .success(let file) = await store.open(stub) else { Issue.record("open"); return }
        #expect(file.lastPathComponent == "pay-stub-2035-11-20.pdf")
        #expect(try Data(contentsOf: file) == Data(Self.pdf.utf8))
        let values = try file.resourceValues(forKeys: [.isExcludedFromBackupKey])
        #expect(values.isExcludedFromBackup == true)
        store.close()
        #expect(!FileManager.default.fileExists(atPath: file.path))
    }

    @Test func refusesAFileThatIsntTheListedPdf() async {
        let transport = StubTransport()
        let place = folder()
        let store = store(transport, folder: place)
        let stub = PayStub(id: Self.first, startDate: "2035-11-01", endDate: "2035-11-15", payday: "2035-11-20", sha256: String(repeating: "f", count: 64))
        transport.on("GET", Self.base + "/" + Self.first, 200, Self.pdf)
        #expect(await store.open(stub) == .failure(.unavailable), "A digest that doesn't match is never shown")
        let html = PayStub(id: Self.second, startDate: "2035-11-01", endDate: "2035-11-15", payday: "2035-11-20", sha256: Self.digest)
        transport.on("GET", Self.base + "/" + Self.second, 200, "<html>")
        #expect(await store.open(html) == .failure(.unavailable))
        transport.on("GET", Self.base + "/" + Self.first, 404, #"{"apiVersion":1,"state":"not_found"}"#)
        #expect(await store.open(stub) == .failure(.notFound))
        #expect(!FileManager.default.fileExists(atPath: place.path), "Nothing was written")
    }
}
