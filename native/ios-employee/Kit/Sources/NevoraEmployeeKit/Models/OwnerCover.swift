import Foundation

/// Find cover after an Owner approves a can't-work (GET /owner/cover/{calloutId}). The server reads the web's own cover
/// request: who can take it comes from the company's rules, in their order; the app only shows it.
public struct OwnerCover: Decodable, Equatable, Sendable {
    public enum Status: String, Decodable, Sendable {
        case open, waiting, covered, closed
        case notOpen = "not_open"
    }

    /// Why someone is listed, beyond being free and qualified. Unknown reasons from a newer server are dropped.
    public enum Reason: String, Decodable, Sendable {
        case underTarget = "under_target"
        case homeLocation = "home_location"
        case availabilityConfirmed = "availability_confirmed"
    }

    public struct Shift: Decodable, Equatable, Sendable {
        public let date: String
        public let startTime: String
        public let endTime: String
        public let locationId: String
        public let locationName: String?
        public let positionName: String?
        public let isLead: Bool
    }

    public struct Named: Decodable, Equatable, Sendable {
        public let employeeId: String
        public let name: String
    }

    public struct Person: Decodable, Equatable, Sendable, Identifiable {
        public let employeeId: String
        public let name: String
        /// Taking it goes to the Owner for approval (the company's rules route it to review).
        public let needsYourOk: Bool
        public let weekHours: Double
        public let afterHours: Double
        public let limit: Double?
        public let targetHours: Double?
        public let reasons: [Reason]
        /// When this person was last sent "Coverage available" for this shift.
        public let invitedAt: Date?
        public var id: String { employeeId }

        enum CodingKeys: String, CodingKey { case employeeId, name, needsYourOk, weekHours, afterHours, limit, targetHours, reasons, invitedAt }
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            employeeId = try c.decode(String.self, forKey: .employeeId)
            name = try c.decode(String.self, forKey: .name)
            needsYourOk = try c.decodeIfPresent(Bool.self, forKey: .needsYourOk) ?? false
            weekHours = try c.decodeIfPresent(Double.self, forKey: .weekHours) ?? 0
            afterHours = try c.decodeIfPresent(Double.self, forKey: .afterHours) ?? 0
            limit = try c.decodeIfPresent(Double.self, forKey: .limit)
            targetHours = try c.decodeIfPresent(Double.self, forKey: .targetHours)
            reasons = (try c.decodeIfPresent([String].self, forKey: .reasons) ?? []).compactMap(Reason.init(rawValue:))
            invitedAt = try c.decodeIfPresent(Date.self, forKey: .invitedAt)
        }
        public init(employeeId: String, name: String, needsYourOk: Bool = false, weekHours: Double = 0, afterHours: Double = 0,
                    limit: Double? = nil, targetHours: Double? = nil, reasons: [Reason] = [], invitedAt: Date? = nil) {
            self.employeeId = employeeId; self.name = name; self.needsYourOk = needsYourOk; self.weekHours = weekHours
            self.afterHours = afterHours; self.limit = limit; self.targetHours = targetHours; self.reasons = reasons; self.invitedAt = invitedAt
        }
    }

    public let calloutId: String
    public let requestId: String?
    public let status: Status
    public let shift: Shift?
    public let calledOut: Named?
    public let takenBy: Named?
    public let deadline: Date?
    /// A rule the company hasn't set up means an empty list can't be trusted as "no one".
    public let eligibilityUnverified: Bool
    public let people: [Person]

    enum CodingKeys: String, CodingKey { case calloutId, requestId, status, shift, calledOut, takenBy, deadline, eligibilityUnverified, people }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        calloutId = try c.decode(String.self, forKey: .calloutId)
        requestId = try c.decodeIfPresent(String.self, forKey: .requestId)
        // A status this app doesn't know reads as closed: nothing to offer, nothing claimed here.
        status = Status(rawValue: try c.decode(String.self, forKey: .status)) ?? .closed
        shift = try c.decodeIfPresent(Shift.self, forKey: .shift)
        calledOut = try c.decodeIfPresent(Named.self, forKey: .calledOut)
        takenBy = try c.decodeIfPresent(Named.self, forKey: .takenBy)
        deadline = try c.decodeIfPresent(Date.self, forKey: .deadline)
        eligibilityUnverified = try c.decodeIfPresent(Bool.self, forKey: .eligibilityUnverified) ?? false
        people = try c.decodeIfPresent([Person].self, forKey: .people) ?? []
    }

    /// Whether the Owner can still offer it. People who already got an invitation can be offered it again.
    public var canOffer: Bool { status == .open && !people.isEmpty }
}

/// Someone the Owner chose who wasn't sent this offer, and why.
public struct CoverSkip: Decodable, Equatable, Sendable {
    public enum Reason: String, Decodable, Sendable {
        /// Sent "Coverage available" for this shift in the last 15 minutes; they can be asked again after that.
        case recentlyOffered = "recently_offered"
        /// Can't take the shift any more.
        case notEligible = "not_eligible"
    }
    public let employeeId: String
    public let reason: Reason

    enum CodingKeys: String, CodingKey { case employeeId, reason }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        employeeId = try c.decode(String.self, forKey: .employeeId)
        // A reason this app doesn't know reads as "can't take it": the app never suggests resending.
        reason = Reason(rawValue: try c.decodeIfPresent(String.self, forKey: .reason) ?? "") ?? .notEligible
    }
    public init(employeeId: String, reason: Reason) { self.employeeId = employeeId; self.reason = reason }
}

/// What an offer did (POST /owner/cover/{calloutId}/offer).
public enum CoverOfferOutcome: Equatable, Sendable {
    /// Sent to `offered`; each of `skipped` was asked too recently or can't take it.
    case offered(offered: [String], skipped: [CoverSkip])
    /// The cover changed since it was read; reload and look again.
    case changed
    /// `not_open`, `taken`, `closed`, `not_eligible` or `recently_offered` (everyone chosen was asked in the last 15 minutes).
    case refused(reason: String)
    /// No answer yet; retrying with the same operation ID is safe.
    case unknown
}
