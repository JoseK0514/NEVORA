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
| Review recorded hours | A previous week showed nine ready timecards with no time alongside zero to approve. | Investigation is open. Recorded hours, unresolved missing punches and an intentionally confirmed zero need distinct actions and counts. |

## What counts as evidence

The route inventory records visible words, controls, role, viewport and final URL. An interaction requires the actual control, the matching result on screen and any relevant return path. A saved change needs a fresh read. A menu opening, a loading screen, a simulated response or a row counted in an inventory cannot establish that the associated job works. The task ledgers capture these separately. Programmatic checks use fictional accounts and records.

Research for Availability used how scheduling products expose the relevant employee's hours while an owner is choosing whom to assign. The user-row behavior is tested independently against NEVORA's submission rules. [Deputy](https://help.deputy.com/hc/en-au/articles/4658282900111-Add-update-or-delete-your-team-member-s-availability-and-unavailability) · [When I Work](https://help.wheniwork.com/articles/user-view-reference-guide/)

Mobbin's Zoho CRM example keeps the calendar and its user views together. It informed the navigation review. NEVORA's staffing and approval behavior comes from its own scheduling rules. [Calendar example](https://mobbin.com/flows/76109d5b-ea94-499b-8eb0-fdefb3a20ec4?tab=screens)

Aboard's time-off flow keeps the request visible after a decision and replaces the pending actions with an Approved status. NEVORA also needs to show whether a published shift still needs coverage. [Aboard time-off decision](https://mobbin.com/flows/3fdca422-6902-4130-9a31-04ee84a15993?tab=screens)
