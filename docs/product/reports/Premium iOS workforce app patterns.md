# Bring the schedule native, then own the Lock Screen

NEVORA's iPhone app already covers nearly all of the Employee side of the web first release, but the Owner side is still a companion: **16 Owner jobs that are on in the web first release are missing or partial in the app**, led by building and publishing the schedule (today a Safari handoff), finding cover after a can't-work, approving timecards and fixing someone's time. Three items block an App Store launch whatever else ships. The first is **Apple in-app purchase for the day-31 conversion**, because the app lets an Owner create a company and start a trial, so it must sell the plan through IAP under guideline 3.1.1. The second is **complete in-app account deletion**, because the current build tells a last Owner to email support, which Apple's deletion guidance rules out. The third is **push notifications**: the mobile notifications API is blocked in the first release, and without push the Employee app can't do its core job. Competitors converge on one phone grammar (week grid, floating +, publish with a change summary, a single requests queue, status counts on the manager home), so matching it is parity, not distinction. The open lane is native iOS depth. None of the eight competitors studied shows evidence of Live Activities, App Intents/Shortcuts, push-updated widgets or actionable approval notifications, and the NEVORA app uses none of StoreKit, WidgetKit, ActivityKit, App Intents, notification categories, Face ID or Core Location today. The recommended sequence has four phases. Phase 0 clears the three blockers and App Store readiness. Phase 1 makes Schedule a native Owner tab. Phase 2 adds a native layer built on one App Intents foundation. Phase 3 adds premium enhancements. About ten product decisions need Jose before Phase 0 and Phase 2 can be specified.

## Sixteen Owner jobs still run on the web; Employees need only five things

The inventory compares the web first release (`origin/nevora-first-release`, head `01a0471f9`: `src/lib/first-release.ts` deferred paths, `src/lib/workspace-presentation/modules.ts`, `src/lib/feature-flags.ts`) with the iPhone app on `claude/ios-employee-swiftui` at `77e42f4e8` (`native/ios-employee/App/Screens/*`, the Kit, and `src/app/api/mobile/v1/**`). Managers are out of scope: the app serves Owners and Employees, and a Manager who signs in is sent to the web (`SignInView.swift:293`).

### On in the web first release, missing or partial in the app (Owner)

Ordered by how often an Owner needs it on a phone first.

| # | Owner job (web route or evidence) | App today | Phone-first value |
|---|---|---|---|
| 1 | Schedule: week/day view, add, edit or delete a shift, publish | Safari handoff (`OwnerViews.swift:233-249`); Owner tabs are Home · Requests · More (`OwnerViews.swift:4`) | Highest |
| 2 | Find cover after approving a can't-work (`/schedule/coverage`) | Native approve returns only `done`; no cover step | High |
| 3 | Notifications inbox | Missing; `/api/mobile/v1/notifications` blocked in first release (plan phase 4) | High |
| 4 | Approve and finalize timecards (`/app/timecards`) | Missing | High |
| 5 | Fix someone's time; Clocker recovery review | Missing | High |
| 6 | Help someone sign in: reset password or Clocker PIN; set a Clocker PIN (`/employees/[id]/clocker-pin`, `/account-recovery`) | Missing | High |
| 7 | Decided request history | Safari handoff (`OwnerRequestsView.swift:101-109`) | Medium |
| 8 | Copy previous week and publish (`api/schedule-copy`, PREVIOUS_WEEK only) | Missing | Medium |
| 9 | Team availability and the weekly deadline | Missing | Medium |
| 10 | Recorded-hours CSV export (`/app/payroll-export` standard) | Missing | Medium |
| 11 | A person's time-off balance and adjustments | Missing | Medium |
| 12 | Own profile edit and password change | Missing (plan phase 5) | Medium |
| 13 | Clocker tablet setup, PINs, shift matching | Text only: "Set it up on the web" (`OwnerViews.swift:107`) | Low (done once) |
| 14 | Make someone Lead or Manager; reactivate a Manager | Missing | Low; see decisions |
| 15 | Settings: locations, positions, breaks, time-off policies, company policies, scheduling rules, shift times | Missing | Low (set-up work) |
| 16 | Roster import | Missing; availability unclear (`rosterImportAvailable`) | Low |

Two partials sit beside these. Owner Home lacks "Things to do", a timecard-review row and first-week setup steps beyond Team. Help lacks the role-specific how-to content.

### Missing for Employees

The Employee app is close to complete. Schedule, swaps and cover, pickup, time off, availability, my time and corrections, and requests are done; pickup still needs an end-to-end test. Five gaps remain: in-app notifications; editing contact details and changing the password; the calendar subscription (`/app/profile/calendar`); role-specific Help; and passkeys (only if `NEXT_PUBLIC_NEVORA_PASSKEYS` is on). Language follows iOS; a separate in-app switch is listed as missing, though iOS's per-app language setting may be enough (see decisions).

### Switched off on the web too (the app needs nothing now)

These are deferred in the first release, so the app shouldn't build them ahead of the web: cover offers, open-shift posting and shift requests; Updates; payroll and pay statements; my-pay; paid-time export; memos; device alerts; the AI manager; the availability agreement; request agreements; settings for branding, features, activity, payroll, Clocker photos and time-off accrual; and a person's pay and restrictions. Web `/onboarding` and billing are also off. Here the app is ahead of the web, with native Owner signup, the planned Apple subscription and the Owner Today card, which the web hides in the first release.

### Every web handoff in the app today

| Location | Kind | What it says or does |
|---|---|---|
| `OwnerViews.swift:233-249` | Opens Safari | "For now, build and publish the schedule on the web. It opens in Safari." |
| `OwnerRequestsView.swift:101-109` | Opens Safari | "Decided requests · History and every request on the web" |
| `SignInView.swift:293` | Opens Safari | "Managers use NEVORA on the web" |
| `OwnerViews.swift:107` | Text only | "No Clocker is set up yet… Set it up on the web." |
| `OwnerRequestsView.swift:272` | Text only | Shift change can't be approved: "Open it on the web to see why." |
| `OwnerRequestsView.swift:273` | Text only | Fix can't be decided: "The recorded time changed… Check it on the web." |
| `OwnerRequestsView.swift:424` | Text only | "This can't be decided here right now. Open it on the web to see why." |
| `PausedView.swift:48` | Text only | "Choose a larger plan, or remove people on the web, to reopen NEVORA." |
| `AccountSheets.swift:341-343`, `:365-366` | Email | Deletion falls back to "Email support…" (mailto) when unavailable or for a last Owner (`LAST_OWNER`) |

The last row isn't a web handoff in the inventory notes. It comes from reading the code, and it matters most: Apple's deletion guidance says apps "should not require people to make a phone call, send an email, use a chat support flow" to delete an account ([Apple: Offering account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/)).

### Not yet built from the plan phases

Phase 3 covers day 31 and the Apple subscription. Phase 5 covers sole-Owner workspace closure. Phase 6 covers App Store readiness: privacy manifest, review notes, reviewer accounts, a signed build and hosted QA. A code search of `native/ios-employee` finds no use of StoreKit, WidgetKit, ActivityKit, App Intents, `UNNotificationCategory`, LocalAuthentication, Core Location or EventKit. `sensoryFeedback` haptics already appear in 17 files. The deployment target is **iOS 17.0** (`generate-project.py:45`). That matters, because push-updated widgets, AlarmKit and passkey account creation need iOS 26, and Controls need iOS 18.

## Competitors share one phone grammar; native iOS is the open lane

The incumbents score 4.7 to 4.8 on the US App Store ([7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612), [Square Team](https://apps.apple.com/us/app/square-team/id1435368303)). Their written complaints cluster on mobile parity, notification reliability, multi-location views and redesigns for their own sake, not on looks. The patterns below are marked **Parity** (at least one competitor ships it, so it's expected) or **Differentiator** (no evidence that a competitor ships it, or it fixes a named competitor complaint). Several competitor facts come from search summaries of help centers that blocked direct fetching (Deputy, 7shifts and Homebase returned 403 or 401). They point the right way, but they aren't verified screen by screen. Mobbin indexes none of these workforce apps, so the screen references come from field-service, calendar, gig-work and small-business apps.

### Owner Home and Today

The current Owner Home leads with a teal hero and three tiles reading 0 · 0 · 0. A "Your company" card repeats facts the Owner knows, trial status sits at the bottom, and Schedule has no tab. 7shifts spent 2026 on the answer: a mobile Overview with **On, Overdue, Upcoming, Out and Break** blocks that drill into names ([7shifts Overview in mobile](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app)), with pending Shift Pool, Time Off and Availability requests pinned to the top of the Manager Dashboard ([7shifts January 2026](https://kb.7shifts.com/hc/en-us/articles/48003854541587-What-s-New-January-2026)).

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| Replace the zero tiles with a Today strip: on now, late, upcoming, on break. Each count drills into names. When nothing applies, show "—" or one sentence | Parity | [7shifts Overview](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app); [Whatnot Seller Hub](https://mobbin.com/screens/0b02b65b-45de-49f7-a8a8-83fe8ec09be2) |
| "Needs you" block under Today: requests, timecards to approve, unfilled can't-works | Parity | [7shifts January 2026](https://kb.7shifts.com/hc/en-us/articles/48003854541587-What-s-New-January-2026) |
| A collapsible setup checklist until the company is ready: people added, Clocker set up, first week published, plan chosen. It replaces the "Your company" card | Parity | [Shopify "Get ready to sell"](https://mobbin.com/screens/27c8fc98-3a93-4025-90e4-55bba0a7be69); [Jobber Home](https://mobbin.com/screens/7c26cbf3-c152-4731-b827-e411bcbd5cc7) |
| One cross-location "who's working today" list with a location filter | Differentiator (Square Team's named gap) | [Square Team review](https://apps.apple.com/us/app/square-team/id1435368303) |
| Empty states that offer the next step ("Build this week") instead of only "No shifts are scheduled today" | Parity | Current-app critique |
| Trial status as one quiet row near the top ("Free until Jan 4"), not buried | Parity | Current-app critique |
| Owner Home Screen widget, "On now · Late · Approvals waiting", updated by APNs push when server state changes (iOS 26) | Differentiator | [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/); Deputy's manager widget is about 4.7 years old ([Deputy](https://whatsnew.deputy.com/ios-goodies-live-cards-on-home-and-today-widget-6ATRe)) |

Labor cost against sales needs POS data NEVORA doesn't have. Show scheduled against worked hours instead, and don't fake a labor percentage.

### Schedule building and publishing

This is the largest gap and the clearest parity requirement. Connecteam has the most complete phone builder: Day, 3-day, Week and List views; a blue "+" for quick add; templates loaded behind a summary of shift count, hours and people; long-press for select, edit, duplicate and delete; and drag to move or resize ([Connecteam help, Nov 2026](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)). Publishing is a deliberate batched commit everywhere. 7shifts shows change counts by department and role before publishing (version 2026.33.0), and When I Work hatches unpublished shifts and warns that each publish notifies staff, so edit before publishing ([When I Work: Publishing Shifts](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/)). Copying a whole week is mostly a web feature: Deputy copies per day on mobile ([Deputy What's New](https://whatsnew.deputy.com/copy-daily-shifts-in-mobile-supporting-micro-scheduling-3tcYx2)), and Homebase documents week copy for the web ([Homebase support](https://support.joinhomebase.com/hc/en-us/articles/360029533231)). The web first release already has `api/schedule-copy` for the previous week, so a one-tap "Copy last week" with a preview is a cheap differentiator.

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| A **Schedule tab** for Owners with a week strip, a Day/Week/List switch, a position or person filter, and a floating "+" | Parity | [Jobber Day](https://mobbin.com/screens/24ab3c7e-2d5b-4cc2-814a-a19f632407a8), [Jobber List](https://mobbin.com/screens/2ed89ad5-4fb9-4c08-8a4a-fe521a09bfe9); [Connecteam](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management) |
| Day, 3-day and week columns with a "now" line, coloured by position or location (with a text label, never colour alone) | Parity | [Outlook 3-day](https://mobbin.com/screens/f31a7a00-c2da-40ab-aa35-1b92cd641ae5), [Amie week](https://mobbin.com/screens/69b1c69c-76f8-4543-b8f3-b2ce67c7e1ac) |
| Shift detail with status chip, location with Directions, then the two primary actions (Edit, Find cover) and an overflow | Parity | [Jobber request](https://mobbin.com/screens/31d2f003-1b0b-41b4-9e38-a51b2c78353a) |
| A one-sheet shift editor: date, start and end, position, person, location and one Save. It morphs out of the "+" with the iOS 26 zoom transition | Parity (morph: native polish) | [Jobber New job](https://mobbin.com/screens/be53c898-e1ac-43fa-bcb5-2b257c70e901); [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/) |
| Drafts visibly distinct from published shifts (hatching plus a "Draft" label, never colour alone) | Parity | [When I Work](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/) |
| A publish review sheet: number of shifts added, changed and removed, people who'll be notified, then one confirm | Parity | [7shifts App Store](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612); [Connecteam](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management) |
| "Copy last week" with a preview of shifts, hours and people before anything is created | Differentiator | Deputy is per-day only on mobile ([Deputy](https://whatsnew.deputy.com/copy-daily-shifts-in-mobile-supporting-micro-scheduling-3tcYx2)) |
| The week as an editable draft with Undo, Redo and "Restore original" | Differentiator | [Ladder "This Week"](https://mobbin.com/screens/9b260c67-2a4a-40a3-b78b-6e12aa1af807) |
| Conflict warnings in the editor (time off, availability, overlap), computed by the server | Differentiator (no phone source confirms it) | Gap noted in owner research |
| Long-press menu (edit, duplicate, delete); drag to move or resize later | Parity with the leader | [Connecteam](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management) |
| Accessibility: one VoiceOver element per shift ("Tuesday, 9 AM to 5 PM, Server, Main Street, draft"), custom actions, a rotor for conflicts, and a day list in place of the grid at accessibility text sizes | Differentiator (no competitor documents it) | [WWDC25 Accessibility Nutrition Labels](https://developer.apple.com/videos/play/wwdc2025/224/) |

Templates exist at 7shifts, Connecteam and Homebase, but NEVORA's web release only copies the previous week. Templates should wait until the web has them, because the server is the source of truth.

### Shift swaps and cover

Every vendor uses the same state machine. The employee stays responsible until a coworker accepts and, where required, a manager approves. 7shifts labels the in-between state "Awaiting Manager Approval" and records who approved and when ([7shifts KB](https://kb.7shifts.com/hc/en-us/articles/41025687455123-How-to-see-who-Approved-Declined-a-Shift-Trade)). When I Work hides Drop and Swap once the notice window passes ([When I Work Help](https://help.wheniwork.com/articles/getting-your-shifts-covered)), which users experience as missing features. Homebase's October 2026 AI assistant ranks replacements when the schedule changes ([SiliconANGLE](https://siliconangle.com/?p=850756)).

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| Every request card names the next actor and keeps "You're still responsible for this shift until it's approved" visible until it's resolved | Parity | [Homebase shift swapping](https://www.joinhomebase.com/employee-scheduling/shift-swapping) |
| Employee "My week": day tiles with a status per day (Working, Off, Requested off) and a week pager, so the week reads at a glance | Parity | [Garmin workout schedule](https://mobbin.com/screens/6b9b2400-174d-42f9-ba44-eebd8ea64f22) |
| Explain an unavailable option instead of hiding it ("Swaps close 24 hours before start", "No one else is free") | Differentiator (fixes a complaint) | [When I Work Help](https://help.wheniwork.com/articles/getting-your-shifts-covered) |
| Owner: after approving a can't-work, go straight into "Find cover", with candidates ranked by the server on availability, hours this week and position. No AI claim | Parity (Homebase ranks with AI) | [SiliconANGLE](https://siliconangle.com/?p=850756); gap #2 |
| A fast coworker picker that renders names before slower data arrives | Differentiator (WorkJam complaint) | [WorkJam App Store](https://apps.apple.com/us/app/-/id1023931013) |
| Approver name and time on the decided record; a native decided-history list replaces the Safari handoff | Parity | [7shifts KB](https://kb.7shifts.com/hc/en-us/articles/41025687455123-How-to-see-who-Approved-Declined-a-Shift-Trade) |
| Actionable push: an Owner approves or declines a swap from the banner (unlock required); an Employee accepts a direct swap ask | Differentiator | No competitor evidence found; categories and interruption levels per [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10091/) |

Open-shift posting and cover offers are off on the web in the first release, so shift-pool patterns (7shifts "Up for grabs", Connecteam claims) wait for the web.

### Time off and availability

Connecteam shows balances and accepts attachments ([Connecteam App Store](https://apps.apple.com/us/app/connecteam/id1121613912)). Square Team reviewers complain that availability can be set only by weekday, not by date ([Square Team](https://apps.apple.com/us/app/square-team/id1435368303)), and a When I Work reviewer couldn't find the "repeat" control ([When I Work](https://apps.apple.com/us/app/-/id383126470)).

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| Show the remaining balance and the balance after this request inside the time-off form | Parity | [Connecteam](https://apps.apple.com/us/app/connecteam/id1121613912) |
| Weekly availability plus one-off date exceptions, with an explicit "Repeats weekly" control | Differentiator (fixes a complaint) | [Square Team](https://apps.apple.com/us/app/square-team/id1435368303) |
| Owner: team availability for the week, who hasn't submitted, and the deadline, with a reminder action that sends a push | Parity | Gap #9 |
| Owner: a person's balance and adjustments, view and adjust | Parity | Gap #11 |
| Siri or Shortcuts: "Request time off" with a confirmation snippet | Differentiator | [WWDC25 session 281](https://developer.apple.com/videos/play/wwdc2025/281/) |

Accrual settings and the availability agreement are off on the web, so they stay out of the app.

### Timecards and corrections

Deputy lets managers select all pending timesheets and approve them, but unapproving is web-only ([Deputy manager guide](https://help.deputy.com/hc/en-au/articles/4753103029263-Manager-guide-to-the-Deputy-mobile-app)). Homebase reviewers note overtime tags but no flags for early or late punches ([BuddyPunch](https://buddypunch.com/blog/homebase-review/)). 7shifts can notify employees when a manager edits their punches ([7shifts KB](https://kb.7shifts.com/hc/en-us/articles/16345938471699)). One NEVORA fact reshapes this area: **punches happen on the shared Clocker tablet, not on personal phones** ("Today is read-only; punches stay on the Clocker", `OwnerViews.swift:45`, and the only punch route is `src/app/api/clocker/[location]/punch`).

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| Owner timecard queue by week with exception chips (overtime, missed punch, early or late, edited) and a bulk "Approve the rest" after exceptions are cleared | Parity (exception chips fix a Homebase complaint) | [Deputy](https://help.deputy.com/hc/en-au/articles/4753103029263-Manager-guide-to-the-Deputy-mobile-app); [BuddyPunch](https://buddypunch.com/blog/homebase-review/) |
| Undo or unapprove on the phone, when the server allows it | Differentiator | Deputy is web-only |
| Owner "Fix time" sheet and Clocker recovery review, natively | Parity | Gap #5 |
| Employee: a missed-punch banner on Home with one-tap "Request a fix", fed into the same request states as swaps | Parity | [FingerCheck](https://help.fingercheck.com/en/articles/11787454-employees-how-to-submit-a-punch-request-on-mobile-app) |
| Tell the Employee when the Owner edits their time | Parity | [7shifts KB](https://kb.7shifts.com/hc/en-us/articles/16345938471699) |
| Make the Employee Time row's "Fix" a full-size button or a swipe action, and stop repeating the location on every row | Parity | Current-app critique |
| If personal-phone clock-in is ever allowed: When In Use location checked once at clock-in, the server decides, and out-of-area attempts go to the Owner instead of hitting a hard block | Parity | [Connecteam time clock](https://connecteam.com/employee-time-clock-app/); [Homebase 316 m block](https://timeero.com/reviews/homebase-review) |

### Pay

Payroll, pay statements, my-pay and paid-time export are all off on the web, so **the app should show no pay figures in this release**. When pay returns, the trust pattern is clear. Label the figure "Estimated", break it into line items (hours × rate, overtime, tips, breaks), and show the period and an "as of" time, as Square Team does ([Square Team](https://apps.apple.com/us/app/square-team/id1435368303)). Keep official stubs visually distinct. A WorkJam review of the app "occasionally" showing zero hours shows how fast a wrong number destroys trust ([WorkJam](https://apps.apple.com/us/app/-/id1023931013)). The layout references are [DoorDash Dasher week](https://mobbin.com/screens/1371715f-7794-424b-8b4d-00bc11a8b620) and [Cash App earnings](https://mobbin.com/screens/380b2a2b-e241-4dae-8783-5e11691f4209): one large amount, line items with info buttons, then per-day rows. Never put pay in notifications, widgets or Live Activities, because they render on the Lock Screen. What is on now is the Owner's recorded-hours CSV export (gap #10). In the app, it should hand the file to the iOS share sheet, so the Owner can AirDrop or email it to a bookkeeper, which the web can't match on a phone (Parity in function, native polish in delivery). Early pay (Homebase Cash Out, $4.99 instant fee, [Homebase FAQ](https://www.joinhomebase.com/cash-out-faq)) is out of scope.

### Team

The app already adds, edits, deactivates and reactivates people (commit `77e42f4e8`). Square Team lets managers edit team info and resend invites from the phone ([Square Team](https://apps.apple.com/us/app/square-team/id1435368303)), and 7shifts onboards new hires through a shareable link that managers approve (2026.16.0, [7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)). The missing pieces are the "help someone sign in" set (reset a password, reset or set a Clocker PIN), which is Parity and high-frequency for small teams, and an invite shared through the iOS share sheet or as a QR code shown on the Owner's phone, a **Differentiator** for a restaurant where the new hire is standing at the counter. For Employees, "who else is on this shift" is table stakes ([7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612); [WorkJam](https://apps.apple.com/us/app/-/id1023931013)). Contact should never expose personal phone numbers, which When I Work users praise ([When I Work](https://apps.apple.com/us/app/-/id383126470)). Chat isn't in the first release (memos and Updates are off), so don't add it.

### Notifications and inbox

Reliability, not features, drives complaints here. Homebase users reinstalled to get notifications back and report wrong unread counts ([Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)). 7shifts users got texts instead of push and unwanted prompts ([7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)). A Sling user nearly missed a shift after a silent logout ([Sling](https://apps.apple.com/us/app/id922995624)).

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| An in-app inbox split into Needs you (actionable) and Updates (informational), with badge counts that match the server exactly | Parity (exact counts fix a complaint) | [Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379) |
| Notification categories: `SHIFT_REMINDER` (Time Sensitive), `SWAP_REQUEST` and `TIME_OFF_REQUEST` (Owner: Approve or Decline, authentication required), `SCHEDULE_PUBLISHED` (passive; "View week"), `LATE_CLOCK_IN` (Owner; Time Sensitive) | Differentiator | [WWDC21 Time Sensitive](https://developer.apple.com/videos/play/wwdc2021/10091/); [OneSignal](https://documentation.onesignal.com/docs/en/ios-focus-modes-and-interruption-levels) |
| Time Sensitive only for shift-start reminders and late or no-show alerts, never for "schedule published" or marketing | Parity of restraint | [Pushwoosh](https://www.pushwoosh.com/products/time-sensitive-critical-levels/) |
| Thread notifications by location and week so iOS 26 summaries stay readable | Native polish | [Wikipedia: Notification Center](https://en.wikipedia.org/wiki/Notification_Center) (secondary) |
| A "You're signed out, your schedule may be out of date" state on Home and in widgets | Differentiator (fixes the Sling complaint) | [Sling](https://apps.apple.com/us/app/id922995624) |
| Per-category settings inside the app, explaining any company-enforced channel | Parity | [7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612) |

### Onboarding and sign-in

Homebase made phone sign-in primary, added passwordless email with a password fallback (5.24) and added Face ID or Touch ID (5.12) ([Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)). iOS 26 adds a passkey-first account creation API ([WWDC25 session 279](https://developer.apple.com/videos/play/wwdc2025/279/)). No competitor documents the order of its permission prompts, but Connecteam shipped "clearer location prompts" (10.0.1), and complaints about "Always" location and push prompts point to asking just in time.

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| Owner: native signup, already shipped, then the Home setup checklist | Differentiator (web onboarding is off) | Commit `a18a8984c` |
| Employee: invite or Employee ID, then confirm the company and role, then optional Face ID, then Home | Parity | [Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379) |
| Ask for notifications only when the first published schedule or request exists, with a pre-prompt explaining the benefit; ask for calendar subscription after the first published week | Parity | [Connecteam 10.0.1](https://apps.apple.com/us/app/connecteam/id1121613912) |
| Face ID to reopen the app and to confirm destructive Owner actions (delete account, close workspace) | Parity | [Homebase 5.12](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379) |
| Passkeys with password AutoFill fallback, behind the existing server flag | Differentiator (no competitor evidence) | [WWDC25 session 279](https://developer.apple.com/videos/play/wwdc2025/279/) |

Sign in with Apple isn't required while NEVORA uses only its own sign-in. It becomes required, or an equivalent private option does, the moment Google or another social login is added (guideline 4.8, [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)).

### Paywall and the day-31 subscription

Homebase and Deputy sell company plans as auto-renewing IAP (Homebase: Essentials $30, Plus $70, annual $289 and $669.99; Deputy: seat bands such as 10 users for $59.99) ([Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379); [Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)). When I Work, Connecteam, 7shifts, Sling and Square Team are free companions with no purchase UI ([7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)). Because NEVORA's Owner can create a company and start a trial on the iPhone, it belongs in the Homebase/Deputy camp. Guideline 3.1.1 requires IAP to unlock a subscription, and 3.1.3(b) lets web-bought plans work in the app only if the same plans are also sold as IAP ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)). RevenueCat's 2026 benchmarks put 17 to 32-day trials at a 42.5% median conversion against 25.5% for trials of four days or less ([RevenueCat SOSA 2026](https://www.revenuecat.com/state-of-subscription-apps-2026/)). The 30-day trial is in the best band, though those figures are consumer-dominated.

| Pattern for NEVORA | Type | Reference |
|---|---|---|
| A trust-first trial timeline shown before the trial starts: Today · reminder before the end · day 30, with what stops and what it costs. Required by 3.1.1/3.1.2 | Parity | [5 Minute Journal](https://mobbin.com/screens/0b03c06a-63c8-43dd-87ed-58fecc57f0a1), [Jomo](https://mobbin.com/screens/355c903b-4580-4f82-bd8f-0c46195fa434) |
| Plan screen: the billed amount is the largest price ("$X billed yearly"), the monthly equivalent smaller, the trial end as a calendar date, Restore, Terms and Privacy on the screen | Parity (Apple requirement) | [Apple: Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/) |
| Day 31 for Owners: a "trial ended" screen with data intact and read-only, Subscribe (IAP), "Already paid on the web? Refresh" and, US only, an optional "Pay on the web" link. Employees keep the neutral paused state with no price UI (`PausedView`) | Parity | [App Review Guidelines 3.1.1(a)](https://developer.apple.com/app-store/review/guidelines/) |
| One subscription group with tiers; `appAccountToken` set to a server UUID per company; entitlement read from the server (company → plan, status, source `stripe` or `app_store`, expiry), fed by App Store Server Notifications v2 | Parity (engineering) | [Apple subscriptions](https://developer.apple.com/app-store/subscriptions/); [appAccountToken](https://developer.apple.com/documentation/storekit/product/purchaseoption/appaccounttoken(_:)) |
| Block double billing: Stripe-active hides IAP ("Billed on the web"); Apple-active makes the web portal say "Managed by Apple" | Differentiator (trust) | Paywall research §3 |
| Manage subscription by source: `showManageSubscriptions` for Apple ("Billed to the Apple ID of [Owner]"), web for Stripe | Parity | [Apple subscriptions](https://developer.apple.com/app-store/subscriptions/) |
| Account deletion and workspace closure: billing warning by source, then transfer ownership or close the company, an immediate option, and a stated timeline | Parity (Apple requirement) | [Apple: Offering account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/) |
| Family Sharing off (irreversible, and wrong for a company plan); billing grace period on | Parity | [Apple subscriptions](https://developer.apple.com/app-store/subscriptions/) |

A subtle trap: Apple tracks introductory-offer eligibility per Apple ID, not per company. An Owner who finished the no-card server trial would otherwise get a second free month from an Apple intro offer, so the day-31 product should carry no intro offer, or the server should gate it.

### The native layer, built once and reused

App Intents is the one investment that powers widget buttons, Controls, Live Activity buttons, Shortcuts, Spotlight and Siri, and iOS 26 adds interactive snippets and a Shortcuts "Use Model" action over app entities ([WWDC25 session 275](https://developer.apple.com/videos/play/wwdc2025/275/); [session 260](https://developer.apple.com/videos/play/wwdc2025/260/)). Build it first, then hang surfaces off it.

| Capability | NEVORA use | Competitor evidence | Min iOS |
|---|---|---|---|
| App Intents + entities | `ShowNextShift`, `RequestTimeOff`, `OfferShift`; Owner `ShowWhoIsOn`, `ApproveRequest` (confirmation snippet, unlock required). `ShiftEntity`, `LocationEntity`; index only the user's own data and remove it on sign-out | None found | 16+ (snippets 26) |
| Widgets | Employee "Next shift" (small and medium) and a Lock Screen rectangular "Shift 9:00 · Main St"; Owner "On now · Late · Approvals", updated by push | Deputy's old manager widget; Sling's widget reported broken ([Sling](https://apps.apple.com/us/app/id922995624)) | 17; push 26 |
| Live Activity | "On shift": elapsed time, scheduled end, break countdown. **Started by push when the Clocker records the punch**, because punches don't happen on the phone | None in the eight; only niche apps ([LiveShift](https://apps.apple.com/us/app/id6762513634)) | 17.2 for push-to-start |
| Liquid Glass chrome | System tab bar, sheets and toolbars; brand teal kept in content; `tabViewBottomAccessory` for an "On shift 3h 12m" mini-bar | Homebase 5.18 shipped it ([Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)) | 26 |
| Haptics and motion | Already used (`sensoryFeedback`, 17 files); add a success haptic on publish and approve; honour Reduce Motion | No evidence | 17 |
| Calendar | A private, revocable per-employee ICS feed opened by `webcal://` (no permission); "Add this shift" through `EKEventEditViewController` (no permission) | Complaints: no export (WorkJam), calendar left behind (Deputy) | 17 |
| Face ID / passkeys | Reopen the app; confirm destructive actions; passkeys behind the server flag | Homebase Face ID | 17; passkey creation 26 |
| Location | None needed while the Clocker is the only punch device | Geofencing universal; "Always" complaints | 17 |
| AlarmKit | Opt-in "break ends" alarm that sounds through silent mode | None | 26 |

Two constraint checks apply. First, Direction B's Phosphor icons must work where iOS expects symbols. Widgets on the iOS 26 Home Screen render in accented (tinted) mode ([WWDC25 widgets](https://developer.apple.com/videos/play/wwdc2025/278/)), and Controls and `symbolEffect` animations work best with symbol assets. Export the Phosphor glyphs NEVORA uses as custom SF Symbol templates instead of switching to SF Symbols. That keeps the icon family and gains accented rendering and Draw-style animation. This is a recommendation; Apple's custom-symbol tooling wasn't re-verified for this report. Second, light mode only stays true inside the app, but widgets will be tinted or clear on the Home Screen whatever the app does, so they must be designed for accented mode, and NEVORA must not claim "Dark Interface" in its Accessibility Nutrition Label ([App Store Connect Help](https://developer-rno.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels)).

## Competitors lose trust through reliability gaps and pressure tactics

The things to avoid are better documented than the things to copy, because reviews record what hurt. The table groups them with NEVORA's guardrail for each.

| Avoid | Evidence | NEVORA guardrail |
|---|---|---|
| Redesigns that drop the "next shift" label or a direct "my schedule" tab | Square Team: "Stop changing things for the sake of change"; staff "can no longer just go to a tab to see their schedule" ([Square Team](https://apps.apple.com/us/app/square-team/id1435368303)) | Keep the Employee "Next shift" card and Schedule tab stable; announce changes in the app |
| Opening on the last-viewed day instead of today | When I Work reviewer blamed it for scheduling mistakes ([When I Work](https://apps.apple.com/us/app/-/id383126470)) | Every schedule view opens on today and the current week |
| Confirmation pop-ups that interrupt quick tasks | Same review | Confirm only publish, delete and money; use Undo elsewhere |
| Hidden swap and drop options | [When I Work Help](https://help.wheniwork.com/articles/getting-your-shifts-covered) | Show the option disabled with the reason |
| Slow coworker lists | WorkJam: swaps "a mess" ([WorkJam](https://apps.apple.com/us/app/-/id1023931013)) | Render names first; prefetch the team |
| Broken widgets and silent logouts | Sling widget "Are you logged in?"; near-missed shift ([Sling](https://apps.apple.com/us/app/id922995624)) | Shared Keychain session for extensions; explicit signed-out state |
| Unreliable push, wrong badge counts, unwanted texts | [Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379); [7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612) | Server-computed counts; a delivery test in QA; per-category settings |
| Requiring "Always" location; hard geofence blocks | Connecteam "Always" complaint ([Connecteam](https://apps.apple.com/us/app/connecteam/id1121613912)); Homebase block at 316 m ([Timeero](https://timeero.com/reviews/homebase-review)) | Keep punches on the Clocker; if phone clock-in arrives, When In Use plus an Owner-approval fallback |
| Offline clock-in that fails silently | [Connecteam review of Homebase](https://connecteam.com/reviews/homebase/) | Never advertise offline punching that the server can't confirm |
| A separate app for a core job | 7shifts users asked to merge 7punches ([7shifts](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)) | One app for Owners and Employees; the Clocker stays a tablet mode, not a second phone app |
| Too many things needing approval | [Software Advice Homebase](https://www.softwareadvice.com/hr/homebase-profile/reviews/); [Capterra Sling](https://www.capterra.com/p/142542/Sling/reviews/) | Batch approvals; let the server's rules auto-approve where the web does |
| Data bleeding across employers | Homebase: a former employer's data appeared in a new job ([Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)) | Confirm company and role at sign-in; clear caches, widgets and Spotlight on sign-out |
| Wrong pay numbers | WorkJam "zero hours" ([WorkJam](https://apps.apple.com/us/app/-/id1023931013)) | No pay until the web ships it; then "Estimated" with inputs |
| Calendars that outlive the app | Deputy ([Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)) | A subscribed calendar the user can remove, with a token revocable from the app |

Subscription dark patterns are a review risk as well as an ethical one. Guideline 3.1.2(a) removes apps that "trick users into purchasing a subscription under false pretenses or engage in bait-and-switch" ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)). The new **2.5.19** (October 16, 2026) punishes adding features after review that the reviewed build didn't include ([Apple Developer News](https://developer.apple.com/news/?id=vvzx6cul)). A US web-checkout link that is switched on by the server after approval would look like exactly that, so any storefront-gated link must be present in the reviewed build and described in the review notes. Beyond the rules, NEVORA should rule out pre-selected annual plans, countdown timers, hidden close buttons, fake discounts, weekly pricing, scare screens before a web link (barred in the US by the April 2025 order, [RevenueCat](https://www.revenuecat.com/blog/growth/apple-anti-steering-ruling-monetization-strategy)), deactivate-only "deletion", and email-only deletion paths. Apple calls deactivation alone "insufficient" ([Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)). Notification fatigue is the native equivalent of a dark pattern: Time Sensitive used for promotion leads people to revoke the permission ([Pushwoosh](https://www.pushwoosh.com/products/time-sensitive-critical-levels/)).

## A four-phase roadmap puts review blockers before premium polish

Effort is a rough estimate in engineer-weeks: **iOS** is the app and UI lane (Claude), **backend** is the server and hosting lane (Codex). Where both lanes work, they can run in parallel. Every item is built and accepted on development with fictional data first. Nothing needs production credentials: StoreKit runs against a local StoreKit configuration file and the App Store sandbox, push is tested with simulator payloads and the APNs development environment, and widgets and Live Activities run on fictional Clocker punches. Promotion to main or production follows Jose's approval of the exact verified release.

### Phase 0: release blockers (about 6 to 9 iOS weeks, 6 to 8 backend weeks)

| Item | Why it blocks | iOS | Backend |
|---|---|---|---|
| **Apple IAP and day 31**: plan screen, trial timeline, trial-ended screen, Restore, Refresh plan status, manage by source, `appAccountToken` per company, no intro offer after the server trial | 3.1.1 and 3.1.3(b): the app starts trials and must sell the plan through IAP | 2–3 | 2–3 (App Store Server Notifications v2, entitlement table, double-billing guard) |
| **Account deletion complete**: replace the `LAST_OWNER` email fallback with in-app sole-Owner workspace closure (transfer or close, Apple and Stripe billing warning, immediate option, timeline, Face ID confirm) | 5.1.1(v); Apple says no email-only paths | 1–2 | 1–2 |
| **Push notifications and inbox**: APNs registration, categories with actions, Time Sensitive reminders, inbox with exact counts, settings. Unblock `/api/mobile/v1/notifications` | Product-blocking, not a guideline: Employees can't rely on a schedule app that never alerts them | 2–3 | 2–3 |
| **App Store readiness**: privacy manifest, App Privacy labels, Terms and Privacy in the app and in metadata, review notes, demo Owner (in trial) and demo Employee accounts on development data, signed build | 5.1.1(i), 2.1 | 1 | 0.5 |
| Remove the handoffs that read as unfinished: Clocker text, "can't approve here" copy that only says "open the web" (state the reason instead) | Review perception, 2.5.19 hygiene | 0.5 | 0.5 (reasons in API) |

### Phase 1: Owner parity on the phone (about 9 to 13 iOS weeks, 4 to 6 backend weeks)

Owner tabs become Home · Schedule · Requests · Team · More (pending Jose's tab decision). The Schedule tab ships week and day views, the one-sheet shift editor, drafts, the publish review sheet and "Copy last week" with a preview (iOS 4–6; backend 2–3 for mobile schedule read and write, publish diff, copy preview). Then come "Find cover" after a can't-work (1–2), timecard approval with exception chips plus "Fix time" and Clocker recovery (2–3), "help someone sign in" for password and Clocker PIN (1), native decided history (0.5), team availability with the deadline and a person's time-off balance (1–2), the redesigned Owner Home with the Today strip and setup checklist (1), the recorded-hours CSV through the share sheet (0.5), and the Employee remainders: profile, password, role-specific Help and the language shortcut (1). Settings, roster import and Clocker tablet setup stay on the web on purpose. They are done once, at a desk, and a clear "Set up on a computer" row is honest.

### Phase 2: the native layer (about 6 to 8 iOS weeks, 2 to 3 backend weeks)

App Intents and entities come first (1–2), followed by the Employee "Next shift" widget in small, medium and Lock Screen sizes and the Owner "On now" widget (2), Spotlight indexing of the user's own shifts (0.5), the "On shift" Live Activity started by push when the Clocker records a punch, with a break countdown (2; backend 1–2 for push-to-start tokens and the punch event), the private ICS calendar feed (0.5; backend 1), Face ID reopen (0.5), and the Liquid Glass chrome pass if Jose approves it (1).

### Phase 3: premium enhancements (about 6 to 10 iOS weeks, scope by evidence)

Candidates are push-updated Owner widgets (iOS 26), drag to move or resize in the week grid, phone undo and unapprove, passkeys (with server WebAuthn), Controls (iOS 18), the opt-in AlarmKit break alarm (reliability caveat: a developer reports late or silent countdown alarms on locked iOS 26.5 devices, [Apple Developer Forums](https://developer.apple.com/forums/thread/825427)), an Owner "Today's floor" Live Activity over a broadcast channel per location ([WWDC24 broadcast](https://developer.apple.com/videos/play/wwdc2024/10069/)), the invite QR code, and Accessibility Nutrition Label claims once each common task passes with VoiceOver and Larger Text at 200% ([WWDC25 session 224](https://developer.apple.com/videos/play/wwdc2025/224/)). Features the web has switched off (pay, open shifts, cover offers, Updates) enter the app only after the web turns them on.

## Ten decisions only Jose can make

| # | Decision | Options | Recommendation and reasoning |
|---|---|---|---|
| 1 | **Tab bar: iOS 26 system Liquid Glass or the DESIGN.MD bar** | (a) Let the system TabView render iOS 26 Liquid Glass and adopt minimize-on-scroll and the bottom accessory; (b) keep the DESIGN.MD frosted 96%-white look | (a). The code already uses a system `TabView` with Phosphor labels (`MainTabs.swift:24`, `OwnerViews.swift:16`), so this is mainly a styling decision, not a rebuild. Apple advises against tinting chrome for branding ([Developer Forums summary](https://developer.apple.com/forums/thread/791081)), and Homebase already ships glass. Brand teal, Inter and Phosphor stay in the content. DESIGN.MD needs a native addendum. |
| 2 | **Owner tab set** | Home · Schedule · Requests · More, or Home · Schedule · Requests · Team · More | Five tabs with Schedule and Team, mirroring [Jobber](https://mobbin.com/screens/7c26cbf3-c152-4731-b827-e411bcbd5cc7) and the web's "four destinations plus More" rule. Test Spanish label widths (budget 20–30% extra). |
| 3 | **Plan prices and packaging for IAP** | Per location (internal suggestion about $39/$79 per location per month, `docs/product/FIXED-AND-REMAINING.md:97`); flat tiers (Homebase $30/$70); seat bands (Deputy) | Match the web's existing named plans with employee limits (the web already restricts on `employee_limit_exceeded`) so IAP and Stripe sell identical products. Apple's Small Business Program rate makes the same list price viable in both channels, but that margin decision is Jose's. |
| 4 | **Intro offer at day 31** | Apple free-trial intro offer; none; server-gated | None for companies that used the server trial, to avoid a second free month. |
| 5 | **US "Pay on the web" link** | Off; on for US Owners only | On only if Stripe margin matters now. It must be in the reviewed build, switchable by storefront, and budgeted for a possible court-set Apple fee ([Ninth Circuit](https://law.justia.com/cases/federal/appellate-courts/ca9/25-2935/25-2935-2025-12-11.html)). Puerto Rico's status as part of the "United States storefront" is likely but unconfirmed from Apple text. |
| 6 | **Who can buy and manage** | Any Owner; the first Owner only | Any Owner can buy, but show "Billed to [Owner]'s Apple ID". Only that person can cancel through Apple, a known IAP limit for companies. |
| 7 | **Live Activities scope** | Employee "On shift" only; plus pre-shift countdown; plus Owner floor view | Employee "On shift" started by push from the Clocker punch first. Pre-shift needs push-to-start (iOS 17.2) and a plan for long shifts, since Live Activities are capped at roughly 8 hours (prior knowledge, not re-verified). Validate demand before the Owner floor view. |
| 8 | **Location permission level** | None (the Clocker is the only punch device); When In Use at phone clock-in; Always for arrival reminders | None for now. Phone clock-in is a product and employment-law change (location notice and consent rules in Puerto Rico need legal review), not just an iOS feature. If approved later, When In Use only; Always only behind an opt-in reminder feature, and no automatic clock-in or out. |
| 9 | **Deletion and retention semantics** | Immediate company closure; scheduled at subscription end; ownership transfer | Offer all three, as Apple allows scheduling only alongside an immediate option. Keep legally required time records for Employees who delete their login, anonymised where possible, and say so. |
| 10 | **Minimum iOS version** | Stay at 17.0 with availability checks; raise to 18; raise to 26 | Raise to 18 (Deputy already requires 18, [Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)). It unlocks Controls and zoom transitions and keeps most devices; gate iOS 26 extras (push widgets, AlarmKit, glass APIs) at runtime. |

Smaller calls can ride along with these. Should Owners be able to make someone Lead or Manager from the app, when Managers themselves are sent to the web (`SignInView.swift:293`)? The recommendation is to keep promotion on the web, so the app never creates a role it can't serve. Should Spanish Siri phrases use Puerto Rican usage? "Ponchar" is common in Puerto Rico for punching a time clock, but this is unverified here, and the research flagged "fichar" as Spain usage and "marcar entrada" as Latin American, so validate with real employees. And should the in-app language switch simply open iOS's per-app language setting rather than duplicate it?

## Conclusion

The research changes the question from "what's missing" to "what kind of app NEVORA is". Its incumbents behave as web products with phone companions: building happens on the desktop, notifications are unreliable, and none use the iOS surfaces that sit outside the app. NEVORA's architecture suits a native-first answer better than theirs: a shared Clocker tablet records punches, and the server owns all state. A punch on the tablet can light up the Employee's Lock Screen through push. A swap request can be approved from a notification banner. An Owner can see who's late from a widget without opening anything. Each surface stays honest because the server decides and the phone only reflects and triggers.

The order matters more than the feature list. The day-31 IAP and complete account deletion are the two items that can stop the app reaching the store at all, and the deletion gap is already visible in shipped code. Schedule is what turns the Owner app from a companion into the product. The native layer is cheap only if it is built once on App Intents and fed by server push, so Phase 0's notification work is also the foundation for every premium surface after it.

---

*Evidence basis.* Inputs: six research notes dated December 5, 2026, in `docs/product/research_notes/Premium iOS workforce app patterns/`; a code read of `claude/ios-employee-swiftui` at `77e42f4e8` (iOS app and `src/app/api/mobile/v1/**`) and `origin/nevora-first-release` at `01a0471f9`; and simulator screenshots of the current build with fictional data. Competitor details marked as search summaries in the notes weren't verified page by page. The iOS findings cover iOS 26; WWDC26 and iOS 27 have happened but weren't researched, and may supersede some details. Release sequence for anything built from this report: integrate and verify on development as the acceptance release, then promote the exact verified build to main or production only after Jose's approval. Nothing here authorises paid activation, live charges or production credentials.
