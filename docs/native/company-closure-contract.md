# Company closure and Owner transfer (Phase 0B)

Status: built on `claude/ios-employee-swiftui`, December 5, 2026. Decisions are Jose's, recorded in
`docs/native/ios-app-roadmap.md` under 0B. Nothing here is deployed.

## Why

Apple Guideline 5.1.1(v): an app that creates accounts must let people start deleting them in the app. An Owner who
is the only Owner was refused with `LAST_OWNER` and sent to email support. This replaces that dead end with two paths
inside the app:

1. **Make someone else Owner.** Then the person deletes their own account with the existing flow.
2. **Close the company.** Now, or at the end of the paid period.

## Who

- Only an Owner, signed in, re-entering their password (counted like sign-in).
- Closing is offered only to the **only usable Owner**, meaning nobody else is an active, activated Owner without an
  open deletion request. If another usable Owner exists, closing is refused (`other_owners`); co-owners decide
  together, and each can delete their own account.
- Making someone Owner: the target must be active, activated (no temporary password), not already an Owner, and
  without an open deletion request. It uses the web's own profile command, so every role trigger and receipt is the
  same as the web's.

## Closing now

Billing first, then the company record, so a refusal never leaves a half-closed company:

1. If the company pays through Stripe, commerce cancels the subscription at once, with no refund for unused days
   (`POST /internal/closure {mode:"now"}`, idempotent per closure). A trial or a company without billing skips this.
   If billing can't confirm, nothing changes and the Owner is told to try again.
2. One transaction:
   - saves the closure (`CLS-XXXXXXXX`, status `closed`);
   - sets `workspaces.active = false`;
   - bumps every employee's `updated_at` (fences a sign-in already in flight) and deletes every session;
   - revokes every calendar feed;
   - queues one email notice for each active employee except the Owner;
   - saves the Owner's own account deletion request (`DEL-…`, channel `ios`), handled by the existing runbook.
3. The reply carries both references. The app signs out and shows them on the sign-in screen.

Employees' records are not deleted. They follow `RETENTION_SCHEDULE`. Disposing of company data follows the manual
company-closure custody in `docs/compliance/account-deletion-runbook.md`.

## Closing at the end of the paid period

- The end is `paidThrough` when the plan is paid, or `trialEndsAt` during the trial. With neither, only "now" is
  offered.
- Billing first: commerce sets the Stripe subscription to cancel at the period end (`mode:"period_end"`), so it never
  renews. A trial has nothing to cancel.
- Then the closure is saved as `scheduled` with `closesAt`. The company works normally until then.
- **Undo** (`DELETE`): billing first (`mode:"resume"` turns renewal back on), then the closure becomes `cancelled`.
  Allowed until `closesAt`.
- **At `closesAt`**, the worker route `POST /api/internal/workspace-closure/run` (worker bearer) finalizes it with the
  same transaction as "now". Native `me` calls also finalize a due closure, so the app never keeps working past the
  date when the worker is late. Sign-in already refuses a due closure.

## Notices

- Email only. Native push needs a live session to deliver, and closing ends every session first.
- One bilingual email (English, then Puerto Rico Spanish) per employee with an email on file: the workplace closed
  its NEVORA account, talk to your employer, and support for questions about their information.
- Sent by the same worker route after the commit. Development uses the local capture, never live mail.
- Someone without an email learns it at sign-in, which answers `workspace_closed`.

## Sign-in after closing

- `checkPasswordSignIn` returns `closed` after the password matches, so the answer reveals nothing to a stranger.
- `prepareSession` refuses to issue any session while `workspaces.active` is false (passkeys included).
- Native sign-in: `403 {state:"workspace_closed"}`. Web: `/login?error=closed`.

## Native API

All replies carry `apiVersion: 1`. Wrong password is `422`, never `401`.

### `GET /api/mobile/v1/account/workspace-closure` (Owner)

```json
{ "state": "ready", "onlyOwner": true, "company": "Costa Café",
  "billing": { "source": "stripe" | "trial" | "none", "periodEnd": "2027-01-04T04:00:00.000Z" | null },
  "closure": null | { "reference": "CLS-7KQ2M9XA", "status": "scheduled", "closesAt": "…" },
  "candidates": [ { "id": "LUIS", "firstName": "Luis", "lastName": "Ortiz", "role": "MANAGER", "version": "…" } ] }
```

### `POST /api/mobile/v1/account/workspace-closure` `{operationId, mode: "now" | "period_end", password}`

| Status | Body |
|---|---|
| 200 | `{state:"closed", closure:{reference,status:"closed"}, deletion:{reference}}` |
| 200 | `{state:"scheduled", closure:{reference,status:"scheduled",closesAt}}` |
| 422 | `{state:"wrong_password"}` |
| 429 | `{state:"busy"}` |
| 409 | `{state:"refused", reason:"other_owners" \| "no_period" \| "already_scheduled"}` |
| 503 | `{state:"billing_unavailable"}`: billing didn't confirm, nothing changed |
| 202 | `{state:"unknown"}`: retry with the same `operationId` |

### `DELETE /api/mobile/v1/account/workspace-closure` `{operationId}`

`200 {state:"cancelled"}`, `409 {state:"refused", reason:"not_scheduled" | "too_late"}`, `503 billing_unavailable`.

### `POST /api/mobile/v1/owner/team/{id}/owner` `{operationId, expectedVersion, password}`

`200 {state:"done"}`, `422 wrong_password`, `429 busy`, `409 {state:"changed"}`,
`400 {state:"invalid", reason:"self" | "not_eligible"}`, `202 unknown`.

## Commerce (`services/commerce`)

`POST /internal/closure {operationId, mode: "now" | "period_end" | "resume"}`, with the installation header and
secret like `/internal/access`. Stripe calls use the operation as the idempotency key.

- `now`: `subscriptions.cancel` with `prorate: false` and `invoice_now: false`.
- `period_end` / `resume`: `cancel_at_period_end` true or false.
- No subscription: `{state:"none"}`. Already cancelled: `{state:"done"}`.

**Deployment dependency (Codex, hosting):** the commerce service must be deployed with this route before closing a
paying company works. Until then a paying company gets `billing_unavailable`, and nothing changes. A trial or a
company without billing can close. The worker route also needs a schedule (see the existing
`ops/workforce/systemd/*.timer.example`). Isolated hosting's control-plane registry isn't changed here; marking a
closed company's registry entry is an operator step.
