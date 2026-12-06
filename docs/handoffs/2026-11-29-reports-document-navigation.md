# Reports document navigation

Owner: staffing lane. Local release commits: `49d230b0f`, `c47744b8b`.
No push or deployment. Other agents' working files were preserved.

## Customer issue and correction

An Owner or Manager leaving Reports through a direct document navigation could
be sent back to Reports when an automatic protected-view renewal overlapped.
Normal Time → Time corrections links and original direct entry were tested
independently. Replacing direct entry with links alone would hide the defect.

Installed Next 16.4.6 converts a failed Flight read into a hard navigation to
the read's source URL. WebKit can cancel that read before pagehide. A real
Reports renewal issues both `/app/reports` and ancestor `/app` non-prefetch GET
Flight reads. The first, current-path-only candidate retained the destination
but left ancestor-read fatal diagnostics, so it was not integrated.

The final adapter in `src/lib/route-refresh-fetch.ts`, installed through
`src/instrumentation-client.ts`, adds keepalive only to same-origin protected
GET Flight reads for the current route or its slash-delimited ancestors.
Sibling routes, APIs, mutations, prefetch, explicit keepalive choices, signals,
credentials, responses and failures retain their existing behavior. No authority
window, diagnostic filter, assertion or recovery timeout changed.

Official references: [Next instrumentation-client](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation-client),
[Next useRouter](https://nextjs.org/docs/app/api-reference/functions/use-router),
[Request.keepalive](https://developer.mozilla.org/en-US/docs/Web/API/Request/keepalive).
No supported cancellation API for router.refresh was identified.

## Verified evidence

Evidence root:
`/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/attendance-ci-46314177641`.
`final-receipt.json` records artifact hashes and outcomes.

- Baseline: `race/report.json` reproduces the direct-entry bounce for both roles.
  Normal links retain the destination. Initial setup diagnostics are retained.
- Exact causal transport witness: `flight-diagnostic/report.json` records paired
  Reports/ancestor requests, initiating document, prefetch flags and keepalive
  options. No credentials or response data are recorded.
- Red/green: `ancestor-red.log` fails the missing ancestor behavior;
  `ancestor-navigation-unit.log` passes 88 tests across adapter, navigation
  coordinator, scoped frame, background and tab-fence behavior; none skipped.
- `npx tsc --noEmit --incremental false` exited 0; `ancestor-typecheck.log` is
  empty successful output, with explicit exit receipt in `final-receipt.json`.
- Exact detached source `e27b9e6524140a083abfd1f6a7fe65f8b7ee5fa5`:
  `ancestor-final/report.json` records 109 WebKit checks, errors=[],
  caughtRscErrors=[], windowExceptions=[], runtimeDiagnostics=[],
  scenarioComplete=true and runtimeClosed=true.
- The four new actual-app cases hold a real Reports renewal until destination
  navigation starts, then hold the protected correction queue. Both roles and
  both navigation methods show loading without false empty, then the actual
  empty queue and retained corrections destination. Four screenshots accompany
  the report. The original whole-phase direct goto remains unchanged and passed.
- `ancestor-final/owned-next-rzfyEv/ownership.json` confirms source/mirror
  verification, closure and removal of owned generated build/dependency files.
  The wrapper removed its fictional PostgreSQL cluster. Shared57010 was untouched.

Invocation from isolated `team-settings-source`, using the existing approved
local PostgreSQL bin and Playwright runtime package:

```sh
PHASE_D_EXPECTED_SHA=e27b9e6524140a083abfd1f6a7fe65f8b7ee5fa5 \
PHASE_D_QA_ENGINES=webkit \
PHASE_D_EVIDENCE_DIR=<evidence-root>/ancestor-final \
node scripts/phase-d-owned.mjs browser
```

The first corrected full attempt remains in `ancestor-candidate/`: its four
navigation cases passed without browser diagnostics, but an unrelated cold
payroll page load exceeded the existing15s deadline (10.2s compilation plus3.4s
server work while two TypeScript runs were active). After both completed, the
same source and assertions passed in full. That failure was not suppressed.

## Remaining qualification

This is local macOS WebKit qualification, not Linux CI or physical Safari.
Actual native foreground-tab switching remains unverified: headed automation
did not emit the necessary focus/visibility transition. The combined release
assembly needs its normal CI qualification after integration. No production
promotion or policy exception is authorized by this receipt.
