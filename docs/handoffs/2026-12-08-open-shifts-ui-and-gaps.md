# Open shifts: screens done, and what's left (December 8, 2026)

Status: open. Items 1 to 3 are for Codex, item 4 is done on the iPhone (web waits on item 3), and items 5 and 6 wait on Jose. Codex:
update this line and each item when done.

Contract followed: "Open shifts on iPhone" (section 4 of docs/handoffs/2026-12-08-codex-request-gap-picks.md), as
Codex built it on origin/ios-nevora-codex-gap-picks: GET/POST /api/mobile/v1/owner/open-shifts and
/api/mobile/v1/employee/open-shifts, with the Owner confirming a claim by publishing that week
(GET/POST /owner/schedule/weeks/{weekStart}/publish).

## What Claude built (UI only, fictional data only)

iPhone (branch ios-nevora, this commit):

- Owner, Schedule: an "Open shifts" row under the week's status. It turns amber when a claim waits for the Owner.
- Owner, Open shifts:
  - "Waiting for you": who claimed what, and a "Review and publish" button per week that opens the same publish review
    as the Schedule. Publishing confirms the claim there.
  - "Post a shift": location, position, day (business day, never shifted by the phone's zone), start and end, length,
    and "ends the next day" for overnight shifts. A shift for today must start later than now: the sheet opens on
    tomorrow once 9:00 AM has passed, and says so if the Owner picks a start that has passed (the server refuses those
    too). One ID per posting, made when the sheet opens, so a retry after a lost answer never posts twice.
  - "Posted" with Withdraw (asks first), and "Earlier" with who took each shift, withdrawn and started-with-no-one.
- Employee, Schedule: an "Open shifts" row on this week and later weeks, shown only when something is open or waiting.
  Claim asks first, then says where the shift landed (on the schedule, reserved until the Owner publishes, or waiting
  for the Owner). Taken, overlapping, withdrawn and expired each get their own plain answer.
- Open shifts turned off (403) hides the rows; a server without the routes (404) reads as nothing open.
- The publish error OPEN_SHIFT_CONFIRMATION no longer sends the Owner to the web: it says to review the week again and
  publish.
- English and Puerto Rico Spanish for every new line.

Web (branch claude/clocker-offline-web, commit 778677048, local only, not pushed; Jose decides when web branches move):

- Owner and Manager board: a "Waiting for you" card with the claimant and a "Review and publish" link to
  /app/schedule/publish?week=…; filled postings say who took them.
- Phones (under 480px): a row's action drops below its text instead of squeezing the time into a narrow column.
- The Employee's waiting card is titled "Waiting for the owner" / "En espera del dueño" (the old Spanish title was cut
  off at 320px).

Checks run: Kit tests (297 pass), the app build, iPhone UI tests for the Owner (English, and Spanish at the largest
text size) and the Employee (English, and Spanish at the largest text size) against a fictional stub, web exchange
tests (94 pass), tsc and oxlint, and the web board in a browser at 320, 390, 600 and desktop widths in both languages,
including keyboard focus. Not run: VoiceOver by hand, and the real server (no combined build yet).

## For Codex (server and data)

1. Please confirm the publish review lists a claimed open shift as something the Owner is confirming, so the Owner sees
   what publishing approves. The stub models it that way; the iPhone and web both send the Owner there.
2. The Employee's claim answer "pending" (reserved until the Owner publishes): please confirm the Employee hears when
   the Owner publishes (a push once APNs is in, and the Schedule showing the shift).
3. An Owner gets no signal outside the Schedule when a claim waits for them. Proposal: count claims waiting for
   confirmation in the Owner's Today or Requests payload, so Home can show it, and add a claim waiting for the Owner as
   an action item in the web action center (Things to do and its sidebar count), linking to
   /app/exchange/open-shifts. Claude then adds the web row and switches the iPhone to the count.

## Next for Claude (UI)

4. Done on the iPhone (Dec 8): Owner Home's "Needs you" card says "1 claim to confirm" with who claimed which shift
   (or the names, for several), and opens Open shifts. Home and Schedule share one open shifts list, so a publish that
   confirms the claim clears Home too. It reads the open shifts list until item 3 exists. The web waits for item 3:
   web Home's Things to do and the sidebar count come from the action center, so a claim should arrive there as an
   action item (with its count) rather than a separate read on the page, or the two would disagree.

## For Jose

5. Push for "someone claimed your open shift" waits on the APNs key.
6. Merging Codex's origin/ios-nevora-codex-gap-picks with the UI branches is a combined-branch step: to test open
   shifts end to end on Development, the server branch and both UI branches need to land together. Nothing is merged
   yet.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.
