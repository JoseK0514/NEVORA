# Owner paid-time accrual operator

Source: detached worktree `/Users/josek0514/Desktop/NEVORA-PTO-Accrual-13798540e`, parent `13798540ea254ddf255219c5f52ec4280f444c6b`. C only. Development acceptance work; no deployment, production mutation, notifications, gate enablement or policy-rule change.

## Routes and actions

- Owner page: `/app/settings/time-off/accrual`. Discovery from paid-time settings. Optional `?operation=<FINALIZE UUID>&from=timecards`; only that fixed origin is recognized. Authorized operation data supplies the canonical return `/app/timecards?start=...&end=...#timecard-<encoded employee>`. Selection puts operation identity in the address before a post, so reload can recover by read.
- Private read: `POST /api/workforce/pto-accrual-receipts` with exactly `{operationId}` or `{startDate,endDate}`. Same-origin JSON, `x-nevora-workforce: 1`, current Owner proof and workspace/session guards. No employee selector. Date range is valid inclusive 1–31 days; exact period discovery includes current and historical finalizations. More than 500 revisions returns explicit `503 source_limit` and no incomplete list. Exact-operation read remains available.
- Existing write: `POST /api/workforce/pto-accrual`. Preview and deliberate post. New UI posts captured evidence, source operation and policy IDs, plus `expectedEntries` and `expectedVacationDeferred`. Existing locked SQL rejects a mismatch with the reviewed amounts without writes. Existing callers without expectations retain their contract.
- Receipt recovery reads immutable `pto_timecard_accrual_revisions`, not recalculation. Includes zero awards with no ledger movement, stored evidence, original policy labels/revisions, and one-policy receipts. Generic company-configured receipts are viewable but cannot be replaced with statutory accrual from this screen.

## Owner flow and controls

Start/end date inputs use the shared calendar. Choose an exact finalized timecard; current Vacation/Sick policy name and revision are shown and real IDs bound. Existing receipt policy IDs remain pinned. Enter verified payroll reference, coverage, qualifying-window method, vesting date, time classifications and regular-day basis. All amounts start blank; both attestations start unchecked. Unresolved coverage/window/day and blank vesting remain reachable and produce existing review-required outcomes. Only the applicable fixed/variable day detail is shown.

Preview does not mutate. Posting requires a separate button and displays shared pending dots. Saved posting automatically rereads its receipt; read failure remains distinct from the confirmed write. An uncertain post stays unknown until the authorized read contains every expected policy/award/change/qualifying-minute result. An old partial receipt cannot clear pending two-policy work. No automatic repost. Access failure discards sensitive cached source/receipt/result data. Epoch-bound reads prevent discarded/replaced requests from overwriting current selection or releasing another request's pending state.

English/Spanish labels and review explanations are explicit. Owner evidence is rendered as human labels and values, not JSON or enum keys. Complete, zero, partial, historical, not-found, unknown, denied, signed-out, unavailable and source-limit states are distinct. Current rule blocks remain enforced: no closed-year reopening, downward adjustment, coverage assumption, automatic attestation or changed historical charge.

## Verification performed

Evidence directory: `.omo/evidence/pto-accrual/` in the detached worktree.

- Initial failing regression: `npm test -- src/lib/workforce/pto-accrual-contract.test.ts --maxWorkers=1`; missing module failure captured in `red.log` before implementation.
- Final focused command: `npm test -- src/lib/workforce/pto-accrual-contract.test.ts src/lib/workforce/pto-accrual-client.test.ts src/lib/workforce/pto-accrual-read.server.test.ts src/components/time-off-admin/accrual-screen.test.tsx src/components/time-off-admin/accrual-screen.lifecycle.test.tsx src/app/api/workforce/pto-accrual-receipts/route.test.ts --maxWorkers=1` — 22 passed, zero failed/skipped; `focused-final.log`.
- `./node_modules/.bin/tsc -p .omo/evidence/pto-accrual/tsconfig.json` — scoped entrypoints and imported dependencies, exit 0; `types-final.log` and `tsconfig.json`.
- Scoped oxlint on all changed source files — exit 0, no warnings; exact invocation in `lint-final.log`.
- `git diff --cached --check` — exit 0; `diff-final.log`.
- `node --test scripts/onboarding-inventory.check.mjs` — failed on pre-existing unregistered `src/app/api/manager/staff-contact/[employeeId]/route.ts` and `src/app/app/settings/locations/[locationId]/read-current.ts`; `inventory-final.log`. New accrual receipt route is intentionally registered. Coordinator owns unrelated omissions.

Scenario observables in focused tests: exact-selector rejection; zero/partial receipts retained; wrong identities rejected; Owner denial before read; no mutation on read; source limit returned without records; HTTP 401/403/503 distinctions; malformed/lost post stays unknown; reviewed expectation sent unchanged; localized blocked/zero/deferred messages; absent evidence not invented; authoritative refresh after save; old partial cannot settle unknown; denied state removes private receipt; StrictMode/replacement read ignores prior result; source operation address recorded before any send; allowlisted return uses fetched person and dates.

## Feature-lane handoff and coordinator results

The coordinator completed the combined database, unit, browser and production-mode checks after this feature handoff. The two baseline entrypoint omissions were registered and all twelve inventory checks passed. [Combined Owner verification](../qa/owner-workflow-cleanup.md)

No database, browser, build or full-suite runs in this lane. Added assertions to `src/test/integration/company-access-pr-pto.integration.ts` for zero-award receipt recovery, partial receipt recovery despite later employment-date edits, period discovery, manager denial, changed-preview rejection without writes, matching post and replay. Run that existing SQL suite centrally. Also run existing generic timecard-accrual SQL regression because the shared SQL now accepts the optional preview expectation.

Browser acceptance: Owner EN/ES at desktop/mobile; keyboard calendar and controls; unposted, zero, deferred/partial, blocked, historical and complete; exact Timecards return; expired/denied read; lost post with old partial receipt; confirmed post followed by failed read; double-click protection; reload from selected operation. Full type/build/route inventory gates centrally. No deployment is claimed.

Governance: GO WITH CONDITIONS for integration review; existing Owner authority and statutory gates preserved, no policy exception requested. Release impact CONDITION until combined database/browser/full checks. Implementation owner: PTO workflow lane. Integration/QA owner: root coordinator.
