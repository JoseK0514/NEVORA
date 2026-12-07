import Foundation
import UserNotifications
import NevoraEmployeeKit

/// The Owner's request banner after a good preview: "Time off" over "Ana R. · Sun, Dec 20 – Tue, Dec 22". No reason,
/// note, balance or pay. Approve is offered only when the server says the request can be approved as it is.
/// Compiled into the notification service (the real banner) and the app (Debug's stand-in banner).
enum OwnerBannerContent {
    static func apply(_ request: WaitingRequest, to content: UNMutableNotificationContent) {
        content.title = kindName(request.kind)
        let dates = dates(request)
        content.body = dates.isEmpty ? request.name : "\(request.name) · \(dates)"
        content.categoryIdentifier = request.approvable ? OwnerBanner.category : OwnerBanner.reviewCategory
        content.threadIdentifier = "owner-requests"
        var info = content.userInfo
        info[OwnerBanner.requestKey] = request.userInfo
        content.userInfo = info
    }

    static func kindName(_ kind: WaitingRequest.Kind) -> String {
        switch kind {
        case .timeOff: String(localized: "Time off")
        case .shiftChange: String(localized: "Shift change")
        case .timeFix: String(localized: "Time fix")
        }
    }

    static func dates(_ request: WaitingRequest) -> String {
        if let start = request.startDate {
            let end = request.endDate ?? start
            return start == end ? day(start) : "\(day(start)) – \(day(end))"
        }
        if let at = request.startAt {
            return at.formatted(Date.FormatStyle().weekday(.abbreviated).month(.abbreviated).day().hour().minute())
        }
        return ""
    }

    /// A calendar day (yyyy-MM-dd) as "Sun, Dec 20" in the person's language, never moved by a time zone.
    static func day(_ text: String) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let parts = text.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return text }
        return date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.abbreviated).month(.abbreviated).day())
    }
}
