# Employee clean-up: state at hand-over (Dec 8, 2026)

Branch `claude/emp-cleanup`, worktree `.claude/worktrees/emp-cleanup`, based on `claude/ios-phase1` at c62e7d197.
Not pushed. Hand-over to the main session at Jose's request (consolidating into two sessions). Scope was Employee
screens only, clean-up within the existing design: no new features, visual language, brand, font or icon changes.
Every accessibility identifier is kept.

Release sequence (global policy): Development stays the acceptance release. This branch is UI only; nothing here
touches backend, hosting, data contracts or production.

## Commits

| Commit | What |
|---|---|
| 85aeeba65 | Add an Employee screenshot tour UI test (`UITests/EmployeeTourUITests.swift`) |
| 74f525b2b | Group related rows into one card on More and Availability (kit `CardGroup`, `.rowCard()`, `RangeTitle`) |
| 56c603917 | Share one week pager between Schedule and Time (kit `WeekPager`) |
| 23bbbafdf | Make Schedule and Time week lists read the same (DayKey, RangeTitle) |
| 3703a5bd9 | Lead Employee open-shift rows with the hours |
| 5d96ae6ca | Use a chevron on the Requests ask rows |
| d919bd796 | Align row details on Schedule, Time and the swap picker |
| 346a15ba2 | Raise Quick actions on Employee Home (usability proposal P6) |

## Changes by file (all under `native/ios-employee/`)

- `App/Design/Hero.swift`
  - `WeekPager`: the week header on the hero glass (range, This week / Back to this week, ‹ › as 34 pt glass circles
    in 44 pt targets with press feedback). `ids` gives `<ids>.previous`, `<ids>.next`, `<ids>.thisWeek`; nil on
    off-screen pages.
  - `CardGroup` + `.rowCard()` + `EnvironmentValues.inCardGroup`: one card with hairlines between its rows
    (`dividerInset` default inset + 48, the glyph rows' text edge). A row using `.rowCard()` draws its own card when
    alone and leaves it to the group inside one.
  - `RangeTitle(start:end:)`: a time range as a row title. One line when it fits; otherwise "9:00 a. m. –" over
    "5:00 p. m." instead of the dash alone on its own line (seen in Spanish and English at AX5).
- `App/Screens/ScheduleView.swift`: week card uses `WeekPager` (private `pageButton` removed); Day off row min height
  56 → 60 to match shift rows; `ShiftRow` time uses `RangeTitle`.
- `App/Screens/TimeView.swift`: week card uses `WeekPager` (Time's arrows had no glass or press feedback); `EntryRow`
  uses Schedule's `DayKey` ("MON 7" instead of its own smaller "Mon 7") and `RangeTitle`; Add missed time chevron
  grey → `NV.Color.chevron`; Fixes card dividers at inset + 48.
- `App/Screens/MoreView.swift`: Employee More groups Password + Face ID in one card, and Availability + calendar +
  notifications + lock screen in another (was five separate one-row cards); Availability chevron grey → chevron.
  `PasswordRow` uses `.rowCard()`. Owner More is unchanged (its rows still draw their own cards).
- `App/Native/AppLockViews.swift`: Face ID and lock-screen rows padded like `CardRow` (18 pt edge, 12 pt vertical,
  64 pt min height) and use `.rowCard()`. Side effect on Owner More: the Face ID row's edge moves 16 → 18 pt.
- `App/Screens/CalendarLinkView.swift`, `App/Screens/NotificationsView.swift`: their More rows use `.rowCard()`.
- `App/Screens/AvailabilityView.swift`: the seven day cards are one `CardGroup` with hairlines at the inset; a day
  with a problem tints `red50` (animated with `.motion`) instead of a red border; the save bar still names the problem.
- `App/Screens/OpenShiftsViews.swift`: Employee rows (waiting and claimable) lead with the hours and put
  "Wednesday, Dec 16 · Caja · Plaza Las Américas" beneath (`OpenShiftWords.hours`, `.dayAndPlace`); the old single
  title broke after its dot in both languages. Waiting-card dividers between shifts at inset + 48. Owner rows and the
  claim confirmation text unchanged.
- `App/Screens/RequestsView.swift`: ask rows' trailing teal plus-in-circle → chevron (one circle per row).
- `App/Screens/ShiftChangeSheets.swift`: swap picker divider inset + 54 → + 52 (DateKey text edge).
- `App/Screens/HomeView.swift` (P6): order is Next shift (unchanged), Needs you when it has items, Quick actions,
  Checklists, then "You're all caught up" last; Quick actions also show under the load problem when Home fails.
  The "Change my hours" label is untouched (the usability branch renames it).
- `UITests/EmployeeTourUITests.swift` (new): screenshot tour, 4 tests (en / es, default and AX5). Skips unless
  `NEVORA_ORIGIN` and `NEVORA_EMPLOYEE_PASSWORD_FILE` are set; pastes the password from the file. `TOUR_ONLY` env
  limits it to screen prefixes (`1home,2schedule,3time,4requests,5more`).

No new strings were added (`String(localized: "now")` already exists).

## Tests run and results

- `EmployeeTourUITests` on the base build (c62e7d197 + tour), Simulator "NEVORA emp-cleanup" 7A4BED69, against
  local fictional stand-ins `profile_stub.py` (port 4990) and `employee_stub.py` (port 4992): all 8 runs passed
  (en, es, en AX5, es AX5 on each stand-in).
- `xcodebuild build-for-testing` of the final source (all commits above): TEST BUILD SUCCEEDED.
- After-run `EmployeeTourUITests/test1EnglishDefault` on the final build against `profile_stub.py`: passed
  (692 s). Checked by eye: More's grouped card, Availability as one card, Requests ask rows with chevrons, Home with
  Quick actions directly under Needs you.
- Not run (see checklist): the existing UI tests for the touched screens.

## Screenshots

Before (base build), all eight runs, 700 px previews in `small/`, full size in `named/`:
`/private/tmp/claude-501/s/713318772734/scratchpad/shots/before-{p,e}-{en,es,enax,esax}/`
(`p` = profile stand-in: Home, Schedule, Requests, More, Availability, Help, swap sheet; `e` = employee stand-in:
Home with checklists, Schedule open shifts, Time, fix sheet).

After (final build): `/private/tmp/claude-501/s/713318772734/scratchpad/shots/after-p-en/` (English default only).
A copy of the before/after pairs for the changed screens (English default; before-only for the Spanish and AX5
wraps that motivated the open-shift and RangeTitle fixes) is in the shared notes folder:
`/Users/josek0514/Library/Application Support/Claude/side-session-notes/local_5a878b31-7a93-4765-8601-91b84b7c23e9/emp-cleanup-shots/`.
The scratchpad can be cleared by a reboot; the notes-folder copy is the durable one.

Build products: before `$S/dd`, after `$S/dd-after` (app source copy `$S/app-after`), `$S` being the scratchpad above.
Tour scripts: `$S/tour2.sh <name> <port> <Class/test>` and `$S/chain2.sh <prefix>` (both go through
`/private/tmp/nevora-heavy/heavy.sh`; set `APPDIR`/`DD` for the after build).

## What's left

- [ ] After screenshots for es, en AX5, es AX5 and the employee stand-in (Time, open shifts, checklists):
      `APPDIR=$S/app-after DD=$S/dd-after $S/chain2.sh after` (8 runs, about 10 min each at current load).
- [ ] Check in the after shots: Availability single card (and the red50 problem row), More's two grouped cards,
      Open shifts rows, Time with DayKey and RangeTitle at AX5, Home order in all four configurations.
- [ ] Run the touched UI tests against the stand-ins, through the queue:
      - profile_stub (4990): `HomeUITests` (all 8; P6 moved Quick actions, `home.quick.*` ids kept),
        `ScheduleUITests` (3), `ProfileUITests/test0SpanishLargestText`, `/test3EmployeePassword`,
        `AccountExtrasUITests/test0SpanishLargestText`, `/test1CalendarLink`, `/test3Help`.
      - employee_stub (4992): `TimeUITests` (all 7: week pager ids `time.previous/next/thisWeek`, entries, open shifts
        `openShifts.*`, checklists).
      - Needs stand-ins this session didn't have: `PushUITests` (push_stub, `more.notifications` row now in a group),
        `Phase3UITests` (phase3_stub, Face ID and lock-screen rows), `FirstFlowUITests/test8TimeAndAvailability`
        (QA backend; `availability.day.*` switches now inside one card).
- [ ] Write the full report `docs/product/employee-cleanup-2026-12-08.md` with before/after per change (task step 4).
- [ ] Defect hunt (`emp-defects/docs/product/employee-defects-2026-12-08.md`): not started here; the main session
      took it over. Likely overlaps: HomeView.swift (P6 order), TimeView.swift, ScheduleView.swift, MoreView.swift,
      AvailabilityView.swift, OpenShiftsViews.swift.
- [ ] Noted, not changed: Home shows "You're all caught up / Nothing needs you right now" while a checklist is Late
      (wording/logic, not layout); Availability's own week bar (plain arrows on a white card) differs from WeekPager,
      which is built for the teal hero; Inbox group cards carry an extra 6 pt bottom spacer (shared with Owner);
      the tour doesn't reach Open shifts at AX5.

## Files that overlap other work

Shared kit: `App/Design/Hero.swift` (additions only). Touches Owner indirectly: `AppLockViews.swift` (Face ID row
padding), `ShiftChangeSheets.swift` (divider inset). The usability branch renames "Change my hours"; this branch
doesn't touch that string, but `HomeView.swift` changed around `QuickActions`.
