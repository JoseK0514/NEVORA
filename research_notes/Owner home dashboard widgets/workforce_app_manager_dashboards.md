# Workforce-management apps: what the owner/manager home dashboard shows for today and the week ahead

Research date: 2026-12-01. Sources are vendor help centers, release notes and product pages, plus a few third-party reviews where primary docs were unavailable. Several help.deputy.com, kb.7shifts.com and helpcenter.humanity.com pages returned HTTP 403 to the fetcher; for those, facts come from search-result snippets of those pages and are marked "(snippet)". Dates are given where the source showed them.

## 1. Per-product record of manager/owner home widgets

### Takeaway
Across the products whose docs could be read, the manager home is mostly lists and counts of exceptions: who is in, who is late or absent, open/vacant shifts, things waiting for approval, and pay-period status. Charts appear mainly for labour cost and hours, either scheduled vs actual or against sales/budget. Only one documented hourly chart exists (7shifts' mobile labour graph), and it compares labour to sales, not to staffing demand.

### Cited Findings

**When I Work: web Dashboard (supervisor/manager/admin only; article "Updated on November 3, 2023", so older)**
- **Today's Schedule:** a list of today's shifts. Clicking a shift offers **Report Absence, Move To Open, Find Replacement**. Also has an "All Schedules" dropdown, Task Lists and Calendar Sync. — [When I Work help: Using the Dashboard (Scheduling and Attendance)](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **Today's Snapshot:** a list of today's items that may need attention. Each reminder has a "view" link, plus View Schedule and **Time Tracker** to compare scheduled and clocked hours. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **Attendance Notices:** a list covering the last 7 days of users who clocked in or out early or late, were absent, or were no-shows. Actions are **Clear All Notices**, filter by type, Attendance Notices Report and Show Cleared Notices. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/); notice types from [When I Work iPhone/iPad dashboard article (snippet)](https://help.wheniwork.net/articles/using-dashboard-iphoneipad/)
- **Coverage:** a bar chart plus table showing OpenShifts or Assigned Shifts by Position, Schedule or Job Site, in day, week or month views. Controls are date navigation, "Today" and "only show with shifts", with View Shifts links. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **Worked Labor Cost:** a bar chart plus table of labour cost from time entries by position, schedule or job site, sorted high to low with percentages. Manager/admin only. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **Pay Period Complete:** an alert card that appears when a pay period has ended but isn't closed. Action: **Close Pay Period**, which opens Timesheets. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **Pay Period Forecast:** a chart of **Scheduled hours vs Projected hours** (worked so far plus remaining scheduled) and the **Difference %**. Hovering shows daily Scheduled vs Worked; Export gives a labour report. Not available for custom pay-period frequencies. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- Cards can be toggled and dragged to reorder. — [same](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- **What it does not chart:** no sales or labour % (no POS dependency) and no hourly staffing curve. The only charts are coverage by group and labour cost by group.

**Workforce.com: "Labour & Operations Dashboard Widgets" (page dated June 15, 2026)**
- **Vacant Shifts:** unfilled shifts **today, tomorrow, rest of current rota week**, and shifts open to claim. Action: View Shift Claiming. — [Workforce.com help](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- **Key Roster Stats:** a bar/line toggle showing scheduled shifts by day, scheduled hours, scheduled wage cost, SPLH and weekly totals for the current roster week. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- **Roster Status:** publishing status by location and unaccepted shifts for the **next four roster weeks**. Action: View Rosters. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- **Scheduled vs Worked Cost Variance** (vs previous week) and **Scheduled vs Worked Hours Variance**, flagged **over / under / on track**. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- **Rostered vs Actual Cost** and **Wage Cost Over Time:** line/bar toggles. **Average Hourly Rate** is compared with the previous week. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- **Attendance:** **on-time rate, late starts, early finishes, scheduled vs worked hours**, filterable by date range and team. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- Sales-dependent widgets are **Wage % Revenue, SPLH, SPLH vs Target, Wage % Revenue vs Target and Sales Forecast**. The doc says these "require sales data to be connected". Budget widgets (Labour Cost vs Budget, Labour Hours vs Budget, Forecast & Budget vs Actual) need a budget configured. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- Multi-location widgets are **Location Performance** and **Location Leaderboard**, a list ranked by Wage % Revenue, SPLH and labour cost. **Recent Activity** is a live feed of roster publishing, swaps, claiming, leave and timesheet approvals, and staff changes. — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- Cost widgets are permission-gated ("need wage visibility"). — [same](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)

**Tanda (same company lineage as Workforce.com; help article dated July 1, 2026)**
- **Live Wage Tracker:** staff count and wage spend through the day, live. Wages are award-interpreted (penalty rates and overtime). Users without cost permission see only the **Staff Count** view. — [Tanda help: Dashboard Overview](https://help.tanda.co/en/articles/390937-dashboard-overview)
- **Live Insights:** accrued wages and sales so far today, with a live graph of **Wage % of Revenue or SPLH** and a toggle for **rostered comparison**. Requires a POS integration. — [same](https://help.tanda.co/en/articles/390937-dashboard-overview)
- **Live Time Clock Feed:** clock-in events. **Who's In Today:** a live attendance report showing who is at work now, upcoming and completed shifts, and who is **absent, early, late, on leave**. **Time Clocks:** device status. **Who's Using Tanda?:** last login, for admins. **What Should I Work On?:** a task list. — [same](https://help.tanda.co/en/articles/390937-dashboard-overview)
- **Weekly Planner:** total cost of the daily roster vs timesheets, with **Variance**. Revenue is optional, for Wage %. — [same](https://help.tanda.co/en/articles/390937-dashboard-overview)
- Widgets can be dragged, hidden ("eye" icon) and restored via "Add Widget". — [same](https://help.tanda.co/en/articles/390937-dashboard-overview)

**Deputy (help pages 403'd; details from search snippets of help.deputy.com and whatsnew.deputy.com)**
- The web dashboard has a **"What's happening?"** section for the current day. Its **running-late** entries list team members currently late for their shift, and "that element can't be removed or disabled" (snippet). — [Deputy help: Managing the Dashboard on the Deputy website](https://help.deputy.com/hc/en-au/articles/4657365737231-Managing-the-Dashboard-on-the-Deputy-website)
- In the mobile manager app, the numbers under **Today** open lists of team members who are **on shift, on break, late to clock on, or scheduled later that day** (snippet). — [Deputy help: Manager guide to the Deputy mobile app](https://help.deputy.com/hc/en-au/articles/4753103029263-Manager-guide-to-the-Deputy-mobile-app)
- The Home tab has an **Insights card** that defaults to **Hours and Wages**, Last Week. Timeframes are **This week, Last week, Yesterday, Today**. Views are **Hours and Wages, Sales, Labor percentage, Sales per hour** (snippet). — [Deputy What's New: Insights on iOS](https://whatsnew.deputy.com/track-your-business-performance-on-the-go-with-insights-on-ios-1GMJGw); [help.deputy.com 6008002945551 (snippet)](https://help.deputy.com/hc/en-au/articles/6008002945551)
- Marketing copy: "See who's on shift, who's running late, and who's on break in real-time" and "Receive an alert when staff are at risk of overtime." — [Deputy features](https://www.deputy.com/features)
- **Business Insights** is reached from Schedule, not Home. It shows Scheduled vs Actual hours and costs, wage variance in red/green, and Labour %. Actuals become final only once timesheets are approved (snippet). — [Deputy help: Business Insights dashboard](https://help.deputy.com/hc/en-au/articles/4764581499919-Business-Insights-dashboard)
- The **Stats panel** on Schedule shows scheduled wage cost and labour %. Actual labour % = actual wages / actual sales (snippet). — [Deputy help: Using the stats panel](https://help.deputy.com/hc/en-au/articles/4764591177871-Using-the-stats-panel-for-smarter-scheduling)
- The **employee mini-profile** on Schedule compares Scheduled vs **Projected** vs Actual hours and cost per person (snippet, BETA). — [Deputy What's New](https://whatsnew.deputy.com/plan-smarter-with-scheduled-vs.-projected-vs.-actual-data-via-the-new-mini-profile-in-schedule-1AyFdC)
- No-shows appear in a report, not a dashboard widget. The **Attendance & absence report** gives summary stats for No shows, Late arrivals and Early departures, with a 15-minute default late tolerance. Classic Reports and Report Builder (Beta) are being discontinued in late 2026 (snippet). — [Deputy help: Attendance & absence report](https://help.deputy.com/hc/en-au/articles/9849035622927-Attendance-absence-report)

**Connecteam (release notes 2026)**
- The **Overview page Attendance** section shows **Running Late** (with how late), **Clocked In** (with clock-in times), **Late to clock out** and **On time off**. Clicking a section lists the people, who can then be bulk-messaged. — [Connecteam help: Monitoring Late Clock-Ins (snippet)](https://help.connecteam.com/en/articles/10378790-monitoring-late-clock-ins); [Connecteam help: Time Clock's Today tab](https://help.connecteam.com/en/articles/6198031-the-time-clock-s-today-tab)
- **Time Clock "Today" tab** quick filters are: late-running, scheduled, late clock-ins, currently clocked in, on time off, and **total attendance for the day**. The employee list shows status, job, **scheduled shift vs actual clock in/out**, and **Issues** (timesheet conflicts). There are map and activity views. Bulk actions are Add Shift, Import Shifts, Send Chat, Create Team Chat, Create Task and **Lock Days**. Admin only. — [Connecteam help: The Time Clock's Today Tab](https://help.connecteam.com/en/articles/6198031-the-time-clock-s-today-tab)
- The **January 2026 release** added the **"Need to clock out"** and **"Late clock out"** widgets. Stated rationale: "help prevent time theft, reduce manual checks, control labor costs, and spot issues early." **March 2026** added an **Attendance widget on the mobile feed** (clocked in, running late, absent). **June 2026** added "Customize Mobile App Widgets". **March/April 2026** added Projected Sales and Projected Labor % in timesheet daily totals. — [Connecteam release notes](https://releases.connecteam.com/)
- Admins can be notified when an employee is late and hasn't clocked in to a scheduled shift. — [Connecteam help: Notify admins if an employee is late (snippet)](https://help.connecteam.com/en/articles/10274727-can-i-notify-admins-if-an-employee-is-late-for-a-shift)

**Planday: web Home dashboard (article "updated over 2 weeks ago"; menu refresh noted)**
- Widgets, toggled via "Edit dashboard":
  - **Pending actions**: swap requests, shifts requested, Punch Clock entries, absence/leave requests. Each category links to its approval page.
  - **News**, **Events** (with RSVP) and **Birthdays** (next week).
  - **Salary percentage**: revenue-to-wages by department, compared to a budget or another department.
  - **Revenue**: needs revenue entered or a POS.
  - **Late to punch in** (formerly Daily Attendance): late, missing or missed clock-ins by department alongside scheduled shifts, shown with status colours.
  — [Planday help: Home Dashboard explained](https://help.planday.com/en/articles/30152-home-dashboard-explained)
- An older (June 2022) note says the Punch Clock widget "will display a list of today's shifts and the attendance status". — [Planday June 2022 release notes (snippet)](https://help.planday.com/en/articles/30233-june-2022-release-notes)

**7shifts (kb pages 403'd; snippets)**
- The **mobile Overview** tab has a labour graph with **hourly and daily views**, plus Actual vs Projected Sales, **Labor %** and **SPLH**. Requires the "Can Manage Schedules" permission (snippet). — [7shifts KB: Overview dashboard in the mobile app](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app)
- The **web Overview Dashboard** has a "Sales vs. Labor" graph of projected and actual sales and labour. Hovering over a day shows actual labour %, actual vs scheduled labour cost, and SPLH (snippet). — [7shifts KB: Overview Dashboard](https://kb.7shifts.com/hc/en-us/articles/4417519711251-Sales-vs-Labor-Dashboard-Overview)
- **Location Overview** (multi-location) shows average actual labour % and per-location labour % and its difference from scheduled (snippet). — [7shifts KB: Operations and Enterprise Overview add-ons](https://kb.7shifts.com/hc/en-us/articles/4417504701587-Operations-and-Enterprise-Overview-add-ons)
- The **Labor Budget Tool** at the bottom of the Schedule page sets a labour % target (scheduled labour / projected sales) to check before publishing (snippet). — [7shifts KB: Labor Budget Tool](https://kb.7shifts.com/hc/en-us/articles/52542834160659-Control-labor-costs-with-the-Labor-Budget-Tool-Getting-Started-for-Managers)

**Homebase (no primary dashboard doc found; marketing pages plus reviews)**
- Marketing describes "a real-time dashboard of who's clocked in, clocked out, on break, or late" and "automatic flags for absences, no-shows, PTO". The alert FAQ covers employees who are "late, clocking out early, or no-shows based on shifts scheduled". The attendance page does not mention overtime. — [Homebase attendance management](https://www.joinhomebase.com/time-clock/attendance-management)
- Homebase markets "real-time labor costs for the day, by hour, and across time". — [Homebase groceries page (snippet)](https://www.joinhomebase.com/groceries-and-markets) — and overtime-approach alerts. — [Homebase labor cost page (snippet)](https://www.joinhomebase.com/labor-cost)
- Third-party descriptions: the Manager View under Dashboard shows who's clocked in, arrival time and who's late, with tags for overtime and time over scheduled hours. — [Buddy Punch review](https://buddypunch.com/blog/homebase-review/). A daily summary of paid hours, wages and labour. — [TimeCamp 2026](https://www.timecamp.com/blog/what-is-homebase/). The mobile start screen is "geared toward POS sales and labor costs". — [OneTop10 2026](https://onetop10.com/homebase-review-2026-pros-cons-features-and-pricing/)
- Conflicting evidence: one hands-on reviewer left a clock-out running into overtime and "received no alerts as a manager". — [Connecteam's Homebase review](https://connecteam.com/reviews/homebase/)

**UKG Ready (customer job aids, not UKG product docs)**
- Common dashboard widgets: **My Team Timekeeping**, which leads to **Timesheets Pending Approval** — [CPS Schools helpdesk](https://helpdesk.cpschools.com/hc/en-us/articles/33360340449559-UKG-Ready-Approve-Employee-Timesheets-Managers-Supervisors-With-Video-Tutorial); "Timesheets Awaiting My Approval" listing name, dates and raw hours — [Docsie guide](https://www.docsie.io/tutorials/ukg/approve-a-timecard/); and a **Missing Punches** report that can be added to the dashboard as a widget — [UKG Working Smarter Café](https://www.ukg.com/working-smarter-cafe/ukg-ready-report-rundown-case-missing-punch).
- The Ready Boost launch guide lists "Attendance Board & Missing Punches" among the manager Team Hub items. — [UKG Launch Ready Boost PDF (2023)](https://www.ukg.com/sites/default/files/2023-05/UKG-Launch-Profile-Ready-Boost.pdf)

**Rippling / Gusto (marketing and help; no widget-level docs found)**
- Rippling: "Managers get push notifications for missed punches, overtime risk, or unapproved hours" and dashboards cover "attendance, labor trends, overtime" (snippet). — [Rippling time & attendance](https://www.rippling.com/products/hr/time-and-attendance)
- Gusto: "time suggestions" flag hours that look unusual against the typical schedule, before approval (snippet). Approving hours is web-only. — [Gusto help: Review, edit and approve hours](https://support.gusto.com/article/116295878100000/Review-edit-and-approve-Gusto-Time-tracking-hours)

**Square Team / Shifts**
- The Square Team app's Home is clock-in/out focused. The App Store listing shows a weekly snapshot of scheduled shifts and estimated pay for team members. A Square moderator says labour reporting "is only available from the Square dashboard", under Shifts > Labor and tips / Workday. — [Square Community thread](https://community.squareup.com/t5/Staff-Payroll/How-can-I-get-a-labor-report-from-the-app/m-p/692618); [Square Team App Store listing](https://apps.apple.com/us/app/square-team/id1435368303); [Square Shifts features](https://squareup.com/us/en/staff/shifts/features)

**Sling / Toast Scheduling**
- Overtime calculators and alerts (Premium/Business) are enabled in Settings > Labor Cost. — [Sling help: How do I measure overtime?](https://support.getsling.com/en/articles/660998-how-do-i-measure-overtime). Sling also alerts when a schedule exceeds the labour budget — [Sling labor costs page](https://getsling.com/labor-costs/). No dashboard widget list found.

### Inferences
- The recurring structure is **live status counts (in / late / on break / absent) → exception list with a fix action → approvals queue → week/pay-period variance**. It is never a raw "people scheduled per hour" histogram.
- Each widget usually links to one corrective action, for example Find Replacement, Close Pay Period, View Shift Claiming, message the late people, or Lock Days. That action is what makes a widget worth having.

### Gaps
- Could not read Deputy, 7shifts and Humanity help pages directly (HTTP 403). Their screenshot descriptions are unavailable. Humanity's "Employee Attendance Widgets" article exists ([helpcenter.humanity.com](https://helpcenter.humanity.com/en/articles/3667208-employee-attendance-widgets)), but its content was not retrieved.
- No primary Homebase support article on the dashboard / "Today" layout was found.
- Not researched: 7shifts Log Book, Sling dashboard widget names, Toast Scheduling, TCP/Humanity details, Square manager-app home, Rippling/Gusto screenshots.

## 2. The most common widgets for "today" and "this week"

### Takeaway
"Today" is dominated by **who's in now / running late / absent or no-show / on break**, **today's shifts with open or uncovered slots**, and **pending approvals**. "This week" is dominated by **scheduled vs worked (or projected) hours and cost variance**, **open/vacant shifts for the rest of the week**, **roster publish status**, and **pay-period status or forecast**.

### Cited Findings
- Live attendance status (in / late / on break / absent / on leave) appears in Deputy, Tanda, Connecteam, Homebase, Planday and When I Work. — [Deputy features](https://www.deputy.com/features); [Tanda](https://help.tanda.co/en/articles/390937-dashboard-overview); [Connecteam](https://help.connecteam.com/en/articles/6198031-the-time-clock-s-today-tab); [Homebase](https://www.joinhomebase.com/time-clock/attendance-management); [Planday](https://help.planday.com/en/articles/30152-home-dashboard-explained); [When I Work](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- Clock-out exceptions ("Need to clock out", "Late clock out") were added by Connecteam in 2026 with a labour-cost rationale. — [Connecteam releases](https://releases.connecteam.com/)
- Open/vacant shifts: Workforce.com Vacant Shifts (today, tomorrow, rest of week) and When I Work Coverage (OpenShifts). — [Workforce.com](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets); [When I Work](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- Approvals queue: Planday Pending actions (swaps, shift requests, punch entries, leave) and UKG Timesheets Pending Approval / Missing Punches. — [Planday](https://help.planday.com/en/articles/30152-home-dashboard-explained); [UKG](https://www.ukg.com/working-smarter-cafe/ukg-ready-report-rundown-case-missing-punch)
- Week variance: Workforce.com Scheduled vs Worked Hours/Cost Variance, Tanda Weekly Planner, When I Work Pay Period Forecast, Deputy Insights card (This week / Last week). — sources as above
- Forward-looking week: Workforce.com Roster Status for the next four weeks (published / unaccepted shifts). — [Workforce.com](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- Pay-period status: When I Work Pay Period Complete → Close Pay Period. — [When I Work](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)

### Inferences
- For NEVORA's feature set, a strong "today" set would be: In now / Late / Not yet in (no-show risk) / On break counts, a "needs you" list (uncovered shifts today, missing punches, clock-outs overdue), and pending approvals (time off, corrections). A strong "week" set would be: open shifts remaining this week by day, scheduled vs worked hours so far with projected total, overtime-risk people, publish status of next week, and days until the pay-period deadline with unapproved timecards.

### Gaps
- No usage or telemetry data from any vendor on which widgets managers actually open most.

## 3. Use of charts; any by-hour staffing curve and its baseline

### Takeaway
Charts are a minority and mostly cover money or hours over days. They show labour cost or hours as scheduled vs actual, vs budget or vs sales, as bar or line toggles. The only documented hourly view is 7shifts' mobile labour graph, which compares labour to sales. No product found shows a bare "people scheduled per hour" chart without a comparison line. Tanda's live staff-count tracker exists, but its chart form is not specified.

### Cited Findings
- When I Work: Coverage is a bar chart by position/schedule/site; Worked Labor Cost is a bar chart by group; Pay Period Forecast charts scheduled vs projected hours. — [When I Work](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
- Workforce.com: Key Roster Stats, Rostered vs Actual Cost and Wage Cost Over Time are bar/line toggles. Other widgets are figures with a comparison (previous week, rostered, budget). — [Workforce.com](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
- Tanda: Live Insights graphs live Wage % of Revenue or SPLH with a "rostered comparison" toggle. The Live Wage Tracker shows staff count and wage spend through the day (needs POS for the sales parts). — [Tanda](https://help.tanda.co/en/articles/390937-dashboard-overview)
- 7shifts: the mobile labour graph has hourly and daily views alongside Actual vs Projected Sales, Labor % and SPLH. The web Sales vs Labor graph is by day (snippet). — [7shifts KB](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app)
- Homebase markets labour costs "for the day, by hour, and across time" (snippet; chart type unknown). — [Homebase](https://www.joinhomebase.com/groceries-and-markets)
- Deputy: Business Insights colours variance red/green. Its charts are not described in the accessible snippets. — [Deputy](https://help.deputy.com/hc/en-au/articles/4764581499919-Business-Insights-dashboard)

### Inferences
- Where an hourly curve exists, it is paired with a baseline: sales, forecast, rostered plan or demand. NEVORA's hourly chart has no baseline (no sales, no demand target), which is likely why it reads as "no important information". The closest baseline NEVORA can supply is **scheduled vs actually clocked-in per hour today**, or **required seats vs filled seats** if shift templates hold seat counts.

### Gaps
- No product documentation found that charts hourly headcount against required/demand staffing on the home dashboard. Some enterprise tools do this in schedule views (for example, Deputy's demand-based scheduling), but that was not researched here.

## 4. Claimed value of widgets, and what tools show without sales data

### Takeaway
Hard, sourced outcome numbers are scarce and vendor-sourced. Without sales data, products fall back to **hours and wage cost vs schedule, budget or previous period**, **headcount**, **attendance rates** and **pay-period projection**. Sales-ratio widgets are explicitly gated on a POS connection.

### Cited Findings
- 7shifts case study (Sep 25, 2025, vendor-published): labour costs "in the ballpark of 6 to 7% per store" lower and turnover about 25% lower, credited to live reporting, live sales and the enterprise dashboard ("I can see both brand sales and labor variance on one screen"). Overtime is not mentioned. — [7shifts Tono Pizzeria case study](https://www.7shifts.com/blog/tono-pizzeria-frank-and-andrea-case-study/)
- Homebase vendor figures: "1.3 Billion+" hours tracked in 2025, "3.2 Million" time card edits saved, "5 Hours" saved each month on payroll tasks. No overtime or lateness reduction figures. — [Homebase attendance page](https://www.joinhomebase.com/time-clock/attendance-management)
- Deputy ROI calculator estimates (not measured outcomes): "Up to $214k" annual savings, "1170 hours" annual time savings, "10.4x" ROI. — [Deputy features](https://www.deputy.com/features)
- Connecteam's stated rationale for its clock-out widgets: prevent time theft and control labour costs (no figures). — [Connecteam releases](https://releases.connecteam.com/)
- A search for independent overtime-reduction case studies for Deputy, Homebase, 7shifts or When I Work found none with credible numbers. A blog's "10–25%" overtime claim cites no named studies and is not used here. — search result, unverified
- What tools show without sales data:
  - Workforce.com says Wage % Revenue, SPLH and Sales Forecast widgets "require sales data". Its non-sales widgets are vacant shifts, roster status, scheduled vs worked cost/hours variance, wage cost over time, average hourly rate and attendance (on-time rate, late starts, early finishes). — [Workforce.com](https://help.workforce.com/en/articles/15502628-labour-operations-dashboard-widgets)
  - Tanda falls back to the **Staff Count** view for users without cost visibility. — [Tanda](https://help.tanda.co/en/articles/390937-dashboard-overview)
  - When I Work's whole dashboard is non-sales: coverage, worked labour cost by group, pay period forecast (scheduled vs projected hours, difference %). — [When I Work](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer/)
  - Planday's salary % and revenue widgets need revenue entered or a POS. — [Planday](https://help.planday.com/en/articles/30152-home-dashboard-explained)

### Inferences
- For NEVORA (no POS; pay estimate opt-in), the defensible substitutes for labour % are:
  - **hours-based** figures: scheduled vs worked vs projected hours this week and pay period, overtime-risk count, hours variance flagged over / under / on track;
  - **attendance quality**: on-time rate, lates, no-shows, missing punches;
  - **coverage**: open seats today and remaining this week;
  - **cost only when pay estimate is on**: worked cost vs scheduled, following Tanda and Workforce.com's permission gating.

### Gaps
- No independent (non-vendor) measurement of dashboard widgets reducing overtime or lateness was found.
- G2/Capterra review quotes about dashboards were not collected.
