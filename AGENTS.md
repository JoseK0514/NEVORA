# NEVORA Repository Operating Instructions

These instructions apply to implementation work in this repository.

## Active branches

The working branches are `development`, `main`, and `claude-codex-collab-nevora`.
On November 29 Jose authorized `nevora-release-ready` for the English Owner and
Employee assembly. Preserve active worktrees. Use detached worktrees for
additional isolation. Keep retired source commits recoverable.

## Development integration

Start new release work from freshly fetched `origin/development`. Development is
the combined application line. Before another assembly, run
`npm run check:development-sources` after fetching origin. Its inventory is
`docs/handoffs/2026-10-21-development-assembly-sources.json`: reconcile changed or
new branches, verify their work, then update the recorded heads and dispositions.
The check reports drift; it never merges branches automatically. Main and
production still require Jose's explicit authorization.

## Release assembly ownership

For this assembly, Codex owns product and engineering decisions directly under
Jose’s November 29 release brief. Report observed customer behavior, source,
changes, test results and unresolved decisions. Jose approves promotion of the
exact candidate to main or production. Preserve customer data, workspace
isolation, immutable history and release controls.

## Where to look

| Change | Entry point | Verification |
| --- | --- | --- |
| Owner or Employee navigation | `src/lib/navigation.ts`, `src/components/app-shell.tsx` | Check the role’s actual destination on desktop and phone. |
| Leave and existing coverage | `src/lib/time-off-staffing/service.server.ts` | Compare the approver’s and employee’s view of the published assignment. |
| Timecard corrections and export history | `src/lib/timecards`, `src/lib/payroll-export` | Verify the period, card revision and original receipt. |
| Provider pay statements | `src/lib/payroll/access.ts` | Read the published document through its employee route. |
| Owner Rondo | `src/app/app/ai-manager/page.tsx`, `src/components/owner-advisor/advisor.tsx` | Check provider availability, request completion and the resulting record. |
| Database bootstrap | `db/migrations/order.ts`, `scripts/setup-company.mts` | Read `db/migrations/AGENTS.md` before selecting a target. |
| Local role walkthroughs | `scripts/ui-checks/README.md`, `src/test/integration` | Use a source-pinned mirror and a fresh owned database. |

## Repository map

NEVORA Workforce uses Next.js App Router, React, TypeScript and PostgreSQL. The
employee native clients share server contracts with the web app. The commerce
service and onboarding control plane have separate runtime and database boundaries.

| Directory | Ownership |
| --- | --- |
| `src/app` | Page entry points, server actions and HTTP route adapters. |
| `src/components` | Shared interface kits and role-specific workflow surfaces. |
| `src/lib` | Scheduling, attendance, time, leave, access and other shared application rules. |
| `db` | Company and control-plane migrations with separate canonical order. |
| `native` | iOS and Android clients, packaged assets and distribution contracts. |
| `services/commerce` | Billing catalog, webhook receiver, and standalone or scheduled workers. |
| `scripts`, `src/test/integration` | Source-bound builds, owned database and browser verification, and release receipts. |
| `docs` | Handoffs, specifications and dated QA evidence. Source and deployment receipts determine current behavior. |

`src/proxy.ts` owns early routing. `src/lib/first-release.ts` owns the narrowed
release profile. `src/lib/navigation.ts` builds role navigation. Follow their
consumers in the scoped guides before changing routes or feature availability.

Run pure tests with `npm test`, then typecheck, lint and the relevant owned SQL or
browser project. `.github/workflows/ci.yml` documents the release gates and emits
source-bound receipts. Before reporting a preview, verify environment and SHA
and state which checks were run on that source.

## Visual system and page assets
Read [DESIGN.MD](DESIGN.MD) before visual work. Use the defined palette, local
Inter/JetBrains Mono fonts, Phosphor icon family, and established motion.
Employee home may receive bounded responsive layout improvements; preserve real
data semantics, navigation, and workflow behavior.

For design, copy or motion work, load `.codex/skills/nevora-design-os/SKILL.md`,
the design standard shared with Claude: Apple HIG floors, Direction B tokens and
kit components, the writing standard (with `docs/design/voice.md` for product
copy), and GSAP for choreographed motion with a reduced-motion path. Whenever
Jose presents a draft, run its Impeccable audit (hierarchy, spacing,
accessibility, states) first. It ranks below DESIGN.MD and authorises no brand,
font or icon change.

Page illustrations and their generation instructions live in
[public/assets/README.md](public/assets/README.md), with provenance and prompts in
[public/assets/manifest.json](public/assets/manifest.json). Generate original
content-specific illustrations with the built-in image model, save final files
there, and update the manifest before referencing them. Keep decorative artwork
secondary, reserve image dimensions, and use correct alt text. Retain the
official NEVORA logo, wordmark, and PWA icons.
