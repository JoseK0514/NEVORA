# emp-usability: state at hand-over, December 8, 2026

Branch `claude/emp-usability` (worktree `.claude/worktrees/emp-usability`); based on `claude/ios-phase1` at c62e7d197;
nothing pushed. The main session takes over all remaining Employee work from here. Everything below is the iPhone
Employee app (`native/ios-employee`), tested only with local fictional data on Simulator D1FC1986, which is now shut
down.

Release sequence, unchanged: Development with fictional data, then a combined test of backend and UI, then Jose
approves the exact verified release for main.

## Status of each approved proposal

| Item | Status | Commit |
|---|---|---|
| P7 "+1 day" on overnight ends | **Done** | 42f9a3c74 |
| P4 Pin the main sheet button | **Done** | 8026f414c |
| P5 Help from every tab | **Done** | 47703987f |
| P2 One list of shifts to pick up | **Done** | eec49ff95 |
| Tests for the four | **Done** | 3c4e850fa |
| P3 Rename "Change my hours" to "Fix my time" | **Not started**; the main session builds it | |
| P8 Offline request queue | **Not started**; the main session builds it | |
| P1 Setup email opens the app (app side) | **Not started**; the main session builds it | |

### What each done item does

- **P7.**
  - `Format.endsNextDay` and `Format.shiftRange` (`Support/Format.swift`) add "+1 day" ("+1 día") when a shift's end is
    before its start.
  - It's used in every Employee shift time: Schedule rows and change notes, coworkers, swap targets, the shift summary
    card, teammates' offers and open shifts.
  - Home's approved Next shift dial card adds it to **Ends only**, in the caption style ("Ends · +1 day").
  - Owner screens still use `Format.timeRange` and weren't touched.
- **P4.**
  - `SheetScaffold` (`Screens/TimeOffSheets.swift`) has an optional `action:` slot. It's pinned with
    `.safeAreaInset(edge: .bottom)` over a canvas fade, sits above the keyboard, and the content scrolls under it.
  - Sheets without an action are unchanged, through an `Action == EmptyView` initializer.
  - It's used by:
    - Request time off
    - Can't work
    - Swap shift
    - Change my hours (`CorrectionSheet.swift`)
    - Edit contact details
    - Change password
  - Can't work and Swap now own their own `SheetScaffold`, so `ShiftFlow` keeps only the menu and the sent step
    (`ShiftChangeSheets.swift`).
- **P5.**
  - `HeroTopBar(help:)` (`Design/Hero.swift`) shows a glass question-mark button (`tab.help`, label "Help").
  - The button shows only where MainTabs provides `\.openHelp`, so Owner tabs don't get it.
  - Topics by tab:
    - Home opens the whole list.
    - Schedule opens Confirm your week.
    - Time opens clocking.
    - Requests opens time off.
    - More keeps its Help row.
  - `HelpView(role:topic:)` starts with that topic open and scrolls it into view with `ScrollViewReader`.
  - The last tweak, scrolling only as far as needed (`scrollTo(topic)` with no anchor) so the title and Close stay in
    view, is committed but **not yet built or run**. The test run before it scrolled with `anchor: .top`.
- **P2.**
  - The new row `PickUpEntry` (`Screens/OpenShiftsViews.swift`), titled "Shifts to pick up", sits on Schedule (id
    `openShifts.entry`, kept) and on Requests (id `requests.pickUp`). Its line reads, for example, "2 you can claim ·
    2 from teammates".
  - Both rows open `EmployeeOpenShiftsView`, titled "Shifts to pick up":
    - `TeammatePickUps` ("From teammates", id `pickUp.teammates`, rows `pickUp.teammate.<n>`) comes first.
    - Then the existing "Waiting for the owner" and "You can claim" cards.
    - The pick-up question, its answers and its words moved from `RequestsView` unchanged.
  - Requests now owns an `OpenShiftsStore`, and its old inline card is gone.
  - Help's Pick up a shift steps name the one place.

### Strings

- New strings, with Spanish:
  - "+1 day"
  - "Shifts to pick up"
  - "From teammates"
  - "1 from a teammate"
  - "%lld from teammates"
  - the two new Help steps
- Removed as no longer used:
  - "Shifts you can pick up"
  - the two old Help pick-up steps
- `tools/strings.py` reports only the two wording notes that were already there (Owner and Clocker).
- The catalog was edited in its existing order rather than with `--merge`, to keep the diff small.

## Tests run

All runs used:

- `xcodebuild test-without-building`, on D1FC1986.
- The stand-in `profile_stub.py` on :4871.
- Passwords pasted from files, never typed or printed.
- Apple's accessibility audit on each state reached.

The four P-builds compiled together (TEST BUILD SUCCEEDED); the intermediate commits were not built one by one.

| Test | Build | Result |
|---|---|---|
| HomeUITests/test10OvernightEnds (P7) | after | First run: assertions passed, audit counted 14 Dynamic Type lines on Schedule's day strip (capped at xxxLarge on purpose). Home's audit now lists the strip apart, as ScheduleUITests does; re-run **passed**, audit clean |
| HomeUITests/test11HelpFromEveryTab (P5) | after | **Passed** (before the no-anchor scroll tweak) |
| HomeUITests/test12OnePickUpList (P2) | after | First run failed on the test's own bug (re-read the Requests row after leaving that tab); fixed, re-run **passed**, audit clean |
| HomeUITests/test13PinnedSendSpanishLargestText (P4) | after | **Passed**, audit clean |
| HomeUITests/test8TimeOffOpensTheForm (regression) | after | **Passed** |
| HomeUITests/test14BeforeShots, test15BeforeSpanishForm | baseline (d6a00ded3 copy, scratch only) | **Passed**; screenshots only |

Not run (stopped at the hand-over):

- AccountExtrasUITests/test3Help
- ProfileUITests/test1EditContact, test3EmployeePassword and test0SpanishLargestText, which cover the pinned Save and
  Change password
- TimeUITests/test4OpenShifts and test5OpenShiftsSpanishLargest. These still find `openShifts.entry` on Schedule,
  which now opens the unified list.
- FirstFlowUITests, which needs the QA backend. It covers the pinned Send in time off, can't work, swap and fix.
- The full suite
- Any VoiceOver session

Run the tests above before merging.

## Stub hooks added (scratch only, nothing in the repo)

- **`profile_stub.py` mode `overnight`** (`POST /__mode {"mode": "overnight"}`):
  - The next shift starts at 22:00 and runs 8 h, so it ends the next morning.
  - This week's schedule gains a 22:00 to 06:00 shift on Friday.
  - `GET /employee/shift-changes` returns two teammate offers:
    - `pu-1`: 23:00 to 07:00, one this person can take.
    - `pu-2`: one they can't take, with the notice "You already have a shift at that time."
  - `GET /employee/open-shifts` returns two open shifts, `os-u1` and `os-u2`.
- The stub lives at `/private/tmp/claude-501/s/768443290257/scratchpad/stubs/profile_stub.py` (backup
  `profile_stub.py.bak-u2`). Copy it along with the other stand-ins if the tests move.
- The pick-up send (ACCEPT) isn't stubbed here; `usability_stub.py` on :4873 has the send paths.

## Evidence

The screenshots are in `docs/product/employee-usability-2026-12-08/before/` and `after/`, named `approved-*`:

- `before/` comes from the baseline copy of d6a00ded3.
- `after/` comes from this branch's test attachments.

| Item | Before | After |
|---|---|---|
| P7 | `approved-p7-home-overnight`, `approved-p7-schedule-overnight` | the same names |
| P4 | `approved-p4-es-xxxl-time-off` (Send below the fold) | the same name (Send pinned) |
| P5 | `approved-p5-schedule-top-bar` (no Help) | `approved-p5-help-from-{home,schedule,time,requests}` |
| P2 | `approved-p2-requests-card` | `approved-p2-requests-entry`, `approved-p2-list`, `approved-p2-pick-up-question` |

## Files that overlap other sessions

- **emp-cleanup:**
  - `ScheduleView.swift`: the P5 top bar, the P2 entry row and P7 `shiftRange`.
  - `TimeView.swift`: the P5 top bar only.
  - `ShiftChangeSheets.swift`: the P4 restructure of `ShiftFlow`, `CalloutForm` and `SwapForm`, plus P7.
  - `Hero.swift`: one property and one line in `HeroTopBar`.
- **emp-premium:**
  - `MainTabs.swift`: 4 lines, the `helping` state, `.environment(\.openHelp)` and the Help sheet.
  - `Hero.swift`, as above.
- **Shared by all:** `Localizable.xcstrings`.
- **Also changed:**
  - `RequestsView.swift`
  - `OpenShiftsViews.swift` (Employee section only)
  - `HelpView.swift`
  - `TimeOffSheets.swift`
  - `CorrectionSheet.swift`
  - `ProfileSheets.swift`
  - `HomeView.swift`
  - `HomeShiftDetails.swift`
  - `Format.swift`
  - `HomeUITests.swift`

## Seen in passing, not changed

- **Existing defect, not from this branch.** At the largest Spanish text the time-off form's "Primer día" label wraps
  one letter per line. The baseline shows it too, in `before/approved-p4-es-xxxl-time-off`. It's in `FormDate`.
- **For P3.** "Change my hours" still appears in these files on this branch:
  - Home's quick action
  - `CorrectionSheet`
  - the Help topic
  - the tests
