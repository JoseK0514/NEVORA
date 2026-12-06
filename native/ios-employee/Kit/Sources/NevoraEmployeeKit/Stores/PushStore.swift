import Foundation
import Observation

/// iOS's answer about notifications for this app.
public enum PushPermission: Sendable { case notAsked, allowed, denied }

/// The iPhone's notification system: permission and Apple's device token. A stand-in in tests.
public protocol PushSystem: Sendable {
    func permission() async -> PushPermission
    /// Shows iOS's own question. true when the person allows notifications.
    func requestPermission() async -> Bool
    /// Registers with Apple and returns the device token as lowercase hex. Throws when this build or device can't register.
    func deviceToken() async throws -> String
}

/// What the app remembers between launches, per person on this iPhone.
public protocol PushMemory: Sendable {
    func generation(_ employeeId: String) -> String?
    func tokenDigest(_ employeeId: String) -> String?
    func save(_ employeeId: String, generation: String?, tokenDigest: String?)
    func promptDismissed(_ employeeId: String) -> Bool
    func dismissPrompt(_ employeeId: String)
}

public struct DefaultsPushMemory: PushMemory, @unchecked Sendable {
    let defaults: UserDefaults
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }
    private func key(_ id: String, _ name: String) -> String { "nevora.push.\(id).\(name)" }
    public func generation(_ id: String) -> String? { defaults.string(forKey: key(id, "generation")) }
    public func tokenDigest(_ id: String) -> String? { defaults.string(forKey: key(id, "token")) }
    public func save(_ id: String, generation: String?, tokenDigest: String?) {
        defaults.set(generation, forKey: key(id, "generation")); defaults.set(tokenDigest, forKey: key(id, "token"))
    }
    public func promptDismissed(_ id: String) -> Bool { defaults.bool(forKey: key(id, "dismissed")) }
    public func dismissPrompt(_ id: String) { defaults.set(true, forKey: key(id, "dismissed")) }
}

/// Notifications on this iPhone, as the person sees them.
public enum PushState: Equatable, Sendable {
    case checking
    /// NEVORA sends nothing to this iPhone.
    case off
    case on
    /// Turned off in Settings: only Settings can turn them back on.
    case blocked
    /// This server or build can't register a device yet. The app hides the control.
    case unavailable
}

public enum PushNotice: Equatable, Sendable {
    case turnedOn
    case turnedOff
    /// Apple didn't give this iPhone a device token.
    case noToken
    case throttled
    case offline
    case failed
}

/// Signs this iPhone up for NEVORA's notifications and keeps the registration current. The server decides who gets
/// what; this store only enrolls, renews the device token and removes the registration.
@MainActor @Observable
public final class PushStore {
    public private(set) var state: PushState = .checking
    public private(set) var working = false
    public private(set) var notice: PushNotice?
    /// The one-time card that explains notifications before iOS asks.
    public private(set) var showsPrompt = false
    /// One read at a time: sign-in, a return to the app and the screen itself can all ask together.
    private var refreshing = false
    /// Counts Turn on and Turn off. A read that started before one of them finished is out of date and is dropped.
    private var changes = 0
    let app: AppModel
    let system: PushSystem
    let keys: PushKeyStore
    let memory: PushMemory

    public init(app: AppModel, system: PushSystem, keys: PushKeyStore, memory: PushMemory) {
        self.app = app; self.system = system; self.keys = keys; self.memory = memory
    }

    private var person: (id: String, owner: Bool)? {
        if let me = app.me { return (me.employee.id, false) }
        if let owner = app.owner { return (owner.employee.id, true) }
        return nil
    }

    public func dismissNotice() { notice = nil }

    /// At sign-in and when the app comes back: what iOS allows and what NEVORA has. Renews the registration when
    /// Apple gave this iPhone a new device token.
    public func refresh() async {
        guard let person, !working, !refreshing else { return }
        refreshing = true
        defer { refreshing = false }
        let seen = changes
        // An Employee's company says whether its server takes registrations; the Owner's status call says the same.
        if let me = app.me, !me.features.pushNotifications { state = .unavailable; showsPrompt = false; return }
        let permission = await system.permission()
        let key: PushKey
        do { key = try keys.key() } catch { state = .unavailable; showsPrompt = false; return }
        let registration: PushRegistration
        do { registration = try await app.client.pushStatus(owner: person.owner, keyFingerprint: key.fingerprint) }
        catch let failure as PushFailure {
            if failure == .unavailable || failure == .denied || failure == .paused { state = .unavailable; showsPrompt = false }
            if failure == .sessionEnded { app.handle(.sessionEnded) }
            return
        } catch { return }
        // The person turned notifications on or off while this read was out: what they did is newer.
        guard seen == changes, !working else { return }
        switch registration {
        case .active(let generation):
            memory.save(person.id, generation: generation, tokenDigest: memory.tokenDigest(person.id))
            state = permission == .denied ? .blocked : .on
            if permission == .allowed { await renew(person: person, key: key, generation: generation, seen: seen) }
        case .off:
            memory.save(person.id, generation: nil, tokenDigest: nil)
            state = permission == .denied ? .blocked : .off
        }
        showsPrompt = state == .off && permission == .notAsked && !memory.promptDismissed(person.id)
    }

    /// Apple can change the device token; NEVORA gets the new one under the same key.
    private func renew(person: (id: String, owner: Bool), key: PushKey, generation: String, seen: Int) async {
        guard let token = try? await system.deviceToken(), PushCrypto.tokenDigest(token) != memory.tokenDigest(person.id) else { return }
        do {
            let challenge = try await app.client.pushChallenge(owner: person.owner, operation: "rotate", key: key, expectedGeneration: generation)
            if let next = try await app.client.pushComplete(challenge, key: key, token: token), seen == changes {
                memory.save(person.id, generation: next, tokenDigest: PushCrypto.tokenDigest(token))
            }
        } catch {
            // The next launch tries again; the old token keeps working until Apple retires it.
        }
    }

    /// Asks iOS (once), gets Apple's device token, and registers it with NEVORA.
    public func turnOn() async {
        guard let person, !working else { return }
        working = true; notice = nil
        defer { working = false; changes += 1 }
        showsPrompt = false
        memory.dismissPrompt(person.id)
        switch await system.permission() {
        case .denied: state = .blocked; return
        case .notAsked:
            guard await system.requestPermission() else { state = .blocked; return }
        case .allowed: break
        }
        let token: String
        do { token = try await system.deviceToken() } catch { notice = .noToken; return }
        do {
            let key = try keys.key()
            let challenge = try await app.client.pushChallenge(owner: person.owner, operation: "reconcile", key: key, expectedGeneration: nil)
            guard let generation = try await app.client.pushComplete(challenge, key: key, token: token) else { notice = .failed; return }
            memory.save(person.id, generation: generation, tokenDigest: PushCrypto.tokenDigest(token))
            state = .on; notice = .turnedOn
        } catch let failure as PushFailure {
            report(failure)
        } catch {
            notice = .failed
        }
    }

    /// Removes this iPhone's registration. iOS's own permission stays as it is.
    public func turnOff() async {
        guard let person, !working else { return }
        working = true; notice = nil
        defer { working = false; changes += 1 }
        do {
            let key = try keys.key()
            guard let generation = memory.generation(person.id) else { await refreshAfterChange(); return }
            let challenge = try await app.client.pushChallenge(owner: person.owner, operation: "detach", key: key, expectedGeneration: generation)
            _ = try await app.client.pushComplete(challenge, key: key, token: nil)
            memory.save(person.id, generation: nil, tokenDigest: nil)
            state = .off; notice = .turnedOff
        } catch let failure as PushFailure {
            report(failure)
            if failure == .conflict { await refreshAfterChange() }
        } catch {
            notice = .failed
        }
    }

    /// Not now: the card goes and doesn't come back. More keeps the control.
    public func dismissPrompt() {
        guard let person else { return }
        memory.dismissPrompt(person.id)
        showsPrompt = false
    }

    /// Sign-out: forget what this screen showed. The server removes the registration with the session.
    public func reset() {
        state = .checking; notice = nil; showsPrompt = false
    }

    private func refreshAfterChange() async {
        working = false
        await refresh()
    }

    private func report(_ failure: PushFailure) {
        switch failure {
        case .throttled: notice = .throttled
        case .offline: notice = .offline
        case .sessionEnded: app.handle(.sessionEnded)
        case .paused, .unavailable: state = .unavailable
        case .conflict, .denied: notice = .failed
        }
    }
}
