# Shift offer, claim and swap evidence — 2026-11-29

Owner: Codex staffing lane. Fictional, isolated local PostgreSQL and owned Next runtime only. No hosted/customer database or external notifications were changed. Source checked: `790505a87b467f655310686e2330034ad28effc5`. Development is the acceptance line; this evidence is not production promotion approval.

## What is verified now

Fresh full exchange integration suite: **18 files,195 passed,0 failed,0 skipped**. Actual SQL transactions and persisted assignments are asserted, including concurrency and authorization. Evidence: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/shift-change-journeys/sql.log`. Rstest0.12.6, Node24.19.0, local PostgreSQL;56.6seconds; owned cluster stopped and removed.

| Journey | Persisted result proved | Important boundary |
| --- | --- | --- |
| Offer own shift for coverage | Creates an open request; offering does not transfer the assignment. Automatic eligible acceptance completes the request and changes the same shift to the accepting employee. | `shift-changes.integration.ts` A039/A048: one new assignment episode, two operations/events, original result replay, private operation inaccessible to another employee. |
| Claim offered coverage | Under Manager review, acceptance is pending and the original employee remains assigned; authorized approval completes the request with the actual approver recorded. | A005/A085/A089: changing policy later to automatic does not bypass the request's recorded manual approval requirement. |
| Claim an unassigned open shift | First of two concurrent eligible claimants receives exactly one assignment; other result is filled. Published revision and employee schedule identify the winner. | `open-shift-changes.integration.ts`: lost-response replay returns same assignment; stale eligibility, expiry, revoked publishing grant and failed assignment writes cannot create unauthorized or duplicate assignments. Draft and unrelated held edits are preserved. |
| Swap two assigned shifts | Target acceptance swaps the two employees atomically while preserving both shift slots/dates and replacing assignment episodes. | A041 plus hardening/race suites: source/target current terms, target consent, eligibility and authority remain required; crossed proposals and competing terminal actions serialize. |

Relevant executed suites include `shift-changes`, `open-shift-changes`, `shift-change-races`, `shift-change-completion-races`, `shift-change-acceptance-boundaries`, `shift-change-hardening`, `shift-change-feature-intake`, `shift-change-policy`, `shift-change-evaluation`, `shift-change-views` and notification suites. Canonical source is under `src/test/integration/`; exact suite inventory is `vitest.exchanges-integration.config.mts`.

Eligibility and safety checks include approved restrictions, availability, location/role constraints, hours/rest policy, edited shift terms, session revocation/expiry, wrong owner/target, operation replay, cancellation versus acceptance and one winner across real concurrent DB connections. Feature-intake closure retains existing scoped decisions/replay without admitting new requests. Automated tests do not replace the customer's chosen approval policy.

## Reproduction

From the release checkout:

```sh
NEVORA_TEST_PG_BIN=/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/pgxml/install/bin \
node /Users/josek0514/.codex/nevora-evidence/release-ready-20261129/shift-change-journeys/owned-exchanges.mjs remediation
```

`owned-exchanges.mjs` is an evidence-only copy of the existing owned Phase D runner, with its remediation child set to `node scripts/run-rstest.mjs run --config vitest.exchanges-integration.config.mts`. Its temporary loopback cluster, fictional database naming and cleanup remain intact. No production credentials used.

## Rendered journeys and limitations

The existing `scripts/phase-a-app-qa.mjs` is stale against current employee UI: its Home readiness selector `.employee-clock-compact time[datetime]` is absent, and its initial `Shift Requests` heading is now `Pick up and swap`. Both failures are retained in `browser/` and `browser-current/` beside their logs. Actual current Home and request screens rendered; these failures do not establish broken shift-changing behavior.

Further historical-selector mismatches are retained under `browser-journeys/`, `browser-mobile/`, and `browser-current-actions/`: current mobile creation uses `Offer shift`, swap selection validates on submit rather than disabling Send, current history says `Waiting for cover`, and recipients use `Pick up` / `Accept swap`. No failed attempt is counted as completed verification. The empty-target probe observed the exact validation message and zero persisted swap requests. This is a maintenance gap in the historical browser script, not evidence that these controls fail for a customer.

A focused evidence-only reuse in the existing detached `advisor-checkout/.omo/evidence/shift-change-journeys/` uses current Schedule login readiness, current offer route and current radio target selection. It retains actual sessions/actions and persisted ownership checks. Its final result is recorded below. This is a bounded journey check, not a claim that the entire historical Phase A browser suite is current.

Open qualification boundaries: real hosted/Neon transport, physical Safari/iPad, provider delivery and a fresh all-browser/full-width journey matrix are not exercised by this run. Management approval is verified at transaction/authorization level; do not infer a rendered approval journey unless explicitly recorded below. No product code has been changed by this verification task.

### Completed phone actions

`browser-final/app-qa-results.json`: **4 checks passed,0 failed,0 uncaught application errors**, Chromium151.0.7922.34 through pinned Playwright1.62.1. Actual authenticated LEAD accounts at390×844 and Owner entry at1440; actual Next actions and SQL outcomes:

- `qa-MAIN-source` remained assigned to `QA-MAIN-A` after the visible Offer shift action and OPEN request. The eligible `QA-MAIN-B` clicked the visible Pick up control; request `e6211227-1726-4ac0-b5d7-cf4094e7d016` became APPROVED and the shift became assigned to `QA-MAIN-B`.
- Empty target submission displayed `Choose a current shift to swap with.` and persisted no swap. After an explicit target-radio selection, the requester's Send swap request action created the request. The target's Accept swap action completed it: `qa-SWAP-source` is assigned to `QA-SWAP-B`, while `qa-SWAP-target` is assigned to `QA-SWAP-A`.
- Current browser screenshots: `browser-final/app-screenshots/employee-requests-390.png`, `reviewed-trade-390.png`, `completed-operation-390.png`, `completed-swap-390.png`. The swap screenshot was visually inspected. Its completion receipt was visible while its initial summary still said Needs your answer at the immediate post-commit capture; a separate settled-state probe is reported below rather than assuming this frame proves a permanent defect.

Browser invocation from detached checkout:

```sh
PHASE_A_EVIDENCE_DIR=/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/shift-change-journeys/browser-final \
PLAYWRIGHT_RUNTIME_ROOT=/Users/josek0514/.codex/worktrees/nevora-release-ready/tools/ci-browser-runtime \
NEVORA_TEST_PG_BIN=/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/pgxml/install/bin \
node .omo/evidence/shift-change-journeys/owned-browser.mjs remediation
```

Focused script/runner reside at `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/advisor-checkout/.omo/evidence/shift-change-journeys/`. It selects the historical script's login, coverage pickup, bilateral swap and runtime-error checks, adapting current visible UI labels and the mobile validation flow while retaining actual operations and persisted assignment assertions. Diagnostic/cleanup logs remain external. No skipped scenario is presented as passed. Browser completion was under automatic-when-valid policy; management review and open-posting claims retain the separate SQL evidence described above.

### Open customer-facing finding: stale swap summary after acceptance

**Confirmed at390px Chromium:** the separate `browser-settled` replay completed the same real offer/claim/swap actions, then awaited actual `networkidle` after swap completion. The swap's two persisted assignments were correct, but the summary still read **Needs your answer** above **Completed. The current schedule and request history have been refreshed.** The Accept/Decline controls were replaced by the completion receipt and View my current schedule link.

Binary probe: **3 checks pass,1 fails**, exit1,0 uncaught runtime errors. Exact assertion: `Completed swap must retire Needs your answer after network settles`. Evidence: `browser-settled/app-qa-results.json`, `browser-settled/completed-swap-settled.txt`, `browser-settled/app-screenshots/completed-swap-390.png`, and `browser-settled.log` under the external evidence directory. The owned cluster was stopped/removed. This is not counted as a fully passing end-to-end presentation journey.

Impact: the recipient receives contradictory status after a successful swap and could reasonably wonder whether another answer is needed. No failed transfer, duplicate assignment, or repeated enabled Accept was observed. The duration beyond the measured settled boundary, hard reload recovery, other engines and other widths are not yet established. Status mapping and request-detail refresh should be investigated before claiming this flow fully polished; `src/components/employee-b/exchange-b.tsx` maps EMPLOYEE_PENDING recipients to Needs your answer, while `src/components/shift-change-form.tsx` invokes router.refresh after completion. These are investigation entry points, not a proved source-level diagnosis.

No application repair is included in this evidence-only commit. Next gate: fix and replay the contradictory summary using the same persisted-outcome assertions; separately qualify rendered management approval and the unassigned open-shift board. The successful core runner is retained as `focused-browser-final.mjs` / `owned-browser-final.mjs` beside the settled probe in the detached evidence directory, so both results are reproducible without discarding the failure.
