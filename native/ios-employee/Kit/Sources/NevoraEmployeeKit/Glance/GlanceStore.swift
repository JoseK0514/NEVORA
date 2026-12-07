import Foundation

/// Where the glance snapshot lives. The app and its extensions share the App Group file; tests use memory.
public protocol GlanceStore: Sendable {
    /// The saved snapshot, or nil when there is none, it can't be read, or a newer app version wrote it.
    func read() -> GlanceSnapshot?
    func save(_ snapshot: GlanceSnapshot) throws
    func clear()
}

public extension GlanceStore {
    /// The saved snapshot only when it belongs to this person, so a reader never shows someone else's shifts.
    func read(for employeeId: String) -> GlanceSnapshot? {
        guard let snapshot = read(), snapshot.employeeId == employeeId else { return nil }
        return snapshot
    }
}

public enum GlanceCoding {
    public static func encode(_ snapshot: GlanceSnapshot) throws -> Data {
        let encoder = JSONEncoder.nevora
        return try encoder.encode(snapshot)
    }

    /// Nil for unreadable data and for a version this build doesn't know.
    public static func decode(_ data: Data) -> GlanceSnapshot? {
        guard let snapshot = try? JSONDecoder.nevora.decode(GlanceSnapshot.self, from: data),
              snapshot.version <= GlanceSnapshot.currentVersion else { return nil }
        return snapshot
    }
}

/// One JSON file in the App Group container, written atomically. On iOS it is readable after the first unlock, so
/// widgets can draw while the phone is locked but not straight after a restart.
public struct FileGlanceStore: GlanceStore {
    public let url: URL

    public init(url: URL) { self.url = url }

    /// The shared container's file, or nil when this build has no App Group (the entitlement isn't on yet).
    public init?(appGroup: String) {
        guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return nil }
        url = folder.appendingPathComponent("glance-v1.json")
    }

    public func read() -> GlanceSnapshot? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return GlanceCoding.decode(data)
    }

    public func save(_ snapshot: GlanceSnapshot) throws {
        let data = try GlanceCoding.encode(snapshot)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: [.atomic])
        #endif
    }

    public func clear() { try? FileManager.default.removeItem(at: url) }
}

public final class MemoryGlanceStore: GlanceStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    public init(_ snapshot: GlanceSnapshot? = nil) { data = snapshot.flatMap { try? GlanceCoding.encode($0) } }
    public func read() -> GlanceSnapshot? { lock.withLock { data }.flatMap(GlanceCoding.decode) }
    public func save(_ snapshot: GlanceSnapshot) throws { let encoded = try GlanceCoding.encode(snapshot); lock.withLock { data = encoded } }
    public func clear() { lock.withLock { data = nil } }
    /// The raw bytes, for tests that check what reaches the disk.
    public var raw: Data? { lock.withLock { data } }
}

/// The App Group shared by the app and its extensions, from the bundle ID: `group.` plus the app's ID, so development
/// and production builds never read each other's snapshot.
public enum GlanceGroup {
    public static func identifier(appBundleId: String) -> String {
        var id = appBundleId
        for suffix in [".widgets", ".notification-service"] where id.hasSuffix(suffix) { id.removeLast(suffix.count) }
        return "group." + id
    }
}
