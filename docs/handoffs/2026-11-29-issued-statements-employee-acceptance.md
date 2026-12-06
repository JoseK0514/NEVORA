# Issued statements and Employee completion — November 29

Owner: hours executor. Qualified source: detached 6585145a8 (schema 3537f5748), based on b6b84a637. Local fictional company only, Chromium 390×844 plus statement form 1440×1000. No production/hosted database change, real notification delivery, provider call or payment. Development remains the combined acceptance line; main/production still require Jose’s approval.

## What changed

An Owner can share an already-issued original PDF with recipient and dates. Issuer and reference are optional; absent values stay empty rather than inventing a provider or external reference. EN/ES explain the static-PDF limits without requiring a provider. Sharing shows a disabled, busy Sharing…/Compartiendo… control. Lists omit empty metadata/separators and retain original dates and original download bytes.

Migration 0086 relaxes only the issuer/reference minimum length and adds immutable upload receipts, backfilled from historical operations. Existing documents are untouched. The same recipient+PDF resolves to its existing statement when dates/metadata match. Different details refuse 409. Each accepted actor+operation remains bound to its original command and document, including duplicate uploads and lost-response retries. New code also adopts receipts for documents written by the previous application during rollout. Original authority, recipient scope, static PDF validation, limits and attachment-only download remain.

Apply schema before application using the explicit named staging/tenant protocol; parent owns any hosted operation. Migration SHA256: `1223c884146d623aa02ecd8a083e73d8ac40dff64f27c35feeee623444ed29c5`. Canonical manifest: `92ec91108a12991ca6b694a20413f297160161a2e31b3d9650f778c80f33d060`. Existing APP roles receive SELECT/INSERT on receipts; immutable triggers reject updates/deletion/truncation. Fresh bootstrap revokes those privileges too. Do not remove receipts to roll back application code.

## Fresh observable evidence

Evidence root `E=/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/issued-optional`. Each JSON ledger contains settled route/text, actual controls, screenshot path and relevant SQL or byte receipt. Counts below describe records, not independent controls.

| Customer scenario | Invocation and binary observable | Artifact |
|---|---|---|
| Optional EN/ES fields | `npm test -- src/components/payroll/issued-statements.test.tsx`; original required-fields tests fail, corrected component passes | `E/red-unit.log`, `E/green-unit-final.log` |
| Document persistence/authority | `NEVORA_TEST_PG_BIN=… node scripts/payroll-postgres.mjs vitest.native-payroll-integration.config.mts`: 79 passed before final rollout-compatibility increment | `E/postgres-full-before-compat.log` |
| Final issued/compatibility suite | Same runner with `--testNamePattern 'issued|shares recipient|adopts an original'`: 6 passed; 74 unrelated tests excluded, not counted as passes. Includes concurrent duplicate/replay,409 conflict, original bytes, immutable receipts and old-app adoption | `E/postgres-final.log` |
| Final focused unit/type checks | 18 passed across statement UI/service/API and migration order; `npx tsc --noEmit` exit 0; canonical manifest matches | `E/green-unit-final.log`, `E/checks.json`, `E/typecheck-final.log`, `E/manifest.log` |
| Share original without metadata, retry, duplicate, recipient download | `node .omo/evidence/issued-optional/browser/statements.mjs`: 9 records. Held real 200 response displays busy state; abort then actual retry uses same operation; new selection of identical PDF leaves 1 document / 2 receipts for that recipient; Spanish share succeeds; Employee Spanish original download is byte-equal; foreign same-company Employee gets 404 | `E/statements.json`, `E/statements.log`, `E/employee-original.pdf` |
| Spanish partial-day leave over published shift | `node …/browser/leave.mjs`: 6 records. 15:00–16:00 request is Pending, Owner sees conflict and approves, original assignment remains with explicit repair link, Employee reads Approved independently | `E/leave.json`, `E/leave-final.log` |
| Availability agreement request and decision | `node …/browser/agreement.mjs`: 4 records. English Employee request/review creates no approved version; Owner approval creates one version with requested effective week; Spanish Employee reads future agreement | `E/agreement.json`, `E/agreement.log` |
| Actually resolve approved-leave coverage | `node …/browser/coverage.mjs`: 5 records. Owner opens exact shift from repair, reassigns, draft leaves original publication intact; Publish changes updates published recipient and removes coverage task. Original Employee sees Spanish no-shifts state; replacement sees Tue 22 and Wed 23, 16 hours | `E/coverage.json`, `E/coverage.log` |
| Spanish acknowledgment after changed publication | `node …/browser/confirm.mjs`: both employees actually Confirm, reload retains Confirmed, each has one persisted acknowledgment | `E/confirm.json`, `E/confirm-final.log` |

Earlier in this task, source b6b84a637 used a separate owned fixture for English usual-week save/reload 09:15–17:00 and Spanish specific-week submit/reload 10:00–14:00. SQL verifies weekly override did not overwrite usual hours. `…/employee-final/availability.json` and `availability-final.log` contain five records; the fifth is an Owner destination capture only, not an Owner decision. Script: `.omo/evidence/employee-final/availability.mjs` in the detached checkout.

Both owned fixtures closed with `closed=true`, `sourceVerified=true`, `mirrorVerified=true`; loopback PostgreSQL stopped and removed. See `E/owned-next-wxm3bw/ownership.json` and `E/runtime.log`, and corresponding `employee-final/owned-next-UAL9oN/ownership.json`. Retained executable copies are in `E/scripts/`. No live fixture remains owned by this lane.

## Limits and retained failures

Initial browser failures were obsolete completion selectors, a normal approval route differing from the lost-response recovery receipt, a responsive duplicated repair selector and the full accessible name of Confirm schedule. They are retained in logs; final full scenarios passed. Those earlier leave runs created separate fictional requests, all within this disposed fixture; no customer records were touched. The first SQL run exposed an ambiguous new ORDER BY; it was fixed and the relevant suite rerun.

Spanish used explicitly bilingual local development behavior and fixture language preferences. The release branch’s English-only gate remains intact; this is not evidence that hosted release exposes Spanish. The parent confirmed no newer authenticated hosted Employee receipt beyond the existing November 29 Owner baseline. No hosted Employee acceptance is claimed. Prior English leave/withdrawal, original-document isolation, schedule confirmation and shift-change evidence remains separately source-bound in release/QA and shift-change handoffs, not silently re-counted here.

Rams quick_review was requested via rules but returned `ran:false` because the existing 15 free credits were exhausted (`E/rams.json`). No upgrade or paid review. Phone and wide statement screenshots were inspected locally; this is not an independent design certification or physical-device test. No new Employee workflow product defect was reproduced in the added journeys. Parent owns combined-assembly/CI and hosted rehearsal gates.
