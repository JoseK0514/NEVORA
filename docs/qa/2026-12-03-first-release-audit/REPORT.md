# NEVORA first release: master audit report

- **Date:** December 3, 2026
- **Target:** protected Vercel preview of `nevora-first-release`, deployment `dpl_HTVAsnX868E9FoSeWssdAPBT85TX`, commit `0294cb0722ab840fbcde5a9de4d84e0f543e6c1a` (verified READY before testing). The Clocker pairing test used the branch alias, which serves the same deployment.
- **Mode:** read-only inspection. No app code was changed during the audit. Fixes for findings that need no product decision were added afterwards in this PR; see [Fixes in this PR](#fixes-in-this-pr). Test records were created on the preview database with Jose's approval (see [Test data created](#test-data-created)).
- **Viewports:** Desktop 1440×900 and Phone 390×844. The shared-tablet Clocker was tested at tablet size.
- **Accounts:** the fictional review Owner (`RR-OWNER`) and Employee (`RR-EMPLOYEE`). Credentials are not stored in this repository.
- **Tools:** Playwright on Chromium (storage state per role and viewport, POST counting, CLS observer, offline emulation, `reducedMotion: 'reduce'`, root font-size zoom), source reads at the audited commit, and Mobbin pattern references.
- **Evidence:** `shots/` in this folder. File names are cited in each finding.

---

## 1. Release readiness verdict

**No-Go for commit `0294cb07` as shipped. It can become a Conditional Go once the blockers below are fixed and re-verified.**

The core loops work end to end. Sign-in, time off (request → approve → notification), can't-work (report → approve → notification), publishing, Clocker punches with double-tap protection, role permissions and deferred-feature gating all passed. The blockers sit on the Owner's main scheduling job and on Clocker compliance:

| # | Blocker | Why it blocks |
|---|---|---|
| 1 | **P0. Scheduling is hard-blocked by employee availability, with no Owner override** (F-01) | An Owner can't put a new hire on the schedule until that employee submits hours. Any shift outside those hours is refused. This is the product's main Owner job. |
| 2 | **P1. Uncovered shifts disappear from the Owner's schedule and Home** (F-03) | After a can't-work approval, the shift shows only under Requests › Open cover. The schedule says "0 people · 0 h" and Home says "Open shifts 0", so the gap is easy to miss. |
| 3 | **P1. No break types exist by default, and meal periods aren't checked** (F-05) | Employees can't record a meal break on a new workspace. A 1-minute "Meal" passes with no warning, and the Owner timecard shows "Breaks 0 min" without a flag. This is a Puerto Rico meal-period risk. |
| 4 | **P1. Offer for cover is silently disabled** (F-02) | Assigned-shift cover is in scope, but the button stays disabled ("Needs Owner rule review") until a policy the Owner is never prompted to set is configured. |
| 5 | **P1. Two of the four known-issue fixes fail verification** (KI1, KI2) | Phone text at 200% still truncates the selected time-off dates. Desktop Add Vacation still shows two Cancel buttons. |

**Path to Conditional Go:** fix F-01, F-02, F-03, F-05, KI1 and KI2. Then re-run the flows in this report on a fresh preview and confirm the offline punch queue survives a reload on a real iPad (U-03).

---

## 2. Known-issues verification

| ID | Issue | Desktop | Phone | Result | Evidence |
|---|---|---|---|---|---|
| KI1 | Selected Time off dates readable at 200% text zoom | Pass. Dates fit at 200% text. | **Fail.** At 200% text (root 32px), "Mon, Dec 21" needs 167px but gets 103px, and "Wed, Dec 23" needs 175px but gets 103px. Both are ellipsized. The native date inputs also overflow by 16px (171 vs 155), even at 100%. | **FAIL** | `KI1-timeoff-dates-desktop-text200.png`, `KI1-timeoff-dates-phone-text200.png`, `KI1-timeoff-dates-phone-none.png` |
| KI2 | Add Vacation shows a single Cancel | **Fail.** Two visible Cancel buttons: one in the form footer (y≈1027) and a phone-only one below it (y≈1095). | Pass. One Cancel. | **FAIL** | `KI2-add-vacation-desktop.png`, `KI2-add-vacation-phone.png` |
| KI3 | Today card removed from Home | Pass (Owner and Employee). | Pass (Owner and Employee). | **PASS** | `owner-home-desktop.png`, `employee-home-desktop.png`, `employee-home-phone.png`, `crawl-owner-phone-home.png` |
| KI4 | Scheduling settings › Availability deadline shows `Saving…`, then an inline confirmation | Pass. Frames: `Saving…` (busy, date and Clear disabled), then "Availability deadline saved." Focus returns to Save deadline, with no jump. | Pass. Same frames. | **PASS** | `KI4-deadline-saving-*.png`, `KI4-deadline-saved-*.png` |

**KI2 root cause (source, for the fix):** `src/components/time-off-admin/policies-screen.tsx:174-176` renders both `CorpFormFooter` and a `.c-only-phone .c-setb-phoneacts` Cancel. `corp.css:413-420` hides `.c-only-phone` at ≥768px with an unlayered `!important`. `src/app/app/settings/settings-b.css:223` sets `.c-setb-phoneacts { display:flex !important }` inside `@layer nv-b` with no media query. A layered `!important` beats an unlayered one in the cascade, so the phone-only Cancel shows on desktop. Fix: wrap that rule in `@media (max-width:767px)`, or don't render the phone block when the footer is present.

**KI4 caveat (source only):** when the deadline form opens from `/app/availability`, it uses the `ActionForm` variant in `availability-deadline-form.tsx`, which has no inline success text. Only the Scheduling settings path was browser-verified.

---

## 3. Prioritized findings

Categories: **UI**, **Business Logic**, **Compliance**, **State & Stability**. Repro steps assume the fictional review workspace.

### P0

#### F-01. Owner can't schedule anyone outside their submitted availability, and there's no override
- **Severity:** P0 · **Role:** Owner · **Route:** `/app/schedule/new` · **Viewport:** both · **Category:** Business Logic
- **Repro:** 1) Sign in as Owner. 2) Schedule › Add shift. 3) Choose "Review Newhire", who has no usual hours on file, for any day, 9:00 AM–5:00 PM. 4) Save. 5) Repeat for an employee with hours on file, outside those hours.
- **Expected:** the shift saves. A non-blocking warning ("Outside usual hours") lets the Owner confirm, or availability is advisory.
- **Actual:** the save is refused with "No working hours are on file for this employee. Ask them to propose working hours in Requests…" or "This shift falls outside the employee's usual hours. Change the shift times or choose another person." Newhire was refused on Sat, Fri, Tue and Wed at four time ranges. `src/lib/scheduling/validate-shift.ts:137-138, 284-290` treats `AVAILABILITY_HOURS_MISSING` and `OUTSIDE_AVAILABILITY` as hard errors. The copy ("propose working hours… review their proposal") also leaks the deferred agreed-times concept.
- **Screenshot:** `flow-addshift-ReviewNewhire-after.png`

### P1

#### F-02. "Offer for cover" stays disabled with no explanation the Owner can act on
- **Severity:** P1 · **Role:** Employee (blocked), Owner (cause) · **Route:** `/app/exchange/swap?sourceShiftId=…&mode=cover` · **Viewport:** phone (also desktop) · **Category:** Business Logic
- **Repro:** 1) Owner publishes a week with a shift for Review Employee. 2) Employee opens that shift › Offer for cover. 3) The recipient group is preselected.
- **Expected:** "Offer shift" submits, or the screen explains that the Owner must turn on shift-request approval first.
- **Actual:** the button stays `disabled`. The only hint is "Needs Owner rule review" (`shift-availability-copy.ts:4`). The gate is `!read.check.allowed` in `employee-mobile/creation-view.tsx:170`. Scheduling settings shows "Shift requests: Approval for swaps and coverage — Not set", and nothing prompts the Owner to set it. Can't-work isn't affected.
- **Screenshot:** `p2-sr-Offer-for-cover-form-phone.png`

#### F-03. An uncovered shift is invisible on the Owner's schedule and Home after a can't-work approval
- **Severity:** P1 · **Role:** Owner · **Route:** `/app/schedule?week=2026-11-30&day=2026-12-04`, `/app` · **Viewport:** both · **Category:** Business Logic / State & Stability
- **Repro:** 1) Employee reports can't-work on Fri Dec 4 9–5. 2) Owner approves it under Requests › Shift requests ("Can't work · approved. The shift is off their schedule and still needs cover."). 3) Open Schedule for Fri Dec 4, then Home.
- **Expected:** the day view shows an open or unassigned 9–5 shift, and Home counts it ("1 shift needs cover").
- **Actual:** the day view shows "0 people · 0 h" with no open row. Home shows "Nothing urgent today" and "Open shifts 0". The shift is listed only under Requests › Open cover.
- **Screenshot:** `xr-owner-schedule-after-cantwork.png`, `xr-owner-open-cover.png`, `xr-owner-cantwork-approved.png`

#### F-04. The Employee schedule header keeps stale hours and shift counts after a shift is removed
- **Severity:** P1 · **Role:** Employee · **Route:** `/app/schedule?week=2026-11-30&day=2026-12-04` · **Viewport:** phone · **Category:** State & Stability
- **Repro:** continue from F-03, then sign in as Employee and open Schedule.
- **Expected:** "4 h this week", and "Confirm this week · 1 shift".
- **Actual:** the header still says "12 h this week", and the confirm card says "Nov 30–Dec 6 · 2 shifts". Employee Home correctly says "0 h of 4 h" and "1 shift", so the two surfaces disagree.
- **Screenshot:** `xr-emp-after-cantwork_app_schedule_week_2026-11-30_day_2026-12-04.png`

#### F-05. No break types by default, and short or missing meal periods are never flagged
- **Severity:** P1 · **Role:** Employee (kiosk), Owner (timecards) · **Route:** `/clocker/review-cafe`, `/app/settings/breaks`, `/app/timecards` · **Viewport:** tablet, desktop, phone · **Category:** Compliance
- **Repro:** 1) On a workspace with no break types, clock in on the kiosk. 2) Look for a break action. 3) Owner adds a "Meal, 30 min" break type. 4) Employee starts a Meal break and ends it under 1 minute later, then clocks out. 5) Owner opens Timecards.
- **Expected:** a default Meal break type exists. Ending a meal break early asks for confirmation or a reason. The Owner timecard flags a short or missing meal period on shifts long enough to need one.
- **Actual:** step 2 shows "There are no breaks to choose here yet. Ask your Owner to add one." After the break type exists, the 1-minute meal records with no warning ("Break length under 1 min"). Owner Timecards shows "Breaks 0 min" while the Employee's Time page shows "<1 min break", and nothing is flagged. The break type form says the reference time "never stops a break on its own", which is fine, but nothing else enforces or flags it either.
- **Compliance note:** Puerto Rico's meal-period rule (Law 379 of 1948, as amended by Act 4-2017) generally requires a meal period starting after the end of the 2nd and before the start of the 6th consecutive hour. It is usually one hour, reducible to 30 minutes by written agreement. Missed or short meals can trigger premium pay. Counsel should confirm the exact thresholds before NEVORA encodes them.
- **Screenshot:** the no-break-type kiosk state was captured as page text only (its screenshot was overwritten by the later run, which shows Start break after the Meal type was added: `p1-clocker-07-onclock-menu-tablet.png`). See also `p1-settings-breaks-add.png`, `p1-clocker-10-break-end-tablet.png`, `p1-timecard-detail-desktop.png`, `p1-timecards-after-punch-phone.png`

#### F-06 (KI1). Phone 200% text truncates the selected Time off dates
- **Severity:** P1 · **Role:** Employee · **Route:** `/app/requests?tab=new` · **Viewport:** phone · **Category:** UI (accessibility, WCAG 1.4.4)
- See KI1 above. **Screenshot:** `KI1-timeoff-dates-phone-text200.png`

#### F-07 (KI2). Desktop Add Vacation shows two Cancel buttons
- **Severity:** P1 (declared fix not delivered) · **Role:** Owner · **Route:** `/app/settings/time-off` › Add Vacation · **Viewport:** desktop · **Category:** UI
- See KI2 above. **Screenshot:** `KI2-add-vacation-desktop.png`

### P2

| ID | Finding | Role · Route · Viewport | Category | Repro → Expected vs Actual | Screenshot |
|---|---|---|---|---|---|
| F-08 | **Owner PIN form accepts trivial PINs** | Owner · `/app/employees/RR-EMPLOYEE/clocker-pin` · both | Compliance / security | Set PIN `1111` with a matching confirmation → Expected: trivial or sequential PINs rejected. Actual: saved ("PIN set… Tell them in person"). The mismatch error does work. *Correction (Dec 3): the first version of this report also said the digits were unmasked. That was wrong. The fields are `type=text` on purpose, so iOS doesn't offer a password, but the digits are drawn as dots (`p1-clocker-pin-mismatch.png`).* | `p1-clocker-pin-weak.png` |
| F-09 | **Setup code error blames the wrong thing** | Owner · `/app/settings/clocker` · desktop | UI / copy | From the deployment-hash URL, select Get setup code → Expected: a message about the site address ("Setup codes only work from your main NEVORA address"). Actual: "Not saved. Open Clocker directly on this site and try again." The Owner isn't on Clocker. The cause is the origin lock in `setup.server.ts:30-46`. It works on the branch alias. | `p1-clocker-settings-newcode.png` |
| F-10 | **Offline promise vs outcome is unproven** | Employee · kiosk · tablet | State & Stability | Clock in while offline. The kiosk says "This tablet kept your punch and won't record it twice". Back online, it says "Send it again". After a page reload in a new browser context, the 8:46 clock-in wasn't recorded (state "Off clock"; the timecard only shows 8:44–8:46). This may be an artifact of the test browser not persisting storage, so confirm on a real iPad (U-03). The copy shouldn't promise persistence the queue can't guarantee. | `p1-clocker-15-offline-clockin-tablet.png`, `p1-clocker-16-back-online-tablet.png`, `p1-clocker-17-reload-after-offline-tablet.png` |
| F-11 | **"Open shifts" naming while shift bidding is deferred** | Employee · `/app/exchange` (tab "Open shifts"); Owner · Home tile "Open shifts" · both | Business Logic / copy | Expected: first-release labels say "Shifts to cover". Actual: "Open shifts", the deferred feature's name. The cover form also says "They can request it in Open shifts". | `crawl-employee-phone-exchange.png`, `crawl-employee-desktop-exchange.png`, `p2-sr-Offer-for-cover-form-phone.png` |
| F-12 | **Deferred routes redirect silently** | Both · e.g. `/app/exchange/open-shifts`, `/app/payroll`, `/app/billing` · both | UI | Expected: a brief "Not available yet" notice, or a 404. Actual: silent redirect to `/app` (CLS up to 0.196 during the redirect). Gating itself passes (no deferred UI leaked). | `p1-auth-_app_exchange_open-shifts-desktop.png` |
| F-13 | **Layout shift on phone Timecards and Time exports** | Owner · `/app/timecards`, `/app/payroll-export` · phone | UI / performance | CLS 0.336 (Timecards) and 0.208 (Time exports). The target is < 0.1. Reserve skeleton heights to match the loaded rows. | `crawl-owner-phone-timecards.png`, `crawl-owner-phone-payroll-export.png` |
| F-14 | **Timecard side panel text escapes its card** | Owner · `/app/timecards` › row · desktop | UI | "Approval opens Mon, Dec 7 once the missing time is resolved." sits flush to the card edge, and its first letters are cut ("esolved"). | `p1-timecard-detail-desktop.png` |
| F-15 | **Past dates accepted silently** | Owner · `/app/schedule/settings`, `/app/schedule/new` · both | Business Logic | The workspace showed a deadline of Mon, Nov 16 for the week of Nov 30. Saving Nov 26, already past on Dec 3, produced no warning. A shift on Mon Nov 30, already past, saved without a warning. Expected: "This date has passed" confirmation. | `KI4-deadline-saved-desktop.png`, `flow-addshift-ReviewEmployee-after.png` |
| F-16 | **Thursday week start vs Mon–Sun schedule weeks** | Owner · `/app/schedule` · both | UI / copy | "Week starts on: Thursday" produces "Planning week Thu, Dec 3 – Wed, Dec 9. This planning week spans two schedule weeks. Each part is edited and published with its own week." Publishing still happens per Mon–Sun week. Recommend locking v1 to one week definition. | `crawl-owner-desktop-schedule_settings.png`, `flow-publish-warnings.png` |
| F-17 | **Touch targets under 44pt on phone** | Both · segmented tabs on Requests, Shift requests, Team, Clocker PINs, Timecards, Profile language (36px tall), Time exports checkboxes (20×20), Availability "Requests" link (61×16) · phone | UI (HIG) | Raise to ≥44pt, or extend the hit area with padding. | `crawl-owner-phone-profile.png`, `crawl-owner-phone-payroll-export.png` |
| F-18 | **Time off date fields show no focus ring on the native date segments** | Employee · `/app/requests?tab=new` · desktop keyboard | UI (WCAG 2.4.7) | Tabbing moves through the month, day and year segments with no visible ring (other controls show a 2px outline). | `kb-employee-_app_requests_tab_new.png` |
| F-19 | **Status message announced twice** | Owner · `/app/schedule` after saving a shift · both | UI (a11y) | "This week's availability hasn't been confirmed. The usual availability was used." appears twice in the status region. | `flow-addshift-ReviewEmployee-after.png` |
| F-20 | **Break minutes disagree between roles** | Owner vs Employee · Timecards vs Time · both | State & Stability | The same break shows "0 min" to the Owner and "<1 min" to the Employee. Use the same rounding in both. | `p1-timecard-detail-desktop.png`, `p1-timecards-after-punch-phone.png` |
| F-21 | **Jargon and hard-to-act copy** | Both | UI / copy | "Needs Owner rule review", "Partly checked" (Employee Home › Shift requests), "Schedule removed · Action needed", "spans two schedule weeks". Rewrite in plain language per `docs/design/voice.md`. | `p2-sr-Offer-for-cover-form-phone.png`, `crawl-owner-desktop-schedule_settings.png` |
| F-22 | **Sheets lack dialog semantics** | Employee · swap, cover and can't-work sheets · phone | UI (a11y) | Sheets are plain forms with no `role="dialog"`, `aria-modal` or focus trap, so screen readers can wander behind them. | `p2-sr-swap-form-phone.png` |
| F-23 | **"Review time off" quick action shows with nothing to review** | Owner · `/app` · both | UI | The quick action is always present. Hide it or show a count. | `owner-home-desktop.png` |
| F-24 | **Decision: build-week and templates are reachable** | Owner · `/app/schedule/build-week`, `/app/schedule/templates` · both | Business Logic (scope) | Neither is in the deferred list, and both load. Confirm they belong in v1 or add them to `src/lib/first-release.ts`. | – |

### Passed checks (no action)
- **Auth:** the login renders on both viewports. Wrong credentials show a generic error. An empty submit shows inline errors. Double-click sends 1 POST (pending state is `aria-busy`). Reset with a bad or missing token shows a clear error. Screenshots: `p1-auth-login-*.png`, `p1-auth-wrong-creds-phone.png`.
- **Time off:** empty and reversed ranges are validated. Double-click sends 1 POST. "Request sent". The request reaches Owner Home ("1 thing needs you") and the queue. Approving shows `Approving…` then "Time off approved", and the Employee gets a notification plus Decided status. Screenshots: `p2-emp-timeoff-sent-phone.png`, `xr-owner-home-with-request.png`, `xr-owner-timeoff-approved.png`, `xr-emp-after-approve-_app_notifications.png`.
- **Can't-work:** 1 POST, `Submitting…`, then "Report sent". It reaches Owner Home and Shift requests. Approval sends a notification. Screenshots: `p2-sr-cantwork-sent-phone.png`, `xr-owner-cantwork-approved.png`.
- **Swap:** correctly shows "No one to swap with right now" when no teammate has hours, and excludes past shifts. Screenshot: `p2-sr-swap-form-phone.png`.
- **Publish:** double-click sends 1 request. The pre-publish review flags missing staffing, and "Publish anyway" works. Screenshots: `flow-publish-warnings.png`, `flow-publish-done.png`.
- **Permissions:** Employee access to `/app/employees*`, `/app/schedule/{new,settings,publish}`, `/app/timecards/corrections` and recovery pages redirects to `/app/restricted`. Settings and Time exports show "for Owners" pages with no data.
- **Deferred features:** agreed times, open-shift bidding, payroll, billing, updates, memos, branding, photos and accrual are not reachable from navigation, and direct URLs redirect (see F-12).
- **Keyboard:** the Owner nav tab order is logical with a visible 2px ring. A skip link is present.
- **Reduced motion:** with reduced motion on, only short colour and opacity fades of 0.12–0.15s remain, plus one 0.15s `scale` transition (see §5).

---

## 4. Clocker compliance and stability assessment

| Area | Result | Notes |
|---|---|---|
| Pairing | Pass with caveat | One-time setup code with QR, "Connect tablet", and Owner session signed out on the tablet. The code is origin-locked, so it fails on deployment-hash URLs (F-09). |
| Identity | Pass | An unknown Employee ID still goes to the PIN step (no ID enumeration). A wrong PIN gets a generic error. The PIN pad masks input and says "Your PIN is not your NEVORA password". |
| PIN management | **Needs work** | Trivial PINs are accepted (F-08). The digits are masked as dots. |
| Punch integrity | Pass | Clock in, break start and end, and clock out each sent exactly 1 POST despite double-taps. Clock-out asks for confirmation. Each confirmation screen shows a reference, the time and the duration. The screen auto-clears after 8 or 30 s. |
| Breaks and meals | **Fail (compliance)** | No default break types, no short-meal confirmation, no missing-meal flag, and break minutes disagree between roles (F-05, F-20). |
| Offline | **Unverified, risk** | Offline and back-online states are clear and say it "won't record twice". Persistence across a reload wasn't proven (F-10, U-03). |
| Timecard sync | Pass | Punches appear on Owner Timecards and Employee Time within seconds. A scheduled shift with no punch is flagged "Missing shift time", with Enter hours, Check can't-work and Didn't work actions. |
| Language | Pass | The Español toggle (114×56) is reachable on every kiosk screen. |

**Overall:** the kiosk is stable and resistant to double-taps. It shouldn't be relied on for Puerto Rico hourly compliance until meal-period handling (F-05) and PIN strength (F-08) are fixed and offline persistence is proven on hardware.

---

## 5. Recommended v1 cuts and UI/motion refinements

**Cuts and scope locks for v1**
1. **Hide "Offer for cover"** until the Owner sets the swaps-and-coverage approval policy. Better: ship a sensible default ("Owner approves") so the button works on day one (F-02).
2. **Lock "Week starts on" to Monday** for v1, or hide it, to remove the two-week planning split (F-16).
3. **Remove or relabel every "Open shifts" string** while bidding is deferred (F-11).
4. **Decide on build-week and templates** (F-24). If they aren't in scope, add them to `firstReleasePathAvailable()`.
5. **Make availability advisory in v1:** warn, don't block, with an "Assign anyway" confirmation (F-01). Rewrite the copy to drop agreed-times wording.

**UI refinements**
- **Time off date range (KI1):** at large text sizes, stack start and end vertically with full labels ("Starts Mon, Dec 21" / "Ends Wed, Dec 23") instead of two fixed-width chips. Range pickers such as Expedia's (Mobbin) put start → end in a header row that wraps. eBay's "Schedule time away" stacks labelled start and end blocks. Both survive large type.
- **Uncovered shift row:** show an "Open · needs cover" lane in the Owner day and week view, with a count on Home (F-03).
- **Meal break guard:** when a Meal ends under the reference time, show "End meal early? Your meal is set to 30 min" with Keep on break / End anyway. Flag the timecard (F-05).
- **Skeleton geometry:** match loaded row heights on Timecards and Time exports (F-13).
- **Targets:** raise segmented controls to 44pt on phone (F-17).

**Motion (GSAP, per the NEVORA design OS)**
- **Sheets:** 220ms ease-out slide-up with a 120ms scrim fade. On close, reverse at 160ms. Under reduced motion, use a 0ms swap with opacity only.
- **Kiosk confirmations:** a 240ms checkmark draw plus a fade-in of the time. They add no delay to the auto-clear timer.
- **Save states (deadline, availability):** keep the `Saving…` → inline text swap. Add a 150ms fade on the confirmation, not a slide, so focus and position stay put.
- **Reduced motion:** drop the remaining `scale` transition (two elements on Owner Home) when `prefers-reduced-motion: reduce` is set.

---

## 6. Unverified workflows

| ID | Workflow | Why not verified |
|---|---|---|
| U-01 | Two-person swap end to end | No second employee could be scheduled because of the F-01 availability block, so there was no swap partner. |
| U-02 | Cover offer submit, pickup and approval | Blocked by F-02. |
| U-03 | Offline punch auto-flush after reconnect and reload | The test browser context didn't persist the queue. Needs a real iPad in Safari or the installed PWA. |
| U-04 | Password-reset email delivery and successful reset | No test mailbox. Real notifications weren't sent, per CLAUDE.md. |
| U-05 | Account activation and invitation acceptance | Same as U-04. |
| U-06 | Physical iPad and iPhone (Safari, PWA install, on-screen keyboard) | Chromium emulation only. |
| U-07 | Screen reader pass (VoiceOver/NVDA) | Semantics checked via DOM only (F-19, F-22). |
| U-08 | Manager role | No Manager account was provided. |
| U-09 | Time export CSV reconciliation against timecards | The week wasn't finalized (approval opens Dec 7). |
| U-10 | Owner approval of Employee time corrections | No correction was submitted, to keep the test week clean. |
| U-11 | Availability deadline saved from `/app/availability` (ActionForm variant) | Source read only (see KI4 caveat). |

---

## Test data created
All on the preview database, fictional, under the review workspace:
- Review Employee: usual hours saved, and shifts on Mon Nov 30 (9:00 AM–1:00 PM) and Fri Dec 4 (9:00 AM–5:00 PM). The week of Nov 30–Dec 6 was published.
- Time off request Dec 21–23: submitted and approved.
- Can't-work report for Fri Dec 4: submitted and approved. An open-cover item remains.
- Break type "Meal" (Meal, 30 min reference).
- Availability deadline for the week of Nov 30 saved during KI4.
- Clocker: tablet "Claude QA tablet" paired to Review Café. Review Employee's Clocker PIN was reset to a new fictional value, not recorded here. Punches on Dec 3 from 8:44 to 8:46 AM, with a meal break of under 1 minute.

No real notifications, emails or SMS were sent. The fictional employee has no email and a 555 number.

---

## Handoff for fixes
Suggested order: F-01 → F-03/F-04 → F-05 → F-02 → KI2 (one-line CSS media query) → KI1 → P2 batch. Every fix needs desktop and phone browser evidence plus a re-run of the matching flow above.

---

## Fixes in this PR

Commit `92e3dc0a6` fixes the findings that need no product decision. The audit text above still describes commit `0294cb07` as audited.

| Finding | Status | Change | How it was checked |
|---|---|---|---|
| KI1 / F-06. Phone 200% text truncates Time off dates | **Fixed** | `timeoff-corp.css`: the date row uses `repeat(auto-fit, minmax(min(100%, 9.5em), 1fr))`, so it keeps two columns at normal text size and stacks at 200%. This also fixes the clip at 360px. | Rule injected into the live preview at 360, 375 and 390px, at 100% and 200% text: no clipped date. `shots/KI1-timeoff-dates-phone-text200-after.png` |
| KI2 / F-07. Desktop Add Vacation shows two Cancel buttons | **Fixed** | `settings-b.css`: the phone action stack is limited to `max-width: 767px`. | Patched rule on the live preview: visible Cancel buttons went from 2 to 1 on desktop and stayed at 1 on phone. `shots/KI2-add-vacation-desktop-after.png`, `shots/KI2-add-vacation-phone-after.png` |
| F-03. Uncovered shift hidden on the Owner schedule | **Partly fixed** | `schedule/page.tsx`: open cover requests for the week now show as open-shift rows on the company schedule, linked to the cover request. Rows are skipped when an open-shift gap already covers the same slot. | Typecheck and the schedule suites. **Not browser-verified.** Not yet covered: the location-scoped manager view, and the Home "Open shifts" tile count, which comes from the server action center. Changing that count changes a data contract, so it is left for a separate decision. |
| F-04. Employee week header keeps stale hours | **Fixed** | `employee-schedule-corp.tsx`, `employee-my-schedule.tsx`: an approved can't-work shift stays listed but no longer counts toward the week's hours or shift count. | New unit test, which fails without the fix. **Not browser-verified.** |
| F-08. Owner PIN form accepts trivial PINs | **Fixed** | New `src/lib/clocker/pin-strength.ts`. The PIN action now refuses repeated digits (`1111`) and straight runs (`1234`, `9876`) with "That PIN is easy to guess. Choose 4 digits that don't repeat or run in order." (EN and ES). | Unit tests for the rule and the action. **Not browser-verified.** Existing PINs are not checked again. |
| F-09. Setup code error blames the wrong thing | **Fixed** | `settings/clocker/actions.ts`: an origin rejection now says "Tablet changes can't be saved from this address. Open NEVORA from its usual address and try again." (EN and ES). Server checks are unchanged. | Unit test. **Not browser-verified.** |
| F-11. "Open shifts" naming while shift bidding is deferred | **Fixed (first release only)** | With the first-release profile on, the Shift requests tab reads "Shifts to cover · n" ("Por cubrir · n") and the creation hint says "They can request it in Shifts to cover". Other profiles keep "Open shifts". | Typecheck and copy suites. **Not browser-verified.** |
| F-13. Layout shift on phone Timecards | **Partly fixed** | `timecards.tsx`: the phone Time tools card no longer renders while the first load is in progress, so it stops pushing content down. | Typecheck and the timecards suites. **Not browser-verified.** A 64px top-frame shift remains and needs a separate look. |
| F-14. Timecard side panel text escapes its card | **Fixed** | `timecards-corp.css`: the period-note rule now targets `.c-tc-sheet .c-tc-sheet__period-note`, so the card padding applies. | Patched rule on the live preview: padding went from 0 to 18px. `shots/F14-timecard-note-desktop-after.png` |

**Waiting on Jose's decision:** F-01 (availability as a warning with "Assign anyway", or an Owner override), F-02 (default the shift-request policy to "Owner approves", or hide Offer for cover until it's set) and F-05 (a default 30-minute Meal break type, an early-end prompt and a timecard flag, with counsel confirming the Puerto Rico thresholds).

**Not started:** the other P2 items (F-10, F-12, F-15 to F-24).

**Checks run on this branch:** `npm run typecheck`, oxlint on the changed files and `npm run format:check` all passed. The affected test suites ran 1,914 tests in 272 files with no failures.

**Before merge:** no preview has been built from this branch. Branch pushes don't create one, and a new deployment needs Jose's approval. The browser checks above patched the audited preview's CSS in place. Every fix still needs a re-run of its flow on a fresh preview at desktop and phone sizes.
