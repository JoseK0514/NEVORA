# Team and Settings isolated verification — November 29

Source: `dd61b5a50` plus Schedule simplification `ab19d2587`, then the scoped Team changes accompanying this receipt. Detached source `team-settings-source`; disposable loopback PostgreSQL and app on port 56341. Shared 57010 and hosted environments were not mutated. Development remains the acceptance line; this is not production qualification or authorization.

Evidence root: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/team-settings-audit`. `receipt.json` names exact script invocations and artifacts; executable scripts are preserved under `scripts/`. Authentication state is private and excluded from commits.

## Verified outcomes

- `team.mjs`, `lifecycle.mjs`: two-step employee creation, required-field validation, profile edit/reload, positions and second-location assignment/reload, cancel deactivation, confirmed deactivation, and reactivation/reload. Database active/name facts accompany screenshots in `lifecycle.json`. No-email employee correctly cannot sign in; no invitation was sent.
- `catalog.mjs`: position creation/edit/archive/restore, with saved catalog rows in `catalog-db.json`. Archive preserves history; no destructive delete was presented.
- `location.mjs`, `location-finish.mjs`: location creation, phone edit/reload, keep-active cancellation, deactivate/reload and reactivate/reload. Inactive Clocker link becomes unavailable. Database facts accompany each result.
- `language.mjs`: Owner language switched through Profile, persisted after reload; actual Spanish Schedule, Availability and Settings at 390px/200% text, keyboard focus and no horizontal document overflow recorded. English restored and reloaded. `language.json` is the corrected final run; initial timeout/loading evidence is not a pass.
- `complete-hours.mjs`: publication fixture made through existing `seedOwnedScenario`/canonical publication helper. Complete unassigned person shows 0 hours; published 08:00–16:00 assignment shows 8 hours. `hours-complete.json`, `hours-published-db.json`.

## Verified repairs

An absent/draft schedule was represented as a read failure. The existing SQL intentionally withholds incomplete totals; it now separately returns whether relevant current-week schedules are published. The projection carries complete/unpublished/incomplete status without returning incomplete hours as zero. Owner and scoped Manager pages explain an unpublished schedule in EN/ES, linking to the same week within permitted scope. Incomplete immutable publication history retains the unavailable fallback.

At 390px/200% text, the phone span extended 14.05px past its clipping parent. A bounded Team CSS change permits wrapping. `phone-red.json`/`.log` show the failed geometry; `phone-green.json`/`.png` show the complete number ending exactly at the parent edge. Call/Message destinations are unchanged; no call/message was sent.

Validation: `hours-final-unit.log` 34 passed, `hours-integration.log` 17 passed (including absent/draft, published-empty, scoped authority, revoked access and prior-week publication completeness); `typecheck-final.log` exit 0. The projection regression failed before implementation (`hours-red.log`). The first UI test iteration had a harness helper error, fixed before the final green run. Browser first-load timeout and selector failures are retained, not relabeled as product failures.

## Remaining scope

This pass does **not** certify every initial inventory control. The common `live-owner-review/owner-audit/staffing-ledger.json` preserves pending rows; `remaining-controls.json` identifies exact controls still needing independent interaction. Global-feature policies, branding upload, clocker enrollment/recovery, recovery links, pay configuration and device-only operations must not be inferred from a successful list view. No external delivery, physical-device enrollment or hosted writes occurred.

Rams was not rerun: the parent recorded Free quota 15/15 exhausted and prohibited duplicate/paid calls. Actual browser geometry, keyboard and reflow evidence is provided; automated design review remains unavailable under that quota.

## Closing receipt

`workspace-write.json` verifies company name save, reload and restoration to `Northside QA Workforce`; `team-filters.json` verifies all four status filters and workspace destination. `settings-routes.json` verifies named destinations, with activity/time-off/features content corrected in `settings-settled.json`; loading rows remain explicitly unverified. These receipts do not certify every nested global Settings write.

The spare runtime closed at `2026-11-29T23:04:20.997Z`, before the later transfer request. `closure.json` verifies its port closed and ownership metadata closed. The wrapper stopped and removed its owned PostgreSQL cluster. Source attestation correctly rejected the deliberate mid-run candidate edits after application/database teardown (`runtime.log`); this was an interactive candidate check, not an untouched-source qualification. Its owned `.next` cache was removed after verified closure. Shared 57010 remained running and untouched.
