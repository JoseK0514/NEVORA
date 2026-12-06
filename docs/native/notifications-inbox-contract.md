# Native notifications inbox (Phase 0B)

Jose, December 5, 2026: "finish it, then start notifications". This is step 1 of the notifications item in
`docs/native/ios-app-roadmap.md` (0B): the inbox in the app, for Owners and Employees. Push sign-up (step 2) and
scheduled native sending (step 3) are separate and listed at the end.

## What it reuses

The inbox reads the same rows and the same guarded reads as the web:

- Owners: `readPortalNotificationList` (`src/lib/data/portal-notification-list.server.ts`), which includes Clocker
  photo alerts.
- Employees: `readEmployeeNotificationList` (`src/lib/data/employee-notification-list.server.ts`).
- Opening an item uses the same current-authority check as the web's `/app/notifications/open`
  (`state.check(intent, employee, now, 'open')`): the item must still belong to the person, be due and unexpired,
  and its source must still be visible to them. A link never grants access.

The environment is `readNotificationConfig(process.env).environment`, the one the web inbox uses.

## Read state

Owners: opening an item marks it read, the same guarded write the web's mark-read uses
(`markManagementNotificationRead`, now a wrapper around `openNotification`).

Employees: opening an item writes nothing, as on the web, where the open link only checks access and redirects. An
Employee item turns read when the person records it on the screen behind it: a receipt for the exact version they saw
(`employee_attention_receipts`), such as confirming a schedule week. So the app shows the same unread items the web
shows. Time-off and hours outcomes have a web "Mark read" (`markEmployeeOutcomeRead`) that the app will need when those
detail screens arrive; team updates have no read receipt yet on either side. Leads aren't native users.

## Routes

Both use the native bearer session (`withNativeEmployee`, `withNativeOwner`), reject cookies and query strings, and
reply private no-store JSON with `apiVersion: 1`. The legacy `/api/mobile/v1/notifications/*` registration routes stay
blocked in the first release; these live under the role prefixes, as `docs/native/ios-first-release-plan.md` planned.

### `GET /api/mobile/v1/{employee|owner}/notifications`

```json
{ "apiVersion": 1, "state": "ready", "timeZone": "America/Puerto_Rico", "complete": true, "unread": 2,
  "items": [{ "id": "…", "kind": "TIME_OFF", "type": "TIME_OFF_APPROVED", "at": "2026-12-05T14:00:00.000Z", "read": false,
              "action": "complete", "outcome": "APPROVED", "names": ["Luis Ortiz"], "count": null,
              "subject": { "kind": "requestDate", "startDate": "2026-12-15", "endDate": "2026-12-16" } }] }
```

- At most 25 items, newest first. `complete: false` means some items couldn't be read just now. `unread` counts the
  items returned that are unread.
- `kind` is the item's fixed category: `SCHEDULE`, `TIME_OFF`, `EXCHANGE`, `CALLOUT`, `AVAILABILITY`, `COMMUNICATION`,
  `PAYROLL_STATEMENT`, `SELF_TEST`, and for Owners `MANAGER_SUMMARY`, `PAYROLL_PREPARATION`, `MISSED_CLOCK_IN`,
  `CLOCKER_PHOTO`; `null` for one the app doesn't know, which it shows with a plain title. `type` is the event.
- `action` is what the item still asks of the person: `required` (confirm a week, send availability, acknowledge an
  update), `available` (a swap or cover they can answer), `complete`, `none`, or `null` when it can't be read now.
- The app writes the sentence from `kind`, `type`, `action`, `subject`, `names`, `count` and `outcome`, in English or Spanish, as the
  web does (`src/components/employee-mobile/notifications-list.tsx`). The server sends no English sentence.
- Names appear only after sign-in. Lock-screen text stays generic ("NEVORA", "Open NEVORA.").
- `{state: "unavailable"}` with 503 when the list can't be read; `denied` 403 when the account can't read it.

### `POST /api/mobile/v1/{employee|owner}/notifications` `{ "operation": "open", "id": "…" }`

Checks the item is still theirs, marks it read for Owners, and says where it leads in the app:

```json
{ "apiVersion": 1, "state": "opened", "destination": { "screen": "requests" } }
```

| Web destination | Native `screen` |
|---|---|
| `/app/schedule?week=W` | `schedule` with `week` (Employees); `none` for Owners until Phase 1 |
| `/app/requests?…`, `/app/exchange?…` | `requests` |
| `/app/availability?week=W` | `availability` with `week` (Employees) |
| `/app/inbox`, `/app` | `home` |
| anything else (team updates, pay, Clocker photos) | `none`: the person stays in the list |

`{state: "gone"}` with 404 when the item expired, was cancelled, or its source is no longer visible: the app removes
it and says so. Taps on a push use the same call with the `notificationId` from the payload.

## Later steps (not in this change)

2. **Push sign-up from the app.** The enrollment challenge today requires a browser cookie session
   (`src/lib/native-push/http.ts`); the native app has a bearer session. Needs a bearer-authenticated enroll and
   status entry, a Secure Enclave P-256 key, the APNs token, and the permission asked in context. The signed
   protocol in `native-enrollment-protocol.md` stays as it is.
3. **Scheduled native sending.** `runNativeEnvironmentWorker` has no schedule; it runs only from the CLI. Needs an
   internal route or timer and the APNs key (`NATIVE_APNS_*`), which belong to hosting (Codex) and Jose's Apple
   account.
