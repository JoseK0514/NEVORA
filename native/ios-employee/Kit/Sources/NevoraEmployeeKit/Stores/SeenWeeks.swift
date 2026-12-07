import Foundation

/// The schedule revision a person last looked at, per week, on this phone (Phase 1, Dec 6, 2026). Schedule marks
/// changed shifts until the person has seen the revision that changed them. Revision IDs are opaque version labels;
/// nothing else is kept, and each person on the phone has their own record.
/// UserDefaults is thread-safe, so sharing one is safe.
public struct SeenWeeks: @unchecked Sendable {
    let defaults: UserDefaults
    /// Enough for the pager's thirteen weeks and a few more.
    static let limit = 30

    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    private func key(_ person: String) -> String { "nevora.schedule.seen.\(person)" }

    public func revision(person: String, week: String) -> String? {
        (defaults.dictionary(forKey: key(person)) as? [String: String])?[week]
    }

    public func record(person: String, week: String, revision: String) {
        var seen = (defaults.dictionary(forKey: key(person)) as? [String: String]) ?? [:]
        seen[week] = revision
        // Keep the latest weeks; ISO dates sort in time order.
        if seen.count > Self.limit { for old in seen.keys.sorted().prefix(seen.count - Self.limit) { seen[old] = nil } }
        defaults.set(seen, forKey: key(person))
    }
}
