import Foundation
import UserNotifications
import NevoraEmployeeKit

/// Rewrites the Owner's request banner from a short preview (docs/native/phase-3-plan.md, feature 4). APNs carries no
/// content, only the notification ID; the preview is read over the Owner's session from a keychain group the app shares
/// with this extension. Until that group is on (Jose's Apple account), or when the preview doesn't come in time, the
/// banner stays "Open NEVORA." with no buttons.
final class NotificationService: UNNotificationServiceExtension, @unchecked Sendable {
    private let lock = NSLock()
    private var deliver: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?
    private var work: Task<Void, Never>?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        let content = (request.content.mutableCopy() as? UNMutableNotificationContent) ?? UNMutableNotificationContent()
        lock.withLock { deliver = contentHandler; self.content = content }
        guard let id = OwnerBanner.notificationId(request.content.userInfo), let client = Self.client() else { finish(); return }
        work = Task { [weak self] in
            if let preview = await OutsideApprover.within(.seconds(8), { await client.requestPreview(notificationId: id) }) ?? nil {
                self?.lock.withLock { if let content = self?.content { OwnerBannerContent.apply(preview, to: content) } }
            }
            self?.finish()
        }
    }

    override func serviceExtensionTimeWillExpire() {
        work?.cancel()
        finish()
    }

    /// Delivers once: the preview's banner, or the plain one as it arrived.
    private func finish() {
        let (handler, content) = lock.withLock { () -> (((UNNotificationContent) -> Void)?, UNMutableNotificationContent?) in
            defer { deliver = nil }
            return (deliver, self.content)
        }
        if let handler, let content { handler(content) }
    }

    /// The Owner's session as the app shared it, or nil when there is none to use.
    static func client() -> APIClient? {
        let info = Bundle.main.infoDictionary ?? [:]
        guard let group = (info["NEVORASharedKeychainGroup"] as? String).flatMap({ $0.isEmpty || $0.contains("$(") ? nil : $0 }) else { return nil }
        let appId = (Bundle.main.bundleIdentifier ?? "").replacingOccurrences(of: ".notification-service", with: "")
        let tokens = KeychainTokenStore(service: appId + ".session.shared", accessGroup: group)
        guard tokens.read()?.role == .owner else { return nil }
        #if DEBUG
        let development = true
        #else
        let development = false
        #endif
        guard let origin = BackendOrigin(info["NEVORABackendOrigin"] as? String ?? "", allowDevelopmentHTTP: development) else { return nil }
        let domain = (info["NEVORAPortalDomain"] as? String ?? "").trimmingCharacters(in: .whitespaces)
        let version = info["CFBundleShortVersionString"] as? String ?? "0"
        return APIClient(origin: origin, hosting: domain.isEmpty ? .single : .companies(portalDomain: domain), tokens: tokens,
                         allowsDevelopmentHTTP: development, appVersion: version)
    }
}
