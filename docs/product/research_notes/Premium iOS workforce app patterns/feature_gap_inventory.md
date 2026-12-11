# Feature gap inventory: web first release (origin/nevora-first-release) vs the iPhone app (77e42f4e8), Owner and Employee

Method: code read of `origin/nevora-first-release` (`src/lib/first-release.ts` deferredPaths lines 6-22,
`src/lib/workspace-presentation/modules.ts` releaseModules, `src/lib/feature-flags.ts`,
`docs/handoffs/2026-12-03-nevora-first-release.md`) against `native/ios-employee/App/Screens/*`, the Kit and
`src/app/api/mobile/v1/**` on HEAD. Managers are out of scope (the app serves Owners and Employees).

## Switched off in the web first release (the app needs nothing here)
Cover offers, open-shift posting and shift requests, Updates, payroll and pay statements, my-pay, paid-time export,
memos, device alerts, AI manager, availability agreement, request agreements, settings branding/features/activity/
payroll/clocker photos/time-off accrual, a person's pay and restrictions. Web /onboarding and billing are also off; the
app is ahead of the web with native Owner signup, the planned Apple subscription, and the Owner Today card (hidden on
the web in the first release).

## Owner: on in the first release, missing or partial in the app (most used on a phone first)
1. Schedule: week/day view, add/edit/delete shift, publish (today a Safari handoff, OwnerViews.swift:233-243)
2. Find cover after approving a can't-work (/schedule/coverage; native approve returns only `done`)
3. Notifications inbox (web on; /api/mobile/v1/notifications blocked in first release; plan phase 4)
4. Approve and finalize timecards (/app/timecards)
5. Fix someone's time; Clocker recovery review
6. Help someone sign in: reset password or Clocker PIN; set a Clocker PIN (/employees/[id]/clocker-pin, /account-recovery)
7. Decided request history (Safari handoff, OwnerRequestsView.swift:101-103)
8. Copy previous week and publish (api/schedule-copy is PREVIOUS_WEEK only)
9. Team availability and weekly deadline
10. Recorded-hours CSV export (/app/payroll-export standard)
11. A person's time-off balance and adjustments
12. Own profile edit and password change (plan phase 5)
13. Clocker tablet setup, PINs, shift matching (text-only handoff, OwnerViews.swift:107)
14. Make someone Lead/Manager; reactivate a Manager
15. Settings: locations, positions, breaks, time-off policies, company policies, scheduling rules, shift times
16. Roster import (availability unclear: rosterImportAvailable)
Partial: Owner Home lacks Things to do, timecard-review row and first-week setup steps beyond Team. Help lacks the
role-specific how-to content.

## Employee: missing
In-app notifications; edit contact details; change password; calendar subscription (/app/profile/calendar); role-specific
Help; passkeys (if NEXT_PUBLIC_NEVORA_PASSKEYS is on); language switch (app follows iOS language). Employee schedule,
swaps/cover, pickup, time off, availability, my time and corrections, requests are Done (pickup still needs an
end-to-end test).

## Web handoffs in the app today
Open Safari: OwnerViews.swift:233-243 (Schedule), OwnerRequestsView.swift:101-103 (Decided requests),
SignInView.swift:293 (Managers). Text only: OwnerViews.swift:107 (Clocker), OwnerRequestsView.swift:272, 273, 424
(can't approve here), PausedView.swift:48 (remove people on the web).

## Also not yet built (plan phases)
Phase 3 day 31 and Apple subscription; phase 5 sole-Owner workspace closure; phase 6 App Store readiness (privacy
manifest, review notes, reviewer accounts, signed build, hosted QA).
