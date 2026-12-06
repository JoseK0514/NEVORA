# Pricing tiers and the Apple subscription

Decision recorded December 5, 2026, from Jose's message: "1-30 - $17 / 31-50 - $27 and 51 up to 100 will be $45
this excludes owner account".

## Tiers

| Plan key | Active employees (the Owner is not counted) | Monthly price |
| --- | --- | --- |
| `up30` | 1 to 30 | $17.00 (1700 cents) |
| `up50` | 31 to 50 | $27.00 (2700 cents) |
| `up100` | 51 to 100 | $45.00 (4500 cents) |

- Headcount means active people whose role isn't OWNER. Each company database already counts this way
  (`nevora_commerce_installation` trigger: `active AND role<>'OWNER'`).
- 101 or more stays `assisted_quote_required`. Nobody can buy it in the app or on the web.
- Prices are monthly, in US dollars, and the same on the web (Stripe) and in the iPhone app (Apple).
- `small` (15 people, $19) and `team` (30 people, $29) are legacy keys. Existing Stripe subscriptions on them keep
  working, keep their capacity and can move to a new tier through the plan change flow. Nobody can start a new
  subscription on them.
- The free trial stays 30 days. During the trial the company can have up to 100 active employees, the top tier.
- The plan table lives in one place, `services/commerce/model.ts` (`PLANS`). Every limit and amount check reads it.

## Where the limit is enforced

1. Commerce catalog (`commerce` schema, migration `0006_pricing_tiers_apple.sql`): plan keys, signup headcount 1 to
   100, and the Apple fields below.
2. Each company database (app migration `0102_commerce_tier_limits.sql`): `employee_limit` accepts 15, 30, 50 and
   100. The capacity trigger keeps refusing a new active employee above the limit. Nobody is deactivated when a
   plan gets smaller; operations pause with `employee_limit_exceeded` until the Owner moves up or deactivates people.
3. `POST /api/commerce/policy` accepts the same four limits.

## Who pays where

A company pays through exactly one store. `commerce.businesses.billing_source` records it: null (trial, nothing
bought), `stripe` or `apple`.

- With a Stripe subscription that isn't canceled or expired, the app shows the plan and says it's billed on the web.
  The app has no purchase button and no link to web payment, so it stays within App Store rules on steering.
- With an Apple subscription that hasn't expired, the web refuses Checkout with `billed_by_apple`. The Owner manages
  it in iPhone Settings.
- A lapsed subscription in either store frees the company to subscribe again in either store.

## The Apple subscription

- Products: one auto-renewable subscription group, "NEVORA plans", with three monthly products:
  `<bundle id>.plan.up30`, `<bundle id>.plan.up50`, `<bundle id>.plan.up100`. Ranked up100, up50, up30, so a move up
  takes effect at once and a move down at renewal (Apple's own rule for one group).
- Only the Owner sees plans or prices. Employees never do.
- No Apple free trial or introductory offer. The NEVORA trial is the only trial.
- Apple charges on the day of purchase, and StoreKit can't move the start date. So during the trial, Subscribe
  opens 7 days before the trial ends. Before that, the plan screen shows the date it opens. After the trial ends,
  Subscribe is open at once.
- The app passes an `appAccountToken` with every purchase. It is a UUID the server derives from the company
  (HMAC of the business id with the catalog key), so Apple never sees NEVORA's internal ids.
- After a purchase, and on every launch for current entitlements and `Transaction.updates`, the app sends the signed
  transaction to `POST /api/mobile/v1/owner/billing/apple`. The server, not the app, decides access.

### Server verification

`services/commerce/apple.ts` verifies every signed transaction and notification:

1. JWS header `alg` is `ES256` and `x5c` holds three certificates.
2. The root certificate's SHA-256 fingerprint equals Apple Root CA - G3
   (`63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79`, checked
   December 5, 2026 against https://www.apple.com/certificateauthority/).
3. The intermediate verifies against the root and the leaf against the intermediate; all three are valid at the time
   of the check; the leaf carries OID 1.2.840.113635.100.6.11.1 and the intermediate 1.2.840.113635.100.6.2.1.
4. The leaf's key verifies the signature.
5. The payload's `bundleId` is the configured bundle, `productId` is one of the three products, `environment` is in
   the configured list, `appAccountToken` is this company's token, and `type` is `Auto-Renewable Subscription`.

A transaction already tied to another company is refused (`apple_transaction_owned`). One company keeps one
`originalTransactionId` at a time; a new one replaces it only after the old one expired or was revoked.

### Entitlement

- Paid through `expiresDate`. During Apple's billing grace period, paid through `gracePeriodExpiresDate`.
- `revocationDate` (refund or revoke) ends access at once.
- The plan is the product's tier. The server applies that tier's limit to the company database.

### Server notifications

`POST /v1/apple/notifications` (version 2, `{signedPayload}`) on the commerce origin. The server verifies the
payload like a transaction, drops duplicates by `notificationUUID`, ignores notifications for unknown original
transactions, and reapplies the signed transaction and renewal info it carries. Notifications are a second path;
the app's launch-time sync keeps access right if one is lost.

## In the iPhone app

- `GET /api/mobile/v1/owner/billing` and `POST /api/mobile/v1/owner/billing/apple` are Owner only and stay open while
  the company is paused. The Kit's `BillingStore` reads the plans and moves Apple's signed transactions to the server;
  `StoreKitClient` (StoreKit 2) is the only code that talks to the App Store.
- The plan screen appears in three places: inline on the paused screen (Day 31 and every other pause), the Plan or Free
  trial row on Owner Home, and Plan in Owner More. Every visit reads the server again.
- It shows the App Store's own price for each plan, marks the plan that fits today's team, disables plans the team is
  larger than, and puts the subscription terms with the Terms of Use and Privacy Policy above Restore purchases
  (Guideline 3.1.2). Manage subscription opens Apple's own sheet. A company billed on the web sees its plan and no
  purchase button. 101 or more people get the support address. A server without Apple setup says subscribing isn't
  available and gives the support address.
- A transaction is finished only after the server gives a definite answer; when NEVORA can't answer, StoreKit keeps it
  and the app sends it again at the next launch.
- Closing a company billed through the App Store tells the Owner to cancel the subscription, with Manage subscription.
- `Configuration/NEVORA.storekit` is a local App Store for Run in Xcode, with the three plans at $17, $27 and $45.
  Its transactions are signed by Xcode, so the server answers `invalid`; it shows the purchase sheet, not the whole
  path. UI tests use the Debug-only `-nevora-test-store` stand-in against a fictional stub instead.

## Configuration (Jose or Codex sets these; nothing here creates paid resources)

| Name | Where | What |
| --- | --- | --- |
| `STRIPE_PRICE_UP30`, `STRIPE_PRICE_UP50`, `STRIPE_PRICE_UP100` | commerce | Monthly USD Stripe Prices: 1700, 2700, 4500, quantity one, one shared Product. Without all three, Checkout answers `catalog_not_ready`. |
| `STRIPE_PRICE_SMALL`, `STRIPE_PRICE_TEAM` | commerce | Now optional. Keep them while any legacy subscription exists. |
| `STRIPE_PORTAL_UP30_CONFIG`, `..._UP50_CONFIG`, `..._UP100_CONFIG` | commerce | Plan change portal configurations, as before. All three or none. |
| `NEVORA_APPLE_BUNDLE_ID` | commerce | The App Store app's bundle id. Without it, Apple purchases answer `apple_unavailable`. |
| `NEVORA_APPLE_ENVIRONMENTS` | commerce | Comma list. Development: `Sandbox`. Production: `Production,Sandbox` (App Review buys in the sandbox). |

App Store Connect (Jose): the subscription group and three products above, price points $17.00, $27.00 and $45.00
(confirm each exact point exists for the US storefront), the App Store Server Notifications v2
URL for production and sandbox, the Paid Applications agreement, and tax and banking.

## Release sequence

1. Claude builds and tests this locally with fictional data, a Stripe fixture, a generated test certificate chain and
   an Xcode StoreKit configuration.
2. Codex applies commerce migration 0006 and app migration 0102 to development, sets the variables above with test
   Stripe Prices, and deploys.
3. Claude verifies on development with a Stripe test subscription and an Apple sandbox purchase from TestFlight.
4. Main and production wait for Jose's approval.
