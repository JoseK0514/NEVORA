# How Homebase, When I Work, 7shifts and Sling handle no-call/no-shows (vendor-documented behavior only)

Research date: 2026-11-30. Sources are vendor help centers, vendor feature pages and vendor release notes only. Page dates are given where the page showed one.

**Source access caveats (read first):**
- **7shifts:** kb.7shifts.com returned HTTP 403 to direct fetches. The 7shifts findings below come from search-engine extracts of kb.7shifts.com articles. The URLs are real vendor pages, but I could not read the full text myself. Re-verify the exact wording before quoting it in product copy.
- **Homebase:** support.joinhomebase.com/hc/... articles returned HTTP 401 to direct fetches. "How to track Sick Days and No-Shows" and "Employee performance widget" are known only through search extracts, which described one article as roughly 857 days old. The "Understanding Timesheet Columns" article (support.joinhomebase.com/s/article/..., dated Nov 10, 2026) and the attendance-management feature page were fetched directly.
- **When I Work and Sling:** articles were fetched directly.

**Labels used in these notes:**
- **AUTO:** the system detects or flags the event without a person acting.
- **MANUAL:** a manager or admin has to act.

---

## Q1. Is a missed clock-in detected automatically? After how long, and who is alerted?

### Takeaway
All four vendors document some automatic signal for lateness. Only When I Work and 7shifts document an automatic **no-show** detection rule with timing:
- **When I Work:** "Missed clock in" while the shift is in progress, then "No show" once the shift end passes.
- **7shifts:** an auto "No-show" shift flag tied to a 2-hour window.

Homebase's marketing pages say it auto-flags no-shows to managers but give no timing. Sling documents automatic **late** tracking only. In Sling, no-shows are marked manually.

### Cited Findings

**When I Work (AUTO)**
- The dashboard Attendance Notices card shows these notice types: late clock-ins, forgotten clock-outs, wrong-location clock-ins and missed clock-ins. Notices are generated from two Attendance Settings: "How early can employees and supervisors clock in for a shift?" and "Notify users when they miss a clock in/out". The article targets Admins, Managers and Supervisors and was updated March 12, 2025. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **"Missed clock in"** is generated when there is no clock-in and the shift is still in progress.
  - If the user then clocks in during the shift, a late clock-in notice replaces it.
  - If the user has not clocked in by the scheduled shift end, a **"No show"** notice is generated.
  - Source: [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **"Clocked in late"** fires when a clock-in falls after the "Notify" timeframe set by the admin. The page gives no default value. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **Who is alerted:** the notices appear on the dashboard for Admins, Managers and Supervisors. The "Missed clock in" notice offers a **Send Reminder** action, which sends the user a shift reminder. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)

**7shifts (AUTO, admin-enabled)**
- **Auto shift flags:** if an Admin has enabled "Auto-Shift Flags" in Time Clocking settings, Late and No-show flags are applied automatically from punch data. A "Late tolerance" grace period sets when a punch counts as late. — [7shifts: How to use shift flags to track employee attendance](https://kb.7shifts.com/hc/en-us/articles/4417513808403) (search extract)
- **No-show rule:** a shift is auto-flagged No-show when there is no punch-in within the scheduled shift time. A shift is also auto-flagged No-show when there is no punch-in "less than 2 hours before/after the shift's scheduled start time". The vendor's wording is ambiguous. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **Late punch linking:** an employee who clocks in 1–9 hours after the scheduled start still has the punch associated with the original shift. After 10 hours, the punch is tagged "No Scheduled Shift" for that pay period. Punching in after 10 hours also requires the "Allow punch without shift" setting. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **Missed-punch alerts (separate from flags):**
  - Under Time Clocking > Settings, an admin turns on manager punch-in and/or punch-out alerts and enters the timeframe after which a late-punch alert is sent.
  - Employee punch-in reminders ("Send punch-in reminders to employees") have their own separate timeframe.
  - Alerts go to the managers on duty, and a shift must be scheduled at the time of the missed punch.
  - If no manager is scheduled, the alert goes to the Admin, provided the Admin has missed-punch notifications turned on.
  - Source: [7shifts: Alerts for Missing Punches](https://kb.7shifts.com/hc/en-us/articles/4417513628307-Alerts-for-Missing-Punches) (search extract)
- **Alert timing:** punch alerts from 7punches (7shifts' own clock) are real-time. Alerts from some POS integrations may be delayed by up to 6 minutes. Tapping the mobile push notification opens the shift details. — [7shifts: Alerts for Missing Punches](https://kb.7shifts.com/hc/en-us/articles/4417513628307-Alerts-for-Missing-Punches) (search extract)

**Homebase (AUTO, per marketing pages; timing not documented)**
- The FAQ says Homebase "automatically flags late arrivals or no-shows to managers" and sends alerts "if they are late, clocking out early, or no-shows based on shifts scheduled". It also says "Get automatic flags for absences, no-shows, PTO, and see attendance patterns." The page shows no explicit date (footer © 2026). — [Homebase: Attendance Management](https://www.joinhomebase.com/time-clock/attendance-management)
- Homebase's late-employee page says the time clock tracks when an employee clocks in late and sends alerts each time this happens. — [Homebase: Late employee alerts](https://www.joinhomebase.com/time-clock/late-employee-alerts) (search extract)
- The time clock product page lists late alerts to managers on the Essentials plan and above. — [Homebase: Time Clock](https://www.joinhomebase.com/time-clock) (search extract)
- Homebase sends automatic reminders to employees' phones when they forget to clock in or out. — [Homebase: Time Clocks](https://www.joinhomebase.com/products/time-clocks) (search extract)

**Sling (AUTO for late only; no-show not auto-detected)**
- On the Business subscription, an admin enables the time clock and then a late-arrival setting under Settings > Time Clock, where they set how late counts as "late".
  - "Any time an employee clocks in after this threshold, they will automatically be counted as late." Late arrivals are recorded in the attendance report.
  - The page says nothing about notifications to managers or employees.
  - Updated February 24, 2026.
  - Source: [Sling: How do I track late employees?](https://support.getsling.com/en/articles/3872235-how-do-i-track-late-employees)
- With the Toast time clock, the steps are Settings > Time Clock > enable Kiosk > enable Late arrival > set minutes > Save. Late arrivals are then tallied per employee under Reports > Attendance. — [Sling: Track late employees when using the Toast time clock](https://support.getsling.com/en/articles/9585059-track-late-employees-when-using-the-toast-time-clock) (search extract); [Toast: Sling by Toast Time Clock Settings](https://support.toasttab.com/en/article/Sling-by-Toast-Time-Clock-Settings) (updated May 21, 2026)
- **Employee-side reminders:** the vendor's App Store listing says employees can set shift alarms, and that Sling sends notifications when employees forget to clock in. — [Sling on the App Store](https://apps.apple.com/us/app/id922995624) (search extract)
- Shift alarms can be delivered by SMS, email or push. Only email is available on the Free version. — [Sling: Shift alarms](https://support.getsling.com/en/articles/1294851-shift-alarms) (search extract)
- Admins and managers cannot change an employee's notification settings. — [Toast: Sling by Toast Preferences and Notifications](https://support.toasttab.com/en/article/Sling-by-Toast-Preferences-and-Notifications) (search extract)

### Inferences
- The two documented detection models differ.
  - **When I Work** escalates in two stages: "Missed clock in" during the shift, then "No show" after the shift ends.
  - **7shifts** uses a fixed window around the scheduled start.
- In both, detection depends on admin settings, and no default threshold is documented.
- Sling's no-show page (Q2) describes only manual marking, so Sling appears to have no automatic no-show detection. This conclusion rests on the absence of documentation.

### Gaps
- **Homebase:** the late threshold, the timing of the no-show flag, and the alert channel and recipients are not documented on pages I could read.
- **When I Work:** the default "Notify" timeframe is not documented. Whether notices are also pushed to phones, beyond the dashboard, is not documented on the page read.
- **Sling:** a manager-facing alert for a late or missed clock-in is not documented.
- **7shifts:** default timeframe values are not documented.

---

## Q2. Who records or marks a no-show, and what is the exact UI label?

### Takeaway
- **Sling:** manual only ("Mark as no show").
- **Homebase:** manual ("Mark as No-Show" with a reason), plus an automatic "No-Show" display on the timecard.
- **7shifts:** an automatic "No-show" flag that managers can override manually.
- **When I Work:** the system raises a "No show" *notice*, and a person resolves it with "Report Absence" or "Create time entry". When I Work's recorded status is an "Absence", not a "no-show".

### Cited Findings

**Sling (MANUAL)**
- Business-plan admins and managers can mark a no-show; the feature isn't available on Premium or Free.
  - **Web:** Schedule > click the shift > options (3 dots) > **"Mark as no show"** > add a comment (for example, the reason) > choose what happens to the shift > Save. "A no-show event" is then added for that employee.
  - **Mobile:** Shifts tab > Full schedule > tap the shift > same steps.
  - A separate action, **"Mark as sick callout"**, exists.
  - Updated December 4, 2024.
  - Source: [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)

**Homebase (AUTO display, plus MANUAL marking)**
- If an employee doesn't clock in for a scheduled shift, the Time Card column shows **"No-Show"**. The **Issues** column "Displays an alert icon to indicate issues with a time card", such as missed breaks, overtime, missing clock-outs or no-shows. Dated Nov 10, 2026. — [Homebase: Understanding Timesheet Columns](https://support.joinhomebase.com/s/article/Timesheet-Columns)
- **Manual marking:**
  - Timesheets tab > select the date range > click the timecard for the sick or no-show day > **"Mark as No-Show"** (or sick) with a reason.
  - To reverse it, enter actual clock times or delete the timecard.
  - Employees cannot enter the no-show reason. Only managers and admins can.
  - Source: [Homebase: How to track Sick Days and No-Shows](https://support.joinhomebase.com/hc/en-us/articles/115000239772-How-to-track-Sick-Days-and-No-Shows) (search extract; the article may be old, about 857 days)

**7shifts (AUTO, plus MANUAL override)**
- Shift Flags record when employees call in **Sick**, **No-show**, **Late**, get **Called in** or **Called off**. A No-show is defined as an employee who doesn't arrive and doesn't contact management. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- With Auto shift flags on, shifts are flagged late or no-show automatically, and managers can override them manually on the schedule. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- "Shift flags must always be updated manually if you make punch corrections after the fact." The flag does not re-evaluate when a punch is edited. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- A May 2026 release note mentions new flag types and a right-click menu for flags. I did not read its full content. — [7shifts: What's New May 2026](https://kb.7shifts.com/hc/en-us/articles/51337294608147-What-s-New-May-2026) (search extract)

**When I Work (AUTO notice, plus MANUAL resolution)**
- The **"No show"** notice is generated when there is no clock-in and the shift end time has passed.
  - Its actions are **Show Details**, **Report Absence** (shown only if Absences are enabled in Scheduling Settings) and **Create time entry**.
  - Report Absence opens a window to add a note and report the user absent.
  - Source: [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- Absence tracking is turned on with the **"Track Absences"** toggle in Scheduling Settings.
  - Users self-report with **"I Can't Make It"**, but only for shifts starting within 24 hours or already in progress.
  - Admins, managers and supervisors can also report absences for past shifts, from the scheduler or dashboard.
  - Updated June 1, 2023.
  - Source: [When I Work: How Tracking Absences Works](https://help.wheniwork.com/articles/how-tracking-absences-works)
- Managers can mark an employee absent from the scheduler, and an indicator then appears on the schedule. — [When I Work: Reporting absences for a user](https://help.wheniwork.com/articles/reporting-absences-for-a-user-computer) (search extract)

### Inferences
- When I Work has no separate excused/unexcused status on the pages read. A reported absence and an unreported no-show both end up recorded as an "Absence". The difference shows only in the notice type ("No show") and in any note the manager adds.
- None of the four documents an "Unexcused" label on the help pages read. Homebase's marketing page mentions "excused and unexcused absences" patterns (see Q7), but no UI label for them is documented.

### Gaps
- **Homebase:** whether the automatic "No-Show" timecard state counts as "marked", versus a manager having to confirm it, is not documented clearly.
- **7shifts:** the exact current flag labels after the May 2026 release are not verified.

---

## Q3. How does a no-show appear on the timecard or timesheet? Are hours ever invented?

### Takeaway
- **Homebase:** a "No-Show" cell plus an Issues alert icon on the timesheet.
- **7shifts:** the flag sits beside the punch data, not inside it.
- **When I Work:** the notice offers "Create time entry", but the vendor does not document the timesheet's appearance.
- **Sling:** a "no-show event" is recorded, and no timesheet behavior is documented.

None of the vendors documents creating paid hours for a no-show automatically. Hours appear only if a manager enters times.

### Cited Findings
- **Homebase:**
  - The Time Card cell reads "No-Show".
  - Actual Hours covers clock-in to clock-out minus unpaid breaks.
  - Total Paid Hours counts clock-in to clock-out minus unpaid breaks, plus PTO, holiday and overtime.
  - Scheduled Hours is shown separately, and "Actual vs. Scheduled" shows the difference between the two.
  - Source: [Homebase: Understanding Timesheet Columns](https://support.joinhomebase.com/s/article/Timesheet-Columns)
- **Homebase:** a no-show can be switched back by entering actual clock times, which is a manual entry. — [Homebase: How to track Sick Days and No-Shows](https://support.joinhomebase.com/hc/en-us/articles/115000239772-How-to-track-Sick-Days-and-No-Shows) (search extract)
- **When I Work:** "Create time entry" on the Missed clock in or No show notice clears the alert. It is a manual action. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **7shifts:** flags populate on the Schedules page, the Worked Hours & Wages report, the Time Clocking page, the Attendance report and the Engage page. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **Sling:**
  - Marking a no-show adds "a no-show event" for the employee.
  - For *sick callouts* only, when PTO tracking and the Sick category are enabled, the callout counts as paid by default (the manager can mark it unpaid), capped at the maximum paid hours per day.
  - No equivalent pay behavior is described for no-shows.
  - Source: [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)

### Inferences
- Homebase's columns imply a no-show timecard has 0 actual hours while still showing scheduled hours. The article does not state the hour values for a No-Show row.
- Sling's contrast between a paid sick callout and an unpaid no-show is notable. A no-show has no paid-time mechanism, while a sick callout can be paid.

### Gaps
- None of the four explicitly documents that a no-show contributes 0 hours. That is implied, not stated.
- When I Work's timesheet appearance for a shift with a No show notice or Absence is not documented.
- Sling's timesheet display of a no-show is not documented.

---

## Q4. Is the employee notified when marked a no-show? Can they dispute or respond?

### Takeaway
Mostly not documented. Sling documents the no-show event's *visibility* to the affected employee but says nothing about a notification. Homebase states employees cannot enter a no-show reason. 7shifts has a general punch dispute flow, but it is not documented as applying to no-show flags.

### Cited Findings
- **Sling:** no-show events are visible to the marking manager, other managers and the affected employee, but not to other employees. — [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)
- **Homebase:** "At this time, employees are not able to input reason for No-Show." — [Homebase: How to track Sick Days and No-Shows](https://support.joinhomebase.com/hc/en-us/articles/115000239772-How-to-track-Sick-Days-and-No-Shows) (search extract)
- **When I Work:** the "Missed clock in" notice has a **Send Reminder** action that sends the employee a shift reminder while the shift is in progress. This happens *before* the no-show stage. A notification on being reported absent is not documented. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **7shifts:**
  - Employees can review and dispute their *time punches*.
  - Approved and disputed punches, with comments, are recorded in the Punch Audit Report and Employee Time Sheet Report.
  - Sources: [7shifts: How to review and dispute your time punches (for employees)](https://kb.7shifts.com/hc/en-us/articles/16345938471699-How-to-review-and-dispute-your-time-punches-for-employees) (search extract); [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **7shifts:** Shift Feedback requests go out at the end of the *scheduled* shift, not at clock-out. So an employee who no-shows can still receive a feedback request. — [7shifts: When are Shift Feedback notifications sent?](https://kb.7shifts.com/hc/en-us/articles/20843291480851-When-are-Shift-Feedback-notifications-sent) (search extract)

### Inferences
- No vendor documents a formal "dispute this no-show" flow. Where a dispute is possible (7shifts), it covers punches, not attendance flags.

### Gaps
- **All four:** whether the employee is notified when marked a no-show is not documented.
- **Homebase, When I Work, Sling:** a dispute or response flow for a no-show is not documented.

---

## Q5. Is there an audit trail (who marked it, when, edits)?

### Takeaway
Thin across the board. Only 7shifts documents punch-level audit reporting. None documents an audit log specific to a no-show mark.

### Cited Findings
- **7shifts:** approved and disputed punches, with comments, are recorded in the Punch Audit Report and the Employee Time Sheet Report. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **7shifts known inconsistency:** manually removing a No-show flag from the Schedule "does not currently remove it from the Engage page". The current status of this issue is unknown. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403) (search extract)
- **When I Work:**
  - The dashboard shows the last seven days of notices.
  - "Clear all notices" clears them, and "Show Cleared Notices" restores recently cleared ones.
  - The Attendance Notices Report is available in Reporting.
  - The page does not document who resolved a notice.
  - Source: [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **Sling:** the no-show stores the manager's comment. Sling's feature page says "Time, date, location, and other data points stored online" and "Accurate descriptions of no-show incidents". The page has no date (footer © 2023). — [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts); [Sling: Scheduling Software With No-Show Tracking](https://getsling.com/?p=16630)
- **Homebase:** the no-show reason is stored and exported as a CSV column (see Q6). — [Homebase: How to track Sick Days and No-Shows](https://support.joinhomebase.com/hc/en-us/articles/115000239772-How-to-track-Sick-Days-and-No-Shows) (search extract)

### Inferences
- In the vendor docs, the reason or comment field is the main documented record attached to a no-show. Recording who marked it and when is not documented by any of the four.

### Gaps
- **All four:** an audit log of who marked or unmarked a no-show, and when, is not documented.

---

## Q6. What is the effect on timesheet approval and payroll export or finalization?

### Takeaway
Largely not documented. No vendor states that an unresolved no-show blocks timesheet approval or payroll. Homebase documents a no-show reason column in its CSV export. 7shifts shows flags in its Worked Hours & Wages report.

### Cited Findings
- **Homebase:** when you export to CSV, a column is added at the END of the export with the reason for the No-Show or Sick Day. — [Homebase: How to track Sick Days and No-Shows](https://support.joinhomebase.com/hc/en-us/articles/115000239772-How-to-track-Sick-Days-and-No-Shows) (search extract)
- **Homebase:** no-shows are one of the issue types flagged in the Issues column with an alert icon. The article does not say whether an issue blocks approval. — [Homebase: Understanding Timesheet Columns](https://support.joinhomebase.com/s/article/Timesheet-Columns)
- **7shifts:** flags populate the Worked Hours & Wages report. — [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **When I Work:** approving a time record approves the whole timesheet if it's the only record, or if the other records in that timesheet are also approved. Nothing ties no-show notices to approval. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **Sling:** the Business Reports tab includes an exportable payroll report of hours, wages, positions and pay rates. No no-show interaction is documented. — [Toast: Sling by Toast Time Clock Settings](https://support.toasttab.com/en/article/Sling-by-Toast-Time-Clock-Settings)

### Inferences
- Because no hours are created automatically (Q3), a no-show adds no pay by default in all four products. None documents an explicit "exclude from payroll" rule.

### Gaps
- **All four:** whether an unresolved missed shift blocks approval or payroll is not documented.
- **Homebase:** the "Timesheets and Payroll Prep" article ([link](https://support.joinhomebase.com/hc/en-us/articles/360050898232-Timesheets-and-Payroll-Prep)) could not be read (401).

---

## Q7. Attendance reports, points or occurrence policies, and warnings or write-ups

### Takeaway
- All four have some attendance reporting.
- **7shifts** counts no-shows on its Engage dashboard.
- **Homebase** counts no-shows in an employee performance widget.
- **Sling** puts late arrivals (and, per Toast, no-show info) in Reports > Attendance.
- **When I Work** has an Attendance Notices Report.

None of the four documents an attendance-points or occurrence policy engine, or automatic disciplinary write-ups.

### Cited Findings
- **7shifts:** the Engage dashboard's Attendance section counts the occurrences in a week where an employee was scheduled and did not show up. Flags also feed the Attendance report. — [7shifts: Engage (Team) Dashboard Overview](https://kb.7shifts.com/hc/en-us/articles/4417505322131-Engage-Team-Dashboard-Overview) (search extract); [7shifts: Shift flags](https://kb.7shifts.com/hc/en-us/articles/4417513808403-Shift-Flags-Track-Sick-Time-No-Shows-and-Lates) (search extract)
- **Homebase:** the employee performance widget counts no-shows, defined as published scheduled shifts without a timecard that are at least 1 day old. Stats are calculated once per day. — [Homebase: Employee performance widget](https://support.joinhomebase.com/hc/en-us/articles/235242767-Employee-performance-widget) (search extract)
- **Homebase marketing pages:**
  - "Identify patterns with attendance reports and analytics to manage each employee's performance."
  - Patterns for excused and unexcused absences, and a running attendance record per employee.
  - Per-location reports and company-wide roll-ups.
  - Source: [Homebase: Attendance Management](https://www.joinhomebase.com/time-clock/attendance-management)
- **Homebase:** a real-time view of who's clocked in, late or a no-show, plus no-show and on-time rates per employee. — [Homebase: Free employee attendance software](https://www.joinhomebase.com/free-employee-attendance-software) (search extract)
- **Sling:** late arrivals are tallied per employee for the selected date range under Reports > Attendance. — [Sling: Track late employees when using the Toast time clock](https://support.getsling.com/en/articles/9585059-track-late-employees-when-using-the-toast-time-clock) (search extract)
- **Sling (two sources disagree on whether no-shows reach the report):**
  - A search summary of the same Sling page said the no-show info "will be added to your Attendance report".
  - My direct read of that page found sick callouts listed for the Attendance and Time Off reports, but it did not confirm that no-shows appear there.
  - Treat this as unconfirmed.
  - Source: [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)
- **Sling:** the sick callout flow shows the employee's sick callout count for the calendar year. — [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)
- **Sling:** the pricing page lists attendance reports, no-shows and late arrivals as Business-tier features. — [Sling pricing](https://getsling.com/pricing/) (search extract)
- **When I Work:** the Attendance Notices Report is in Reporting. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)

### Inferences
- In these products, attendance consequences are reporting only. Counting is automatic (7shifts Engage, Homebase widget), but deciding what to do about it is left to the manager.

### Gaps
- **All four:** attendance points, occurrence thresholds, automatic warnings and disciplinary write-ups are not documented.
- The 2-hour versus 1-day definitional difference between 7shifts (flag) and Homebase (performance widget) is notable. Homebase's own timesheet "No-Show" timing is not documented.

---

## Q8. What happens to the shift itself (uncovered, offered to others)?

### Takeaway
Sling and When I Work both document coverage choices at the moment the absence is recorded. Homebase and 7shifts do not document coverage actions tied to a no-show.

### Cited Findings
- **Sling:**
  - When marking a no-show, the manager chooses what happens to the shift: leave it uncovered, assign it to someone else, unassign it, make it available, or offer it.
  - For a future sick callout, the shift can be made available for pickup.
  - Source: [Sling: No-shows and sick callouts](https://support.getsling.com/en/articles/2279069-no-shows-and-sick-callouts)
- **When I Work:**
  - A self-reported absence removes the shift from the user's schedule.
  - A pending swap is cancelled automatically, and a pending drop request appears in the Actions column of the Absences page.
  - Management uses **"Get Shift Covered"**, then either **"Move to Open"** (eligible users can pick it up) or **"Find Replacement"** (offered to specific users).
  - Source: [When I Work: How Tracking Absences Works](https://help.wheniwork.com/articles/how-tracking-absences-works)
- **When I Work:** the "Absence" notice's Show Details lets you delete the absence or find coverage for the shift. — [When I Work: Attendance Notices](https://help.wheniwork.com/articles/attendance-notices-computer)
- **7shifts:** a separate article covers what to do when an employee is absent or calls in sick. I did not read its content. — [7shifts: What to Do When an Employee is Absent or Calls in Sick](https://kb.7shifts.com/hc/en-us/articles/4417505264787-What-to-Do-When-an-Employee-is-Absent-or-Calls-in-Sick) (title only)
- **7shifts:** a "Who's Working" real-time shift monitor for managers exists. I did not read its content. — [7shifts: Monitor your shift in real time with Who's Working](https://kb.7shifts.com/hc/en-us/articles/52542828339731-Monitor-your-shift-in-real-time-with-Who-s-Working-Getting-Started-for-Managers) (title only)

### Inferences
- Coverage only matters while the shift is still running. When I Work's in-shift "Missed clock in" stage, with Send Reminder, Report Absence and then find coverage, is the only documented flow that lets a manager act on a no-show while the shift is still happening. Sling's coverage options are tied to manual marking, and no auto-detection is documented.

### Gaps
- **Homebase:** what happens to the shift on a no-show is not documented.
- **7shifts:** coverage actions linked to a No-show flag are not documented in the material accessible to me.
