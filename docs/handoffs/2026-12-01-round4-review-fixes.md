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

## Employee Profile fixes (inspection of build #1320, `13ef8bb277`)

Jose asked for every finding in `docs/product/reviews/2026-12-01-employee-profile-e2e-build-1320.md` (on
`claude-codex-collab-nevora`) to be fixed. `nevora-release-ready` (`07d9618b2`) was merged in first; four parallel
work streams were merged on top. UI, client logic, one API route change, one new public page, and **one new migration**.

| Commit | What |
|---|---|
| `bfa9afd79` | Merge `nevora-release-ready` into this branch |
| `52bdfcf4f` | Profile page: contact rows open their field, Delete in its own "Account" card, language switch keeps focus and speaks while saving, offline holds loaded details, Back focuses the row, Profile-shaped placeholder |
| `29e9cb7cd` | Merge: Calendar link and Device alerts (`claude/ef-cal`, 4 commits) |
| `014ffb5ba` | Merge: Change password, Memos, Passkeys, Delete account, policy pages (`claude/ef-frames`, 6 commits) |
| `e02c2b35a` | Merge: email confirmation and Edit contact details (`claude/ef-email`, 3 commits) |
| `2f24dc130` | Back from Edit focuses Phone/Email; 44px back link on every Employee sub-page; language switch grows with text |
| `b7aaf3925`, `f9ef60091` | Edit contact details and Change password: help and error lines wrap inside the card |
| `0fd836c0d`, `f54d4da19` | `account-recovery-proof-browser`: opens Edit from the Phone row; Calendar's Back returns to its row |

**Behaviour changes to know**
- **Email change now waits for a confirmation link** (Jose, Nov 30). Migration `0099_employee_contact_email_confirmation`
  adds `employee_contact_email_changes` (hashed single-use token, 24 h, one pending per employee, 5 links a day) and
  view/save/confirm SQL functions. `contact_email` changes only on confirm; a new address already used by another active
  employee (sign-in or contact, any case) is refused. `/api/employee/profile` gains DELETE (cancel pending); new public
  `/confirm-email` page and `/api/auth/confirm-email` (`EMAIL_CHANGE` token purpose; nothing changes until Confirm is
  pressed, so mail scanners can't confirm). Mail uses the recovery channel; with no transport an email change returns
  `email_unavailable`. **Applying 0099 to any shared or preview database needs Jose's OK.**
- Offline, Employee account reads **hold** what was loaded (read-only, within server validity) instead of clearing it
  (`employee-account-panel.tsx`, the existing `offlineListener`); stepping away still clears.
- Calendar: the 30 s background check keeps the last status and the just-created link; the link hides when the person
  leaves the page or the window.
- Change password: on a network error, 5xx or non-JSON reply the form keeps its values and checks the session with an
  empty POST to the same endpoint (rejected as `invalid` 400 before any password check or rate limit).
- Memo download failures return a 503 JSON reply instead of a raw 500. The shared date formatter now gives Spanish
  dates ("1 dic 2026"), which also changes the Owner's Spanish memo dates.

**Checks (Claude's container, Dec 1–2, 2026)**
- `tsc` and `npm run lint` pass; onboarding inventory 12/12; manifest matches.
- Full unit suite: 17,849 passed, 1 failed: `manual-publication.test.ts` (guides must be rebuilt, step below).
- Integration (Postgres, by the email stream): `clocker-account-recovery` 40/40 (confirmation, replacement, expiry,
  cancel, taken, limit, failed and international mail, conflict), `company-access-employee-profile` 14/14, passkeys +
  `employee-mobile-profile-sql` 34/34, migration order, `release1-migrations`, `fresh-company-setup`.
- Browser (owned production build, fictional data, Chromium and WebKit, 320/390/1440 and 390 at 200% text), 45 screens:
  0 px overflow, 0 axe violations (WCAG 2.2 AA), no duplicate ids. Back returns focus to all 8 Profile rows; every
  sub-page back link is 44 px. Language: focus kept after the reload, the current language doesn't reload, "Saving…"
  and the failure line are announced. Calendar link still shown after 36 s. Offline Profile keeps the loaded details
  ("Offline · updated …"). Password network error keeps the values and the session stays signed in. Contact errors
  sit under their field; Save keeps focus while busy. Help lines on Edit contact details and Change password wrap
  inside the card (re-checked after `f9ef60091`). The two "clipped" flags left (Delete's password help, the memo's
  "(TXT)") are screen-reader-only text.
- `account-recovery-proof-browser` (updated for the new Profile rows): 3/3 passed (Employee in Chromium at 1440 in English, Lead in WebKit at 390 in Spanish, plus the reset-view matrix).
- **Updated but not run** (Codex please run): `employee-mobile-calendar`, `employee-memos-browser`,
  `employee-mobile-deletion`.

**Notes for Codex**
- WebKit logs a `pageerror` on `/app/api/push/status` when leaving Device alerts quickly (existing code path in
  `device-client.ts`; no visible effect).
- With no mail transport, a save that changes both phone and email is refused whole (`email_unavailable`), and the
  duplicate-email check runs after the transport check. Worth splitting so the phone still saves.
- The language segment's visible pill is 36 px by kit design; its hit area is 44 px.
- Guides: `manual-publication.test.ts` fails until the guide publication is rebuilt (step in the release section above).

**Wording that needs Jose's OK before release** (trust, legal-adjacent or new): the recovery-email line; pending-email,
confirmation-mail and confirm-page wording; "Your session ended, so your changes weren't saved."; the accented-address
and five-links-a-day messages; the alerts turn-off confirmation; the hidden-link sentence and "Link created."; "Manage
link", "Private link"; the password failure lines and the effect line without passkeys; memo statuses ("Needs your
acknowledgement", "Acknowledged", "Declined", "Responded", "On hold"); the Delete account footer "You can't cancel this
in the app."; "Your NEVORA sign-in, not your job" on the Profile row (reuses the delete page's subtitle).

**Not done (needs a decision or new data)**: Spanish policy text (counsel); alerts on/off state on the Profile row (no
read on Profile); Sign out on Profile; profile photo, emergency contact, role (scope); passkeys line in the password
effect text per person (needs a passkey read on the page); memo action forms still disable their fieldset while
sending (shared with Owner screens).
