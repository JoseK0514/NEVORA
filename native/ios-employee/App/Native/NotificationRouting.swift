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
    /// An invitation link from the setup email (usability P1): sign-in opens the setup sheet with it, at the password step.
    var invitation: InvitationLink?
    /// The sign-up email's link, tapped in Mail: the sign-up sheet opens and confirms the email with it (Dec 11, 2026).
    var signupLink: String?

    init() {
        #if DEBUG
        // UI tests stand in for tapping the email's link: `-nevora-open-invitation <link>`.
        let arguments = ProcessInfo.processInfo.arguments
        if let index = arguments.firstIndex(of: "-nevora-open-invitation"), arguments.indices.contains(index + 1) {
            invitation = Self.invitation(URL(string: arguments[index + 1]))
        }
        if let index = arguments.firstIndex(of: "-nevora-open-signup-link"), arguments.indices.contains(index + 1) {
            signupLink = Self.signupVerification(URL(string: arguments[index + 1]))
        }
        #endif
    }

    /// The setup email's link, `https://<company>/activate#proof=…`. Only a web address counts, so a widget's
    /// `nevora://` link can never pose as one. (Plain http only in Debug, for the local stand-in server.)
    static func invitation(_ url: URL?) -> InvitationLink? {
        guard let url, let scheme = url.scheme?.lowercased() else { return nil }
        #if DEBUG
        guard scheme == "https" || scheme == "http" else { return nil }
        #else
        guard scheme == "https" else { return nil }
        #endif
        return InvitationLink(url.absoluteString)
    }

    /// The sign-up email's link, `https://<sign-up site>/onboarding/verify?lang=xx#proof=…`, checked like an invitation.
    static func signupVerification(_ url: URL?) -> String? {
        guard let url, let scheme = url.scheme?.lowercased() else { return nil }
        #if DEBUG
        guard scheme == "https" || scheme == "http" else { return nil }
        #else
        guard scheme == "https" else { return nil }
        #endif
        return SignupStore.verificationLink(url)
    }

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

    /// The completion-handler form, finished on the main thread: UIKit snapshots the app when it's called, and asserts it
    /// is on the main thread (the async form finished on a background thread and crashed after a banner approval).
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let info = response.notification.request.content.userInfo
        let request = (info[OwnerBanner.requestKey] as? [AnyHashable: Any]).flatMap(WaitingRequest.init(userInfo:))
        let action = response.actionIdentifier
        let done = MainCompletion(completionHandler)
        Task { @MainActor in
            switch action {
            case OwnerBanner.approve:
                if let request, request.approvable { await OwnerBannerActions.approve(request) }
            case OwnerBanner.review, UNNotificationDefaultActionIdentifier:
                if request != nil { LinkInbox.shared.pending = .requests }
            default:
                break
            }
            done.call()
        }
    }
}

/// Carries UserNotifications' completion handler to the main actor, where it's called once.
private final class MainCompletion: @unchecked Sendable {
    private let handler: () -> Void
    init(_ handler: @escaping () -> Void) { self.handler = handler }
    @MainActor func call() { handler() }
}
