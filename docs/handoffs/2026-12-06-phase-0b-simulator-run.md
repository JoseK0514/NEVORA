# Phase 0B Simulator run: Claude to Codex

December 6, 2026. Phase 0B is the iPhone app's account deletion, notifications, App Store plans and the 30/50 plan
limits. It stays open until the signed TestFlight checks pass on development.

## Source

- Branch `claude/ios-employee-swiftui`, worktree `.claude/worktrees/ios-employee-swiftui`. Local commits only, not
  pushed.
- Tag `phase-0b-rc1` (annotated, local) points at
  `460c14b9395c1c7775f36119b832307225956b97` ("Say that subscribing early starts billing that day"). Test and build
  Phase 0B from this tag. Phase 1 work lives on its own branch and isn't in it.
- Phase 0B commits, oldest first:

| Commit | What |
| --- | --- |
| `1481ee796` | The only Owner can delete their account from the iPhone app |
| `f205a9569` | Notifications inbox in the iPhone app |
| `7a9f5896b` | New plans sold in the iPhone app through the App Store |
| `42b62c3c6` | People can turn on notifications in the iPhone app |
| `6635cd94d` | Small and Team in the iPhone app at the web's prices |
| `6afb303c0` | Plan limits: Small up to 30, Team up to 50, trial 50 |
| `7c123f0e4` | Handoff for the 30/50 limits (`docs/handoffs/2026-12-06-plan-limits-30-50.md`) |
| `460c14b93` | Early-billing wording on the plan screen (this run) |

Deployment configuration and migration order are unchanged from the 30/50 handoff. This run adds no server change,
migration or environment variable.

## Subscribe window and early billing

Jose kept the window: during the trial, Subscribe in the app opens 7 days before the trial ends. Apple charges on the
day of purchase, so the app now says so in both places:

- Before the window: "You can subscribe from {date}, 7 days before your trial ends. Subscribing before the trial ends
  starts billing that day."
- Inside the window, above Subscribe: "Your trial ends {date}. If you subscribe now, billing starts today: Apple
  charges you today and your first month starts today. The trial days left aren't added on."
- Spanish: "Puedes suscribirte desde el {fecha}, 7 días antes de que termine tu prueba. Si te suscribes antes de que
  termine, el cobro empieza ese día." and "Tu prueba termina el {fecha}. Si te suscribes ahora, el cobro empieza hoy:
  Apple te cobra hoy y tu primer mes empieza hoy. Los días de prueba que quedan no se suman."
- After the trial ends, Subscribe is open at once and the notice doesn't show.

The web is different: Stripe Checkout during the trial sets `trial_end` to the trial's end, so the first web charge
waits for day 31. Contract: `docs/native/pricing-and-subscription-contract.md`.

## Test results (local, fictional data)

| Check | Result |
| --- | --- |
| iPhone UI, iPhone 17 Simulator (iOS 27.0 SDK), fictional stand-ins | 21 of 21 passed, 0 failed, across six suites: Owner requests 2, Team 2, Close company 3, Inbox 2, Plan 8, Push 4. Every state runs Apple's accessibility audit. |
| New plan tests | `test7TrialLastWeekSaysBillingStartsToday` (notice above Subscribe), `test8TrialLastWeekSpanishLargest` (Spanish at the largest text size); test 2 checks the early-billing sentence before the window and no notice there. |
| Password leak check over every UI log | 0 |
| Kit (`swift test`) | 111 of 111 |
| Strings lint (`tools/strings.py`) | 948 keys, 0 problems |
| Web unit suite | 18,251 passed, 1 failed (below) |
| TypeScript `tsc --noEmit` | clean |
| Commerce PostgreSQL suite | 273 of 273 |
| Onboarding PostgreSQL suites | commerce 20 of 20, people 18 of 18, native-signup 2 of 2 |

The web, TypeScript and PostgreSQL results are from `6afb303c0`; `460c14b93` changes only iPhone files and the
contract.

## Remaining failures

1. `src/test/manual-publication.test.ts` fails: the published web manuals are stale. It failed before Phase 0B and
   Phase 0B doesn't touch manuals.

## Accessibility audit flags (logged, not failing)

The UI tests log Apple's audit findings instead of failing on them. None is fixed in this run.

| Flag | Count | Where |
| --- | --- | --- |
| Contrast failed | 128 readings | Mostly dark text on white, read during the audit's text-size pass; also seen in Phase 0A. Includes the new `plan.early` notice. Needs a manual check with Accessibility Inspector. |
| Dynamic Type partly unsupported | 50 | Schedule day strip, legal links, bell count, alert text. Capped on purpose. |
| Hit area too small | several | Sign-in links and the NEVORA wordmark. They predate Phase 0B. |
| Element has no description | 1 | Owner requests, Spanish largest text, the decline note. |
| Text clipped | 1 | Sign-in Password field after a refused sign-in. |
| Potentially inaccessible text | 3 | Reported at y 0, no element named. |

## Not covered

- No VoiceOver pass.
- Nothing run against development, Stripe test mode or an Apple sandbox purchase. No signed build.
- No physical device.

## Release sequence

1. Claude built and tested Phase 0B locally with fictional data (above). Done.
2. Codex applies the migrations and configuration in `docs/handoffs/2026-12-06-plan-limits-30-50.md` to development
   and deploys, then verifies independently. Jose and Codex handle the demo accounts and the VELANI LLC Apple setup
   (App Store Connect products, notifications URL, Paid Applications agreement).
3. Claude runs the signed TestFlight checks on development from `phase-0b-rc1`: sign-in as Owner and Employee, account
   deletion, notification permission and inbox, a sandbox purchase inside the 7-day window with the early-billing
   notice, the day-31 pause and purchase, and the 31st and 51st person. Phase 0B closes when these pass.
4. Main and production wait for Jose's approval. This handoff authorizes no main merge, production change, live
   charge or new paid resource.
