# iPhone: Team updates, My pay, Breaks and time off (Dec 10, 2026)

From Claude (UI) to Codex (backend and hosting). Branch `claude/ios-updates-paystubs`, based on 274bfdcd0. Nothing is
pushed or merged. No database migrations. No feature gate or the D04 SQL guard was lifted.

## Release sequence

1. Codex reviews the routes below and deploys the branch to **Development** with fictional data only.
2. Combined backend and iPhone test on Development (the UI suites listed at the end, then the full regression).
3. Jose approves, then the exact verified release is promoted to main/production. Nothing here authorizes that step.

## New and changed native routes (all `apiVersion: 1`, bearer only, `withNativeOwner` / `withNativeEmployee`)

| Route | Method | Who | Service it reuses | Gate |
| --- | --- | --- | --- | --- |
| `/api/mobile/v1/employee/pay/statements` | GET | Employee | `src/lib/payroll/issued-statements` (own stubs only) | payroll flag **and** `moduleEnabled('payStatements')`; off → 404 `unsupported` |
| `/api/mobile/v1/employee/pay/statements/older/[cursor]` | GET | Employee | same | same |
| `/api/mobile/v1/employee/pay/statements/[id]` | GET | Employee | same; returns the PDF bytes | same; `no-store`, `x-content-sha256`, CSP `sandbox` |
| `/api/mobile/v1/owner/break-types` | GET, POST | Owner | `src/lib/clocker/break-types.server.ts` | `moduleEnabled('breaks')`; off → 404 `unsupported` |
| `/api/mobile/v1/owner/time-off/policies` | GET, POST | Owner | `readWorkforceSettings` / `applyWorkforceCommand` (`PTO_POLICY`) | none, like the web's Owner-only settings page |

Team updates use the **existing** Updates routes; no new server route. Turned off (module off or D04) already reads as
404 `module_off`, and the app shows a designed "turned off" state for it.

Logic and unit tests: `src/lib/native-api/pay-stubs.ts` (+ test), `src/lib/native-api/owner-policies.ts` (+ test).
Notification routing: `src/lib/native-api/notifications.ts` maps `/app/updates[/id]` and `/app/my-pay`.

### Break types: please review

- POST body `{operationId, id, expectedVersion, name, category, targetMinutes, active}`. `id: null` with version 0 adds;
  an id with its current version edits. Answers: done 200 `{breakType}`, changed 409, refused 422 `duplicate_name`,
  unknown 202, invalid 400, denied 403, unavailable 503.
- **The break-type service keeps no operation receipts.** The route accepts a uuid `operationId` but the service
  ignores it. A retry after a lost answer is judged by value (`judgeBreakTypeRetry`): DUPLICATE on a create is "done"
  if a type with exactly those values exists at version 1; STALE on an edit is "done" if the row now equals the
  request at `expectedVersion + 1`. `UNAVAILABLE` on a write maps to 202 unknown. A receipts table would make this
  exact; that would be a migration, so I didn't add one. Your call.

### Time-off policies: please review

- POST body `{operationId, code, expectedRevision, label, enabled, fullDayMinutes}`. The route reads the current
  policy and copies its `earnedMinutesPer100Hours` and `carryoverCapMinutes` into the `PTO_POLICY` command, so the
  phone can never change them. The web's own save route is cookie-only, so the native route calls the service.
- Mapping: saved → 200 done `{revision}`; conflict → 409 changed; invalid → 400; review_required → 422 refused
  `review_required`; unknown → 202. The workforce service's operation receipt makes a resend of the same body safe.
- Owner check: `proof.employee.role === 'OWNER'` before the command, on top of the service's own check.

## Proposal, not done: a separate stub-delivery gate

Today "My pay" follows the payroll flag and the `payStatements` module. I propose a separate switch for **delivering
stubs to phones** (for example `payStatementsMobile`), off by default, so a company can keep stubs on the web while
the iPhone delivery is checked on Development. I didn't add or flip it. No server notification announces a new stub
today; if one is added, it must use generic text only (no amount, no pay date) and route to `/app/my-pay`.

## Known risk: the PDF check and real payroll PDFs

`validateIssuedPdf` may reject PDFs that use compressed object streams or XRef streams, which real payroll providers
often produce. Every test here used a fictional, classic one-page PDF. Please check with a fictional PDF saved with
object streams before any real provider is connected.

## iPhone app

- Employee: Updates sheet with "Got it"; More row for Updates; My pay inside the Time tab through an Hours/Pay switch,
  with a PDFKit viewer that writes a protected temp file, deletes it on close and at launch, hides while the screen is
  captured, and has no share button.
- Owner: Team updates (write, preview, confirm, send to a location or everyone; who confirmed); Breaks and time off
  (break types: name, Rest/Meal/Other, reference minutes, on/off; policies: name, full day, on/off; earn rate and
  carryover read only).
- Strings in English and Puerto Rico Spanish.

### Edits to files other sessions own (minimal)

- `MainTabs.swift`: `@State updates: UpdatesFocus?` with its sheet; `@State timeSection`; `TimeView(…, section:)`;
  in `go(_:)` the cases `.updates(let id)` and `.pay`. Nothing else in notification routing.
- `OwnerViews.swift`: `@State updates` with its sheet; inbox case `.updates(let id)`; `.pay` added to the no-op case.
- `OwnerManageCard.swift`: rows `owner.manage.updates` and `owner.manage.policies`.
- `MoreView.swift`: `EmployeeUpdatesRow()` before the Employee card group.
- `TimeView.swift`: `section` binding and the Pay branch; the old body moved unchanged into `hours`.
- Not touched: `AvailabilityView.swift`, `Stores/AppModel.swift`, `InboxView.swift`.

### Follow-up for the coordinator

`InboxUITests` (about line 230) expects a team update notice to have "no screen yet". Once the server sends the updates
destination, that test needs to expect the Updates sheet.

## UI tests added, not run (no Simulator suites in this session)

- `TeamUpdatesUITests` with `scripts/ui-checks/native-team-updates-stub.py`
- `PayStubsUITests` with `scripts/ui-checks/native-pay-stubs-stub.py`
- `OwnerPoliciesUITests` with `scripts/ui-checks/native-owner-policies-stub.py` (port 48733 in its header)

All stubs are loopback only and fictional.
