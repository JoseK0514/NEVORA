import SwiftUI
import UIKit
import UserNotifications
import NevoraEmployeeKit

/// Where the app should go next, from a widget or Live Activity tap (`nevora://…`), an App Intent that opens the app, or
/// a banner's Review. The signed-in tabs read it and clear it. Nothing private travels in a link.
@MainActor @Observable
final class LinkInbox {
    static let shared = LinkInbox()
    var pending: GlanceLink?

    /// An intent that opened the app left its link in defaults.
    func collect() {
        if let link = IntentServices.links.take() { pending = link }
    }

    func take() -> GlanceLink? {
        defer { pending = nil }
        return pending
    }
}

/// Banner actions. Without this delegate iOS shows nothing while the app is open, and that stays so for NEVORA's own
/// notifications; only the outcome of a banner approval shows, since the Owner asked for it.
extension AppDelegate: UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        OwnerBannerActions.register()
        return true
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async
        -> UNNotificationPresentationOptions {
        notification.request.content.categoryIdentifier == OwnerBanner.resultCategory ? [.banner, .list] : []
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let request = (info[OwnerBanner.requestKey] as? [AnyHashable: Any]).flatMap(WaitingRequest.init(userInfo:))
        switch response.actionIdentifier {
        case OwnerBanner.approve:
            guard let request, request.approvable else { return }
            await OwnerBannerActions.approve(request)
        case OwnerBanner.review, UNNotificationDefaultActionIdentifier:
            if request != nil { await MainActor.run { LinkInbox.shared.pending = .requests } }
        default:
            break
        }
    }
}
