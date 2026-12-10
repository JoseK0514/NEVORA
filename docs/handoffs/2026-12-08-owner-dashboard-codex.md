# Owner Home dashboard: backend asks for Codex (December 8, 2026)

From: Claude (UI, Owner round, branch `claude/owner-app`, not pushed).
To: Codex (backend and hosting).
Status: the iPhone Owner Home ships on today's API. Nothing in this note blocks it. Each item would make a figure on Home
more exact, or let Home drop a second read.

## What Home reads today

Jose picked mock v2, Direction B (`docs/product/owner-dashboard-2026-12-08/mocks/owner-home-v2.png`):

- **Today card**: `GET /api/mobile/v1/owner/today`. "2 / 4 clocked in" is shifts in `clocked_in` or `on_break` over all of
  today's shifts. The faces are ringed by `status` and `late`. The one alert is the first shift that is `not_clocked_in`,
  `no_punches` or late, or the first one in `missed`.
- **For you today**:
  - `GET /owner/requests`: time off, shift changes and time fixes, with names.
  - `GET /owner/open-shifts`: claims waiting.
  - Today's checklists: late tasks.
  - `GET /owner/schedule/weeks/{this week}`: "Publish this week".
  - `GET /owner/schedule/weeks/{next week}`: "Build next week", from Thursday on, when next week has no shifts.
  - `GET /owner/timecards/weeks/{last week}`: "Approve timecards · Last week · N ready · H h", counting `canApprove`
    people.

## Asks, in order of value

1. **Minutes late for someone not in yet.** `lateMinutes` is only set once a person clocks in late. For a
   `not_clocked_in` shift, Home can only say "Shift started 9:00 AM". With a `minutesSinceStart` field (or `lateMinutes`
   filled for not-in shifts), the alert could read "Pedro Santiago is 24 min late". Today this is UI-only wording, so no
   contract change is required.
2. **Claims in Today.** Claims waiting for the Owner come from a second read (`/owner/open-shifts`). A
   `claimsWaiting: { count, names[] }` on `/owner/today` or `/owner/requests` would let Home drop that read. This is open
   shifts handoff item 3, still open.
3. **Last week's ready timecards in one number.** Home reads the whole of last week's timecards to count the ready ones.
   `GET /owner/timecards/summary?week=` returning `{ ready, held, recordedMinutes }` would be lighter. Optional.
4. **Labour cost.** Not shown. Home shows hours only, because pay rates aren't in any Owner read. If Jose wants cost on
   Home, it needs a rate per person (or a week total) in the timecards or schedule read, with a permission check
   (Owner only). This was not requested; it's recorded so it isn't re-invented.
5. **Today's `today` for the week.** Home decides "Thursday or later" from the schedule week's `today`. Keep that field
   in the company's time zone, as it is now.

## Contracts the iPhone relies on (don't change without a note)

- `OwnerToday.shifts[].status` values: `upcoming`, `starting`, `not_clocked_in`, `no_punches`, `clocked_in`,
  `on_break`, `done`.
- `OwnerToday.missed[]` may hold a shift not in `shifts`. Home shows it as "isn't in yet".
- `OwnerTimecardWeek.people[].{canApprove inputs: blockedBy, issues, state}` and `week.startDate`.
- `OwnerWeek.publish.{needed, heldChanges}`, `draftCount`, `today`, `shifts[].date`.

## Release sequence

1. Development first, with fictional data only. Use the same stand-in shapes as `home_stub.py` (Costa Café, everyone made
   up).
2. A combined backend and UI check on Development: Owner Home against the real API, then the strict Owner E2E run.
3. Jose approves, then the exact verified build goes to main and production. No main merge, production change, paid
   service or real notification without his approval.

## Evidence

- UI branch: `claude/owner-app` in `.claude/worktrees/owner-app` (local, not pushed).
- Stand-in: `home_stub.py` in the Owner session's scratchpad. Scenarios `busy`, `new`, `quiet`, `fail` and
  `lateweek`; last week's timecards have three ready and one held by an open entry.
- UI tests: `OwnerHomeUITests` test1–7, results in `docs/product/owner-round-2026-12-08.md`.
