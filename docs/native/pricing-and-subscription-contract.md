# Plans and the Apple subscription

Decision recorded December 6, 2026: Jose kept the prices NEVORA already sells, $19 and $29, the same on the web and
in the iPhone app, sold through the App Store in the app. Later the same day he raised the limits: Small covers up to
30 active employees and Team up to 50, with the same features. Companies of 51 or more get a quote. This replaces the
15/30 limits development runs today and the $17/$27/$45 tiers recorded on December 5, which never reached
development.

## Plans

| Plan key | Active employees (the Owner is not counted) | Monthly price |
| --- | --- | --- |
| `small` | 1 to 30 | $19.00 (1900 cents) |
| `team` | 31 to 50 | $29.00 (2900 cents) |

- Headcount means active people whose role isn't OWNER. Each company database already counts this way
  (`nevora_commerce_installation` trigger: `active AND role<>'OWNER'`, since migration 0054).
- Both plans include every feature. Only the headcount differs.
- 51 or more stays `assisted_quote_required`. Nobody can buy it in the app or on the web; support quotes a plan.
- Prices are monthly, in US dollars, and the same on the web (Stripe) and in the iPhone app (Apple). Apple keeps its
  commission from App Store sales; the list price doesn't change to cover it.
- The free trial lasts 30 days, needs no card and covers up to 50 active employees. On day 31 the company pauses
  with `trial_ended`; nothing is charged on its own. The Owner chooses Small or Team on the paused screen (app) or
  in billing (web), and the pause lifts when the store confirms the payment.
- The plan table lives in one place, `services/commerce/model.ts` (`PLANS`). Every limit and amount check reads it.
  Its `sale` flag lets a plan stop being sold later without breaking the subscriptions already on it.
- Signup headcount runs 1 to 50, the same as the plans. Stripe Prices and portal configurations are unchanged: only
  the limits moved. Each existing company moves up one plan's worth: a stored limit of 15 (Small) becomes 30 and a
  stored 30 (Team or the trial) becomes 50. Nobody is charged more and nobody loses people.

## Who pays where

A company pays through exactly one store. `commerce.businesses.billing_source` records it: null (trial, nothing
bought), `stripe` or `apple`.

- With a Stripe subscription that isn't canceled or expired, the app shows the plan and says it's billed outside the
  App Store. The app has no purchase button and no link to web payment, so it stays within App Store rules on
  steering.
- With an Apple subscription that hasn't expired, the web refuses Checkout with `billed_by_apple` and says the
  workplace pays through the App Store. The Owner manages it in iPhone Settings.
- A lapsed subscription in either store frees the company to subscribe again in either store.

## The Apple subscription

- Products: one auto-renewable subscription group, "NEVORA plans", with two monthly products:
  `<bundle id>.plan.small` and `<bundle id>.plan.team`. Ranked team above small, so a move up takes effect at once
  and a move down at renewal (Apple's own rule for one group).
- Only the Owner sees plans or prices. Employees never do.
- No Apple free trial or introductory offer. The NEVORA trial is the only trial.
- Apple charges on the day of purchase, and StoreKit can't move the start date. So during the trial, Subscribe
  opens 7 days before the trial ends (Jose kept this window on Dec 6, 2026). Before that, the plan screen shows the
  date it opens and says that subscribing before the trial ends starts billing that day. Inside the window, a notice
  above Subscribe says billing starts today: Apple charges today, the first month starts today, and the trial days
  left aren't added on. After the trial ends, Subscribe is open at once.
- The web differs: Stripe Checkout during the trial sets `trial_end` to the trial's end, so the first charge waits
  for day 31.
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
5. The payload's `bundleId` is the configured bundle, `productId` is one of the two products, `environment` is in
   the configured list, `appAccountToken` is this company's token, and `type` is `Auto-Renewable Subscription`.

A transaction already tied to another company is refused (`apple_transaction_owned`). One company keeps one
`originalTransactionId` at a time; a new one replaces it only after the old one expired or was revoked.

### Entitlement

- Paid through `expiresDate`. During Apple's billing grace period, paid through `gracePeriodExpiresDate`.
- `revocationDate` (refund or revoke) ends access at once.
- The plan is the product's plan. The server applies that plan's limit (30 or 50) to the company database.

### Server notifications

`POST /v1/apple/notifications` (version 2, `{signedPayload}`) on the commerce origin. The server verifies the
payload like a transaction, drops duplicates by `notificationUUID`, ignores notifications for unknown original
transactions, and reapplies the signed transaction and renewal info it carries. Notifications are a second path;
the app's launch-time sync keeps access right if one is lost.

## Migrations

1. Commerce catalog: `services/commerce/migrations/0006_apple_billing.sql` adds `billing_source`, the Apple fields
   and `commerce.apple_notifications`, and widens `businesses.employee_count` to 1 to 50. Plan keys stay as they are.
2. Each company database: `db/migrations/0102_closure_apple_billing.sql` lets a company billed by Apple close
   (`workspace_closures.billing` accepts `apple`).
3. Each company database: `db/migrations/0103_plan_limits_30_50.sql` moves each stored limit up (15 to 30, 30 to 50),
   sets the default to 50 (the trial) and makes `nevora_commerce_apply_capacity` accept only 30 and 50. Run it once,
   with the app code, before the commerce service that sends 30 and 50 (see the deploy runbook).

## In the iPhone app

- `GET /api/mobile/v1/owner/billing` and `POST /api/mobile/v1/owner/billing/apple` are Owner only and stay open while
  the company is paused. The Kit's `BillingStore` reads the plans and moves Apple's signed transactions to the server;
  `StoreKitClient` (StoreKit 2) is the only code that talks to the App Store.
- The plan screen appears in three places: inline on the paused screen (Day 31 and every other pause), the Plan or Free
  trial row on Owner Home, and Plan in Owner More. Every visit reads the server again.
- Each plan row shows its name (Small, Team; Pequeño, Equipo in Spanish), who it covers and the App Store's own price.
  The screen marks the plan that fits today's team, disables a plan the team is larger than, and puts the
  subscription terms with the Terms of Use and Privacy Policy above Restore purchases (Guideline 3.1.2). Manage
  subscription opens Apple's own sheet. A company billed on the web sees its plan and no purchase button. 51 or more
  people get the support address. A server without Apple setup says subscribing isn't available and gives the
  support address.
- A transaction is finished only after the server gives a definite answer; when NEVORA can't answer, StoreKit keeps it
  and the app sends it again at the next launch.
- Closing a company billed through the App Store tells the Owner to cancel the subscription, with Manage subscription.
- `Configuration/NEVORA.storekit` is a local App Store for Run in Xcode, with the two plans at $19 and $29 and
  descriptions for 30 and 50 employees. Its
  transactions are signed by Xcode, so the server answers `invalid`; it shows the purchase sheet, not the whole
  path. UI tests use the Debug-only `-nevora-test-store` stand-in against a fictional stub instead.

## Configuration (Jose or Codex sets these; nothing here creates paid resources)

| Name | Where | What |
| --- | --- | --- |
| `STRIPE_PRICE_SMALL`, `STRIPE_PRICE_TEAM` | commerce | Unchanged: the existing monthly USD Prices, 1900 and 2900. |
| `STRIPE_PORTAL_SMALL_CONFIG`, `STRIPE_PORTAL_TEAM_CONFIG` | commerce | Unchanged: plan change portal configurations, both or none. |
| `NEVORA_APPLE_BUNDLE_ID` | commerce | The App Store app's bundle id. Without it, Apple purchases answer `apple_unavailable`. |
| `NEVORA_APPLE_ENVIRONMENTS` | commerce | Comma list. Development: `Sandbox`. Production: `Production,Sandbox` (App Review buys in the sandbox). |

App Store Connect (Jose): the subscription group and two products above at the $19.00 and $29.00 price points
(confirm each exact point exists for the US storefront), with display names and descriptions that match the limits:
Small, "NEVORA for up to 30 employees. The Owner isn't counted." (Pequeño, "NEVORA para hasta 30 empleados. El dueño
no cuenta.") and Team, "NEVORA for up to 50 employees. The Owner isn't counted." (Equipo, "NEVORA para hasta 50
empleados. El dueño no cuenta."). Also the App Store Server Notifications v2 URL for production and sandbox, the Paid
Applications agreement, and tax and banking.

Stripe (Codex): the Prices stay. If the Product names or descriptions in the Stripe dashboard, or the portal
configurations' headlines, mention 15 or 30 employees, change them to 30 and 50. No new Price is needed.

## Release sequence

1. Claude builds and tests this locally with fictional data, a Stripe fixture, a generated test certificate chain and
   an Xcode StoreKit configuration.
2. Codex applies commerce migration 0006 and app migrations 0102 and 0103 to development, deploys the app code with
   0103, then the commerce service, sets the two Apple variables, and runs one Stripe reconcile so paid companies
   get their new limit at once.
3. Claude verifies on development with an Apple sandbox purchase from TestFlight and the existing Stripe test Prices.
4. Main and production wait for Jose's approval.
