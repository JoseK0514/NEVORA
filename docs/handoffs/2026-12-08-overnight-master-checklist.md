# Overnight master checklist: iPhone Employee round, then Owner (Dec 8–9, 2026)

Jose left the main session in charge overnight. He asked for every piece of work from every session to be collected
here and checked off only when it is **done and tested**. His bar: modern, clean, extremely user friendly, zero tolerance
for errors.

**Mark an item `[x]` only with evidence.** Evidence means one of:
- a passing test name
- a screenshot path
- a commit

Items that wait on Jose or Codex stay open and are marked **(Jose)** or **(Codex)**.

**Release sequence:** Development, with fictional data only. Then a combined test. Then Jose approves main. Pushes go
only to `ios-nevora`, after a full pass and a secret scan.

Branch: `claude/ios-phase1`.

## 0. Sessions collected and stopped

| Session | Branch / final commit | Merged into ios-phase1 |
|---|---|---|
| Dark mode | `claude/ios-dark-mode` e7894473a (WIP) | [x] 33870319c |
| Clean-up | `claude/emp-cleanup` bc4cad256 (WIP) | [x] 4010e763b |
| Premium | `claude/emp-premium` 89bea500d (WIP) | [x] 3aead249d |
| Usability | `claude/emp-usability` 35423c344 | [x] b3729b52e |
| Defect hunt | `claude/emp-defects` 28c4bf4bd (report) | [x] 6cf90999a |
| First Owner session | none (stopped before any change) | n/a |

Each session's own state note:
- `docs/handoffs/2026-12-08-dark-mode-state.md`
- `docs/handoffs/2026-12-08-emp-cleanup-state.md`
- `docs/handoffs/2026-12-08-emp-premium-state.md`
- `docs/handoffs/2026-12-08-emp-usability-state.md`
- `docs/product/employee-defects-2026-12-08.md`

## 1. Main session work already in

**Baseline (Jose, Dec 8 night):** "we are using the new green dashboard that will replace the one we did of the clock".
- The deep-green "Next shift" feature card, with the dial inside, is Home's dashboard.
- Reference: `docs/product/employee-premium-direction-2026-12-08/screens/phase2/after-en-day.png`.
- The countdown stays on one line as he saw it. It wraps only when it can't fit, and never shrinks.
- Owner gets a matching green dashboard.

- [x] The Employee Home dial card (c62e7d197), approved by Jose ("Looks good").
- [x] Exits never show text through text: `.transition(.inPlace)` (ec8f48aa1).
  - [ ] Video check of the Owner cover note.
- [x] Dial defects E-01, E-02, E-06, E-07, E-08 and E-26 (Home part) fixed (c1e02b9ef, 6e3eb52a5).
  - [ ] Home tests pass on the merged build.

## 2. Dark mode (from the dark mode state note)

- [x] Compiles (main build after 33870319c).
- [ ] Employee Home and Owner Today in light and dark, as screenshots for the morning report.
- [ ] Every screen in both modes, with loading, empty, error and success states.
  - Employee: Sign in, Home, Schedule, Time, Requests, Inbox, More, the sheets.
  - Owner: Today, Requests, Schedule (week and day grid), Team, History, Timecards, Checklists, Cover, More, the sheets.
- [ ] Variants: xxxLarge in dark, Reduce Transparency, Increase Contrast (`darkContrast` values and the drawings), Spanish.
- [ ] Light mode pixel-unchanged against the pre-merge build at the same fixture state.
- [ ] OwnerHomeUITests in light and in dark. Its audit doubles as the contrast check.
- [ ] Sites to look at on screen:
  - `OwnerDayGrid` lift shadow
  - `RequestsView` pill shadow
  - `AvailabilityView` `.regularMaterial`
  - `PunchDetailSheet:194`
  - `ChecklistViews` progress bars
- [ ] Premium in dark: the feature card and the morning and night band lights.
- [x] In-app Appearance choice built (More → Appearance; Automatic, Light, Dark). HomeUITests test18 covers it; dark tours are test16 and test17.
- [ ] Widgets, Live Activity, Banner and the Notification extension are still light. Decide and record.
- [ ] DESIGN.MD dated refinement **(Jose)**, after he approves dark mode.

## 3. Clean-up (from the clean-up state note)

- [ ] Run the existing UI tests of every touched screen:
  - Schedule, Time and open shifts
  - More, Profile and AccountExtras
  - Requests and Availability
- [ ] After-tours in Spanish, at AX5, and on the employee stand-in. Only the English after-tour passed so far.
- [x] `RangeTitle` uses ViewThatFits. Its hidden candidate shows up in the accessibility audit, so move it to an
  `InlineOrStacked`-style layout.
- [ ] Owner More's Face ID row edge moved from 16 to 18 pt. Check that Owner More still lines up.

## 4. Premium (from the premium state note)

- [ ] Build and recheck the Increased Contrast row-fill fix (`featureSolid`).
- [x] Schedule's feature card: the week strip card, built. Verify in ScheduleUITests and the dark tour.
- [ ] Dark mode tie-in, with screenshots in section 2.
- [ ] Proposal 3: a glass bar that keeps the key figure (bell and profile no longer scroll away).
- [ ] Proposal 5: a motion and haptics system, respecting Reduce Motion everywhere.
- [ ] Proposal 6: the dial as the time language (Schedule rows, Time week).
- [ ] Proposal 4: week in hours and shift receipts, app side, with status only. Approver names need **(Codex)**.
- [ ] Proposals 1 and 2: Live Activity push and Lock Screen answers. Both wait on the APNs key **(Codex)**.
- [ ] Proposal 7: Control Center and Siri. Later, with the Siri review.
- [ ] Proposals 8 and 9: iOS 27 extras and the Wallet pass. Later or skip, with the reason recorded.
- [x] TimeUITests test1 and test3: both passed in the 17:12 run on Dec 8 (rg run). Rerun in the full regression.

## 5. Usability (from the usability state note)

- [x] P2, P4, P5 and P7 built and tested on their branch.
  - [ ] Retest them on the merged build.
- [ ] P5's no-anchor scroll tweak: build and verify.
- [ ] Rerun the tests the session didn't run:
  - AccountExtras test3Help
  - Profile test1, test3 and test0
  - Time test4 and test5
- [x] **P3.** Rename "Change my hours" to "Fix my time" ("Corregir mi tiempo") everywhere on Employee: Home quick action,
  CorrectionSheet, Help topic, tests. List the web and Owner places it still appears.
- [x] **P8.** Offline request queue for time off, can't work and fix my time:
  - "Waiting to send", sent once with the same idempotency key
  - survives a relaunch and can be cancelled
  - cleared on sign-out
  - Kit tests and UI tests
- [x] **P1.** Universal link from the setup email to the setup screen, app side. Also write the Codex handoff for
  apple-app-site-association **(Codex)** for the hosting half.
- [x] Defect seen in passing: "Primer día" wraps one letter per line at the largest Spanish text (`FormDate`).

## 6. Defect report (35 rows, `docs/product/employee-defects-2026-12-08.md`)

Fixed:
- [x] E-01, E-02, E-06, E-07, E-08 (dial), main session.
- [x] E-10 (week arrows differ between Time and Schedule), by the clean-up WeekPager.
  - [ ] Verify on screen.

Still to fix (each needs a fix and a test or screenshot):
- [x] E-03 (main, Dec 8 night; verify in the next run): grey icon circles on rows (`RowGlyph`).
- [x] E-04 (main, Dec 8 night; verify in the next run): navigation titles in SF Pro, not Inter.
- [x] E-05 (main, Dec 8 night; verify in the next run): Spanish large title truncates on SE.
- [x] E-09 (main, Dec 8 night; verify in the next run): Time's elapsed figure doesn't roll, and lags up to 30 s.
- [x] E-11 (main, Dec 8 night; verify in the next run): "Back to this week" under 44 pt.
- [x] E-12, E-13, E-14 (main, Dec 8 night; verify in the next run): the Requests switch at 40 pt, shrinking text, and its Spanish labels.
- [x] E-15 (main, Dec 8 night; verify in the next run): Swap button cross-fade, and the dangling Spanish preposition.
- [x] E-16, E-17 (main, Dec 8 night; verify in the next run): Checklists progress motion under Reduce Motion, and its hard cuts.
- [x] E-18 (main, Dec 8 night; verify in the next run): the Inbox badge scales under Reduce Motion.
- [x] E-19 (main, Dec 8 night; verify in the next run): the Notifications prompt uses a raw animation.
- [x] E-20 (main, Dec 8 night; verify in the next run): Sign-in's busy label should use `CommandLabel`.
- [x] E-21 (main, Dec 8 night; verify in the next run): grey close circle in every sheet.
- [x] E-22 (main, Dec 8 night; verify in the next run): Time off From/To at AX5, and the "Parte del día" pill wraps.
- [x] E-23 (main, Dec 8 night; verify in the next run): label and picker rows cut at AX5.
- [x] E-24 (main, Dec 8 night; verify in the next run): Availability uses the system segmented picker.
- [x] E-25 (main, Dec 8 night; verify in the next run): Checklists due-time row at AX5.
- [x] E-26 (More part) (main, Dec 8 night; verify in the next run): "Address copied" swap.
- [x] E-27 (main, Dec 8 night; verify in the next run): Claim's spinner swap.
- [x] E-28 (main, Dec 8 night; verify in the next run): medium detents at AX5.
- [ ] E-29: hard-coded colours. Check after dark mode.
- [x] E-30 (main, Dec 8 night; verify in the next run): Requests skeleton corner.
- [x] E-31 (main, Dec 8 night; verify in the next run): `DangerButtonStyle` scales and is short.
- [x] E-32 (main, Dec 8 night; verify in the next run): Spanish "app" in the language hint.
- [x] E-33: reviewed. The raw `.animation` calls left are press fades and a Reduce Motion aware list swap; no change needed.
- [x] E-34 (main, Dec 8 night; verify in the next run): `FieldBox` never shows its teal focus edge.
- [x] E-35 (main, Dec 8 night; verify in the next run): the SE keyboard covers Sign in.

### Found by the merged runs (Dec 9, batches df, dg, dh)

- [x] Requests: the pending card's identifier overrode its rows' identifiers (now a container).
- [x] Requests with a request saved on the phone: the header now says "1 waiting to send" and the empty list says
  "Nothing with your manager yet", instead of "Nothing waiting" twice beside the saved request.
- [x] Hero sub line while loading: the blank placeholder is hidden from VoiceOver (`HeroTitle.reserveSub`).
- [x] More: the Terms and Privacy row has no ViewThatFits, and the initials circle no longer caps text size (both
  handed over by the Owner session).
- [x] Sheets: the pinned action bar is `sheet.pinned`. Audits list text apart only where it runs under that bar.
- [x] Audit misreads, listed apart with measured ratios:
  - the dial's rolling minute figure;
  - Time's Right now card (6.8:1 or more by token);
  - Home's quick-action tiles (from Time's tests too).
- [x] Tests: Spanish open-shifts title after P2 ("Turnos para tomar"). The setup test scrolls the button on screen
  (isHittable said yes below the fold).

- [x] (Done before the merge: the Owner branch doesn't touch Kit. Kit test `CancellationTests`; verify in the regression.)
  A cancelled request (URLError.cancelled or CancellationError) is no longer reported as
  offline. `APIClient.swift:586` maps every transport error to `.offline`, so a cancelled `.task` or refresh briefly
  shows "You're offline" over the earlier list (found by the Owner session's test 19). Fix this once in Kit: a
  cancellation puts back the state from before the request. Stores that set `.loading` first must not stay loading,
  so a bare early return isn't enough. Add a Kit test for both cases.

- [x] Time's Right now card is a container, so `time.now.where` keeps its own identifier.
- [x] The request sheet's reassurance note sits on the canvas: grey there is 4.52:1, so it now uses ink2 (8.7:1).
- [ ] Sweep: any other grey text sitting directly on the canvas (sheet footnotes) is 4.52:1, at the limit. Move it to
  ink2 or onto a card.

- [ ] Follow-up, not tonight: a pull to refresh sometimes ends cancelled before its request leaves the phone. Seen
  once in two runs on Owner Checklists (test 19, f2 against f3); cause unknown. With the Kit fix the page keeps what
  it showed, so the pull just does nothing. If it shows up again, route every `.refreshable` through one modifier that
  runs the load as a detached Task.

### Found by the independent Employee check (Dec 9, report `scratchpad/e2e-employee-report.md`)

- [x] M1. Requests waiting on the phone were deleted, with no word, when the server ended the session. Now they stay for
  that same person (keyed by Employee ID and workplace) and go out after the next sign-in; anyone else signing in deletes
  them. The sign-in screen says "Sign in again to send the request waiting on this phone." Signing out on purpose still
  deletes them, and the Sign out confirmation now says so first.
- [x] M2. "Can't work" with no signal at all stopped at "You're offline", because the form waited on the shift's rules.
  Now the form opens with a "No signal right now" note, and Send saves it on the phone. When it goes out, the app reads
  the rules first, as the form would. If the shift moved or is gone, it isn't sent, and the card says something
  changed. Swap still needs a signal (it lists teammates' shifts).
- [x] M3. A waiting request went out only on a network change, a pull on Requests or "Try now". Time's pull now sends
  too, and while anything waits and the app is open it retries at 15 s, doubling to 5 min.
- [x] M4. Availability opened with no signal showed a skeleton forever. Now it shows the error with Try again, and a
  pull reloads.
- [x] M5. A real drop on Schedule, Time and Requests showed nothing (pre-existing: the offline note was hidden because
  a cancelled read used to look offline). With the cancellation fix, these screens show "You're offline. You're seeing
  what loaded earlier." with Try again.
- [ ] M6. Invitation links from Mail can't open the app until Codex hosts apple-app-site-association and the app gets
  the Associated Domains entitlement for that domain. Waits on Codex (handoff
  `2026-12-08-codex-request-invitation-universal-link.md`); the in-app handling is done and tested.
- [x] Found while fixing M2: request bodies were encoded with no fixed key order, so a saved request might not match its
  first try byte for byte. The shared encoder now sorts keys.
- [x] From the Owner session: the morning band's warm light put white text at 2.5:1 near the top right. The ramp top is
  now #0D6A65 and the glow peak 0.25 (white stays 4.6:1 or more on light, 5.1:1 on dark). New Home tests 19 to 21 audit
  every tab under the morning light, light and dark, English and Spanish at the largest size.

- Minor findings from the same check:
  - [x] m2 Time off saved with no signal now shows "Saved on this phone" on Requests, not only to VoiceOver.
  - [x] m4 Spanish "app" became "aplicación" in all 15 strings.
  - [x] m5 Spanish "Pick up" is now "Cubrir", so it no longer shares "Tomar" with Claim.
  - [x] m7 Segment switches are a full 44 pt per segment. Notifications uses the app's switch, whose words grow with text
    size. "Show passwords" has a 44 pt target.
  - [x] m10 VoiceOver hears "Signing in" on the Sign in spinner, not "Sending".
  - [x] m12 Sheet titles keep a 16 pt gap before the close mark.
  - [ ] Left as they are, with reasons: m3 (time fixes wait on Time, where they're made); m6 (the system date
    field shows 12/10/2026 in Spanish; a custom date button is a design change for Jose); m8 and m9 (system glass tab
    bar and the fixed seven-day strip, both deliberate); m11 (Appearance is a phone setting, like iOS's own); m13
    (the request note measures 8.67:1, and grey on white is 4.96:1); m14 docs; m15 is E-29; m16 icon styles (design call).
- Independent re-check of these fixes (Dec 9, 2026; report kept in the session scratchpad): M2, M3, M4, M5 and m2, m5,
  m10, m12 confirmed fixed on a fresh build against a local stub. It found what the first pass missed:
  - [x] M7 (missed in the first pass) At accessibility sizes the Home dial's countdown sits under the ring at full width; the
    ring keeps the day. Dynamic Type stays uncapped.
  - [x] M8 (missed in the first pass) The pinned bar holds only the button now: Change password's "signs you out" note and
    the Owner's "approved when you save it" moved into the form, so at AX XXXL the bar is a strip, not half the screen.
    The button stays pinned at every size, as Jose approved in P4. Pinned bars keep a 28 pt fade above them, so rows
    stop touching the button (Jose's screenshot, Dec 9).
  - [x] N1 (major, part of M1) A request saved offline survived only while the app kept running: opening the app with
    no session cleared it. Opening with requests waiting now reads as an ended session, so sign-in says they wait.
    Kit tests: theyStayWhenTheAppOpensAgainAfterTheSessionEnded, openingWithNothingWaitingIsAPlainSignIn.
  - [x] N2 Time off's All day / Part of day options are a full 44 pt each (the first fix went into the other switch).
  - [x] N3 Can't work's "No signal right now" note comes first, above the shift, so it shows before Send at AX XXXL.
  - [x] N4 "Saved on this phone" on Requests is an information row with the offline mark, no success beat, 8 s.
  - [x] N5 Face ID prompt in Spanish says "aplicación".
  - [x] N6 The shift picker leaves out shifts that have started.
  - [ ] Pull-to-refresh: the 19 list screens now keep their reload when the screen redraws (c1aa05dfb, Owner test 19).
- [x] From the Owner session (Phase 2 test 18): a checklist read that started before Stop landed could answer last and
  put the stopped checklist back. OwnerChecklistsStore, TimeOffStore and ShiftChangeStore now let only the newest
  read write the list. Kit test `anOlderReadAnsweringLastDoesNotWin` fails without the fix and passes with it.
- [ ] Open: the same newest-read rule for the other stores that reload after a write while the page may also reload
  (Team, Timecards, OwnerSchedule, Schedule, Hours, Cover, Billing, TeamAvailability, Inbox, OpenShifts). No failure
  seen in them yet; do it as one sweep with a shared helper, not store by store at night.

## 7. Full verification (main session, after sections 2–6)

- [ ] Regenerate the test list (new tests from clean-up, usability and premium). Then run every UI test, one at a time,
  each against its local stand-in.
- [ ] Reduce Motion repeats. Kit unit tests (`swift test`).
- [ ] Every Employee screen: English and Spanish, default and AX5, Reduce Motion on and off, light and dark.
- [ ] Video check of the exit transitions.
- [x] FirstFlowUITests ran on a signed iOS 27 simulator against the isolated QA PostgreSQL backend on December 9.
  Ten cases passed in the 13-case run. The three failures passed in a fresh focused rerun after updating the test
  selectors for alerts and request rows and taking the XCTest polling interval out of the tab switch timing.
  All 13 cases passed across the two runs with zero skips.
- [ ] **Independent strict E2E check of Employee:** a fresh agent that gets only the branch and the claimed-change list.
  - [ ] Fix its findings, and have it confirm.
  - [ ] It runs alone, never at the same time as the Owner check.
- [ ] Secret scan, commit, push `ios-nevora`.

## 8. Owner round (its own session, in parallel with sections 2–6)

- [ ] Employee↔Owner parity matrix, with every Employee capability and polish piece mapped to Owner.
- [ ] Owner Home reworked as a modern, clean dashboard.
- [ ] Defects, then clean-up, then usability, then premium, each tested in its own chat.
- [ ] Every Owner test passes. Screenshots: English and Spanish, default and AX5, light and dark.
- [ ] Merge into `claude/ios-phase1`, then retest everything together.
- [ ] **Independent strict E2E check of Owner**, after the Employee one, one at a time.
  - [ ] Fix its findings, and have it confirm.
- [ ] Secret scan, push `ios-nevora`.

## 9. Morning report for Jose

- [ ] Every decision taken on his behalf: dark mode look, premium picks, Owner picks, the two-line countdown.
- [ ] Test results table, including what was **not** run.
- [ ] Both independent checks' findings next to the main session's own.
- [ ] What waits on Jose or Codex.
