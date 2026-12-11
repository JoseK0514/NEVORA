# Owner / manager experience in leading iOS workforce apps (2025-2026)

Research date: 2026-12-05. Scope: what an owner or manager does on iPhone in Homebase, When I Work, 7shifts, Deputy, Connecteam, Sling, Square Team, with notes on gaps (WorkJam, Planday, Rotaready, Gusto were not reached).

Source-quality note: The strongest sources here are first-party help-center articles that were fetched in full (Connecteam, dated Nov 3 2026; When I Work, updated Mar 31 2025) and App Store listings fetched in full (7shifts, Square Team). Several other findings come from search-result summaries of help or changelog pages that blocked direct fetching (Deputy help center returned 403, Homebase support returned 401, 7shifts KB returned 403). Those are marked "(search summary)" so the writer can weigh them. Third-party review blogs (Connecteam, BuddyPunch, OnTheClock, Workyard) are often written by competitors and are treated as anecdotal.

## 1. How each app builds and publishes a schedule on the phone

### Takeaway
On iPhone, the leaders use a calendar grid (Day / 3-day / Week) with a floating "+" for quick add, templates or "copy" to fill a week fast, long-press for a context menu, and drag to move or resize. Publishing is a deliberate, batched step (choose a date range, see a summary or change count, then confirm) because every publish sends notifications. Connecteam has the most complete phone builder; Homebase and When I Work push heavier building to the web.

### Cited Findings

**Connecteam (most complete phone builder, help article dated Nov 3 2026)**
- View switcher behind an eye icon: Day, 3 Days, Week (time-based calendars) and List (scroll all days); toggles for "Daily totals" and "Unavailability", then Apply — [Connecteam help: The Admin Tab, mobile schedule management](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Quick add: blue "+" bottom-right, or an "add shift" button on a day; pick a job, then optional title, location, notes; assign users or turn on claiming and set number of open spots — [same](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Templates on phone: "+" then "Add shifts from template", choose a Day or Week template, review shift count, total hours and users included, tap Load (Advanced plan or higher) — [same](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Gestures: tap opens full shift details; long-press opens a menu (select, edit, duplicate, delete); in Day/3-Day/Week, long-press then drag to a new time or day, or drag top/bottom handles to change start/end; bulk delete via long-press, Select, check shifts, trash, confirm (deletion is permanent) — [same](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Publishing: publish while adding a shift, or from the publish button on the list agenda; multiple shifts by today / this week / this month / custom dates; a summary is shown before multiple shifts go live; a shift needs a title or job plus assigned users or claiming before it can publish — [same](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Conflict: a competitor review said Connecteam's mobile app lacks drag-and-drop, contradicting the help article; likely an older version — (search summary) [Connecteam best shift planning software](https://connecteam.com/best-shift-planning-software/) vs [help article](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Vendor claims an auto-scheduler that assigns open shifts by availability, role and qualifications, and flags overlapping shifts or double-bookings before go-live (vendor marketing, not confirmed as a phone feature) — (search summary) [Connecteam employee scheduling apps comparison](https://connecteam.com/online-employee-scheduling-apps/)

**When I Work (help article updated Mar 31 2025)**
- Build: Scheduler tab, tap a cell, then choose a shift template or a one-off custom shift; templates need supervisor/manager/admin — (search summary) [When I Work Scheduling Basics](https://help.wheniwork.com/articles/scheduling-basics/)
- Publish one shift: Scheduler, tap shift, Publish at bottom. Publish many: More tab, Manager Tools, "Publish & Notify", optional filter by Employee or Position, set Date / to Date, tap Send (top right), then confirm "Publish & Notify" — [When I Work: Publishing Shifts (iPhone/iPad)](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/)
- Draft state is visual: unpublished shifts show diagonal lines and are visible only to supervisors/managers until published — [same](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/)
- Copy guidance: publish over longer date ranges rather than one shift at a time because each publish notifies; unpublish before editing a published shift so staff aren't notified of intermediate edits — [same](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/)
- Employees are notified on: publish of their shifts, saved changes to a published shift, published OpenShifts they're eligible for, an OpenShift offer, deletion of a published shift — [same](https://help.wheniwork.com/articles/publishing-shifts-iphoneipad/)
- Android has only basic publishing; full-schedule publishing is better done on computer or iPhone/iPad — (search summary) [When I Work: Publishing Shifts (Android)](https://help.wheniwork.com/articles/publishing-shifts-android/)

**7shifts (App Store listing, version 2026.48.0, Nov 23 2026)**
- 2026.10.2 (Mar 9 2026): managers can save and manage schedule templates in the app — [7shifts App Store listing](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- 2026.33.0 (Aug 10 2026): the publish screen shows per-department and per-role change counts before publishing — [same](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- Listing: schedules auto-include time off and availability; notify staff by email, text or push — [same](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)

**Deputy**
- Auto Fill on mobile: on Schedule tab, choose a schedule with Empty shifts, tap "..." top right, choose Auto Fill; iOS app needs iOS 17+ — (search summary of help article) [Deputy manager guide to the mobile app](https://help.deputy.com/hc/en-au/articles/4753103029263)
- Nov 2025: "Copy Daily Shifts" returned to the mobile Schedule Daily View, rebuilt for micro-scheduling (copy is per day, not per week) — (search summary) [Deputy What's New: Copy daily shifts in mobile](https://whatsnew.deputy.com/copy-daily-shifts-in-mobile-supporting-micro-scheduling-3tcYx2)
- Auto-scheduling (from history, structures, or filling unassigned shifts) is described for the product generally; no source confirms it runs end-to-end on iPhone; plan tier for auto-scheduling is disputed between reviewers (Core vs Advanced) — (search summary) [Connecteam Deputy review](https://connecteam.com/reviews/deputy/); [RosterElf Deputy review](https://www.rosterelf.com/reviews/deputy)

**Homebase**
- Help article (about 4 years old) describes a Copy button top-right that copies the current week to a future week, and a "Review Schedule" then "Publish" flow; it is unclear whether Copy is available on phone — (search summary) [Homebase support: Copy schedules to future weeks](https://support.joinhomebase.com/hc/en-us/articles/360029533231); [Homebase support: Scheduling](https://support.joinhomebase.com/hc/en-us/articles/360050896152-Scheduling)
- Reviewer: the phone Schedule tab is essentially the desktop one except no drag-and-drop; another says mobile is restricted to day/week views — (search summary) [Workyard Homebase review](https://www.workyard.com/compare/homebase-review); [BuddyPunch Homebase review](https://buddypunch.com/blog/homebase-review/)
- Version 4.95 (Apr 2026) release note: create schedule templates or use the AI scheduling assistant — (search summary) [APKMirror Homebase 4.95](https://www.apkmirror.com/?p=13184575)
- Oct 20 2026: Homebase launched an AI assistant for scheduling and payroll; its shift-cover tool identifies and ranks replacements when the schedule changes — (search summary) [SiliconANGLE](https://siliconangle.com/?p=850756); [Homebase releases](https://joinhomebase.com/releases)

**Square Team**
- Listing: managers adjust schedules and manage teams from the app — [Square Team App Store listing](https://apps.apple.com/us/app/square-team/id1435368303)
- Manager review (Jun 2024): with 3 locations, managers can't see who is working where across the whole day at once; schedule split per location — [same](https://apps.apple.com/us/app/square-team/id1435368303)

### Inferences
- The shared phone grammar is: view switcher (Day / 3-day / Week / List), floating "+", long-press context menu, drag to move/resize, template "Load" with a pre-commit summary (count, hours, people). A premium native build should support all of it.
- Publishing is treated as a batched, reviewable commit with a preview (Connecteam summary, 7shifts change counts by department/role, When I Work date range plus confirm). Draft shifts are visually distinct (When I Work diagonal hatching).
- Week-level copy is mostly a web feature; on phone, apps offer per-shift duplicate (Connecteam), per-day copy (Deputy) or templates (Connecteam, 7shifts, Homebase). A one-tap "Copy last week" on iPhone would be a differentiator if done with a preview.
- AI/auto-fill is arriving on phone as a narrow action (Deputy "Auto Fill" empty shifts; Homebase ranked replacements), not as full auto-generation from the phone.

### Gaps
- Could not fetch Deputy, Homebase or 7shifts help pages directly (403/401); details above rely on search summaries.
- No source confirmed conflict warnings (overtime, availability clash) inside the phone shift editor for any app except Connecteam's vendor claim.
- WorkJam, Planday, Rotaready and Gusto mobile builders were not researched.
- No Mobbin-style screen galleries were reviewed; layout details come from text descriptions only.

## 2. How approvals are presented (queues, batch, warnings)

### Takeaway
Approvals live in a "Requests" area or a requests block on the manager home, filtered by type (time off, swaps, cover/open-shift claims, availability, timecard edits). Batch approval is documented for timesheets (Deputy "Select all"). Square moved approvals from web-only to phone in 2025. No source documented swipe-to-approve.

### Cited Findings
- Deputy: Timesheets tab, Pending list, open individual entries or "Select all" then approve in bulk; unapproving a timesheet must be done on the web — (search summary) [Deputy manager guide](https://help.deputy.com/hc/en-au/articles/4753103029263-Manager-guide-to-the-Deputy-mobile-app)
- Deputy Aug 2025: managers can find replacements for a whole micro-scheduling shift in mobile, and approve or reject swap requests from mobile or web — (search summary) [Deputy What's New: micro-scheduling on mobile](https://whatsnew.deputy.com/micro-scheduling-with-easier-shift-changes-on-mobile-swap-offer-find-replacement-approvals-1utFao)
- Connecteam: Requests tab with two sections, "Shift claims" and "Replacements"; approve or decline from the app — [Connecteam help](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- When I Work: "Requests Needing Approval" with tap-to-filter by request type (time off, swaps); OpenShift bids handled on web — (search summary) [When I Work Managers](https://help.wheniwork.com/ht_kb_applies_to/managers/)
- 7shifts (Jan 2026): pending Shift Pool, Time Off and Availability requests appear at the top of the mobile Manager Dashboard — (search summary) [7shifts What's New January 2026](https://kb.7shifts.com/hc/en-us/articles/48003854541587-What-s-New-January-2026)
- 7shifts 2026.37.0 (Sep 8 2026): managers can review pending Training requests; 2026.16.0 (Apr 13 2026): new hires onboard via shareable link that managers approve — [7shifts App Store listing](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- 7shifts: admins configure whether manager approval is required for shift changes — (search summary) [Connecteam 7shifts review](https://connecteam.com/reviews/7shifts/)
- Square: managers review, approve and decline timecards, availability, shift covers, swaps, open shifts and time off in the Square Team app; requests reached via Home tab bell icon, then Approve/Decline; previously timecard requests were web Dashboard only; needs "Manage timecard reports" and "Manage schedules" permissions (Team app v6.23 cited) — (search summary) [Square community: manager approval workflow on Team app](https://community.squareup.com/t5/Product-Updates/Improvement-Manager-approval-workflow-now-available-on-Square/m-p/758106); [Square: Request timecard edits](https://squareup.com/help/us/en/article/5643-timecard-management-with-square)
- Homebase: reviewer found approving leave easy from "Requests" in the app; GetApp review analysis rates timesheet approval as straightforward — (search summary) [Connecteam Homebase review](https://connecteam.com/reviews/homebase/); [GetApp Homebase reviews](https://www.getapp.com/hr-employee-management-software/a/homebase/reviews/)
- Homebase gaps: manager view shows overtime tags but none for early clock-ins or late clock-outs; one reviewer got no manager alert for early/late clock-ins — (search summary) [BuddyPunch Homebase review](https://buddypunch.com/blog/homebase-review/); [Connecteam Homebase review](https://connecteam.com/reviews/homebase/)
- Some Homebase users dislike how many things admins must approve — (search summary) [Software Advice Homebase reviews](https://www.softwareadvice.com/hr/homebase-profile/reviews/)

### Inferences
- The proven pattern is a single requests queue segmented by type, surfaced as a count/block on the manager home, with per-item Approve/Decline and bulk select for timesheets.
- Exception flags (overtime, early/late punches) on timecards are expected; missing ones get called out in reviews.
- Undo/unapprove is often web-only (Deputy) — a phone undo would be a quality signal.
- Approval settings (whether swaps need approval) reduce queue volume; reviewers complain when too much needs approval.

### Gaps
- No source found documenting swipe-to-approve, or coverage-gap/overtime warnings shown on the approve screen itself.
- No 2025-2026 detail on Sling, WorkJam or When I Work timecard approval on iPhone.

## 3. How "right now" is shown (who's on, late, labor vs sales)

### Takeaway
7shifts is the clearest model: a mobile manager Overview with status blocks (On, Overdue, Upcoming, Out, Break) that drill into names, plus real-time sales and labor and overtime alerts. Others mention live labor cost but give less detail.

### Cited Findings
- 7shifts (Jan-Feb 2026): mobile dashboard status blocks with counts for On, Overdue, Upcoming, Out, Break; tapping a block lists names and shift details; requires "Can Manage Schedules" permission for the mobile Overview — (search summary) [7shifts What's New February 2026](https://kb.7shifts.com/hc/en-us/articles/48814451240723-What-s-New-February-2026); [7shifts Overview dashboard in mobile](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app)
- 7shifts web "Who's Working" dashboard redesigned Sep 2025 for legibility, hour markers moved to top of chart — (search summary) [7shifts What's New September 2025](https://kb.7shifts.com/hc/en-us/articles/44635839952403-What-s-New-September-2025)
- 7shifts listing: track real-time sales and labor, overtime alerts for staff at risk, track lates and no-shows — [7shifts App Store listing](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- Sling: reviewers praise labor cost percentage against projected sales while scheduling; labor cost tied to paid tiers — (search summary) [Software Advice Sling reviews](https://www.softwareadvice.com/hr/sling-profile/reviews/); [Capterra Sling](https://www.capterra.com/p/142542/Sling/)
- Connecteam: "Daily totals" toggle on the schedule view — [Connecteam help](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)
- Square Team: multi-location manager can't see who's working where for the whole day at once — [Square Team App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Homebase: reviewer says reports aren't accessible in the mobile app — (search summary) [BuddyPunch Homebase review](https://buddypunch.com/blog/homebase-review/)

### Inferences
- A "right now" home for owners should lead with status counts (on / late / upcoming / on break / out) that drill into a list, then pending requests, then labor (hours or cost so far vs plan or sales). This is where 7shifts invested in 2026.
- Cross-location "who's working today" is a known pain point (Square).

### Gaps
- No detail found on Deputy, Homebase or When I Work live dashboards on iPhone in 2025-2026.
- Labor-vs-sales requires POS integration; not applicable without sales data.

## 4. Phone vs web split, and what makes the best feel premium

### Takeaway
Phones handle approvals, quick edits, publishing, live status, messaging and light building (templates, quick add). Web keeps heavy building (week copy, drag-and-drop in some apps, auto-build setup), reports, undo/unapprove, and settings. Premium signals are direct manipulation (drag/resize), preview before commit, and fast status drill-downs; complaints focus on missing parity and small-screen overview.

### Cited Findings
- Deputy: unapproving timesheets is web-only — (search summary) [Deputy manager guide](https://help.deputy.com/hc/en-au/articles/4753103029263-Manager-guide-to-the-Deputy-mobile-app)
- When I Work: OpenShift bids on web; Android publishing basic, use computer or iPhone — (search summary) [When I Work Managers](https://help.wheniwork.com/ht_kb_applies_to/managers/); [Publishing Shifts Android](https://help.wheniwork.com/articles/publishing-shifts-android/)
- Homebase: copy week documented for web; mobile lacks drag-and-drop and reports; users say mobile lacks desktop capabilities and is hard on tablets — (search summary) [Homebase support: copy schedules](https://support.joinhomebase.com/hc/en-us/articles/360029533231); [Workyard](https://www.workyard.com/compare/homebase-review); [GetApp Homebase reviews](https://www.getapp.com/hr-employee-management-software/a/homebase/reviews/)
- Homebase G2 summary (Jul 2026): limited features especially in mobile app — (search summary) [Capterra Homebase](https://www.capterra.com/p/153076/Homebase/)
- Sling: mobile limited vs desktop, lag and errors; hard to see the week's big picture on a phone — (search summary) [GetApp Sling](https://www.getapp.com/operations-management-software/a/sling/); [Software Advice Sling reviews](https://www.softwareadvice.com/hr/sling-profile/reviews/)
- Square Team: pays employees via Square Payroll (timecards, tips, commissions import automatically); announcements; edit team info and resend invites from the app — [Square Team App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- 7shifts: chat and team-wide announcements; manager-approved onboarding links — [7shifts App Store](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- Homebase messaging upgrade: threads, polls, editing, photo sharing, company-wide channels — (search summary) [Homebase releases](https://joinhomebase.com/releases)

### Inferences
- Premium on phone = direct manipulation (Connecteam drag/resize), a commit preview (7shifts change counts, Connecteam summary, template "Load" summary), visible draft state (When I Work hatching), and glanceable live status (7shifts blocks).
- Parity gaps users notice: reports, undo, week copy, cross-location views. Closing these on phone is a differentiator.
- Payroll is mostly "prep" on phone (approve timecards; payroll imports automatically in Square), with full payroll configuration on web.

### Gaps
- No direct evidence on haptics, widgets, Live Activities or other iOS-native affordances in any of these apps.
- Gusto mobile, Planday and Rotaready not researched.

## 5. App Store ratings and recurring owner-side complaints

### Takeaway
All major apps score 4.7-4.8 on the US App Store with large counts; written owner complaints cluster around mobile parity, notification reliability, multi-location views, change for its own sake, and price.

### Cited Findings
- 7shifts: 4.8 (31K ratings), v2026.48.0 Nov 23 2026 — [App Store](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)
- Square Team: 4.7 (43K ratings), v7.36 (late Nov/early Dec 2026); release notes all generic "minor bug fixes" — [App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Homebase US: 4.8 (99K); When I Work US: 4.8 (~59K); Deputy US: 4.8 (~6.6K); Sling US: 4.7 (27K); Connecteam UK 4.8 (6.1K) — (search summary of listings) [Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379); [When I Work](https://apps.apple.com/us/app/when-i-work-staff-scheduling/id383126470); [Deputy](https://apps.apple.com/us/app/deputy-shift-schedule-maker/id477070330); [Sling](https://apps.apple.com/us/app/sling-employee-scheduling-app/id922995624); [Connecteam](https://apps.apple.com/gb/app/connecteam-team-management-app/id1121613912)
- Off-store ratings are much lower: Trustpilot Deputy 2.7, 7shifts 2.5, Homebase 3.4-3.8; G2 Deputy 4.6, 7shifts 4.5, When I Work 4.4 — (search summary) [checkthat.ai Homebase](https://checkthat.ai/brands/homebase/reviews); [TrustRadius Deputy vs Homebase](https://www.trustradius.com/compare-products/deputy-vs-homebase)
- Complaints: Square home-tab redesign with unlabeled date display ("Stop changing things for the sake of change"); multi-location visibility — [Square Team App Store](https://apps.apple.com/us/app/square-team/id1435368303)
- Complaints: push notification bugs (7shifts 2024 review; Homebase users needed reinstall to get notifications; Sling notification and chat reliability) — [7shifts App Store](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612); (search summary) [Software Advice Homebase](https://www.softwareadvice.com/hr/homebase-profile/reviews/); [Software Advice Sling](https://www.softwareadvice.com/hr/sling-profile/reviews/)
- Complaints: Homebase offline clock-in failed on iPhone despite offline mode being advertised — (search summary) [Connecteam Homebase review](https://connecteam.com/reviews/homebase/)
- Complaints: per-employee pricing grows with team (Sling) — (search summary) [Software Advice Sling](https://www.softwareadvice.com/hr/sling-profile/reviews/)
- Praise: Homebase mobile commonly called user-friendly; 7shifts owner called it "a game changer" for schedules, hours, time off (2020 review) — (search summary) [TrustRadius](https://www.trustradius.com/compare-products/deputy-vs-homebase); [7shifts App Store](https://apps.apple.com/us/app/7shifts-employee-scheduling/id731444612)

### Inferences
- App Store star ratings are dominated by employee users and don't separate owner satisfaction; Trustpilot/G2 commentary is the better owner signal and is harsher.
- Reliability (notifications, offline) and parity matter more to owner reviews than visual polish.

### Gaps
- Most App Store written reviews surfaced were old (2020-2024); few 2025-2026 owner-specific reviews were found.
- WorkJam (enterprise-focused) was not researched.
