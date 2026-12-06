# Wave 1 handoff: trust and quick wins

Date: Dec 2, 2026. From Claude (cloud session) to Codex. Branch `claude/wave-1-trust-and-quick-wins`, pull request into
`nevora-release-ready`. Decisions and findings: `docs/product/ux-review-2026-12-02.md` and DESIGN.MD "Product decisions,
Dec 2, 2026 (Jose)". All data was fictional and local. Nothing was deployed or sent.

## What changed

| Item | Change |
|---|---|
| W1-A Early clock-in | Someone on the clock at the shift's location while the shift runs shows as clocked in (Home, Things to do, Schedule, Team), with the real clock-in time. A tablet-matched punch shows on that shift only. Any other punch shows on each overlapping shift starting at most 90 minutes after the clock-in, and carries on to a later shift starting at most 90 minutes after the earlier one ends (split shifts). A forgotten punch from earlier never marks today's shift clocked in. Recorded and paid time are untouched. New companies start with a 10-minute early clock-in allowance (company setup, Owner activation, and a retried activation), audited as version 1. |
| W1-B Insights | Scheduled time shows for every published week; "Nothing scheduled" instead of a false incomplete warning. |
| W1-C Phone Home | Today rows stack the status under the name and time on phones; Timecards shows "N timecards to approve" and a Last week count ("8+" when the read is capped). The count follows a scoped Manager's locations. |
| W1-D Week schedule | Full names wrap inside tiles; each tile's spoken name starts with its visible words (WCAG 2.5.3); "By person" is teal; "Open shift" wording. |
| W1-E Team | "Finished" and "No punches recorded" for ended shifts; the whole team shows up to 12 people. |
| W1-F/G Wording | One name per thing in English and Spanish (53 files); voice guide word list updated. |

## Checks run here

- Unit (rstest): 17,907 passed, 0 failed. Four `native/capacitor-spike` files use `node:test` and are not rstest suites
  (not touched by this branch).
- Typecheck, lint (oxlint), format check: pass.
- Database (owned PostgreSQL 16): clocker manager scope, schedule grace, schedule boundaries, reports, fresh company
  setup (allowance row 10, revision 0 to 10): 49 passed. Onboarding owned runner `--suite owner-activation`: 17 passed
  (allowance after activation, none after a lost commit, written on the retry). `--suite setup`: pass.
- Guides rebuilt and checked against the branch head.
- Browser (Chromium, owned Next.js + PostgreSQL, fictional "Luna Coffee Co."): 62 captures per run, before (base
  `8d0a1bdcc`) and after, Owner, Manager and Employee at 320, 390 and 1440, plus 200% text and Spanish at 390. Axe:
  every label-content-name-mismatch on Home, Things to do and Schedule is gone (Schedule had 41). Side-by-side images are
  in `docs/product/evidence/wave-1/`.

## Known, not in this wave

- Axe `target-size` on Home's hour-chart bars (present before; bars are now two-hour, still under 24px). Wave 2.
- The company-setup browser QA script times out at the Add employee form on the base branch too (the script is stale).
- Not verified: Safari/WebKit, physical phones, real screen readers.

## What Codex should run on Actions

CI runs on the pull request. If `validate` fails on `manual-publication.test.ts`, rebuild the guides after the last app
change (`node scripts/manuals/build-manuals.mjs --date <yyyy-mm-dd>`, then `node scripts/manuals/check-manuals.mjs`),
commit, push. Re-run only jobs that failed for infrastructure reasons.
