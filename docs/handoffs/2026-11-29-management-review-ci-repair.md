# Management review CI repair — November 29

The older `b61481cdd` management-review job failed two legacy import browser cells and the readiness held-read control. An exact-source local replay on `971cb7870` reproduced all three failures. No application write permission or release behavior was changed.

## Corrections

- `claude-ui-joined-browser.integration.ts` now separates default external statement mode from explicitly isolated `native_provisional` mode. Chromium and WebKit each verify that saved import/fix links restore read-only history, upload/save controls are absent, the server rejects legacy writes with `409 PAY_STATEMENTS_ONLY`, and immutable run revisions remain unchanged. The full prior CSV import, rematching, paid-break, manifest, approval, PDF-worker and statement-publication journey remains in both provisional browser cells. No delivery worker runs.
- The driver waits for an actual Help disclosure before checking its keyboard interactions. Its new persistence assertion reads the immutable revision ledger, rather than nonexistent columns on the run-identity table.
- `readiness-shift-concurrency-browser.integration.ts` now holds and replays the URL and allowlisted routing headers of an actual observed schedule RSC request. The old handcrafted request with only `RSC: 1` never produced a response/terminal event after release. The new trace proves release, request completion, and subsequent navigation. Pending-read and no-navigation-while-held assertions, fatal runtime checks and existing timeouts remain intact. The initial nested-poll hypothesis was disproved by the release trace; no customer navigation defect was established by this fixture failure.

Commits: `839028d74`, `939be99ef`, `75bea4bca`.

## Qualification

Exact tested source: `75bea4bca`. On owned fictional loopback PostgreSQL, the three job files passed in two sequential canonical invocations:

```sh
node scripts/payroll-postgres.mjs vitest.all-ui-browser.config.mts src/test/integration/readiness-shift-concurrency-browser.integration.ts
node scripts/payroll-postgres.mjs vitest.all-ui-browser.config.mts src/test/integration/readiness-ui-browser.integration.ts src/test/integration/claude-ui-joined-browser.integration.ts
```

Six tests passed, none skipped: 40 concurrency checks, 14 review/history checks, and 16 checks across four joined mode/browser cells. Chromium and WebKit runtime errors were empty. Both held-read controls observed a pending request and blocked document navigation until release/completion. All owned applications closed with source/mirror attestation; generated build/dependency caches were released and owned clusters stopped. This is local macOS browser qualification, not a new Linux CI result or production activation.

Receipt: `.omo/evidence/management-review-current/receipt.json`.
Full retained logs and reports: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/management-current/` (`red.log`, `candidate.log`, `router-input.log`, `joined-final.log`; `concurrency-router-input/report.json`, `history-final/report.json`, and `joined-final/*/joined-report.json`). Earlier failed diagnostics remain retained.

The manuals at `971cb7870` were valid for application source `4eca80869`. These test-driver changes alter the global application inventory, so regenerate the six manuals again after the final assembly source is frozen. No push or deployment was performed in this lane.
