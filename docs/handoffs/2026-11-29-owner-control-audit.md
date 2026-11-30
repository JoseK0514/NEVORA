# Owner workflow and control inspection

The hosted comparison is the November 29 Isla Verde Cafés Preview at `281c4b1dd356`. The later build at `d711fe8ba090` failed. Changes below are being checked on the `nevora-release-ready` assembly using a loopback preview and fictional records.

## Schedule options

| Original option | Where the Owner does the job now | What needs to work |
| --- | --- | --- |
| Add shift | Add shift on the Schedule header | Start with the selected location and week. See when employees can see the shift. |
| Posted open shifts | Schedule options → Posted open shifts | See open postings first. Open the posting form when needed, then see the created posting on the board. |
| Build and publish | Review the week or publish pending shifts from Schedule | Show the locations, changes and consequences before publication. A settled week can still be reviewed. |
| Availability | Schedule options → Availability | A person opens their hours in place. Missing hours, confirmed unavailability and saved usual hours must read differently. |
| Copy previous week | Schedule options → Reuse a week | Review the two weeks and the all-location scope before copying. Cancel must leave the schedule untouched. |
| Week templates | Reuse a week | Use an existing template or save one. Review the destination before applying it. |
| Base scheduled pay | Estimate below the roster | Dismiss it with the close button and reopen it from the roster. A missing rate must never appear as zero cost. |
| Print schedule | Schedule options → Print schedule | Print the roster for the selected week. |
| Shift times | Schedule settings → Shift times | Explain the recurring hours and staffing required at each location. |
| Scheduling rules | Schedule options → Schedule settings | Edit the rule and keep the path back to the selected roster. |
| Availability deadline | Schedule settings, Availability, or the Set deadline task | Open the selected week's date and time editor directly from the task. |
| Activity | Schedule settings → Schedule activity | Show publication and confirmation activity; return to the selected roster. |

## Connected actions

| Task | Reproduced problem | Candidate outcome |
| --- | --- | --- |
| Check one employee's hours | Selecting an employee with no hours opened the general employee profile. | Keyboard and pointer access open a disclosure on the selected week. A blank submission explains its status. Usual hours show the actual day and times. |
| Edit the Owner's phone or email | Both links opened the top of the same form. Neither selected the requested field. | Each link focuses its corresponding input. Cancelling returns to Profile. |
| Review a group in Things to do | A count represented several employees, but opening the count picked the first employee. | Expand the group, choose the employee, then open that employee's task. |
| Move through a schedule by person | Week arrows dropped the By person selection. | Both arrows carry the location and view into the destination week. |
| Review recorded hours | A previous week showed nine ready timecards with no time alongside zero to approve. | The bulk action counts eligible cards with recorded time. A closed zero-hour card requires its own explicit confirmation. A published shift missing punches stays in Needs attention. The fictional zero-hour card was approved, finalized and exported as one row with zero hours. |

## Owner walkthrough

| Owner’s task | Outcome on the assembly | Evidence or remaining check |
| --- | --- | --- |
| See what needs attention on Home | Open shifts and work awaiting review lead into their respective lists. Owners can add a shift or write an update from Home. | Verified real Home links on a phone and desktop. The external statement-sharing experience omits payment preparation. |
| Choose a person in Things to do | A group expands in place. A confirmation opens that person’s current status. An hour-target exception opens their week with scheduled hours, target and Add shift. | Phone and desktop focused the selected confirmation. In the live chat browser, selecting Casey showed 0 of 40 hours for Nov 23–29. |
| Review earlier staffing gaps | Earlier gaps expand with the date and location of each gap. Choosing one opens that day on Schedule. | The initial list of 19 went to the general roster. At 390 and 1440 px the corrected list expanded to 19 choices. Choosing November 29 at Main Office opened the matching day and location on Schedule. |
| Add, edit and remove a shift | The form explains who can see a draft. A cancelled deletion keeps the shift. Confirming removes the fictional draft. | Verified on phone and desktop through the actual forms, including reloading the edited time. Posting and withdrawing a fictional open shift also passed. |
| Choose cover for a particular shift | Find people previously dropped the week and returned an invalid-shift error. The weekly board now names the available dates and locations. An all-day vacancy opens an hours editor. Past vacancies stay visible as history. | At 1440 px the Owner chose Sunday at West Office from nine gaps and saw three candidates for December 6. At 390 px in WebKit the Owner opened that seat, selected Set shift hours and reached Add shift with the employee selected. Overnight and stored midnight formats also have regression coverage. |
| Check someone who has not clocked in | This Things to do row previously opened the employee profile. It now shows the named person’s shift, status, location and available contact action in place. Scoped managers see the permitted schedule day. | At 1440 px in Chromium and 390 px in WebKit the Owner opened a fictional current shift, saw the correct employee and location, and closed it. Each time keyboard focus returned to that employee. No call was placed. |
| Choose which open shift to cover from Home | The same row offered one action for the whole group and a second action that silently selected the first gap. Home now asks the Owner to choose when several shifts need cover. One gap still opens directly. | Phone and desktop opened the group with two actual shifts. Both widths kept the correct keyboard destination. |
| Follow a Home task count with the keyboard | Open shifts and Missed now move focus to their respective Things to do sections as the data arrives. | Both keyboard arrivals passed at 1440 and 390 px. After the workspace access fix, the live chat browser also opened Missed and focused the correct group. |
| Open a saved payroll bookmark | Five older addresses led to preparation, imported amounts or an empty record screen. They now open Pay statements. A bookmark with a historical record opens that record. | Desktop and phone opened all five without a payroll-history request. Four initial phone document loads timed out during the development run. The repeat opened all five in 1.0–1.3 seconds each. Both sizes verified the old preparation command was refused. |
| Check two people scheduled at the same hour | Opening the first person removed the list of coworkers. Back to the selected hour now reopens that list and focuses the person just viewed. Close returns to the original hour in Today. | The Owner opened all nine hourly intervals on desktop and phone, checked two people during the same hour and returned to the original control by keyboard. |
| Save the Owner’s contact number | Replacing a formatted number with the same ten digits previously removed the final digit. | Phone and desktop accepted all ten digits, saved the change and showed the same number after a fresh read. In the statement-sharing workspace the Owner also changed and restored notification preferences without seeing a native payroll preparation toggle. |
| Finish a partial publication | The Owner checks the current status of each location and publishes the remaining draft. The original attempt cannot be resubmitted from the error. | A controlled failure occurred after the first of two fictional locations published. On phone and desktop the status check showed the first Published and the second Draft. Completing the second left one revision per location and the original publication time intact. |
| Reuse a week that conflicts with a saved shift | The Owner sees the source, destination and scope, can cancel, and returns to their selected location and By person view. | On phone a saved template contained two shifts. The existing overlapping assignment remained in place, the other shift was copied, and the result named both the employee and the reason for the skip. The Owner archived the test template. On desktop the previous-week copy reproduced the same overlap. |
| Decide time off and arrange cover | The Owner sees the saved decision and the remaining staffing obligation. The Employee can see the approved request. | Both roles read the result independently. The published assignment stayed in place until the Owner took a coverage action. |
| Share a pay statement | The Owner selects an employee and shares an already-issued PDF. Earlier NEVORA records have their own history. | The Owner shared a 1,323-byte issued PDF and downloaded identical bytes. Independent recipient isolation and retry checks are recorded in the release handoff. A later browser pass found payment instructions in a historical record and removed them in external mode. |
| Maintain the team and business settings | The Owner can create, edit, deactivate and reactivate employees, manage positions and locations, and see why a week has no published hours. | Phone text now wraps at 200%. An unpublished week, a published empty week and a published eight-hour assignment were checked separately. [Team and Settings inspection](2026-11-29-team-settings-verification.md) |
| Investigate recorded time in Insights | The period stays with the report and its Timecards fallback. The report distinguishes missing schedule information from zero hours. | Custom and preset periods, CSV and the print action were exercised. Spanish recovery uses the product’s name for reports. |
| Recover access, configure a tablet or change a company-wide rule | These flows have distinct device, authorization and saved-state requirements. | Inventory and an opened form are recorded separately from a saved change. Physical enrollment and real message delivery require their respective endpoints. |

## What counts as evidence

The route inventory records visible words, controls, role, viewport and final URL. An interaction requires the actual control, the matching result on screen and any relevant return path. A saved change needs a fresh read. A menu opening, a loading screen, a simulated response or a row counted in an inventory cannot establish that the associated job works. The task ledgers capture these separately. Programmatic checks use fictional accounts and records.

Research for Availability used how scheduling products expose the relevant employee's hours while an owner is choosing whom to assign. The user-row behavior is tested independently against NEVORA's submission rules. [Deputy](https://help.deputy.com/hc/en-au/articles/4658282900111-Add-update-or-delete-your-team-member-s-availability-and-unavailability) · [When I Work](https://help.wheniwork.com/articles/user-view-reference-guide/)

Mobbin's Zoho CRM example keeps the calendar and its user views together. It informed the navigation review. NEVORA's staffing and approval behavior comes from its own scheduling rules. [Calendar example](https://mobbin.com/flows/76109d5b-ea94-499b-8eb0-fdefb3a20ec4?tab=screens)

Aboard's time-off flow keeps the request visible after a decision and replaces the pending actions with an Approved status. NEVORA also needs to show whether a published shift still needs coverage. [Aboard time-off decision](https://mobbin.com/flows/3fdca422-6902-4130-9a31-04ee84a15993?tab=screens)

A late clock-in requires establishing whether the person is coming in. A completed shift with missing time requires a timecard review. Deputy describes contacting the late employee from the current shift, and When I Work documents a distinct attendance notice once the shift has ended. This informed the split in Things to do. [Deputy’s last-minute scheduling guide](https://help.deputy.com/hc/en-au/articles/5943784368655-How-do-I-manage-last-minute-changes-to-the-schedule) · [When I Work attendance notices](https://help.wheniwork.com/articles/attendance-notices-computer/)
