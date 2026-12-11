# Owner round, December 8–9, 2026: hand-over

Branch: `claude/owner-app` in `.claude/worktrees/owner-app`. It is local only: not pushed, not merged.
Status: merged with `claude/ios-phase1` (Jose approved, Dec 9) and fully green on the combined code: all 64 Owner UI tests and all 336 Kit tests pass. Nothing is pushed. Dec 9–10: the independent review's 15 items and nits are fixed on top of dd294b635 (see "Independent review fixes"); 56 of 64 passed in the full run on the final code, and the other 8 are explained there (time of day, weekday, a stuck Simulator), 4 of them passing on rerun.

Jose's instructions, Dec 8 at night:
- "lets just do option B for now from the home v2"
- "revise every single page and feature to upscale all of the things that are not clean, premium, or extremely
  user-friendly and also we will implement dark mode across the app"
- "make sure you take decisions for me and keep this going, test this once done on the ios simulator e2e, there is zero
  error tolerance margin finish means done and waiting for my approval to merge when i return"

## Decisions (made by recommendation while Jose slept)

| # | Decision | Why |
|---|---|---|
| D1 | Owner Home is mock v2, Direction B: the green Today card ("2 / 4 clocked in", faces ringed by status, one alert), then "For you today". | Jose's pick. |
| D2 | The figure counts shifts: clocked in or on break, over today's shifts. A person clocked in with no shift is said in words under it. | "5 / 4" would read as an error. |
| D3 | The alert names only the first person who needs a look (not in yet, then no clock-in, then late). Others become "1 more needs a look". The full list is on Schedule's day view, which the card opens. | The v2 mock: "only the problem worth a look". |
| D4 | "For you today" order: time off, swaps and can't work, time fixes, open shift claims, late checklists (amber, someone's waiting), then publish this week, approve timecards, next week, set up the Clocker (teal, the Owner's own jobs). | People waiting come first. |
| D5 | "Approve timecards" counts last week's cards that can be approved, with their hours, and opens Timecards on last week. | Owners approve a week once it's over. |
| D6 | "Build next week" shows from Thursday when next week has no shifts; "Publish next week" shows from Thursday when it has unpublished shifts. | Earlier is noise. Thursday leaves time to post the week. |
| D7 | The This week day chart, the "Clocked in now" card and the "Needs you" card are gone from Home. | Jose rejected the bars. The Today card and the list cover the rest. |
| D8 | Help (?) on every Owner tab: Home (all topics), Schedule (publish), Requests (requests), Team (add an employee), More (all topics). | Parity with Employee. |
| D9 | Today's card opens Schedule in the day view on today. | "See today on Schedule" should land on today, not the week. |
| D10 | The faces grow with text size (scaled metric). They are not capped. | House rule: never cap Dynamic Type. |
| D11 | The Owner band keeps the approved day light at every hour; it does not follow the time of day. | Tried and reversed in the final run: the morning light's lighter top put white text on Schedule's week card under 4.5:1 at the largest size, and the design system says Owner screens show the day band. Employee keeps its time-of-day band. |
| D12 | Form sheets ask "Discard your changes?" before closing with typed changes, and block swipe-down while dirty. What a sheet fills in itself (a single location, a suggested ID, the date) is not a change. | Audit findings 20 and 21: closing threw typed work away. |
| D13 | "Build the whole week" asks first when the target location has draft shifts. | It can move or remove drafts in one tap. |
| D14 | Setup checklist's "Not now" is renamed "Hide this list". | It never came back, so "Not now" promised something untrue. |
| D15 | Two names read "Luis Ortiz and Pedro Santiago" (system list format, "y" in Spanish); more read "A, B and N more". | Audit finding 30. |

## Changes by screen

**Home** (`OwnerHome.swift`, `OwnerTodayCard.swift`, `OwnerHomeCards.swift`)
- A green Today card replaces the glass strip, the "Needs you" card, "Clocked in now" and the This week chart:
  - "2 / 4 clocked in" with the next start time.
  - Faces ringed green (working), amber (needs a look) or soft white (later or done), with "Sofía on break" under them.
  - One alert, for example "Pedro Santiago isn't in yet / Shift started 9:00 AM · Plaza Las Américas", plus "N more need a look".
  - A footer that opens today in Schedule's day view.
  - Designed states: skeleton, failed ("Today didn't load." with Try again), no shifts today, new company.
- "For you today" is an ordered list with amber bars (people waiting) and teal bars (the Owner's own jobs), count capsules (read by VoiceOver as the row's value) and chevrons. When nothing is waiting it says "You're all caught up".
- Help (?) in the top bar.
- "Hide this list" hugs its words, centred under the setup steps. At full card width the contrast audit measured it as failing.

**Schedule**
- Opens in the day view on a given day from Home.
- The week card on the band is a darker well (black at 16%) instead of the white hero glass. The glass lifted the band under the white day numbers below 4.5:1 once the card scrolled into the band's lighter top, at the largest text size. The edge is the same.
- Help topic "publish".
- Day / Week / People segments are 44 pt tall.
- Shift rows wrap their chips.
- Overnight ranges say +1 day, in the rows, the day grid, its drag label and VoiceOver.
- The empty-week and draft button pairs sit side by side or stack, without ViewThatFits.
- Fill the week asks before rebuilding drafts.
- The shift editor asks before discarding changes.

**Requests**
- Help topic "requests".
- Time-fix ranges and conflict lists say +1 day.
- At accessibility sizes, Approve and Decline stack.

**Team**
- Help topic "team".
- Add person and Edit details ask before discarding changes.
- VoiceOver announces each outcome.
- Initials and the filter button use dark-safe teal.
- Availability deadline buttons always stack. Side by side, "Change deadline" doesn't fit its half on a phone.

**More and its pages**
- Help in the top bar.
- Timecards:
  - Opens on a given week from Home.
  - Chips wrap.
  - Overnight entries say +1 day.
- Checklists: the detail shows a skeleton or a load problem, the weekday chips wrap instead of shrinking, and the remove-item minus has no grey circle.
- Clocker setup: a skeleton while locations load.
- QR wells (Clocker and invite): white only behind the code.
- Plan: Terms and Privacy wrap.

**Help**: five new Owner topics (Fill the week, open shifts, checklists, Clocker tablet, QR invite). "Approve timecards" now starts from Home.

**Dark mode**
- The Owner screens use NV tokens throughout. Raw white is left only on the teal band, deep-teal cards and solid fills.
- Fixed: teal text that went too dark (`tealPress` used as text) on the count capsules, Team initials and the filter button; the QR "hidden" note.

## Tests

Every run is one test at a time on Simulator 7A4BED69 (iPhone, iOS Simulator), through the shared heavy queue, against
fictional local stand-ins (Costa Café, Ana Costa and her team). No real backend, no real notifications or email. Each
test starts with a fresh stand-in, a fresh install and light appearance. Every test also checks that no fixture password
or token shows up in its logs, attachments or stand-in output ("leaks"); all runs below had 0.

**Final run 1, build `home6` = commit 08553c0c1 (fin):** stopped by me at 47 of 64, 43 passed, 4 failed: two Phase 3
Employee tests (the Help and support stale-position reading, and a Simulator "No such process" launch error), Phase 4
test1 (a "6 AM" label under the tab bar's soft edge, now listed apart) and Phase 4 test4 (white text on the morning
band under 4.5:1, which led to keeping Owner on the day band, commit 5e431706e).

**Final run 2, build `home7` = commit 5e431706e (fin2):** cut off by the Mac restart at 35 of 64, 33 passed, 2 failed:
Phase 2 test7 (a tap under the navigation bar reached Back; test fix in the next commit, not yet run) and Phase 2
test18 (the Kit checklist race, fixed on `claude/ios-phase1`). Not reached: the rest of Phase 2 (test19 on), Phase 3,
InviteCode, Phase 4 Schedule and Team, Plan, CloseCompany and Home test8/test9.

**Final run 3, after the restart, build of commit ae3bff10f (fin3), Dec 9:** 64 of 64 ran, 62 passed, 2 failed, every
test audited, no watchdog, no password leaks. Tests 7 and 18 passed.
- Phase 2 test9 (Owner's own changes): the stand-in named the open punch by a start time rounded to the quarter hour
  before now, and the run crossed 9:00 AM between saving the clock-out and checking it, so the punch changed id and
  read as open again. The stand-in now fixes the start once per process; test9 then passed alone (f6).
- Phase 2 test19 (checklists, an older backend): failed in fin3 and again alone (f6). After pull-to-refresh the stand-in
  answers 404, but the screen shows "You're offline", so the refresh is cancelled in the app and APIClient reports
  the cancellation as offline. More, Manage and the Checklists list are unchanged on this branch. Kit's
  `.cancelled(previous:)` fix on `claude/ios-phase1` would keep the previous state, so the test would still not see
  "Checklists aren't ready yet": why the refresh is cancelled on that screen needs a look on the merged code.

**Run on the shared sheet's keyboard fix (1f8ebfbe5), Dec 9:** the main session's `KeepFocusedFieldVisible` in
`SheetScaffold` scrolls the field being typed in above the keyboard and the pinned bar, on every sheet. 63 of 64 in one
run, every test audited, no watchdog, no password leaks. Phase3UITests/testOwnerBannerApproveAndReview didn't see the
Springboard notification banner within 20 s (no sheet involved) and passed alone. On the sheets with typing (Decline
note in English and Spanish at the largest size, Add clock-out, Fix time, the Checklist editor), the field stays in
view above the keyboard, and sheets that don't need to scroll stay put: no jumping or unexpected scrolling.

**Run on the main session's recheck fixes (ef9c8f118), Dec 9:** 62 of 64 in one run. OwnerScheduleUITests/test2 hit
the 900 s watchdog while a third Simulator (Codex's first-flow QA) loaded the Mac to 230; Phase2OwnerUITests/test9's
audit counted the system keyboard's three empty suggestion slots on Add clock-out, now that its pinned Save stays on
screen above the keyboard. The Phase 2 audit helper now lists the system keyboard apart; both tests passed alone on
the build with that fix.

**Merged run, Dec 9 (Jose approved the merge):** `claude/ios-phase1` (c1aa05dfb) merged into `claude/owner-app` as
a9a98470c, with no conflicts. Then two follow-ups: eb241c3b7 (Owner titles use `reserveSub`) and 2ca804d99 (the Owner
sign-in helpers press again when the Paste menu misses, as the Employee suites do; the new Remember me row made the
menu miss one press in Spanish at the largest size). On the build of 2ca804d99: Kit 336 of 336, and all 64 Owner UI
tests passed in one run, every test audited, no watchdog, no password leaks. Phase 2 test19 passes with the main
session's pull-to-refresh fix, and tests 9 and 18 pass too. A first run on a9a98470c+eb241c3b7 was stopped at 21 (18
passed, 3 Paste-menu misses, all three passed alone after the fix).

**Earlier, before the restart:** build the final commit and run all 64 (list `final.list`), then rerun any failure
alone. Scripts, stubs, lists, summaries and the failed runs' logs are copied to
`~/nevora-owner-app-scratch-2026-12-09/` (the scratchpad doesn't survive a restart). Expect Phase 2 test18 to flake
until the Kit fix is merged.

| Suite | Tests | What they cover |
|---|---|---|
| OwnerHomeUITests | 9 | Busy day, new company, Spanish at the largest text size, quiet day, Today fails, late week, dark mode, morning and night light, every Owner tab in dark mode |
| OwnerScheduleUITests | 5 | Week navigation, draft create and edit, copy, review and publish, states, Spanish at the largest size |
| OwnerRequestsUITests | 3 | English, Spanish at the largest size, schedule didn't load |
| Phase2OwnerUITests | 19 | Cover and history, timecards, sign-in help, availability, export, time off, own changes, open shifts, Fill the week, Clocker setup, checklists, offline punches, Spanish at the largest size for each |
| Phase3UITests | 6 | Links, Face ID cover, Spanish at the largest size, Owner banner, chrome tour, widgets |
| Phase4InviteCodeUITests | 3 | Show and leave, not available, Spanish at the largest size |
| Phase4ScheduleUITests | 4 | Drag, resize and undo, Spanish drag, refusals, largest text keeps the list |
| TeamTabUITests, TeamAccessibilityUITests | 4 | Team flows and audits, English and Spanish at the largest size |
| PlanUITests | 8 | Paused, trial, team larger than the plan, web billing, closing with an App Store subscription, Spanish |
| CloseCompanyUITests | 3 | English, close now, Spanish at the largest size |

Every screen a test visits runs Apple's accessibility audit (contrast, clipped text, hit areas, labels, Dynamic Type).
Any issue fails the test, except the known false readings each suite lists apart with a reason: text under the tab
bar's material or its soft scroll edge, text under the top band, the hidden NEVORA wordmark, the white greeting on the
band, disabled controls and one-line fields that scroll their text.

**How we got there**

| Run | Build | Result | What it found |
|---|---|---|---|
| f1 | home4 | 49 of 62 passed | 13 failures, below |
| f2 | home5 | 9 of 15 | The 13 again plus the 2 new Home tests |
| f3 | home6 | 6 of 7 | |
| f4 | home6 | 1 of 1 | Open shifts, after the stand-in fix |

What the 13 failures were, and the fix:
- App:
  - "Hide this list" failed the contrast audit twice. It's now built like Schedule's Add shift.
  - The week card's white day numbers dropped below 4.5:1 over the band's lighter top at the largest size. The card is now a darker well.
  - "Change deadline" was reported clipped side by side. The buttons now always stack.
  - The Day grid range could be cut in a narrow column. It now wraps.
- Tests that still described the old Home:
  - The claim row's label and count.
  - A "no zero" check that tripped on "Dec 10".
- Tests or stand-ins tied to the clock (the runs went from midnight to 4 AM):
  - Pedro's open punch started at 9:00 AM today, still in the future, so the app rightly refused a clock-out. The stand-in now starts it two hours ago.
  - The stand-in's schedule said today was Dec 8, so a shift was posted for yesterday and refused. It now computes today in Puerto Rico time.
- Test order:
  - The drag test checked the 7:00 shift before scrolling to it. Home's status card and the Open shifts row now sit above the grid.
  - It now audits the grid at rest first, then scrolls.
- Contrast near the tab bar: text just above the floating bar sits under its soft scroll edge, so the audits now list it apart.
- Checklists, test 19: two quick pulls cancelled the first refresh, and the app showed "You're offline".
  - The test now pulls once.
  - The app bug (any cancelled request reads as offline) predates this round. The main session fixed it in Kit on `claude/ios-phase1`.

Screenshots and audits for each run: `/private/tmp/claude-501/s/241585147907/scratchpad/ow/runs/<run>-<Suite>-<test>.att/`
(scratch space on this Mac, not in the repo).

## Independent review fixes (Dec 9–10, 2026)

Branch fast-forwarded to dd294b635, then fixed every review item; none rejected. Before/after pictures for #1, #7 and
#9: `~/nevora-owner-app-scratch-2026-12-09/review-shots/` (fictional data; no codes, PINs or passwords).

Commits, in order:
- 4aa2bd7cb (#1) Owner Home stays inside the screen at the largest text: two faces and "+2", nothing past the edge.
- b94bc8383 (#4, #14) Clocker break punches named by the server's codes.
- 993b8a53e (#5, #12) People no longer active show on a small team; Team initials keep their size (no shrink-to-fit).
- 529d0a2bf (#13) The company's time zone for Open shifts' today and the plan's dates.
- 2c0bed6a7 (#8, nits) Spanish wording: Buscar reemplazo, No puedo trabajar, For example.
- c85f6a63c (#6, #9, #10, #11) Owner sheets keep typed text and stay whole at the largest text; balance history breaks
  between words, the amount below.
- 9172f061f (#7) The Paste control grows with text size and shows "Pegar" with its icon.
- 08b7ae4c9 (#15) Checklist form errors announced; Home refreshes however Clocker setup ends; load states on the time fix form.
- c2a1aad28 (#3) Create again after a checklist's days failed adds the days only.
- 75dd07d94 Multi-line fields take their wrapping hint as the VoiceOver name (the decline note had none).
- 88a9c9cc2 A tap anywhere in a sign-in field's 48 pt box focuses it; once focused, the field keeps its own press for Paste.
- 09e9c9b1f (#2) One audit triage helper; CloseCompany, OwnerRequests, Plan and TeamAccessibility assert their audits.
- f1c5b7716 Test readings the full run showed to be misreads (keyboard suggestion bar, History chips, Next starts
  at, Team search during the audit's own scroll, the tab bar's soft edge at 40 pt).

Runs on Simulator 7A4BED69, one test at a time, fictional stand-ins, 0 leaks in every run:
- **Full run f1 (Dec 9, evening):** 55 of 64. Fixed in the tests or explained below; reruns passed.
- **Full run f2 (Dec 10, 00:00–02:00, final app code):** 56 of 64. The 8:
  - Phase 2 test18 and test19: the checklist stand-in sets due times for daytime, so after midnight one reads as late
    and the expected count is off. The before build (dd294b635) fails them the same way. Run them in the day.
  - Owner Home test2 and test4: from Thursday, Home lists "Build next week" under For you today, so "All caught up"
    doesn't show. The before build fails test4 the same way (rerun gb). The tests assume Monday to Wednesday.
  - Owner Schedule test5, Phase 4 invite code test3, Team test2, Phase 4 Schedule test1: after a Simulator restart and the
    test fixes above, all four passed (rerun ga). Invite code test3's audit timeout (code -56) was the stuck Simulator:
    it passed on the before build and the final build in the same session.
- **Stuck Simulator:** a tap stops focusing the password field and the Paste menu never comes. `xcrun simctl shutdown`
  then `boot` clears it.

Open readings, listed apart, not counted: Team's "People who aren't active can't get an invitation." and Plan's Terms of
Use and Privacy Policy links, from the full audit only, never on the contrast-only recheck.

## Not done or not verified

- **From the review round:**
  - Employee suites still use `!screen.contains(frame)` in their audits, and Employee multi-line fields could use
    `wrappingHint`. Not changed here.
  - The sign-in field tap (88a9c9cc2) is shared with Employee sign-in; the Employee SignIn suites were not run.
  - Owner Home test2 and test4 need a fixed weekday or must accept "Build next week" from Thursday. Whether a brand-new
    company should see "Build next week" beside its own setup step is a product call.
- **Not run:**
  - The Employee suites. This round changed only Owner screens, with no shared kit changes.
  - A real backend: every run used fictional local stand-ins.
  - VoiceOver by hand.
  - Reduce Motion in a full pass.
  - Accessibility text sizes other than the largest.
  - Any device other than the one Simulator.
- **After the merge with `claude/ios-phase1`:**
  - Rerun the Owner suites on the combined build. Expect a one-line conflict in MoreView (Help) and possible overlap in HelpView.
  - Done at the merge (Dec 9): the three loading placeholders (`OwnerScheduleView`, `OwnerRequestsView` subtitle, `TeamViews`) use `HeroTitle(reserveSub: true)`, so no blank line is read aloud while they load.
  - `sheet.pinned` is set only on an Employee sheet so far; no Owner sheet carries it, so the Owner audit helpers have nothing to list apart yet. Add the rule with the first Owner sheet that pins its action.
  - AppearanceRow on Owner More.
- **Needs Codex:**
  - The asks in `docs/handoffs/2026-12-08-owner-dashboard-codex.md`: minutes since start for people not in yet, claims waiting in Today, a timecard summary, labour cost once there are pay rates.
  - An endpoint to edit a checklist.
- **Open design points:**
  - Cover requests on Home ("Decide it in Requests") still have no link.
  - Team initials no longer shrink to fit; the circle grows with the letters (review #5).
  - The week card's darker well departs from the hero glass on purpose, for contrast; Jose may want to see it.
- **Phase 3, Employee links (Employee More):** in the final run its audit flagged the "Help and support" heading for
  contrast. The heading is black on white, and the flagged position was 20 pt below where it showed, so the audit read the
  page while it was still moving. This branch doesn't change Employee screens. More changes a lot on `claude/ios-phase1`,
  so the main session reruns Phase 3 on the merged code and owns any fix. The test passed in the first full run.
- **Phase 2 test 18, stopped checklist stays in the list (intermittent):** after Stop, the store's reload and the
  list page's own load go out together, and an older reply could overwrite the newer one. The race is in Kit's
  `OwnerChecklistsStore.load()`; the main session fixed it on `claude/ios-phase1`: only the newest read writes the
  day, the same rule went into TimeOffStore and ShiftChangeStore, and a new Kit test covers it. This branch doesn't have
  the fix until the merge, so test 18 can still fail here now and then.
- **Pull-to-refresh on Checklists:** it sometimes cancels its own request. The Kit fix keeps the list instead of saying offline, but a pull can still do nothing that time. The main session may detach the refresh.
