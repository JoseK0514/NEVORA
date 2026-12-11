# App Store-compliant subscription, trial, paywall and onboarding design for a B2B small-business SaaS iPhone app (research as of 2026-12-05)

Scope: one subscription per company, sold on the web (Stripe) and in the app (Apple IAP). The owner subscribes; staff use the app. US and Puerto Rico storefront first. Puerto Rico is a US territory, and I assume it falls under the "United States storefront" carve-outs. I found no Apple text that names Puerto Rico explicitly (see Gaps).

Source-quality note: the Apple guideline text below was fetched from the live guidelines page on 2026-12-05. The fetch tool returned the first ~100k characters, and every section quoted here was inside that part. Legal status comes from court-document mirrors and law-firm summaries. Some secondary blogs disagree on the current US link-out commission; those disagreements are flagged.

---

## 1. Which App Review Guidelines apply to a company-subscribes, staff-use business app (3.1.1, 3.1.2, 3.1.3, 4.8, 5.1.1(v))

### Takeaway
A self-serve SMB SaaS app that lets an owner buy or unlock a plan inside the app must offer IAP for that purchase (3.1.1). It may also honour plans bought on the web under 3.1.3(b) Multiplatform Services, provided the same plans are also available as IAP. Staff using the company's paid plan for free is normal "access previously purchased subscriptions" behaviour. The 3.1.3(c) Enterprise exemption (no IAP at all) is narrow: it covers apps "only sold directly by you to organizations", and Apple says consumer and single-user sales must use IAP. On the US storefront, the app may also show buttons and links to web checkout without any entitlement.

### Cited Findings
- **3.1.1:** "If you want to unlock features or functionality within your app, (by way of example: subscriptions, ... unlocking a full version), you must use in-app purchase. Apps may not use their own mechanisms to unlock content or functionality, such as license keys..." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.1 trial rule (non-subscription apps only):** these apps "may offer a free time-based trial period ... by setting up a Non-Consumable IAP item at Price Tier 0 that follows the naming convention: 'XX-day Trial.'" Before the trial starts, the app "must clearly identify its duration, the content or services that will no longer be accessible when the trial ends, and any downstream charges." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.1(a) US carve-out:** the link entitlements "are not required for developers to include buttons, external links, or other calls to action in their United States storefront apps." "In all other storefronts, except for the United States storefront ... apps and their metadata may not include buttons, external links, or other calls to action that direct customers to purchasing mechanisms other than in-app purchase." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.2(a):** auto-renewable subscriptions must "provide ongoing value"; the period "must last at least seven days and be available across all of the user's devices"; "software as a service ('SAAS')" is an example of an appropriate subscription; "Auto-renewable subscription apps may offer a free trial period to customers by providing the relevant information set forth in App Store Connect"; apps that "trick users into purchasing a subscription under false pretenses or engage in bait-and-switch" will be removed. — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.2(c):** "Before asking a customer to subscribe, you should clearly describe what the user will get for the price ... Ensure you clearly communicate the requirements described in Schedule 2 of the Apple Developer Program License Agreement." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3 intro:** apps in this section "cannot, within the app, encourage users to use a purchasing method other than in-app purchase, except for apps on the United States storefront and as set forth in 3.1.1(a) and 3.1.3(a). Developers can send communications outside of the app to their user base about purchasing methods other than in-app purchase." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3(a) Reader apps:** limited to "magazines, newspapers, books, audio, music, and video". So it does not cover a workforce SaaS. — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3(b) Multiplatform Services:** apps "may allow users to access content, subscriptions, or features they have acquired in your app on other platforms or your web site ... provided those items are also available as in-app purchases within the app." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3(c) Enterprise Services:** "If your app is only sold directly by you to organizations or groups for their employees or students ... you may allow enterprise users to access previously-purchased content or subscriptions. Consumer, single user, or family sales must use in-app purchase." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3(f) Free stand-alone apps:** limited to companions for "VoIP, Cloud Storage, Email Services, or Web Hosting", with "no purchasing inside the app, or calls to action for purchase outside of the app." So it does not cover workforce SaaS. — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **4.8 Login Services:** apps that use third-party or social login (Google, Facebook, etc.) for the primary account "must also offer as an equivalent option another login service" that limits data to name and email, lets users keep their email private, and doesn't track for ads. This is not required if the app "exclusively uses your company's own account setup and sign-in systems" or "is an education, enterprise, or business app that requires the user to sign in with an existing education or enterprise account." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **5.1.1(v):** "If your app doesn't include significant account-based features, let people use it without a login. If your app supports account creation, you must also offer account deletion within the app. Apps may not require users to enter personal information to function, except when directly relevant to the core functionality of the app or required by law." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **5.1.1(i):** "All apps must include a link to their privacy policy in the App Store Connect metadata field and within the app in an easily accessible manner." — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **Recent guideline releases:** the most recent revision found is dated **October 16, 2026**. Its only section 3.1 change: the Music Streaming entitlement bullet in 3.1.1(a) was folded into the StoreKit External Purchase Link Entitlement bullet, which was also "clarified that links may be provided to a permitted destination". There were no changes to subscriptions, trials or 5.1.1. — [Apple Developer News, Oct 16 2026](https://developer.apple.com/news/?id=92th7e5i)
- **New 2.5.19 (Oct 16 2026):** bans misrepresenting an app to App Review and then "adding features or functionality that weren't included in the version of the app that was submitted". Penalty: removal from the App Store and the Developer Program. — [Apple Developer News](https://developer.apple.com/news/?id=vvzx6cul)

### Inferences
- **Enterprise exemption:** a self-serve sign-up where a small-business owner creates a company and starts a plan is not "only sold directly by you to organizations" in Apple's practice. It looks like single-user, self-serve sales, and 3.1.3(c) states that "single user" sales must use IAP. The safe reading: if the app sells or upgrades plans in-app at all, use IAP (with an optional US web link). If the app sells nothing in-app, use the "free app, sign in with company account, no purchase UI" model that most competitors use (section 6).
- **Staff access:** staff accessing their employer's paid plan is covered by 3.1.3(b) when the plan is also sold as IAP, or by 3.1.3(c) if the product is sold only to organizations. Employees never see a paywall; only Owner/billing-admin roles should.
- **Sign in with Apple:** not required if the app uses only its own email/password, passkey or magic-link sign-in. It becomes required (or an equivalent privacy-preserving option does) as soon as Google or another social login is added for the primary account. Employees signing in with an employer-issued account fall under the business-app exemption.
- **Trial rule:** the "Non-Consumable Tier-0 XX-day Trial" mechanism applies to non-subscription apps. A subscription app should use App Store Connect introductory offers for an Apple-billed trial. A server-side, no-card company trial is a free tier of the service, not an IAP. Apple doesn't forbid it, but the app must convert through IAP (or a US web link) when the trial ends (section 2 and section 7).

### Gaps
- I found no Apple text that says whether Puerto Rico apps are on the "United States storefront" for 3.1.1(a). App Store Connect treats Puerto Rico as part of the US storefront in practice, but I did not verify this in this pass.
- I did not read the full text of Schedule 2 of the Developer Program License Agreement.
- Guideline 2.1 (demo account and full functionality for review) was not quoted in this pass. It is well known that reviewers need a working demo login for a login-gated app, but I did not re-verify the wording.

---

## 2. Epic v. Apple (2025-2026) and US external purchase links; other regions

### Takeaway
Since the April 30, 2025 contempt order, US-storefront apps may show buttons and links to web checkout with no entitlement and, so far, no Apple commission. On December 11, 2025 the Ninth Circuit upheld the contempt finding. It ruled that a total ban on any commission was overbroad and sent the fee question back to the district court, which has not yet set a fee. On June 30, 2026 the Supreme Court granted review on a narrow contempt question. As of December 2026, US link-outs are allowed, but a future cost-based Apple fee on linked-out purchases is a live risk. Apple still requires most non-reader apps to keep offering IAP alongside the link.

### Cited Findings
- **April 30, 2025 order:** Apple "cannot restrict the placement, formatting, or content of in-app links or buttons"; "cannot impose any commission or fee" on outside purchases; and cannot add scare screens beyond a neutral redirect notice. The order applies to the US storefront only. — [RevenueCat, May 1 2025](https://www.revenuecat.com/blog/growth/apple-anti-steering-ruling-monetization-strategy)
- **Apple's May 3, 2025 guideline update:** "most apps are still required to also offer In-App Purchases (IAP)". Reader apps are the main exception. RevenueCat expected non-reader apps that shipped with only external links to be rejected at their next update. — [RevenueCat](https://www.revenuecat.com/blog/growth/apple-anti-steering-ruling-monetization-strategy)
- **Ninth Circuit, No. 25-2935, decided 2025-12-11:** largely affirmed the contempt finding and the rulings on scare screens and dynamic links. It held the total commission ban overbroad: Apple may charge a fee tied to "the costs that are genuinely and reasonably necessary for its coordination of external links for linked-out purchases, but no more." — [Justia, 9th Cir. opinion](https://law.justia.com/cases/federal/appellate-courts/ca9/25-2935/25-2935-2025-12-11.html); [Fenwick summary](https://www.fenwick.com/insights/publications/ninth-circuit-largely-upholds-ruling-in-epic-v-apple); [SCL LLP summary](https://scl-llp.com/ninth-circuit-upholds-apple-contempt-finding-but-narrows-scope-of-remedial-relief/)
- **Link design:** the Ninth Circuit also lets Apple keep some control over how links look (for example, links not more prominent than Apple's own purchase button). The summaries describe this point differently, so check the opinion before designing link placement. — [Fenwick](https://www.fenwick.com/insights/publications/ninth-circuit-largely-upholds-ruling-in-epic-v-apple); [Ashurst Perkins Coie](https://www.ashurstperkinscoie.com/en/insights/epic-v-apple-the-ninth-circuit-weighs-in/)
- **Supreme Court:** a merits opening brief was filed September 14, 2026 in No. 25-1311, Apple Inc. v. Epic Games, which confirms that certiorari was granted. Secondary reporting says the grant came on June 30, 2026 and is limited to whether a court can hold a party in contempt for violating the "spirit" of an injunction. — [Supreme Court docket PDF](https://www.supremecourt.gov/DocketPDF/25/25-1311/424150/20260914154510009_2026-09-14%20No.%2025-1311%20Apple-Epic%20Merits%20Opening%20Brief.pdf); [Oyez case page](https://www.oyez.org/cases/2026/25-1311) (page content did not render)
- **District court remand:** the judge refused to pause the remand; she called the appropriate commission "a factual issue". — [Courthouse News](https://www.courthousenews.com/apples-fight-over-commissions-for-linked-out-app-store-purchases-continues-in-federal-court/) (seen only as a search snippet; the page returned 403)
- **Apple's proposed rates:** one vendor blog says Apple asked the court on August 14, 2026 to approve 15% standard, 10% for partner programs and 5% for Small Business Program members on linked-out purchases. **Unconfirmed**: I could not verify this against a primary filing. Other vendor blogs still describe US link-outs as 0% commission "for now". — [Dodo Payments blog](https://dodopayments.com/blogs/bypass-app-store-fees-legally); [Fora Soft blog](https://www.forasoft.com/blog/article/how-to-avoid-apple-pay-commission-204)
- **Current guideline text:** still exempts the US storefront from the entitlement requirement for "buttons, external links, or other calls to action". The October 16, 2026 release merged the music-streaming entitlement into the StoreKit External Purchase Link Entitlement and allowed links to "a permitted destination". — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/); [Apple News Oct 16 2026](https://developer.apple.com/news/?id=92th7e5i)

### Inferences
- **US product plan:** keep IAP as the in-app purchase path. Optionally add a secondary "Pay on the web" link for US Owners only, to save Apple's commission and to reuse the existing Stripe billing. Build the link so it can be switched off server-side per storefront. If the district court sets a fee, Apple will probably need reporting on linked-out sales, which is how the existing StoreKit External Purchase Link Entitlement works outside the US. Budget for that.
- **Purchase-flow parity:** for a B2B company plan, the web link should open a pre-authenticated checkout for the same company ID, so the purchase lands on the right tenant.
- **Other storefronts:** the in-app web link is not allowed without the relevant entitlement and its commission and reporting terms, so show IAP only. Plans bought on the web still work everywhere under 3.1.3(b).

### Gaps
- Exact current status of the district-court remand (any fee order after August 2026) was not confirmed from a primary source.
- I did not research the EU (DMA alternative terms), Japan (smartphone act), South Korea or the Netherlands in this pass. A FunnelFox regional-fee article appeared in results but was not read: [FunnelFox](https://blog.funnelfox.com/apple-app-store-fees-2026-eu-dma/).
- I did not confirm whether the Supreme Court has heard argument or scheduled a decision.

---

## 3. StoreKit 2 and server best practices for one subscription per company

### Takeaway
Use one subscription group with tiers inside it (Apple's stated best practice), the system subscription views or a custom StoreKit 2 paywall, and `appAccountToken` set to a server-generated UUID that maps to the **company** (or to the purchasing owner, linked to the company). The server should be the source of truth, fed by App Store Server Notifications v2 and the App Store Server API, alongside Stripe webhooks. Apple-billed trials use introductory offers, which a customer can redeem once per subscription group. Offer codes, promotional offers and win-back offers cover sales-led deals and churn recovery.

### Cited Findings
- **Single group:** "Since people can only buy one subscription within a group at a time, creating a single group is the best practice for most apps." Upgrades take effect immediately with a prorated refund; downgrades take effect "at the next renewal date." — [Apple: Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/)
- **Introductory offers:** the types are free trial, pay as you go and pay up front. "Customers can redeem one introductory offer per subscription group." — [Apple: Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/)
- **Offer codes:** "one-time-use codes (18-digit unique codes), or custom codes (such as SPRINGPROMO)". They can be redeemed in-app via `offerCodeRedemption`. "Existing subscribers can only redeem codes that are an upgrade from or at the same level as their current subscription." Redemption events need App Store Server Notifications. — [Apple: Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/)
- **Promotional offers:** "up to 10 offers for each subscription", for existing or former subscribers. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Win-back offers:** "A win-back offer sheet automatically appears to eligible customers within your app ... with no additional work required". Streamlined purchasing is on by default. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Server status:** "Use the App Store Server API and enable App Store Server Notifications to get real-time changes to the status of your subscriptions." Get All Subscription Statuses returns active, expired, in billing retry or in grace period. `DID_FAIL_TO_RENEW` signals a failed renewal. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Billing recovery:** Apple "attempts to recover it for 60 days" after a failed renewal. The Billing Grace Period can be 3, 16 or 28 days, with no interruption to paid days or revenue if recovered within it. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Family Sharing:** sharing with up to five family members; enabling it "can't be undone". `ownershipType` tells the purchaser apart from family members. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Manage subscription:** use `showManageSubscriptions(in:)`; "always make it easy for people to access the system-provided management UI where they can cancel if they wish." A retention offer or survey may be added around it. — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Price increases:** some increases require subscriber consent. If the subscriber doesn't consent, "their subscription expires at the end of their current billing cycle." — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **appAccountToken:** it is a purchase option (`Product.PurchaseOption.appAccountToken(_:)`) that carries a UUID, which comes back on the signed transaction. The App Store Server API also has a "Set App Account Token" endpoint for existing transactions. — [Apple docs: appAccountToken](https://developer.apple.com/documentation/storekit/product/purchaseoption/appaccounttoken(_:)); [Apple docs: Set App Account Token](https://developer.apple.com/documentation/appstoreserverapi/set-app-account-token). **Caveat:** neither page's body rendered in my fetch, so the endpoint path (`PUT /inApps/v1/transactions/{transactionId}/appAccountToken`), constraints and introduction date are unverified.

### Inferences
- **Family Sharing:** leave it off. A company plan is not a family product, and turning it on is irreversible.
- **Entitlement model:** keep a single server table, company → plan, status, source (`stripe` | `app_store`), expiry, Apple original transaction ID and Stripe subscription ID. The app reads entitlement from the server, not from on-device StoreKit alone. Employee devices then never need StoreKit state.
- **Token mapping:** generate the `appAccountToken` per company, store it, and pass it on purchase. Reject or flag a transaction whose token doesn't match the signed-in owner's company. This also helps tell an owner's personal Apple ID purchase apart from the company record.
- **Double billing:** block it. If a company already has an active Stripe subscription, hide or disable IAP purchase and show "Billed on the web; manage on the web" (US: a link is allowed; elsewhere, plain informational text only). If an Apple subscription is active, the web billing portal should say "Managed by Apple" and point to the Apple Account subscriptions page.
- **Trial eligibility:** a company that already had a no-card server trial is still eligible for an Apple introductory offer, because Apple tracks eligibility per Apple ID and subscription group. To avoid a second free month, sell the day-31 IAP without an introductory offer, or with an intro offer only for companies that never trialled. Apple eligibility is per Apple ID, so server-side gating is needed: for example, show the no-intro product to post-trial companies.
- **Staffing the work:** SubscriptionStoreView reduces UI work and review risk. A custom SwiftUI paywall gives brand control but must reproduce every required disclosure (section 4).

### Gaps
- The appAccountToken doc body and the Set App Account Token endpoint details are unverified (page rendering failed).
- I did not fetch WWDC sessions on SubscriptionStoreView or StoreKit 2 for exact API details.
- I found no Apple guidance specific to "organization" purchases, such as one Apple ID paying for a company with several admins. This is a known gap in IAP: the subscription is tied to the purchaser's Apple ID, and only that person can cancel or change it through Apple.

---

## 4. Paywall and plan-screen UX that converts without dark patterns and passes review

### Takeaway
Apple's own checklist: plan name and duration, what's included, the full renewal price as the most prominent price, trial length plus the price after the trial, a way to sign in or restore, and links to Terms of Use and the Privacy Policy (both in-app and in metadata). Keep the flow short. RevenueCat's 2026 benchmarks favour longer trials (17-32 days) and show hard paywalls converting about 5x better than freemium at day 35, with similar one-year retention.

### Cited Findings
- **Apple's required elements:** "Subscription name and duration, and the content or services provided during the subscription period"; "Full renewal price, shown clearly and prominently, and localized"; "the amount that will be billed must be the most prominent pricing element in the layout"; breakdown prices (for example, per month for an annual plan) "should be displayed in a subordinate position and size"; for trials, "clearly indicate how long the free trial lasts and the price billed once the free trial is over"; "A way for current subscribers to sign in or restore purchases"; "your app and App Store metadata must include links to your Terms of Use and Privacy Policy"; "keep the purchase flow simple and only ask for necessary information." — [Apple: Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/)
- **3.1.2(c):** describe what the user gets for the price before asking them to subscribe. — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **Competitor disclosure example (Homebase US listing):** "The Account charges payment upon confirmation of purchase", "Subscription automatically renews unless turned off at least 24 hours before the end of the current period", "Auto-renewal may be disabled at any time in your settings after purchase", plus Terms and Privacy URLs. — [Homebase App Store listing](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)
- **Hard paywall vs freemium:** median day-35 trial-to-paid is 10.7% for hard paywalls vs 2.1% for freemium (down from 12.1% in 2025). Annual-plan retention after a year is roughly equal (27% vs 28%). — [RevenueCat State of Subscription Apps 2026](https://www.revenuecat.com/state-of-subscription-apps-2026/); [RevenueCat trends blog](https://revenuecat.com/blog/growth/subscription-app-trends-benchmarks-2026)
- **Trial length:** trials of 17-32 days convert at a 42.5% median; trials of 4 days or less convert at 25.5%; "55% of all 3-day trial cancellations happen on Day 0." — [RevenueCat SOSA 2026](https://www.revenuecat.com/state-of-subscription-apps-2026/) (figures came through search summaries; I did not open the full report)
- **Business category:** RevenueCat publishes a business-category cut, which I did not read. — [RevenueCat SOSA 2026 Business](https://www.revenuecat.com/state-of-subscription-apps-2026-business)

### Inferences
- **Patterns that pass review and avoid dark patterns:**
  - Show annual and monthly plans with the billed amount largest ("$X billed yearly", with "≈$Y/mo" smaller).
  - No pre-selected plan tricks, no countdown timers, no hidden close button.
  - Show the trial end date as a calendar date ("Free until Jan 4, then $X/month").
  - A visible Restore Purchases control, plus Terms and Privacy links on the paywall itself.
- **Day-31 behaviour for a no-card trial:** a "trial ended" screen for Owners only. It keeps their data intact and states read-only status. It offers Subscribe (IAP), "Already subscribed on the web? Refresh" and, US only, an optional "Pay on the web" link. Employees see a neutral "Your workspace is paused; ask your owner" state with no price UI. This matches 3.1.1's requirement to state up front, before the trial, what stops working and what it costs.
- **Trial length:** a 30-day trial is in RevenueCat's best-converting band (17-32 days).

### Gaps
- The RevenueCat paywall-design reports (copy and layout A/B results) were not read in this pass.
- I found no B2B-specific iOS paywall conversion benchmark. The RevenueCat numbers are dominated by consumer apps.

---

## 5. Flow-by-flow patterns: no-card trial, restore, web vs in-app management, free staff, account deletion, in-app sign-up

### Takeaway
Apple explicitly requires an in-app account-deletion path that deletes the account, not just deactivates it, and that warns about Apple billing continuing. Sign-up inside the app is allowed. A no-card trial is a server-side free tier. Restore and "manage subscription" behave differently depending on whether billing is Apple or Stripe.

### Cited Findings
- **What deletion means:** "Offer to delete the entire account record, along with associated personal data ... only offering to temporarily deactivate or disable an account is insufficient." It must be "easy to find in your app. Typically, it's included in the app's account settings." — [Apple: Offering account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Website completion:** if finishing deletion needs a website, "include a link directly to the page on your website where they can complete the process." Non-regulated apps "should not require people to make a phone call, send an email, use a chat support flow". — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Subscriptions at deletion:** "If a person has an auto-renewable subscription, notify them that billing will continue through Apple and ask them to cancel their subscription before continuing." Use `showManageSubscriptions` or the link https://apps.apple.com/account/subscriptions/. Deletion may be scheduled for subscription expiry "as long as there's also an option to delete the account immediately." — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Sign in with Apple:** apps that support it "should use the Sign in with Apple REST API to revoke user tokens." — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Timing:** manual or slow deletion is acceptable if users are told how long it takes and get a confirmation. "Apps that make it unnecessarily difficult for someone to delete their account will not pass review." — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Retained data:** deleting removes data "that the developer isn't legally required to maintain". — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **Restore:** paywalls need "A way for current subscribers to sign in or restore purchases." — [Apple](https://developer.apple.com/app-store/subscriptions/)
- **Free staff use:** "The 7shifts app is free for all restaurant employees to use as part of your 7shifts subscription." — [7shifts App Store listing](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)

### Inferences
- **Employee deletion:** an employee deleting their own login should remove their personal account and profile data. Employer-held records the company must keep by law (timesheets, payroll history) can be retained or anonymised, citing Apple's "legally required" carve-out.
- **Owner deletion:** an Owner deleting their account while the company is subscribed needs:
  1. A billing warning, branched by source: Apple ("billing continues through Apple; cancel first", with a showManageSubscriptions button) or Stripe ("cancel on the web"; US: a link is allowed; elsewhere this is account management, not purchase steering).
  2. A choice to transfer ownership or delete the company.
  3. An "immediately" option.
- **Restore Purchases:** this re-syncs StoreKit transactions (`AppStore.sync()`), posts them to the server with the appAccountToken and refreshes company entitlement. Next to it, "Refresh plan status" covers Stripe-billed companies.
- **Manage subscription:** branch on source. Apple-billed: `showManageSubscriptions` (only the purchaser's Apple ID can change it, so show "Billed to the Apple ID of [owner]"). Stripe-billed: an informational "Manage billing on the web". In the US a direct link is allowed. Outside the US the guidelines say nothing either way for B2B account management, so the conservative choice is text without a link (see Gaps).
- **In-app sign-up:** creating a company in-app is fine. Ask only for what's needed (5.1.1(v), and Apple's "only ask for necessary information"). If Google sign-in is offered, add Sign in with Apple (4.8).

### Gaps
- I found no Apple text that addresses linking non-US users to a web billing portal for *managing* (not buying) a B2B subscription. The 3.1.3(a) External Link Account Entitlement is limited to reader apps.

---

## 6. How competitors handle IAP vs web billing on iOS (US App Store listings, fetched 2026-12-05)

### Takeaway
There are two camps. **IAP sellers**: Homebase and Deputy list in-app purchases. **Free companion apps with web-only billing**: When I Work, Connecteam, 7shifts, Sling and Square Team list no IAP. They are free downloads where staff, and usually owners, sign in to an account whose plan is bought on the web.

### Cited Findings
- **Homebase:** IAP: Essentials Plan $30.00, Plus Plan $70.00, Essentials Annual $289.00, Plus Annual $669.99. The description has auto-renew and cancellation terms and Terms and Privacy URLs. No free trial is mentioned. Prices in the description ($24.49/mo) don't match the IAP list. — [Homebase US listing](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)
- **Deputy:** IAP shown: "10 users: $59.99", "25 users: $144.99". The description says "Sign up for a free trial today. No setup fee" and "Pick the plan to suit your business: monthly, annually or flexi". Terms (deputy.com/subscription-agreement) and Privacy links. — [Deputy US listing](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- **When I Work:** listed as Free, with no IAP section and no billing text. — [When I Work US listing](https://apps.apple.com/us/app/when-i-work-staff-scheduling/id383126470)
- **Connecteam:** Free, no IAP. A user review mentions a free version and buying a paid level, presumably on the web. — [Connecteam US listing](https://apps.apple.com/us/app/connecteam-team-management-app/id1121613912)
- **7shifts:** Free, no IAP; "free for all restaurant employees to use as part of your 7shifts subscription." — [7shifts US listing](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- **Sling (seller Sling Incorporated):** Free, no IAP; "Try the Sling app for free". A separate third-party "Scheduler: Sling Schedule" app does sell IAP tiers and is not the official app. — [Sling US listing](https://apps.apple.com/us/app/sling-stay-in-sync-your-team/id922995624); [third-party Scheduler app](https://apps.apple.com/om/app/scheduler-sling-schedule/id6446867570)
- **Square Team:** a free app for team members of businesses on Square. Square Shifts has Free (up to five team members) and Plus tiers, with billing managed in Square's web dashboard. — [Square Team listing](https://apps.apple.com/us/app/square-team/id1435368303); [Square Shifts features](https://squareup.com/us/en/staff/shifts/features)

### Inferences
- **No-IAP apps:** these presumably avoid 3.1.1 by having no purchase or unlock UI in the app, so the app only gives access to an account bought elsewhere (3.1.3(b)/(c)-style). Some of them may add US-only web links after 2025. Doing this means the iPhone can't be the place a new owner starts and pays, which conflicts with a native-Owner-signup strategy.
- **IAP apps:** Homebase and Deputy show that a self-serve SMB scheduling product can sell company plans as auto-renewing IAP, priced either as a flat tier (Homebase) or a seat band (Deputy).
- **Our model:** a product that lets an Owner create a company and start a trial on iPhone is closest to Homebase and Deputy. It should offer IAP at conversion and honour web purchases.

### Gaps
- I couldn't tell whether any of these apps show a US web-checkout link inside the app; that needs a hands-on check on a device.
- I didn't fetch Square Team's own listing body for IAP status; search snippets describe it as free.
- Listing prices vary by storefront and date.

---

## 7. Common review rejections for workforce and SaaS subscription apps

### Takeaway
The likely rejection triggers map directly to the rules above:
- Unlocking paid features bought on the web with no IAP equivalent (3.1.1 / 3.1.3(b)).
- Steering to web purchase outside the US (3.1.1(a) / 3.1.3).
- Missing subscription disclosures, Terms or Privacy links, or restore (3.1.2(c) and Apple's subscription guidance).
- No in-app account deletion, or deactivation offered only (5.1.1(v)).
- Social login without Sign in with Apple or an equivalent (4.8).
- Bait-and-switch or hidden features (3.1.2(a), and the new 2.5.19).

### Cited Findings
- **3.1.1:** unlocking via the app's own mechanisms (such as license keys) is prohibited; IAP is required to unlock features. — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **3.1.3(b):** web-acquired access is allowed only if "those items are also available as in-app purchases within the app". — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **Apple's May 2025 position:** most apps must still also offer IAP. Apps shipping external-only links were expected to be rejected at their next update. — [RevenueCat](https://www.revenuecat.com/blog/growth/apple-anti-steering-ruling-monetization-strategy)
- **Deletion:** "only offering to temporarily deactivate or disable an account is insufficient"; making deletion "unnecessarily difficult" fails review. — [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- **2.5.19:** misrepresenting the app to review and adding features after approval leads to removal. — [Apple News Oct 16 2026](https://developer.apple.com/news/?id=vvzx6cul)
- **Required metadata and in-app links:** Terms of Use and Privacy Policy. — [Apple subscriptions](https://developer.apple.com/app-store/subscriptions/); [5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/)

### Inferences
- **Feature flags:** a server-driven link-out or paywall that is hidden during review and turned on later could look like 2.5.19 conduct. Storefront-gated features should be visible and described in review notes.
- **Review account:** give App Review a demo Owner account (with a company in trial) and a demo Employee account. Explain in review notes that staff access is included with the company plan, and that plans can be bought via IAP (and, in the US, on the web).

### Gaps
- I found no published dataset of rejection reasons for workforce or SaaS apps. The list above is derived from the guideline text, not from rejection statistics. Apple's own "common app rejections" page was not fetched in this pass.
