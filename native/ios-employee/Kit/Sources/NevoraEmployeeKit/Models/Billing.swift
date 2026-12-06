import Foundation

// The Owner's plan screen (docs/native/pricing-and-subscription-contract.md; Jose, Dec 5, 2026): up to 30 employees
// for $17, up to 50 for $27, up to 100 for $45 a month. The Owner isn't counted. Employees never see plans or prices.

public enum PlanKey: String, Codable, Sendable, CaseIterable {
    /// Legacy web plans: existing subscriptions keep them; nobody can start one.
    case small, team
    case up30, up50, up100
}

/// GET /api/mobile/v1/owner/billing. The server decides every limit and the subscribe window; the app shows them.
public struct OwnerBilling: Decodable, Equatable, Sendable {
    public struct Plan: Decodable, Equatable, Sendable, Identifiable {
        public let key: PlanKey
        public let employees: Int
        /// US cents a month. The App Store's own price is what the app shows next to Subscribe.
        public let amount: Int
        /// The App Store product, or nil where the server has no Apple setup.
        public let productId: String?
        public var id: String { key.rawValue }
        public init(key: PlanKey, employees: Int, amount: Int, productId: String?) {
            self.key = key; self.employees = employees; self.amount = amount; self.productId = productId
        }
    }
    public enum Source: String, Decodable, Sendable { case apple, stripe }
    public struct Apple: Decodable, Equatable, Sendable {
        /// Passed with every purchase so the server can tie it to this company without Apple seeing NEVORA's ids.
        public let accountToken: UUID
        /// While the trial runs, Subscribe opens on this day, 7 days before the trial ends. nil: open now.
        public let subscribeOpensAt: Date?
        public init(accountToken: UUID, subscribeOpensAt: Date?) { self.accountToken = accountToken; self.subscribeOpensAt = subscribeOpensAt }
    }

    public let plans: [Plan]
    /// The smallest plan that covers today's team; nil when the team is larger than 100.
    public let recommended: PlanKey?
    public let current: PlanKey?
    /// Who bills a live subscription: nil during the trial or after one lapsed.
    public let source: Source?
    public let paidThrough: Date?
    public let trialEndsAt: Date?
    /// Active people other than the Owner.
    public let activeEmployees: Int
    public let employeeLimit: Int
    /// nil when this server can't take App Store purchases.
    public let apple: Apple?

    public init(plans: [Plan], recommended: PlanKey?, current: PlanKey?, source: Source?, paidThrough: Date?, trialEndsAt: Date?,
                activeEmployees: Int, employeeLimit: Int, apple: Apple?) {
        self.plans = plans; self.recommended = recommended; self.current = current; self.source = source; self.paidThrough = paidThrough
        self.trialEndsAt = trialEndsAt; self.activeEmployees = activeEmployees; self.employeeLimit = employeeLimit; self.apple = apple
    }

    /// A plan the team fits in today. A smaller one would pause NEVORA, so it isn't offered.
    public func fits(_ plan: Plan) -> Bool { plan.employees >= max(1, activeEmployees) }

    /// What the screen can offer right now.
    public func offer(now: Date = .now) -> PlanOffer {
        if source == .stripe { return .billedElsewhere }
        guard recommended != nil else { return .quote }
        guard let apple, plans.allSatisfy({ $0.productId != nil }) else { return .unavailable }
        if source == .apple { return .subscribed }
        if let opens = apple.subscribeOpensAt, opens > now { return .opensOn(opens) }
        return .open
    }
}

public enum PlanOffer: Equatable, Sendable {
    /// Subscribe in the App Store now.
    case open
    /// The trial runs and Subscribe opens on this day.
    case opensOn(Date)
    /// The company pays through the App Store; the Owner can move to another plan or manage it in Settings.
    case subscribed
    /// A subscription outside the App Store pays for NEVORA. The app shows it and sells nothing.
    case billedElsewhere
    /// More than 100 people: support quotes a plan.
    case quote
    /// This server can't take App Store purchases.
    case unavailable
}

/// What the server said about a signed App Store transaction.
public enum AppleOutcome: String, Decodable, Sendable {
    /// Recorded: the plan applies now.
    case applied
    /// Already known, or older than what the server has. Nothing changed.
    case stale
    /// The purchase belongs to another NEVORA company.
    case owned
    /// The company already pays outside the App Store.
    case web
    /// The company already has a live App Store subscription from another purchase.
    case held
    /// Apple's signature or the details didn't check out.
    case invalid
    case unavailable
}

public extension APIClient {
    /// The plans and how the company pays. nil when the deployment has no billing.
    func ownerBilling() async throws -> OwnerBilling? {
        struct Reply: Decodable { let state: String; let billing: OwnerBilling? }
        let reply: Reply = try await get("api/mobile/v1/owner/billing")
        guard reply.state == "ready" else { return nil }
        guard let billing = reply.billing else { throw APIError.unreadable }
        return billing
    }

    /// Hands a signed App Store transaction to NEVORA. Safe to send again: the server keeps the newest.
    func submitApple(signedTransaction: String, signedRenewalInfo: String?) async throws -> AppleOutcome {
        struct Body: Encodable { let signedTransaction: String; let signedRenewalInfo: String? }
        struct Reply: Decodable { let state: String }
        let (data, status) = try await perform("api/mobile/v1/owner/billing/apple", method: "POST",
                                               body: Body(signedTransaction: signedTransaction, signedRenewalInfo: signedRenewalInfo), authorized: true)
        if (status == 200 || status == 503), let state = (try? JSONDecoder.nevora.decode(Reply.self, from: data))?.state,
           let outcome = AppleOutcome(rawValue: state) {
            return outcome
        }
        throw Self.error(status: status, data: data)
    }
}

// MARK: The App Store

/// A subscription product as the App Store prices it for this person's storefront.
public struct StoreProduct: Equatable, Sendable {
    public let id: String
    /// "$17.00": the App Store's price, the one the person pays.
    public let displayPrice: String
    public init(id: String, displayPrice: String) { self.id = id; self.displayPrice = displayPrice }
}

/// A signed App Store transaction, in Apple's JWS form. NEVORA's server checks Apple's signature; the app never trusts
/// it on its own.
public struct StoreTransaction: Sendable {
    public let id: UInt64
    public let productId: String
    public let accountToken: UUID?
    public let signed: String
    public let renewal: String?
    let finisher: @Sendable () async -> Void
    public init(id: UInt64, productId: String, accountToken: UUID?, signed: String, renewal: String?, finish: @escaping @Sendable () async -> Void) {
        self.id = id; self.productId = productId; self.accountToken = accountToken; self.signed = signed; self.renewal = renewal; finisher = finish
    }
    /// Tells the App Store NEVORA has it, so it stops offering it again.
    public func finish() async { await finisher() }
}

public enum StorePurchase: Sendable {
    case purchased(StoreTransaction)
    /// Ask to Buy, or a bank check. The transaction arrives later through `updates`.
    case pending
    case cancelled
}

/// StoreKit in the app; a stand-in in tests.
public protocol AppStoreClient: Sendable {
    func products(_ ids: [String]) async throws -> [StoreProduct]
    func purchase(_ productId: String, accountToken: UUID) async throws -> StorePurchase
    /// The subscriptions this Apple Account holds now.
    func entitlements() async -> [StoreTransaction]
    /// Signs in to the App Store again and refreshes what it holds (Restore purchases).
    func sync() async throws
    /// Renewals, refunds and finished Ask to Buy purchases while the app runs.
    func updates() -> AsyncStream<StoreTransaction>
}
