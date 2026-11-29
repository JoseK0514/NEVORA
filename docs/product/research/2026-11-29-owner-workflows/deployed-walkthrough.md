# What the Owner actually saw on November 29

The project deployment list independently confirmed that `281c4b1dd356165eb9ea5ddb8b410ed144ccf875` was the latest Ready deployment. The subsequent `d711fe8ba090` deployment failed. These observations come from the signed-in fictional Isla Verde Cafés Owner on the [immutable Preview](https://nevora-q1mhvybyg-josekarlo-5933s-projects.vercel.app/app). Dates, names and counts below describe that session. The release branch contains subsequent work.

## Home to the actual record

| What the Owner saw | Where it went during the walkthrough | Design consequence |
| --- | --- | --- |
| “29 things need you” and “30 timecards to review” on the same Home | The 30 was plain text in the payday panel. Things to do independently showed 8 open shifts, 5 missing current clock-ins, 13 missed clock-ins, 1 correction and 2 leave requests. Those five group counts add to 29. The inbox separately displayed 30 timecards. | Both totals can coexist without an arithmetic error. The heading never says that it excludes timecards. Use named tasks with their own units and periods, and drop the unexplained headline total. |
| “Open shifts 8” and “Cover open shifts” | Both linked to the general Schedule without a location, week or section. In Things to do the matching group already contained eight specific Find cover links. Home also had a separate Find cover link that preserved week, date, location and time. | Route the count to the matching eight records. Preserve the existing direct repair link when featuring one shift. |
| “Not clocked in 5” | Clicking it opened Things to do at `#todo-not-clocked-in`. The section had exactly five named records with start time and location. Missed clock-ins and corrections also linked to their own sections. | Preserve this working pattern. A missing clock-in calls for verification. The page cannot establish physical absence. |
| Two named time-off requests | Each link carried the request ID, tab and return context. | Feature the actual pending request when the Owner can decide it. Return to the original worklist after the decision. |
| An overdue preparation prompt, a scheduled payday and a This week panel | The prepare button opened a payroll preparation route. The weekly panel led to Schedule. | These competed with actual staffing decisions. An Owner sharing already-issued paystubs has no payment to initiate in NEVORA. |

## Requests, availability and shift creation

| Walkthrough | Visible result | Consequence |
| --- | --- | --- |
| Requests → Weekly submissions | For Nov 23–29, Not sent 28 was initially selected, alongside Sent 12. The deadline was unset. The page explained why reminders required a deadline and linked to the selected week's settings. | The screen answers who submitted a form. A missing submission alone does not establish someone's scheduling availability. |
| Requests → review choices | The hub separated Time off, Shift requests and Time corrections. Agreed availability changes and Weekly submissions appeared together under Availability. History had separate destinations. | Keep the distinction between a change to agreed hours, a preference for one week and a leave decision. Put the schedule implication beside the decision. |
| Schedule → More schedule actions | Visible actions included Add shift, Build and publish, Availability, Copy previous week and Week templates. In the header, Fill the week and Publish changes were immediately visible. | An Owner looking to create one shift had to open the menu, even though bulk assistance was already prominent. Several week-building capabilities already exist. |
| More schedule actions → Add shift | The settled form exposed Person, Location, Position, Date, Start and End. Its actions were Cancel and Save shift. | Make whose schedule changes and when employees see the edit clear at the decision point. No shift was submitted in this hosted inspection. |

## First-screen placement on a phone

At 390 × 844 CSS pixels on this deployed Home, the headline began 94 px from the top. The three counters were at 186 px, the obsolete payroll preparation button at 345 px, Things to do at 443 px and the first specific Find cover action at 488 px. Today's roster heading began at 843 px. Moving the misplaced preparation prompt frees space before the first actionable row.

On Schedule at the same viewport, Fill the week and More schedule actions started at 124 px. The full-week list began at 453 px. A standalone Add shift link was present after the long list at 21,901 px. Opening the top menu was the practical alternative to scrolling. Those positions are a measurement of the populated fictional workspace at the default text size.

Earlier desktop and 440-pixel Safari observations on this same deployment also recorded different Monday totals in the date strip and full-week list. The branch contains a targeted correction and fixture evidence. The extent to which each original hosted row contributed to the discrepancy remains unverified. [Release assessment](../../../handoffs/2026-11-29-release-ready.md)

The walkthrough was read-only. Causal claims about database writes come from the separately identified fictional integration runs. There was no signed-in Employee on this deployment and no observed task-completion rate from actual customers.
