# Enterprise HCM handling of scheduled-but-never-clocked-in shifts (UKG/Kronos, ADP, Paycom, Gusto, BambooHR)

Research date: 2026-11-30. Scope is vendor-documented behavior only.

How to read the sources:
- **[Vendor]**: a page hosted by the vendor (UKG/Kronos help, developer.ukg.com, edhosting.ukg.com, otcdc*.adp.com, support.gusto.com, bamboohr.com, paycom.com).
- **[Employer guide]**: a university or employer PDF or help page that reproduces the vendor's UI. These show one customer's configuration.
- **[Snippet]**: the page could not be fetched in full (ADP otcdc pages returned 503, Gusto support returned 403, BambooHR help returned a login or error page). The claim comes from the search engine's extract of that URL, so check the live page before relying on the exact wording.
- **[Marketing]**: vendor marketing or blog copy, not product documentation.

The ADP otcdc "ezLMHelp V18_30" pages are ADP Workforce Now Time & Attendance (ezLaborManager) help. "V18" suggests a 2018-era help build, so they may be old; no date is shown.

## 1. Automatic detection: exceptions generated for a scheduled shift with no punches

### Takeaway
UKG/Kronos has the most explicit model. Timekeeping generates configurable exceptions such as "Unexcused Absence" and "Missed In Punch", and these feed a separate Attendance engine. ADP documents generic timecard exceptions measured against the schedule, but I found no ADP page that defines an "Absent" exception. Paycom, Gusto and BambooHR document no automatic absence or no-show exception. They document only missed clock-in/clock-out reminders and the comparison of scheduled with actual hours.

### Cited Findings
**UKG / Kronos (Dimensions / Pro WFM)**
- "Unexcused absence" is defined as "An absence that was not planned and approved". Unexcused and excused absences appear on the hourly timecard with a red border. The page does not say what triggers the exception. — [Vendor: UKG Workforce Dimensions help, Resolve timecard exceptions (hourly timecard)](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- "Missed in punch" is defined as "Employee does not punch in". "The cell is solid red when there is a missed in or out punch." — [Vendor: same page](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- Exceptions "begin life as configurable elements in Timekeeping and can be tailored to your organization's needs". Examples include "missed punch, absent, late in punch, early out punch, long break punch". The Totalizer outputs Exceptions and "This data flows in one direction only--from the Totalizer to Attendance." — [Vendor: UKG developer docs, Attendance overview (marked "Updated 4 months ago" when fetched)](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- Managers see exceptions in the Control Center: "Review the Control Center for timecard exceptions, then resolve the exception or mark it as reviewed." UKG's manager workflow lists a training item titled "Review & Resolve an Unexcused Absence Exception" (video only, no written steps). — [Vendor: UKG manager workflow page](https://edhosting.ukg.com/pages/ukg_workflows/regions/workflow-US-MGR.html)
- One employer's UKG Ready guide describes an Unexcused Absence exception for an employee who is scheduled but doesn't show. — [Employer guide via Snippet: UCMO UKG Ready supervisor guide](https://www.ucmo.edu/offices/payroll-services/ukg-ready-training/ukg-ready-supervisor-guide.pdf)

**ADP Workforce Now Time & Attendance**
- ADP exceptions "highlight unexpected or unusual transactions, such as when an employee works outside his scheduled time frame or scheduled day". — [Vendor via Snippet: ADP WFN help, Exceptions FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-faqs.htm)
- ADP has a help topic for "missing in/out" exceptions. I could not retrieve its content. — [Vendor: ADP WFN help, exceptions-missing_in_out](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/as_help/ss/exceptions-missing_in_out.htm)
- A supervisor guide shows "a solid red field for missed in punches or out punches" on the timecard. — [Employer guide via Snippet: Bradley University ADP supervisor guide](https://www.bradley.edu:443/offices/business/financial-services/assets/documents/ADP_Supervisor-ManagingEmployeeTimecards.pdf)
- Exceptions are listed on the manager's Home page. The Timecard Exception Report is the way to view all unresolved exceptions, including those resolved with "Note". — [Vendor via Snippet: ADP Exceptions FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-faqs.htm)
- ADP End of Period operations include a step for attendance exceptions that refers to attendance corrective actions. The search extract gives no detail. — [Vendor via Snippet: Performing End of Period Operations](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/as_help/as/end_of_period-performing.htm)

**Paycom**
- "If someone forgets to clock in or out, they automatically receive a reminder to correct the issue with a punch change request, which can be instantly approved." — [Marketing: Paycom Time and Attendance](https://www.paycom.com/software/time-and-attendance/)
- Paycom offers a "missing punches" report and a "punch audit" report. "Assigned shifts within Paycom's Scheduling tool automatically display on employees' timecards." — [Marketing: Paycom Time and Attendance](https://www.paycom.com/our-solution/time-and-attendance/)
- Managers are notified when "timecards, punch changes, time-off requests, shift exchanges, shift pickups and attendance confirmations" await approval. — [Marketing via Snippet: Paycom Time and Labor Management](https://www.paycom.com/software/time-and-labor-management/)
- A Paycom "absent" or "no-show" exception for a scheduled shift with no punches is not documented in any public Paycom source I found.

**Gusto Time Tools**
- Timesheets created from a scheduled shift show the scheduled time next to actual hours worked. — [Vendor via Snippet: Gusto Time Scheduling for admins](https://support.gusto.com/article/240820142138347/Set-up-and-manage-Gusto-Time-Scheduling-for-admins)
- Gusto defines a no-show as a missed shift with no notice. This is editorial content and describes no product feature. — [Marketing: Gusto, How to Reduce Employee Absenteeism](https://gusto.com/resources/articles/hr/team-management/employee-absenteeism)
- A no-show or absence exception is not documented. The Gusto help pages I found cover only missed clock-outs and coverage requests.

**BambooHR Time Tracking**
- "If an employee forgets to clock out, they will get a notification the next time they log in to clock out. The notification will show if your clock-in time was the previous calendar day or earlier and the clock-in time was over 14 hours ago." — [Vendor via Snippet: BambooHR help, Using Your Timesheet](https://help.bamboohr.com/s/article/902320)
- BambooHR has Shift Scheduling as part of Time & Attendance. — [Vendor: BambooHR help, Shift Scheduling and Time Tracking](https://help.bamboohr.com/s/article/2066697)
- A no-show or absence exception for a scheduled shift with no clock-in is not documented.

### Inferences
- UKG and ADP are the only products here with documented schedule-driven exceptions. In the SMB tools (Gusto, BambooHR, Paycom marketing), detection centres on an open clock-in with no clock-out, not on a scheduled shift with no clock-in at all.

### Gaps
- UKG documents no exact trigger for Unexcused Absence, such as a grace period or when it appears after shift start. It is configurable and the timing is not stated.
- Whether ADP has a named "Absent" exception: not documented in accessible pages.
- Paycom's client help center is not public, so its behavior is not documented publicly.

## 2. Who resolves it, excused/unexcused marking, and pay codes

### Takeaway
In UKG, the manager or timekeeper resolves the exception. They add a pay code (paid leave, or a zero-hour or absence code), edit punches, or "Mark as Reviewed", which turns the exception green. Configuration can auto-add a paycode. ADP lets the manager Approve, Use Schedule (fill in scheduled times), Note, or edit the time pair, and absences are charged to earnings or tracking codes. Gusto and BambooHR rely on manual edits by an admin or approver.

### Cited Findings
**UKG**
- Actions depend on access rights. From the Punch Actions glance the user can mark the exception as reviewed, edit the punch, or add comments. Mark as reviewed turns the exception green, and the button becomes "Unmark as Reviewed". — [Vendor: UKG Dimensions hourly timecard exceptions](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- "When a manager marks an exception as reviewed or justifies a missing time exception, the icon color changes to green." When an employee justifies it, the icon turns red with two white lines. — [Vendor: same page](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- "Depending on your configuration, the system might automatically add an auto-resolved paycode to the timecard" when missing time causes an exception. Examples are a late punch or an absence. — [Vendor: same page](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- To excuse an absence exception, click the Pay Code cell on the absence date, select a paycode, enter the length of time in Amount, and Save. — [Vendor via Snippet: UKG Coach, Resolve Timecard Exceptions - Hourly](https://coach.ukg.com/cs/55537/content/d_resolvetimecardexceptionshourly.html); [Vendor: UKG library](https://library.ukg.com/AuthoringOutput/ResolveTCExceptionsHourlyTC-b.html)
- One employer's guide says "Marking as 'Reviewed' does not impact attendance." — [Employer guide via Snippet: Medline HR, Mark a Timecard Exception as Reviewed](https://medlinehr.zendesk.com/hc/en-us/articles/32887142072461-Mark-a-Timecard-Exception-as-Reviewed); a related article covers adding a pay code to an excused absence — [Employer guide: Medline HR](https://medlinehr.zendesk.com/hc/en-us/articles/32887411197069-Add-a-Pay-Code-to-an-Excused-Absence)
- A Kronos state guide lists options for an unexcused absence, including entering punches for a worked shift or removing the scheduled shift if the employee should not have been scheduled. — [Employer guide via Snippet: Connecticut Core-CT Kronos Exceptions Guide](https://core-ct.state.ct.us/hr/kronos/pdf/Exceptions%20Guide.pdf)
- A Houston guide treats "Absent" as a leave pay code that can later be changed to Personal or Medical Leave by historical correction. — [Employer guide via Snippet: City of Houston, Make Historical Corrections](https://311.houstontx.gov/ara/mycohtime/payrolladmins/COH_Staff_Payroll_Admin_Make_Historical_Corrections.pdf)
- A UKG Ready employer guide lists an absence code "AB1 – Absent: Out all day". — [Employer guide via Snippet: UKG Ready guide search result](https://www.ucmo.edu/offices/payroll-services/ukg-ready-training/nov11/ukg-kronos-supervisor-guide-nov11.pdf)
- An "excused/unexcused" toggle on the exception is not documented in the vendor pages I could read. Excusing is done by adding a paycode, and in Attendance by excusing an attendance event. A Chimes PDF titled "Excuse An Attendance Event" exists but could not be parsed. — [Employer guide: Chimes](https://thehub.chimes.org/wp-content/uploads/2025/01/Excuse-An-Attendance-Event.pdf)

**ADP**
- Exceptions By Employee offers these actions. **Approve** marks the time pair approved and removes the exception. **Use Schedule** "resolves the exception by applying the employee's schedule to the time pair". **Note** "indicates that you are aware of the exception, but does not change the condition that caused the exception". — [Vendor via Snippet: ADP, Viewing and Resolving Exceptions by Employee](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-by_employee.htm)
- If the missing punch is for a scheduled start or end time, the scheduled time is added to the timecard. — [Vendor via Snippet: ADP Exceptions FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-faqs.htm)
- "If you are absent from work, you or your manager will need to record your non-worked hours if they are to be charged to an earnings code (such as SICK or VAC)." Tracking codes "have been set up by your ADP Time & Attendance Representative according to your company's policies". Examples are "ABSENT and ERLOUT". — [Vendor via Snippet: ADP Attendance FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/es/attendance-faqs.htm)
- ADP help documents creating attendance exceptions (manual). I could not retrieve the content. — [Vendor: ADP attendance_exceptions-creating](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/as_help/as/attendance_exceptions-creating.htm)

**Paycom**
- The employee fixes a missed punch with a punch change request. "Automated decision logic can approve or deny punch change requests instantly based on the organization's rules." Managers "can reverse an automated decision in the event of an emergency or exception". — [Marketing via Snippet: Paycom blog, HR process automation](https://www.paycom.com/resources/blog/hr-process-automation/)
- When a salaried employee's time-off request is denied, the employee gets a push notification requiring them to confirm attendance for those dates, and leaders can attest for them. — [Marketing via Snippet: Paycom Time and Labor Management](https://www.paycom.com/software/time-and-labor-management/)
- Absence pay codes and excused/unexcused marking are not documented publicly.

**Gusto**
- "If a team member forgot to clock out, edit their hours manually in the Time tracking tab." — [Vendor via Snippet: Gusto, Set up and manage Gusto Time tracking (for admins)](https://support.gusto.com/article/112700542100000/set-up-and-manage-gusto-time-tracking-for-admins)
- When a worker can't make a shift, they can request coverage. On manager approval: "Covered — your manager approved a coworker. Gusto removes you from the shift and adds it to their schedule." — [Vendor via Snippet: Gusto, view your work schedule](https://support.gusto.com/article/240904133053527/view-your-work-schedule-and-daily-shifts-for-employees-and-contractors)
- Marking a no-show or unexcused absence is not documented.

**BambooHR**
- "Users with View Only access will need to reach out to your manager or a user with Edit access to timesheets to modify hours worked." Admins and timesheet approvers can clock in or out for an employee. — [Vendor via Snippet: BambooHR, Timesheets on the Employee Profile](https://help.bamboohr.com/s/article/899950)
- Marking a no-show is not documented.

### Inferences
- The UKG pattern separates "acknowledge" (Mark as Reviewed or Justify, no data change) from "resolve" (add a paycode or punches). The ADP pattern is the same: Note versus Approve, Use Schedule or Edit.

### Gaps
- The specific zero-hour "unexcused absence" pay code in UKG is customer-configured. No vendor default is documented.

## 3. Timecard representation, and whether hours are filled in to clear it

### Takeaway
UKG shows a red-bordered cell for an absence exception (solid red for a missed punch) and zero hours unless a paycode is added. Comments can be attached. Reviewed exceptions turn green. ADP can fill in scheduled hours with "Use Schedule", which is meant for a missed punch on a worked shift. Gusto and BambooHR show the timesheet hours as entered or edited.

### Cited Findings
- UKG: absences have a red border. Missed punches are solid red. Reviewed or justified exceptions turn green. Comments can be added to exceptions, and the list-view Comments counter increments. — [Vendor: UKG Dimensions hourly timecard exceptions](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- UKG: a holiday-day indicator shows "Action is required" until exceptions are resolved. — [Vendor: same page](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- UKG: adding a paycode with an Amount is the documented way to excuse an absence. This puts hours on the absent day as leave, not as worked time. — [Vendor via Snippet: UKG Coach](https://coach.ukg.com/cs/55537/content/d_resolvetimecardexceptionshourly.html)
- ADP: "Use Schedule" applies the employee's schedule to the time pair. A common solution for exceptions "caused by missing punches, incorrect time punches, or total hours". — [Vendor via Snippet: ADP Exceptions By Employee](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-by_employee.htm)
- Gusto: timesheets from scheduled shifts show scheduled versus actual hours. — [Vendor via Snippet: Gusto Time Scheduling](https://support.gusto.com/article/240820142138347/Set-up-and-manage-Gusto-Time-Scheduling-for-admins)
- Gusto: if a team member does not clock out before midnight, Gusto ends the shift at 11:59 pm and starts a new one at 12:00 am. — [Vendor via Snippet: Gusto admin time tracking](https://support.gusto.com/article/112700542100000/set-up-and-manage-gusto-time-tracking-for-admins)

### Inferences
- No vendor documents auto-filling scheduled hours for a no-show. Fill-in tools such as ADP "Use Schedule" and UKG auto-resolve paycodes are tied to configuration or manager action.

### Gaps
- How Paycom and BambooHR show a scheduled day with no punches: not documented.

## 4. Do unresolved exceptions block approval, sign-off or payroll?

### Takeaway
UKG separates approval (manager or employee) from sign-off (final, locks the period for payroll). Vendor help advises resolving exceptions before approval or sign-off. A hard block is documented only for pending changes and through an optional "Timecard Sign-off Validation" extension, whose contents I couldn't fetch. ADP requires time pairs to be approved, and only error-free pairs can be. Gusto adds a "Review timesheets" step to the payroll flow but lets admins edit until payroll processes. BambooHR forces an approver to enter a clock-out time before approving an open timesheet.

### Cited Findings
**UKG**
- "Before you approve or sign off a timecard, you should resolve any exceptions." "If there are any pending changes to your timecard, you cannot approve it until the changes are resolved." "Depending on your access rights, it is possible to remove sign-off if you need to make edits." — [Vendor via Snippet: mykronos help, Approve and sign off your timecard (page returned 404 on fetch)](https://sso-hlp01.gss.mykronos.com/help/en_GB/Content/Timekeeping/Approvals_employee.htm)
- UKG has a help topic "Timecard Sign-off Validation" under Application Setup > Extensions. It returned 404 on fetch, so whether it blocks sign-off on open exceptions is not verified. — [Vendor: mykronos help](https://sso-hlp01.gss.mykronos.com/help/en_US/Content/ApplicationSetup/Extensions/TimecardSignOffValidation/TimecardSignOffValidation.htm)
- The Dimensions hourly exceptions page itself does not say exceptions block approval. — [Vendor](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- "At the end of each period, review and approve all timecards so they are visible to HR." — [Vendor: UKG manager workflow](https://edhosting.ukg.com/pages/ukg_workflows/regions/workflow-US-MGR.html)
- In one employer's setup, Payroll's sign-off "'locks' the timecard so no further edits can be made while payroll is processed". — [Employer guide via Snippet: University of Rochester Timekeeper Manager Guide (2025)](https://www.rochester.edu/payroll/wp-content/uploads/2025/02/Timekeeper-Manager-Guide.pdf). In another, "Timecards not signed off by the Org Manager will not be submitted to Payroll, and the employee will not be paid." — [Employer guide via Snippet: UNM sign-off dataview](https://time.unm.edu/ukg-training-modules/non-exempt-employee-timecard-sign-off-status-dataview.pdf)
- Kronos WFC (legacy): large departments may have a super user sign off while front-line supervisors approve. — [Employer guide via Snippet: Dallas County Kronos Supervisor 6.3](https://www.dallascounty.org/Assets/uploads/docs/auditor/Training/KronosSupervisor-6.3.pdf)

**ADP**
- When manager approval is required, "the Time & Attendance module will generate an exception for every time pair that has not yet been approved". Only time pairs processed without errors can be approved, and changing an approved timecard clears the approval. — [Vendor via Snippet: ADP Approving Employee Timecards](https://otcdc1.adp.com/ezlmhelp/v18_30/wfn/general/standardui/en-us/as_help/ss/timecards-approving_all.htm); [Vendor: Timecard Approvals Overview](https://otcdc2.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/as_help/ss/timecard_approvals-intro.htm)
- One ADP help result says the exception must be noted before payroll can process. I could not verify this on the live page. — [Vendor via Snippet: ADP Exceptions FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-faqs.htm)

**Gusto**
- Approving a timesheet syncs hours to payroll. Approved timesheets are locked until the approval is reversed. Hours can be edited "any time until payroll for that pay period has been processed". After that, corrections go through an off-cycle payroll. A "Review timesheets" step appears at the start of the payroll flow when unapproved timesheets exist. Editing hours in the payroll flow is possible but not recommended, because it doesn't update the time tracking record. — [Vendor via Snippet: Gusto admin time tracking](https://support.gusto.com/article/112700542100000/set-up-and-manage-gusto-time-tracking-for-admins); [Vendor via Snippet: Gusto manager review and approve](https://support.gusto.com/article/116295878100000/review-edit-and-approve-gusto-time-tracking-hours-for-managers); [Vendor via Snippet: Gusto payroll automations](https://support.gusto.com/article/179037380821161/payroll-automations-for-admins)

**BambooHR**
- If someone is still clocked in when a timesheet is approved, BambooHR prompts the approver to enter a clock-out time first. Bulk approval prompts for every employee still clocked in. — [Vendor via Snippet: BambooHR FAQ, Approvals & Timesheet Editing](https://bamboohr.screenstepslive.com/m/78187/l/2005758-time-tracking-faq-approvals-timesheet-editing); [Vendor via Snippet: Approve a Timesheet](https://bamboohr.screenstepslive.com/m/61968/l/899314-approve-a-timesheet)
- Once hours are approved, employees can't edit the timesheet. Only a Full Admin can. — [Vendor via Snippet: BambooHR FAQ](https://bamboohr.screenstepslive.com/m/78187/l/2005758-time-tracking-faq-approvals-timesheet-editing)

**Paycom**
- Whether exceptions block approval or payroll: not documented publicly.

### Inferences
- Across vendors, an open clock-in is the only case documented as hard-blocking approval (BambooHR). Missing time with no punches at all is not documented as blocking in any vendor's accessible docs. In UKG it is advisory ("should resolve") unless the customer configures validation.

### Gaps
- What UKG Timecard Sign-off Validation actually checks: not verified.
- Whether Gusto lets payroll run with unapproved timesheets: the "Review timesheets" step is documented, but a hard block is not.

## 5. Employee notification and ability to comment or dispute

### Takeaway
UKG lets employees see exceptions on their own timecard, justify missing time, comment, and submit missed-punch requests that managers handle in the Control Center. Paycom, Gusto and BambooHR document reminders for missed clock-in/out, and Paycom documents punch change requests with a required comment (an older employer guide). No vendor documents a notification to the employee specifically for a no-show.

### Cited Findings
- UKG: an employee can justify a missing-time exception, which shows as a red icon with two white lines. Comments can be added to exceptions. — [Vendor: UKG Dimensions hourly timecard exceptions](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- UKG: "When non-exempt employees submit missed punch requests, use the Control Center to review and respond to the request." — [Vendor: UKG manager workflow](https://edhosting.ukg.com/pages/ukg_workflows/regions/workflow-US-MGR.html)
- Paycom: an automatic reminder to correct a missed clock-in or out with a punch change request. — [Marketing: Paycom Time and Attendance](https://www.paycom.com/software/time-and-attendance/). A Paycom employee guide (2015–2017, likely outdated) says "A comment is required for every request." — reported in search results; no stable URL was retrieved, so treat this as unverified.
- Gusto: managers get an email reminder before each pay period ends. Team members get in-app notifications about correcting clock-out times. After the period closes, Gusto sends a summary of open time issues, including missed clock-outs. — [Vendor via Snippet: Gusto admin time tracking](https://support.gusto.com/article/112700542100000/set-up-and-manage-gusto-time-tracking-for-admins)
- BambooHR: automatic reminders go to employees, managers and admins. A forgotten clock-out triggers a notification at next login. — [Vendor: BambooHR Partners, Time Tracking](https://partners.bamboohr.com/time-tracking/); [Vendor via Snippet: Using Your Timesheet](https://help.bamboohr.com/s/article/902320)
- ADP: managers can notify employees to approve their timecards. — [Vendor: ADP, Notifying Employees to Approve Their Timecards](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/timecards-unapproved.htm)

### Gaps
- No vendor documents a push or email to the employee saying "you missed your scheduled shift". This is not documented for any of the five vendors.

## 6. Audit trail

### Cited Findings
- UKG: the Punch Actions glance shows "Last Edit Date" and "Edit Made By". — [Vendor: UKG Dimensions hourly timecard exceptions](https://customer2.kronos.com/support/kol/onlinehelp-workforcedimensions/en-us/Content/Timekeeping/Exceptions-hourlyTC.htm)
- UKG: edits to a signed-off period are made as historical corrections, for example changing a leave code "from Absent to Personal or Medical Leave". — [Employer guide via Snippet: City of Houston](https://311.houstontx.gov/ara/mycohtime/payrolladmins/COH_Staff_Payroll_Admin_Make_Historical_Corrections.pdf)
- Paycom: "punch audit" report. — [Marketing: Paycom](https://www.paycom.com/our-solution/time-and-attendance/)
- BambooHR: "Timesheet Entries Report" (product update) and "Enhanced Timesheet Edit Capabilities". — [Vendor: BambooHR product updates](https://www.bamboohr.com/product-updates/timesheet-entries-report-for-time-tracking-add-on); [Vendor](https://www.bamboohr.com/product-updates/enhanced-timesheet-edit-capabilities-in-time-tracking) (pages not fetched, so their contents are not verified)
- ADP: the Timecard Exception Report lists unresolved and noted exceptions. — [Vendor via Snippet: ADP Exceptions FAQ](https://otcdc1.adp.com/ezLMHelp/V18_30/WFN/General/StandardUI/en-US/ss_help/ss/exceptions-faqs.htm)

### Gaps
- Specifics of the UKG Audits tab, the ADP audit trail and the Gusto edit history: not retrieved or not documented in accessible pages.

## 7. Attendance points and discipline policies

### Takeaway
Only UKG documents a native attendance-points engine. Attendance consumes Timekeeping exceptions ("absent", "missed punch") as Events and applies points through Discipline policies, thresholds through Total Balance policies, and Discipline Levels over trailing periods. The Attendance Processor runs at defined points, after a manager corrects the timecard, rather than on every change. No vendor documents a default point value for a no-call/no-show. Values in public PDFs are employer policies. Gusto, BambooHR and Paycom document no points engine.

### Cited Findings
- UKG Attendance consumes Exceptions, Pay Code Edits, Timecard Totals, Scheduled Totals and Comments. Exceptions include "missed punch, absent, late in punch, early out punch, long break punch". "Attendance Events determine what data from Timekeeping is significant to your organization's policies." — [Vendor: UKG developer docs, Attendance overview](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- Policy types are Discipline, Total Balance, Perfect Attendance, Formula and Previous Action. Policies sit in Attendance Profiles, which are assigned to individual employees. — [Vendor: same](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- "Discipline policies can be configured to perform different functions. The most common use is to assign points to infractions" (example: Event A 5 points, Event B 3, Event C 2). If a rule is true, a configurable consequence (an Attendance Action) occurs. Actions "are symbolic. They represent an informational flag to a human being", for example a manager delivering a verbal warning. — [Vendor: same](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- Discipline Levels: after thresholds, an employee can move from "normal" to "probation", and "balances may reset to zero, rules may change". Trailing periods, such as "30 days back", are defined in the discipline policy. — [Vendor: same](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- "The Attendance Processor is run at defined points … A manager corrects Timecard data to reflect the reality of what happened during a period. The manager runs the Attendance Processor. If the Processor ran every time totals changed, it would create many false alarms." It can run for one employee, by "Apply Rules" in the UI, or on a schedule in Event Manager ("more common"). — [Vendor: same](https://developer.ukg.com/wfm/docs/attendance-overview-doc)
- Employer example values, not vendor defaults: one county policy and other sample policies assign a no-call/no-show 2 points or 5 points. — [Employer policy: Cook County attendance points PDF](https://www.cookcountyil.gov/sites/g/files/ywwepo161/files/service/attendance-points.pdf). A third-party UKG add-on vendor (CloudApper) claims a UKG customer lacked built-in custom points tracking. That is third-party marketing, not UKG documentation. — [Third-party: CloudApper](https://ukg.cloudapper.ai/ai-tablet-for-hr/track-no-shows-ukg-enhance-attendance-point-solution-cloudapper-hrpad/)
- Paycom publishes an editorial guide to no-fault attendance policies (blog content, not a product feature). — [Marketing: Paycom blog](https://www.paycom.com/blog/employers-guide-to-no-fault-attendance-policies/)
- Gusto and BambooHR: an attendance points or discipline engine is not documented.

### Inferences
- UKG's design sequence is: correct the timecard first, then run attendance rules. That ordering stops an un-reviewed no-show from awarding points automatically. Manager review sits between detection and discipline.

### Gaps
- UKG documents no default no-call/no-show event or point value; both are configured per customer.
- An ADP attendance points engine was not documented in accessible pages. ADP only references "attendance corrective actions" in End of Period.
