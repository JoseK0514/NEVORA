# NEVORA first release

The branch starts at `nevora-release-ready` merge `1fdf2c86cfe20348aed6eb08b8fd6fa545300e72` (PR #68). The web app defaults to the first-release profile. It uses the existing Direction B screens, type, icons, copy and role permissions. A separate environment can set `NEXT_PUBLIC_NEVORA_RELEASE_PROFILE=full` at build time to exercise the parent workflows described in the repository's full web guides.

## Customer workflows

| Area | Included |
| --- | --- |
| Setup and access | Assisted company setup, First-week setup, Team, add and recover access for staff, roles and locations, and Help. |
| Schedule | Create, edit, review and publish, including changes to a published week. Copy the previous week for review. Managers can use the existing manual coverage path after overlapping leave or a missed clock-in. |
| Clocker | Pair a shared iPad, use employee PINs, record clock-in, breaks and clock-out, and recover access. |
| Time | Review missing or incorrect punches, resolve corrections, approve and finalize Timecards. Download the standard recorded-hours CSV, including break totals, and recover prior export receipts. |
| Requests and notifications | Employee time-off request and decision history, management decisions and coverage follow-up, and in-app schedule and leave notifications. Shift requests keeps swaps, can’t-work reports, and decision history. When a manager approves a can’t-work report, eligible staff can pick up the released shift. |
| iPhone | Employee access, next shift and weekly schedule, recorded time, corrections, time off, Notifications, Profile, Help and account deletion. The App Store build and its backend still require separate qualification. |
| Availability | Employees set their usual hours and can change one week. Managers review availability and set the weekly deadline. Employees use Time off for a specific date they need off. |

## Owner Settings

| Group | Rows |
| --- | --- |
| Company | Company profile, Locations, Company policies for attendance. |
| Scheduling | Positions, Break types, Time off policies, Scheduling rules. Scheduling rules retain working-hours and staffing inputs, planning week, availability deadline, and swap and assigned-shift coverage policies. |
| Clocker | Clocker tablets, PINs, Shift matching, Clocker recovery. |

Personal access, password, legal documents and Delete account stay under Profile and Help. Management keeps existing server authorization and location scope. Use a workspace configured for PIN-only Clocker. Keep the policies and breaks modules configured for the customer during assisted setup.

## Later releases

Rondo, automatic schedule generation, saved-week templates, Agreed times and its change requests, employee-initiated Offer for cover, unassigned shift posting and bidding, extra-shift applications, broadcast Updates, employee memos, external workforce alerts, payroll processing and statements, provider-specific export layouts, Insights, photo and face verification, branding and feature switches, paid-time accrual review, public self-serve signup, and billing. The branch uses feature gates and the existing data model. Assisted owner activation remains available for provisioned companies. Previously saved scheduling restrictions still apply when validating shifts.

## Release verification

Rehearse a fresh fictional workspace through publication, changed shift, overlapping leave, manual coverage, shared-iPad punch and break, employee correction, approval and finalization, and CSV reconciliation. Check in-app events as the affected employee and repeat scoped actions as a location Manager. Use a physical iPhone and iPad for the final release candidate. The store submission also needs the production signing identity, published privacy and support URLs, functioning deletion, and an accessible fictional reviewer account. The Fuel QA deployment for PR #73 is a different build.
