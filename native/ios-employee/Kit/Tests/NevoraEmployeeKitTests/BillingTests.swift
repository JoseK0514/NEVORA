import Foundation
import Testing
@testable import NevoraEmployeeKit

/// The Owner's plans and App Store purchases (Jose, Dec 5, 2026; docs/native/pricing-and-subscription-contract.md).
@MainActor
struct BillingTests {
    static let path = "/api/mobile/v1/owner/billing"
    static let applePath = "/api/mobile/v1/owner/billing/apple"
    nonisolated static let token = UUID(uuidString: "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b")!
    static func reply(active: Int = 12, source: String = "null", current: String = "null", opens: String = "null", apple: Bool = true, recommended: String = #""up30""#) -> String {
        let appleJSON = apple ? #"{"accountToken":"3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b","subscribeOpensAt":\#(opens)}"# : "null"
        return #"{"apiVersion":1,"state":"ready","billing":{"plans":[{"key":"up30","employees":30,"amount":1700,"productId":"com.nevora.plan.up30"},{"key":"up50","employees":50,"amount":2700,"productId":"com.nevora.plan.up50"},{"key":"up100","employees":100,"amount":4500,"productId":"com.nevora.plan.up100"}],"recommended":\#(recommended),"current":\#(current),"source":\#(source),"paidThrough":null,"trialEndsAt":"2026-12-30T12:00:00.000Z","activeEmployees":\#(active),"employeeLimit":100,"apple":\#(appleJSON)}}"#
    }

    final class FakeStore: AppStoreClient, @unchecked Sendable {
        let lock = NSLock()
        var purchaseResult: StorePurchase = .cancelled
        var held: [StoreTransaction] = []
        var finished: [UInt64] = []
        var purchasedWith: UUID?
        var syncs = 0
        var failSync = false
        let stream: AsyncStream<StoreTransaction>
        let push: AsyncStream<StoreTransaction>.Continuation
        init() { (stream, push) = AsyncStream.makeStream(of: StoreTransaction.self) }
        func transaction(_ id: UInt64, token: UUID? = BillingTests.token, product: String = "com.nevora.plan.up30") -> StoreTransaction {
            StoreTransaction(id: id, productId: product, accountToken: token, signed: "aGVhZA.Ym9keS\(id).c2ln", renewal: nil) { [weak self] in
                self?.lock.withLock { self?.finished.append(id) }
            }
        }
        func products(_ ids: [String]) async throws -> [StoreProduct] {
            ids.map { StoreProduct(id: $0, displayPrice: $0.hasSuffix("up30") ? "$17.00" : $0.hasSuffix("up50") ? "$27.00" : "$45.00") }
        }
        func purchase(_ productId: String, accountToken: UUID) async throws -> StorePurchase { purchasedWith = accountToken; return purchaseResult }
        func entitlements() async -> [StoreTransaction] { held }
        func sync() async throws { syncs += 1; if failSync { throw URLError(.notConnectedToInternet) } }
        func updates() -> AsyncStream<StoreTransaction> { stream }
    }

    func signedIn(_ transport: StubTransport) async -> AppModel {
        let tokens = MemoryTokenStore(StoredSession(token: Fixtures.token, expiresAt: .distantFuture, employeeId: "QAOWNER", role: .owner))
        let app = AppModel(client: APIClient(origin: BackendOrigin("http://127.0.0.1:1", allowDevelopmentHTTP: true)!, transport: transport, tokens: tokens, appVersion: "t"))
        transport.on("GET", "/api/mobile/v1/owner/me", 200, Fixtures.ownerMe)
        await app.confirm()
        return app
    }

    @Test func readsThePlansAndPricesFromTheAppStore() async throws {
        let transport = StubTransport(), store = FakeStore()
        let billing = BillingStore(app: await signedIn(transport), store: store)
        transport.on("GET", Self.path, 200, Self.reply())
        await billing.load()
        let value = try #require(billing.billing.value ?? nil)
        #expect(value.plans.map(\.key) == [.up30, .up50, .up100])
        #expect(value.plans.map(\.amount) == [1700, 2700, 4500])
        #expect(value.recommended == .up30)
        #expect(value.apple?.accountToken == Self.token)
        #expect(value.plans.map { billing.price($0) } == ["$17.00", "$27.00", "$45.00"])
        #expect(value.offer() == .open)
    }

    @Test func offersOnlyWhatTheCompanyCanBuyNow() throws {
        let decode = { (json: String) throws -> OwnerBilling in
            struct R: Decodable { let billing: OwnerBilling }
            return try JSONDecoder.nevora.decode(R.self, from: Data(json.utf8)).billing
        }
        let now = ISO8601DateFormatter().date(from: "2026-12-10T12:00:00Z")!
        #expect(try decode(Self.reply(opens: #""2026-12-23T12:00:00.000Z""#)).offer(now: now) == .opensOn(ISO8601DateFormatter().date(from: "2026-12-23T12:00:00Z")!))
        #expect(try decode(Self.reply(opens: #""2026-12-09T12:00:00.000Z""#)).offer(now: now) == .open)
        #expect(try decode(Self.reply(source: #""apple""#, current: #""up50""#)).offer(now: now) == .subscribed)
        #expect(try decode(Self.reply(source: #""stripe""#, current: #""team""#)).offer(now: now) == .billedElsewhere)
        #expect(try decode(Self.reply(active: 104, recommended: "null")).offer(now: now) == .quote)
        #expect(try decode(Self.reply(apple: false)).offer(now: now) == .unavailable)
        // A team of 34 can't pick the 30-person plan; a team of 0 can pick every plan.
        let big = try decode(Self.reply(active: 34, recommended: #""up50""#))
        #expect(big.plans.map(big.fits) == [false, true, true])
        let empty = try decode(Self.reply(active: 0))
        #expect(empty.plans.map(empty.fits) == [true, true, true])
    }

    @Test func aCompanyWithoutBillingHasNoPlanScreen() async {
        let transport = StubTransport()
        let billing = BillingStore(app: await signedIn(transport), store: FakeStore())
        transport.on("GET", Self.path, 200, #"{"apiVersion":1,"state":"none"}"#)
        await billing.load()
        #expect(billing.billing == .loaded(nil))
        transport.on("GET", Self.path, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        await billing.load()
        #expect(billing.billing.error == .unavailable)
    }

    @Test func aPurchaseCarriesTheCompanyTokenAndOpensNEVORAOnceTheServerRecordsIt() async throws {
        let transport = StubTransport(), store = FakeStore()
        let app = await signedIn(transport)
        let billing = BillingStore(app: app, store: store)
        transport.on("GET", Self.path, 200, Self.reply())
        await billing.load()
        store.purchaseResult = .purchased(store.transaction(7))
        transport.on("POST", Self.applePath, 200, #"{"apiVersion":1,"state":"applied"}"#)
        let mes = transport.calls("/api/mobile/v1/owner/me").count
        await billing.buy(try #require(billing.billing.value??.plans.first))
        #expect(store.purchasedWith == Self.token)
        #expect(billing.notice == .subscribed)
        #expect(store.finished == [7])
        #expect(transport.calls(Self.applePath).last?.json["signedTransaction"] as? String == "aGVhZA.Ym9keS7.c2ln")
        #expect(transport.calls("/api/mobile/v1/owner/me").count == mes + 1, "Access is read again, so a paused company opens")
        #expect(billing.buying == nil)
    }

    @Test func keepsAPurchaseNEVORACouldNotConfirmSoItIsSentAgain() async throws {
        let transport = StubTransport(), store = FakeStore()
        let billing = BillingStore(app: await signedIn(transport), store: store)
        transport.on("GET", Self.path, 200, Self.reply())
        await billing.load()
        store.purchaseResult = .purchased(store.transaction(8))
        transport.on("POST", Self.applePath, 503, #"{"apiVersion":1,"state":"unavailable"}"#)
        await billing.buy(try #require(billing.billing.value??.plans.first))
        #expect(billing.notice == .unconfirmed)
        #expect(store.finished.isEmpty)
        transport.offline = true
        await billing.buy(try #require(billing.billing.value??.plans.first))
        #expect(billing.notice == .unconfirmed)
        #expect(store.finished.isEmpty)
    }

    @Test func explainsEachRefusalAndFinishesTheTransaction() async throws {
        for (state, notice) in [("owned", BillingNotice.owned), ("web", .web), ("held", .held), ("invalid", .invalid)] {
            let transport = StubTransport(), store = FakeStore()
            let billing = BillingStore(app: await signedIn(transport), store: store)
            transport.on("GET", Self.path, 200, Self.reply())
            await billing.load()
            store.purchaseResult = .purchased(store.transaction(9))
            transport.on("POST", Self.applePath, 200, #"{"apiVersion":1,"state":"\#(state)"}"#)
            await billing.buy(try #require(billing.billing.value??.plans.first))
            #expect(billing.notice == notice)
            #expect(store.finished == [9])
        }
    }

    @Test func pendingAndCancelledPurchasesSendNothing() async throws {
        let transport = StubTransport(), store = FakeStore()
        let billing = BillingStore(app: await signedIn(transport), store: store)
        transport.on("GET", Self.path, 200, Self.reply())
        await billing.load()
        store.purchaseResult = .pending
        await billing.buy(try #require(billing.billing.value??.plans.first))
        #expect(billing.notice == .pending)
        store.purchaseResult = .cancelled
        await billing.buy(try #require(billing.billing.value??.plans.first))
        #expect(billing.notice == nil)
        #expect(transport.calls(Self.applePath).isEmpty)
    }

    @Test func restoreSendsOnlyThisCompanysSubscriptions() async {
        let transport = StubTransport(), store = FakeStore()
        let billing = BillingStore(app: await signedIn(transport), store: store)
        transport.on("GET", Self.path, 200, Self.reply())
        transport.on("POST", Self.applePath, 200, #"{"apiVersion":1,"state":"stale"}"#)
        store.held = [store.transaction(1, token: UUID()), store.transaction(2)]
        await billing.restore()
        #expect(store.syncs == 1)
        #expect(transport.calls(Self.applePath).count == 1)
        #expect(transport.calls(Self.applePath).first?.json["signedTransaction"] as? String == "aGVhZA.Ym9keS2.c2ln")
        #expect(billing.notice == .restored)
        store.held = [store.transaction(3, token: UUID())]
        await billing.restore()
        #expect(billing.notice == .nothingToRestore)
        store.failSync = true
        await billing.restore()
        #expect(billing.notice == .storeUnavailable)
    }

    @Test func watchSendsWhatTheAccountHoldsThenEachRenewal() async throws {
        let transport = StubTransport(), store = FakeStore()
        let billing = BillingStore(app: await signedIn(transport), store: store)
        transport.on("GET", Self.path, 200, Self.reply(source: #""apple""#, current: #""up30""#))
        transport.on("POST", Self.applePath, 200, #"{"apiVersion":1,"state":"stale"}"#)
        store.held = [store.transaction(4)]
        let watching = Task { await billing.watch() }
        for _ in 0..<100 where transport.calls(Self.applePath).count < 1 { try await Task.sleep(for: .milliseconds(10)) }
        #expect(transport.calls(Self.applePath).count == 1)
        store.push.yield(store.transaction(5))
        for _ in 0..<100 where store.finished.count < 2 { try await Task.sleep(for: .milliseconds(10)) }
        #expect(store.finished == [4, 5])
        #expect(billing.notice == nil, "A quiet renewal says nothing")
        transport.on("POST", Self.applePath, 200, #"{"apiVersion":1,"state":"applied"}"#)
        store.push.yield(store.transaction(6))
        for _ in 0..<100 where billing.notice == nil { try await Task.sleep(for: .milliseconds(10)) }
        #expect(billing.notice == .subscribed, "A finished Ask to Buy says NEVORA is open")
        watching.cancel(); store.push.finish()
        await watching.value
    }

    @Test func decodesAnAppStoreSubscriptionForClosing() throws {
        let json = #"{"onlyOwner":true,"company":"Costa Café","billing":{"source":"apple","periodEnd":"2027-01-04T04:00:00.000Z"},"closure":null,"candidates":[]}"#
        let status = try JSONDecoder.nevora.decode(WorkspaceClosureStatus.self, from: Data(json.utf8))
        #expect(status.billing?.source == .apple)
    }
}
