import ActivityKit
import Foundation
import Observation
import NevoraEmployeeKit

/// The "On shift" Live Activity on this iPhone (docs/native/phase-3-plan.md, feature 3).
///
/// NEVORA starts and updates it by push when the Clocker records a punch, using the tokens this class reports. While
/// the app is open it also keeps the activity in step with Hours now, so it works before the server sends pushes and
/// catches a push iOS dropped. A person who swipes it away for a shift doesn't see it again for that shift, and the
/// switch in More turns it off for this iPhone.
@MainActor @Observable
final class LiveActivityCenter {
    /// The person's choice for this iPhone; on unless they turned it off in More.
    private(set) var enabled = true
    /// iOS's own switch for NEVORA's Live Activities (Settings › NEVORA).
    private(set) var allowedByiOS = true
    private var employeeId: String?
    private var client: APIClient?
    private var watching: Task<Void, Never>?
    private var watchedActivities: Set<String> = []
    private let keys: PushKeyStore
    private let memory: PushMemory
    private let defaults: UserDefaults

    init(keys: PushKeyStore, memory: PushMemory, defaults: UserDefaults = .standard) {
        self.keys = keys; self.memory = memory; self.defaults = defaults
    }

    private func key(_ name: String) -> String { "nevora.liveActivity.\(employeeId ?? "-").\(name)" }

    /// An Employee is signed in: start watching for tokens. Owners have no On shift activity.
    func start(employeeId: String, client: APIClient) {
        guard self.employeeId != employeeId else { return }
        stop()
        self.employeeId = employeeId; self.client = client
        enabled = !defaults.bool(forKey: key("off"))
        allowedByiOS = ActivityAuthorizationInfo().areActivitiesEnabled
        guard enabled else { return }
        watching = Task { [weak self] in await self?.watch() }
    }

    /// Sign-out or a session that ended: stop listening and take every On shift activity off the Lock Screen.
    func stop() {
        watching?.cancel(); watching = nil
        watchedActivities = []
        employeeId = nil; client = nil
        Task { await Self.end(except: nil) }
    }

    /// The switch in More. Off ends any running activity and asks NEVORA to forget this iPhone's tokens.
    func setEnabled(_ on: Bool) async {
        guard employeeId != nil, let client else { return }
        defaults.set(!on, forKey: key("off"))
        enabled = on
        if on {
            watching = Task { [weak self] in await self?.watch() }
        } else {
            watching?.cancel(); watching = nil; watchedActivities = []
            await Self.end(except: nil)
            _ = await client.stopLiveActivity()
        }
    }

    func refreshAuthorization() { allowedByiOS = ActivityAuthorizationInfo().areActivitiesEnabled }

    // MARK: Following Hours now

    /// Starts, updates or ends the activity to match the open punch the app just read.
    func sync(with now: HoursNow) {
        guard enabled, employeeId != nil else { return }
        guard let entry = now.current, let state = OnShiftState(entry: entry) else {
            // Clocked out: the server's end push may not have arrived.
            Task { await Self.end(except: nil) }
            return
        }
        let content = ActivityContent(state: state, staleDate: state.clockedInAt.addingTimeInterval(OnShiftState.liveActivityLimit))
        let showing = Activity<OnShiftAttributes>.activities.contains {
            $0.attributes.entryId == entry.id && ($0.activityState == .active || $0.activityState == .stale)
        }
        Task { await Self.end(except: entry.id) }
        if showing {
            Task { await Self.update(entry.id, to: content) }
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled, !defaults.bool(forKey: key("dismissed.\(entry.id)")),
              !state.pastLiveActivityLimit(at: .now) else { return }
        let attributes = OnShiftAttributes(locationName: entry.locationName, entryId: entry.id)
        // With push, NEVORA can update it on breaks and clock-out; a build without push still shows it while the app is in use.
        let id = (try? Activity.request(attributes: attributes, content: content, pushType: .token))?.id
            ?? (try? Activity.request(attributes: attributes, content: content, pushType: nil))?.id
        if let id { follow(id, entryId: entry.id) }
    }

    /// Ends every On shift activity except the one for `entryId`.
    nonisolated private static func end(except entryId: String?) async {
        for activity in Activity<OnShiftAttributes>.activities where activity.attributes.entryId != entryId {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    nonisolated private static func update(_ entryId: String, to content: ActivityContent<OnShiftState>) async {
        for activity in Activity<OnShiftAttributes>.activities where activity.attributes.entryId == entryId && activity.content.state != content.state {
            await activity.update(content)
        }
    }

    // MARK: Tokens

    private func watch() async {
        let report: @Sendable (LiveActivityToken) async -> Void = { [weak self] token in await self?.report(token) }
        let follow: @Sendable (String, String) async -> Void = { [weak self] id, entry in await self?.follow(id, entryId: entry) }
        for (id, entry) in Self.running() { self.follow(id, entryId: entry) }
        await withTaskGroup(of: Void.self) { group in
            if #available(iOS 17.2, *) {
                group.addTask { await Self.startTokens(report) }
            }
            group.addTask { await Self.newActivities(follow) }
        }
    }

    nonisolated private static func running() -> [(String, String)] {
        Activity<OnShiftAttributes>.activities.map { ($0.id, $0.attributes.entryId) }
    }

    @available(iOS 17.2, *)
    nonisolated private static func startTokens(_ report: @Sendable (LiveActivityToken) async -> Void) async {
        for await data in Activity<OnShiftAttributes>.pushToStartTokenUpdates {
            if Task.isCancelled { return }
            await report(.pushToStart(data.hexString))
        }
    }

    nonisolated private static func newActivities(_ follow: @Sendable (String, String) async -> Void) async {
        for await activity in Activity<OnShiftAttributes>.activityUpdates {
            if Task.isCancelled { return }
            await follow(activity.id, activity.attributes.entryId)
        }
    }

    /// Reports each update token for the activity, and remembers a swipe-away so it isn't started again for that shift.
    private func follow(_ id: String, entryId: String) {
        guard !watchedActivities.contains(id) else { return }
        watchedActivities.insert(id)
        let report: @Sendable (LiveActivityToken) async -> Void = { [weak self] token in await self?.report(token) }
        let dismissed: @Sendable () async -> Void = { [weak self] in await self?.markDismissed(entryId) }
        Task { await Self.updateTokens(id, entryId: entryId, report) }
        Task { await Self.watchSwipe(id, dismissed) }
    }

    nonisolated private static func updateTokens(_ id: String, entryId: String, _ report: @Sendable (LiveActivityToken) async -> Void) async {
        guard let activity = Activity<OnShiftAttributes>.activities.first(where: { $0.id == id }) else { return }
        for await data in activity.pushTokenUpdates {
            if Task.isCancelled { return }
            await report(.update(data.hexString, timeEntryId: entryId))
        }
    }

    /// Straight from showing to dismissed is the person's swipe; NEVORA's own end goes through ended first.
    nonisolated private static func watchSwipe(_ id: String, _ dismissed: @Sendable () async -> Void) async {
        guard let activity = Activity<OnShiftAttributes>.activities.first(where: { $0.id == id }) else { return }
        var last = activity.activityState
        for await state in activity.activityStateUpdates {
            if state == .dismissed, last == .active || last == .stale { await dismissed() }
            last = state
        }
    }

    private func markDismissed(_ entryId: String) { defaults.set(true, forKey: key("dismissed.\(entryId)")) }

    private func report(_ token: LiveActivityToken) async {
        guard let employeeId, let client, enabled, let key = try? keys.key() else { return }
        _ = await client.reportLiveActivity(token, key: key, generation: memory.generation(employeeId))
    }
}

private extension Data {
    var hexString: String { map { String(format: "%02x", $0) }.joined() }
}
