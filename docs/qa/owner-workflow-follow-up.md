# Owner workflow follow-up

November 28, 2026 · Local Collab acceptance · Fictional workforce data

The desktop checkout combines the previously verified Owner work with fetched Collab revision `8b7286bb2`. The implementation is present in Git at `59f9fe097`. The original handoff text file was unavailable in the supplied desktop folder and attachments, so an exact comparison with the pasted patch remains unverified. The earlier verification report records the comparison with base `595d33bf8` and the original Owner walkthrough. [Earlier verification](owner-workflow-verification.md)

## Walkthrough

Open the standalone dashboard and search for **November 28**. The checks have separate desktop and mobile results. The original 108 review sections retain their order, identifiers and saved results. [Owner dashboard](owner-workflow-review.html)

| Surface | Behavior to verify |
| --- | --- |
| Working across two screens | Leave Home visible and move the keyboard to another window. The current staffing view stays visible. Hiding the page, losing access or reaching the data's expiry still triggers its existing access checks. |
| Locations | Team can show every authorized location while preserving the other filters. Manager Rondo can total all accessible sites. Employee work eligibility supports selecting all sites. A shift identifies the site where that person will work. |
| Overlap across sites | Given a Condado assignment from 8 a.m. to noon, a shift elsewhere from 11 a.m. to 1 p.m. conflicts in single creation, batch creation and editing. The rejected changes leave the database intact. A shift starting at noon can proceed when the other scheduling checks pass. |
| Time off | Choose Decline and then Keep. The request stays pending. An explicit approval, decline or cancellation shows saving feedback and locks repeat submissions. The saved record contains the selected decision and the optional decline note when applicable. |
| Today staffing | Select an hour to inspect who was scheduled and their attendance status. On a narrow screen the chart initially brings the current hour into view and remains scrollable. |
| Employee inspection | Select a listed person directly or use See everyone. Scheduled times sit beside attendance details. The person view offers the saved phone number when authorized, the schedule, the timecard and the employee profile. |
| Search and Back | Open search from a particular section or filter, open a result and return to the originating section. The query lives in memory for that signed-in shell. |
| Notifications | The bell previews up to four recent authorized updates. Opening the preview uses the notification data already fetched. See all opens the full inbox. |
| Navigation | Week controls keep the schedule in the same document. The grid loads individual shift editors when requested. Ordinary internal navigation in the reviewed flows uses the existing client router. |

## Verification

The app ran in production build mode on loopback with disposable PostgreSQL. Phone results use browser viewports. Database assertions inspected the fictional records after each save.

- **Build and tests.** Typecheck passed. Lint exited successfully with four existing warnings. The full unit run during integration passed 17,000 tests with 1,000 skipped. The final affected run included the compact search regression and passed 1,226 tests across 141 files with 12 skipped. The six web guides were rebuilt at `c8e8c841d` and passed publication verification. Local run summaries are in `~/.codex/nevora-evidence/owner-navigation-1128/` (`confirmed-full.json`, `signed-affected-repeat.json` and the browser evidence folders).
- **Scheduling and leave.** The owned database suites passed 74 scheduling-action tests, 17 time-off review tests, 24 global scheduling and employment-date tests, 18 onboarding people tests and 21 migration checks. Migration 0080 follows 0079 and permits an optional decline note on denied requests.
- **Time-off decisions.** Five scenarios ran in each combination of English, Spanish, Chromium and WebKit. All 20 passed. Keep submitted zero decisions. Each final action submitted once and persisted the intended status and note. The original Decline → Keep → Approve sequence also succeeded on the baseline. A separate submission without a decision button reproduced an invalid request, and the revised form blocked it.
- **Original Owner workflows.** Chromium at 1440 px and WebKit at 390 px exercised date pickers, selecting all eligible sites, two-shift saving feedback, the Approved and Declined tabs, optional decline notes and recovery from a lost copy response. The same copy operation ID yielded the receipt and led to the weekly-hours settings. A separate two-engine browser regression verified the pay-warning dismissal after reload and consecutive edits to a saved template. In a provisioned fictional company, both browser engines also exercised staff-file import, its preview and its receipt. The routed import suite passed on application source `c5cbd1320`.
- **Review dashboard.** Chromium and WebKit passed at 390 and 1440 px. Search, empty results, different desktop and mobile statuses, follow-up notes and reload persistence all worked in fresh browser profiles.
- **Staffing and employee details.** All 16 browser scenarios passed on application revision `c5cbd1320`. Chromium and WebKit exercised English and Spanish at 320, 390, 768 and 1440 px. Checks covered hour selection, expected shifts, direct employee inspection, keyboard focus, accessible touch targets, text enlargement, and the states for missing phone numbers and denied access. The call action was inspected without placing a call.
- **Focus and locations.** In both browsers, dispatching window blur while Owner Home remained visible kept staffing on screen. A full browser replay at 390 and 1440 px selected one Team location, returned to All, and preserved the active-status and Employee-role filters.
- **Search and notifications.** Chromium exercised six scenarios per viewport at 320, 390, 768 and 1440 px, split between English and Spanish. They covered native Back, visible Back, a top-level Timecards result, restored query and focus, four latest notifications, See all, keyboard dismissal and 200% text. The four widths returned to the correct source and restored the query. In one 390 px run, Escape closed the restored search but left focus on the body. A separate repeat showed focus in the restored input and then on the visible search trigger after Escape. Timecards could refresh its history entry between opening the result and pressing Back. A trace reproduced how that sometimes returned to the right week with the search closed. The revised Back control uses native history for a recognized entry and restores search from memory when Timecards refreshes the current entry. On the final application, a 320 px Spanish browser test deliberately removed that marker. Back restored the exact week, query and keyboard focus. Its history still had three entries. On a Spanish attendance page with a hidden header, Ctrl+K originally opened an invisible modal. With the dialog attached directly to the application shell at `a9f6586ae`, it opened visibly at 320 px, accepted keyboard input and closed with Escape.

## Performance

On the same Mac, a signed-in fictional Owner alternated between the same two weeks eight times per browser and build. Each sample ended when the displayed week changed. The baseline was the merge of local and fetched Collab at `ccc280d1a`. The comparison used the revised navigation and grid at `3d2f4506b`. Browsers ran sequentially during the matched measurement.

| Browser and viewport | Previous median | Revised median | Full document navigations |
| --- | ---: | ---: | --- |
| Desktop Chromium, 1440 px | 1,295 ms | 167 ms | 8 → 0 |
| Mobile WebKit, 390 px | 2,646 ms | 616 ms | 8 → 0 |

The original arrows requested another HTML document on every click. The desktop grid also prefetched individual shift forms as cells came into view. Across eight desktop transitions, the browser requested 268 edit routes and 120 new-shift routes in the baseline. It requested zero edit routes and one new-shift route in the revised run. Independent scheduling reads can also run in parallel.

A separate desktop sample opened each route directly once. Home showed its staffing content in 2.08 seconds, Team in 1.22 seconds, Time off in 1.28 seconds and Schedule in 2.10 seconds. Those timings include the initial page, access checks and data loading. They describe this local fixture. Hosted latency and physical-device behavior remain unmeasured.

## Remaining observations

- The separate English Owner Inbox browser regression still timed out waiting for the hidden legacy element `#todo-not-clocked-in`. In the captured desktop screen, both **Open shifts** and **Not clocked in** are visible, and the employee row says when the shift began. The test stopped in Chromium before its Manager, keyboard, responsive and Firefox checks. The new time-off and staffing tests cover their own interactions independently.
- In Spanish, the existing attendance list can still display “yesterday” in English. At 200% text, AM or PM can wrap to a second line in the new inspector. The earlier schedule visual review also leaves disclosure and grid spacing flagged for walkthrough.
- One affected run hit the manual-publication test’s 15-second deadline while multiple local builds were running. The guide checker and all 1,226 affected tests passed on the repeat. A preliminary browser run also timed out waiting for the bell; the final English and Spanish reruns showed the preview and its four updates.
- The comparison used synthetic data in local browsers. The app was not deployed, and no hosted performance or physical-device result is claimed.

## Personal profile and notification follow-up

The Owner’s account menu now leads to a personal editor for first name, last name, phone and email. Personal saves use the signed-in Owner’s identity and location. Team shows the signed-in person’s role as read-only, omits self-deactivation and refuses either change in its save action. Authorized edits to other employees retain the Team workflow.

The bell has a visible focus and open indicator. Escape returns focus to the bell. Its preview distinguishes a pending read, an empty list, incomplete coverage, a failed read, offline, lost access and an expired session. A failed read offers Retry. The button indicates when the retry is running and prevents another request. Successful retries keep keyboard focus in the preview. A normal open uses the current snapshot.

On a real profile save the header shows “Saving…” or “Guardando…”. If the confirmation is lost, the editor offers to check the original save. The desktop browser test withheld a committed response, recovered the receipt, verified the changed name after reopening Profile and restored the fictional record. Mobile WebKit verified the Spanish save flow. Both account entry paths and all 16 sampled schedule week changes stayed in the same browser document.

Verification used a local production build and fictional accounts. Notification failure, access and offline cases were controlled in the browsers. Normal notification rows came from the fixture. The full unit run during integration passed 17,006 tests with 1,000 skipped. The final affected run passed all 321 tests. The employee-profile PostgreSQL suite passed all 13 tests. A separate checked-in browser regression passed in Chromium and WebKit, including Tab to See all after Retry and Escape back to the bell. Typecheck passed. Lint reported four existing warnings. The local evidence is in `~/.codex/nevora-evidence/owner-bell-profile-1128/`.

## Team hours this week

In checklist X3, choose a week and select an employee. Their review shows the scheduled hours, individual target, and shifts with dates, times and locations. **Add shift** opens the existing editor with that person and week selected. Select a shift to edit it. Saving or canceling returns to the same review. The back link opens the team totals for that week.

On application commit `8a32fc105`, an Owner in English desktop Chromium and Spanish mobile WebKit and a company-wide Manager in desktop Chromium each opened a fictional employee at zero hours, added a four-hour shift, edited it to six hours, and verified six hours back on the team list. Each workflow stayed in one browser document. A direct employee visit opened their own Home. An unavailable employee offered a route back to the selected week. The four dashboard checks passed in both browser engines at 390 and 1440 pixels. Local walkthrough evidence is in `~/.codex/nevora-evidence/hours-actions-1128/`.

Typecheck passed. The final full suite passed 17,012 tests and skipped 1,000. All 112 PostgreSQL tests for scheduling actions, writes and company-wide scheduling passed. Lint reported four existing warnings. The six published guides passed their source check after regeneration.

## Availability deadline and arrow spacing

In Schedule → Scheduling rules, expand Availability deadline for the selected week. Choose the date in the calendar and enter the workplace time to the minute. **Save deadline** applies the change. To remove an existing deadline, use **Clear deadline** and save. The same controls are available in Spanish.

On application commit `28509ca40`, a fictional Owner chose November 28, 2026, at 12:37 PM AST, saved it, and reopened the form in desktop Chromium, mobile WebKit and desktop Firefox. Each time the local PostgreSQL record held 16:37 UTC. Clearing and saving removed the value from both PostgreSQL and a fresh page.

The calendar and deadline form passed their scoped automated accessibility checks in all three browser engines. At widths of 320, 390, 768 and 1440 CSS pixels with 100% and 200% text, the month label, caret and previous/next controls kept separate space. At 320 pixels and 200% text the longest month label had at least 14 pixels before the caret in the English and Spanish samples. The calendar arrows retained 44-pixel hit areas. Pointer and keyboard checks covered weekly hour targets, minimum staffing and clock-photo settings.

The full unit run passed 17,012 tests and skipped 1,000. After the final calendar sizing adjustment, all 19 scheduling-settings and manual-publication checks passed, and all six generated guides passed their source check. Typecheck passed. Lint reported four existing warnings. The browser runs used local synthetic data. Screenshots and measured results are in `~/.codex/nevora-evidence/deadline-controls-1128/accepted-*`.

## Schedule week, locations, shift details and previous-week copy

The baseline at `c5dd2444e` reproduced the desktop return issue. Canceling a shift opened from the seven-day, all-location grid returned to a single day and the shift’s worksite. Week arrows already stayed in the same document locally. On a single click, both local browsers also committed a location choice. The original hosted delay and the cause of the reported hosted copy failure could not be determined from this fixture.

On `b4d86ca74`, desktop Chromium and Firefox opened the day timeline by keyboard, returned to Full week, inspected a shift and switched browser tabs without losing the seven-day view. A manually added shift required an end time even with a suggested start or a selected employee. Existing shift editors retained their recorded end. Chromium opened draft, published and open shift details and returned to the roster. Saving an edited end time returned to the original week with All locations. A PostgreSQL read confirmed the new time.

Desktop Chromium and mobile WebKit changed weeks, returned to the current week and selected one location and All locations with a single click. A deliberately delayed response confirmed that the roster stayed visible, the location menu closed, the chosen label appeared immediately, and its pending indicator cleared when the data arrived. Ordinary week navigation now skips draft-generation setup and reads the five coverage sources instead of the full management dashboard. In a quiet local repeat, four individual desktop week changes took 130–228 ms. Switching one location and then All locations took 186 ms and 365 ms on desktop Chromium, and 594 ms and 983 ms on mobile WebKit. These are local samples with fictional data.

Build draft added seven shifts against configured coverage. Fill gaps only then kept all seven. Previous-week copy wrote an eligible shift, reported a weekly-hours refusal, and linked to the source week when the source was empty. A browser without the UUID convenience API lost its first copy request before it reached the database. Retry from the receipt reused the saved operation ID and wrote exactly one shift. The owned company-wide scheduling suite passed all 20 PostgreSQL tests.

Typecheck passed. Lint reported four existing warnings. The full application test run passed 17,032 with 1,000 skipped. After deferring the planning read, all 47 Schedule page and manual-publication checks passed on the final source. All six published guides passed their source check. The standalone dashboard preserved separate desktop and mobile statuses and saved follow-up notes in both browser engines. Local evidence is in `~/.codex/nevora-evidence/schedule-feedback-1128/`.
