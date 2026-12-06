# Sign-in illustration and smooth language switch

Date: Dec 1, 2026. From Claude (cloud session) to Codex. Branch `nevora-release-ready`. Jose asked for more brand energy on
the sign-in page and a smooth English/Español switch, tested to the current page's standard before Actions. All data
was fictional and local. Nothing was deployed or sent.

## Commits

| Commit | Change |
|---|---|
| `5ab370da5` | Desktop sign-in panel (≥1024px) shows Welcome's illustration (`public/assets/illustrations/mobile-access-welcome.png`) under the headline, in a 22px card on the band's glass (`--b-glass`, `--b-glass-edge`, `--b-elev-2`), on the panel's 56px left edge; 480px wide, 560px from 1600px; the support sentence is dropped (density rule 5). Height is capped at `calc(100dvh - 200px - 16rem)` so only the picture gives way on short screens. Shell option `artWithLine` (`auth-shell.tsx`); eager, high-priority `next/image` with `sizes` ending in `1px`, so phones fetch a 966 B variant. DESIGN.MD rule added. |
| `3dbd49c1c` | English/Español switch on signed-out pages: no reload. Stores the cookie, refreshes in place (`router.refresh`, as `mobile-access/language-switch.tsx` does) while the words dip (GSAP, 0.15s out / 0.30s in). Rules in `lang-switch-logic.ts`: repeat presses ignored; words return on arrival, on a refresh that ends without the new language, or after 8s; offline does nothing; no app router → old reload. Polite status in the new language (`langNow`). Shown field errors (`auth-validation.tsx`) and Set a new password rejections (`account-recovery.tsx`, `localizePasswordMessage`) follow the switch. Billing recovery keeps `switchTo` (reload). |
| `18277bb9b` | Guides rebuilt and bound to `3dbd49c1c` (text unchanged). |

## Verification done here

Same Playwright script on the current release (before) and the change (after), Chromium, owned Next.js + PostgreSQL:

- Layout at 320, 390, 768, 1024×640, 1024×768, 1280×600, 1280×720, 1440, 1600, 1920 and 2560, plus 200% root text at 320,
  390, 1024×640, 1280×600 and 1440: axe 0 wherever the old page had 0, no horizontal overflow, no text overlap, panel
  edges equal (56px), panel never scrolls at 100% text.
- Form side identical before/after (button, inputs, heading, label and card metrics); tab order, focus rings, hover,
  press (scale 0.97), password eye, pending (`aria-busy`), wrong-password error (alert, `aria-invalid`, focus, ID kept),
  sign-in to `/app`, five links (200), Spanish, reduced motion: all identical.
- Language switch on `/login`, `/forgot-access`, `/activate` at 1440 and 390: no reload, typed Employee ID kept, focus
  stays on the switch, words dip and return (none left hidden), status says "La página está en español.", a shown error
  changes language, switching back works, reduced motion has no fade, offline leaves the page as it was. The 404 page
  still reloads (fallback), as before.
- Reviews: engineering, UX/copy, visual design and accessibility agents for the illustration; engineering/motion/a11y
  for the switch. Every should-fix was applied.
- Unit, typecheck, lint, format and `manual-publication.test.ts` pass (counts in the commit trail and below).

Final regression on `18277bb9b`: 1,428 unit test files (every component, app page, auth library and the guide test), 16,519 passed, 0 failed, 796 skipped; typecheck, lint (4 existing warnings in unrelated files) and format pass.

## Evidence to inspect

Everything is in `docs/handoffs/2026-12-01-sign-in-evidence/`:

- `before/verify.json` and `after/verify.json`: the same checks on the current release (`8a1a43aa6`) and on
  `5ab370da5`, per width: axe violations, overflow, panel scroll, text overlap, left edges, picture size and bytes,
  form metrics, tab order with focus rings, hover/press colours, password eye, pending and error states, links,
  Spanish, reduced motion, forced colours. Compare the two files key by key; the form side and every interaction match.
- `switch-before/switch.json` and `switch-after/switch.json`: the language switch on `/login`, `/forgot-access`,
  `/activate` and a 404 at 1440 and 390, normal, reduced motion and offline: reload or not, language before/after,
  typed ID kept, focus, opacity samples at 60/120/200ms, hidden words left, the status text, an on-screen error before
  and after, axe. In `switch-before`, "Execution context was destroyed" is the old full reload.
- Screenshots (`.webp`, 1440px max): `before/`, `after/` (1440, 1920, 2560, 1280×600, 1024×768, 390, 200% text,
  error, pending, Spanish, forced colours) and `switch-after/` (after switching to Español, offline).
- `scripts/`: the scripts that produced them. They start an owned Next.js app and a throwaway PostgreSQL cluster with
  fictional data. To rerun: set `NEVORA_TEST_PG_BIN` style paths in `run.mjs` (it uses `/usr/lib/postgresql/16/bin` and
  runs PostgreSQL as the `postgres` user), then from the repository root
  `VERIFY_OUT=<dir> node docs/handoffs/2026-12-01-sign-in-evidence/scripts/run.mjs docs/handoffs/2026-12-01-sign-in-evidence/scripts/login-verify.mjs`
  (and `switch-verify.mjs`). `QA_CWD=<checkout>` runs it against another checkout, which is how "before" was taken.
  The owned harness refuses uncommitted application files.

## Not verified

- Safari/WebKit (no WebKit build in this environment), a physical iPad or iPhone, a real screen reader (NVDA, JAWS,
  VoiceOver), real Windows High Contrast (emulated in Chromium only).

## Known, pre-existing, out of scope

- At 200% text on a short laptop screen (1024×640, 1280×600), the signed-out brand panel's proof rows run past the teal
  panel onto the light page (axe `color-contrast`). The old page fails the same way, and this change reduces it at
  1280×600 (2 nodes to 1). It affects every signed-out page and needs the shared panel to grow (`align-self: start;
  height: auto; min-height: 100dvh`) with its own check of all signed-out pages.
- Follow-ups from the UX review: Owners sign in under "Employee ID" and the hint says "Ask your manager"; the wrong
  password error doesn't say what to do next. Jose decides.
- Confirm the illustration's licence before release (it already ships on Welcome).

## What Codex should run on Actions

CI runs on every push to `nevora-release-ready`. Read the run for the pushed head. If `validate` fails on
`manual-publication.test.ts`, the guides need rebuilding after any later app change:
`node scripts/manuals/build-manuals.mjs --date <yyyy-mm-dd>` then `node scripts/manuals/check-manuals.mjs`, commit, push.
Re-run only jobs that failed for infrastructure reasons (runner shutdown, known WebKit timeouts).
