# Open shifts: screens done, and what's left (December 8, 2026)

Status: items 1–5 implemented and locally verified. Item 6 is assembled. Real APNs and hosted Development acceptance are tracked in the [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release).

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

1. **Verified with owned SQL.** Please confirm the publish review lists a claimed open shift as something the Owner is confirming, so the Owner sees
   what publishing approves. The stub models it that way; the iPhone and web both send the Owner there.
2. **Verified with owned SQL and fake-provider delivery.** The Employee's claim answer "pending" (reserved until the Owner publishes): please confirm the Employee hears when
   the Owner publishes (a push once APNs is in, and the Schedule showing the shift).
3. **Implemented and verified: Today now includes `pendingOpenShiftClaims`.** An Owner previously got no signal outside the Schedule when a claim waits for them. Proposal: count claims waiting for
   confirmation in the Owner's Today or Requests payload, so Home can show it.

## Next for Claude (UI)

4. **Implemented by Codex under the combined task.** Owner Home shows waiting claims, opens the waiting board and refreshes when returning. English normal-size and Spanish largest-text-size simulator tests pass.

## Combined follow-up

5. Claiming a pending shift now writes an Owner alert with the claim. A retry creates no duplicate. The signed-in Inbox can name the claimant. The device payload uses generic copy. Dispatch rechecks the active Owner role, current claim, and alert preference. The owned PostgreSQL suite verified fake-provider delivery and cancellation for a changed claim or role. The APNs Sandbox check is still open.
6. The iPhone, phone web, desktop web, and server changes are assembled on the combined branch. The [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release) records hosted acceptance.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.

## Codex verification — December 8, 2026

The isolated Codex follow-up adds `pendingOpenShiftClaims` to the scoped Today snapshot and native Owner payload. Owner Home shows a claim-count row that opens the existing waiting-claims board and refreshes Today when the Owner returns. Older servers omit the optional field without inventing a zero.

Items 1–3 are verified against a freshly created owned PostgreSQL database for both a draft week and an already published week. The native publish review names the claimant and added shift; Employee Schedule excludes the reservation before publication and includes it afterward; Today changes from one pending claim to zero. Publication writes exactly one schedule notification. The existing SQL delivery worker accepts that notification through an injected no-network provider once and sends nothing on retry. Consent is recorded before publication. These checks reuse the existing schedule publication/notification domain; no new notification type or migration is required.

The focused TypeScript suite passes 20 tests; the full Open shifts SQL file passes 31 tests; the native package passes 319 Swift Testing cases and 4 XCTest cases. Detailed commands and actual artifacts are in `.omo/evidence/open-shifts/README.md` in the isolated `nevora-dec08-open-shifts` worktree. The SQL invocation used a 60-second local deadline and Swift used serial execution because concurrent builds caused timing failures at the default settings. No assertion or repository timeout was changed.

Item 4's signed simulator walkthrough passes both English normal-size and Puerto Rico Spanish largest-text-size tests: the claim row has a 44pt minimum target, opens the waiting board and disappears after the source count clears. Captured screenshots and `home-signed.xcresult` live alongside the test logs. Item 5’s real APNs activation and item 6’s hosted Development acceptance are tracked in the combined release handoff. This local evidence does not claim either is deployed or that Apple accepted a device alert. Codex owns backend/hosting; this bounded Home row was explicitly reassigned to Codex for the combined release. Production promotion still requires Jose's explicit approval.


### Owner claim alert verification

The isolated implementation passed 177 notification unit tests, all 35 Open
shifts owned PostgreSQL cases, and 320 Swift Testing cases plus 4 XCTest cases.
SQL covered the current Owner Inbox, exactly one fake-provider delivery for a
valid pending claim, and cancellation after removal, publication, or Owner
demotion. The alert uses the existing Shift changes preference and quiet hours.
Its expiry cannot extend past the shift start.

The signed simulator passed both English normal text and Spanish largest text.
An Owner opened the alert from Inbox, reached Home, opened the waiting board,
and saw the count clear after confirmation.
