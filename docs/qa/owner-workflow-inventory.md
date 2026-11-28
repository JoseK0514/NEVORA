# Owner workflow inventory

The November 28 Collab baseline contains 108 checklist entries across 84 signed-in page modules. The catalogue has 80 Owner workflows, 7 access checks and 21 connected journeys. The 440 original walkthrough prompts are review coverage, not a test count. Each row below uses the baseline route and identifies the proposed permanent home. The dashboard contains the individual desktop and phone checks, plus new Owner Requests and earned-time walkthroughs. The added accrual row is marked separately from the 108 baseline entries.

The review tracks history separately from the attention list. A record marked approved can disappear from Home and remain accessible in Requests. A gated payroll, updates or Rondo route in this list does not establish that a given company has it enabled.

| ID | Task | Baseline entry | Business outcome or example task | Canonical home and treatment |
|---|---|---|---|---|
| B1 | Home | `/app` | Check the first-week setup steps and return after completing one | Home. Keep overview |
| X1 | Global navigation | `/app` | Use the desktop sidebar and phone tabs to reach each main area | Navigation. Keep navigation and overflow |
| X2 | Who’s working | `/app?view=attendance` | Open attendance from Home and check who is clocked in, on break or expected | Time / Live attendance. Link from Home |
| X3 | Team hours this week | `/app?view=team` | Choose the week and inspect scheduled hours against individual targets | Schedule. Link from Home and keep week |
| X4 | Home activity | `/app?view=activity` | Change the activity week and inspect entries grouped by day | Schedule / Activity. Show the relevant publication period and link from Home. |
| B2 | More | `/app/more` | Open each available menu destination and return | Navigation. Keep navigation and overflow |
| B3 | Notifications | `/app/notifications` | Switch between All and Needs action | Notifications. Bell preview and full history |
| B4 | Things to do | `/app/inbox` | Open coverage gaps, open shifts and missed clock-ins | Home / Things to do. Actionable work across sections |
| B6 | Updates | `/app/updates` | Open the list and select a message | Team / Updates. Keep company communications |
| B7 | Update detail | `/app/updates/[id]` | Read the update and its intended audience | Team / Updates. Keep company communications |
| B8 | Compose an update | `/app/updates/compose` | Choose an announcement, shift note, important update or today’s team | Team / Updates. Keep company communications |
| B9 | Help | `/app/help` | Expand the Owner help topics | Help. Keep searchable support |
| B11 | Page not found | `/app/[...missing]` | Open an unknown signed-in path and use the recovery navigation | Recovery. Show on failed navigation or lost access |
| C1 | Schedule | `/app/schedule` | Move between weeks and return to the current week | Schedule. Keep with week, roster and coverage |
| C2 | Add shifts | `/app/schedule/new` | Select an employee, location, position, date and times | Schedule. Keep with week, roster and coverage |
| C3 | Review a replacement | `/app/schedule/new?review=` | Open from a real Find cover candidate | Schedule. Keep with week, roster and coverage |
| C4 | Edit shift | `/app/schedule/edit` | Open an existing shift and check the saved fields | Schedule. Keep with week, roster and coverage |
| C5 | Find cover | `/app/schedule/coverage` | Choose the coverage need and inspect available candidates | Schedule. Keep with week, roster and coverage |
| C6 | Build and publish | `/app/schedule/publish` | Check selected week and draft locations | Schedule. Keep with week, roster and coverage |
| C7 | Week templates | `/app/schedule/templates` | Save the current week with a valid name | Schedule. Keep with week, roster and coverage |
| X5 | Saved template editor | `/app/schedule/templates?week=[week]&template=[templateId]` | Inspect all shifts grouped by day and filter to one day | Schedule. Keep with week, roster and coverage |
| C8 | Copy receipt | `/app/schedule/copy-receipt` | Compare copied shifts, warnings and skipped rows | Schedule. Keep with week, roster and coverage |
| C9 | Scheduling rules | `/app/schedule/settings` | Change the planning week’s start day | Schedule / Rules. Link from Settings |
| C10 | Team availability | `/app/availability` | Move between weeks and review the deadline | Schedule / Availability. Surface agreements and gaps |
| C12 | Shift requests | `/app/exchange` | Inspect swap, coverage and can’t-work requests | Requests. Persistent records and decisions |
| C13 | Open shifts | `/app/exchange/open-shifts` | Inspect the dates, locations, positions and status of posted shifts | Schedule. Keep with week, roster and coverage |
| D1 | Timecards | `/app/timecards` | Choose a period, location and employee | Time / Timecards. Keep corrections with time records |
| D2 | Time corrections | `/app/timecards/corrections` | Review pending corrections and their original entries | Time / Timecards. Keep corrections with time records |
| D3 | Request a correction for someone | `/app/timecards/corrections/new/[employeeId]` | Select an entry, break or missing-time correction | Time / Timecards. Keep corrections with time records |
| D5 | Clocker recovery | `/app/clocker-recovery` | Enter the original punch reference and check invalid-reference validation | Time / Clocker. Operational recovery |
| E1 | Time off requests | `/app/requests` | Open Waiting, Approved and Declined and check that switching is responsive | Requests. Persistent records and decisions |
| F1 | Team directory | `/app/employees` | Search by name or employee ID and clear the search | Team. Person-specific record and actions |
| F2 | Add employee | `/app/employees/new` | Enter identity, contact details, role and main location | Team. Person-specific record and actions |
| F3 | Import a staff list | `/app/employees/import` | Download the CSV template or paste a list | Team. Person-specific record and actions |
| F4 | Employee profile | `/app/employees/[employeeId]` | Open profiles for an Owner, Manager, Lead and Employee | Team. Person-specific record and actions |
| F5 | Employee pay rates | `/app/employees/[employeeId]/pay` | Compare current and future rates across locations | Team. Person-specific record and actions |
| F6 | Scheduling agreements | `/app/employees/[employeeId]/restrictions` | Inspect current and future restrictions | Team. Person-specific record and actions |
| F7 | Time off balances | `/app/employees/[employeeId]/time-off` | Review balances by policy and ledger history | Team. Person-specific record and actions |
| F8 | Employee Clocker PIN | `/app/employees/[employeeId]/clocker-pin` | Set a PIN for an eligible employee | Team. Person-specific record and actions |
| F9 | Help someone sign in | `/app/account-recovery` | Search for and identify the person | Team / Access. Contextual account recovery |
| G1 | Payroll overview | `/app/payroll` | Check the current period, payday and missing pay periods | Payroll. Keep with pay run and period |
| G2 | Prepare payroll | `/app/payroll/prepare` | Select the pay period and confirm the payday | Payroll. Keep with pay run and period |
| G3 | Review payroll | `/app/payroll/review` | Compare the reviewed revision, people and provider amounts | Payroll. Keep with pay run and period |
| G4 | People in payroll | `/app/payroll/people` | Check who is included in the selected run | Payroll. Keep with pay run and period |
| G5 | Fix payroll | `/app/payroll/fix` | Open each blocker and follow its source | Payroll. Keep with pay run and period |
| G6 | Import payroll amounts | `/app/payroll/import` | Select the supported provider file | Payroll. Keep with pay run and period |
| G7 | Payroll history | `/app/payroll/history` | Open prior runs and revisions | Payroll. Keep with pay run and period |
| G8 | Time exports | `/app/payroll-export` | Choose a period and review recorded and finalized hours | Time / Exports. Link from Payroll with period and permissions |
| G9 | Paid time export | `/app/payroll-export/paid-time` | Review the period population and finalized timecards | Time / Exports. Link from Payroll with period and permissions |
| G10 | My pay | `/app/my-pay` | Review the Owner’s own next payday and period | Account / My pay. Only for own accessible statements |
| H1 | Rondo AI | `/app/ai-manager` | Refresh the live briefing and verify its data window | Rondo. Optional tool with explicit source and limitations |
| H2 | Weekly plan | `/app/ai-manager/weekly` | Choose the week, locations and planning mode | Rondo. Optional tool with explicit source and limitations |
| H3 | Business records | `/app/ai-manager/business` | Upload JSON or map CSV fields | Rondo. Optional tool with explicit source and limitations |
| H4 | Company knowledge | `/app/ai-manager/knowledge` | Write or edit the business profile | Rondo. Optional tool with explicit source and limitations |
| H5 | Insights | `/app/reports` | Switch between this week, last week, 30 days and a custom period | Reports. Keep scoped reports and underlying records |
| H6 | Christmas bonus hours | `/app/reports/christmas-bonus` | Select a bonus year and review finalized hours | Reports. Keep scoped reports and underlying records |
| I1 | Owner profile | `/app/profile` | Review identity, company, access and time zone | Account. Personal preferences, access and recovery |
| I2 | Privacy and terms from Profile | `/app/profile/[document]` | Open both signed-in document paths and verify the Owner lands in the privacy section | Account. Personal preferences, access and recovery |
| I4 | Device alerts | `/app/profile/device-alerts` | Follow Device alerts to the Owner’s profile section | Account. Personal preferences, access and recovery |
| I5 | Passkeys | `/app/profile/passkeys` | Open the Owner’s passkey section | Account. Personal preferences, access and recovery |
| I6 | Delete my account | `/app/account/delete` | Read what will be deleted, what the company keeps and the retention detail | Account. Personal preferences, access and recovery |
| J1 | Settings | `/app/settings` | Open the Company, Scheduling, Clocker and Pay destinations | Settings. Configuration by company or device |
| J2 | Company profile | `/app/settings/workspace` | Edit and save the business name | Settings. Configuration by company or device |
| J3 | Branding | `/app/settings/branding` | Choose a suggested color or enter a custom hex color | Settings. Configuration by company or device |
| J4 | Features and team terms | `/app/settings/features` | Review the time off, marketplace, updates, pay statements and breaks modules | Settings. Configuration by company or device |
| J5 | Locations | `/app/settings/locations` | Search locations and inspect active or inactive status | Settings. Configuration by company or device |
| J6 | Add location | `/app/settings/locations/new` | Enter the location name and short name | Settings. Configuration by company or device |
| J7 | Edit location | `/app/settings/locations/[locationId]` | Change the name and short name | Settings. Configuration by company or device |
| J8 | Positions | `/app/settings/positions` | Add a position and check duplicate-name validation | Settings. Configuration by company or device |
| J9 | Break types | `/app/settings/breaks` | Inspect rest and meal break types shown on the tablet | Settings. Configuration by company or device |
| OWNER-PTO-ACCRUAL (added) | Paid time accrual | `/app/settings/time-off/accrual` | Owner verifies finalized period evidence, previews, deliberately posts, and recovers immutable receipts including zero awards | Time off policies. Existing statutory review blocks remain enforced |
| J10 | Time off policies | `/app/settings/time-off` | Add vacation, sick or a custom policy | Settings. Configuration by company or device |
| J11 | Company policies | `/app/settings/company-policies` | Review company defaults and location overrides | Settings. Configuration by company or device |
| J12 | Payroll settings | `/app/settings/payroll` | Set pay frequency, first period, payday and reminder window | Settings. Configuration by company or device |
| J13 | Clocker tablets | `/app/settings/clocker` | Register a named tablet at an active location | Settings. Configuration by company or device |
| J14 | Shift matching | `/app/settings/clocker/matching` | Check the current early clock-in grace | Settings. Configuration by company or device |
| J15 | Clocker punch photos | `/app/settings/clocker/photos` | Review the photo requirement for punches | Settings. Configuration by company or device |
| J16 | Punch photo review | `/app/settings/clocker/photos/review` | List available punch photos | Time / Clocker / Photos. Operational review with scoped access |
| J17 | Clocker PIN inventory | `/app/settings/clocker/pins` | Review who has a PIN and who still needs one | Time / Clocker / PINs. Operational inventory with Team shortcuts |
| J18 | Billing and recovery | `/app/billing` | Review business, plan and billing status | Settings / Billing. Keep conditional account administration |
| X6 | Activity log | `/app/settings/activity` | Inspect the actor, time, location and week for a recorded change | Settings / Activity log. Admin audit trail |
| B5 | Employee requests entry | `/app/requests/hub` | Follow the employee requests link as an Owner and use the offered Things to do destination | Requests. Replace the Owner detour with direct access to review and history. Preserve the employee entry. |
| B10 | Restricted destination | `/app/restricted` | Inspect the signed-in access notice and its return action | Recovery. Show on failed navigation or lost access |
| C11 | Employee availability agreement entry | `/app/availability/agreement` | Open the employee agreement URL as an Owner and verify the return to team availability | Employee workspace. Keep employee semantics and explain owner landing |
| C14 | Employee swap entry | `/app/exchange/swap` | Open the employee swap form directly and verify the Owner returns to shift-request review | Employee workspace. Keep employee semantics and explain owner landing |
| C15 | Employee call-out entry | `/app/exchange/callout` | Open the employee call-out form directly and verify the Owner returns to shift-request review | Employee workspace. Keep employee semantics and explain owner landing |
| D4 | Employee time entry | `/app/my-time` | Check that the personal-time route explains the Owner’s route to team timecards | Employee workspace. Keep employee semantics and explain owner landing |
| I3 | Employee calendar subscription entry | `/app/profile/calendar` | Open the personal calendar route as an Owner and check the notice and link to Profile | Employee workspace. Keep employee semantics and explain owner landing |
| A1 | Company entry | `/` | Open the company root while signed in and signed out and check the destination | Account access and onboarding. Contextual entry, outside daily menu |
| A2 | Sign in | `/login` | Sign in with the company ID and password | Account access and onboarding. Contextual entry, outside daily menu |
| A3 | Mobile welcome | `/welcome` | Check first-run entry to the phone app | Account access and onboarding. Contextual entry, outside daily menu |
| A4 | Forgot access | `/forgot-access` | Request recovery and inspect the response and sign-in link | Account access and onboarding. Contextual entry, outside daily menu |
| A5 | Reset access | `/reset-access` | Set a new password from a valid test link | Account access and onboarding. Contextual entry, outside daily menu |
| A6 | Invited account activation | `/activate` | Open a test invitation and choose a password | Account access and onboarding. Contextual entry, outside daily menu |
| A7 | Access help topics | `/access-help/[[...topic]]` | Read the topic-specific guidance and follow the relevant recovery link | Account access and onboarding. Contextual entry, outside daily menu |
| A8 | New business sign-up | `/onboarding` | Open the new-business path when admission is enabled | Account access and onboarding. Contextual entry, outside daily menu |
| A9 | Verify business email | `/onboarding/verify` | Open the verification link and check success or expiry | Account access and onboarding. Contextual entry, outside daily menu |
| A10 | Activate business | `/onboarding/activate` | Review the business, location and Owner details | Account access and onboarding. Contextual entry, outside daily menu |
| A11 | Privacy policy | `/privacy` | Read the current public privacy policy and language links | Public or billing journey. Keep outside daily owner menu |
| A12 | Terms | `/terms` | Open the terms from the Owner’s account links and check return navigation | Public or billing journey. Keep outside daily owner menu |
| A13 | Support | `/support` | Check the public support information and contact action | Public or billing journey. Keep outside daily owner menu |
| A14 | Account deletion information | `/account-deletion` | Read the public request instructions and compare the signed-in deletion path | Public or billing journey. Keep outside daily owner menu |
| A15 | Plans | `/pages/plans` | Review available plans and the billing handoff | Public or billing journey. Keep outside daily owner menu |
| A16 | Central billing | `/pages/nevora-billing` | Inspect the English billing entry and checkout handoff | Public or billing journey. Keep outside daily owner menu |
| A17 | Checkout return | `/pages/nevora-billing-return` | Review the post-checkout return and recheck the company billing state | Public or billing journey. Keep outside daily owner menu |
| A18 | Facturación | `/pages/es-facturacion` | Check the Spanish billing entry and its payment handoff | Public or billing journey. Keep outside daily owner menu |
| A19 | Pago | `/pages/es-pago` | Check the Spanish payment page and return link | Public or billing journey. Keep outside daily owner menu |
| K1 | Connected tablet walkthrough | `/clocker/[location]` | Redeem a fresh Owner-issued setup code on the intended tablet | Shared tablet. Separate device context |
| K15 | Paused tablet | `/clocker/access/paused` | Inspect the paused-workspace notice on a connected tablet | Shared tablet. Separate device context |

## Route coverage

The list below comes from the Git tree at `8b7286bb`. Drawers and recovery pages are included. Filesystem presence proves a source route. Role, site scope and feature settings govern live access.

- [/app/@sheet/(.)exchange/callout/page.tsx](../../src/app/app/@sheet/(.)exchange/callout/page.tsx)
- [/app/@sheet/(.)exchange/swap/page.tsx](../../src/app/app/@sheet/(.)exchange/swap/page.tsx)
- [/app/@sheet/page.tsx](../../src/app/app/@sheet/page.tsx)
- [/app/[...missing]/page.tsx](../../src/app/app/[...missing]/page.tsx)
- [/app/account-recovery/page.tsx](../../src/app/app/account-recovery/page.tsx)
- [/app/account/delete/page.tsx](../../src/app/app/account/delete/page.tsx)
- [/app/ai-manager/business/page.tsx](../../src/app/app/ai-manager/business/page.tsx)
- [/app/ai-manager/knowledge/page.tsx](../../src/app/app/ai-manager/knowledge/page.tsx)
- [/app/ai-manager/page.tsx](../../src/app/app/ai-manager/page.tsx)
- [/app/ai-manager/weekly/page.tsx](../../src/app/app/ai-manager/weekly/page.tsx)
- [/app/availability/agreement/page.tsx](../../src/app/app/availability/agreement/page.tsx)
- [/app/availability/page.tsx](../../src/app/app/availability/page.tsx)
- [/app/billing/page.tsx](../../src/app/app/billing/page.tsx)
- [/app/clocker-recovery/page.tsx](../../src/app/app/clocker-recovery/page.tsx)
- [/app/employees/[employeeId]/clocker-pin/page.tsx](../../src/app/app/employees/[employeeId]/clocker-pin/page.tsx)
- [/app/employees/[employeeId]/page.tsx](../../src/app/app/employees/[employeeId]/page.tsx)
- [/app/employees/[employeeId]/pay/page.tsx](../../src/app/app/employees/[employeeId]/pay/page.tsx)
- [/app/employees/[employeeId]/restrictions/page.tsx](../../src/app/app/employees/[employeeId]/restrictions/page.tsx)
- [/app/employees/[employeeId]/time-off/page.tsx](../../src/app/app/employees/[employeeId]/time-off/page.tsx)
- [/app/employees/import/page.tsx](../../src/app/app/employees/import/page.tsx)
- [/app/employees/new/page.tsx](../../src/app/app/employees/new/page.tsx)
- [/app/employees/page.tsx](../../src/app/app/employees/page.tsx)
- [/app/exchange/callout/page.tsx](../../src/app/app/exchange/callout/page.tsx)
- [/app/exchange/open-shifts/page.tsx](../../src/app/app/exchange/open-shifts/page.tsx)
- [/app/exchange/page.tsx](../../src/app/app/exchange/page.tsx)
- [/app/exchange/swap/page.tsx](../../src/app/app/exchange/swap/page.tsx)
- [/app/help/page.tsx](../../src/app/app/help/page.tsx)
- [/app/inbox/page.tsx](../../src/app/app/inbox/page.tsx)
- [/app/more/page.tsx](../../src/app/app/more/page.tsx)
- [/app/my-pay/page.tsx](../../src/app/app/my-pay/page.tsx)
- [/app/my-time/page.tsx](../../src/app/app/my-time/page.tsx)
- [/app/notifications/page.tsx](../../src/app/app/notifications/page.tsx)
- [/app/page.tsx](../../src/app/app/page.tsx)
- [/app/payroll-export/page.tsx](../../src/app/app/payroll-export/page.tsx)
- [/app/payroll-export/paid-time/page.tsx](../../src/app/app/payroll-export/paid-time/page.tsx)
- [/app/payroll/fix/page.tsx](../../src/app/app/payroll/fix/page.tsx)
- [/app/payroll/history/page.tsx](../../src/app/app/payroll/history/page.tsx)
- [/app/payroll/import/page.tsx](../../src/app/app/payroll/import/page.tsx)
- [/app/payroll/page.tsx](../../src/app/app/payroll/page.tsx)
- [/app/payroll/people/page.tsx](../../src/app/app/payroll/people/page.tsx)
- [/app/payroll/prepare/page.tsx](../../src/app/app/payroll/prepare/page.tsx)
- [/app/payroll/review/page.tsx](../../src/app/app/payroll/review/page.tsx)
- [/app/profile/[document]/page.tsx](../../src/app/app/profile/[document]/page.tsx)
- [/app/profile/calendar/page.tsx](../../src/app/app/profile/calendar/page.tsx)
- [/app/profile/device-alerts/page.tsx](../../src/app/app/profile/device-alerts/page.tsx)
- [/app/profile/page.tsx](../../src/app/app/profile/page.tsx)
- [/app/profile/passkeys/page.tsx](../../src/app/app/profile/passkeys/page.tsx)
- [/app/reports/christmas-bonus/page.tsx](../../src/app/app/reports/christmas-bonus/page.tsx)
- [/app/reports/page.tsx](../../src/app/app/reports/page.tsx)
- [/app/requests/hub/page.tsx](../../src/app/app/requests/hub/page.tsx)
- [/app/requests/page.tsx](../../src/app/app/requests/page.tsx)
- [/app/restricted/page.tsx](../../src/app/app/restricted/page.tsx)
- [/app/schedule/copy-receipt/page.tsx](../../src/app/app/schedule/copy-receipt/page.tsx)
- [/app/schedule/coverage/page.tsx](../../src/app/app/schedule/coverage/page.tsx)
- [/app/schedule/edit/page.tsx](../../src/app/app/schedule/edit/page.tsx)
- [/app/schedule/new/page.tsx](../../src/app/app/schedule/new/page.tsx)
- [/app/schedule/page.tsx](../../src/app/app/schedule/page.tsx)
- [/app/schedule/publish/page.tsx](../../src/app/app/schedule/publish/page.tsx)
- [/app/schedule/settings/page.tsx](../../src/app/app/schedule/settings/page.tsx)
- [/app/schedule/templates/page.tsx](../../src/app/app/schedule/templates/page.tsx)
- [/app/settings/activity/page.tsx](../../src/app/app/settings/activity/page.tsx)
- [/app/settings/branding/page.tsx](../../src/app/app/settings/branding/page.tsx)
- [/app/settings/breaks/page.tsx](../../src/app/app/settings/breaks/page.tsx)
- [/app/settings/clocker/matching/page.tsx](../../src/app/app/settings/clocker/matching/page.tsx)
- [/app/settings/clocker/page.tsx](../../src/app/app/settings/clocker/page.tsx)
- [/app/settings/clocker/photos/page.tsx](../../src/app/app/settings/clocker/photos/page.tsx)
- [/app/settings/clocker/photos/review/page.tsx](../../src/app/app/settings/clocker/photos/review/page.tsx)
- [/app/settings/clocker/pins/page.tsx](../../src/app/app/settings/clocker/pins/page.tsx)
- [/app/settings/company-policies/page.tsx](../../src/app/app/settings/company-policies/page.tsx)
- [/app/settings/features/page.tsx](../../src/app/app/settings/features/page.tsx)
- [/app/settings/locations/[locationId]/page.tsx](../../src/app/app/settings/locations/[locationId]/page.tsx)
- [/app/settings/locations/new/page.tsx](../../src/app/app/settings/locations/new/page.tsx)
- [/app/settings/locations/page.tsx](../../src/app/app/settings/locations/page.tsx)
- [/app/settings/page.tsx](../../src/app/app/settings/page.tsx)
- [/app/settings/payroll/page.tsx](../../src/app/app/settings/payroll/page.tsx)
- [/app/settings/positions/page.tsx](../../src/app/app/settings/positions/page.tsx)
- [/app/settings/time-off/page.tsx](../../src/app/app/settings/time-off/page.tsx)
- [/app/settings/workspace/page.tsx](../../src/app/app/settings/workspace/page.tsx)
- [/app/timecards/corrections/new/[employeeId]/page.tsx](../../src/app/app/timecards/corrections/new/[employeeId]/page.tsx)
- [/app/timecards/corrections/page.tsx](../../src/app/app/timecards/corrections/page.tsx)
- [/app/timecards/page.tsx](../../src/app/app/timecards/page.tsx)
- [/app/updates/[id]/page.tsx](../../src/app/app/updates/[id]/page.tsx)
- [/app/updates/compose/page.tsx](../../src/app/app/updates/compose/page.tsx)
- [/app/updates/page.tsx](../../src/app/app/updates/page.tsx)
