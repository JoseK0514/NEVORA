# Optimized local Owner performance — November 29, 2026

Qualified application source: `ee796dd6dda08267784606f2480ffa96e513aaeb`. No application code changed in this lane. Normal `npm run build` passed, including TypeScript, in 60.342 seconds; normal `npm run start -- --hostname 127.0.0.1 --port <owned>` served the app. This did not use the existing harness’s compile/generate shortcut or custom Next server.

The dedicated fictional fixture contained 46 employees, 21 shifts including 19 today, and 5 completed time records (40 hours). The normal login issued a Secure session cookie; session, role and mutation guards stayed in the application. The only application-file substitution was `src/lib/db.ts`, using the existing name/OID/marker-checked local PostgreSQL adapter with an explicit Neon type boundary; unsupported tenant-runtime access refuses. No Neon connection, production credential, external notification delivery, provider call or paid job was used. The English-only release gate was enabled.

## Observed timing

All 30 samples passed: 5 routes × 2 viewports ×(1 server-cold + 2 warm). Each route/viewport used a restarted normal Next server and a fresh browser context, after a bounded `/login` readiness probe. Warm visits reused that context. These were full-page authenticated bookmarks, not client-side navigation timings. Chromium phone emulation 390×844 and desktop 1440×1000; service workers blocked. No cache/CPU/network throttling, sustained load test or percentile claim.

DCL means document-content-loaded. “Settled” additionally waits for visible main content and network idle, which deliberately includes at least 500 ms of quiet time; it is not LCP or a pure interaction latency. All values below are milliseconds.

| Viewport | Route | Cold DCL | Warm DCL range (2) | Cold settled | Warm settled range (2) |
|---|---|---:|---:|---:|---:|
| 390 | home | 289 | 69–251 | 1243 | 854–981 |
| 390 | things-to-do | 135 | 62–70 | 1004 | 736–764 |
| 390 | schedule | 289 | 70–91 | 1095 | 855–877 |
| 390 | timecards | 185 | 46–83 | 1047 | 720–753 |
| 390 | pay-statements | 122 | 52–62 | 908 | 679–680 |
| 1440 | home | 159 | 58–94 | 1090 | 773–845 |
| 1440 | things-to-do | 114 | 59–71 | 934 | 720–735 |
| 1440 | schedule | 217 | 70–104 | 974 | 764–767 |
| 1440 | timecards | 108 | 63–66 | 891 | 693–704 |
| 1440 | pay-statements | 125 | 51–51 | 894 | 728–789 |

No 22-second stall occurred. Every document returned 200, no same-origin response ≥400 was captured, and no uncaught page error occurred. The machine was shared: one-minute load during samples ranged 11.7–16.0 on 10 logical cores. This establishes observed local optimized behavior on this fixture; it neither predicts hosted Neon/network latency nor proves that prior dev stalls were caused solely by compilation. No large issued-document history was seeded.

## Receipts and closure

Evidence root: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/production-performance`.

- `report.json`: all 30 records, route/heading/settled text, timings, load, original source, fixture, errors and source/mirror/closure results. `summary.json` contains the table.
- `build.log`: final normal build including TypeScript; `start-*.log`: normal Next start for each cold route. `runner-final.log`: completed matrix and owned cluster stopped/removed.
- Ten `<width>-<route>.png` full-page captures; phone Home and desktop Timecards were visually inspected. Timecards visibly showed 46 people, 16 needing attention, 5 in progress, 25 with no time and 40 recorded hours.
- `owned-production-9Tfijj/source-manifest.json`: original input hashes and declared DB substitution. `report.json` confirms `complete`, `closed`, `sourceVerified`, `mirrorVerified` all true, failures empty. Derived `.next`/dependencies and owned PostgreSQL were removed; no owned runtime remains.
- Reproduction: from the pinned detached checkout, `NEVORA_TEST_PG_BIN=/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/pgxml/install/bin node .omo/evidence/production-performance/owned.mjs remediation`. Exact run/launcher copies retained in external `scripts/`.

Preparation failures are retained: inventory buffer limit due to the repository’s large docs inventory; missing fictional Clocker device FK; two missing tracked JSON fixtures required by the mirror’s TypeScript pass; and a post-login selector expecting an unsupported return path while the application correctly used Home. None was suppressed or attributed to product performance. The normal build required these exact archived files: `docs/handoffs/2026-11-16-backend-phase2-finance-fixtures.json` and `docs/handoffs/2026-11-16-backend-phase5-contracts/consumer-state-fixtures.json`. They were restored to the mirror and all checks rerun.

Hosted performance and authenticated hosted Employee acceptance remain separate. This is a local production-mode build, not a production deployment or permission to promote main. Parent owns the exact assembled release and hosted rehearsal gates.
