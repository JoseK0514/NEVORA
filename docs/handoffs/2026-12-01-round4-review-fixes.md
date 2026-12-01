# Round 4 review fixes: handoff to Codex (Dec 1, 2026)

From Claude's review of preview `nevora-anaosrldt` (branch `codex/nevora-round-4-fixes` at `ae3130486`). Jose asked for
these fixes, then for Codex to run CI and merge once everything passes.

## Where the code is

| | |
|---|---|
| Branch | `claude/eager-meitner-wioy6k` |
| Fix commit | `d808c926b` "Round 4 review fixes: whole Today chart on desktop, swipe edges on phones; …" |
| Base | `ae3130486` (current head of `codex/nevora-round-4-fixes`; fast-forward) |
| This note | `03e179704`, updated in the last commit (docs only) |
| Owner Profile micro-interactions | `9ba90f461` (Jose asked for a full inspection, then all fixes) |
| Merge of `nevora-release-ready` (`13ef8bb27`) | `c3827e81a`: two conflicts resolved, see below; the branch now merges into `nevora-release-ready` with no conflicts |
| Owner Profile waiting states | `b24780aa9` (Jose asked for a waiting-state inspection, then all fixes) |
| Into `nevora-release-ready` | merges cleanly (release-ready is merged in at `c3827e81a`) |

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

## Owner Profile micro-interactions (`9ba90f461`, 11 files)

A full browser inspection of the Owner Profile (hover, press, focus, keyboard order, every switch and disclosure,
Edit, Change password, failure, offline and reduced motion; desktop Chromium and phone WebKit with touch) found these;
all are fixed and re-checked in the browser.

| Finding | Fix | File |
|---|---|---|
| Notification switch rows 128px tall (146px phone), switch below the title, "Saving…" floating mid-row, "Not saved. Try again." one word per line in grey | The detail/Saving/error cell is a grid again (an unlayered kit rule, `:is(#q-root, html) .q-rt i { display: block }`, outranked it); the error has its icon and the error colour. Rows are 64px | `manager-profile-upscale.css`, `manager-profile-live.tsx` |
| Phone field: middle edits scrambled digits; Backspace over a separator removed the last digit | Caret kept after the same digit (`phoneEdit`, `phoneCaret`); separator deletes remove the digit beside the caret | `team/phone.ts`, `team/team-forms.tsx`, `phone-field.test.tsx` (5 new tests) |
| First keystroke in the phone field lost (and select-all replace of an old 7-digit number) | The sheet's unsaved-changes check runs after the input event; inside it, the first `setChanged` re-rendered before React's handler and restored the old value. Shared by Edit employee too | `employee-core-profile-form.tsx` |
| Language: focus dropped to the page while saving; no saving text | `aria-disabled` instead of `disabled`; hint says "Saving…" / "Guardando…"; failure in the error colour | `manager-language-row.tsx`, `employee-mobile/profile-copy.ts` |
| Back from Edit landed at the top of the page | Rows and Edit have ids; Cancel, Done and Open profile return to `/app/profile#row`, and the row marks the address before leaving so Back does too (Profile's existing hash effect focuses it) | `manager-profile-live.tsx`, `manager-profile.tsx`, `profile/edit/page.tsx`, `employee-core-profile-form.tsx` |
| Hover: disclosure rows underlined their title, other rows tinted; Español underlined | Disclosures tint like rows; no underlines | `manager-profile-upscale.css` |
| Change password button didn't report busy | `aria-busy` while it works | `profile/password/password-change-form.tsx` |
| Offline note in Notifications 20px further in than the rows | Starts on the rows' edge | `manager-profile-upscale.css`, `manager-profile-live.tsx` |

Checks for this commit: `tsc` and `oxlint` pass; unit tests for manager-profile, team, password, employee-mobile,
profile and the core profile form: 376 + 50 passed, 0 failed. Browser (owned production build, fictional data): rows
64px desktop and phone; Saving under the title; error one line, `rgb(180, 35, 24)`, icon, focus kept; language focus
stays on Español while saving and after a failure; hover tints match; focus returns to the Phone, Email or Edit row
after Cancel, Back and Save; phone field: select-all replace, middle replace, separator Backspace and middle insert
all correct; retry, password busy and mismatch, Edit save and discard guard unchanged. Rams quick_review (via rules):
9 flags, all false positives on excerpts (labels and names exist, the double submit is guarded, a toggle pair needs
no arrow keys).

**Merge with `nevora-release-ready` (`c3827e81a`).** Release-ready changed the same language lines (PR #59): the save
now confirms a lost reply with a GET before failing, a press always calls `pick`, and the failure says "We couldn’t
confirm the language change. Try again." The merge keeps all of that, release-ready's wording included, and adds the
Profile fixes (`aria-disabled` while busy, "Saving…" hint, error colour). Re-checked on the merged build: PUT then GET,
then the failure in `rgb(180, 35, 24)` with focus on Español; every other check above unchanged. After the merge:
`tsc` passes, 352 unit tests pass (language, profile, team, password, employee-mobile, core profile form),
`scripts/onboarding-inventory.check.mjs` 12/12, `scripts/onboarding-manifest.mjs` passes.

Not changed: the Employee Profile's language control shares the hook and has the same `disabled` focus drop; worth
the same one-line fix in its own change.

## Owner Profile waiting states (`b24780aa9`)

Inspected with the server slowed (page data held 3–4 s, first load on a throttled connection), as the Owner, phone and
desktop. Found and fixed:

| Finding | Fix | Files |
|---|---|---|
| Profile → Edit (Edit, Phone, Email), More (back), Privacy/Terms and the desktop account menu's "Your profile" showed nothing for the whole wait | `NavigationLink` gains opt-in `waits`: the link keeps its pressed tint (Back and Edit dim), sets `aria-busy`, and lights the shell's existing progress bar (`.c-nav-pending` → `.c-progress`) until the page arrives. Turned on only for those links (`QuietNav back.waits`, `QuietRow waits`, `CorpBackLink waits`) | `navigation-link.tsx`, `quiet/quiet.tsx`, `corp/corp-client.tsx`, `legal/account-privacy-links.tsx`, `app-shell.tsx`, `manager-profile*.tsx`, `b-motion.css` |
| Edit had no placeholder; Change password borrowed Profile's ("Loading profile…") | `profile/edit/loading.tsx` and `profile/password/loading.tsx`, with `profile-edit` and `password` shapes (Owner and Employee) and Spanish loading lines | `corp/corp-client.tsx`, `shell-copy.ts` |
| Offline, pressing Edit fell through to the browser's blank offline page, which stayed after reconnecting | A `waits` link pressed offline stays on the page and sends `nv:offline-link`; the shell's offline line says "You’re offline. That page opens when you’re back online." for 5 s (EN/ES) | `navigation-link.tsx`, `app-shell.tsx`, `shell-copy.ts` |
| Phone: Profile's placeholder showed the shell header, then the page replaced it with Profile's band | In `@layer nv-b`, the Profile, Edit and Change password placeholders hide the header (a B rule showed it for any band) | `owner-b-shell.css` |
| Edit: Cancel could leave mid-save | Cancel is an `aria-disabled` button while the save is on its way (the save gives up after 20 s). Change password's Cancel stays: its request has no time limit | `employee-core-profile-form.tsx`, `team-forms.css` |

Checks: `tsc`, `oxlint` pass; full unit suite 17,785 passed, 2 failed before fixes: `legal-pages.test.tsx` (its
`next/link` mock lacked `useLinkStatus`; mock updated, 32/32 pass) and `manual-publication.test.ts` (see below);
touched areas after the last change 244/244. Browser re-run: every move shows its pressed look at once and the
progress bar from 0.5 s; Change password and Edit placeholders in place; offline press stays on Profile with the
line; Profile's placeholder no longer shows the header on a phone. Rams quick_review: 6 flags, 3 fixed (`aria-busy`
on the waiting link, a focusable `aria-disabled` Cancel, Change password's Cancel left available), 3 not applicable.

**Guide publication must be rebuilt.** `src/test/manual-publication.test.ts` pins `docs/guides/web/publication` to the
whole application's content hash, so it fails on this branch since `d808c926b` (release-ready passes). The build needs
the pinned Playwright 1.62.1 (`tools/ci-browser-runtime`); this container has 1.63.0, so Claude didn't rebuild it.
No guide wording changed. Rebuild once the branch is in place (step 3 below).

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
git merge --ff-only origin/claude/eager-meitner-wioy6k     # ae3130486 -> fixes, release-ready merge, waiting states, this note
node scripts/manuals/build-manuals.mjs --date 2026-12-01      # rebuild the guide publication for the new source
git add docs/guides/web/publication && git commit -m "Rebuild guide publication"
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
