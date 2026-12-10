# Checklists: screens done, and what's left (December 8, 2026)

Status: items 1–8 are implemented and integrated. Item 9’s reminder delivery and hosted acceptance are tracked in the [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release).

Contract followed: "Opening and closing checklists" (section 7 of docs/handoffs/2026-12-08-codex-gap-picks-contracts.md),
over the staff-task API: /api/mobile/v1/owner/staff-tasks/{context,query,commands} and
/api/mobile/v1/employee/staff-tasks/{today,query,commands}, with operation lookups for answers that went missing.

## What Claude built (UI only, fictional data only)

iPhone (branch ios-nevora, this commit):

- Owner, More, Checklists: a day pager (today, back and forward up to 30 days), grouped by place. Each checklist shows
  who it's for, its due time, its items, and one state: to do, in progress, done (with who and when), skipped, or late.
  Late means past its due time and not done; a skipped one is never late.
- Owner actions: Skip and Reopen (each asks first), Stop a checklist (asks first, says past days stay), and "Add the
  next days" when a checklist has run out of written days.
- New checklist: starters (Opening, Closing), name, place, person (only people at that place), repeat (once, every
  day, or on chosen weekdays), start date, due time, up to 30 items (add, reorder, remove), and a note. Errors show
  after the first try, next to each field. One operation ID per save, so a retry after a lost answer never makes two.
- Owner Home: a "late" line when a checklist for today is past its due time.
- Employee, Home: today's checklists for their shift. They tick each item (with an optional note per item)
  and "Mark as done" unlocks once every item is ticked. Done reads "The owner sees it's done."; a skipped one says the
  owner skipped it.
- Every answer has its own plain line: changed by someone else (the screen reloads), not allowed, offline, and "we
  couldn't confirm it" when the answer went missing and the lookup didn't settle it.
- English and Puerto Rico Spanish for every new line.

Web (branch claude/clocker-offline-web, commit f3957b28d, local only, not pushed; Jose decides when web branches move):

- /app/checklists for Owners and Managers (the same day view, actions and editor as the iPhone) and for Employees
  (today's list, items as checkboxes, a note per item, Mark as done).
- More: a Checklists row in "Your work" for Employees and in "Work" for Owners and Managers; the Employee account page
  has the same row.
- Fixed two invalid `font:` declarations in own-time-off.css. src/components/notification-preview.module.css has the
  same invalid shorthand; it isn't part of this work and was left alone.

Checks run: Kit tests (319 pass), the app build, iPhone UI tests for the Owner (English, and Spanish at the largest
text size, every state including offline, refused and empty) and the Employee (English, and Spanish at the largest
text size) against a fictional stub, all with zero accessibility audit issues; regression UI tests for Home, Owner
Home and Time. Web: checklists, More and Employee account tests, tsc and oxlint clean, and the pages in a browser at
320, 390, 768 (Spanish) and 1440 widths with keyboard focus, the Skip confirm (focus and Escape), a refused answer, the
editor's errors and reordering, and the failed and empty states. Not run: VoiceOver or another screen reader by hand,
and the real server (no combined build yet).

## For Codex (server and data)

1. Resolved locally (see Codex implementation below). Original request: Stopping (ARCHIVE) or changing (REVISE) a checklist leaves up to 30 already-written future days in place. Please
   cancel or rewrite future days that haven't started, so the Employee doesn't see a stopped checklist tomorrow.
2. Resolved locally (see Codex implementation below). Original request: Written days run out: nothing adds the next days on its own. The screens offer "Add the next days" (SYNC), but a
   scheduled top-up on the server would keep lists from going missing.
3. Resolved locally (see Codex implementation below). Original request: Operation answers carry validForMs (15 seconds). The app doesn't enforce it; please confirm the server refuses a
   stale authority, so the app's "changed by someone else" line covers it.
4. Resolved locally (see Codex implementation below). Original request: Reminders are null in every answer. A "checklist due soon" or "late" push waits on the APNs key (item 9).
5. Resolved locally (see Codex implementation below). Original request: Editing an existing checklist isn't built in the screens: the Owner stops it and makes a new one. If REVISE should
   be offered, please confirm which fields it may change and what happens to today's copy.
6. Resolved locally (see Codex implementation below). Original request: The web has no Employee "today" route; the web page reads the staff-task service on the server instead. Fine for
   now; flag it if that service's rules differ from /employee/staff-tasks/today.

## Integrated UI

7. Done (web commit 881329cd6 on claude/clocker-offline-web, local only): offline, any link that would open another
   NEVORA page (sidebar, tab bar, breadcrumbs, rows, menus, week arrows) and the finder stay on the page, and the
   shell's offline line says to reconnect and open it again. No service worker needed. Checked in a browser at 1440 and
   phone width with the browser's offline flag (tap, click, keyboard Enter, finder, hash link, back online). Not
   covered: a connection that's down while the browser still reports online; that still falls to the browser's page
   unless device alerts registered the service worker.
8. Owner Home shows claims waiting for confirmation and opens the claim board. See the [Open shifts handoff](2026-12-08-open-shifts-ui-and-gaps.md).

## Combined follow-up

9. The reminder source, Inbox, worker, and web and iPhone screens are assembled. Live top-up and delivery require the dedicated Development worker schedule. Real iPhone delivery requires APNs Sandbox credentials. See the [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release).

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.


## Codex implementation — December 8, 2026

This feature checkout merges native source `ed6747b08` over `0b8ca1088` and applies web source
`f3957b28d`. The two Clocker handoffs retain the Codex version. Baseline merge `a7ef91272` and
web cherry-pick `00ec4288e` are separate from the feature commit.

1. Migration `0112_staff_task_continuation.sql` revises or cancels **untouched future** copies.
   Today, earlier dates, checked/completed days, and any day with a person-written event retain their
   original snapshot. Cancelled future copies remain in the audit ledger but leave day/Today lists.
   Revisions record before/after snapshots. Existing occurrence IDs and the template/date unique key
   prevent duplicate days. Superseded copies cannot be reopened as hidden work.
2. The existing notification worker's `reminders` invocation now runs bounded checklist continuation
   before the delivery-enable check. It scans at most ten eligible templates and materializes at most
   31 days per template, using the company's date/time zone. No employee session is invented. The
   canonical worker grants add only reads, instance/event inserts, and template next-date/revision
   updates. The historical recorded 20-hex NOLOGIN worker stays inactive with no added grants;
   only canonical 24-hex worker names receive grants. Single-company scheduling uses the existing
   APP transport and privileges. This commit does **not** activate a scheduler or deploy a worker.
3. `validForMs` is an observation freshness budget, not a timed bearer permission. Command admission
   rechecks current session expiry, current role, workspace, eligible locations, management scope,
   and expected subject revision under the established locks. An unchanged live authority remains
   valid after 15 seconds. A revoked authority or changed revision cannot commit. The suite includes
   expiry, logout, role/eligibility loss, and a scope-revocation race while the actual write lock waits.
4. Due-soon and late intents use the existing durable notification outbox and provider workers.
   Their keys include task, reminder generation, recipient and phase. Delivery/open rechecks live
   incomplete status, eligibility, published effective shift, acknowledgement and expiry. Payloads
   contain no checklist text or names. Completion/reassignment/revision revokes the old source.
   Employee inbox reads include the source in their finite, coherent read manifest. The native action
   opens Home, where Today's checklists are displayed. Real APNs acceptance remains a release task.
5. Web and iPhone owners can edit the existing title, description, location, eligible assignee,
   checklist, recurrence/start/due-time and reminder lead. The existing end date is preserved.
   Changes apply from tomorrow to untouched copies. Both writers preserve a command ID after an
   uncertain result. A revision conflict refreshes the list and closes the stale editor for review.
   New lists default to a 60-minute advance reminder, with 15/30/60 minutes or no advance reminder
   available. A late reminder remains separate.
6. Web Employee `/app/checklists` and native Employee `/staff-tasks/today` both invoke
   `listTodayStaffTasks`. The shared service scopes to the assignee and effective published shifts,
   excludes held edits and released callouts, and now excludes superseded future copies.

Evidence is recorded in `.omo/evidence/checklists/receipt.md` in the checklist feature worktree.
It distinguishes owned SQL, component-browser/stub, Swift Kit, and remaining combined release checks.
The source above is not a claim of deployment or real-device/APNs acceptance. Development is the
combined acceptance line. Parent release assembly owns the exact-source typecheck, iPhone app build,
combined hosted verification, and APNs provisioning. Main/production promotion still needs Jose's approval.
