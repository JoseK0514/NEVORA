# Owner setup on the iPhone: the new mobile routes Codex needs to check

December 10, 2026. From Claude (UI). Branch `claude/ios-owner-setup`, worktree `.claude/worktrees/ios-owner-setup`,
based on `274bfdcd0`. Not pushed, not merged, no TestFlight, nothing deployed.

The Owner can now do six things on the phone that used to send them to the web. Each one is a thin bearer route over
the web's own service, under `withNativeOwner` (Owner only). The logic lives in `src/lib/native-api/<area>.ts` (with
tests) and `<area>.server.ts`. Every reply carries `apiVersion: 1`.

Reply states, the same for every route:

| State | Status |
| --- | --- |
| done | 200 |
| unknown | 202 |
| invalid | 400 |
| denied | 403 |
| not_found | 404 |
| changed | 409 |
| refused | 422 |
| unavailable | 503 |

Every write carries an `operationId` (a v4 UUID), or the version it was read at, or both.

## Commits

| Commit | Feature |
| --- | --- |
| `f7a683b54` | Shift times |
| `dbfcee44b` | No-show history (read-only) |
| `38ddfbfe2` | Locations: list, add, edit, close and reopen |
| `7c5c6bcf6` | Coverage: open spots, with ranked people |
| `f464730f4` | Schedule settings: staffing, request policy, week start |
| `683565e3f` | Add several people at once from Contacts or a pasted list |
| this commit | UI tests and this handoff |

## Routes

All paths are under `/api/mobile/v1`.

| Route | Wraps | Notes |
| --- | --- | --- |
| `GET /owner/shift-times` | shift times read | One entry per active location, with an md5 `version` of its daily rows. |
| `POST /owner/shift-times/{locationId}` | `saveShiftTime` | `expectedVersion` is checked inside the transaction (see below). |
| `GET /owner/team/{id}/no-shows` | the web's no-show history | Read-only. Returns `records` and a `next` cursor. |
| `GET /owner/team/{id}/no-shows/before/{cursor}` | the same | Older records. |
| `GET /owner/locations` | `listLocations({includeInactive})`, employees, positions, staffing, coverage windows, `evaluateLocationReadiness` | For each location: state (`ready`, `setup` or `closed`), its setup codes, and its people count. |
| `POST /owner/locations` | `createLocation` | `{operationId, name, shortName, address}`. A replay returns the same id. |
| `POST /owner/locations/{id}` | `updateLocation` with `expectedUpdatedAt` | See the next table. |
| `GET /owner/coverage/weeks/{weekStart}` | `readScopedCoverageWeek` (new, see below) | Gaps from today on, grouped by location. Each gap has its top 5 ranked candidates. |
| (fill) | the existing `POST /owner/schedule/weeks/{week}/shifts` | No new write: filling a spot is an ordinary new shift. |
| `GET /owner/schedule-settings` | staffing settings, request policy, `readWorkforceSettings().calendar.startsOn` | `requests` is `null` if the policy read fails; the rest still shows. |
| `POST /owner/schedule-settings/staffing/{locationId}` | `saveLocationStaffingSettings` | `{operationId, expectedVersion, people 1–100, lead}`. |
| `POST /owner/schedule-settings/requests/{swap\|coverage}` | the web's request policy save | `{operationId, expectedRevision, mode, askMinutes, finishMinutes}`. Finish must be at or before ask, and at most 525,600 minutes. `NOTHING_CHOSEN` → 422. A lost reply re-reads, so an already-saved policy counts as done. |
| `POST /owner/roster/preview` | `previewOnboardingRoster` | Never writes. A POST because the body holds contact details. |
| `POST /owner/roster` | `saveOnboardingRoster` | All or none, against the preview's `expectedVersion`. A replay returns the first result. |

Replies from `POST /owner/locations/{id}`:

| Case | Reply |
| --- | --- |
| Saved | done |
| Close blocked | 422 `LOCATION_RETIREMENT_BLOCKED`, with `blockers` |
| Version changed, and the location is gone | 404 |
| Version changed, but the stored values already match the request | done (a lost reply) |
| Version changed otherwise | 409 |
| `LocationPermissionError` | 403 |

The app shows the blockers and warns that closing stops the location's Clocker tablets at once.

How the roster routes work:

- The phone sends structured rows: `{locationId, people: [{id, firstName, lastName, phone, email|null}]}`, from 1 to 50.
- The server writes them into the web's own TSV, with every cell quoted, and default locations of `[locationId]`.
  The web parser therefore runs all of its usual checks: phone format, duplicate IDs and emails, IDs and emails
  already in use, locations, and plan capacity.
- Everyone is added as an `EMPLOYEE` with no positions, which matches the phone's single Add person.
- Refusals name `id_or_email_in_use`, `employee_limit`, `location_changed`, or `details`. A `details` refusal
  includes the person's `index`.
- The routes sit at `/owner/roster`, not under `/owner/team/`, so they can't collide with a person whose ID is
  "roster".

## Data-layer changes (no migrations)

- `src/lib/data/schedule-health.ts`:
  - `saveShiftTimes` takes an optional `expectedVersion`, an md5 of the location's daily rows. It is checked after the
    row locks, inside the transaction.
  - `saveScheduleHealthSettings` and `saveLocationStaffingSettings` take an optional `expectedStaffing`. It is a text
    fingerprint, `"4|true"` (or `"|"` when unset), checked after the staffing `FOR UPDATE`. A mismatch raises
    `staffing_changed`.
  - New exports: `staffingVersion` and `staffingVersionSql`.
  - The web passes no version, so it stays last-save-wins.
- `src/lib/data/coverage-repair.server.ts`: new export `readScopedCoverageWeek(proof, weekStart)`. It makes a single
  source read with the same health, ranking and safe-candidate rules that Find cover uses.

## Please check

1. **Roster in isolated hosting.** The roster routes call `currentWorkspaceBinding()` inside `withNativeAccount`.
   Confirm the binding is in context there for every bearer request in isolated mode, as it is for
   `nativeCompany()`.
   - In single-company mode both routes answer `422 refused not_enabled`, as the web's routes do (404
     `ROSTER_IMPORT_NOT_ENABLED`).
   - The app then points to Add person. Tell Claude if you'd rather use another state.
2. **Roster and invitations.** `saveOnboardingRoster` requires `actor.scope.mode === 'COMPANY'` and runs the
   onboarding owner guards. Check that this holds for an Owner on an existing, active company, not only during
   onboarding.
   - Also check that roster-created people get no invitation email until the Owner sends one from their page. The
     app's success copy says "Open each one to send their invitation."
3. **Coverage cost.** `readScopedCoverageWeek` ranks candidates for every gap in the week. Please check its query
   count on a large company, and add a limit if it needs one.
4. **Staffing fingerprint.** It compares the text form of two columns. If those columns change type, the version
   changes with them, which is acceptable. Please confirm you're happy with a fingerprint rather than an `updated_at`.
5. **The ignore rule.** `.gitignore` has `coverage` (test output). It matches the new route folder
   `src/app/api/mobile/v1/owner/coverage/`, so the route file was force-added, as the web's `app/schedule/coverage`
   pages already are. Consider anchoring the rule to `/coverage`.

## Release sequence

1. **Development, with fictional data.** Codex deploys this branch's routes to Development. Claude runs
   `OwnerSetupUITests` (below) against the stand-in, then the app against Development.
2. **Combined test** of the backend and the app on Development.
3. **Jose approves** the move to main and production. A TestFlight upload is Jose's call.

## Evidence (local, fictional data, December 10, 2026)

- **Server tests** (`node scripts/run-rstest.mjs run …`; the runner is rstest, not vitest):
  - The new tests pass: `owner-shift-times`, `owner-no-shows`, `owner-locations`, `owner-coverage`,
    `owner-schedule-settings` and `owner-roster`.
  - Full suite: 18,415 pass and 1 fails. The failure is `src/test/manual-publication.test.ts`, "Stale or foreign
    application content hash". It predates this branch: `src/` was already 612 files past the manual manifest's
    source commit `fe7cdfad0` at the base `274bfdcd0`.
- `npx tsc --noEmit -p .`: clean.
- **Kit** (`swift test`): the new suites pass: `ShiftTimesTests`, `NoShowTests`, `LocationsTests`, `CoverageTests`,
  `ScheduleSettingsTests` and `RosterTests`.
- **App:** `xcodebuild … build` and `build-for-testing` succeeded (generic iOS Simulator, no signing). The build ran
  from a copy in `/tmp`, because the Desktop folder's iCloud file coordination stalled `xcodebuild` on the worktree.
- **Strings:** 2,466 keys, 0 missing, in English and Puerto Rico Spanish.
- **UI tests:** `UITests/OwnerSetupUITests.swift` is written and compiles, but has **not been run**. Its stand-in is
  `owner-setup/owner_setup_stub.py` in the coordinator's notes folder, built on `phase4/phase4_schedule_stub.py`.
  The tests:
  - `test1Locations`: add a location, then a blocked close showing its blockers, then reopen one.
  - `test2OpenSpots`: fill a spot from the ranked list.
  - `test3SchedulingSetup`: staffing, then the cover-request rule and its order check.
  - `test4NoShowHistory`: the list and the older records.
  - `test5AddSeveral`: paste a list, fix the flagged phone, add everyone, then the single-company refusal.
  - `test6SpanishLargestText`: audits the same screens in Spanish at the largest text size.
