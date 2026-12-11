import Foundation

/// Unsaved Availability edits kept on this phone, so closing the app or a restart doesn't throw them away (Codex review,
/// Dec 11, 2026). They belong to one Employee at one workplace: another person's sign-in, or the same person at another
/// company, never sees them. Signing out deletes them; a session the server ended keeps them for the same person, as
/// requests waiting on this phone are kept.
public struct SavedAvailabilityDrafts: Codable, Equatable, Sendable {
    public let employeeId: String
    public let workplace: String?
    public let savedAt: Date
    /// By selection: "normal" for the usual week, or a week's Monday.
    public let drafts: [String: AvailabilityDraft]
    public let showingUsual: Bool
    /// Edits older than this are dropped: a week's hours that old are no longer worth bringing back.
    public static let keptFor: TimeInterval = 14 * 24 * 3600

    public init(employeeId: String, workplace: String?, savedAt: Date, drafts: [String: AvailabilityDraft], showingUsual: Bool) {
        self.employeeId = employeeId; self.workplace = workplace; self.savedAt = savedAt
        self.drafts = drafts; self.showingUsual = showingUsual
    }
}

/// Where unsaved Availability edits live. The app keeps one file in its own container; tests use memory.
public protocol AvailabilityDraftStore: Sendable {
    func read() -> SavedAvailabilityDrafts?
    func save(_ saved: SavedAvailabilityDrafts) throws
    func clear()
}

extension AvailabilityDraftStore {
    /// The edits this person left at this workplace, if they're recent enough.
    func read(for employeeId: String, workplace: String?, now: Date = .now) -> SavedAvailabilityDrafts? {
        guard let saved = read(), saved.employeeId == employeeId, saved.workplace == workplace,
              now.timeIntervalSince(saved.savedAt) < SavedAvailabilityDrafts.keptFor else { return nil }
        return saved
    }
}

enum AvailabilityDraftCoding {
    static func encode(_ saved: SavedAvailabilityDrafts) throws -> Data { try JSONEncoder.nevora.encode(saved) }
    static func decode(_ data: Data) -> SavedAvailabilityDrafts? { try? JSONDecoder.nevora.decode(SavedAvailabilityDrafts.self, from: data) }
}

/// One JSON file in Application Support, written atomically, readable after the first unlock and never backed up.
public struct FileAvailabilityDraftStore: AvailabilityDraftStore {
    public let url: URL

    public init(url: URL) { self.url = url }

    public init() {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        url = folder.appendingPathComponent("availability-drafts-v1.json")
    }

    public func read() -> SavedAvailabilityDrafts? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return AvailabilityDraftCoding.decode(data)
    }

    public func save(_ saved: SavedAvailabilityDrafts) throws {
        guard !saved.drafts.isEmpty || saved.showingUsual else { return clear() }
        let data = try AvailabilityDraftCoding.encode(saved)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: [.atomic])
        #endif
        var location = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? location.setResourceValues(values)
    }

    public func clear() { try? FileManager.default.removeItem(at: url) }
}

public final class MemoryAvailabilityDraftStore: AvailabilityDraftStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    public init(_ saved: SavedAvailabilityDrafts? = nil) { data = saved.flatMap { try? AvailabilityDraftCoding.encode($0) } }
    public func read() -> SavedAvailabilityDrafts? { lock.withLock { data }.flatMap(AvailabilityDraftCoding.decode) }
    public func save(_ saved: SavedAvailabilityDrafts) throws {
        let encoded = try AvailabilityDraftCoding.encode(saved)
        lock.withLock { data = saved.drafts.isEmpty && !saved.showingUsual ? nil : encoded }
    }
    public func clear() { lock.withLock { data = nil } }
}
