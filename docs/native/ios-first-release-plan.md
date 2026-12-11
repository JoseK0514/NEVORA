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

### Phase 2: native Owner signup with the 30-day trial (implemented, verified locally)

Source: branch `claude/ios-employee-swiftui`, commit a18a8984c (server adapters over the web onboarding) and the app
commit after it. Environment: local only (owned loopback Postgres for the integration suite, a local fictional stub
API on 127.0.0.1:4610 and :4611 for the simulator, iPhone 17 simulator). Nothing is deployed, no email was sent, and
no card or charge is involved.

- Server: `/api/mobile/v1/signup/*` relays to the existing registration, verification, provisioning and owner-grant
  services with no new rules. `signup/operations/current` reads the signup's one company, so a relaunch that lost the
  operation ID still finds the setup. One company per registration, enforced by the web service.
- Routing: signup, discovery and policies go to the platform; activation, sign-in and every signed-in call go to the
  company that issued the session (checked in the stub log: activation and Owner calls on :4611, signup on :4610).
- App, five steps: email and consent; check email (Paste button or pasted link, resend after 60 s, use another
  email); business and Owner details (field errors under each field, Return moves to the next field, the workplace
  address is typed as lowercase letters, numbers and hyphens, "address in use" under that field); setting up (live
  stage); password (requirements shown, mismatch, then activation and sign-in). Owner Home shows the trial end and a
  first-step card to Team, with Not now.
- Resume: every step saves what the server accepted. Closing the app on check email or business details reopens the
  same step with the details filled; a lost reply replays the same operation ID; an expired signup session keeps the
  email and starts again. Sign-in offers "Continue setting up your company" while a signup is under way.
- Tests: Kit 55 (12 new for signup). Backend unit `signup.server.test.ts` 8. Owned-Postgres suite `native-signup` 2:
  one phone creates a company, verifies, sets up, activates and signs in at the new company; two phones create two
  companies and each Owner signs in only at their own. `tsc` and `oxlint` clean; strings 590 keys, 0 problems.
- Simulator evidence (fictional, stub API): sign-in with the workplace field, email step, consent missing, check
  email, resume after relaunch, business field errors, address in use, business restored after relaunch, setting up,
  password mismatch and ready, Owner Home with the first-step card and trial row, card dismissed. Spanish: sign-in,
  email step, invalid email, check email, business field errors.
- Still open for this phase: universal links need the Apple team ID for `apple-app-site-association` (the paste
  fallback works without it); the web `/onboarding/verify` page should offer Copy link on a phone; the release
  portal domain value for company hosting. Reduced motion and VoiceOver are not yet checked on these screens.

### Team and employee activation in the app (implemented, verified locally)

Jose asked for everything in the app, with no web handoff, starting with Team and then activation. Source: branch
`claude/ios-employee-swiftui`, the commit after debc5d42a. Environment: local only (owned loopback Postgres for the
integration suite, the local fictional stub API on 127.0.0.1:4610 and :4611, iPhone 17 simulator). Nothing is
deployed, and invitation emails went only to the stub log.

- Server: `GET/POST /api/mobile/v1/owner/team`, `GET owner/team/{employeeId}`, `POST
  owner/team/{employeeId}/invitation` to send or cancel (version-checked, rate limited, masked email) and the public
  `POST /api/mobile/v1/auth/activation` over the existing web invitation and password services. Sign-in now returns
  `password_setup_required` with a replacement proof for a temporary password, so the person chooses their own in the
  app. The app adds Employees only, because the native app serves Owners and Employees.
- App: Team roster (People, No longer active), Add person (field errors, focus on the first problem, ID suggested,
  location and positions), person page (invitation state: none, sent with expiry, failed, canceled, expired, account
  set up, not eligible; Send, Send again, Cancel with confirmation). Sign-in gains "Got an invitation? Set up your
  account": paste the link, choose a password, sign in. A temporary password leads to "Choose your password" and then
  sign-in. The Team row on Owner Home replaces the web card; "On the web" keeps only Schedule.
- Tests: Kit 67 (13 new). Backend unit `team.test.ts`, `activation.test.ts`, `session.server.test.ts` 12. Owned-Postgres
  suite `native-signup` 2, now with a Team journey (add, invite, activate, sign in). `tsc` and `oxlint` clean; strings
  700 keys, 0 problems.
- Simulator evidence, English and Spanish (fictional, stub API), in
  `/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/ios-team-activation-20261205/`:
  roster, add person empty, field errors and filled, new person, invitation sent, cancel confirmation, canceled, set
  up (paste, not a link, password, used link), activated and signed in, temporary password replaced and signed in.
  Two Spanish strings were corrected after capture and checked in the catalog only: the expiry line no longer ends in
  "p. m.." and the set-up status now says "Esta persona inicia sesión…".
- The Paste size limit and the open Team items are resolved in the next section.
- Still open: Schedule, Clocker setup and Owner request history still point to the web; the Managers message on
  sign-in; universal links (Apple team ID).

### Team edits, deactivate, Paste control and accessibility checks (implemented, verified locally)

Source: branch `claude/ios-employee-swiftui`, the commit after a5edd9c87. Environment: local only (owned loopback
Postgres for the integration suite, the fictional stub API on 127.0.0.1:4610 and :4611, iPhone 17 simulator, iOS
Spanish and English). Nothing is deployed and no notification left the machine.

- Server: `POST /api/mobile/v1/owner/team/{employeeId}` edits name, email, phone, location and positions;
  `POST owner/team/{employeeId}/status` deactivates or reactivates. Both are checked against the person's version and
  replay by operation ID, over the web's own person and offboarding rules. The person read adds the version, the
  choices the edit needs, whether the Owner may change status, and the offboarding review once deactivated. A Manager
  can't be reactivated from the app, matching the roles the app serves.
- App: Edit details (Save stays off until something changes; field errors; email focus when opened from "Add their
  email"), "Add their email" under the no-email note, Account card with Deactivate (confirmation) and Reactivate (asks
  for a location when theirs is closed), and "Still to review" with the person's next shifts, open punches and
  corrections after deactivation. Add person and Edit share the location and position pickers.
- Paste: the three paste screens (Set up your account, Forgot password, Owner signup) use `UIPasteControl` at full
  width and 48 pt, with no "Allow Paste" prompt.
- Owner Home: the "No Clocker is set up yet" note moved off the teal band onto its own card, where it was hard to read.
- Tests: Kit 73. Backend unit `team.test.ts` 10. Owned-Postgres suite `native-signup` 2. `tsc` and `oxlint` clean;
  strings 739 keys, 0 problems. New UI test `TeamAccessibilityUITests` passes both cases against the stub.
- Accessibility evidence: Apple's `performAccessibilityAudit` on Set up your account, Team, an active person (top and
  scrolled), Edit details, a deactivated person with follow-up and a deactivated Manager. It reports no missing labels,
  hit-region, trait, clipping or Dynamic Type issues. It still lists contrast flags on text whose colours measure 4.5:1
  or better (teal on its tint 5.37, grey on white 4.96, ink on white 18:1); these are measured during scroll settling
  or through the tab bar material. Two real issues it found were fixed: muted initials (now 5.2:1) and initials capped
  at a fixed text size (now grow with the text, then shrink the letters instead of truncating). Largest accessibility
  text size (XXXL, Spanish) screenshots: Team, person, Edit details, deactivated person; nothing truncates and the
  follow-up icons align to the first line.
- Reduce Motion: Spanish edit, email error, deactivate, confirmation and reactivate run with Reduce Motion on. The new
  views use the app's motion helpers, which drop movement when it's on. `withAnimation(Motion.arrive)` in shared code
  is a spring that ignores the setting; it's app-wide and left for a separate pass.
- Evidence: `/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/ios-team-edit-20261205/`
  (English and Spanish screens, `xxxl/`, `audit/`).
- Known limits: VoiceOver wasn't used on a device; the audit covers labels and traits, not spoken order or rotor
  behaviour. Reduce Motion was checked by setting and code path, without frame capture. Reactivating a Manager stays on
  the web. The Clocker note still says "Set it up on the web".

Release sequence: local verification (done) → Codex independent verification → hosted QA on a Vercel Preview with a
capped Neon budget (cap and cost reported to Jose first) → Development acceptance → Jose's approval before any main
merge or production promotion.
