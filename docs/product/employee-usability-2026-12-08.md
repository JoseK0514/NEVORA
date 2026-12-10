# Employee usability pass: iPhone app, December 8, 2026

**Who:** a barista or cashier who has little patience, reads English or Spanish, and holds the phone in one hand between orders.
**What:** every Employee job walked end to end in the iOS Simulator against the local fictional stand-ins (Costa Café; Luis Ortiz, Employee 2). Owner screens are out of scope.
**Branch:** `claude/emp-usability`, cut from `claude/ios-phase1`. Nothing is pushed.

## Method and what was actually run

- **Simulator:** iPhone, iOS 27, sim `D1FC1986` (`NEVORA emp-usability`).
  - Baseline is a frozen copy of `claude/ios-phase1`.
  - The after build comes from this branch.
- **Stand-ins (fictional data only):**
  - `profile_stub.py` for Home, Schedule, Requests, More, Calendar and Help.
  - `employee_stub.py` for Time.
  - `usability_stub.py`, a copy of the profile stand-in that accepts time-off, availability and hours-change sends, for the success paths.
- **Walked by hand in English, default text size:** every job in the table below.
- **Spanish, largest accessibility size (AX5):**
  - Baseline: sign-in only.
  - After: the screens listed under "Evidence".
  - Spanish wording elsewhere was checked against the string catalog.
- **UI tests:** the related UI tests run Apple's accessibility audit (`performAccessibilityAudit`) on each state they reach. Results are under "Tests".
- **VoiceOver: not run.** VoiceOver can't be driven in the Simulator from this session.
  - Screen-reader findings below come from labels and announcements in code and from Apple's audit. They are not a VoiceOver session.
  - A real VoiceOver pass on a device is still owed.
- **Not reachable here:**
  - Swap, can't-work and pick-up *sends*, because no local stand-in accepts them and the QA backend is off-limits. Those flows were checked up to the send and in code.
  - Offline recovery was checked from the code paths and the existing offline UI tests, not by cutting the network.

## Task table

Taps count from the tab the job naturally starts on, signed in. A "doubt" is a moment where the worker has to stop and wonder what happens, where to go, or whether it worked.

| # | Job | Before: taps / screens / doubts | After: taps / screens / doubts | What changed |
|---|-----|------------------|-----------------|--------------|
| 1 | First sign-in and setup | 4 taps + paste / 1 / 2: invitation link must be pasted; at AX5 the keyboard hides the password field | same | Proposal P1 (universal link) |
| 2 | Next shift and who I'm working with | 0 / 1 / 0: Home answers both | same | None needed |
| 3 | Clock in, break, clock out | dead end: no clock on the phone and nothing says where to do it | 1 tap (Time) / 1 / 0: "Clock in and out on the Clocker at work." + Help topic | Fixed |
| 4 | Fix a missed punch | 3–4 (Time › Add missed time › day/time › Send) / 2 / 1: Home calls it "Change my hours", the same verb family as availability | same taps; Help now points to it from the clocking topic | Proposal P3 (name) |
| 5 | This week and next week | 1 (Schedule) + 1 arrow / 1 / 0 | same | None needed; the empty week says "day off" only for a published week |
| 6 | Time off | 6 + a scroll (Home › Time off lands on Requests › Ask for time off › form › move the start off *today* › Send) / 3 / 2 | 4 + a scroll (Home › Time off opens the form › start is tomorrow › Send) / 2 / 0 | Fixed |
| 7 | Can't work | 4 (Home › Can't work › shift › note › Send) / 2 / 1: a swipe down threw the typed note away | same taps / 0 | Fixed (note survives a swipe) |
| 8 | Swap or pick up an open shift | 3–4 / 2 / 2: two separate pick-up lists; VoiceOver heard "Request sent" after a pick-up | same taps / 1 | Announcement fixed; one list is Proposal P2 |
| 9 | Availability | 4–6 (More › Availability › week type › hours › Save) / 2 / 1: a load failure said "Your schedule didn't load." | same / 0 | Fixed (says "Your availability didn't load.") |
| 10 | Calendar | 3 (More › Add shifts to your calendar › Get link/Copy) / 2 / 2: problem copy was system jargon ("Calendar settings could not be checked", "Retry original request") | same / 0 | Fixed |
| 11 | Find a schedule change to review | 0–1 (Home alert › Review, or Schedule) / 1 / 0: changes are inline ("Changed · was 10:00 AM – 6:00 PM", "Removed from your schedule") | same | None needed; overnight end times lack "+1 day" (Proposal P7) |
| 12 | Phone, email and password | 2–3 (More › row › edit › Save) / 2 / 0 | same | None needed |
| 13 | Help | 2 + a long scroll (More › bottom › Help) / 2 / 1: no topic for clocking, picking up a shift or availability | same taps / 0 for those topics | Topics added; reach is Proposal P5 |

Load failure on Time: the panel said "Your schedule didn't load." on a tab that loads hours. It now says "Your hours didn't load."

## Issues ranked by frequency × pain

Frequency: daily (D), weekly (W), rare (R). Pain: 3 = dead end or lost work, 2 = wrong path or wrong words, 1 = small friction.

| Rank | Issue | Freq | Pain | Score | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Nothing tells a worker where to clock in; the phone has no clock and Help had no topic | D | 3 | 9 | Grey line on Time's Right now card when not clocked in; Help topic "Clock in, take a break, clock out" | **Fixed** |
| 2 | Home's Time off only switched tabs; a second tap was needed and the start date defaulted to today, which is rarely the day asked for | W | 2 | 6 | Home's Time off opens the form on Requests; the first day defaults to tomorrow (the Owner's own time off keeps today) | **Fixed** |
| 3 | A stray swipe down discarded a typed time-off or can't-work note | W | 3 | 6 | Swipe-to-dismiss is held while a note is typed and not yet sent; Close still leaves | **Fixed** |
| 4 | Time and Availability said "Your schedule didn't load." when hours or availability failed | W | 2 | 6 | `ScheduleProblem` takes what failed; Time says hours, Availability says availability | **Fixed** |
| 5 | Spanish "Cambiar turno" (swap) sat beside "Cambiar mis horas" (change my hours); notifications already said "intercambiar" | W | 2 | 6 | Every Employee swap string now uses "intercambiar / intercambio" | **Fixed** |
| 6 | Pick-up success was announced to VoiceOver as "Request sent" | W | 2 | 6 | The announcement is the line on screen ("Picked up. Your manager will confirm it.") | **Fixed** (code; not heard with VoiceOver) |
| 7 | Help had no topic for picking up a shift or changing availability | W | 1 | 3 | Topics "Pick up a shift" and "Change when you can work" | **Fixed** |
| 8 | Calendar problems were written in system words ("Calendar settings could not be checked", "Retry original request") | R | 2 | 2 | Plain lines: "Your calendar link didn't load.", "Try again", what to do when there's no location | **Fixed** |
| 9 | Two places list shifts to pick up (Schedule › Open shifts and Requests › Shifts you can pick up) | W | 2 | 6 | One list, linked from both | Proposal P2 |
| 10 | "Change my hours" reads like availability; the pencil glyph doesn't say "missed punch" | W | 2 | 6 | Rename to "Fix my time / Corregir mi tiempo" (the Dec 2 glossary) | Proposal P3: Jose chose the current name on Dec 7 |
| 11 | Home's quick actions sit below the fold at default size | D | 1 | 3 | Raise them above the coworkers list, or add a compact row under the shift | Proposal P6 (emp-cleanup owns layout) |
| 12 | Sheet primary buttons scroll with the content; at AX5 Send can be a scroll away and out of the thumb zone | W | 1 | 3 | Pin the primary action to the sheet's bottom edge | Proposal P4 |
| 13 | Help lives at the very bottom of More | R | 1 | 1 | A help entry on each tab's header or in the empty and error states | Proposal P5 |
| 14 | Setup needs the invitation link copied and pasted | R | 3 | 3 | Universal link that opens the app on the setup screen | Proposal P1 (Codex: hosting) |
| 15 | Overnight shift end shows "5:07 AM" with no hint that it's the next day | R | 2 | 2 | "+1 day" after the end time | Proposal P7; also flagged to emp-defects |
| 16 | A request sent while offline is lost; the worker must remember to try again | R | 2 | 2 | Queue requests on the device and send them when the network returns | Proposal P8 (backend idempotency is in place; client queue is new) |

## Proposals for Jose (not built)

Pick any; each is independent.

- **P1. Invitation opens the app.** A universal link for the setup email that lands on the app's setup screen with the code filled in. Needs Codex (apple-app-site-association on the host). Removes the copy and paste step for every new hire.
- **P2. One list of shifts to pick up.** Today it's split across Schedule › Open shifts and Requests › Shifts you can pick up. One list, reachable from both, means the worker never misses a shift because they looked in the other place.
- **P3. Rename "Change my hours" to "Fix my time" / "Corregir mi tiempo".** This is what the Dec 2 glossary had. It separates a missed-punch fix from availability. Jose chose "Change my hours" on Dec 7, so this needs his call; it isn't changed here.
- **P4. Pin the primary sheet button.** Send, Save and Claim stay at the bottom edge in the thumb zone at every text size.
- **P5. Help from every tab.** A small "Help" entry in each tab's header, or inside each error and empty state, that opens the matching topic.
- **P6. Quick actions above the fold on Home.** Layout belongs to emp-cleanup; this is a hand-over, not a change here.
- **P7. "+1 day" on overnight shift ends.** Wherever a shift ends after midnight.
- **P8. Offline request queue.** Time off, can't work and hours changes wait on the device and send themselves when the network returns, with a "Waiting to send" row. Needs a client queue; the server's idempotency keys already make a resend safe.

## Changes on the branch

| Area | Change | Files |
|---|---|---|
| Time off from Home | One tap opens the form; Requests is the tab under it | `HomeView.swift`, `MainTabs.swift`, `RequestsView.swift` |
| Time-off default | First day is tomorrow for an Employee; today for the Owner's own time off | `TimeOffSheets.swift` |
| Lost notes | Swipe-to-dismiss held while a note is typed (time off, can't work) | `TimeOffSheets.swift`, `ShiftChangeSheets.swift` |
| Where to clock in | Grey line on Time's Right now card | `TimeView.swift` |
| Load failures | Time and Availability name what didn't load | `ScheduleView.swift`, `TimeView.swift`, `AvailabilityView.swift` |
| Help topics | Clocking, picking up a shift, availability | `HelpView.swift` |
| Calendar copy | Plain-language problems and "Try again" | `CalendarLinkView.swift` |
| VoiceOver announcement | Announces the line that shows | `RequestsView.swift` |
| Spanish | "Intercambiar / intercambio" for every Employee swap string; new strings translated | `Localizable.xcstrings` |
| Tests | Calendar copy, new Help topics, Home Time off opens the form, Spanish swap word | `AccountExtrasUITests.swift`, `HomeUITests.swift` |

**Files other sessions also touch (merge with care):**

- emp-cleanup: `TimeView.swift`, `ScheduleView.swift` and `ShiftChangeSheets.swift`. The hunks are different: theirs are the week pager and chevron colour, mine are the Right now card, `ScheduleProblem` and the dismiss guard.
- emp-premium: `MainTabs.swift`.
- `Localizable.xcstrings` is shared by everyone. Re-run `tools/strings.py --merge` after merging rather than hand-resolving conflicts.

## Evidence

Screenshots are in `employee-usability-2026-12-08/`, all with fictional data:

- `before/` was walked by hand on the baseline.
- `after/` comes from this branch's UI test attachments.

| Job | Before | After |
|---|---|---|
| Time off from Home | `03-en-home-quick-actions`, `04-en-time-off-lands-on-requests`, `05-en-time-off-form` (first day = today) | `05-en-time-off-form-from-home` (opened in one tap; first day Dec 9 = tomorrow) |
| Time off when the send isn't confirmed | `06-en-time-off-unconfirmed` | unchanged |
| This week, next week | `07-en-schedule-this-week`, `08-en-schedule-next-week-empty` | unchanged |
| Where to clock in | `09-en-time-error` (no hint; error said "schedule") | `09-en-time`, `09-es-ax5-time`, `09-es-ax5-time-clocker-line` |
| More, Help | `10-en-more`, `11-en-more-help-section`, `12-en-help` | `12-en-help` (nine topics) |
| Calendar problems | system wording (see the catalog diff in commit 7e155ed5f) | `14-en-calendar-load-failed`, `15-en-calendar-no-location` |
| Sign-in, Spanish AX5 | `13-es-ax5-sign-in` | unchanged |

Seen in passing, handed over rather than changed here:

- **emp-cleanup:** the Calendar screen's large title truncates ("Add shifts to your cale…") at default size.
- **emp-cleanup:** at AX5 the keyboard covers the password field and Sign in. The keyboard's next key moves focus correctly.
- **emp-defects:** overnight shift ends need "+1 day" (P7).

## Tests

Run setup:

- `xcodebuild test-without-building` on sim `D1FC1986`, using this branch's build (`dd-after`) and the frozen baseline (`dd-before`).
- Stand-ins: `profile_stub.py` on :4871 and `employee_stub.py` on :4872.
- Passwords are pasted from files and never typed or printed.
- Each test runs Apple's accessibility audit on the states it reaches.

| Test | Build | Result |
|---|---|---|
| AccountExtrasUITests/test3Help (now expects the 3 new topics) | after | **Passed**, audit clean |
| AccountExtrasUITests/test2CalendarProblems (new copy, "Try again") | after | **Passed**. The audit lists two disabled controls as exempt, the same as before |
| HomeUITests/test8TimeOffOpensTheForm (new) | after | First run **failed**: my task reset its own id and cancelled the load, so Requests said "You're offline." Fixed in 073d7e24c; re-run **passed**, audit clean |
| HomeUITests/test9SpanishSwapWord (new, Spanish AX5) | after | **Passed** |
| HomeUITests/test1EnglishCalendarAndAlert | after | First run **failed** on 15 audit lines (contrast and clipped text on Home's hero, measured mid-scroll). Re-run **passed** with a clean audit; the baseline also passed. Treated as a timing flake under load |
| TimeUITests/test2WithoutTheSchedule | after | **Passed** |
| TimeUITests/test3SpanishLargestText | after | **Passed** |
| TimeUITests/test1ThisWeekAndLastWeek | after ×2, baseline ×1 | **Failed all three times** with "Audit failed to complete in time" on its first audit. The baseline fails the same way, so this is the machine's load (average 55–100), not this branch |

Not run:

- The full suite.
- ProfileUITests, ScheduleUITests and OfflineScheduleUITests (their screens aren't touched).
- FirstFlowUITests, which needs the QA backend.
- Any VoiceOver session.
