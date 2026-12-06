import Foundation

/// Closing a company, or making someone else Owner, so the only Owner can delete their account in the app
/// (Apple Guideline 5.1.1(v); docs/native/company-closure-contract.md; Jose, Dec 5, 2026).
public struct WorkspaceClosureStatus: Decodable, Equatable, Sendable {
    /// True when nobody else is an active, activated Owner. Only then is closing offered.
    public let onlyOwner: Bool
    public let company: String
    /// nil when NEVORA couldn't read billing just now; closing then waits, a transfer doesn't.
    public let billing: ClosureBilling?
    /// A closure waiting for its date. Closed companies have no session to ask with.
    public let closure: WorkspaceClosure?
    /// Active, activated people who aren't Owners yet.
    public let candidates: [OwnerCandidate]

    public init(onlyOwner: Bool, company: String, billing: ClosureBilling?, closure: WorkspaceClosure?, candidates: [OwnerCandidate]) {
        self.onlyOwner = onlyOwner; self.company = company; self.billing = billing; self.closure = closure; self.candidates = candidates
    }
}

/// What closing has to stop. `periodEnd` is the end of the paid period or the trial; nil means only "now" is offered.
public struct ClosureBilling: Decodable, Equatable, Sendable {
    /// `apple`: NEVORA can't cancel an App Store subscription; the Owner cancels it in iPhone Settings.
    public enum Source: String, Decodable, Sendable { case stripe, apple, trial, none }
    public let source: Source
    public let periodEnd: Date?
    public init(source: Source, periodEnd: Date?) { self.source = source; self.periodEnd = periodEnd }
}

public struct WorkspaceClosure: Decodable, Equatable, Sendable {
    /// "CLS-…", what support asks for.
    public let reference: String
    public let status: String
    public let closesAt: Date
    public init(reference: String, status: String, closesAt: Date) { self.reference = reference; self.status = status; self.closesAt = closesAt }
}

public struct OwnerCandidate: Decodable, Equatable, Hashable, Identifiable, Sendable {
    public let id: String
    public let firstName: String
    public let lastName: String
    public let role: String
    /// The person's version; a change since the list loaded is refused, as on the web.
    public let version: String
    public var name: String { "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces) }
    public init(id: String, firstName: String, lastName: String, role: String, version: String) {
        self.id = id; self.firstName = firstName; self.lastName = lastName; self.role = role; self.version = version
    }
}

public enum ClosureMode: String, Encodable, Sendable { case now, periodEnd = "period_end" }

public enum ClosureOutcome: Equatable, Sendable {
    /// Closed. Every session ended, this phone's included. `deletion` is the Owner's own account deletion reference.
    case closed(reference: String, deletion: String?)
    case scheduled(WorkspaceClosure)
    case wrongPassword
    case busy
    /// `other_owners`, `no_period` or `already_scheduled`.
    case refused(reason: String)
    /// Billing didn't confirm. Nothing changed.
    case billingUnavailable
    /// No answer yet; retrying with the same operation is safe.
    case unknown
}

public enum KeepOpenOutcome: Equatable, Sendable {
    case kept
    /// `not_scheduled` or `too_late`.
    case refused(reason: String)
    case billingUnavailable
    case unknown
}

public enum OwnerTransferOutcome: Equatable, Sendable {
    case done
    case wrongPassword
    case busy
    /// The person changed since the list loaded. Reload and look again.
    case changed
    /// They can't become Owner now (deactivated, not activated, or leaving NEVORA).
    case notEligible
    case unknown
}

public extension APIClient {
    func workspaceClosure() async throws -> WorkspaceClosureStatus { try await get("api/mobile/v1/account/workspace-closure") }

    /// Close now or at the period end, with the password again. Billing changes first; a refusal changes nothing.
    func closeWorkspace(_ mode: ClosureMode, password: String, operationId: UUID) async throws -> ClosureOutcome {
        struct Body: Encodable { let operationId: String; let mode: ClosureMode; let password: String }
        struct Reply: Decodable { let state: String; let reason: String?; let closure: WorkspaceClosure?; let deletion: Deletion? }
        struct Deletion: Decodable { let reference: String }
        let (data, status) = try await perform("api/mobile/v1/account/workspace-closure", method: "POST",
                                               body: Body(operationId: operationId.lowercased, mode: mode, password: password), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "closed"):
            guard let closure = reply?.closure else { throw APIError.unreadable }
            forgetSession()
            return .closed(reference: closure.reference, deletion: reply?.deletion?.reference)
        case (200, "scheduled"):
            guard let closure = reply?.closure else { throw APIError.unreadable }
            return .scheduled(closure)
        case (422, "wrong_password"): return .wrongPassword
        case (429, "busy"): return .busy
        case (409, "refused"): return .refused(reason: reply?.reason ?? "")
        case (503, "billing_unavailable"): return .billingUnavailable
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Undo a scheduled closure before its date.
    func keepWorkspaceOpen(operationId: UUID) async throws -> KeepOpenOutcome {
        struct Body: Encodable { let operationId: String }
        struct Reply: Decodable { let state: String; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/account/workspace-closure", method: "DELETE",
                                               body: Body(operationId: operationId.lowercased), authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "cancelled"): return .kept
        case (409, "refused"): return .refused(reason: reply?.reason ?? "")
        case (503, "billing_unavailable"): return .billingUnavailable
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }

    /// Make this person an Owner, with the Owner's password again.
    func makeOwner(_ candidate: OwnerCandidate, password: String, operationId: UUID) async throws -> OwnerTransferOutcome {
        struct Body: Encodable { let operationId: String; let expectedVersion: String; let password: String }
        struct Reply: Decodable { let state: String; let reason: String? }
        let (data, status) = try await perform("api/mobile/v1/owner/team/\(Self.pathSegment(candidate.id))/owner", method: "POST",
                                               body: Body(operationId: operationId.lowercased, expectedVersion: candidate.version, password: password),
                                               authorized: true)
        let reply = try? JSONDecoder.nevora.decode(Reply.self, from: data)
        switch (status, reply?.state) {
        case (200, "done"): return .done
        case (422, "wrong_password"): return .wrongPassword
        case (429, "busy"): return .busy
        case (409, "changed"): return .changed
        case (400, "invalid") where reply?.reason == "not_eligible": return .notEligible
        case (202, "unknown"): return .unknown
        default: throw Self.error(status: status, data: data)
        }
    }
}
