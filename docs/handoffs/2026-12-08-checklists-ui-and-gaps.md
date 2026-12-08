# Checklists: screens done, and what's left (December 8, 2026)

Status: open. Items 1 to 6 are for Codex, items 7 and 8 are done (8 on the iPhone), and item 9 waits on Jose. Codex: update this
line and each item when done.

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

1. Stopping (ARCHIVE) or changing (REVISE) a checklist leaves up to 30 already-written future days in place. Please
   cancel or rewrite future days that haven't started, so the Employee doesn't see a stopped checklist tomorrow.
2. Written days run out: nothing adds the next days on its own. The screens offer "Add the next days" (SYNC), but a
   scheduled top-up on the server would keep lists from going missing.
3. Operation answers carry validForMs (15 seconds). The app doesn't enforce it; please confirm the server refuses a
   stale authority, so the app's "changed by someone else" line covers it.
4. Reminders are null in every answer. A "checklist due soon" or "late" push waits on the APNs key (item 9).
5. Editing an existing checklist isn't built in the screens: the Owner stops it and makes a new one. If REVISE should
   be offered, please confirm which fields it may change and what happens to today's copy.
6. The web has no Employee "today" route; the web page reads the staff-task service on the server instead. Fine for
   now; flag it if that service's rules differ from /employee/staff-tasks/today.

## Next for Claude (UI)

7. Done (web commit 881329cd6 on claude/clocker-offline-web, local only): offline, any link that would open another
   NEVORA page (sidebar, tab bar, breadcrumbs, rows, menus, week arrows) and the finder stay on the page, and the
   shell's offline line says to reconnect and open it again. No service worker needed. Checked in a browser at 1440 and
   phone width with the browser's offline flag (tap, click, keyboard Enter, finder, hash link, back online). Not
   covered: a connection that's down while the browser still reports online; that still falls to the browser's page
   unless device alerts registered the service worker.
8. Done on the iPhone: Owner Home shows claims waiting for confirmation (open shifts handoff, item 4). Web waits on
   Codex's item 3 there.

## For Jose

9. Push reminders for checklists wait on the APNs key. Merging Codex's server branch with the UI branches is a
   combined-branch step: to test checklists end to end on Development, the server branch and both UI branches need to
   land together. Nothing is merged yet.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.
