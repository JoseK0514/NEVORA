import CryptoKit
import Foundation
import Observation

/// My pay (Dec 10, 2026): the pay stub PDFs the Owner uploaded on the web, listed for the signed-in Employee
/// (GET /employee/pay/statements) and opened one at a time (GET /employee/pay/statements/{id}). NEVORA doesn't run
/// payroll or calculate pay; a stub is the payroll provider's own document. Nothing here reaches a notification, widget
/// or the Lock Screen.
public struct PayStub: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let id: String
    /// Who issued it (the payroll provider or the company), when the Owner said.
    public let issuer: String?
    public let reference: String?
    /// The pay period and payday, workplace dates ("2035-12-05").
    public let startDate: String
    public let endDate: String
    public let payday: String
    public let issuedAt: Date?
    /// SHA-256 of the PDF's bytes, checked when it arrives.
    public let sha256: String

    enum CodingKeys: String, CodingKey { case id, issuer, reference, startDate, endDate, payday, issuedAt, sha256 }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        issuer = try c.decodeIfPresent(String.self, forKey: .issuer)
        reference = try c.decodeIfPresent(String.self, forKey: .reference)
        startDate = try c.decode(String.self, forKey: .startDate)
        endDate = try c.decode(String.self, forKey: .endDate)
        payday = try c.decode(String.self, forKey: .payday)
        issuedAt = try c.decodeIfPresent(String.self, forKey: .issuedAt).flatMap {
            ISO8601DateFormatter.fractional.date(from: $0) ?? ISO8601DateFormatter.plain.date(from: $0)
        }
        sha256 = try c.decode(String.self, forKey: .sha256).lowercased()
    }

    public init(id: String, issuer: String? = nil, reference: String? = nil, startDate: String, endDate: String, payday: String,
                issuedAt: Date? = nil, sha256: String = String(repeating: "0", count: 64)) {
        self.id = id; self.issuer = issuer; self.reference = reference; self.startDate = startDate; self.endDate = endDate
        self.payday = payday; self.issuedAt = issuedAt; self.sha256 = sha256
    }

    /// The file's name on the phone: the payday only, never a person or an amount.
    public var filename: String { "pay-stub-\(payday).pdf" }
}

public struct PayStubPage: Equatable, Sendable {
    public let stubs: [PayStub]
    public let olderCursor: String?
}

struct PayStubPageReply: Decodable {
    let stubs: [LossyPayStub]
    let olderCursor: String?
}

/// One stub the app can't read leaves the list instead of failing all of it.
struct LossyPayStub: Decodable {
    let value: PayStub?
    init(from decoder: Decoder) throws { value = try? PayStub(from: decoder) }
}

extension APIClient {
    static let payStubsPath = "api/mobile/v1/employee/pay/statements"

    /// The person's stubs, newest first; `older` is the cursor from the page before. Throws `.notFound` while pay stubs
    /// are turned off (or the server doesn't have this route yet).
    public func payStubs(older: String? = nil) async throws -> PayStubPage {
        let path = older.map { Self.payStubsPath + "/older/" + Self.pathSegment($0) } ?? Self.payStubsPath
        let (data, status) = try await perform(path, method: "GET", body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        guard let reply = try? JSONDecoder.nevora.decode(PayStubPageReply.self, from: data) else { throw APIError.unavailable }
        return PayStubPage(stubs: reply.stubs.compactMap(\.value), olderCursor: reply.olderCursor)
    }

    /// The stub's PDF, checked against the digest the list gave: a file that doesn't match is never shown.
    public func payStubDocument(_ stub: PayStub) async throws -> Data {
        let (data, status) = try await perform(Self.payStubsPath + "/" + Self.pathSegment(stub.id), method: "GET",
                                               body: Optional<String>.none, authorized: true)
        guard status == 200 else { throw Self.error(status: status, data: data) }
        guard data.starts(with: Data("%PDF-".utf8)), PayStubFile.digest(data) == stub.sha256 else { throw APIError.unavailable }
        return data
    }
}

/// Where an opened stub lives while it's on screen: one protected file in its own temporary folder, removed on close and
/// at launch.
public enum PayStubFile {
    public static let folder = FileManager.default.temporaryDirectory.appending(path: "pay-stubs", directoryHint: .isDirectory)

    static func digest(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }

    /// Writes the PDF readable only while the phone is unlocked, excluded from backups.
    public static func write(_ data: Data, named name: String, in folder: URL = folder) throws -> URL {
        try? FileManager.default.removeItem(at: folder)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true,
                                                attributes: [.protectionKey: FileProtectionType.complete])
        var file = folder.appending(path: name)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? file.setResourceValues(values)
        return file
    }

    /// Removes every opened stub from the phone.
    public static func sweep(folder: URL = folder) { try? FileManager.default.removeItem(at: folder) }
}

/// My pay for one Employee: the list, older pages, and opening one stub.
@MainActor @Observable
public final class PayStubsStore {
    public private(set) var list: Loadable<[PayStub]> = .idle
    /// Pay stubs are turned off for the company (the payroll flag or the Pay statements module).
    public private(set) var off = false
    public private(set) var olderCursor: String?
    public private(set) var loadingOlder = false
    /// The stub being fetched to open.
    public private(set) var opening: String?
    let app: AppModel
    let folder: URL

    public init(app: AppModel, folder: URL = PayStubFile.folder) { self.app = app; self.folder = folder }

    public func load() async {
        list = .loading(previous: list.value)
        do {
            let page = try await app.client.payStubs()
            off = false
            olderCursor = page.olderCursor
            list = .loaded(page.stubs)
        } catch APIError.notFound {
            off = true
            olderCursor = nil
            list = .loaded([])
        } catch let error as APIError {
            app.handle(error)
            list = .failed(error, previous: list.value)
        } catch is CancellationError { list = .cancelled(previous: list.value) }
        catch { list = .failed(.unavailable, previous: list.value) }
    }

    /// The next 100. A failure keeps what's on screen and the cursor, so Show more can be tapped again.
    @discardableResult
    public func loadOlder() async -> APIError? {
        guard let cursor = olderCursor, !loadingOlder, let current = list.value else { return nil }
        loadingOlder = true
        defer { loadingOlder = false }
        do {
            let page = try await app.client.payStubs(older: cursor)
            let known = Set(current.map(\.id))
            list = .loaded(current + page.stubs.filter { !known.contains($0.id) })
            olderCursor = page.olderCursor
            return nil
        } catch let error as APIError { app.handle(error); return error }
        catch { return .unavailable }
    }

    /// Fetches the stub and writes it to a protected temporary file for the viewer. Close with `close()`.
    public func open(_ stub: PayStub) async -> Result<URL, APIError> {
        guard opening == nil else { return .failure(.invalid) }
        opening = stub.id
        defer { opening = nil }
        do {
            let data = try await app.client.payStubDocument(stub)
            return .success(try PayStubFile.write(data, named: stub.filename, in: folder))
        } catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Removes the opened stub from the phone.
    public func close() { PayStubFile.sweep(folder: folder) }
}
