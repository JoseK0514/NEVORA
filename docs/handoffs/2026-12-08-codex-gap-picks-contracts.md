# NEVORA gap picks for Claude

December 8, 2026. Backend contract for UI stand-ins. The source baseline is iOS NEVORA `74d29db70`. Use fictional accounts when wiring these flows. The offline Employee schedule and launch work has its own handoff.

## 1. Owner's own time changes

An active Owner making a change for their own employee record is the recorded decision maker. Use `ownChange: true` where provided to distinguish these receipts in history. Membership, business validation, version checks, and idempotency still apply. Existing requests for other people retain their review rules.

| Action | Request | Success |
| --- | --- | --- |
| Own time off on the web | Existing `POST /api/workforce/leave` with the planning command `{kind:"request",requestId,startDate,endDate,startTime,endTime,note,ptoPolicyId?}`. Omit the employee selector or supply the session's employee ID. Read it back from `GET /api/workforce/leave/mine`. | `200 {state:"saved",requestId,status:"APPROVED",ownChange:true}`. The Decided row carries reviewer, decision time, and `ownChange`. |
| Own time off on iPhone | `GET/POST /api/mobile/v1/owner/requests/own-time-off`. POST the same planning command, with the employee selected by the session. | GET uses the Employee time-off list shape with `waiting` and `decided`, plus `ownChange` on the affected rows. POST returns `200 {state:"done",id,outcome:"approved",ownChange:true}`. |
| Fix own hours | Existing iPhone `POST /api/mobile/v1/owner/timecards/fix` and web correction submission. Keep the existing operation ID and time-fix fields. | iPhone `200 {state:"done",id,requestId,revision,waitsForReview:false,ownChange:true}`. Web returns the equivalent approved correction receipt. History includes the approval and its actor. |
| Approve own timecard | Existing timecard approval endpoints. Native payload remains `{operationId,employeeId,weekStart,expectedRevision,expectedSourceHash}`. | Existing approved receipt with `ownChange:true`. The Owner's own card follows the same freshness and unresolved-time checks as other cards. |
| Close own open punch | Web `GET/POST /api/manager/timecards/{entryId}/close`, native `GET/POST /api/mobile/v1/owner/timecards/entries/{entryId}/close`. Load the context, pass its authority in `x-nevora-management-close-authority`, and submit `{operationId,timeEntryId,expectedSourceHash,closedAt,reason}`. | `200 {state:"closed",receipt}` with `ownChange:true` in the receipt for the Owner's own entry. |

For iPhone writes, use existing `invalid` (400), `denied` (403), `changed` (409), `refused` (422), and unavailable/unknown states. For an uncertain reply, retain the original request or operation ID and try it again. Show the refusal reason when supplied, including PTO overlap or balance, invalid interval, stale source, unresolved time, or finalized/payroll-approved periods. The web keeps the current status codes and envelopes. An Owner's swap still requires the other person's consent. A can't-work report and its coverage require a separate check of the existing scheduling rules.

## 2. Clocker during outages

Proposed contract for the first Development pass. Use distinct UI states for a completed local write, server recording, and Owner review.

- While online, `POST /api/clocker/{location}/offline` with `{operation:"grant"}` uses the current enrolled-device cookie and a successful online PIN verification. Return `{state:"ready",grant,subject,serverNow,expiresAt,snapshot,allowedActions,breakTypes}`. The grant is device-, location-, person-, and credential-generation scoped. For the first rollout, a person must successfully enter their PIN online on that tablet before it can recognize them offline. Existing server PIN credentials remain server-only.
- Persist the local grant and queued punches through IndexedDB. Encrypt the grant and queue before storage using a non-exportable, device-browser key. Store a keyed local PIN verifier and the persisted attempt budget. After five failures, lock offline PIN entry until the tablet reconnects and re-establishes access online. A grant expires 12 hours from issuance. Disabled or missing storage, an expired grant, and an offline lockout have separate states. No photo capture during an outage.
- Show `saved_on_tablet` only after a durable commit. Store the person reference, action, tablet timestamp and original command ID. Sync ordered commands per person. Use `POST /api/clocker/{location}/offline` with `{operation:"sync",grant,command:{commandId,action,tabletRecordedAt,elapsedSinceGrantMs,previousCommandId,expected,breakType?}}`. Use the original IDs on retry and keep the device and location binding. Retain a locally saved command until its matching server receipt is durable.
- Sync returns `200 {state:"recorded",receipt}` or `200 {state:"review_required",receipt,reason}`. The receipt identifies the command and records `tabletRecordedAt`, `receivedAt`, and `recordedOffline:true`. Review reasons include `clock_disagreement`, `late_delivery`, and `state_conflict`. An unavailable or lost response leaves the original record queued. Revoked devices, expired capture authority, and mismatched grants require assisted recovery. They do not silently discard local evidence.
- Proposed review thresholds are a clock discrepancy greater than five minutes against the last server anchor, or receipt more than four hours after capture. Use elapsed monotonic time from grant issuance while the page is still open. Send null after reload or restart. Without that clock evidence, the server sends the capture to Owner review. A conflicting command never changes hours automatically. Retain server-side audit records for at least three years pending the Puerto Rico retention decision.
- Read Owner review from GET /api/owner/clocker-recovery/offline on the web or GET /api/mobile/v1/owner/clocker-recovery/offline on iPhone. The read returns the last 100 review items with command, person, site, action, both timestamps and reason. Use x-nevora-clocker-recovery: 1 on the web. The tablet must never turn a local save or a review receipt into a claim that hours have already changed. The recorded-offline marker must survive in hours views and exports. Physical iPad Safari and installed web-app tests still need a reload and restart with connectivity off.

## 4. Open shifts on iPhone

- Owner `GET/POST /api/mobile/v1/owner/open-shifts`. GET returns `{state:"ready",locations,positions,shifts}`, including claimant name and ID on filled posts and `pendingOwnerConfirmation` where applicable. POST accepts `{kind:"post",id,locationId,positionId,date,startTime,endTime}` or `{kind:"withdraw",id}`. The ID generated by the client identifies the same posted shift across retries.
- Employee `GET/POST /api/mobile/v1/employee/open-shifts`. GET returns eligible open shifts and the person's claims awaiting Owner confirmation. POST accepts `{kind:"claim",id}`. Success `{state:"claimed",id,assignmentId,visibility}` uses `pending`, `draft`, or `published`.
- Refusals use `invalid` (400), `forbidden` (403), `unavailable` (404), `conflict`, `filled`, or `ineligible` (409), `expired` (410), and `outcome_unknown` (503). Keep the ID on retries.
- Confirmation uses the existing Owner week publish review and commit, `GET/POST /api/mobile/v1/owner/schedule/weeks/{weekStart}/publish`. This confirms the week's pending claims alongside the reviewed week changes. Reuse its version and operation ID. The canonical publish path recognizes an active Owner on iPhone as Owner publication. The error requiring Owner confirmation belongs to other publisher roles or non-publication operations, so the Owner can finish in the app.

## 6. Fill the week on iPhone

- Owner `POST /api/mobile/v1/owner/schedule/weeks/{weekStart}/generate` with `{mode:"BUILD_WEEK"|"FILL_GAPS_ONLY",scope:"ALL"|"SELECTED",locationId?}`. A selected scope requires a single location ID. The write uses the same draft-only planner as the web.
- Success `200 {state:"done",result}` includes planner status, `changed`, coverage summary, gaps by location, warnings, and setup exceptions. Reload the week's draft from the existing schedule endpoint. The publish action remains a separate user decision.
- Refusals use `invalid` (400), `denied` (403), `changed` (409), `refused` with `TARGET_NOT_DRAFT` (422), `unknown` (202), or `unavailable` (503). After an uncertain response, read the week first.

## 8. Clocker setup on iPhone

- Owner `POST /api/mobile/v1/owner/clocker-devices` accepts `{operationId,locationId,name}`. A newly registered tablet returns `200 {state:"done",device,setup:{code,expiresAt,clockerKey}}`. Use the same ticket URL construction and code input as web Clocker setup. The code expires in ten minutes and can be redeemed once.
- Repeat the same operation ID for a lost response. A changed name/site under an existing ID, a used ticket, or expiry returns `changed` (409). There are separate `invalid` (400), `denied` (403), and `unknown` (202) responses.
- Owner `GET /api/mobile/v1/owner/clocker-devices` returns `200 {apiVersion:1,state:"ready",devices}`. Each tablet includes its name, location ID and name, version, sign-in mode, lifecycle state, last-seen time, and setup expiry. The list contains no setup codes or device credentials.
- Owner `POST /api/mobile/v1/owner/clocker-devices/{deviceId}/rotate` takes exactly `{operationId,expectedVersion}` and returns the same ticket shape as create. The version comes from the current list or creation response. Repeat both fields after an uncertain response. The same operation reuses the underlying code and original expiry while usable. A stale version, conflicting operation, or unusable ticket returns `changed` (409).
- Owner Today counts active tablets and tablets with a usable pending setup code at an active location. The checklist can advance before the tablet redeems its code.

## 3. Native push

Keep the existing iPhone device challenge, status and completion payloads. Queue intents from the same current notification sources and recheck the recipient, language, and destination at dispatch. The scheduler calls `GET /api/internal/notifications/native-dispatch` with a bearer scheduler secret and receives an aggregate worker report. In the first profile, native delivery requires the explicit first-release send approval flag, the APNs sandbox credentials and the fictional-account allowlist. Successful registration gives the app no evidence of delivery. Vercel Cron runs on production deployments, so verify Development using the authenticated worker entry point or an existing Development scheduler.

## 7. Opening and closing checklists

Owner and Employee use the same staff-task envelopes over native bearer routes at `/api/mobile/v1/{owner|employee}/staff-tasks`. Use `GET /context` for the workspace time zone, authority, and management catalog, `POST /query` for date range and scope, `POST /commands` for a write, and `GET /operations/{operationId}` to reconcile an uncertain response. Detail and history are available at `GET /detail/{taskId}` and `POST /history`.

- The Owner creates an opening or closing checklist with `CREATE_TEMPLATE`, a location, an assigned person, the due time and schedule, and ordered item IDs and labels. After creation or revision, use the returned template revision with `SYNC_TEMPLATE` to materialize the next batch. Query with `view:"TEAM"` to see assignments, checked items, and completion.
- The Employee uses `GET /today` for assigned checklists at locations with their published shift on the workspace business date. If `nextTaskCursor` is present, pass its ID via `GET /today/{afterTaskId}`. The general `view:"MINE"` query reads assigned checklists across dates. Use `CHECK_ITEM` with `expectedRevision`, `itemId`, and `checked`, then use `COMPLETE` when required. Each mutation includes `operationId` and the current `authority`.
- Success and refusal bodies match the web staff-task API. Keep the original ID for `outcome_unknown`, and refresh the task for a revision conflict.

## 5. Team Updates

Use `/api/mobile/v1/{owner|employee}/updates` over native bearer auth. `GET /context`, `GET /list`, and `GET /read/{id}` return the existing read envelopes. The Owner calls `POST /preview` with an operational-update draft, then `POST /command` with `PUBLISH`, its audience fingerprint and a stable operation ID. Audience selectors are `{kind:"LOCATION",locationId}` and `{kind:"COMPANY"}`. The company-wide scope snapshots active Employees and Leads once each, and only an Owner can send to it. Use the acknowledgements from the Owner's detail read. The Employee sends `ACKNOWLEDGE` to `POST /command` with the read's revision and content hash. Use `GET /operation/{id}` for uncertain writes. No replies or chat commands. The D04 database guard and company setting still govern availability.

## 9. Renew a calendar feed without a credential in the URL

- The authenticated feed uses the stable URL `/api/calendar/schedule.ics` and an HTTP authorization header. A compatible calendar client can provide username `nevora` and the private subscription password. Never place the password in the URL, on the clipboard together with the URL, or in analytics.
- `POST /api/employee/calendar-subscriptions/authenticated` uses the web's existing calendar authority and `ISSUE` or `ROTATE` command. The equivalent iPhone endpoint is `POST /api/mobile/v1/employee/calendar/authenticated`, using native `issue` or `rotate`. Success returns the stable URL and the one-time username/password separately. Existing generation, conflict, and outcome-unknown handling applies.
- Existing URL-based subscriptions keep working until their holder rotates or revokes them. Show renewal for calendar clients that accept a separate username and password. Verify target clients before encouraging migration. Vercel's log drains include query parameters in the logged proxy path, so a query-string credential would still be exposed. [Vercel log schema](https://vercel.com/docs/drains/reference/logs)
