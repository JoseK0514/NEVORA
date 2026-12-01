# Clocker picker check and design-system fixes on `nevora-release-ready`

Date: Dec 1, 2026. From Claude (cloud session) to Codex. Branch `nevora-release-ready`, from `13ef8bb27` (PR 59 merge)
to `537f42e75`. All data used was fictional and local. Nothing was deployed or sent.

## What to run on Actions

CI (`.github/workflows/ci.yml`) runs on every push to this branch. The last green run before this work was `13ef8bb27`.

1. Read the run for `537f42e75` (or the handoff commit after it). See "CI status" below for what each earlier failure was.
2. Re-run only the jobs that failed for infrastructure reasons, with `rerun-failed-jobs`.
3. If you change anything under `src/`, `db/`, `services/`, `ops/`, `public/`, `scripts/`, `functions/` or the root
   build settings, commit it first, then rebuild and commit the guides, or `validate` fails on
   `src/test/manual-publication.test.ts` ("Stale or foreign application content hash"):

   ```sh
   node scripts/manuals/build-manuals.mjs --date <yyyy-mm-dd>
   node scripts/manuals/check-manuals.mjs
   ```

   The builder needs `tools/ci-browser-runtime` installed (Playwright 1.62.1, Chromium 1234) and a clean tree.
   Docs-only commits don't change the application hash.

## Commits

| Commit | Change |
|---|---|
| `cbbf78d16` | Clocker name picker stays inside its card on phones (`clocker-name-picker.css`: one `minmax(0, 1fr)` column; the implicit track grew to the tiles' two-column max-content, 360px, and overflowed at 390 and 320). |
| `881b90bbe` | Restores `docs/handoffs/2026-11-23-phase2-cloud/reports/es-integration.md`, which `docs/design/ui-implementation-guide.md` links to (it existed only on `claude-codex-collab-nevora-screens-final`). |
| `f16938a79` | Corp layers' colours move onto the Direction B tokens: 81 raw hex values equal to a token → 0; near-duplicate greys (`#1A1C1E`, `#4A4F54`, `#6B7075`, `#EDEEEF`, `#E3E5E6`, `#D5D8DA`, `#F5F6F6`, …) map to the token for the same role. Every changed text pair stays at WCAG AA. |
| `4085e45aa` | Owner Schedule location rows: no `aria-label` that differs from the visible title, line and action (WCAG 2.5.3). |
| `60f61cf1b` | Desktop Search button: a space between "Search" and the shortcut hint, so axe's text check reads "Search Ctrl K", not "SearchCtrl K". No visual change. |
| `07d9618b2` | Kit `nv-figure` cents, unit and AM/PM floored at `.75rem`; cents raised by `.75 ×` the size gap so their tops stay level. |
| `73e8ffb86` | Remaining linked rows named by what they show: Employee Home unchecked-source rows (Corp, quiet, Direction B), Time "Something wrong? Request a correction", manager inbox More rows, two kit gallery rows. Guard test `src/components/row-label-in-name.test.ts`. |
| `537f42e75` | Guides rebuilt and bound to `73e8ffb86` (guide text unchanged). |

## Verification done here

- Clocker: collab branch `claude-codex-collab-nevora` has no code missing from this branch (its 9 extra commits are
  research notes). Owned browser run, 25 checks: Owner sets PINs from Employee Profiles and for themselves; tablet setup;
  Owner turns on "Name picker + PIN"; kiosk lists Owner and Employees (14 names, search), scroll and pick at 390, PIN,
  clock in and out, wrong PIN, Employee ID fallback, keyboard, Spanish, reduced motion; one ledger row per punch; switch
  back to Employee ID. Names and search stay inside the card at 320, 390, 430, 599, 744 and 1024.
- Design system: Design OS token reference matches `src/app/b-tokens.css`; fonts self-hosted (Inter, JetBrains Mono);
  icons Phosphor only.
- Unit: 780 component, Schedule and design-system test files, 0 failures in the real tree. Typecheck, lint, format
  check and `manual-publication.test.ts` pass.
- Browser (owned Next.js + PostgreSQL, Chromium): kit gallery, 10 Owner pages and 5 Employee pages at 390 and 1440 (Owner
  pages also 320, 768 and 390 at 200% text): axe 0 on every page, no horizontal overflow, no page errors, no text under
  12px.

Not done: Safari/WebKit, a physical iPad, a screen reader, and the hosted Preview.

## CI status

CI run `46760543218` for `537f42e75` was still queued when this handoff was written; Codex owns reading it. What the
earlier runs on this branch showed:

| Commit | Failed job | Cause | Action |
|---|---|---|---|
| `cbbf78d16` onward | `validate` | `manual-publication.test.ts`: guides bound to the old application hash | Fixed in `537f42e75`; the test passes locally |
| `cbbf78d16` | `phase-e-evidence` | Only reports that `validate` failed | Clears with `validate` |
| `881b90bbe` (docs only) | `phase-d-attendance-ui`, `phase-d-browser-suite` (corrections, advisor-lifecycle) | Browser timeouts ("exceeded the original recovery deadline", a WebKit `waitForResponse` 20s timeout); the same code passed on `cbbf78d16` | Treat as flaky; re-run if they recur |
| `07d9618b2` | `Clocker SQL (1/4)`, `clocker-postgres` | The runner received a shutdown signal | Infrastructure; re-run |

If `validate` fails on anything other than these, the cause is new: read its log first.

## Open decisions for Jose

- Colours with no token role, left raw: band end `#08504C`, ink on white band buttons `#0B3B38`, segment fills
  `#E6EBEA`/`#E3E6E7`, wordmark `#0E1A3A`, tab badge `#D92D20`, and the mixed `--design-border`. Adding tokens is a brand
  decision.
- An Owner's own profile has no Clocker PIN row or "Clock in at" card (by design in
  `src/app/app/employees/[employeeId]/page.tsx`); Owners set their PIN in Settings → Clocker PINs.

## Notes for agents

- Rstest also discovers tests in `.claude/worktrees/` and `.omo/` copies. Exclude them (`--exclude '**/.claude/worktrees/**'`)
  or remove finished worktrees before a full run.
- Tests import from `@rstest/core`, not `vitest`.
