import Foundation
import StoreKit
import NevoraEmployeeKit

/// StoreKit 2 for the Owner's plan screen. It hands NEVORA Apple's signed form of each transaction and never decides
/// access on the phone: the server checks Apple's signature, the product and this company's account token.
struct StoreKitClient: AppStoreClient {
    func products(_ ids: [String]) async throws -> [StoreProduct] {
        try await Product.products(for: ids).map { StoreProduct(id: $0.id, displayPrice: $0.displayPrice) }
    }

    func purchase(_ productId: String, accountToken: UUID) async throws -> StorePurchase {
        guard let product = try await Product.products(for: [productId]).first else { throw StoreKitError.notAvailableInStorefront }
        switch try await product.purchase(options: [.appAccountToken(accountToken)]) {
        case .success(let result): return .purchased(await Self.transaction(result))
        case .pending: return .pending
        case .userCancelled: return .cancelled
        @unknown default: return .cancelled
        }
    }

    func entitlements() async -> [StoreTransaction] {
        var held: [StoreTransaction] = []
        for await result in Transaction.currentEntitlements where result.unsafePayloadValue.productType == .autoRenewable {
            held.append(await Self.transaction(result))
        }
        return held
    }

    func sync() async throws { try await AppStore.sync() }

    func updates() -> AsyncStream<StoreTransaction> {
        AsyncStream { continuation in
            let task = Task {
                for await result in Transaction.updates where result.unsafePayloadValue.productType == .autoRenewable {
                    continuation.yield(await Self.transaction(result))
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    /// Apple's signed transaction as it came, verified or not: NEVORA's server is the one that checks it.
    private static func transaction(_ result: VerificationResult<Transaction>) async -> StoreTransaction {
        let payload = result.unsafePayloadValue
        // Renewal info tells the server about Apple's billing grace period; the transaction alone still works without it.
        var renewal: String?
        if #available(iOS 17.2, *) { renewal = await payload.subscriptionStatus?.renewalInfo.jwsRepresentation }
        return StoreTransaction(id: payload.id, productId: payload.productID, accountToken: payload.appAccountToken,
                                signed: result.jwsRepresentation, renewal: renewal) {
            await payload.finish()
        }
    }
}

#if DEBUG
/// Local UI tests only (`-nevora-test-store`): a stand-in App Store with the three plans at their prices, so the plan
/// screen can be tested against the fictional stub without an Apple Account. Compiled out of Release.
struct TestAppStore: AppStoreClient {
    static var enabled: Bool { ProcessInfo.processInfo.arguments.contains("-nevora-test-store") }
    func products(_ ids: [String]) async throws -> [StoreProduct] {
        ids.map { StoreProduct(id: $0, displayPrice: $0.hasSuffix("up30") ? "$17.00" : $0.hasSuffix("up50") ? "$27.00" : "$45.00") }
    }
    func purchase(_ productId: String, accountToken: UUID) async throws -> StorePurchase {
        try await Task.sleep(for: .milliseconds(400))
        let body = Data(#"{"productId":"\#(productId)","appAccountToken":"\#(accountToken.uuidString.lowercased())"}"#.utf8).base64EncodedString()
            .replacingOccurrences(of: "=", with: "").replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
        return .purchased(StoreTransaction(id: 1, productId: productId, accountToken: accountToken, signed: "eyJhbGciOiJFUzI1NiJ9.\(body).dGVzdA",
                                           renewal: nil) {})
    }
    func entitlements() async -> [StoreTransaction] { [] }
    func sync() async throws {}
    func updates() -> AsyncStream<StoreTransaction> { AsyncStream { _ in } }
}
#endif
