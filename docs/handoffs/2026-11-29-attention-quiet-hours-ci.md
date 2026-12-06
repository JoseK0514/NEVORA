# Attention source-outage fixture — quiet-hours CI repair

Scope: one fixture-only change in `scripts/phase-e-attention-browser-scenarios.mjs`, commit `30c1336c2`. No product, notification policy, clock, assertion or privacy behavior changed. Root owns release integration; this detached checkout does not deploy or push.

## Observed cause

The retained Linux CI artifact on `b61481cdd942156b884d6416b35cc14090d91c13` failed Chromium 390 at the source-outage step. Its tenth notification GET returned 200 while the scenario demanded 503 after locking `schedule_publication_revisions`. Prior notification reads were 200 and runtimeErrors was empty. CI began this cell at `2026-11-30T01:36:51.917Z`, which is 21:36 Puerto Rico time. The selected schedule week was 2028-01-17.

`src/lib/notifications/policy.ts` defines routine quiet hours 21:00–07:00 in the workspace timezone. `recipients.ts` sets normal schedule notices to the next routine delivery time. `employee-notification-list.server.ts` skips a future dueAt **before** reading that notice’s schedule source. A valid but not-yet-due notice therefore does not make the bell depend on the locked schedule table. Ready 200 is correct in that state. This is a quiet-hours-sensitive fixture, not evidence that crossing midnight corrupts customer state.

The exact unmodified Chromium 390 scenario reproduced on current detached `42b051bbe`. SQL evidence shows its one uncancelled SCHEDULE_CHANGED event had `due_at=2026-11-30 11:00:00+00` (07:00 Puerto Rico) while observed at 01:51Z; due=false. All older events were cancelled. Note: the red report’s `local_time` was serialized by pg as a JavaScript Date; use the explicit `observed_at` UTC string and stated timezone conversion, not its misleading ISO presentation as wall-clock text.

## Smallest fixture correction

Immediately before the deliberate source lock, make only the fictional actor’s current, uncancelled, unexpired test-environment SCHEDULE EVENT for the exact fixture week due. Preserve its source, version, recipient and expiry; do not alter reminders or policy. Assert exactly one row and due=true; retain the event id/week/due/expiry in `sourceOutageNotification`.

The original status 503, unavailable-body, original recovery deadline, unavailable bell, private agenda removal, no private shift links, operation idempotency, revocation and return-layout assertions are untouched. This tests the intended source failure in daytime and quiet hours alike; it does not make the assertion conditional or accept 200.

## Verification

- Red: full existing Chromium 390 scenario fails with the exact CI error and zero runtime errors; SQL evidence establishes the not-yet-due current event.
- Green: same full scenario at `30c1336c2` passes all 11 reported checks, zero runtime errors. The locked-source browser GET returns 503, the independent body contract is verified, private schedule rows disappear, and the subsequent unlocked request returns 200.
- Existing `node --test scripts/attention-navigation-readiness.check.mjs`: 3 passed, 0 failed.
- Readiness browser controls: corrected invocation with explicit runtime/evidence paths passes all 14 controls (7 per engine), including missing/wrong bodies and recovered-source rejection; `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/attention-quiet-controls/controls.json`.
- WebKit 390: same source passes all 11 checks with zero runtime errors, navigation and same-URL reload controls both verified. Locked-source GET503 and unlocked GET200 observed; source/mirror verification and closure passed.

The external runner invokes the repository’s real `runScenario`, `observeBrowserCell`, `createOwnedNextApp` and `seedOwnedApp` on a dedicated disposable loopback PostgreSQL cluster. It reuses the owned PG wrapper (whose console label says Phase D), but executes the actual Phase E attention scenario without replacing assertions. This is targeted local browser verification, not the full 14-cell Linux CI gate.

## Evidence

- Original: `.../live-owner-review/owner-audit/previous-attention-artifact/nevora-phase-e-browser-evidence/` — failure report, progress timestamps, 390 report and ownership closure.
- Red: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/attention-quiet-red/focused-report.json` and `attention-chromium-390-report.json`.
- Green: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/attention-quiet-green/focused-report.json`, `attention-chromium-390-report.json`, `attention-chromium-390-source-unavailable.png`, owned-next ownership receipt.
- WebKit: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/attention-quiet-webkit/focused-report.json` and `attention-webkit-390-report.json`.
- Invocation: `ATTENTION_EVIDENCE=<external-directory> NEVORA_TEST_PG_BIN=<owned-local-pg-bin> node .omo/evidence/attention-ci/owned.mjs remediation`; set `ATTENTION_ENGINE=webkit` for that engine. Script and logs under `.omo/evidence/attention-ci/`.

Red, Chromium green and WebKit green fixtures closed, owned Next source/mirror hashes verified, dedicated PostgreSQL stopped and removed. No production/hosted database or customer data touched. An initial convenience invocation incorrectly ran the document-readiness browser script as a plain unit test without its required environment paths; that invocation error is retained in readiness-tests.log and is not a product failure. The correctly configured browser-control invocation subsequently passed.
