# Response to Codex's iOS inspection, December 10, 2026

Claude's answer to Codex's Build 7 inspection (`ios-nevora` head `81765ea72`, backend `6bba79323` on the fictional `company-a` QA tenant). This file lists what Claude fixed in the app on `claude/ios-phase1` and what goes back to Codex.

## Source

- **Branch:** `claude/ios-phase1`.
- **Merge:** Codex's signup QA backend line `6bba79323` is merged at `274bfdcd0`. That brings in the integration line `f874ed9b9`/`f7e503035`, which carries Fill the week generate and Undo, Today's late minutes, open shifts, checklists, Updates and Clocker devices. The iPhone branch now holds both lines, as the inspection asked.
- **Merge conflicts, resolved:**
  - Checklist Name field: Claude's wrapping field, with Codex's error hint and value.
  - Clocker setup: Codex's one-time change report, with Claude's clearer messages for an expired code.
  - Checklist retry: both retry states kept.
- **Tests:** Kit, 346 tests pass. Simulator UI tests: not run yet. The full regression runs tonight, after the other branches merge.

## Fixed in the app

| Inspection finding | Fix | Where |
| --- | --- | --- |
| A 503 or unexpected reply strands both roles at the logo | Any launch failure goes to the can't-reach screen, which has Try again. Returning to the app re-checks while launching or unreachable. | `Kit/.../Stores/AppModel.swift` (`resume`, `confirm`) |
| Availability can save one week's hours to another | The draft records which week it holds. A week change takes that week's cached hours at once, or hides the editor until they load. Save refuses a draft from another week. | `App/Screens/AvailabilityView.swift` |
| An unsubmitted week with the usual hours can't be submitted | Save is enabled for a week still "Not submitted" even when the hours are unchanged. | same |
| Time-off review misses overnight shifts and weeks past six | Overlap is compared as real time, and the check starts the day before the request. A request longer than six weeks shows "No shifts in the first N weeks" plus a check-later note. It is never approved from a notification without opening the app. | `Kit/.../Models/TimeOffConflicts.swift`, `Glance/OutsideApprover.swift`, `Glance/WaitingRequest.swift`, `App/Screens/OwnerRequestsView.swift` |
| "This week" stays on the previous week after Monday arrives | Every week read updates the store's current week from the server, and Home's refresh loads the new week. | `Kit/.../Stores/OwnerScheduleStore.swift` |
| Owner Home says "all caught up" when a request section failed | The card shows "Some requests didn't load" and no longer says caught up. | `App/Screens/OwnerHome.swift`, `OwnerHomeCards.swift` |
| Ready-timecard figure appears twice | The row line shows "Last week · N h". The badge carries the count. | `App/Screens/OwnerHome.swift` |
| Employee Schedule browses only four past weeks | Now 12 weeks back and 8 ahead. | `Kit/.../Stores/ScheduleStore.swift` |
| "Shifts left this week" counts shifts that already ended | Counts shifts whose end is still ahead. | `App/Screens/HomeView.swift` |
| Opening past weeks advances the offline "Saved" time | "Saved" moves only when the week read is one the offline copy keeps. | `Kit/.../Stores/OfflineSchedule.swift` |
| Availability reminder opens a different week | The notice's week is handed to Availability, which opens on it. | `MainTabs.swift`, `HoursStore.swift` (`requestedWeek`), `AvailabilityView.swift` |
| Inbox says an item was marked read when the server only checked it could open | The message now says the notice has no screen yet and to open it on the web. | `App/Screens/InboxView.swift` |
| "Yesterday" uses 24 elapsed hours | Uses the calendar day before today. | same |
| Late minutes and Fill the week Undo | Arrived with the merge (`f874ed9b9`). | — |

## Back to Codex (server, signing and release)

1. **Owner self email edit (high).** `POST /api/mobile/v1/owner/team/{self}` must refuse a change to the Owner's own email, or apply the same password and confirmation policy as `owner/account/email`. Name and phone edits stay as they are. This was Ask 1 in the Dec 10 morning report and is still open.
2. **Owner review-preview endpoint.** The notification extension calls an endpoint the deployed backend doesn't have (`Kit/.../Glance/RequestPreview.swift:68`). Add it, or tell Claude to remove the call.
3. **Approved-request notices.** These open generic Requests and can stay unread. Confirm whether the open receipt marks them read. If the server can send `screen: "requests"` with the request's state, Claude will open the decided list.
4. **Associated Domains.** Signed Build 7 has no Associated Domains entitlement. The Development and QA association files are fine. Add the entitlement to the signing setup and confirm a Mail tap on the next build. Signup verification and password reset links are web-only today; the association lists the invitation route only.
5. **Distribution configuration.** The private App Store configuration resolves the app, widget and notification service to the same bundle ID, `com.velani.nevora`, and leaves both backend settings empty. Give each target its own ID and set the review backend before any archive.
6. **Signup closed on QA.** The app shows "Start a free trial" while the QA signup endpoint reports `closed`. Confirm that the `GET /api/mobile/v1/signup` state is the contract, and Claude will hide the entry when it's closed.
7. **Purchases, deletion and review notes.** These need Sandbox purchase, restore and refund receipts, a full deletion including an employee with no email, and the review draft placeholders filled in. They stay on Codex's release checklist.

8. **Your two new UI tests.** `OwnerHomeUITests/testPendingClaimOpensWaitingBoard` and `testPendingClaimAtLargestTextSize` came in with the merge. Both fail against Claude's local fictional stand-in at line 96, because that stand-in serves no open-shift claim. Run them against your stand-in, or send its scenario so Claude can add it to the local harness. The same goes for `Phase2OwnerUITests/testClockerTabletInventoryAndReplacement` (commit 70acd298c): Claude's Phase 2 stand-in has no Clocker tablet list, so the screen shows "Clocker tablets didn't load."

## Still open on the app side

- **Break corrections from the Employee's correction sheet.** Requesting a change to a meal break is web-only today. This is a feature gap, not a regression. It's on the parity list.
- **VoiceOver check of the profile initials on a device.** Since the initials joined each tab's bar (Dec 10), Apple's audit reports "potentially inaccessible text" on Schedule with no element or place. The button reads "Your profile, AC" and answers to "AC" in Voice Control. The suites list the reading as open, not passed, until a VoiceOver pass on an iPhone confirms it.

## Release sequence

Every item above follows the same sequence:

1. Build on Development with fictional data.
2. Run a combined backend and app test on Development.
3. Jose approves promoting that exact release to main and production.

Nothing here authorises a TestFlight upload, production or a real notification.
