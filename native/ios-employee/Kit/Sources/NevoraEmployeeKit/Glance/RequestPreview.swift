import Foundation

// Approve from the notification banner (docs/native/phase-3-plan.md, "Approve from the notification banner"). APNs
// carries only `{"nevora":{"version":1,"notificationId":…}}`. The notification service asks NEVORA for a short preview
// over the Owner's session and rewrites the banner; the Approve button is added only after a good preview. The preview
// travels with the notification so the Approve action knows what the Owner saw.

public extension WaitingRequest {
    /// The preview the server returns for one Owner notification: kind, request ID, short name, dates and revision.
    /// No reason, note, balance or pay.
    init?(preview data: Data) {
        struct Reply: Decodable {
            struct Preview: Decodable {
                let kind: String; let requestId: String; let name: String
                let startDate: String?; let endDate: String?; let startAt: Date?
                let revision: Int?; let approvable: Bool
            }
            let state: String; let preview: Preview?
        }
        guard let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data), reply.state == "ready", let p = reply.preview,
              let kind = Kind(rawValue: p.kind), !p.requestId.isEmpty, !p.name.isEmpty else { return nil }
        self.init(id: Self.id(kind, p.requestId), kind: kind, requestId: p.requestId, name: GlanceName.short(p.name),
                  startDate: p.startDate, endDate: p.endDate, startAt: p.startAt, revision: p.revision, approvable: p.approvable)
    }

    /// The notification's user info entry, plain property-list values only.
    var userInfo: [String: Any] {
        var info: [String: Any] = ["kind": kind.rawValue, "requestId": requestId, "name": name, "approvable": approvable]
        if let startDate { info["startDate"] = startDate }
        if let endDate { info["endDate"] = endDate }
        if let startAt { info["startAt"] = startAt.timeIntervalSince1970 }
        if let revision { info["revision"] = revision }
        return info
    }

    init?(userInfo info: [AnyHashable: Any]) {
        guard let raw = info["kind"] as? String, let kind = Kind(rawValue: raw), let requestId = info["requestId"] as? String,
              let name = info["name"] as? String else { return nil }
        self.init(id: Self.id(kind, requestId), kind: kind, requestId: requestId, name: name,
                  startDate: info["startDate"] as? String, endDate: info["endDate"] as? String,
                  startAt: (info["startAt"] as? Double).map(Date.init(timeIntervalSince1970:)),
                  revision: info["revision"] as? Int, approvable: info["approvable"] as? Bool ?? false)
    }
}

/// The keys and identifiers the notification service and the app agree on.
public enum OwnerBanner {
    /// The category that carries Approve and Review. Set only after a good, approvable preview.
    public static let category = "OWNER_REQUEST"
    /// A preview that can't be approved from the banner: Review only.
    public static let reviewCategory = "OWNER_REQUEST_REVIEW"
    /// The outcome the app posts after Approve.
    public static let resultCategory = "OWNER_REQUEST_RESULT"
    public static let approve = "APPROVE"
    public static let review = "REVIEW"
    /// The user info key that holds the preview.
    public static let requestKey = "nevoraRequest"

    /// The notification ID APNs carried, or nil for anything else.
    public static func notificationId(_ userInfo: [AnyHashable: Any]) -> String? {
        guard let nevora = userInfo["nevora"] as? [String: Any], nevora["version"] as? Int == 1,
              let id = nevora["notificationId"] as? String, !id.isEmpty, id.count <= 128,
              id.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) else { return nil }
        return id
    }
}

public extension APIClient {
    /// The short preview for one of the Owner's notifications, or nil when there is none to show: decided, not this
    /// Owner's, the feature off on this server, or no answer in time.
    func requestPreview(notificationId: String) async -> WaitingRequest? {
        guard let (data, status) = try? await perform("api/mobile/v1/owner/notifications/\(notificationId)/preview", method: "GET",
                                                     body: Optional<String>.none, authorized: true),
              status == 200 else { return nil }
        return WaitingRequest(preview: data)
    }
}
