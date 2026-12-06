# Wave 2 handoff: Home, Schedule, People and Insights

Date: Dec 2, 2026. From Claude (cloud session) to Codex. Branch `claude/wave-2-home-schedule-people-insights`, pull
request into `nevora-release-ready`. It contains Wave 1 (`claude/wave-1-trust-and-quick-wins`), so merge Wave 1 first.
Findings and decisions: `docs/product/ux-review-2026-12-02.md`; rules as built: DESIGN.MD "As built in Wave 2 (Dec 2,
2026)". All data was fictional and local. Nothing was deployed or sent.

## What changed

| Area | Change |
|---|---|
| Home | Today leads with who is on shift now ("N of M on shift now"); people come before the hour chart; the chart uses two-hour bars whose last bar stops at closing; Things to do ends with "See N more" on phones; phone order is band, Things to do, Today, then First-week setup folded to one row. |
| Schedule | One week action per state (Build week, Publish, or nothing on a published week); "Set shifts needed" moves to the ⋯ menu; on phones, days before today fold into "Earlier this week" and the page scrolls to today; week tiles show the shift hours and "Needs N" per row. The time-zone error points to the new menu place. |
| People | Add employee suggests the next ID and lists what happens next; access steps read as rows; an employee with no PIN says "No Clocker PIN yet"; Team search keeps its text when you come back. |
| Settings | Clocker group is "Clocker, your time clock"; rows show PIN count, punch photos On/Off and the early clock-in allowance ("No early clock-in" at 0). A failed read leaves the value out. |
| Insights | Answer line "N recorded · M over/under plan through yesterday" (or the reason: not published, can't be read, nothing yet) and a "By person" list, from the report already loaded (no new read); the phone period switch uses the glass style. |
| Employee requests | Desktop hole under the request list closed. |

## Checks run here

- Unit (rstest, `--exclude '**/.claude/worktrees/**'`): all pass. The four `native/capacitor-spike` files use
  `node:test` and are not rstest suites (unchanged).
- Typecheck, lint (oxlint), format check: pass.
- Guides rebuilt and checked against the branch head.
- Browser (Chromium, owned Next.js + PostgreSQL, fictional "Luna Coffee Co."): 73 captures, Owner, Manager and Employee
  at 320, 390 and 1440, 200% text and Spanish at 390, plus Settings, Add employee and an employee page. Axe: 0 issues on
  73 of 73. Before/after images in `docs/product/evidence/wave-2/` (before is the Wave 1 head).
- Independent review: no blocking issues; the one should-fix and two nits are fixed.

## For Jose to confirm

- Add employee's last step has no filled button.
- Spanish wording: "de 3 con turno ahora", "Definir turnos necesarios", "Días anteriores", "Se necesitan N",
  "Sin ponche temprano".
- Shortcut tiles may wrap to two lines (replaces the Nov 20 one-line rule).
- Phone Schedule scrolls to today only when today's heading starts below 60% of the screen height.
- Managers scoped to some locations get no Fill the week.
- On Monday Insights says "Compared with the plan once today is over".

## Known, not in this wave

- Insights' headline recorded figure includes today while the plan comparison runs through yesterday (labelled).
- In a half-hour time zone the Home hour bars start at :30.
- The setup card may move once on first load for an Owner who has daily work.
- On desktop, column C may hide the older "Finish setting up" card (low risk).
- Need a new server read, deferred: planned column in Timecards; hiding the Breaks column and tile; "hours on the clock
  of scheduled" and "next start tomorrow"; the This week card; Employee Schedule desktop day-off fix; values for the
  Settings rows not covered above.
- Not verified: Safari/WebKit, physical phones, real screen readers.

## What Codex should run on Actions

CI runs after merge to `nevora-release-ready`. If `validate` fails on `manual-publication.test.ts`, rebuild the guides
after the last app change (`node scripts/manuals/build-manuals.mjs --date <yyyy-mm-dd>`, then
`node scripts/manuals/check-manuals.mjs`), commit, push. Re-run only jobs that failed for infrastructure reasons.
