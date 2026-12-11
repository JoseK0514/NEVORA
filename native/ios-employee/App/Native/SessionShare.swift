import Foundation
import UserNotifications
import NevoraEmployeeKit

/// The Owner's session, copied into the keychain group the notification service can read, so a request banner can show
/// its short preview. Dormant until the build names the group (`NEVORASharedKeychainGroup`), which needs the keychain
/// sharing entitlement on Jose's Apple account. Employees never share theirs, and sign-out removes the copy.
@MainActor
enum SessionShare {
    static var group: String? {
        (Bundle.main.object(forInfoDictionaryKey: "NEVORASharedKeychainGroup") as? String).flatMap { $0.isEmpty || $0.contains("$(") ? nil : $0 }
    }

    private static var shared: KeychainTokenStore? {
        group.map { KeychainTokenStore(service: IntentServices.bundleId + ".session.shared", accessGroup: $0) }
    }

    /// After every confirmed session: the Owner's copy is refreshed; anyone else's is removed.
    static func sync(owner: Bool) {
        guard let shared else { return }
        let own = KeychainTokenStore(service: IntentServices.bundleId + ".session")
        if owner, let session = own.read(), session.role == .owner { try? shared.save(session) } else { shared.clear() }
    }

    static func clear() { shared?.clear() }
}

#if DEBUG
/// UI tests and Simulator checks (`-nevora-test-banner <notificationId>`): the app builds the banner the notification
/// service would, from the same preview route, and shows it 10 seconds later, once the test has left the app (NEVORA
/// keeps its own banners quiet while it is open). Apple is never contacted.
enum TestBanner {
    static var notificationId: String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-nevora-test-banner"), arguments.indices.contains(index + 1) else { return nil }
        return arguments[index + 1]
    }

    static func schedule(_ client: APIClient) async {
        guard let id = notificationId else { return }
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
        let content = UNMutableNotificationContent()
        content.title = "NEVORA"
        content.body = String(localized: "Open NEVORA.")
        content.userInfo = ["nevora": ["version": 1, "notificationId": id]]
        if let preview = await client.requestPreview(notificationId: id) { OwnerBannerContent.apply(preview, to: content) }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 10, repeats: false)
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "nevora.test-banner.\(id)", content: content, trigger: trigger))
    }
}
#endif
