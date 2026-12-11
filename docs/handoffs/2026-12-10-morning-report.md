# Morning report, December 10, 2026 (iPhone app, Owner and Employee)

From Claude (UI), after the overnight run. Branch `claude/ios-phase1`, pushed to `ios-nevora` only. Nothing went to
main, development, production, TestFlight or the App Store.

## What you asked for

"Go ahead with the profile and how you structure it, this for both owner and employee, make sure its all tested and
done ... so tomorrow morning we can commit everything to get it to test flight."

Everything is committed. The TestFlight upload stays your call.

## Profile (Owner and Employee)

Tap your name at the top of More to open **Profile**. More keeps work settings, help and legal.

| Card | What it holds | Owner | Employee |
|---|---|---|---|
| Your details | Name, Employee ID with Copy, locations, sign-in email, phone | Name opens your own page in Team, where you edit it. Email change asks for your current password. | Name is read-only, with "Ask your manager or Owner to change your name." Email and phone edit here. |
| Sign-in and security | Change password, Face ID | Same | Same |
| Account | Sign out, Delete my account | Same | Same |

Details that changed with it:

- Your own record in Team shows the sign-in email read-only, with "Change your sign-in email on Profile." The
  password check on Profile can't be skipped through Team.
- Saving your own name in Team updates the name on More and Profile at once.
- For your own record, phone is the last field, so the keyboard's Done key closes it.
- An unchanged email is no longer checked again, so a stored address the app's rules would now refuse doesn't block
  saving a name.
- The Copy button reads "Copied" for 2.4 seconds. A second tap restarts the timer.

## A layout bug fixed on the way

In Spanish at the largest text size, More was 426 points wide on a 402-point screen, so the name row and the legal
links ran off the right edge. The cause was the stacked layout of the legal links, which placed each one at its
natural width. It now holds each to the screen width. The Profile tests now check that no text or button reaches past
either screen edge.

## Owner review fixes merged

The Owner session's 15 review fixes (`claude/owner-app`, d060616d7) are merged into `claude/ios-phase1` with no
conflicts. Its hand-over is `docs/product/owner-round-2026-12-08.md`.

## Independent review of Profile

A second reviewer with no access to my reasoning read the change. It found no blocker. I fixed every should-fix and
every weak test it named. Three nits stay on purpose:

- Profile rows keep their `more.*` identifiers, because 20 suites use them.
- Copy uses the general pasteboard. An Employee ID isn't secret.
- The copy edits ride in the Profile commit, and the commit message says so.

## Tests

All runs used Simulator iPhone 17, iOS 27.0, one test at a time, against local stand-in servers with fictional
data (Costa Café). No password showed up in any log, stand-in output or screenshot.

**Full run, Dec 10, 02:40 to 05:40:** 127 UI tests from 20 suites on the merged code (8502b9ab5). 111 passed. The 16
that failed, and why:

| Cause | Tests | Fix |
|---|---|---|
| Dark mode leaked. Owner Home's dark test failed early at night, before its reset, so every test after 04:00 ran on dark screens. | Phase 2 test2, 9, 11, 15; Profile test4 (passed in light) | The Owner Home tests now reset to light in `tearDown`, which runs even when a test fails. The runner also sets light before each test. |
| The scroll edge and grey labels. Text faded under the top bar, and 4.96:1 grey labels, read as low contrast. | Phase 3 (Face ID on Profile) | See the audit quirks below. |
| Night and weekday. The stand-in has no shifts before dawn. From Thursday, Home adds "Build next week". | Owner Home test1, 2, 6, 7, 8, 9 | 4 passed in the morning. Test1 and test2 now expect next week from Thursday, so they pass any day. |
| **A real bug.** In New checklist, the Name field was one line. At the largest text sizes its hint, "For example, Opening", was cut off. The Owner copy pass had lengthened it from "e.g. Opening". | Phase 2 test18, test19 | The field wraps to 3 lines, starts two lines tall like the Clocker name field, and a tap anywhere in the box focuses it. VoiceOver still hears "Name". The Owner hand-over put these two failures down to the time of day; that was wrong. |
| The audit timed out. Seven audits in a row at the largest text wore the Simulator down. | Team test4 (Owner Profile, Spanish, largest text) | The test audits only where a row wasn't already on screen in an earlier audit, and checks that all 7 rows were covered. |
| The Simulator got stuck: sign-in timed out, or the Paste menu never came. | Phase 4 Schedule test4 (dark first, then stuck) | Passed after a fresh boot. |

**Reruns r1 to r4, 05:45 to 07:00:** all 16 pass. I reran only those 16 after the fixes, not all 127. The one
app change (the checklist Name field) is covered by Phase 2 test18 and test19, which pass.

Other checks: strings 2186 keys, 0 problems. Kit tests: 340 pass.

## Apple audit quirks (not app bugs)

- The audit flags the field editor of the field you are typing in for text size. The audit helper sets that one
  aside only when the test names the field it is typing in.
- A custom layout that places children at their natural width can widen a whole page. That was the More bug above.
- In dark mode, the audit misreads text on sheets. The flagged red error text measures 7.5:1 by its token and the
  grey labels about 6.5:1, both well above 4.5:1.
- The soft scroll edge under an inline title fades text up to about 60 points below the bar. The Phase 3 tests now
  set aside text there, as the shared helper already did. Phase 3's Face ID audit on Profile counts only the switch;
  ProfileUITests audits the whole page.
- Open, listed apart: Owner Home's "Hi, Ana" greeting, white on the band, reads as low contrast on some runs.

## What I didn't run

- `FirstFlowUITests` needs the live Development fixture, so it wasn't run overnight.
- No screen-reader pass with VoiceOver on a device. The audits and labels were checked in the Simulator only.

## Waiting on Codex

- **Ask 1 (security, before production).** `POST /api/mobile/v1/owner/team/{self}` passes an email change through
  (`src/app/api/mobile/v1/owner/team/[employeeId]/route.ts:41-52`). That skips the password check that
  `/owner/account/email` requires. Details in `docs/handoffs/2026-12-09-profile-codex.md`.

## Waiting on you

1. TestFlight upload.
2. Should an Owner edit their own name right on Profile? Today it is one tap more, through Team. I recommend
   leaving it for the first release.
3. Should a brand-new company see "Build next week" beside its setup step on Owner Home? A product call from the
   Owner round.

## Release sequence

1. Development with fictional data: Codex checks Ask 1, then I rerun the Profile tests against Development.
2. Combined backend and app test on Development.
3. You approve main and production. TestFlight is your call.
