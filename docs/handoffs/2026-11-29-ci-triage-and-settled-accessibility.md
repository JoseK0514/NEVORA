# Release CI triage and settled accessibility reconciliation

Scope: authorized `nevora-release-ready` assembly, fictional local fixtures, no push or deployment. Source work preserved. Final application change is `94a57d51c`; manual content source is `5d9098635b9b488b148e63c1a0ecb8be226db9bb`, application hash `493d8d2da38ce8ad2aaf6f059050d92e4a65ff447114dbf2a4c1c663ccfed8c9`; regenerated publication commit `707d8b576`.

Evidence: `.omo/evidence/ci-triage-46322848027/receipt.json` in the release worktree, plus `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/ci-triage-46322848027` and `accessibility-settled`.

## Failed CI compared with current source

Started with `gh run view 46322848027 --log-failed`; preserved `old-failed.log`. Its source396e0391a had three unit failures and native WebKit diagnostics in delegated correction, advisor and report-keyboard gates. The later ee79 release run46330886112 was cancelled before jobs; its separate Mobile Access run passed. A newer b614 release run was queued, so there was no later successful release result to substitute for these failures.

| Finding | Current reproduction and resolution |
| --- | --- |
| Missing availability workflow | Real semantic gap: a Not sent person could expand seeded hours without an unconfirmed/source label. `f7f97e839` preserves hours, labels Usual hours/Hours on file and Week not submitted in that row. Unsubmitted WEEKLY records are not called a weekly submission. EN/ES regressions, actual1440/390 keyboard expansion, Not sent filter retained, no page errors. |
| Historical native pay wording | Current native-review tests pass with the already-integrated statement changes; no new repair here. |
| Shipped manual binding | Reproduced stale application hash. Updated Owner/Manager guidance for current copy, timecard and unsubmitted-hours flows, and Developer's current authorized assembly branch. Canonical builder regenerated all six globally hash-bound PDFs and manifest; no verification bypass. |
| Delegated WebKit authority diagnostic | Reproduced locally twice, while all five business/recovery/immutable-history checks succeeded. Added request/navigation diagnostics: hard period navigation retired a just-committed Timecards page before hydration/read completion; the native error arrived31ms later. `d7f8c9571` records diagnostics; `133114122` awaits actual ready Timecards POST body and pending authority reads before the **same original hard navigation**. Full Chromium/WebKit replay passed with fatal errors empty. No error filter, authority relaxation or lost-ACK assertion change. |
| Advisor WebKit `/api/owner/advisor` native diagnostic | Exact affected WebKit case replayed unchanged on owned PostgreSQL/Next:14 checks pass, errors/runtimeErrors/external all empty. No unsupported repair. This is local deterministic fixture evidence with no real provider activation; fresh Linux qualification remains. |
| Report-keyboard WebKit `/api/reports` native diagnostic | Downloaded old attendance artifact; all scenarios had passed but report errors held this diagnostic. Current attributable script replayed unchanged:28 Chromium/WebKit keyboard/accessibility checks pass, errors empty. No diagnostic suppression; fresh Linux qualification remains. |

Delegated replay commands used the existing owned runner:

```
NEVORA_TEST_PG_BIN=<existing local PostgreSQL bin> NEVORA_DELEGATED_UI_EVIDENCE=<external delegated-ready> node scripts/payroll-postgres.mjs vitest.delegated-corrections-browser.config.mts
NEVORA_TEST_PG_BIN=<same> NEVORA_OWNER_ADVISOR_BROWSER_EVIDENCE=<external advisor-current> node scripts/payroll-postgres.mjs vitest.owner-advisor-browser.config.mts --testNamePattern 'in webkit'
```

Owned sources were detached from the assembly to avoid concurrent-source drift. `delegated-diagnostic/results.json` is the captured red; `delegated-ready/results.json` the full positive. Advisor's `report-webkit.json` pins its own source. Report replay used a copy of canonical `phase-d-owned.mjs` under the detached checkout's ignored `.omo/evidence/ci-report/owned.mjs`, changing only the remediation entry to the attributable `phase-d-report-keyboard-qa.mjs`. It retained canonical owned PG startup/cleanup and the unchanged script's fatal gate. Both engines ran. All three runtime ownership receipts show closed/sourceVerified/mirrorVerified true; their owned clusters stopped. Shared57010 was left running.

## Accessibility closure

`accessibility-settled/placeholder-reconciliation.json` replaces all13 previously observed Loading/Checking receipts with actual settled content. Each final cell has axe0 and page-errors0. Schedule settings initially had a genuine `ul` with direct anchor children at both widths; `94a57d51c` adds semantic `li` wrappers without changing destinations. The new regression and both actual browser widths pass. Earlier red `routes-{1440,390}-2.json` remains; final settings results are in `routes-{1440,390}-3.json`.

Home, Time exports, Build and publish, Week templates, Scheduling rules, Open shifts and Time corrections were checked through serialized read-only browser contexts, with actual-content markers, font readiness and finite-animation completion. No decisions, sends or global-setting writes were made. The previously documented Team desktop axe background-model exception remains: actual sampled white-on-teal contrast exceeds6:1; no unnecessary palette change was made. This is not exhaustive assistive-technology or physical-device certification.

## Final validation and manuals

Final focused suite:141 tests passed,0 failed across seven current-source files; `final-unit.log`. TypeScript exit0; `typecheck-final.log`. Rstest relative **and absolute** file filters also discovered stale tests in other agents' ignored `.omo` fixture mirrors. The final invocation explicitly used `--exclude '**/.omo/**'`; it excludes generated copies, not any current `src` test. Initial duplicate-mirror failures remain in the logs.

Canonical commands:

```
node scripts/manuals/build-manuals.mjs --date 2026-11-29
node scripts/manuals/check-manuals.mjs
```

`manual-build-final.log` and `manual-postcommit-check.log` pass. Owner, Manager/Lead and Developer Markdown changed; Employee, Rondo and Operations prose did not. All six PDF bytes change because every publication binds the full application/source identity. The final38 pages have nonempty extracted text and the correct source footer (`manual-render/text-check.json`, generated using macOS PDFKit). First/last page samples were rendered with the existing pdftoppm; final modified Owner/Developer first pages were reinspected. Structural A4/font/source/link qualification and manual bundle/publication tests pass. Sampled visual inspection is not a claim that every line of every guide was manually reviewed.

Rams was not invoked: the parent confirmed included15/15 quota exhausted, zero purchased/available calls, and prohibited duplicate/paid reviews. The next gate is exact-candidate Linux CI and the parent's private Preview refresh; main/production promotion remains Jose's decision.
