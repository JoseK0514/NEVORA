import Foundation
import Observation

// Face ID to reopen NEVORA (docs/native/phase-3-plan.md, "Face ID to reopen"). A privacy cover over the screens, per
// person on this iPhone, off by default. It is not account security: the session stays readable after the first
// unlock because background refreshes need it, and Help says exactly that.

public enum BiometricKind: Sendable, Equatable { case faceID, touchID, opticID }

public enum BiometricResult: Sendable, Equatable {
    case success
    /// The person closed the prompt or chose the password.
    case cancelled
    /// Not recognized, or too many tries: iOS locked biometrics until the passcode is entered.
    case failed
    /// Biometrics aren't set up, or were turned off for NEVORA in Settings.
    case unavailable
}

/// iOS's biometrics. `LocalAuthentication` in the app; a stand-in in tests.
public protocol BiometricGate: Sendable {
    /// What this iPhone has enrolled, or nil when nothing is.
    func kind() -> BiometricKind?
    /// iOS's fingerprint of the enrolled faces or fingers. It changes when someone adds or removes one.
    func enrolledState() -> Data?
    func authenticate(reason: String) async -> BiometricResult
}

/// What this iPhone remembers per person: the switch and the enrolled state it was turned on with.
public protocol LockMemory: Sendable {
    func state(_ employeeId: String) -> Data?
    func save(_ employeeId: String, state: Data?)
}

public struct DefaultsLockMemory: LockMemory, @unchecked Sendable {
    let defaults: UserDefaults
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }
    public func state(_ id: String) -> Data? { defaults.data(forKey: "nevora.lock.\(id)") }
    public func save(_ id: String, state: Data?) { defaults.set(state, forKey: "nevora.lock.\(id)") }
}

public final class MemoryLockMemory: LockMemory, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]
    public init() {}
    public func state(_ id: String) -> Data? { lock.withLock { values[id] } }
    public func save(_ id: String, state: Data?) { lock.withLock { values[id] = state } }
}

@MainActor @Observable
public final class AppLock {
    /// Back from the background after this long, the cover comes up.
    public static let grace: TimeInterval = 120

    public private(set) var locked = false
    /// The switch for the signed-in person.
    public private(set) var enabled = false
    /// Face ID changed on this iPhone since the switch was turned on: the switch is off and the password opens NEVORA.
    public private(set) var enrollmentChanged = false
    public private(set) var working = false
    let gate: BiometricGate
    let memory: LockMemory
    /// Whose screens the cover protects: the signed-in person, or the Employee whose saved schedule is showing.
    public private(set) var person: String?
    /// True until the first signed-in or signed-out state of this launch, so only a resumed session locks at launch.
    private var launching = true
    private var backgroundedAt: Date?

    public init(gate: BiometricGate, memory: LockMemory) { self.gate = gate; self.memory = memory }

    /// The kind to name on the switch, or nil when the switch isn't offered.
    public var kind: BiometricKind? { gate.kind() }

    /// A session is showing for `employeeId`. A session resumed at launch locks; a fresh sign-in doesn't.
    public func signedIn(_ employeeId: String) {
        let changed = person != employeeId
        person = employeeId
        enabled = memory.state(employeeId) != nil
        if changed { enrollmentChanged = false }
        if launching, enabled { locked = true }
        launching = false
    }

    /// Signed out, for any reason: nothing to cover, and the next sign-in is fresh.
    public func signedOut() {
        person = nil; locked = false; enabled = false; enrollmentChanged = false; launching = false; backgroundedAt = nil
    }

    public func didEnterBackground(now: Date = .now) {
        if backgroundedAt == nil { backgroundedAt = now }
    }

    public func willEnterForeground(now: Date = .now) {
        defer { backgroundedAt = nil }
        guard enabled, person != nil, let backgroundedAt else { return }
        // A clock moved backwards counts as time away.
        if now.timeIntervalSince(backgroundedAt) >= Self.grace || now < backgroundedAt { locked = true }
    }

    /// Face ID, then the content. A changed enrollment turns the switch off and leaves only the password.
    @discardableResult
    public func unlock(reason: String) async -> BiometricResult {
        guard locked, let person, !working else { return .cancelled }
        guard let saved = memory.state(person), gate.kind() != nil else { return disable(person) }
        guard gate.enrolledState() == saved else { return disable(person) }
        working = true
        defer { working = false }
        let result = await gate.authenticate(reason: reason)
        // The person may have signed out while the prompt was up.
        if result == .success, self.person == person { locked = false }
        return result
    }

    /// Turning it on asks for Face ID first, so it can't be turned on by someone it won't open for.
    @discardableResult
    public func setEnabled(_ on: Bool, reason: String) async -> BiometricResult {
        guard let person, !working else { return .cancelled }
        guard on else {
            memory.save(person, state: nil); enabled = false; enrollmentChanged = false
            return .success
        }
        guard gate.kind() != nil, let state = gate.enrolledState() else { return .unavailable }
        working = true
        defer { working = false }
        let result = await gate.authenticate(reason: reason)
        if result == .success, self.person == person {
            memory.save(person, state: state); enabled = true; enrollmentChanged = false
        }
        return result
    }

    private func disable(_ person: String) -> BiometricResult {
        memory.save(person, state: nil)
        enabled = false; enrollmentChanged = true
        return .unavailable
    }
}
