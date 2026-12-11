# Hourly employee experience in leading iOS workforce apps (2025-2026)

Scope: the employee (not manager) side of Homebase, When I Work, 7shifts, Deputy, Connecteam, Sling, Square Team and WorkJam on iPhone. Research date: 2026-12-05.

Method and source caveats (read first):
- Several primary help centers blocked automated fetching (Deputy help.deputy.com and 7shifts kb.7shifts.com returned HTTP 403; one When I Work iOS help URL returned 404). Where a fact rests on a search-engine summary of those pages rather than a full read, it is marked "(search summary)".
- App Store pages were fetched for Square Team, Homebase, 7shifts, When I Work, Connecteam, Deputy and WorkJam (US store, snapshot around early December 2026). The pages show only 3-4 "most helpful" reviews each, often years old, so review evidence is thin and anecdotal. Version-history entries usually show month and day without a year; the year is stated only where the page or version number makes it clear (for example Deputy 26.x, 7shifts 2026.x, WorkJam 2026.x).
- No screenshot-level teardown (Mobbin-style) could be done with the tools available, so exact on-screen layouts are reconstructed from listings, help articles and reviews, not observed.

## Home / Today screen and how the "next shift" is presented

### Takeaway
The App Store and help sources describe Home screens as a schedule-first summary: the upcoming shift, a week snapshot, clock-in, estimated pay and recent requests. None of the sources documents a countdown, a map or a coworker list on the next-shift card. "Who else is working" and the shift location are the most valued details, and reviewers object when a redesign drops the explicit "next shift" label.

### Cited Findings
- Square Team: the Home tab offers in-app clock-in, "a weekly snapshot of scheduled days and locations", and estimated pay showing hours, breaks, overtime and tips. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Square Team complaint (08/28/2023, "Updates are not Improvements"): the redesigned home tab shows a large date and time without the "next shift" label, which the reviewer found confusing. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Square Team complaint (06/13/2024): "My team can no longer just go to a tab to see their schedule." Staff had to pick each location separately. A 2026 search summary of the listing also reports reviews saying staff can no longer easily see only their own schedule. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- 7shifts lists "View all shifts and coworkers on upcoming shifts" and "View hours and estimated earnings" as headline employee features. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- When I Work: "see who is working which shifts". A 2021 reviewer praised the who's-working view. A newer reviewer (Mar 23, year not shown) complained that the schedule opens to the last-viewed day, not the current week, which contributed to scheduling mistakes, and that shift-confirmation pop-ups interrupt quick tasks. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)
- When I Work's employee Dashboard is the entry point to "Shift Requests", which has a tab of current and past requests (search summary of help articles). — [When I Work Help: Get your shifts covered (iOS)](https://help.wheniwork.com/articles/get-your-shifts-covered-ios)
- WorkJam praise (01/19/2024): no kiosk sign-in is needed to view schedules, and you can see who else is working. — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)
- Connecteam's Home is a "feed": NFC clock-in/out from the feed (v9.1.6), an NFC button in the feed (9.1.4, 11/23/2025) and customizable homepage widgets (v9.1.12). — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Deputy: shifts are viewable in one place, with alerts on days a shift is due and shift reminders the morning of a shift. The app supports Apple Watch (watchOS 11+). — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- On Apple Watch, a Deputy user can open a shift's details and set a start-shift reminder. The Watch app can also send clock-on and clock-off reminders (search summary). — [Deputy Help article 4753080683279](https://help.deputy.com/hc/en-au/articles/4753080683279)
- Sling widget complaint: on newer iOS versions the widget shows "We couldn't find your shifts. Are you logged in the Sling app?" Another reviewer wanted to be notified when the app had logged them out, after nearly missing a shift (search summary of App Store reviews). — [Sling, App Store](https://apps.apple.com/us/app/id922995624)
- Live Activities: a search of the App Store found Lock Screen and Dynamic Island shift timers only in smaller apps (for example LiveShift). No source shows a Live Activity in any of the eight target apps (search summary). — [LiveShift, App Store](https://apps.apple.com/us/app/id6762513634)
- Homebase shipped a "Liquid Glass redesign" in version 5.18 (Sep 8, year not shown on the listing). — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)

### Inferences
- Clear "Next shift" labeling, landing on today and the current week, and a coworkers-on-shift list are table stakes. Reviews punish their absence more than they praise novelty.
- A Lock Screen Live Activity or a reliable widget for "next shift / on the clock / on break" appears to be an open differentiator. The incumbents' widgets are absent or reported broken, and only niche apps advertise Live Activities.
- Silent logouts are a real-world cause of missed shifts. A Home screen and widget that show "signed out, schedule may be stale" protects users.

### Gaps
- No source documented a countdown ("starts in 2h 10m"), a map or a directions link on a next-shift card for any target app. That needs screenshot review (Mobbin or App Store screenshots), which the tools here could not render.
- 7shifts, Sling and When I Work Home layouts were not described in detail in any fetched source.

## Swap, drop, cover and open-shift pickup: step-by-step flows and request states

### Takeaway
Every app uses the same core model. You stay responsible for the shift until someone accepts and, if the employer requires it, a manager approves. Flows start from the shift itself, with "Drop / Swap / Release" or "Find Cover → Trade or Request Cover". The trade shows as "Awaiting Manager Approval" between acceptance and approval. Options are hidden when the notice period has passed or nobody is eligible, which users find confusing.

### Cited Findings
- Homebase (third-party union guide, search summary): Schedule tab → "My Shifts" → tap "Find Cover" next to a future shift → choose "Trade Shift" or "Request Cover" → pick specific teammates or the whole team → submit. Teammates and the manager receive the request. — [Union Support: How HomeBase Works](https://unionsupport.zendesk.com/hc/en-us/articles/12200497010445-How-HomeBase-Works)
- Homebase marketing screenshot (search summary): a pending cover request card shows the employee name, role, date, a reason (for example "family obligation") and a "cancel" button, with copy saying it awaits the manager's final approval. Employees can claim manager-posted open shifts in the app. — [Homebase: Shift swapping](https://www.joinhomebase.com/employee-scheduling/shift-swapping)
- When I Work iOS (search summary of help pages): My Shifts → tap shift → "Drop Shift". You remain responsible until a coworker picks it up. "Swap Shift" lets you pick the shifts you would work instead, with an optional message. A separate "Release" option gives the shift up to OpenShifts. Requests are tracked at Dashboard → Shift Requests. — [When I Work Help: Get your shifts covered (iOS)](https://help.wheniwork.com/articles/get-your-shifts-covered-ios)
- When I Work hides drop and swap when the employer's notice window has passed, or when no qualified and available coworker exists. Swaps require both people to be qualified and available for each other's shifts (search summary). — [When I Work Help: Getting your shifts covered](https://help.wheniwork.com/articles/getting-your-shifts-covered)
- 7shifts (search summary of KB): after the coworker accepts an employee-initiated trade, it shows "Awaiting Manager Approval" and a notification goes to managers. If "Require Approval" is off, the change takes effect immediately on acceptance. Dropped shifts appear in the Shift Pool, where other employees bid. Managers see unclaimed offers under "Up for grabs" and bids under "Requests". Trade filters include Approved and Declined, and the approver's name and time are recorded. — [7shifts KB: What happens when an employee offers up a shift?](https://kb.7shifts.com/hc/en-us/articles/4417505275795); [7shifts KB: How to see who approved/declined a shift trade](https://kb.7shifts.com/hc/en-us/articles/41025687455123-How-to-see-who-Approved-Declined-a-Shift-Trade)
- 7shifts complaint (01/08/2022): shift-pool trades were not visible to the reviewer, and time-off requests were hard for managers to find. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- Connecteam added "Shift swap" (request to exchange shifts with teammates) in v10.0.0 (Oct 2, year not shown; it follows 9.1.4 of 11/23/2025). A developer reply says unclaimed shifts go to qualified users, subject to admin approval. A 09/12/2024 reviewer wanted an easier way to hand off shifts, and the developer pointed to the existing "unclaim" feature. — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Square Team: "Shift Covers: Offer a shift up and let anyone who's available claim it", plus swapping and claiming open shifts (search summary of listing). — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Sling (search summary of Capterra and G2 reviews): reviewers like offering and covering shifts, but some object that every change needs administrator approval. G2 summaries call the mobile navigation cumbersome compared with desktop. — [Capterra: Sling reviews](https://www.capterra.com/p/142542/Sling/reviews/); [G2: Sling reviews](https://www.g2.com/products/Sling/reviews)
- WorkJam advertises real-time trading with coworkers and picking up extra time. A review summary says swaps are "a mess" because coworker names load slowly (search summary). — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)
- Deputy: employees can pick up available shifts and, per a 01/01/2022 review, swap shifts with coworkers. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)

### Inferences
- A canonical state machine across vendors: Draft → Offered (to a person, a group or open) → Accepted by a coworker → Awaiting manager approval (optional) → Approved or Declined, or Canceled or Expired. Each state should name who acts next. The record should carry who approved and when, as in 7shifts.
- "You're still responsible for this shift until it's approved" is standard copy and should stay on the request card until resolution.
- Explain a missing option rather than hiding it (for example "Swaps close 24h before start" or "No eligible coworkers"). Reviewers report invisible trades and missing options as confusion.
- Fast coworker-picker loading matters. WorkJam's slow name loading is a named pain point.

### Gaps
- Exact visual treatment (badge colors, timeline UI) of pending, approved and declined states is not documented in accessible sources.
- Deputy's step-by-step "Offer / Swap" flow could not be read (help center 403).

## Earnings and pay: making estimated pay, stubs, tips and early pay trustworthy

### Takeaway
Trust comes from showing the inputs (hours, breaks, overtime, tips) next to an explicitly labeled "estimated" figure, then linking to official stubs and tax forms when the vendor also runs payroll. Early pay (Homebase Cash Out, Square via Cash App, WorkJam "express pay") is offered with free standard and paid instant tiers, and users complain about limits, eligibility and timing.

### Cited Findings
- Square Team's estimated pay shows hours worked, breaks, overtime, tips and estimated pay. Square Payroll employees also get pay stubs and tax forms, "get paid faster via Cash App" and can update bank and personal details. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303); [Square Shifts features](https://squareup.com/us/en/staff/shifts/features)
- Square team members can claim cash tips during shifts, and tip pooling exists (search summary). — [Square Shifts features](https://squareup.com/us/en/staff/shifts/features)
- Square Team praise (03/18/2021): timecards and pay stubs are easy to read, and stubs download as PDF. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- 7shifts shows "hours and estimated earnings" to employees. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- Homebase Cash Out: Cash Out in the app → choose amount and speed → confirm. Standard delivery takes about 3 business days and is free. Instant delivery arrives in under an hour for a $4.99 fee. Limits are set automatically from hours clocked, so timecard edits change the available amount. No payroll changes are needed. — [Homebase Cash Out FAQ](https://www.joinhomebase.com/cash-out-faq)
- Homebase complaint (12/16/2022): a cash-out notice conflicted with a "bank ineligible" status, and the reviewer objected to cash-out restrictions. — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)
- WorkJam (01/19/2024 review): "express pay" takes 2-3 business days, deposit options are limited, and the app occasionally shows zero hours worked. — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)
- Context: the Financial Technology Association puts the average cost per use of an earned wage access app at $2.59-$6.27 (as reported by Fortune). — [Fortune, 2024](https://fortune.com/2024/04/23/worker-texas-dependent-on-apps/)
- When I Work reviewer (10/24/2021) wanted built-in hour tracking with pay and break handling and had to use a separate tracker. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)

### Inferences
- Label anything pre-payroll as "Estimated", break it into line items (regular hours × rate, overtime, tips, breaks deducted), and show the "as of" timestamp and the pay period. The "zero hours" glitch shows how fast a wrong number erodes trust.
- Make clear that early-pay limits come from approved hours, and show fees and arrival time before confirmation (Homebase pattern). Eligibility failures need a plain reason.
- Keep estimated pay and official pay stubs visually distinct. Only the payroll-backed record should carry the "official" treatment.

### Gaps
- No source detailed tip display beyond Square (for example per-shift tips, or pooled versus direct tips) for 7shifts or Homebase on mobile.
- Connecteam, Deputy, Sling and When I Work listings do not mention payslips or estimated pay for employees.

## Clock in/out (geofence, reminders, breaks) and timecard corrections

### Takeaway
Mobile clock-in with a geofence is universal. The variations are hard block versus manager-approval request when outside the fence, auto clock-out on leaving it, and NFC tags. Requiring "Always" location access and GPS inaccuracy are the top complaints. Employee-initiated timecard disputes exist (7shifts) but are often gated by employer settings.

### Cited Findings
- Deputy: with Geofence on, team members can clock in on mobile only within the configured radius. Deputy warns that very small radii cause false blocks and suggests a "clocked away from location" manager notification for poor-reception sites. Managers get alerts when staff clock in far from their scheduled location (search summary). — [Deputy Help 4692721789583](https://help.deputy.com/hc/en-au/articles/4692721789583-How-can-I-ensure-my-team-members-are-clocking-in-for-work-at-the-correct-location); [Deputy Help 4690133801103](https://help.deputy.com/hc/en-au/articles/4690133801103)
- Deputy complaint (12/13/2018): clock-in location not precise enough. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- Connecteam: GPS with geofence, auto clock-out on leaving the geofence including NFC clock-ins (v9.1.7, Mar 22), automated breaks, break waivers (v9.1.12), "clearer location prompts and background tracking" (v10.0.1, Oct 28), and push reminders. — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Connecteam: an out-of-geofence clock-in attempt sends a request to the manager's phone for approval (search summary). — [Connecteam time clock](https://connecteam.com/employee-time-clock-app/)
- Connecteam complaint (09/12/2024): the reviewer objected to needing "Always" location access to clock in. The developer cited live tracking. — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Homebase complaints: clock-in location errors and auto logouts (review dated Feb 12, year not shown). Praise for shift reminders and phone clock-in (12/16/2022). — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)
- When I Work: clock in and out from the app. Geofencing and shift-location restrictions are manager settings to prevent buddy punching. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)
- 7shifts: clock-in lives in a separate app, 7punches. A reviewer asked for the 7shifts, 7punches and 7tasks apps to be merged. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- 7shifts "Employee Approval of Time Punches" is mobile-only. Employees review and dispute punches after a manager closes the pay period. Managers must enable timesheet access and employee approval, and can turn on alerts that notify employees of punch edits (search summary). — [7shifts KB: Employee approval of time punches (employees)](https://kb.7shifts.com/hc/en-us/articles/16345938471699)
- Homebase markets automatic reminders when employees forget to clock in or out, and has a blog post on mobile timecard edits. No employee-side request flow was documented in sources read. — [Homebase: Missed punch](https://www.joinhomebase.com/glossary/missed-punch-zvyxx); [Homebase: Mobile timecard edits](https://joinhomebase.com/blog/new-homebase-mobile-timecard-edits)
- When I Work reviewer (10/24/2021) asked for employee-submitted time adjustments with supervisor approval, implying it was missing then. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)
- Comparable pattern outside the target set: FingerCheck lets employees submit punch requests from the timecard or a Requests tab (search summary). — [FingerCheck Help](https://help.fingercheck.com/en/articles/11787454-employees-how-to-submit-a-punch-request-on-mobile-app)

### Inferences
- Prefer "When In Use" location at the moment of clocking, with a clear reason. Fall back to an "outside the work area → send to manager" path rather than a hard dead end. Ask for "Always" only if auto clock-out is enabled, and say so.
- Show a missed-punch or forgot-to-clock-out banner on Home with a one-tap "Request a correction" (proposed time and reason) that enters the same pending/approved/declined request system as swaps.
- Notify employees when a manager edits their punches (7shifts option). This builds trust in the timecard.

### Gaps
- Break flows (paid versus unpaid, break-attestation prompts on clock-out) are not documented in detail for any target app in the sources read.

## Time off, balances and availability

### Takeaway
All apps offer time-off requests and availability. Balances and attachments are less common (Connecteam documents both), and availability granularity (date-specific versus weekly) is a recurring complaint.

### Cited Findings
- Connecteam: time-off requests with attachments, balance visibility, and blocked dates for unavailable periods (v9.1.15, Sep 19). — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Deputy: employees request time off and see which requests are approved, and manage availability. Balances are not mentioned on the listing. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- Square Team complaint (03/18/2021): availability can be set only by day of week, not by date, and users cannot mark themselves unavailable. The reviewer also wanted Apple Calendar integration. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- When I Work complaint (06/24/2021): the availability "repeat" option was not obvious. Time off is requested through the work calendar. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)
- 7shifts: request time off and submit availability from the app. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- Deputy calendar complaint (10/21/2019): deleting the app did not remove the calendar it had created. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- WorkJam complaint (05/23/2022): no calendar export. — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)

### Inferences
- Offer both recurring weekly availability and one-off date exceptions, with an explicit "Repeats weekly" control.
- Show remaining balance and the post-request balance in the time-off form.
- Calendar sync is wanted but must be reversible from within the app, with a removable subscribed calendar.

### Gaps
- No source showed how balances accrue on screen (accrual rate, pending versus available) for Homebase, 7shifts or When I Work.

## Notifications, announcements, inbox and coworker directory

### Takeaway
Apps split communication into chat (1:1 and group), broadcast announcements or news feeds, and request notifications. Delivery channel (push versus SMS versus email) is often set by the employer. Unreliable push, wrong unread counts and unwanted texts are frequent complaints. A documented in-app notification inbox with categories was not found.

### Cited Findings
- Square Team: real-time team messaging plus "broadcasts" for updates and news. A reviewer had asked for messaging in 2021. — [Square Team, App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Connecteam: 1:1 and group chat, voice messages, pinned messages, message editing, polls, auto-titled groups (v10.0.1), "Updates" posts with comments and reactions, surveys, a work-contacts directory, a Help Desk request hub and a digital employee ID. — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- Homebase: group chats and DMs. Praise (2022) for separate chat groups by role. Complaint about incorrect unread message counts. — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)
- When I Work: message coworkers 1:1 or in groups. A reviewer praised messaging without sharing phone numbers (2021) and asked for job-title group chats. Another did not receive schedule-change notifications. — [When I Work, App Store](https://apps.apple.com/us/app/-/id383126470)
- 7shifts: shift notifications by email, text or push are set up by managers. Complaints include unwanted push prompts and daily texts (2022) and broken push with texts arriving instead (2024). The developer replied that several of these are employer settings. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- Deputy: newsfeed company updates and team announcements. Shifts are published via push, email and SMS. A multi-location manager complained (09/01/2025) that journal entries were visible across shared locations. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- WorkJam: "updates, tasks, and important info in one place" plus recognition. A complaint cites confusing navigation and messaging. — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)
- 7shifts managers see a red badge on the More menu for pending Shift Pool requests (search summary). — [7shifts KB: Approve or deny shift pool requests](https://kb.7shifts.com/hc/en-us/articles/4417505005459)

### Inferences
- Separate the inbox into Requests (actionable: accept or decline a swap, cover ask, approval results), Announcements (read or acknowledge) and Messages. Badge counts must be exact. Wrong unread counts are a named trust breaker.
- Actionable push notifications (Accept or Decline a cover ask) fit this model, but no source confirmed any target app offers them. Treat them as an opportunity, not a convention.
- Give employees per-category channel control within employer policy, and explain when a channel is employer-enforced (7shifts complaints stem from this).
- A coworker directory should let people contact coworkers without exposing personal phone numbers (praised in When I Work).

### Gaps
- No source documented notification categories, read and acknowledge receipts for announcements, or iOS actionable-notification buttons in any target app.

## First-run onboarding: invitation, account setup and permission prompts

### Takeaway
Employees join through an employer invite (phone or email, increasingly passwordless) or a shareable onboarding link. Biometric sign-in and "Join my team" flows were refreshed in recent releases. Permission-prompt sequencing is undocumented, but location prompts and session persistence are recurring problem areas.

### Cited Findings
- Homebase 5.24 (Oct 22): phone sign-in became the primary login, passwordless email sign-in was added with a password fallback, and the "Join my team" flow improved. 5.12 (Jul 28) added Face ID or Touch ID sign-in. — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)
- Homebase complaint: data from a former employer's account appeared in a new job's profile, plus auto logouts. — [Homebase, App Store](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379)
- 7shifts 2026.16.0 (Apr 13, 2026): new employees can start onboarding through a shareable link, which managers approve. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)
- Deputy: joining an existing team is free, and you log in to start. — [Deputy, App Store](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330)
- WorkJam works only if the employer uses WorkJam. A 10/06/2025 reviewer could not get past a login that kept asking them to connect through their employer despite correct credentials. — [WorkJam, App Store](https://apps.apple.com/us/app/-/id1023931013)
- Connecteam v10.0.1 (Oct 28): "clearer location prompts and background tracking". — [Connecteam, App Store](https://apps.apple.com/us/app/connecteam/id1121613912)
- 7shifts complaint (2022): unwanted push prompts. — [7shifts, App Store](https://apps.apple.com/us/app/id731444612)

### Inferences
- Pattern to emulate: invite link or phone OTP → confirm employer and role (avoid cross-employer data bleed, as in the Homebase complaint) → optional Face ID → land on Home. Then ask for notifications when the first schedule or request appears, and for location only at first clock-in. Connecteam's "clearer location prompts" change and the complaints about "Always" location and push prompts support this just-in-time sequencing.
- Multi-employer support (switching between jobs) needs explicit separation of data and identity.

### Gaps
- No source documented the actual order of iOS permission prompts (notifications, location, calendar, camera) in any target app's first run. Screenshot or video teardown would be required.

## Accessibility and Spanish / bilingual support

### Takeaway
Spanish is supported by every target app whose listing was checked. WorkJam (54 languages) and Deputy (13) are the broadest. No target app's App Store page or help center fetched here documents accessibility features (Dynamic Type, VoiceOver).

### Cited Findings
- Languages per US App Store listings: Square Team (English, Catalan, French, Japanese, Spanish); Homebase (English, Spanish); 7shifts (English, French, Spanish); When I Work (English, French, German, Italian, Spanish); Connecteam (English, Hebrew, Spanish); Deputy (English plus 12, including Spanish, Vietnamese, Simplified and Traditional Chinese, Korean, Thai); WorkJam (English plus 53, including Spanish and Arabic). — [Square Team](https://apps.apple.com/us/app/square-team/id1435368303); [Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379); [7shifts](https://apps.apple.com/us/app/id731444612); [When I Work](https://apps.apple.com/us/app/-/id383126470); [Connecteam](https://apps.apple.com/us/app/connecteam/id1121613912); [Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330); [WorkJam](https://apps.apple.com/us/app/-/id1023931013)
- Minimum iOS: Deputy requires iOS 18+ (26.40.0 was the last version for iOS 17). Homebase and When I Work require iOS 17+. Connecteam requires iOS 15.5+. — [Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330); [Homebase](https://apps.apple.com/us/app/homebase-scheduling-payroll/id871544379); [When I Work](https://apps.apple.com/us/app/-/id383126470); [Connecteam](https://apps.apple.com/us/app/connecteam/id1121613912)

### Inferences
- Full Spanish localization is the floor for US hourly workforce apps. Per-user language choice, independent of the manager's language, matters for mixed-language teams.

### Gaps
- No Apple "Accessibility Nutrition Labels" or vendor accessibility statements were found for any target app. Neither the App Store pages nor the fetched help centers mention them.
- Sling's language list and details of its employee experience were available only through review-site summaries.
