# iPhone Phases 1 and 2: Claude to Codex

December 7, 2026. Phase 1 lets the Owner run the week from the iPhone (Schedule, Team, Home, account) and finishes the
Employee screens. Phase 2 adds Owner operations (cover, timecards, sign-in help, availability, time off, hours export,
decided history) and the Employee calendar link, account extras and Help.

## Release sequence (unchanged policy)

Development is the working and acceptance release. Codex deploys this branch to development, Claude and Jose verify the
combined backend and app there, and only the exact verified release goes to main and production after Jose approves.
Nothing here is pushed, merged to main or deployed. No production credentials, customer data, paid activation or live
charges were used. All tests ran locally on fictional data.

## Source

- Branch `claude/ios-phase1`, worktree `.claude/worktrees/ios-phase1`. Backed up on GitHub as branch `ios-nevora` in
  `JoseK0514/NEVORA` (a backup branch only: no pull request, nothing merged to main, nothing deployed).
- Base: Phase 0B, `4f8b8a222` (tag `phase-0b-rc1` stays on `460c14b93`).
- First-parent history, oldest first:

| Commit | What |
| --- | --- |
| `72d775cdf` | Merge of Owner Phase 1 (`f01561ba7`) and Employee Phase 1 (`17dfb76c9`) |
| `366b4c8c8` | Merge of the last Phase 0B commits (`4f8b8a222`) |
| `71a6dda7a` | Fixes from the merged Phase 1 run (typed fix reason, Plan and Time tests, release1-migrations) |
| `403761c7e` | Merge of Employee Phase 2 (`0495de7f6`) |
| `17c2de270` | Merge of Owner Phase 2 (`f5166c5cd`) |
| this commit | This handoff |

The release is the tip of `ios-nevora`: `17c2de270` plus this handoff, the CI workflow, a split of one SwiftUI
expression the CI compiler timed out on (`PlanView.swift`, no behaviour change) and three corrected test fixtures.

## Database

- One new migration: `db/migrations/0104_owner_sign_in_email_change.sql`, listed in `db/migrations/order.ts`. It adds
  `owner_email_changes` (single-use, hashed link to confirm a new Owner sign-in email; one open request per Owner) and
  its SQL functions. It depends on `contact_updated_at` from 0097. Apply in order after 0103.
- No new environment variables. Owner Phase 2 adds server files only; it changes no existing server file.

## New routes

Phase 1:
- `POST /api/auth/confirm-sign-in-email` (link from the email)
- `/api/mobile/v1/account/contact`, `/api/mobile/v1/account/password`
- `/api/mobile/v1/employee/shifts/[shift]/coworkers`
- `/api/mobile/v1/owner/account`, `/api/mobile/v1/owner/account/email`
- `/api/mobile/v1/owner/schedule/weeks/[weekStart]` with `/shifts`, `/shifts/check`, `/copy`, `/publish`;
  `/api/mobile/v1/owner/schedule/shifts/[shiftId]` and `/delete`

Phase 2:
- `/api/mobile/v1/employee/calendar`
- `/api/mobile/v1/owner/cover/[calloutId]` and `/offer`
- `/api/mobile/v1/owner/timecards`, `/weeks/[weekStart]`, `/approve`, `/fix`
- `/api/mobile/v1/owner/clocker-recovery`, `/[commandId]`, `/older/[cursor]`
- `/api/mobile/v1/owner/team/[employeeId]/recovery`, `/clocker-pin`, `/time-off`, `/time-off/adjust`
- `/api/mobile/v1/owner/history`
- `/api/mobile/v1/owner/availability`, `/weeks/[weekStart]`, `/deadline`
- `/api/mobile/v1/owner/hours-export/[startDate]/[endDate]/[language]`

## Follow-ups for Codex (hosting)

1. The calendar feed URL carries its token in the path (`/api/calendar/<token>/schedule.ics`). Hosting access logs and
   log drains record it. Treat those paths as secrets: redact or limit retention to the 90-day access-log policy.
2. The web's Reports CSV writes `observed_at` as PostgreSQL text (`2026-12-07 08:01:07.348807+00`), not ISO 8601. The
   iPhone hours export shares that file unchanged.

## Test results (local, fictional data, December 7, 2026)

Combined retest of `17c2de270`, built from a clean copy with build-for-testing (strings: 1526 keys, 0 problems).
Every run: 0 counted audit findings, 0 NOT AUDITED, 0 watchdog stops, 0 password, code or PIN leaks.

| Side | Suites | Result |
| --- | --- | --- |
| Owner, iPhone 18 Pro Simulator | Phase2Owner 8, OwnerHome 5, OwnerSchedule 5, TeamTab 2, TeamAccessibility 2, OwnerRequests 3, CloseCompany 3, Plan 8 | 40 of 40 |
| Owner, Reduce Motion on | Phase2Owner tests 1, 3, 5, 8 | 4 of 4 |
| Employee, iPhone 17 Simulator | Home 6, Schedule 3, Profile 8, AccountExtras 5, Time 3, Inbox 2, Push 4 | 31 of 31 |
| Employee, Reduce Motion on | Home 6, Schedule 3 | 9 of 9 |

Two tests failed once and passed when rerun alone, both while the Mac was overloaded (load average 141 to 525):
- Owner Phase2 test7: the tap on the sign-in help row was sent but the screen did not open.
- Employee Home test1 with Reduce Motion: the audit read every text on Home as low contrast while the screen sat
  58 points off its position, which matches a screen caught mid-fade as the calendar alert closed. The same test
  passed with Reduce Motion off and on rerun.

Server and database (Owner Phase 2 on a trial merge whose server files match `17c2de270`; the two later commits
change only Swift): tsc clean; the native unit tests pass; PostgreSQL availability 2, cover 4, history 3, hours export 2,
sign-in 2, timecards 5, calendar 3. Earlier: Phase 1 PostgreSQL suites pass; release1-migrations 25/25; Phase E 239
pass (one Home timing test failed once and passed on rerun; the Phase E launcher's process watch reports
ANCESTRY_UNAVAILABLE locally).

Correction after the first full CI run on `ios-nevora`: the whole web unit suite was not part of the local runs above.
On CI it found three Employee Home server tests whose review fixtures lacked the `locations` field that Phase 1's
schedule-alert label reads; the fixtures are fixed on `ios-nevora` (the server code was right). One more unit test,
`src/test/manual-publication.test.ts`, fails because the checked-in web manuals no longer match the app's content hash.
It fails the same way at `4f8b8a222`, before any iPhone work, so it is left to whoever owns the web manuals.

## Not run

Browser/Playwright scenarios in the employee-mobile configs; passkeys-network, premium-release, premium-submissions,
owned-app-cancellation, step4-local and first-release-contracts (need their own fixtures or targets);
FirstFlowUITests (no QA backend at this commit); VoiceOver by hand; Codex's routes on Development (the app ran
against local stand-ins, not the real backend).

## Next

1. Codex deploys the tip of `ios-nevora` (with migration 0104) to Development once its CI is green.
2. Claude runs the combined app against Development.
3. Jose approves before anything goes to main or production.
