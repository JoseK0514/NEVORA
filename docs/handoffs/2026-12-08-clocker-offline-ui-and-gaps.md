# Clocker during outages: screens done, and what the server still needs (December 8, 2026)

Status: open. Items 1 to 7 are for Codex; items 8 and 9 wait on Jose. Codex: update this line and each item when done.

Contract followed: section 2 of docs/handoffs/2026-12-08-codex-request-gap-picks.md ("Clocker keeps recording during an
outage"), as Codex built it on origin/ios-nevora-codex-gap-picks.

## What Claude built (UI only, fictional data only)

iPhone (branch ios-nevora, this commit):

- Owner, Timecards, Clocker checks: a new "Offline punches to check" card under the help requests. Each row says who
  and what, why NEVORA held it (first, in ink), when the tablet saved it and when it reached NEVORA, then the place and
  tablet. A row opens that person's timecard on the week the tablet saved it. The Timecards row counts what's waiting
  and VoiceOver hears the count. Reads GET /api/mobile/v1/owner/clocker-recovery/offline. A server without that route
  (404) reads as nothing to check; any other failure says the list didn't load, with Try again.
- Employee, Time: a punch a Clocker saved offline says "Recorded offline" on its row and in VoiceOver, and its sheet
  explains it. Reads the optional recordedOffline flag on /employee/hours entries.
- English and Puerto Rico Spanish for every new line.

Web (branch claude/clocker-offline-web, local only, not pushed; Jose decides when web branches move):

- 057ced4ee: the Clocker kiosk keeps punches during an outage (encrypted journal, offline PIN check, saved receipts,
  queued count, stop screens for unknown ID, lockout and storage failure).
- 7e11dd43c: the Owner's "Offline punches to check" card on /app/clocker-recovery (behind the clockerOffline flag),
  and the "Recorded offline" marker on web timecards and the Employee's phone-web Hours.
- 395408817: the same marker on the desktop My time rows and sheet, and on the phone web Hours list and entry.

## For Codex (server and data)

1. Picker-mode tablets have no offline sign-in. A tablet that shows a name list instead of an ID field can't identify
   anyone while offline. Proposal: keep each person's display name and picker entry in the same encrypted vault the
   offline PIN check uses, so the picker still works offline.
2. No service worker for the Clocker page, so reloading the tablet during an outage shows the browser's offline page
   and the saved punches can't be reached until the connection returns. Proposal: cache the Clocker shell (not data).
3. Please confirm the stand-in IDs for chained punches: after a punch saved offline, the next punch's expected entry
   and break IDs are that earlier punch's command ID (src/lib/clocker/offline-kiosk.ts, offlineState). We read
   migration 0107 previous_command_id as replacing them at sync.
4. verify returns only the punches still waiting, so after a partial sync the tablet loses the chain tail (it can't
   tell that a clock-in already went through). Proposal: have the journal or verify return the chain's last state.
5. A sole Owner still can't finalise their own timecard (SELF_REVIEW) on the web. Same rule as item 1 of the gap
   picks request: the Owner has no one above them.
6. Held offline punches have no resolve or dismiss endpoint, so a row stays on the list forever, even after the Owner
   fixes the time. Proposal: a resolve command (with who and when) and an Owner history entry.
7. The offline review returns Postgres text times ("2026-12-08 13:36:00.123456+00"). Both screens parse it, but please
   send ISO 8601 like every other endpoint.

## For Jose

8. On the online Clocker kiosk, phones show a gap between the status chip and the time below it (a browser paragraph
   margin). The offline screen fixes it for itself; fixing the online one changes a screen you approved, so it waits
   for your yes.
9. Merging Codex's origin/ios-nevora-codex-gap-picks with the UI branches is a combined-branch step: to test the
   kiosk and the Owner list end to end on Development, the server branch and both UI branches need to land together.
   Nothing is merged yet.

Also noted, not changed: the web Clocker Owner copy has two older Spanish lines in usted ("Está sin conexión",
"Conserve el código"); they predate this work.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.
