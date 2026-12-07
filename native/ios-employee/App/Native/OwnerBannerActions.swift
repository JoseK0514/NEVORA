import Foundation
import UserNotifications
import NevoraEmployeeKit

/// Approve and Review on the Owner's request banner (docs/native/phase-3-plan.md, feature 4). The notification service
/// adds the category only after a good, approvable preview; without one the banner stays "Open NEVORA." with no buttons.
/// No Decline from a banner: declining affects someone and may need a note, so it stays in the app.
enum OwnerBannerActions {
    static func register(on center: UNUserNotificationCenter = .current()) {
        let approve = UNNotificationAction(identifier: OwnerBanner.approve, title: String(localized: "Approve"),
                                           options: [.authenticationRequired], icon: UNNotificationActionIcon(systemImageName: "checkmark"))
        let review = UNNotificationAction(identifier: OwnerBanner.review, title: String(localized: "Review"), options: [.foreground])
        let hidden = String(localized: "1 request to review")
        center.setNotificationCategories([
            UNNotificationCategory(identifier: OwnerBanner.category, actions: [approve, review], intentIdentifiers: [],
                                   hiddenPreviewsBodyPlaceholder: hidden, options: []),
            UNNotificationCategory(identifier: OwnerBanner.reviewCategory, actions: [review], intentIdentifiers: [],
                                   hiddenPreviewsBodyPlaceholder: hidden, options: []),
            UNNotificationCategory(identifier: OwnerBanner.resultCategory, actions: [review], intentIdentifiers: [], options: []),
        ])
    }

    /// Approve from the banner. iOS has already asked for Face ID or the passcode (`.authenticationRequired`). The same
    /// checks as Siri run against a fresh read, and a local notification says what happened.
    @MainActor
    static func approve(_ request: WaitingRequest) async {
        guard let client = await IntentServices.client(), await client.savedRole == .owner else {
            await tell(String(localized: "Sign in to NEVORA as the Owner first."), request: nil)
            return
        }
        let outcome = await OutsideApprover(client: client).approve(request.id, seenRevision: request.revision)
        await tell(ApprovalWords.text(outcome, name: request.name), request: outcome.needsApp ? request : nil)
        if case .approved = outcome { _ = await IntentServices.refreshOwner(client) }
    }

    /// The outcome as a quiet local notification. When the app is needed it carries Review.
    private static func tell(_ text: String, request: WaitingRequest?) async {
        let content = UNMutableNotificationContent()
        content.title = "NEVORA"
        content.body = text
        content.sound = nil
        if let request {
            content.categoryIdentifier = OwnerBanner.resultCategory
            content.userInfo = [OwnerBanner.requestKey: request.userInfo]
        }
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "nevora.approval.\(UUID().uuidString)",
                                                                                content: content, trigger: nil))
    }
}

/// What the Owner hears or reads after approving from outside the app, the same words for Siri and banners.
enum ApprovalWords {
    static func text(_ outcome: OutsideApprovalOutcome, name: String) -> String {
        switch outcome {
        case .approved(.timeOff): String(localized: "Time off approved for \(name).")
        case .approved(.shiftChange): String(localized: "Shift change approved for \(name).")
        case .approved(.timeFix): String(localized: "Time fix approved for \(name).")
        case .gone: String(localized: "This request was already decided or withdrawn.")
        case .changed: String(localized: "This request changed. Open NEVORA to review it.")
        case .needsReview: String(localized: "This request needs a look in NEVORA before you approve it.")
        case .refused: String(localized: "NEVORA couldn’t approve this request. Open NEVORA to see why.")
        case .notLoaded: String(localized: "Requests didn’t load. Nothing was approved. Try again.")
        case .unconfirmed: String(localized: "We couldn’t confirm the approval. Try again: it won’t be sent twice.")
        }
    }
}

extension OutsideApprovalOutcome {
    /// The Owner should open the request in NEVORA.
    var needsApp: Bool {
        switch self {
        case .changed, .needsReview, .refused, .notLoaded, .unconfirmed: true
        case .approved, .gone: false
        }
    }
}
