# Mobile schedule for owners: how competitors build, fill and fix a week

UX Researcher, November 29, 2026. Sources are vendor help centres, read on this date unless a date is given. Mobbin has no screens from these eight apps; the phone-layout links come from other apps.

## Summary

Every app splits the work into **draft, fill, publish**. None makes filling seats one at a time the main path. Open seats get filled in two ways: **posted for staff to claim**, or **auto-assigned across the week, then reviewed before publishing**. Auto-fill is almost always desktop-only. Phones handle viewing, single edits, offering open shifts and publishing. Publish is one button with a count. Labor cost is a quiet total, never an alert.

## Per-app table

| App | Phone schedule | Open seats | Fill the week | Publish on mobile | Labor cost |
|---|---|---|---|---|---|
| Homebase | Week calendar; tap a day to add a person's shift or an open shift ([review](https://buddypunch.com/blog/homebase-review)) | Staff claim; auto-approve or manager approves ([glossary](https://joinhomebase.com/glossary/open-shifts-ifarl)) | Copy last week, templates, AI draft, then "fine-tune and publish" ([page](https://www.joinhomebase.com/free-shift-planning)) | "Build and publish your schedule from your phone" | Live total as you add shifts; overtime flagged before publish ([page](https://joinhomebase.com/features/labor-cost)) |
| When I Work | Schedule tab, More, Create Shift ([help](https://help.wheniwork.com/articles/scheduling-an-openshift-android)) | OpenShifts row; offer or assign | **Auto-Assign** fills all unpublished OpenShifts, then **Save / Revert**. Web week view only ([help, Nov 12, 2024](https://help.wheniwork.com/articles/auto-assign-shifts)) | Save & Publish | Not documented |
| 7shifts | Week view; drafts shown **yellow** ([help](https://kb.7shifts.com/hc/en-us/articles/4417514210067)) | Staff bid, manager picks ([help](https://kb.7shifts.com/hc/en-us/articles/4417519854227)) | Auto-scheduler in beta | **"Publish (x shifts)"** pinned at the bottom; republish notifies only changed staff | Labor targets |
| Sling | Shifts tab, 3-dot menu ([help](https://support.toasttab.com/en/article/Sling-by-Toast-Create-a-Schedule?lang=en_US)) | Staff apply | Auto-assign by availability, position and location; results stay unpublished (web) | Single or bulk | Cost per shift shown before publishing ([App Store](https://apps.apple.com/us/app/id922995624)) |
| Deputy | Empty shifts can't publish ([help](https://help.deputy.com/hc/en-au/articles/6054132302991)) | Bulk "make all unassigned Open"; offer to a group | Auto Build, then Auto-fill by cost, equal hours or past pattern ([help](https://help.deputy.com/hc/en-au/articles/4688892429839-Using-Auto-scheduling)) | Notify all, no SMS, or silent | Cost as a fill priority |
| Connecteam | Mobile admin tab ([help](https://help.connecteam.com/en/articles/6401351-the-admin-tab-mobile-app-schedule-management)) | **One shift with N spots**; badge for spots left ([help](https://help.connecteam.com/en/articles/6441778-how-to-create-open-shifts)) | Auto-scheduler (desktop) | Bulk publish by date range, **summary first** | Not documented |
| Gusto | Time, Scheduling, Actions ([help](https://support.gusto.com/article/240820142138347)) | Staff claim | Duplicate reports shifts that "could not be duplicated" | Draft, then Publish ([help](https://support.gusto.com/article/240826140742287)) | Not documented |
| Square Team | You build on the web Dashboard; the phone app is staff-only ([help](https://squareup.com/help/article/7155)) | Offer to a job title | Copy previous weeks | **Summary of people, shifts and hours**; notify affected staff or all | Forecast with overtime, **web only** |

## Strongest patterns

1. **One open shift, N seats.** Connecteam's spot count turns four seats into one item.
2. **Post seats for staff to claim.** Five of the eight apps do this. The owner approves claims instead of hunting for people.
3. **Run once, review, keep or undo.** When I Work ends with Save or Revert. Sling and Homebase leave results in draft.
4. **Name what failed.** Gusto lists the shifts it couldn't copy. No app documents counts of filled versus missed seats. That gap is open for NEVORA to fill.
5. **Draft has its own colour.** 7shifts shows drafts in yellow until they are published.
6. **The publish button shows a count, and a summary comes before sending.** Examples: 7shifts, Square, Connecteam.
7. **Labor is a passive total.** Square keeps it off the phone entirely.
8. **Phone layout: a day strip above a vertical list.** Examples: [Grab Driver](https://mobbin.com/screens/a2a5d8de-302d-47a0-9c99-ec6ccbc0ac54), [DoorDash Dasher](https://mobbin.com/screens/8d69e6a0-4bd7-4d7c-a8ec-80ceab158909), [Crouton](https://mobbin.com/screens/020218c7-97d2-4f0e-9a71-eca91123b5c1). None of the eight apps documents a person-by-day grid on phones.

**Loading and speed:** no vendor documents skeletons, progress states or optimistic updates. Answering this needs hands-on device testing.

## Recommended simplest phone flow

1. **The header shows one next step:** "4 open seats this week" and one pill, **Fill open seats**. A chip shows the status: amber for draft, green for published. Labor is one quiet line ("Est. labor $X"), with no alerts.
2. **Body:** a day strip above a list grouped by location, then shift. Each row shows "2 of 3 filled", and an empty seat is a tappable slot.
3. **The bottom sheet offers two choices:**
   - **Suggest people:** one proposed person per seat, pre-checked and swappable, then **Assign 4**.
   - **Offer to team:** post all the seats for qualified staff to claim, with optional approval.
4. **The result banner** reads like this: "3 assigned, 1 still open: Sat PM, Location 2 (no one available)". It offers **Undo** and **Offer this one**. Everything stays in draft.
5. **A pinned Publish (N changes) button** leads to a summary of people, shifts, hours and labor, then a choice to notify changed staff or everyone.
6. **Copy last week** sits in the week menu and reports what it couldn't copy.

Draft scorecard (the Product Designer sets the final score): Usability 2, Familiarity 2, Trust 2, Accessibility 2, Brand 1, Durability 2, Cost 1, Continuity 1, for 13 of 16.

## Gaps

- Mobbin has no screens from these eight apps.
- No documentation covers mobile auto-fill or copying a week in When I Work, Sling, Deputy or Connecteam.
- Loading behaviour has not been tested on a device.
