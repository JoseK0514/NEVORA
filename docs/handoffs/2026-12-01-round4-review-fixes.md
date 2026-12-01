# Round 4 review fixes: handoff to Codex (Dec 1, 2026)

From Claude's review of preview `nevora-anaosrldt` (branch `codex/nevora-round-4-fixes` at `ae3130486`). Jose asked for
these fixes, then for Codex to run CI and merge once everything passes.

## Where the code is

| | |
|---|---|
| Branch | `claude/eager-meitner-wioy6k` |
| Fix commit | `d808c926b` "Round 4 review fixes: whole Today chart on desktop, swipe edges on phones; …" |
| Base | `ae3130486` (current head of `codex/nevora-round-4-fixes`; fast-forward) |
| This note | the commit after `d808c926b` (docs only) |
| Into `nevora-release-ready` | merges cleanly (checked with `git merge-tree` against `13ef8bb27`) |

UI and CSS only: no server, data contract, migration, payroll, tax, legal, billing or privacy wording change.

## What changed (8 files, +37 −6)

| Finding from the review | Fix | File |
|---|---|---|
| Owner Home "Today" chart cropped at the right, even on desktop | With a mouse or trackpad (`pointer: fine`) the whole day fits the card: bars drop their 44px minimum. On touch screens bars keep 44px; the strip snaps to whole bars and fades at both ends over the card inset | `src/components/owner-b/staffing-inspection.css` |
| The current hour wasn't announced | The hour button's name adds "Now" | `src/components/owner-b/home-b.tsx` |
| Chart hour labels stayed 12px at larger text sizes | `0.75rem` / `1rem` | `src/app/app/owner-b-home.css` |
| Owner Profile (phone): the Email row's arrow fell to a third line | Two-column grid: label and value on the left, arrow at the right, centred on both | `src/app/app/owner-b-settings.css` |
| Owner Profile language switch: 36px pills, pixel-sized text | Hit area covers the 44px track; hint and pills in rem, track grows with text | `src/components/manager-profile/manager-profile-upscale.css` |
| Employee Time: "View timecard with approved corrections" link only line-tall | `eb-tap-link`: block padding gives a 44px touch area without moving text | `src/components/employee-b/time-b.tsx`, `time.css` |
| Employee Home before the first punch: "0 min of 59.5 h" | "0 h of 59.5 h" | `src/components/employee-b/home-b.tsx` |

## Checks run (Claude's container, Dec 1, 2026)

- `npx tsc --noEmit -p .`: pass.
- `npm run -s lint`: pass (warnings only, none in changed files).
- Unit tests (`vitest.unit.config.mts`, employee-b, owner-b, manager-profile, `src/app`, `src/lib`): 12,831 passed,
  1 failed under load: `src/lib/operations/managed-runtime.test.ts` "runs the actual canonical CLI with a closed
  payroll gate…". Rerun alone: 12 of 12 passed. Unrelated to this change (no file in `src/lib/operations` touched);
  likely timing while a browser build ran beside it.
- Browser, owned production build (`createOwnedNextApp`, throwaway Postgres, fictional seed: QAOWNER, RV-ANA, RV-LUIS,
  RV-SOFIA, RV-JAMES). 26 screens: WebKit 390 and 320, Chromium 1440, plus 200% text at 390, for Owner `/app`,
  `/app/profile`, `/app/profile/edit`, `/app/settings`, `/app/more`, `/app/settings/features` and Employee `/app`,
  `/app/profile`, `/app/more`, `/app/schedule`, `/app/my-time`.
  - No sideways page overflow at 100% or 200%; no page or console errors.
  - Desktop chart: `scrollWidth == clientWidth` (whole day visible).
  - Email arrow beside the value at 390, 320 and 200%.
  - Language switch: points at the track's top and bottom edge both hit the button; track 44px.
  - Employee Home shows "0 h of 59.5 h"; the timecard link is no longer under 44px.
- Touch: Chromium 390 with `hasTouch`, `isMobile` and a coarse pointer (`--blink-settings=primaryPointerType=2…`):
  `pointer: coarse` matched, `scroll-snap-type: x`, mask applied, strip scrolls, bars land on whole positions.
- Rams quick_review (via rules) on the changed code: 6 flags. 2 false positives (the language pills sit side by side,
  so a vertical-only hit area doesn't overlap; the link text is descriptive), 2 on lines not changed here (10px row
  padding; Figures returning nothing when there's no data), 1 declined (`touch-action: pan-x` would trap vertical page
  scrolling on the chart), 1 real but older than this change (below).

The browser probe was a local-only commit and is not on this branch.

## Not covered

- Real iPhone Safari and a screen reader (none in the container). Jose's device check is still needed.
- Reduced motion: nothing animated was added.
- Follow-up (existing behaviour, not changed here): the Today chart is up to 24 tab stops for keyboard users. A
  roving tabindex (one stop, arrow keys between hours) would fix it; worth its own small change.

## For Codex: run CI, then merge

CI (`.github/workflows/ci.yml`) runs on push to `development`, `main`, `claude-codex-collab-nevora` and
`nevora-release-ready`, and on pull requests into `development`, `main`, `phase-c/**` and `release/**`. A push to
`codex/nevora-round-4-fixes` alone doesn't start it.

```bash
git fetch origin claude/eager-meitner-wioy6k codex/nevora-round-4-fixes nevora-release-ready
git switch codex/nevora-round-4-fixes
git merge --ff-only origin/claude/eager-meitner-wioy6k     # ae3130486 -> fix commit + this note
npm ci && npm run typecheck && npm run lint && npm test     # same steps as CI's validate job
git push origin codex/nevora-round-4-fixes
# Open the PR codex/nevora-round-4-fixes -> nevora-release-ready as for #58/#59. Merge when CI is green;
# the push to nevora-release-ready then runs the full CI, including the source-bound production build.
```

Development and main stay behind Jose's explicit go. No production deploy from this change.

## Decisions waiting for Jose (not in this change)

Owner Home options, with a recommendation each: https://claude.ai/artifact/KkNtPcniZLfQSwa9kgnFff
1. Desktop space under Today: A "This week" card (recommended) / B move First-week setup under Today / C leave.
2. Hero figures: A Working now + Open shifts (recommended) / B Open shifts + Next payday / C Open shifts only.
3. Phone order: A To-dos, Today, shortcuts, setup (recommended) / B To-dos, Today, setup, shortcuts / C as now.
