# NEVORA release work list

**Later on November 29** the release branch received its own protected preview and fictional workspace. Both roles completed a hosted shift, leave and statement walkthrough. The [private preview handoff](2026-11-29-private-preview-and-workflows.md) supersedes the earlier hosting and session status below.

The baseline is the November 29 Isla Verde Cafés Preview at `281c4b1dd`. The six screenshots are Owner observations on that deployment. The assembly branch is `nevora-release-ready`. A verified change needs a stated environment and an observed customer outcome.

## November 30 follow-up on missing time

The Northside local preview showed seven published shifts for Alexandra Rivera during November 23–29 and no clock-ins. The previous review confirmed that approval was blocked but missed what happened next. Seven identical-looking warnings crowded the drawer. The correction form made the Owner find the date and location again.

| Owner’s task | Revised behavior | Observed on the Northside preview |
| --- | --- | --- |
| Check whether someone worked | The card says how many shifts need review and gives one date selector. The location sits beneath it. | Choosing Thursday, November 26 and opening **Enter worked hours** carried that date and location to the correction form. The clock times were blank. Both ways back restored Thursday on desktop and phone. |
| Check a reported absence | **Didn’t work this shift?** looks for an existing employee callout for the selected assignment. A match opens that request. | The selected Northside shift had no matching report. The Owner saw why it remained in review. No attendance or absence was recorded for Alexandra. |

An owner who has confirmed an unreported absence still lacks a way to record that outcome. NEVORA currently requires verified time or a matching approved callout to resolve a published shift. When I Work documents a manager’s ability to report a past absence. That is a separate product decision for NEVORA. [When I Work absence tracking](https://help.wheniwork.com/articles/how-tracking-absences-works/)

## Latest review

The [Owner control audit](2026-11-29-owner-control-audit.md) tracks the 12 Schedule options, changes to linked records, and the evidence needed for each completed task.

Three dedicated reviews cover [Owner Home](../product/research/2026-11-29-owner-workflows/owner-home.md), [calendar, availability and requests](../product/research/2026-11-29-owner-workflows/owner-decisions.md) and [creating and publishing shifts](../product/research/2026-11-29-owner-workflows/shift-building.md). The [implementation chart](../product/research/2026-11-29-owner-workflows/README.md) orders the changes in pairs. The [deployed walkthrough](../product/research/2026-11-29-owner-workflows/deployed-walkthrough.md) records the actual destinations and phone layout.

| Area | Verified on the fictional assembly | Still open |
| --- | --- | --- |
| Home and sidebar | Home links to attendance, timecards and staffing work. The payday and weekly totals panels are removed in external statement mode. The sidebar groups the daily work and business settings. | Continue checking individual links and mobile reading order. The November 29 hosted comparison still runs the earlier version. |
| Schedule and availability | An employee opens their availability in place. Week arrows retain By person and location. The Owner can create, edit or delete a draft and post or withdraw an open shift. On phone and desktop we exercised a two-location partial publication and a copy with a real destination conflict. | Verify the assembled experience on a hosted candidate and review remaining coverage controls. |
| Time off and requests | The Owner received a saved leave decision for a published shift. The employee saw the decision, and the Owner could still distinguish the uncovered assignment. A lost response was tested separately. | On phone the employee saw the approved request in Spanish. The Owner reassigned and published the overlapping shift. Both employees saw and acknowledged their resulting schedules. Hosted confirmation is open. |
| Timecards and statements | Reviewed recorded time, blocked missing punches, and certified a closed zero-hour period. The resulting one-person export preserved zero hours. Shared an issued PDF and downloaded identical bytes on the local fixture. | Owner shared an ordinary PDF with just recipient and dates. The intended employee retrieved identical bytes and another employee received a 404. [Statement-sharing walkthrough](2026-11-29-issued-statements-employee-acceptance.md). Hosted cross-role access is open. |
| Scheduled-pay estimate | Closing the panel, refreshing and reopening it were verified using keyboard and pointer. | Verify the same behavior on the hosted candidate. |
| Team and Things to do | A person can be created, edited, deactivated and reactivated. Task groups open the selected person’s confirmation or weekly hours. Earlier gaps open their actual day and location. | The [search and timecard walkthrough](2026-11-29-search-notifications-timecard-attention.md) confirms a real notice opens the exact request and retains its read state. The remaining review includes individual links and controls. |
| Insights and Settings | The report period, CSV and print action were exercised. The Owner saved and restored a workspace name, locations, positions and an employee profile. | Company policies, staff CSV import, Clocker settings and WebKit navigation have local receipts. Hosted verification remains open. |
| Release | The assembly branch and its persistent Neon schema rehearsal exist. The hosted baseline is pinned above. | Hosted application and worker identity, candidate CI, physical-device acceptance and final hosted walkthrough. The Rams account has exhausted its 15 free credits. |

## Original observations at intake

| Customer task | Initial evidence or problem | Intended correction at intake |
| --- | --- | --- |
| Start the Owner's day | Screenshot 1 shows a payroll preparation button, a payday, an inert count and weekly staffing statistics. | Payroll prompts are hidden in external mode on the candidate. In progress: put actionable staffing and hours work first; remove the weekly statistics from Owner Home and use the available width. |
| Approve the right hours | Screenshot 6 shows zero recorded time, an open period and a published shift requiring review. The reported bulk count does not explain which people qualify. | Investigating the list, selection, detail and server decision together. Distinguish recorded, blocked, explicitly confirmed zero and already approved timecards. |
| Hide the scheduled-pay estimate | Screenshot 2 shows the estimate after the missing-rate reminder has been hidden. | Add a persistent, keyboard-accessible close action to the whole panel and a way to reopen it. |
| Decide an absence and arrange coverage | Screenshots 3 and 4 show crowded history, neutral Decline and an uncertain receipt. | Reproduce success, rejection and lost response; reconcile saved state without submitting twice, improve history spacing and decision controls. Leave approval and coverage are already separate. |
| Offer, claim or swap a shift | 195 isolated database checks passed. Two employee phone sessions completed the offer/claim and swap. The settled header still asked for an answer after a completed swap. | Repair the conflicting status and complete the management-review and open-posting browser checks. |
| Find and manage people | Screenshot 5 shows Add employee touching All locations. | Inspect and fix header geometry, location switching and real directory actions on phone and desktop. |
| Finish Things to do | Earlier review kept the cross-category inbox. | Trace entries to their records and back. Check duplicates, stale counts, closure and return context. |
| Understand Insights | Owner reported a page that could not load. The former labels obscured breaks, partial-day leave and incomplete comparisons. | Labels and definitions integrated and component-tested. Diagnose the reported load failure separately; check retry, changed period, permissions and partial reads. |
| Configure an external-payroll business | Old Settings offered drafts, deductions and bank files. | Integrated pay periods, scoped access and history. Isolated tests verified saved values and limits on new automatic legacy work. Check existing queued work on the intended host. |
| Navigate without a distracting sidebar | Owner questioned the rail's purpose and recurring links. | Inspect real role/device navigation, overlap, keyboard focus, use of space and obvious routes back. |
| Employee hours, exports and paystubs | Original punches, approval, CSV hours and the original provider PDF passed fictional cross-role checks. | Keep those outcomes in the integrated run. Verify that an Owner can share an ordinary existing PDF without naming a provider and that only the intended employee can download it on the candidate host. |
| Ask Rondo and act on its answer | Guided coverage and confirmed assignments work in the fixture. Free-form provider is off on inspected Preview. | Verify a typed question and its supported outcome or record the specific unavailable service. |
| Run the exact release | GitHub branch exists. Baseline Owner was observed on desktop and phone-width Safari. Neon creation and both restores passed. | Final combined build and CI, protected candidate Preview, authenticated Employee, hosted latency, physical Clocker, accessible interaction, application/worker database binding, alert acknowledgment and recovery. Representative-user validation requires participants; PostHog requires authorized data. Production requires Jose's decision. |
| Review the assembled interface | Previous Rams reviews covered earlier changes. | Recheck revised screens with the available rules, keyboard, narrow layouts and real saves. Record any review quota or environment limit. |

The Owner now sets or clears the weekly availability deadline within the selected week, location and list. Phone and desktop verified the saved time, the validation error and the return to the same list.

The [Settings and staff import walkthrough](2026-11-29-owner-settings-staff-import-acceptance.md) covers field validation, changes and restoration. Retrying a real CSV write after a dropped response created one employee. The [Reports navigation checks](2026-11-29-reports-document-navigation.md) cover Owner and Manager direct entry and navigation links. Sharing compatible database read locks reduced local contention. Cold Home can still take several seconds.

Spanish publication is deferred. Preserve bilingual copy compatibility. Existing [assessment](2026-11-29-release-ready.md), [shift evidence](2026-11-29-shift-change-evidence.md), [settings and metric inventory](2026-11-29-insights-settings-audit.md) and [hours and documents](2026-11-29-hours-statements-release.md) carry the detailed evidence.
