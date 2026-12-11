import SwiftUI
import UIKit
import UserNotifications
import NevoraEmployeeKit

/// Hands Apple's registration answer to whoever waits for it. iOS calls the app delegate; `PushSystemClient` awaits it.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { await PushRegistrar.shared.finish(.success(PushCrypto.apnsToken(deviceToken))) }
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { await PushRegistrar.shared.finish(.failure(error)) }
    }
}

/// Apple answers `registerForRemoteNotifications()` through the app delegate, and sometimes not at all (no network,
/// no push capability in the build). Every caller gets the answer or, after `timeout`, a timeout of its own: the wait
/// is resumed directly, since a parked continuation doesn't notice task cancellation.
actor PushRegistrar {
    static let shared = PushRegistrar()
    private var waiting: [UUID: CheckedContinuation<String, Error>] = [:]

    func token(timeout: Duration = .seconds(20)) async throws -> String {
        let id = UUID()
        return try await withCheckedThrowingContinuation { continuation in
            waiting[id] = continuation
            if waiting.count == 1 { Task { @MainActor in UIApplication.shared.registerForRemoteNotifications() } }
            Task { try? await Task.sleep(for: timeout); self.expire(id) }
        }
    }

    private func expire(_ id: UUID) {
        waiting.removeValue(forKey: id)?.resume(throwing: URLError(.timedOut))
    }

    func finish(_ result: Result<String, Error>) {
        let all = waiting.values; waiting = [:]
        for continuation in all { continuation.resume(with: result) }
    }
}

/// iOS's notification permission and Apple's device token. Without the push capability in the build, Apple refuses to
/// register and the app says so; nothing else changes.
struct PushSystemClient: PushSystem {
    func permission() async -> PushPermission {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .notDetermined: .notAsked
        case .denied: .denied
        default: .allowed
        }
    }

    func requestPermission() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])) ?? false
    }

    func deviceToken() async throws -> String { try await PushRegistrar.shared.token() }
}

#if DEBUG
/// UI tests (`-nevora-test-push`): iOS's question answered by `-nevora-test-push-deny` or allowed, and a fixed fictional
/// device token. Apple is never contacted.
final class TestPushSystem: PushSystem, @unchecked Sendable {
    static var enabled: Bool { ProcessInfo.processInfo.arguments.contains("-nevora-test-push") }
    private let lock = NSLock()
    private var state: PushPermission = .notAsked
    func permission() async -> PushPermission { lock.withLock { state } }
    func requestPermission() async -> Bool {
        let allowed = !ProcessInfo.processInfo.arguments.contains("-nevora-test-push-deny")
        lock.withLock { state = allowed ? .allowed : .denied }
        return allowed
    }
    func deviceToken() async throws -> String { "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90" }
}
#endif
