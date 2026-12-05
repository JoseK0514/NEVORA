# NEVORA iPhone first release: build plan

Branch `claude/ios-employee-swiftui`, from local HEAD `5a089e195` on December 5, 2026. Claude owns the SwiftUI app and
its native backend; Codex verifies the final candidate. Release sequence: build and verify on the protected QA backend,
then hand the exact candidate to Codex, then Jose approves promotion. No main merge, production activation, live charge
or paid resource happens without Jose's approval.

## Decisions on record (Jose, December 5)

- Sole Owner who deletes their account closes the workspace, with a strong confirmation.
- More gains native edit-contact details and a signed-in password change.
- The signed build reaches a protected Vercel Preview with fictional data only.
- Paid plans: both an Apple in-app subscription and NEVORA web billing (Stripe), one subscription per company on the
  server. Placeholder App Store products until Jose sets plans and prices. Trials stay free with no card.

## What exists, and what blocks the brief

| Area | Exists | Gap |
|---|---|---|
| Signup | Web onboarding: email link (30 min), company and first location, Owner details, policy consent, retry-safe operations, one company per registration | Runs only in `isolated` mode, where each company gets its own Neon project. Public signup is off in the first-release profile. Cookie-bound signup session; `#proof` link opens the web. Owner activation ends at a normal sign-in, no session minted |
| Trial | `commerce.businesses.trial_ends_at` = provisioning time + 30 days, never reset; `accessAt` gives trial, paid, grace or restricted | Commerce is a separate service (`services/commerce`) that must be hosted for QA |
| Native API | Single-company only (`nativeBoundary`), raw bearer token with no company binding | Must accept isolated mode, seal the bearer to the company, and sign in inside the company binding |
| Day 31 | `commerceGate` answers 402 `subscription_required` to every `/api/mobile/v1` route, sign-in, legal and deletion included | Native-shaped `trial_ended` and `billing_unavailable` states; exempt sign-in, me, legal, deletion, sign-out; keep pay statements and timecard reads where the web allows them; Clocker finish-shift rule unchanged |
| Payment | Stripe checkout, portal, webhooks; plans small (15 people, $19) and team (30, $29) | Apple subscription: StoreKit 2, server verification, App Store Server Notifications, one entitlement per company |
| Notifications | `readEmployeeNotificationPage`, visibility and read receipts, destinations per source | No native inbox. `/api/mobile/v1/notifications/*` is deferred (404), so the route goes at `/api/mobile/v1/employee/notifications` |
| Cover follow-up | `readLeaveStaffing` and the web's "Fill shift" repair link | Native Owner approve returns only `done` |
| Pickup | Native `pickUp[]` and `ACCEPT` with stale and refused replies | Needs an end-to-end test after an Owner approves a can't-work |
| Deletion | Verified request, session revocation, `LAST_OWNER` guard; removal and completion notice are a manual runbook | No workspace closure anywhere; must be built |
| Owner first steps | Web first-week card links to Team | `owner/me` has no "invite your first employee" signal |

## Phases

1. **Multi-company foundation.** `nativeBoundary` accepts isolated mode; bearer sealed with `sealWorkspaceToken`
   (company, incarnation, canonical origin); sign-in inside the binding; company discovery in the app; native-shaped
   commerce states. Proof: two fictional companies, cross-company token refused, Owner reopens into the right company.
2. **Native signup and trial.** Header-bound signup session, verification by universal link with a typed-code
   fallback, workspace request and provisioning poll, Owner activation, then native sign-in. Honest states: email sent,
   link expired, setting up, retry, done. Resume after backgrounding, closing or a lost reply. Owner Home shows the
   trial end date and a first-step card to Team.
3. **Day 31 and payment.** Owner plan step with subscription state; Employee "contact your Owner"; Apple subscription
   with server verification and notifications; web-paid companies show as active; duplicate, stale and interrupted
   payments covered with Apple's sandbox and fixtures.
4. **Notifications, cover follow-up, pickup.** Native inbox with read state and links to the right screen; Owner
   approve returns staffing conflicts and a "Find cover" handoff; pickup after a released can't-work, including stale
   and ineligible claims.
5. **Profile, password, deletion.** Edit contact details; change password; sole-Owner workspace closure; tests for a
   sole Owner, an Owner with another Owner, an Employee, and a trial-expired account.
6. **App Store readiness and hand-back.** Privacy manifest and App Privacy answers, review notes (free trial, day 31,
   payment), reviewer accounts; Rams `quick_review` (`via: rules`) on changed UI; backend unit and integration tests,
   Kit, XCUITest, CI; Vercel Preview deploy; signed build on a physical iPhone; screen inventory with status.

Local QA runs isolated mode with the existing `OwnedProvisioningProvider` fixture (local Postgres, no hosted spend).

## Answered (Jose, December 5)

- **Hosted QA:** a small, capped Neon budget for QA signups, with projects deleted after each round. Claude reports
  the exact limit and cost before creating any. The commerce service and Stripe test mode are hosted for the Preview
  under the same rule.
- **Workspace closure:** stops at once. The workspace suspends, employees and the Clocker lose access immediately,
  and records stay under the retention policy for operator removal.
- **Signing:** Jose adds Claude's build to his Apple Developer team and connects his iPhone for the walkthrough.

## Progress

### Phase 1: typed paused states and company binding (implemented, verified locally)

Source: branch `claude/ios-employee-swiftui`, commits 80ba45ed5 and the isolation-test commit after it. Environment:
local only (owned loopback Postgres, a local fictional stub API, iPhone 17 simulator). Nothing is deployed.

- Native routes answer a paused company with `402 workspace_paused` (reason, trial end) and unreadable billing with
  `503 billing_unavailable`. Sign-in, policies, signup, deletion, profile, recorded hours and the Owner billing step
  stay open and skip the billing lookup. `employee/me` and `owner/me` carry `access`.
- Isolated hosting: the host selects the company, native sessions are sealed to it (`nw1_v1` envelope), and a token
  from another company, a raw single-company token, an unknown host or a changed incarnation is refused.
- App: paused screen for Owners (what ended, when) and Employees (ask your Owner), with Help, policies, Delete my
  account and Sign out; a billing-unavailable note; the free trial end on Owner Home. English and Spanish.
- Tests: Kit 43 (6 new). Backend unit 280 (native API, mobile routes, commerce, proxy). Owned-Postgres suites:
  `isolation-native` 4 (new), `isolation-auth` 14, `isolation-routing` 32. `tsc` and `oxlint` clean.
- Simulator evidence (stub API, fictional): Employee paused, Owner trial ended (December 1, 2026), Owner Home trial row
  (ends December 31, 2026). The plan purchase itself arrives in phase 3; until then the Owner's action is Check again.
