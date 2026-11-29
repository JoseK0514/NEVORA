# The Owner's workday

**Release research, November 29, 2026.** Three researchers examined Owner decisions, Home, and shift creation. A signed-in walkthrough used the latest successful [Isla Verde Cafés Preview](https://nevora-q1mhvybyg-josekarlo-5933s-projects.vercel.app/app), Collab `281c4b1dd`. The release source inspected was `5a12e264c` on `nevora-release-ready`. The following describes proposed changes to that source. The walkthrough and each research report identify which behaviors were seen in a browser, traced in code or demonstrated on isolated data.

| Owner question | What we found | Decision |
| --- | --- | --- |
| What do I need to handle first? | On a 390 px phone, the deployed Home placed a payroll preparation button above the first specific staffing action. “Open shifts 8” led to the whole schedule even though Things to do already held eight Find cover links. An attendance link correctly opened its five matching records. | Bring the most time-sensitive action into the first screen. Reuse those exact destinations. An ordinary quiet day should be short. [Home research](owner-home.md) · [Deployment walkthrough](deployed-walkthrough.md) |
| Who can work this shift, and what changes if I grant leave? | The deployed week showed 28 outstanding forms and 12 submissions. Source inspection showed the Owner list hides usual hours for employees without a weekly submission. Approving leave and staffing the affected shift are separate operations. | Lead with the hours on file, their origin and the selected week/location. After a leave decision, keep the saved result visible and name who owns the uncovered shift. [Requests and availability research](owner-decisions.md) |
| How do I build next week without redoing it? | Manual batch entry, week copy, templates and draft filling already exist. In a one-location view, copy still applies company-wide. The ordinary multi-location publication path commits one location at a time. | Expose Add shift and reuse at the point of need. Match copy scope to the Owner's intent and show a durable per-location outcome when publication is interrupted. [Shift-building research](shift-building.md) |

## What the first Home screen could say

Illustrative copy for a fictional Tuesday morning at Condado. A location selector belongs here once the reader and destination can both respect that location. Until then the company Owner sees a truthful “All locations” label.

| Phone, in reading order | Desktop, same information |
| --- | --- |
| **Today · Tuesday, December 1 · Condado** | The same date and location anchor the page. |
| **Find cover for 10 am–2 pm** · Front counter · 1 person needed | This row opens the exact coverage interval. In a second column, **Working now** opens the current clock records. |
| **Check Ana's clock-in** · Scheduled start 9 am · No clock-in recorded | This row opens the matching attendance record. Display “3 clocked in now” and “19 scheduled today” separately when the data supports each statement. |
| **All things to do** | Use the same full worklist on both devices. A quiet day can show the next scheduled start without filling empty space with charts. |

Home previews a few decisions the Owner can take now. Things to do holds the full list. Schedule owns staffing and publication. Requests owns decisions and history. The sidebar gives access to these destinations even on a day with no outstanding work.

## One example across all three screens

A fictional employee normally works Thursday mornings at Condado. She has submitted no update for next week. She asks for Thursday 8–11 off and has a published shift for those hours.

1. **Before the decision**, the Owner can see “Usual hours on file” for that week and the pending Thursday request. The missing weekly form and the vacation request answer different questions. The actual assignment check also considers approved restrictions, role, location and overlapping shifts.
2. **At the decision**, show the specific affected shift before Approve. Once the saved request can be read back, show “Time off approved” and “Thursday 8–11 at Condado still needs cover” together. If the acknowledgement is lost, read the saved decision before enabling another submission.
3. **Back on Home**, the pending leave decision has disappeared. If the same Owner can handle coverage and the shift is urgent enough to feature, show one Find cover action for that shift. Things to do retains the outstanding staffing work even when another task takes precedence on Home.
4. **In Schedule**, Find cover retains the date and location. Recheck eligibility before committing a replacement. Show the person employees will see on the published schedule and any publication still required. Treat notification delivery as a separate fact.
5. **When reusing a week**, evaluate the destination dates and the records current at save time. An old assignment cannot override newly approved leave. Show the skipped assignment and the work that remains.

This is an acceptance scenario for the combined experience. The hosted walkthrough did not submit that fictional request. The individual reports identify which parts already have transaction or browser evidence.

## Implementation chart

Work through at most two changes together. The second and third batches depend on the same location, week and authority surviving navigation.

| Batch | Work | The increment is ready for review when… | If deferred |
| --- | --- | --- | --- |
| 1 | **Home destinations and priority.** Put a specific shift or decision first, route group totals to the exact set, and remove duplicate preparation prompts and rollups. **Availability for the selected week and location.** Surface effective hours with source labels, show unknown explicitly, and keep a separate submission/reminder view. | With eight open items the Owner can reach those eight. With one item they can reach the right shift. An employee with known usual hours and no submission remains visible at their authorized location. A failed read never turns into an all-clear. | The Owner must search Schedule for the flagged shift and cross-check usual hours in employee records. |
| 2 | **Leave decision and coverage handoff.** Finish verification of saved/uncertain outcomes and keep the exact staffing follow-up accessible. **One-shift creation on phone.** Promote Add shift within reach, carry the tapped person/day/location, and state when the employee can see it. | An actual lost-response replay yields one decision and the correct coverage work. On phone, one shift can be started without opening More or scrolling through a populated week. Save and publish have distinguishable outcomes in the Employee view. | The Owner must re-open requests or Schedule to establish the result, and use More to reach the shift form. |
| 3 | **Reuse the selected week safely.** Show source week, destination week and the location scope before applying. **Publication recovery.** Show what was published per location and what remains if a later location fails. | Copy from a location-scoped view cannot silently affect other locations. A template with one conflict leaves a clear exception. A failure after the first publication preserves that success and retries only the outstanding work. | For a one-location job the Owner can use the existing manual rows. Company-wide copy serves a genuine company-wide job. Until results have been reconciled, the Owner must inspect publication status at each location. |

Keep scheduling suggestions, wage estimates, historic decisions and document sharing off the daily Home unless a specific supported task belongs there. The existing estimate has its own dismissal and reopen workflow in the release candidate. New drag-and-drop scheduling, indefinite recurrence and personalized dashboard configuration can wait. Existing templates, batch entry and manual posting cover the corresponding jobs while actual usage evidence is gathered.

## How to judge the result

Use a populated multi-location workspace, a quiet single-location workspace and a partly unavailable read. On desktop and phone, record the first successful action, unnecessary navigations, repeated entry of the same date/location, wrong-scope attempts and whether the Owner can explain the saved result. Time the same tasks against the same fictional data and device settings before and after. For keyboard and 200% text, verify that the item, action and outcome remain reachable, focus returns after the decision, and saving lasts only while the request is unresolved. Repeat critical copy in Spanish. Claims about speed or ease for real customers require participant evidence.

Three comparison points influenced the design. Deputy ties dashboard actions to the manager's permissions and directly to the underlying record. Deputy also exposes published shifts affected by leave before approval. When I Work makes assignment conflicts explicit during week copy. Homebase places copied templates into a week that the manager can review before publication. These are documented product behaviors. [Deputy dashboard](https://help.deputy.com/hc/en-au/articles/4657365737231-Managing-the-Dashboard-on-the-Deputy-website) · [Deputy leave decisions](https://help.deputy.com/hc/en-au/articles/11087009582351-How-to-approve-and-decline-leave-requests) · [When I Work week copy](https://help.wheniwork.com/articles/copying-shifts-and-schedules-computer/) · [Homebase templates](https://support.joinhomebase.com/s/article/How-to-Create-Templates-Copy-Schedules)

The [full release worklist](../../../handoffs/2026-11-29-owner-workflows.md) also tracks Timecards, Team, Things to do, Insights, Settings, paystubs, Rondo and technical qualification. This research does not certify deployment, Employee-hosted readback, notification delivery or production readiness.
