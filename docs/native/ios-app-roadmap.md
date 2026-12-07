# NEVORA iPhone app: phased plan for Owners and Employees

December 5, 2026. Branch `claude/ios-employee-swiftui` at 77e42f4e8. This plan turns three inputs into build order:

- the gap inventory against the web first release (`origin/nevora-first-release` at 01a0471f9);
- the research report `docs/product/reports/Premium iOS workforce app patterns.md` and its notes;
- the critique of the current screens (`docs/product/research_notes/Premium iOS workforce app patterns/mobbin_and_current_app_critique.md`).

The web is the web; the app is the product people carry. We keep feature parity with the first release where Owners
and Employees need it on a phone, and we go further where iOS lets us: Lock Screen, notifications, widgets, Siri,
haptics. Direction B stays (light only, Inter, teal, Phosphor). The server stays the source of truth.

Release sequence for every phase: build and verify locally with fictional data, then Codex verifies independently,
then hosted QA on a Vercel Preview with a capped budget reported to Jose first, then Development acceptance, then Jose
approves the exact build before any main merge, production promotion or App Store submission.

## Where we stand

| | Owner | Employee |
|---|---|---|
| In the app | Signup and 30-day trial, Home (Today figures, missed clock-ins, trial), Team (add, invite, edit, deactivate, reactivate), request approvals (time off, shift changes, time fixes), paused company, Help, policies, delete account (including close the company or make someone else Owner, Phase 0B, waiting on deployment), notifications inbox (Phase 0B, no push yet, waiting on deployment) | Sign-in and account setup, Home (next shift, Needs you), Schedule and confirm week, Time and fix requests, Availability, time off, swaps, cover, pickup, Requests, paused, Help, delete account, notifications inbox (Phase 0B, no push yet) |
| Still on the web, on in the first release | Schedule (view, build, publish, copy week), find cover, notifications, timecards, fix someone's time, Clocker recovery, help someone sign in and Clocker PINs, decided history, team availability, time-off balances, hours export, own profile and password, Clocker setup, Lead/Manager roles, Settings, roster import | Notifications, edit own details, change password, calendar feed, role-specific Help, passkeys (if on), language switch |
| Off on the web too (wait) | Pay and payroll, open shifts, cover offers, Updates, memos, AI manager, reports | Pay statements, open shifts, memos, device alerts |
| Not yet built at all | Apple in-app subscription and day 31, App Store readiness | Notifications on the phone |

Web handoffs in the app today: `OwnerViews.swift:233-243` (Schedule), `OwnerRequestsView.swift:101-103` (decided
history), `SignInView.swift:293` (Managers), `OwnerViews.swift:107` (Clocker), `OwnerRequestsView.swift:272, 273, 424`
("open it on the web"), `PausedView.swift:48` (remove people on the web), `AccountSheets.swift:341-366` (email to
delete).

## How each phase is judged

A phase is done when every item below has evidence in
`/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/<phase>/`. No item is waived without
Jose saying so.

1. **Works:** Kit tests, backend unit tests, the owned-Postgres integration suites and XCUITests pass. `tsc`, `oxlint`
   and the strings check are clean.
2. **Every state exists:** each new screen shows first load, refresh, empty, offline, error, refused, stale and success,
   captured on the simulator with the stub. A state we can't produce is listed, not claimed.
3. **Impeccable audit** (from `/nevora-design-os`): hierarchy, spacing, accessibility, states, on every changed screen.
4. **Rams.ai review:** run Rams on the phase's changed SwiftUI files and screens, fix what it finds, run its fix check,
   and keep the report in the evidence folder.
5. **Accessibility:** `performAccessibilityAudit` UI test on every new screen; largest text size in Spanish; Reduce
   Motion on; VoiceOver pass on a real iPhone once Jose's device is connected (until then, listed as a gap).
6. **Copy:** English and Puerto Rico Spanish written to `docs/design/voice.md`, then the anti-slop check in this plan.
7. **Both languages on screen:** screenshots in English and Spanish for each state.

## Phase 0: foundation kit and release blockers

Goal: the app can pass App Review, and every later screen is built from one set of state, motion and feedback parts.

### 0A. Interaction foundation (iOS, about 1.5 weeks)

The app already has good parts: `Motion` (arrive, leave, page), `Arrive`, `PageTurn`, `Shimmer` and skeletons,
`StatePanel`, `Notice`, `FreshnessLine`, `CommandLabel` (idle, busy, done), `StepIn`, `DropIn`, and haptics on some
sheets. They're used unevenly. 0A makes them the only way to build a state:

- `Motion` gains `press`, `settle`, `swap` and `emphasis` tokens; every animation reads Reduce Motion through one
  helper (fixes the shared `withAnimation(Motion.arrive)` that ignores it today).
- One `Feedback` map for haptics (see Standards); screens call `.feedback(.approved)`, not raw `sensoryFeedback`.
- `AsyncContent` wrapper: first load shows a skeleton shaped like the content; refresh keeps content and shows the
  freshness line; failure with old data keeps the data and adds a notice; failure without data shows `StatePanel`.
- `CommandButton`: wraps `CommandLabel` with a 300 ms delay before the spinner, a minimum 600 ms busy time once shown,
  the check for 700 ms, then the outcome notice.
- `ConfirmSheet` for destructive and money-adjacent actions; system `confirmationDialog` for simple ones.
- `SwipeRow` for approve and decline in lists, with matching buttons inside the row for people who don't swipe.
- Error taxonomy (field, offline, unavailable, unknown outcome, stale version, refused, paused) with one view each.
- Strings lint added to `tools/strings.py` (see the anti-slop rules).

**Status, December 5, 2026: built in one session, committed locally on `claude/ios-employee-swiftui`, not pushed.**
The parts live in `native/ios-employee/App/Design/Kit.swift`, under these names:

- Motion: `withMotion` and `.motion(_:value:)` replace every `withAnimation(Motion…)` and `.animation(Motion…)` in
  the app, and both read Reduce Motion. New tokens: `settle`, `swap`, `emphasis` and `reduced`. Press stays in the
  existing button styles.
- Haptics: `Feedback` (`selection`, `threshold`, `done`, `refused`, `failed`, `weighty`) replaces every raw
  `sensoryFeedback`. `problemFeedback` picks `refused` or `failed` from the problem's kind.
- Loading: `LoadableContent`, `LoadProblem` and `StaleNote` (in place of `AsyncContent`). All 14 load and refresh
  sites use them. Offline is now the info tone with the offline mark on every screen. It used to be info on some
  screens and warning or problem on others.
- Waiting: `CommandLabel` waits 300 ms before the spinner and keeps it at least 600 ms. `StillWorking` appears under
  16 send buttons after 8 seconds: "Still working. There’s no need to tap again." VoiceOver announces it.
- Problems after a write: `Problem` (offline, unconfirmed, refused, unavailable) and `ProblemNote`. Owner decisions
  use them. The other write sheets keep their own strings for now.
- `ConfirmSheet` is built. It's adopted in 0B with full deletion and the sole-Owner closure.
- `SwipeRow` is on Owner Requests. Swipe right to approve, left to decline. Either swipe opens the request on that
  decision, so the Owner still sees the details and confirms. The visible buttons and the VoiceOver actions stay.
- `tools/strings.py` fails the build check on hype words, exclamation marks, emoji and em dashes in either language.
  It found one string, which now reads "Sign in with your new password."

Checked on the iPhone 17 simulator against the local fictional stub:
- English: swipe approve, confirm, the waiting line at 8 seconds, and the outcome.
- Spanish: swipe decline with the note step, and the outcome banner.
- Offline: the stale refresh note and an offline write.
- Reduce Motion on, then off again.

Other checks:
- `TeamAccessibilityUITests` passed: the accessibility audit and Spanish at the largest text size.
- 73 Kit tests passed, and the strings check found 736 keys and 0 problems.
- Rams.ai scored the kit 96. Both serious findings are fixed and verified: the row moved under Reduce Motion, and the
  hidden swipe buttons had test identifiers nothing could reach.
- Evidence: `~/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/phase-0a/`.

**Visual pass, December 5, 2026 (second session), after Jose's screenshots of the swiped rows.** The first pass
checked that things worked, not how they looked. These defects were found and fixed:

| Defect | Fix |
| --- | --- |
| Swipe actions were rounded pills, and the card didn't clip the row | Full-height blocks that the card's own corner clips |
| Text sliding off the card was cut mid-letter | It fades out over the last 72 pt |
| Time ranges broke after the dash ("1:00 p. m. –" / "5:00 p. m.") | A no-break space before the dash and a word joiner after it |
| "1 pendientes", "1 fixes are waiting", "Owner · 1 locations" | Plural forms in the catalog for 10 strings, in English and Spanish |
| At the largest text, a date tile or initials took half the row, so names broke word by word | `CardRow` puts the tile above the text at accessibility sizes, on every list |
| At the largest text, the swipe label sat mid-row, under the tab bar | It sits at the top of the row, beside the name |
| At the largest text, field headers broke mid-word ("Santia-go", "Opcio-nal", "0/50-0") | `FieldHeader` stacks its parts when they don't fit. Used in four sheets |
| At the largest text, confirmations were a narrow pop-up with hyphenated words and no visible way out | `confirmation(…)` switches to a full-width alert at accessibility sizes, on all nine |
| On the person page at the largest text, the initials circle went off the left edge | A real large size, placed above the name at accessibility sizes |
| Button words touched the capsule's top and bottom at the largest text | 8 pt of vertical padding inside the 44 pt minimum |
| "Updated 6:40 PM" was 4.39:1 on the canvas | `greyOnFill`, about 5.2:1 |

New repeatable check: `OwnerRequestsUITests` runs Apple's accessibility audit on these states: the list, each
swipe, a tap that closes an open row, the decline note step, the approve confirmation, and the sheet after
cancelling. It covers English, then Spanish at the largest text size, and attaches screenshots. Nothing is decided,
so the fixture stays as it was.

How the audit was read:
- Every finding was checked against the screenshot.
- Contrast flags on high-contrast text were measured from the pixels: red on white 6.4:1, ink on white 18:1. They
  come from text under the tab bar's glass, the sheet's edge, or the keyboard. Only "Updated" was a real failure.
- "No description" in the note step is the keyboard's empty suggestion slots.
- "Dynamic Type partially unsupported" on confirmations points at the system dialog. That is why it's now an alert at
  large sizes.

Results of that pass:
- `OwnerRequestsUITests` and `TeamAccessibilityUITests` passed, in both languages, 4 of 4.
- The password never reached the log. The only "costa-" matches are the fictional email domain.
- 73 Kit tests passed, and the strings check found 733 keys and 0 problems.
- Rams.ai scored the changed SwiftUI 94 with no critical issues. Its three serious notes were reviewed and left as
  they are, with the reasons in the session notes:
  - an "Online" word in the freshness line;
  - white text on caller-chosen tints, though only teal and red are used and both exceed 6:1;
  - an instant snap under Reduce Motion, which an earlier review asked for.
- Evidence: `phase-0a/visual-pass-2/` (30 screenshots and the audit findings).

Still open:
- VoiceOver on a device.
- `FirstFlowUITests`, which needs the QA backend's fixture credentials.
- A recording that shows Reduce Motion's effect. Still screenshots can't show it.
- Employee Time and Schedule screens weren't photographed this pass. The stub only serves Owner data. They use the
  same range format that was checked on Owner Requests.
- At the largest text size, a swiped row's 160 pt action left room for only part of the name ("Luis Or…" faded
  out). Resolved below with Approve and Decline under each request at accessibility sizes.

Swipe edge, after Jose's decision: the row still slides with the finger. The fade now spans the whole distance the
row has moved, and its outer third is fully clear, so words fade out before the card's edge instead of showing cut
fragments. `OwnerRequestsUITests` passed again in both languages. Screenshots are in
`phase-0a/visual-pass-2/wide-fade-*`.

Accessibility text sizes, Jose's decision on December 5, 2026: at standard sizes the row keeps the wider fade and
the slide that follows the finger. At accessibility sizes, each request has full-width Approve and Decline buttons
under it, and the swipe is off, so the full name and dates stay readable. Each button opens the same sheet as the
swipe, on the same decision, and approving still asks for confirmation. Tapping the request still opens it.
- The buttons sit side by side when they fit, and stacked when they don't. At the largest size they're stacked.
- VoiceOver reads them as "Approve, Luis Ortiz" ("Aprobar, Luis Ortiz"), and Voice Control answers to the visible word.
- The test checks that all four buttons are at least 44 pt tall, that a swipe does nothing at this size, that
  Decline opens the note step, and that Approve opens the confirmation with "Ahora no" visible.
- Apple's audit changes the text size while it checks Dynamic Type. An open row passes through an accessibility
  size, so it comes back closed. The English test now swipes again after each audit. In the app this is the
  intended behaviour: raising the text size to an accessibility size closes an open swipe.
- Results: `OwnerRequestsUITests` passed in both languages, 2 of 2. The password never reached the log. The audit's
  remaining contrast flags are text under the tab bar's or top bar's glass, swiped text fading on purpose, the sheet's
  edge, and one ink-on-white name the page moved under during the audit's text-size pass (ink on white measures 18:1).
- Screenshots: `phase-0a/visual-pass-2/large-text-buttons-*`.

### 0B. Release blockers

| Item | Owner | Employee | iOS | Server |
|---|---|---|---|---|
| **Delete my account, complete.** Replace both email paths (`AccountSheets.swift:341-366`). Sole Owner: transfer to another Owner, or close the company now, or at the end of the paid period (Apple requires a "now" option). Billing warning by source (Apple shows the system cancel sheet; Stripe shows the date). Face ID or password confirmation. | ✓ | ✓ (unchanged path, new states) | 1–2 wk | workspace closure service, retention rules |
| **Notifications.** APNs registration, permission asked at a moment that explains it (after the first schedule view, not at launch), inbox with exact unread count, categories with actions (Approve and Decline for Owners; View shift for Employees), Time Sensitive only for shift-start reminders, per-type settings. | ✓ | ✓ | 2–3 wk | `/api/mobile/v1/notifications` unblocked, device tokens, sends |
| **Day 31 and Apple subscription.** Plan screen with "How your trial works" timeline, StoreKit 2, `appAccountToken` per company, Restore, Refresh for plans paid on the web, Manage by billing source, no second free trial, Employees never see a price. | ✓ | paused screen only | 2–3 wk | App Store Server Notifications v2, entitlement table, double-billing guard |
| **App Store readiness.** Privacy manifest, App Privacy answers, Terms and Privacy in app and listing, review notes, demo Owner (in trial) and demo Employee on development data, signed build on Jose's iPhone. | ✓ | ✓ | 1 wk | demo data |
| **Dead-end copy.** "Open it on the web to see why" becomes the reason from the server and what to do. `PausedView` points to Team in the app. Clocker note becomes a setup checklist row. | ✓ | | 0.5 wk | reasons in API |

Decisions needed before 0B: plan prices and packaging, who may buy, deletion and retention semantics, minimum iOS (17
or 18).

Decided by Jose on December 5, 2026:
- **Closing a company.** When the only Owner closes the company, every employee is signed out right away and gets one
  email or push: the workplace closed its NEVORA account, and they should talk to their employer. Their records are
  kept under the existing retention schedule.
- **Stripe on close now.** The subscription is cancelled at once with no refund for unused days. The screen says so
  before the Owner confirms.
- **Close at the end of the paid period.** Offered next to close now. The company keeps working until then, the Owner
  can undo it, and then it closes on its own. This adds a scheduled close, which the November 16 backend contract
  left out.
- **Minimum iOS.** iOS 18 (Jose, Dec 7, 2026). Liquid Glass from iOS 26 applies only to system chrome.
- **Plan prices (Jose, Dec 6, 2026).** The app sells the web's plans through the App Store at the same prices: Small
  $19 a month for up to 30 active employees, Team $29 for up to 50, the Owner not counted and both with the same
  features. The 30-day trial covers 50 and needs no card. Teams of 51 or more get a quote. Any Owner can buy. Details: `docs/native/pricing-and-subscription-contract.md`.

#### 0B progress: Delete my account, complete (December 5, 2026)

Built on branch `claude/ios-employee-swiftui` (worktree `.claude/worktrees/ios-employee-swiftui`), committed locally
and not pushed. The contract is in `docs/native/company-closure-contract.md`.

- **Server.** Migration `0101_workspace_closure.sql`. `src/lib/workspace-closure/` holds the status, request, undo,
  scheduled finish, the Owner transfer check, the closed-company check and the closure email (leased, retried with
  backoff, five attempts at most). Commerce route `/internal/closure` cancels Stripe with no refund, or at the period
  end. Native routes: `account/workspace-closure` (GET, POST, DELETE) and `owner/team/{id}/owner`. Worker route
  `internal/workspace-closure/run`. Sign-in, the web login and session issuance refuse a closed company.
- **App.** The only Owner chooses between making someone else Owner and closing the company, now or on the paid
  period's last day. The screen shows the billing consequence by source and asks for the password again, then a
  confirmation. A scheduled closure shows its date, its reference and a way to keep the company open. Closing now
  signs out with both references; the next sign-in says the company closed. The support card stays only for builds
  whose policy pages aren't published.
- **Fixed on the way.** `Confirmation` (`App/Design/Kit.swift`) rebuilt the whole screen when text size crossed into
  the accessibility sizes, which reset the chosen path and typed password in every sheet that asks to confirm. It's
  now the full-width alert at every text size, so nothing swaps. Two other fixes were tried and dropped: hanging the
  alert on an empty background, and attaching the alert and the dialog together. Both drew the alert but left it out
  of the accessibility tree, so VoiceOver couldn't reach "Ahora no". The Owner Requests test now checks the alert is
  reachable.
- **Checks run.** Kit 80 of 80. TypeScript and lint clean. Unit tests 18,226 passed, one failure that also fails at
  HEAD (`src/test/manual-publication.test.ts`, the web manuals are stale). Postgres integration: workspace closure 6
  of 6, passkeys 40, account recovery 42. Strings: 790 keys, no problems. UI tests on a local fictional stand-in
  (`CloseCompanyUITests`): schedule, keep open and transfer in English; close now with both references and the
  refused sign-in; the same flow in Puerto Rico Spanish at the largest accessibility size. All passed, Apple's audit
  ran on every state, and the password never reached a log. The audit's remaining flags: disabled submit buttons
  before a password is entered; dark text on white read during the audit's own text-size pass (Phase 0A saw the
  same); and the sign-in links' small hit areas and capped sizes, which predate this work. After the `Confirmation`
  change, every suite that uses it ran again and passed: `CloseCompanyUITests` 3 of 3, `TeamAccessibilityUITests` 2 of
  2, `OwnerRequestsUITests` 2 of 2 (English, and Spanish at the largest size with the alert reachable after the
  audit's text-size pass). No password in any log.
- **Not covered.** No screen reader pass. No run against development Neon or real Stripe: that waits for the
  deployment below. `FirstFlowUITests` (the Employee's own deletion) now finds the confirmation as an alert; it needs
  the QA backend's mail fixture and wasn't run again.
- **Release sequence.** Codex deploys migration 0101, the commerce route and a schedule for the worker route to
  development. Codex also regenerates the web manuals, which `manual-publication` requires before any release. Then
  Claude checks the flow on development with fictional data and a Stripe test subscription. Promotion to main and
  production waits for Jose's approval. Until commerce is deployed, a paying company gets "We couldn't reach
  billing" and nothing changes; a trial company can close.

#### 0B progress: Notifications, step 1 of 3, the inbox (December 5, 2026)

The contract is in `docs/native/notifications-inbox-contract.md`. Step 1 is the inbox; it sends no push.

- **Server.** `GET` and `POST /api/mobile/v1/{employee|owner}/notifications` read the same guarded lists as the web and
  send facts (kind, event, action, dates, names, count, later status), never the web's English sentence or link.
  Opening an item runs the web open link's checks and says which tab it leads to. An Owner's opened item turns read
  (the web's mark-read, now shared as `openNotification`); an Employee's doesn't, because on the web too their read
  state comes from the screen behind the item.
- **App.** A bell with the unread count on both Homes opens Notifications: All or Unread, grouped Today, Yesterday and
  Earlier in the workplace's time zone, each row written in English or Puerto Rico Spanish from the web's rules.
  Tapping a row goes to Requests, Schedule (the right week), Availability or Home; a notice that only the web shows
  says so; one that's gone leaves the list and says so.
- **Not in step 1.** Team updates, pay statements and Clocker photos open on the web for now. An Employee's time-off
  and hours outcomes need the web's "Mark read" in the app when those detail screens arrive.
- **Fixed on the way.** At the largest text, the one-word sheet titles "Notificaciones" and "Accesibilidad" broke
  mid-word; `SheetScaffold(oneLineTitle:)` shrinks them to one line. Inbox rows put the glyph and dot above the text
  at accessibility sizes, as `CardRow` does, so "intercambiar" keeps its line.
- **Checks run.** Unit 6 of 6 (`src/lib/native-api/notifications.test.ts`); Kit 86 of 86; Postgres integration
  3 of 3 for the inbox plus the web's communication notifications, and company access 620 of 620 for the shared
  mark-read. TypeScript and lint clean. Strings: 859 keys, no problems. UI tests on a local fictional stand-in
  (`InboxUITests`), both passed with Apple's audit on every state and no password in any log: the Owner in English
  (bell count, rows, the web-only note, a gone notice leaving, the Unread filter, a request leading to Requests, the
  count going down) and the Employee in Puerto Rico Spanish at the largest size (rows, outcome wording, the web-only
  note, a swap ask leading to Requests and staying unread, the week to confirm leading to Schedule). The audit's
  flags: the bell's count is capped at a size on purpose (the bell's label carries it), and a contrast reading on a
  row below the visible screen.
- **Not covered.** No screen reader pass. The stand-in has no schedule data, so the Schedule tab after a tap shows
  its load problem; the app did ask for the notice's week (December 7) and its neighbours. Not run against
  development: the routes need deploying first.
- **Step 2, push sign-up (done Dec 6, 2026; sends nothing).** Bearer versions of status and challenge live at
  `/api/mobile/v1/{employee|owner}/notifications/device/{status|challenge}`. They pass `withNativeEmployee`/
  `withNativeOwner`'s proof to the same `createNativeRegistrationHandlers` (`deviceStatus`/`deviceChallenge`), which
  accept no cookie, no browser Origin and only the caller's role path; the SQL checks, limits and storage are the
  web's. `features.pushNotifications` on Employee `me` now reports whether every `NATIVE_PUSH_*` setting is present.
  The app keeps a P-256 key in the Secure Enclave (software in the simulator), gets Apple's device token, signs the
  challenge and posts it to the existing cookie-free completion route. The permission card appears on Schedule after
  the week loads (Employee) or on Home (Owner), never at launch; Not now hides it for good, and More › Notifications
  turns them on or off and sends a person who declined in iOS to iPhone Settings. A changed device token is renewed
  with `rotate` under the same key; Turn off signs a `detach`, and Turn on uses `reconcile` so it works again after a
  turn-off, a sign-out or another person on the same iPhone. A status read that was out while the person turned
  notifications on or off is dropped, and the wait for Apple's device token ends after 20 seconds even when iOS never
  answers.
  - **Evidence.** Server: 172 push unit tests, including the bearer cases (wrong role path, cookie, browser Origin,
    Manager and Lead refused, selectors refused, unconfigured 503). Kit: 110 tests, including turning on again after
    a turn-off and a stale read that must not undo a turn-off; the signed bytes match the
    server's `nativeProofBytes` byte for byte, and the server's `verifyNativeProof` accepts a signature made by the
    app's key. Simulator: 4 UI tests against a local fictional stand-in whose completion calls the server's own
    verifier (turn on, turn off and turn on again, each `verified=true`), with a fixed fictional device token; Owner Not now and declined;
    nothing shown where push isn't configured; Puerto Rico Spanish at the largest size, where the card's buttons
    stack full width.
  - **Needs Jose and Codex before a real device registers.** Push Notifications on for the app ID, then
    `aps-environment` added to `Configuration/NevoraEmployee.entitlements` (left out so signing doesn't change
    before the account step); without it iOS refuses to register and the app says "This iPhone couldn’t set up
    notifications". On development, the `NATIVE_PUSH_*` registration settings. `NATIVE_PUSH_ORIGIN` is one origin,
    so company hosting with an origin per company needs a hosting decision.
- **Step 3, delivery.** Needs Jose and Codex: Push Notifications turned on for the app ID, the APNs key in Apple
  Developer (`NATIVE_APNS_*` on development), a schedule for the native dispatch worker, and Jose's approval before a
  first controlled send to his own iPhone.

## Phase 1: the Owner runs the week from the phone

Goal: Schedule leaves Safari. The Owner app becomes the product, not a companion.

### Owner

- **Tabs:** Home · Schedule · Requests · Team · More (Jose, Dec 6: "Add a Team tab"; Spanish: Inicio · Horario · Solicitudes · Equipo · Más).
- **Schedule tab:** week strip with day selection; Day, Week and People views; location filter; draft shifts drawn
  differently from published ones (dashed edge and "Draft" chip, not colour alone).
  - **Shift editor** in one sheet: person, position, location, date, start and end, break, note. Conflicts appear inline
    before saving (overlaps, time off, availability, overtime) with the reason in words.
  - **Quick actions:** long-press a shift for Edit, Duplicate, Move to another day, Delete.
  - **Copy last week** with a preview: "12 shifts · 96 h · 7 people", conflicts listed, then Copy.
  - **Publish review sheet:** what changed per person ("Ana R. · 2 shifts added, 1 moved"), who will see it, then
    Publish. After publish: "Schedule published. Each person with a change can see it in their schedule."
- **Home redesign:** replace the 0 · 0 · 0 tiles with a Today strip that says something true in words when nothing
  applies ("No shifts today"), then Needs you (approvals, unpublished week, unfixed time), then the week at a glance.
  A setup checklist leads until the company is ready: add people, set up the Clocker, publish the first week, choose a
  plan. "Your company" facts move to More.
- **Team tab:** the roster moves from Home to a tab, with search and status filters.
- **Profile and password** for the Owner.

### Employee

- **Home:** next shift with a relative time ("Starts in 2 h 15 min"), coworkers on the same shift, directions, Add to
  Calendar for that shift (system editor, no permission). "Schedule updated · review required" names the week and
  location instead of repeating.
- **Schedule:** changed shifts marked since last view; confirm week stays.
- **Profile:** edit phone and email (with verification), change password.

### Improvements carried in this phase

- Time: estimated hours per week at the top; Fix becomes a 44 pt button, not an edge text link; repeated location
  collapsed.
- Requests: swipe to approve or decline with the conflict warning before the action completes.

Server: mobile schedule read and write, publish diff, copy-week preview, conflicts endpoint (about 3–4 weeks).
iOS: about 6–8 weeks.

## Phase 2: Owner operations and Employee finish

### Owner

- **Find cover** after approving a can't-work: ranked list of people who are free and qualified, with the reason each
  is listed; offer to one or several; status updates live.
- **Timecards:** week review with exception chips (missed punch, long shift, break short, over hours), approve per
  person or all clean ones; "Fix time" for a person; Clocker recovery review.
- **Help someone sign in:** send a password reset, reset or set a Clocker PIN (PIN shown once, then hidden).
- **Decided history** in the app, searchable by person and type.
- **Team availability** and the weekly deadline; a person's time-off balance and adjustments.
- **Hours export:** recorded-hours CSV through the share sheet.
- **Lead role:** make someone a Lead (if Jose approves; Manager stays on the web).

### Employee

- **Calendar feed:** private ICS subscription (no calendar permission; stays in sync).
- **Help:** role-specific how-to content in the app.
- **Language:** a row that opens the system per-app language setting.
- **Passkeys** if the web flag is on for the first release.

Server about 3 weeks; iOS about 5–7 weeks.

## Phase 3: the native layer (where we pass the competitors)

Built once on App Intents and fed by server push.

| Feature | Owner | Employee | Notes |
|---|---|---|---|
| App Intents: "Next shift", "Who's on now", "Approve requests", "Ask for time off" | ✓ | ✓ | Powers Siri, Shortcuts, Spotlight, widget and Live Activity buttons. Spanish phrases checked with real employees. |
| Widgets: Next shift (small, medium, Lock Screen); On now and Needs you (Owner) | ✓ | ✓ | Tinted and clear rendering modes for iOS 26. No pay amounts on any widget or Lock Screen. |
| Live Activity "On shift": started by push when the Clocker records the punch; break timer; ends at clock-out | | ✓ | No location permission needed. Long-shift limit to confirm against Apple docs. |
| Approve from the notification banner | ✓ | | Requires unlock (`.authenticationRequired`). |
| Face ID to reopen | ✓ | ✓ | Password stays the fallback. |
| Liquid Glass chrome pass | ✓ | ✓ | If Jose approves the system tab bar look. Teal stays in content. |

iOS about 6–8 weeks; server about 2–3 weeks (push-to-start tokens, punch event, widget push).

## Phase 4: premium enhancements (scoped by evidence from earlier phases)

Drag to move and resize shifts in the week grid; undo for the last schedule change; Owner "Today's floor" Live
Activity per location; push-updated Owner widgets; Control Center controls; invite by QR code; AlarmKit break alarm
(opt-in, reliability caveat); Accessibility Nutrition Label claims once VoiceOver and 200% text pass every common task.
Features the web keeps off (pay, open shifts, cover offers, Updates) enter only after the web turns them on.

## Interaction, motion and state standards

These apply to every phase. Timings are starting values, tuned on device.

### Motion tokens

| Token | Use | Value | Reduce Motion |
|---|---|---|---|
| `press` | Button and row press | scale 0.97, 0.12 s ease out | opacity 0.85 |
| `arrive` | Content entering | spring 0.42 s, damping 0.9, 8 pt rise, stagger 45 ms (max 6) | fade 0.2 s |
| `leave` | Content leaving | ease in 0.16 s | fade 0.12 s |
| `settle` | Value changes (counts, totals) | `contentTransition(.numericText())`, 0.3 s | none |
| `swap` | Replacing a row's state (pending to approved) | cross-fade 0.2 s plus 4 pt shift | fade |
| `page` | Week pager, tab turn | smooth 0.35 s, 12 pt slide | fade |
| `emphasis` | One-time attention (new item, conflict) | single 1.0 to 1.03 pulse, 0.25 s | tint change only |

Rules: leaving is faster than arriving; nothing loops except the skeleton shimmer and the busy spinner; no bounce on
money, time or legal screens; no motion that delays a person who has already acted.

### Haptics

| Moment | Haptic |
|---|---|
| Toggle, segmented control, day or week change | `.selection` |
| Long-press menu opens; swipe passes its threshold | `.impact(weight: .light)` |
| Server confirms a write (approve, publish, save, send) | `.success` |
| Server refuses or a field fails | `.warning` |
| Unknown outcome, offline after a write attempt | `.error` |
| Destructive confirm sheet appears | `.impact(weight: .medium)` |

Haptics fire on the server's answer, never on the tap alone. One haptic per outcome.

### Waiting

- **Under 300 ms:** no indicator.
- **First load:** skeleton shaped like the content (`ShiftCardSkeleton`, `RowsSkeleton`), shimmer off under Reduce
  Motion. No full-screen spinners.
- **Refresh:** keep the content; pull to refresh or the freshness line ("Updated 5:36 PM") changes when done.
- **Writing:** the button holds its size and shows the spinner after 300 ms; the rest of the form stays readable and
  locked. After 8 s, a line under the button: "Still working. Your request won't be sent twice."
- **Long server jobs** (company setup, publish to many people): named stages, not a percentage we can't measure.

### Confirmation

- **Reversible and small** (approve one request, save a shift): no dialog; the button shows the check, then a notice
  in the past tense.
- **Affects other people or can't be undone** (publish, deactivate, delete shift, decline with message): a dialog whose
  title names the action and the thing, a body with the consequence, and a button that repeats the verb. "Cancel"
  only closes.
- **Account, money or company** (delete account, close company, subscribe): a sheet with the full consequence, the
  billing source, and a typed or biometric confirmation where Apple or the law asks for it.

### Success

Quiet and specific, past tense, what we confirmed and nothing more: "Schedule published" · "Horario publicado".
The button's check, a `.success` haptic, then a notice that stays until the next action. No confetti, no "Great job".

### Errors

| Kind | What the person sees | Where | Recovery |
|---|---|---|---|
| Field | What's wrong with this field and how to fix it | Under the field; focus moves to the first problem | Fix and resend |
| Offline | "You're offline. Your [request] wasn't sent." | Notice above the action | Try again when online; the draft is kept |
| Unavailable | "[Thing] didn't load. Try again." | `StatePanel` or notice over old data | Try again button |
| Unknown outcome | "We couldn't confirm your request. Try again: it won't be sent twice." | Notice | Same operation ID on retry |
| Stale version | "Someone changed this [shift] while you were editing. Here's the latest." | Sheet stays open, fields refreshed, the changed values marked | Review and save again |
| Refused | The server's reason in plain words and what to do next | Notice | The next step as a button when there is one |
| Paused | Who can fix it and how | `PausedView` | Owner: plans; Employee: ask your Owner |

Never "Oops", error codes in the main text, blame, or "Something went wrong" alone.

### Micro-interaction specs

Each spec: trigger · rules · feedback · timing · Reduce Motion · accessibility.

1. **Command button (save, send, approve).** Trigger: tap. Rules: lock the form; after 300 ms show the spinner; keep it
   at least 600 ms once shown; on success show the check for 700 ms and return to idle with the notice; on failure
   return to idle and show the error. Feedback: `press`, then `.success` or `.warning`. Reduce Motion: fades only.
   Accessibility: the button's label changes to "Sending" then "Sent"; VoiceOver announces the outcome notice.
2. **Swipe to approve or decline (Owner Requests).** Trigger: horizontal swipe on a request row. Rules: leading swipe
   approves, trailing declines; full swipe acts only when there are no conflicts; with conflicts, the swipe opens the
   decision sheet with the warning. The row shows "Approving…" until the server answers, then `swap`s to its decided
   state and leaves the list after 1 s. Feedback: `.impact(.light)` at the threshold, `.success` on confirm.
   Accessibility: custom actions "Approve" and "Decline"; visible buttons inside the row as well.
3. **Publish the week.** Trigger: Publish in the Schedule toolbar. Rules: open the review sheet with changes per person;
   Publish sends one request with an operation ID; draft shifts `swap` to published styling top to bottom with a 30 ms
   stagger. Feedback: `.success`; notice "Schedule published. Each person with a change can see it in their schedule."
   Reduce Motion: all shifts change together with a fade.
4. **Shift editor conflict.** Trigger: changing person, date or time. Rules: check conflicts after 400 ms idle; show
   them inline under the field that causes them with `emphasis`; Save stays enabled for warnings, disabled for hard
   refusals with the reason. Feedback: `.warning` only on Save, not while typing.
5. **Stale version.** Trigger: server answers "changed". Rules: keep the sheet, reload the record, mark each value that
   changed with a teal edge and "Changed" label for 4 s, keep the person's unsaved edits where they don't collide.
   Feedback: `.warning`. Accessibility: announcement listing what changed.
6. **Pull to refresh.** Trigger: pull. Rules: system `refreshable`; content stays; the freshness line updates on success;
   a failure adds a notice over the old data instead of replacing it. Feedback: `.selection` when the refresh starts.
7. **Week pager.** Trigger: arrows or horizontal swipe on the week header. Rules: slide the week's content from the side
   it comes from with `page`; header numbers use `settle`; "This week" chip returns to today. Feedback: `.selection`.
   Reduce Motion: fade.
8. **Destructive confirm (deactivate, delete shift, close company).** Trigger: the red action. Rules: dialog or sheet per
   the confirmation rules; the confirming button repeats the verb; after success the screen shows the new state and
   what's kept ("Their history is kept"). Feedback: `.impact(.medium)` on open, `.success` on done.
9. **Skeleton to content.** Trigger: first data arrives. Rules: skeleton matches the final layout; content `arrive`s in
   reading order; no layout jump larger than 4 pt. Reduce Motion: cross-fade.
10. **Empty state.** Trigger: verified empty result. Rules: title says what's true, one sentence of context, at most one
    action the person can take. "You're all caught up" only for a verified empty queue.
11. **Notification action.** Trigger: Approve on a banner. Rules: requires unlock; the app sends the decision with an
    operation ID in the background; a follow-up local notification states the outcome ("Time off approved for Ana R.")
    or the refusal reason with a "Review" button. Feedback: system.
12. **Live Activity start.** Trigger: server push when the Clocker records a clock-in. Rules: shows location, start time
    and elapsed time; break starts swap the layout to the break timer; ends on clock-out with the total for 15 min.
    No pay amounts. Accessibility: concise VoiceOver label ("On shift at Calle Loíza since 8:02 AM").
13. **Copy last week.** Trigger: Copy last week. Rules: preview sheet with counts and conflicts; Copy creates drafts only,
    never publishes; drafts `arrive` into the grid. Feedback: `.success`; notice "12 shifts copied as drafts."
14. **Long-press a shift.** Trigger: 0.4 s press. Rules: context menu with preview; Move opens a day picker (drag comes in
    phase 4). Feedback: `.impact(.light)`.

## Anti-slop rules for copy and design

Checked on every phase by the strings lint and by review.

- **Banned in UI copy, both languages:** "Oops", "Uh-oh", "Whoops", "Something went wrong" alone, "Seamless",
  "Effortless", "Unlock", "Supercharge", "Elevate", "Boost", "Streamline", "Hassle-free", "All set!", "Great job",
  "Awesome", "Simply", "Just" (as a softener), "¡Listo!", "¡Genial!", "Ups", "fácilmente", exclamation marks, emoji,
  and em dashes inside a sentence (use a period, colon or "·"). The lint fails the build on these.
- **No vague status:** "Schedule updated · review required" must say which week and location.
- **No invented facts:** never "Everyone has been notified" when delivery isn't confirmed; never a count we didn't
  read from the server.
- **No decorative design:** no gradients behind text, no glows, no illustrations for empty states, no stock icons
  outside Phosphor, no badge where a number in the row already says it, no zeros shown as achievements (use words or
  "—").
- **No dark patterns:** no fake discounts or pre-selected plans, no countdown pressure, no hidden Restore, no price for
  Employees, no confirmshaming on decline ("No thanks, I don't care about my team").
- **Owner names** as "Ana R."; no character labels about people (late, absent, no-show) per `voice.md`.

## Decisions for Jose and when they block

| Decision | Recommendation | Blocks |
|---|---|---|
| Plan prices and packaging for Apple | Decided Dec 6: the web's Small ($19) and Team ($29), same price in both stores | Done |
| Who can buy | Any Owner; show whose Apple ID pays | Phase 0 |
| Deletion and retention | Offer transfer, close now, or close at period end; keep legally required time records | Phase 0 |
| Minimum iOS | Raise to 18 | Phase 0 |
| Owner tabs | Decided Dec 6, in Jose's words: "Add a Team tab". Home · Schedule · Requests · Team · More; the roster moves off Home into Team, with search and status filters | Done |
| Lead role from the app | Allow Lead; keep Manager on the web | Phase 2 |
| Live Activity scope | Employee "On shift" first | Phase 3 |
| Liquid Glass tab bar | Use the system look; keep teal in content | Phase 3 |
| Location permission | None for now (punches stay on the Clocker) | Phase 3+ |
| US "Pay on the web" link | Off for the first release | Phase 0 or later |

## Effort and order

| Phase | iOS | Server | Notes |
|---|---|---|---|
| 0A Foundation | ~1.5 wk | none | Start now; no decisions needed |
| 0B Blockers | 5–8 wk | 5–7 wk | Deletion first (no pricing decision needed), then notifications, then subscription |
| 1 Owner runs the week | 6–8 wk | 3–4 wk | Can start Schedule UI on the stub while 0B server work runs |
| 2 Operations and Employee finish | 5–7 wk | ~3 wk | |
| 3 Native layer | 6–8 wk | 2–3 wk | Depends on 0B push |
| 4 Premium | 6–10 wk | as needed | Chosen from evidence |

Estimates are rough engineer-weeks from the research report, not commitments. Each phase ends with its Rams review,
Impeccable audit and evidence before Codex verification.
