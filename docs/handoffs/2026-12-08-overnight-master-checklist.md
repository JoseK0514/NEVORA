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
- [ ] In-app Appearance choice (Automatic, Light, Dark; "Apariencia: Automática, Clara, Oscura"). Recommended; build it.
- [ ] Widgets, Live Activity, Banner and the Notification extension are still light. Decide and record.
- [ ] DESIGN.MD dated refinement **(Jose)**, after he approves dark mode.

## 3. Clean-up (from the clean-up state note)

- [ ] Run the existing UI tests of every touched screen:
  - Schedule, Time and open shifts
  - More, Profile and AccountExtras
  - Requests and Availability
- [ ] After-tours in Spanish, at AX5, and on the employee stand-in. Only the English after-tour passed so far.
- [ ] `RangeTitle` uses ViewThatFits. Its hidden candidate shows up in the accessibility audit, so move it to an
  `InlineOrStacked`-style layout.
- [ ] Owner More's Face ID row edge moved from 16 to 18 pt. Check that Owner More still lines up.

## 4. Premium (from the premium state note)

- [ ] Build and recheck the Increased Contrast row-fill fix (`featureSolid`).
- [ ] Schedule's feature card: the week strip card.
- [ ] Dark mode tie-in, with screenshots in section 2.
- [ ] Proposal 3: a glass bar that keeps the key figure (bell and profile no longer scroll away).
- [ ] Proposal 5: a motion and haptics system, respecting Reduce Motion everywhere.
- [ ] Proposal 6: the dial as the time language (Schedule rows, Time week).
- [ ] Proposal 4: week in hours and shift receipts, app side, with status only. Approver names need **(Codex)**.
- [ ] Proposals 1 and 2: Live Activity push and Lock Screen answers. Both wait on the APNs key **(Codex)**.
- [ ] Proposal 7: Control Center and Siri. Later, with the Siri review.
- [ ] Proposals 8 and 9: iOS 27 extras and the Wallet pass. Later or skip, with the reason recorded.
- [ ] TimeUITests test1 and test3. The stub serves punches dated after today; fix the stub's dates.

## 5. Usability (from the usability state note)

- [x] P2, P4, P5 and P7 built and tested on their branch.
  - [ ] Retest them on the merged build.
- [ ] P5's no-anchor scroll tweak: build and verify.
- [ ] Rerun the tests the session didn't run:
  - AccountExtras test3Help
  - Profile test1, test3 and test0
  - Time test4 and test5
- [ ] **P3.** Rename "Change my hours" to "Fix my time" ("Corregir mi tiempo") everywhere on Employee: Home quick action,
  CorrectionSheet, Help topic, tests. List the web and Owner places it still appears.
- [ ] **P8.** Offline request queue for time off, can't work and fix my time:
  - "Waiting to send", sent once with the same idempotency key
  - survives a relaunch and can be cancelled
  - cleared on sign-out
  - Kit tests and UI tests
- [ ] **P1.** Universal link from the setup email to the setup screen, app side. Also write the Codex handoff for
  apple-app-site-association **(Codex)** for the hosting half.
- [ ] Defect seen in passing: "Primer día" wraps one letter per line at the largest Spanish text (`FormDate`).

## 6. Defect report (35 rows, `docs/product/employee-defects-2026-12-08.md`)

Fixed:
- [x] E-01, E-02, E-06, E-07, E-08 (dial), main session.
- [x] E-10 (week arrows differ between Time and Schedule), by the clean-up WeekPager.
  - [ ] Verify on screen.

Still to fix (each needs a fix and a test or screenshot):
- [ ] E-03: grey icon circles on rows (`RowGlyph`).
- [ ] E-04: navigation titles in SF Pro, not Inter.
- [ ] E-05: Spanish large title truncates on SE.
- [ ] E-09: Time's elapsed figure doesn't roll, and lags up to 30 s.
- [ ] E-11: "Back to this week" under 44 pt.
- [ ] E-12, E-13, E-14: the Requests switch at 40 pt, shrinking text, and its Spanish labels.
- [ ] E-15: Swap button cross-fade, and the dangling Spanish preposition.
- [ ] E-16, E-17: Checklists progress motion under Reduce Motion, and its hard cuts.
- [ ] E-18: the Inbox badge scales under Reduce Motion.
- [ ] E-19: the Notifications prompt uses a raw animation.
- [ ] E-20: Sign-in's busy label should use `CommandLabel`.
- [ ] E-21: grey close circle in every sheet.
- [ ] E-22: Time off From/To at AX5, and the "Parte del día" pill wraps.
- [ ] E-23: label and picker rows cut at AX5.
- [ ] E-24: Availability uses the system segmented picker.
- [ ] E-25: Checklists due-time row at AX5.
- [ ] E-26 (More part): "Address copied" swap.
- [ ] E-27: Claim's spinner swap.
- [ ] E-28: medium detents at AX5.
- [ ] E-29: hard-coded colours. Check after dark mode.
- [ ] E-30: Requests skeleton corner.
- [ ] E-31: `DangerButtonStyle` scales and is short.
- [ ] E-32: Spanish "app" in the language hint.
- [ ] E-33: raw `.animation` calls.
- [ ] E-34: `FieldBox` never shows its teal focus edge.
- [ ] E-35: the SE keyboard covers Sign in.

## 7. Full verification (main session, after sections 2–6)

- [ ] Regenerate the test list (new tests from clean-up, usability and premium). Then run every UI test, one at a time,
  each against its local stand-in.
- [ ] Reduce Motion repeats. Kit unit tests (`swift test`).
- [ ] Every Employee screen: English and Spanish, default and AX5, Reduce Motion on and off, light and dark.
- [ ] Video check of the exit transitions.
- [ ] FirstFlowUITests (13) needs the QA backend. Report it as **not run**, never as passed.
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
