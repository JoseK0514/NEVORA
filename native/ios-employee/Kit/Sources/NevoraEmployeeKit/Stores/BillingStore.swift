import Foundation
import Observation

/// What the plan screen tells the Owner after a purchase, a restore or a sync.
public enum BillingNotice: Equatable, Sendable {
    case subscribed
    /// Apple is still finishing the purchase (Ask to Buy, a bank check).
    case pending
    case restored
    /// Restore found no NEVORA subscription on this Apple Account.
    case nothingToRestore
    case owned
    case web
    case held
    case invalid
    /// NEVORA didn't answer. The App Store keeps the purchase, and the app sends it again next time.
    case unconfirmed
    /// The App Store didn't answer.
    case storeUnavailable
}

/// The Owner's plans and App Store purchases. The server decides access from Apple's signed transaction; this store only
/// moves signed transactions from StoreKit to NEVORA and shows the answer.
@MainActor @Observable
public final class BillingStore {
    public private(set) var billing: Loadable<OwnerBilling?> = .idle
    /// App Store prices by product ID. A plan without one can't be bought yet.
    public private(set) var prices: [String: String] = [:]
    public private(set) var buying: PlanKey?
    public private(set) var restoring = false
    public private(set) var notice: BillingNotice?
    let app: AppModel
    let store: AppStoreClient

    public init(app: AppModel, store: AppStoreClient) { self.app = app; self.store = store }

    /// Reads the plans again. A note from an earlier purchase or restore goes, so a later visit starts clean.
    public func load() async {
        notice = nil
        billing = .loading(previous: billing.value)
        do {
            let fresh = try await app.client.ownerBilling()
            billing = .loaded(fresh)
            await loadPrices(fresh)
        } catch let error as APIError {
            app.handle(error); billing = .failed(error, previous: billing.value)
        } catch is CancellationError {
            billing = .cancelled(previous: billing.value)
        } catch {
            billing = .failed(.unavailable, previous: billing.value)
        }
    }

    private func loadPrices(_ billing: OwnerBilling?) async {
        let ids = billing?.plans.compactMap(\.productId) ?? []
        guard !ids.isEmpty, ids.contains(where: { prices[$0] == nil }) else { return }
        if let products = try? await store.products(ids) {
            for product in products { prices[product.id] = product.displayPrice }
        }
    }

    public func price(_ plan: OwnerBilling.Plan) -> String? { plan.productId.flatMap { prices[$0] } }

    public func dismissNotice() { notice = nil }

    /// Subscribe, or move to another plan in the same App Store group.
    public func buy(_ plan: OwnerBilling.Plan) async {
        guard buying == nil, let productId = plan.productId, let token = billing.value??.apple?.accountToken else { return }
        notice = nil
        buying = plan.key
        defer { buying = nil }
        do {
            switch try await store.purchase(productId, accountToken: token) {
            case .purchased(let transaction): notice = await submit(transaction, announce: true)
            case .pending: notice = .pending
            case .cancelled: break
            }
        } catch {
            notice = .storeUnavailable
        }
    }

    /// Restore purchases: the App Store asks the person to sign in if needed, then NEVORA gets what this Apple Account holds.
    public func restore() async {
        guard !restoring else { return }
        notice = nil
        restoring = true
        defer { restoring = false }
        do { try await store.sync() } catch { notice = .storeUnavailable; return }
        if billing.value == nil { await load() }
        let outcome = await sendEntitlements(announce: true)
        notice = outcome ?? .nothingToRestore
    }

    /// At sign-in and while the Owner stays signed in: what the App Store holds, then each renewal or refund as it
    /// arrives. Ends when the task is cancelled (sign-out).
    public func watch() async {
        billing = .idle; notice = nil
        await load()
        _ = await sendEntitlements(announce: false)
        for await transaction in store.updates() {
            guard !Task.isCancelled else { break }
            // A finished Ask to Buy opens NEVORA and says so; a renewal the server already knew stays quiet.
            if await submit(transaction, announce: true) == .subscribed { notice = .subscribed }
        }
    }

    /// Sends this company's App Store subscriptions to NEVORA. Returns the notice for the most telling answer, or nil
    /// when the Apple Account holds none for this company.
    private func sendEntitlements(announce: Bool) async -> BillingNotice? {
        guard let token = billing.value??.apple?.accountToken else { return nil }
        let mine = await store.entitlements().filter { $0.accountToken == token }
        var result: BillingNotice?
        for transaction in mine {
            let outcome = await submit(transaction, announce: announce)
            if result == nil || outcome == .subscribed || outcome == .restored { result = outcome }
        }
        return result
    }

    /// One transaction to the server. Finished once the server gives a definite answer; kept otherwise, so StoreKit
    /// offers it again and it's sent on the next launch.
    private func submit(_ transaction: StoreTransaction, announce: Bool) async -> BillingNotice {
        if let token = billing.value??.apple?.accountToken, let mine = transaction.accountToken, mine != token { return .owned }
        let outcome: AppleOutcome
        do { outcome = try await app.client.submitApple(signedTransaction: transaction.signed, signedRenewalInfo: transaction.renewal) }
        catch let error as APIError { app.handle(error); return .unconfirmed }
        catch { return .unconfirmed }
        if outcome != .unavailable { await transaction.finish() }
        switch outcome {
        case .applied:
            await app.confirm()
            await load()
            return announce ? .subscribed : .restored
        case .stale: return .restored
        case .owned: return .owned
        case .web: return .web
        case .held: return .held
        case .invalid: return .invalid
        case .unavailable: return .unconfirmed
        }
    }
}
