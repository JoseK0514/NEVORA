# No-call/no-show handling in Deputy, Connecteam, Square Team (Shifts) and QuickBooks Time (vendor-documented only)

Research date: 2026-11-30. Scope: vendor help centers and official pages only. Every claim is followed by a direct URL.

**How the evidence was gathered (read this first):**
- **Fetched and read in full:** Connecteam (3 articles) and QuickBooks Time (3 articles).
- **Deputy:** help.deputy.com returned HTTP 403 to the fetch tool on every article. Deputy claims below come from search-engine extracts of the named help.deputy.com articles, with the article URL cited. Quoted phrases are as surfaced by the search index. They are marked **[search extract]**. Verify them by opening the article in a browser.
- **Square:** squareup.com help articles returned HTTP 429 to the fetch tool. Square claims come from search extracts of official help URLs and are marked **[search extract]**. Square Community (moderator or user) posts are not vendor documentation. They are listed only as context and labeled **[community, not vendor docs]**.

---

## 1. Automated detection of a missed clock-in (alert, timing, recipients)

### Takeaway
Connecteam and QuickBooks Time both document schedule-based missed clock-in alerts.
- **Connecteam:** the admin alert uses an admin-set "X minutes after shift start" threshold.
- **QuickBooks Time:** a "Forgot to clock in after shift started" notification exists, but its timing and recipients are only partly documented.
- **Deputy:** documents passive detection. The timesheet shows as Unsubmitted or Absent, and there is an optional reminder extension. No manager "no-show" push alert was found.
- **Square:** official docs mention late and no-show alerts inside Workday and Labor Cost reports. Who gets notified is not clearly documented by Square.

### Cited Findings

**Deputy**
- **[search extract]** When a team member doesn't clock on for a scheduled shift, the timesheet appears in the Approve Timesheets tab as **unsubmitted** (legacy experience). See [Deputy: What do I do with the timesheet if a team member forgets to clock on or off?](https://help.deputy.com/hc/en-au/articles/4689857967375-What-do-I-do-with-the-timesheet-if-a-team-member-forgets-to-clock-on-or-off).
- **[search extract]** In the new Timesheets experience, the status **Absent** means the scheduled shift has ended and the team member didn't clock in or out. A **Late** status also exists. Sources: [Deputy: Moving to the new Timesheets experience](https://help.deputy.com/hc/en-au/articles/6997346222735-Introduction-to-the-new-Timesheet-Approval-experience) and [Deputy: Approving your team's timesheets](https://help.deputy.com/hc/en-au/articles/6997348381327).
- **[search extract]** An optional Deputy extension, set up by users with Location Manager, System Administrator or Advisor access, sends reminders to team members who have not submitted a timesheet for a scheduled shift. See the [Deputy Timesheets help category](https://help.deputy.com/hc/en-au/categories/4614232027023-Timesheets) and the [4689857967375 article](https://help.deputy.com/hc/en-au/articles/4689857967375-What-do-I-do-with-the-timesheet-if-a-team-member-forgets-to-clock-on-or-off).

**Connecteam**
- Admins can be notified when an employee is late for a scheduled shift and hasn't clocked in. Source: [Connecteam: Can I notify admins if an employee is late for a shift](https://help.connecteam.com/en/articles/10274727-can-i-notify-admins-if-an-employee-is-late-for-a-shift).
  - **Alert texts:** "A user didn't clock into a shift that started X minutes ago" (Time Clock) and "A user didn't check into a shift that started X minutes ago" (Job Scheduling check-in).
  - **Timing:** the admin sets X. No default is documented.
  - **Settings path:** Job Scheduling > scheduler > Settings > Notifications.
  - **Prerequisite:** turn OFF "Users can clock in without scheduled shifts" under Time Clock Settings > Clock in & out.
- There is **no** automatic alert to the employee who hasn't clocked in. Notifying users who forget to clock in is described as a roadmap item. Employees can get pre-shift reminders ("Before shift starts" lead time) instead. Source: [Connecteam: Can employees get notified when they don't clock into a shift](https://help.connecteam.com/en/articles/9335763-can-employees-get-notified-when-they-don-t-clock-into-a-shift).
- **Passive monitoring:** the Attendance widget on the overview page shows who is "Running Late" and by how long. Job Scheduler "View by users" shows a yellow clock for running late and a green clock for clocked in. Source: [Connecteam: Monitoring late clock-ins](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins).
- **Auto report:** an emailed PDF or Excel Time Clock User Report filtered to "Users that haven't clocked in yet today." It can be limited to employees scheduled that day and is sent after the usual start time. It requires the Operations Expert plan or higher. Source: [Connecteam: Monitoring late clock-ins](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins).

**Square Team / Shifts**
- **[search extract]** Square's Shifts getting-started guide says the Workday and Labor Cost reports show alerts for early, late and **no-show** clock-ins. Source: [Square: Get started with Square Shifts](https://squareup.com/help/ca/en/article/5742-get-started-with-square-timecards) (US version: [article 5742](https://square.com/help/us/en/article/5742)).
- **[search extract]** Square defines alerts as "issues flagged in your Square Dashboard." Notifications are "proactive messages received by email and in your Square Dashboard Notification Center." The examples listed are break, shift and overtime violations, not late clock-ins. Source: [Square: Manage schedule requests](https://squareup.com/help/us/en/article/8388-manage-schedule-requests).
- **[search extract]** Timecard settings for early and late clock-ins can be customized. Blocking early or unscheduled clock-ins requires Shifts Plus or Premium. Source: [Square: Set up time tracking](https://squareup.com/help/us/en/article/8389-set-up-time-tracking).
- **[community, not vendor docs]** A Square moderator points to Staff & Payroll > Team > Settings > Notifications & Alerts for late clock-in and clock-out notifications ([thread](https://community.squareup.com/t5/Square-Staff-and-Payroll/Staffing-Notifications-Late-Clock-Ins-Outs/m-p/773596)). Sellers report these reach only the employee or the Workday view, not managers ([thread](https://community.squareup.com/t5/Staff-Payroll/Alert-time-frame-for-shift-clock-in-outs/m-p/730451)). An open feature request asks for a manager alert when no clock-in happens within X minutes ([thread](https://community.squareup.com/t5/Feature-Requests/Alert-for-late-clock-ins/idi-p/794964)).

**QuickBooks Time**
- A **Tardies and absences** report exists. Definitions: "A tardy is reported when a team member didn't clock in at the scheduled time." "An absence is reported when a team member didn't clock in at any time during the scheduled shift." Source: [QuickBooks Time: Run tardies and absences report](https://quickbooks.intuit.com/learn-support/en-us/help-articles/run-tardies-and-absences-report/00/380645).
- **Report details:**
  - Path: Reports > Schedule Reports > Tardies.
  - Tardy threshold filter: 1, 5, 10 or 20 minutes, plus an "Include absences" option.
  - Covers only team members assigned to a Schedule shift with clock in/out times. Manual hours are excluded.
  - Currently clocked-in users don't show as tardy, so Intuit suggests rerunning the report at end of day.
  - Listed for the Premium and Elite plans.
  - Source: [same article](https://quickbooks.intuit.com/learn-support/en-us/help-articles/run-tardies-and-absences-report/00/380645).
- **Schedule notifications:**
  - Company-wide settings (admins only): Company Settings > Notifications.
  - Per-person settings: My Team > person > Notifications. These override company-wide settings.
  - "All notifications are sent to team members, unless otherwise specified in the Company Settings."
  - Source: [QuickBooks Time: Manage schedule notifications and permissions](https://quickbooks.intuit.com/learn-support/en-ca/help-article/feature-preferences/quickbooks-time-schedule/L2Lb0SXdv_CA_en_CA).
- **Clock reminders:** the documented types are "Clock in Reminder," "Clock out Reminder," "Days the reminders are sent," "Notification for when a clock in/clock out is adjusted" and "Notification when notes are added or edited." The article gives no offsets and describes no late or early alerts. Source: [QuickBooks Time: Set clock in and out reminders](https://quickbooks.intuit.com/learn-support/en-us/help-articles/set-company-or-employee-clock-in-and-out-reminders/00/381067).
- **[search extract]** Schedule notifications under My Team > Notifications include "One hour before shift starts" and "Forgot to clock in after shift started." Schedule users can also set alerts for early or late clock-ins to a shift. These came from a search extract of the [QuickBooks Time Tardies/Absences help pages](https://quickbooks.intuit.com/learn-support/en-us/run-reports/run-tardies-and-absences-report/00/380645) and Intuit community answers. The fetched official articles did not show these labels.

### Inferences
- None of the four documents a dedicated "no-show detected" push alert to a manager that is separate from the late or missed clock-in alert. Connecteam's "didn't clock into a shift that started X minutes ago" is the closest documented equivalent.

### Gaps
- **Deputy:** whether managers get an automatic push or email when a shift goes Late or Absent is not documented in the material reached. The threshold for "Late" is also not documented there. (403 blocked direct reading.)
- **Square:** timing threshold and recipients for late or no-show alerts are not documented in official material reached.
- **QuickBooks Time:** the timing offset and recipients of "Forgot to clock in after shift started" are not documented in the fetched official articles.

---

## 2. Who records or marks the no-show, and the exact UI labels

### Takeaway
Only Deputy (Unsubmitted or Absent) and QuickBooks Time (Absence) have documented system-derived statuses for a scheduled shift with no punch. In both, the manager then decides what to do with it. Connecteam and Square document no "no-show" status or manual "mark as no-show" action.

### Cited Findings
- **Deputy, system-derived status [search extract]:** Unsubmitted (legacy) and Absent or Late (new). Absent means "the scheduled shift has ended and the team member didn't clock in or out." Source: [Deputy: Moving to the new Timesheets experience](https://help.deputy.com/hc/en-au/articles/6997346222735-Introduction-to-the-new-Timesheet-Approval-experience).
- **Deputy, manager action: Discard [search extract].** The Deputy glossary says **Discarded** hides a timesheet when a team member was scheduled but did not work and the timesheet was not converted to a Leave timesheet. Sources: [Deputy Glossary of Terms](https://help.deputy.com/hc/en-au/articles/13993499739919-Deputy-Glossary-of-Terms) and the [forgot-to-clock-on article](https://help.deputy.com/hc/en-au/articles/4689857967375-What-do-I-do-with-the-timesheet-if-a-team-member-forgets-to-clock-on-or-off).
- **Deputy, manager action: convert to leave [search extract].** To keep a record of the no-show, or log it as something like sick leave, the manager amends or converts the timesheet to a **leave timesheet** instead of discarding it. Conversion requires the timesheet to be pending, absent, late or upcoming. Adding a leave timesheet from scratch must be enabled by a System Administrator in Business Settings. Source: [Deputy: How to convert a timesheet to a leave timesheet in Timesheet Approval](https://help.deputy.com/hc/en-au/articles/10209198903439-How-to-convert-a-timesheet-to-a-leave-timesheet-in-Timesheet-Approval).
- **Deputy, worked but forgot to clock [search extract]:** "Revert to schedule" (formerly "Import Scheduled Details") converts clocked hours to scheduled hours. This is meant for someone who worked, not for a no-show. Source: [Deputy: Moving to the new Timesheets experience](https://help.deputy.com/hc/en-au/articles/6997346222735-Introduction-to-the-new-Timesheet-Approval-experience).
- **Deputy, specific labels:** a "No show" leave type or "Mark as no show" button was **not found** in Deputy documentation reached. The only no-show wording surfaced is the descriptive phrase "employee didn't show up for the scheduled shift." See [Deputy: Approving timesheets (discontinuing)](https://help.deputy.com/hc/en-au/articles/4689553875471-Approving-timesheets).
- **QuickBooks Time:** the report labels the case **Absence**. It is system-computed from schedule versus punches. Source: [QuickBooks Time: Run tardies and absences report](https://quickbooks.intuit.com/learn-support/en-us/help-articles/run-tardies-and-absences-report/00/380645).
- **Connecteam:** the monitoring article doesn't define a no-show status or absence policy. Absence comes up only indirectly, through replacing late or absent employees in the Job Scheduler, the "haven't clocked in" report filter, and time-off visibility. Source: [Connecteam: Monitoring late clock-ins](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins).
- **Square [search extract]:** the term "no-show" appears only as an alert type in the Workday and Labor Cost reports. Source: [Square: Get started with Square Shifts](https://squareup.com/help/ca/en/article/5742-get-started-with-square-timecards).

### Inferences
- In Deputy and QuickBooks Time the system detects the absence. A person then resolves it: discard, convert to leave, or leave it as is.

### Gaps
- **Connecteam and Square:** a manual "mark as no-show" action is not documented.
- **Deputy:** whether a "No show" leave type is predefined, rather than created by the business, is not documented in material reached.

---

## 3. Timesheet representation (zero hours, blank, code, note; invented hours?)

### Takeaway
Deputy is the only product with a documented resolution path. The scheduled-but-unworked timesheet is either discarded (hidden) or converted to a leave timesheet. Hours are only populated from the schedule through an explicit manager action ("Revert to schedule"), and that action is meant for people who actually worked. QuickBooks Time absences carry no time entry; to change one, a manager adds hours manually.

### Cited Findings
- **Deputy [search extract]:** discard hides the timesheet, or the manager converts it to a leave timesheet. Sources: [Deputy Glossary](https://help.deputy.com/hc/en-au/articles/13993499739919-Deputy-Glossary-of-Terms) and the [convert-to-leave article](https://help.deputy.com/hc/en-au/articles/10209198903439-How-to-convert-a-timesheet-to-a-leave-timesheet-in-Timesheet-Approval).
- **Deputy [search extract]:** "Revert to schedule … will convert the selected timesheets clocked hours to the scheduled hours." This is a manual action. Source: [Deputy: Moving to the new Timesheets experience](https://help.deputy.com/hc/en-au/articles/6997346222735-Introduction-to-the-new-Timesheet-Approval-experience).
- **QuickBooks Time:** "Only tardies are editable. To change an absence, add the hours worked manually under Time Entries." Source: [QuickBooks Time: Run tardies and absences report](https://quickbooks.intuit.com/learn-support/en-us/help-articles/run-tardies-and-absences-report/00/380645).

### Inferences
- No vendor documents automatically creating hours for a no-show.

### Gaps
- **Connecteam and Square:** how a scheduled shift with no punch appears on the timesheet (blank, zero, or flagged) is not documented.
- **Deputy:** whether the leave timesheet carries hours or pay is not documented in the material reached.

---

## 4. Employee notification and dispute

### Takeaway
No vendor documents notifying the employee that they were recorded as a no-show, or a dispute flow for it.

### Cited Findings
- **Connecteam:** there is no automatic alert to employees who haven't clocked in (roadmap item). Only pre-shift reminders exist. Source: [Connecteam article 9335763](https://help.connecteam.com/en/articles/9335763-can-employees-get-notified-when-they-don-t-clock-into-a-shift).
- **QuickBooks Time:** notifications go to team members by default. A "Notification for when a clock in/clock out is adjusted" exists. Sources: [Manage schedule notifications](https://quickbooks.intuit.com/learn-support/en-ca/help-article/feature-preferences/quickbooks-time-schedule/L2Lb0SXdv_CA_en_CA) and [Set clock in and out reminders](https://quickbooks.intuit.com/learn-support/en-us/help-articles/set-company-or-employee-clock-in-and-out-reminders/00/381067).
- **Deputy [search extract]:** an optional extension sends reminders to team members about timesheets not submitted for scheduled shifts. Source: [Deputy article 4689857967375](https://help.deputy.com/hc/en-au/articles/4689857967375-What-do-I-do-with-the-timesheet-if-a-team-member-forgets-to-clock-on-or-off).

### Gaps
- No-show-specific employee notification is not documented by any of the four.
- An employee dispute or appeal of a no-show is not documented by any of the four.

---

## 5. Audit trail

### Takeaway
Not documented for no-show handling specifically in any material reached.

### Cited Findings
- **QuickBooks Time** offers a "Notification for when a clock in/clock out is adjusted." This is a change notification, not a documented audit log. Source: [QuickBooks Time: Set clock in and out reminders](https://quickbooks.intuit.com/learn-support/en-us/help-articles/set-company-or-employee-clock-in-and-out-reminders/00/381067).

### Gaps
- **All four products:** who marked or discarded the no-show and when, plus the edit history, is not documented in the material reached.

---

## 6. Effect on approval and payroll export

### Takeaway
Deputy documents one concrete approval rule: Absent (no-show) timesheets **cannot be bulk approved** and must be handled individually. Payroll-export behavior for no-shows is not documented by any vendor.

### Cited Findings
- **Deputy [search extract]:** "Absent timesheets in which the employee didn't show up for the scheduled shift can not be bulk approved." Source: [Deputy: Approving timesheets (discontinuing)](https://help.deputy.com/hc/en-au/articles/4689553875471-Approving-timesheets).
- **Deputy, newer article [search extract]:** bulk approval of "all approvable timesheets in your current view … includes both Pending and Absent timesheets." This appears to conflict with the older article. Both statements surfaced from the same search, so treat it as unresolved. Source: [Deputy: Approving your team's timesheets](https://help.deputy.com/hc/en-au/articles/6997348381327).

### Gaps
- **Deputy:** whether an unresolved Absent timesheet blocks pay-period finalization or export is not documented in the material reached.
- **Connecteam, Square, QuickBooks Time:** no-show effect on approval or payroll export is not documented.

---

## 7. Attendance reports, points or occurrence policies, warnings

### Takeaway
- **QuickBooks Time:** Tardies and absences report, documented in detail.
- **Connecteam:** Attendance widget and an emailed "haven't clocked in yet today" auto report.
- **Square [search extract]:** Workday and Labor Cost report alerts that include no-shows.
- **Deputy:** no attendance report for no-shows was found in material reached.
- No vendor documents an attendance points or occurrence policy, or automatic warnings.

### Cited Findings
- **QuickBooks Time:** Tardies and absences report details are in Section 1. Source: [QuickBooks Time article 380645](https://quickbooks.intuit.com/learn-support/en-us/help-articles/run-tardies-and-absences-report/00/380645).
- **Connecteam:** Attendance widget, bulk chat to late staff, and auto report. Source: [Connecteam article 10378790](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins). A late clock-in report article also exists: [Connecteam: Can I get a report of employees who clock in late](https://help.connecteam.com/en/articles/9023940-can-i-get-a-report-of-employees-who-clock-in-late) (not fetched).
- **Square [search extract]:** Workday and Labor Cost reports show early, late and no-show alerts. Source: [Square article 5742](https://squareup.com/help/ca/en/article/5742-get-started-with-square-timecards).

### Gaps
- **All four products:** points or occurrence policies and auto-warnings are not documented.

---

## 8. What happens to the open shift

### Takeaway
Only Connecteam documents a path: replace late or absent employees from the Job Scheduler, and message late staff. None documents the shift automatically reopening.

### Cited Findings
- **Connecteam:** the "View by users" late indicators help admins "replace late or absent employees" without leaving the schedule. The Attendance widget lets admins chat to late staff in bulk or one by one. Source: [Connecteam article 10378790](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins).
- **QuickBooks Time [search extract, community answer]:** a manager can force-send a notification by selecting a shift and clicking **Notify**. This came from an Intuit community answer, not a help article. See the [QuickBooks community](https://quickbooks.intuit.com/learn-support/en-us/quickbooks-time/employee-not-showing-up-when-scheduled/00/1449945).

### Gaps
- **Deputy, Square, QuickBooks Time:** what happens to the missed shift (reopen, offer, or leave assigned) is not documented in material reached.
