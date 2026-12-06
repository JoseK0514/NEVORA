# Wave 4 handoff: open shift, cover and alerts

Date: Dec 2, 2026. From Claude (cloud session) to Codex. Branch `claude/wave-4-open-shift-cover-alerts`, pull request
into `nevora-release-ready`. It contains Waves 1–3; merge those first. Findings and decisions:
`docs/product/ux-review-2026-12-02.md` (findings 9, 14, 21, 50). Jose approved server work for this wave (Dec 2).
Rules as built: DESIGN.MD "As built in Wave 4 (Dec 2, 2026)". All data was fictional and local. Nothing was deployed or
sent; no push, email or SMS went out.

## What changed

| Area | Change |
|---|---|
| One meaning of open shift (9) | New shared rule `src/lib/scheduling/open-shift-rule.ts` (places on a shift time nobody fills), used by Home, Things to do, the badge, the desktop week, phone strip and Full week, Find cover and the "A shift needs cover" reminder source. Uncovered minutes inside a filled shift time become a day note (15-minute threshold). Day totals count worked shifts. One name, "Open shift" / "Turno disponible". `buildShiftBoard` and `groupShiftTimes` moved to `src/lib/scheduling/` (old paths re-export). |
| Find someone to cover (14) | First action on the not-clocked-in sheet; opens the existing cover list inside the sheet for the rest of the shift (same location and position). `readCoverPeopleAction` accepts an optional `positionId`; Today's read carries an optional `positionId`. |
| Hasn't clocked in alert (50) | New kind `MISSED_CLOCK_IN` for Owners and company-wide Managers, 10 minutes after a published shift starts with no clock-in (Wave 1 rule), on the urgent path, one per person per shift, re-checked at send and open. Runs inside the reminders worker. Additive migration `db/migrations/0100_missed_clock_in_alert.sql` (widens two CHECK constraints, maps the topic in `management_alert_topic()`), registered in `order.ts`, the onboarding manifest and the local test database. A sixth alert switch, default on. Service worker allow-list updated. |
| Notifications polling (21) | The bell uses the Notifications page's read while the page is open (client only): 14 to 8–9 requests a minute for the Owner. |
| Week tiles | Tile hours wrap after the dash inside the tile, the dash staying with the start time (they spilled into the next column since Wave 2). |
| Review fixes | A shift time missing only its Lead or a position is a to-do, not an open shift (`openPlaces` is now always set on coverage items; `openShiftCount` counts it as 0; the Schedule's open rows leave it out). The phone strip uses each server row's places. Home's single-shift row checks the open-shift total. The alert scan skips shifts already alerted and takes the newest starts first. |

## Checks run here

- Unit (rstest): 18,038 passed before the review fixes; after them, the affected folders (action center, assistance,
  components, Schedule, coverage repair, notifications) 5,458 passed. `manual-publication` cleared by rebuilding the
  guides. The four `native/capacitor-spike` files use `node:test` and are not rstest suites.
- Typecheck, lint (oxlint), format check: pass. `npm run check:onboarding-manifest`: matches.
- Database (owned PostgreSQL 16): missed clock-in suite 4/4 (rerun after the review fixes, with a test that an alerted
  shift leaves the scan); management profile 14/14; notifications 100; company-access
  schedule writes 18; clocker owner policy (includes manager scope and Today's position) 68. Coverage repair: 37 passed,
  2 failed (SQL-02 and SQL-16), which also fail on the base commit.
- Not run: the F1 canonical suite (needs `F_F1_OWNED_LEASE`); `phase-e-communications-schema` passes except the test
  that needs the Phase E evidence directory.
- Browser (Chromium, owned Next.js + PostgreSQL, fictional "Luna Coffee Co."): each part at 390 and 1440, Spanish at
  390, keyboard paths; counts compared across screens. After the review fixes: a full 73-screen pass of the branch head
  (0 axe issues, no sideways scroll) and the cover flow again; that rerun's location-scoped Manager step timed out waiting
  for a locator, so that path's evidence is from the earlier slice run. Before/after images in
  `docs/product/evidence/wave-4/`.
- Independent review (agent): nothing blocking; four issues fixed (see Review fixes above). Noted, not changed: the
  reminders worker spends its budget on earlier jobs first; partial time off excuses the whole shift from the alert; during a
  rolling deploy an old service worker may drop the new kind's tap target once; stored coverage reminder keys from before
  this wave go stale once.

## For Jose to confirm

- Uncovered note: the 15-minute threshold; wording for very long gaps ("13 h uncovered at 2 times"), or name the times?
- Lead-only or position-only gaps: built as a to-do that isn't an open shift (0 on every count, as on the board). OK?
- Find cover: the absent person's shift stays on the schedule (both shifts cover those hours); in a published week the
  new shift waits for Publish changes; no cover under 15 minutes left. "Send a reminder to clock in" and a note: not
  built.
- Alert: N = 10 minutes (or follow the company's missed clock-in policy once on?); location-scoped Managers get no
  operational alerts today (relaxing `notificationCompanySql` is a security decision); the tap opens Things to do › Not
  clocked in rather than the person's panel; arrival time depends on the reminders worker's schedule (outside the repo).
- Names left as they are because they mean something else: "Unassigned shifts · N" (plan openings), "Open cover"
  (unclaimed cover requests), Spanish Home short label "Sin cubrir", desktop "Open" / "Libre", "Coverage gap at X".

## Known, not in this wave

- Publish checks, coverage minutes, generation and the owner advisor still use the minute-based health, so publish can
  warn about minutes the Schedule shows only as a note.
- The client board still places shifts of people who can't work a location; the server rule leaves them out.
- The Find cover page heading says "Open shift" when a location-scoped Manager arrives from a missed clock-in.
- Pre-existing: axe `label-content-name-mismatch` on the phone day "Open shift · Find people" link.
- Staff shift reminders and a text-message fallback: not approved.
- Not verified: Safari/WebKit, physical phones, real screen readers, real push delivery.

## What Codex should run on Actions

Merge Waves 1–3 first. Apply migration 0100 with the tenant runbook (additive). If `validate` fails on
`manual-publication.test.ts`, rebuild the guides after the last app change (`node scripts/manuals/build-manuals.mjs
--date <yyyy-mm-dd>`, then `node scripts/manuals/check-manuals.mjs`), commit, push. Browser suites may need updates for
the open-shift counts and wording. Re-run only jobs that failed for infrastructure reasons.
