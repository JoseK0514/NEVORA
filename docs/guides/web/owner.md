# NEVORA Owner web guide

This guide covers the current development web workflows. Available modules and
provider services depend on the selected environment. It does not certify a
hosted release. See the [guide index](README.md) for distribution scope.

## Start with your company

Sign in to the company address supplied for your account. Review **Home** for
current work, then open **Settings** for company configuration. An
existing company does not need to be recreated through signup. Production
new-company admission defaults closed; provisioning needs its own explicit
configuration and authorization. A signup page alone does not establish
availability.

A new business that is admitted to signup confirms its email from the link
NEVORA sends, enters the business, first location and Owner details, waits while
the workplace is prepared, then chooses the Owner password on the new
workplace's own address. Sign in there with the Employee ID shown at the end.

In **Company profile**, save the business time zone or choose the first day of the planning week.
If a published shift falls in a skipped or repeated hour in the new time zone,
the save lists the shifts you need to fix. Open the listed shifts, publish the
corrections, and then return to **Company profile** to save the time zone.
Shifts keep their scheduled local hours, and recorded punches keep their timestamps.
If a time-zone change carries the business across midnight, the timecard shows the
moment the business date changed. If Timecards asks for reconciliation, open
**Help** with the affected dates before approving or exporting those hours.
**Scheduling rules** shows the same planning week. Building, copying, and publishing schedules use Monday–Sunday weeks.

In **Features and team terms**, you can pause new time-off or shift requests while earlier requests await a decision.
Use the review links to finish them. Turning intake back on lets employees submit new requests again.
Pay tools start off. In **Settings → Pay tools**, turn the switch on to see employee pay rates and scheduled pay estimates. Pay statements also appear when available in your workspace. Turning the switch off hides these tools and preserves saved rates and statements.

Settings includes these current destinations:

| Area | What to review |
| --- | --- |
| Company | Company profile, locations, branding, features and team terms, company policies |
| Scheduling | Positions, break types and scheduling rules |
| Clocker | Clocker tablets, PINs, punch photos, shift matching and recovery |
| Pay | Payroll settings, when payroll is available to this environment |

Confirm the company timezone, active locations and positions before planning.
Location eligibility, operational positions, an access role and a designated
shift lead are different settings. Hiding a feature changes its availability;
it does not complete the feature's provider setup or required acceptance.

If an operator supplied your initial password, sign in with it and choose a
different password on the replacement screen. The initial password grants no
workplace session. After replacement, sign in with your new password.

**Home** shows the work that needs your attention. **Today** lists the people scheduled today,
their scheduled hours, the busiest hour, and one bar for each hour of today's
published schedule, with the current hour marked. People who are clocked in
are listed under it; on a phone they are one row that opens the list of
everyone. The chart counts the published schedule. It is not an estimate of
hours worked. Four shortcuts open **Add shift**, **Add employee**, **Send
update** and **Time off**; the last two show only while their feature is on.

When NEVORA confirms something you did, the screen says what is now true
("Swap approved", "7 timecards approved") beside a green check mark, in the place
where the buttons were. If an answer doesn't arrive, an amber note says the
result isn't confirmed yet and offers one check; nothing is sent twice.

On the **Schedule**, each shift is a white block with a coloured foot: teal for
published, grey for draft, amber for an open shift. Open one day on a computer
or tablet to see it as a timeline, with each shift at its hours; **Full week**
returns to the grid. On a phone, Full week lists all seven days. Open a shift or an employee and use the return link to keep your week and location selection.

With **Pay tools** on, open **Schedule options → Base scheduled pay → View calculation** to review the week in either view. Each location shows its hours at recorded rates, hours missing a rate, and priced subtotal. Dismissing a missing-rate reminder saves that preference in this browser. Its location breakdown stays available.

On **Timecards**, **Approve N timecards** asks you to confirm the list first.
**Finalize timecard** locks one person's recorded time for export; **Reopen** asks
for a reason.

NEVORA asks before a step that is hard to take back. **Finalize timecard** and
every **Decline** show a short question first, and nothing is sent until you
confirm. If you leave a settings form with unsaved edits, **Discard changes?**
lets you keep editing or leave without saving.

**First-week setup** on Home shows five steps: add a team member, set up
locations and staffing rules, publish your first schedule, register a time clock
tablet and review your first timecard. Open the next unfinished step, or expand
**Completed steps** to revisit one. A decision or timecard needing review appears
above setup. Each step opens its own page, and Home updates when you come back. If progress can't load, use **Try again**. The card
leaves Home once every step is complete.

## Add people and grant access

1. Open **Team** and add the person. Enter a unique Employee ID and accurate
   details; choose their role, primary location, eligible locations and positions
   from the form. An active location is required. An employee record can be saved
   without an email, but email is needed for an account invitation.
2. Review the person's profile and **Access and sign-in**. Only an Owner can add
   another Owner or manage account invitations.
3. For a Manager, explicitly select company-wide management or the locations
   they may manage. Save or revoke **Management access** using the offered
   confirmation. Promotion or reactivation requires a current access assignment;
   the role name alone does not grant operational scope.
4. When eligible, use **Send invitation** to the registered email. Review the
   displayed delivery state. Issued or provider-accepted is not proof of inbox
   delivery or account activation. A new invitation replaces the previous one.
5. Have the person open their private invitation, choose a password and keep
   their Employee ID. They then sign in normally. Never ask them to share the
   password or invitation proof.

Use **Check invitation** for current state. If an action is unconfirmed, use
**Check what happened** before sending another invitation. For management
access conflicts, reload the current employee and review the current assignment.
An earlier receipt records an action; it does not prove access is unchanged now.

**Employment dates** are optional on the add and edit forms: hire date,
termination date and date of birth. In Puerto Rico the hire date decides which
wage rules apply (people hired before January 26, 2017 follow the earlier
rules), and the date of birth supports minors' hour limits. Only you and
company-wide Managers see or edit them, and they never appear on schedules, the
kiosk, exports or employee screens. A termination date is a record only: it
never deactivates anyone.

Deactivate or change access through the employee's current form. Payroll review
and approval grants are separate from management scope. A Lead has personal
self-service access; neither the Lead role nor a shift's designated-lead marker
grants Manager powers.

**What they can approve** sits under Management access on a Manager's
**Access and sign-in** page. For each location they manage, switch on **Publish
schedules**, **Approve time off** and **Review time exceptions** separately. A
switch moves only after the save is confirmed. If it says **Not confirmed**, use
**Check again**, which sends the same change again. A request outside every
Manager's grants comes to you. Nobody reviews their own time off or correction.

**Clock in at**, on the page of an active person who isn't an Owner, sets where
they may clock in. It is separate from where they're scheduled. Choose **Where
they work**, **Only these locations** (tick at least one) or **Every location**,
which includes locations added later. Each location says **Works here** and
**Main**, so you can tell where they work from where they may clock in. **Save**
turns on once something changes.

## Build, review and publish a schedule

1. Open **Schedule**, select the week and location, and check who is eligible.
   Review **Scheduling rules** for hours targets, staffing, recurring coverage,
   availability deadlines and shift-change policy. Only an Owner edits the
   trades-and-coverage policy. For recurring overnight coverage, end the first
   period at midnight and start the second at midnight on the following day.
2. Build or fill the draft. Use manual shifts or **Fill the week**. Choose **Copy last week**
   there to reuse the previous week, or choose an available saved week. Review each assignment,
   position, designated lead, availability conflict and coverage warning.
   If an edit or deletion says the shift changed since you opened it, keep your
   draft. **Unsaved changes to copy** retains the submitted fields; copy what
   you need before choosing **Reload current shift**, which replaces that draft.
   Review the current assignment before submitting again.
   For a split day, choose **Add shift on this day**. The new row keeps the
   person, location and date. Enter the second start and end times. For example,
   you can schedule 8 AM–noon and 1–5 PM at Condado. Overlapping times for the
   same person must be resolved, including when the shifts are at different
   locations. Choose **Repeat on next day** to copy the hours to tomorrow.
   If a deletion's outcome is unknown, it may already have completed. Further
   deletion submissions stop. Copy any needed draft values, then explicitly
   reload and review the current schedule before starting another change.
3. Open **Publish** or **Publish changes**. When the schedule is filtered to
   one location, the review and publish action apply to that location. Select
   **Review all locations** for a broader release or to publish a shift moved
   between locations. Choose the new location in **Edit shift**. The move stays
   private until both locations are published together.
4. Publish the reviewed scope. Check the resulting published state. Review
   confirmation status separately; publication and a queued notification do
   not prove that each person read or accepted the schedule.

Use **Set shifts needed** (in Schedule's **⋯** menu) to plan unassigned shifts for one or more locations. Set weekday
or weekend hours, change one day, or apply hours to other locations. Review existing
assignments and openings before saving. Find saved drafts under **Unassigned** on
Schedule or **Manage openings** in Set shifts needed. Choose **Edit saved draft** to
change the weekday or weekend rows at the selected location. Review the spots
you’re adding or removing, then choose **Save changes**. Each row allows up to
40 unassigned spots. Assign someone under **Manage openings**, or choose
**Open for requests** when you want eligible employees to apply. Approving a
request selects the employee. Publish the schedule to share the assignment.

On the Schedule calendar, open a seat, choose a person, then choose **Assign**.
The sheet confirms who got the shift and explains when they can see it.
Choose **Done** to return to the same Schedule view.

When a Saturday opening still needs cover, **Unassigned shifts** may show who
requested other shifts, has yet to request Saturday, and had no assignment the
previous Saturday. Choose **Find cover** on that opening to review the eligible
people and save an assignment yourself.

Published replacements may require an additional explicit publication consent.
Follow the particular review screen. A saved replacement or Rondo coverage
draft is not a general instruction to publish every outstanding change.

**Week starts on** in Scheduling rules sets the seven days Schedule shows
together (Monday by default). With another day, Schedule shows the planning week
in its schedule weeks, each with its own dates and **Open**. Publish review
shows a link to the other Monday-to-Sunday publication week when the planning
week spans two. Review and publish each week separately.

## Review requests and recorded time

Open **Requests** to review time off, shift changes and their histories. For
recorded-time changes, choose **Time corrections**. Open **Home → Things to do**
for work that needs attention today. To check who submitted weekly availability,
open **Schedule → Availability**. For an employee's request to change their
agreed working times, choose **Requests → Agreed availability changes**.
A person in **Not sent** may have **Usual hours** or **Hours on file**. The row
also says **Week not submitted**: those hours are not confirmation for this week.
Open the row to inspect them without leaving the list.
Select a person with a pending change to review their current agreement and
the proposed change. After a decision, return to the list to see who is still waiting.
Review the exact dates, people, request status and current rules before deciding.
Under **Requests → History**, open the withdrawn and cancelled time-off list to
check how a request ended. An empty Notifications page also offers **Review
team requests**. In Help, **Add an employee** opens the new employee form.
Another person's acceptance may still leave a request awaiting management.
Refresh a changed review instead of approving from an old screen.

In **Time exports**, **People in this export** shows who will be included.
Until you choose people, **Create export** includes all finalized timecards,
up to the first 100 people. The summary says when that limit applies and how
many people still need finalization. The checked names match the people and
hours shown above **Create export**. Uncheck a name to leave that person out.
**Clear** removes everyone and disables **Create export** until you select someone.

**Export history** (or **People and export history**, when shown) opens saved
records for the period. When exports are unavailable, this section is called
**People and period history**. **Latest downloads and notes** is a counted summary of the
latest event of each kind, not the full history. **Load history** and **Load older
events** show the full period history in pages, newest first, with loaded/total
counts. All events in a snapshot are loaded only when the page says so.
**Refresh history** includes newer events. A recorded download does not confirm
that a file finished downloading or that a provider imported it.
Where payroll exports are turned off for a deployment, export and file-download
actions say they're unavailable, while the period's review, history and people
stay available.

Live **Updates** communications remain under the D04 hold. A visible destination
does not activate them; use your existing employer communication channel while
that workflow is unavailable.

Use **Time** / **Timecards** to review actual punches, breaks, exceptions and
corrections. On desktop, **Needs attention** filters actual issues even while the
period is open; on phones, use the **Attention** figure. **In progress** keeps
ordinary unfinished work separate. Opening an issue does not make it eligible
for approval. Scheduling records describe planned work; they do not establish
attendance or hours worked. Employees use their location's enrolled **Clocker**
to record punches. The personal time view is not a promise of phone clock-in.
Review Clocker recovery and any photo requirements through the Owner tools.

If a scheduled shift has no clock-in, open the employee’s timecard and choose
the date under **Shift to review**. Check the location and confirm what happened
with the employee.

- If they worked, choose **Enter worked hours**. Enter the actual start and end
  times and send the correction to a different reviewer.
- Choose **Check for an absence report** to look for a pending callout. **Review
  callout** opens that request.
- If you confirm they missed a completed shift, choose **Didn’t work**. Record
  whether they gave notice and add a short reason. The absence resolves that
  shift without adding worked time. **Review absence** lets you undo the
  record or link approved Sick leave or Vacation. If worked time arrives later,
  review the shift again before approving the timecard.

**Settings → Clocker → Shift matching** sets the **Early clock-in grace**, 0 to
30 minutes. A punch up to that many minutes before a shift start counts toward
that shift; paid time still starts at the actual punch. It starts at 0 (strict
matching), only you can change it, every save is recorded, and punches already
recorded keep how they were matched.

Attendance review flags a forgotten clock-out. A punch matched to a shift
shows **No clock-out recorded · scheduled end passed**; a punch with no single
matching shift shows **No clock-out after 12 hours** once it has been open more
than 12 hours. Both are review prompts only: nothing closes a punch for you.

For another person’s eligible open punch, use **Close open punch** in the
Timecards inspector. Enter the verified company-local end time, a reason and
the confirmation, then choose **Record close**. Read the open-break explanation
before confirming. A later punch needs a new review. If the result is unconfirmed,
use the original close’s recovery control instead of starting a second close.

Use **Request time correction** for another employee’s entry, break or missing
time. Check the employee, proposed local times and reason before **Send correction
request**. A request leaves original punches unchanged. A different authorized
reviewer must decide it; neither the employee nor the person who submitted it can
approve or reject it. You can approve a request an employee submits. A Manager
can review it only with **Review time exceptions** at every affected location.

If you are the only reviewer and an employee has missing hours, ask them to
open **Time** and choose **Fix a missed punch**. In **Time corrections**, compare
the proposed hours with the record, then choose **Approve** or **Decline**.

Approved missing time adds to the hours on the card. **Clock-ins** counts actual
punches on the card that started during the selected period. Adding missing
hours can increase the total while the clock-in count stays at zero.

If you already submitted a request for those hours, open it in **Time corrections**.
A different reviewer must decide that pending request. To give a Manager review access, open their **Access and sign-in** page in **Team** and
set **Review time exceptions** for each affected location.

## Review insights, export hours and share pay statements

**Insights** shows recorded time, including breaks, for the selected period.
Open **People who called off** to see reports for shifts scheduled in that
period. Open **People who requested time off** to see requests submitted in
that period, including requests for future dates. Each count includes a person
once, even when they appear on multiple records. **Time exports** exports time
data for use outside NEVORA.

In a Puerto Rico workspace, **Insights → Christmas bonus hours** shows each
person's hours on finalized timecards for a bonus year (October 1 to
September 30) against 700 hours (hired before January 26, 2017) or 1,350 hours
(hired on or after). A person is **Reached**, **Check breaks** (reached only if
breaks count), **Not confirmed** (short, with time not yet finalized), **Not
reached**, or needs a hire date. It shows no money and doesn't decide
eligibility; confirm with your payroll provider or counsel before paying between
November 15 and December 15 (exemption filings are due December 1).

### Share an employee’s pay statement

1. Open **Pay statements**. Under **Issued pay statements**, choose the employee who should receive the document.
2. Enter the period and payday. Attach the employee’s original static PDF. The issuer and reference are optional.
3. Check the confirmation box and select **Share issued statement**. Wait for **Statement shared.** The employee can download the original from **Pay**. Earlier statements remain available through the history link.

You can share an existing pay stub as soon as you have the PDF.

### Export recorded hours

1. In **Timecards**, finish corrections, approve the timecards and finalize the people and period you need.
2. In **Time exports**, check the people, dates and time basis. The standard recorded-time CSV shows elapsed hours including breaks, break hours separately and the original durations.
3. If a timecard changes, review and finalize the correction. Use the receipt history to find the original file. If you shared it, tell the recipient which export replaces it.

## When information is unavailable

Reconnect and refresh. An unavailable list does not mean no work exists, and an
unconfirmed save may already have committed. Use the original action's recovery
control and inspect current status before repeating it. **Help someone sign in**
provides the supported recovery workflow; never collect another person's secret.
For Rondo, use the separate [Rondo guide](rondo.md). For technical operations or
privacy fulfillment, use the [operations guide](operations.md).


## Business records, when enabled

Open **Rondo AI → Business records**. Add a JSON file or explicitly map a CSV,
review every bounded row and the server's findings, and acknowledge the exact
version before **Publish for Rondo**. **Main records** reviews the account and
location perimeter; **Check figures** reads the eligible published records for the
chosen period. These controls depend on the existing default-off feature flags;
this source guide does not establish hosted activation or an accounting connector.
An Owner-declared perimeter cannot prove no account is missing, and shared cash
cannot be allocated to locations. Receivables are not cash and net receipts are
not profit. An unconfirmed change keeps its original reference: check that change,
even after a conflict, instead of creating a replacement.

## Import pay and export paid time

On **Review payroll**, **Import pay** opens file selection, exact person matching,
amount review and confirmation. An untouched supported CSV is retained exactly.
Re-matched or corrected CSV data is saved as the reviewed structured amounts;
keep the original file separately when the confirmation says it is not retained.
Choices for people omitted from a file do not replace the server's reviewed
period population or create persisted employment facts. Resolve a population
refusal on **Who’s included and sent files** and review again.

**Paid time export** requires a current reviewed population and finalized cards.
Decide each recorded break explicitly; a recorded label does not establish paid
or unpaid treatment. Review the planned whole-person batches, recover an uncertain
batch using its original identity, and confirm the period only after every batch
and the server manifest reconcile. A saved file is not a provider submission or
payment. This guided export uses the exact neutral format. It does not offer
a saved rounding profile; values requiring rounding are refused. Payroll treatment
and legal suitability remain employer review matters.

Private import drafts, break choices, plans and CSV replies clear when their
current view expires, you step away, or access ends. Read current access again
and re-upload an unsaved file. An uncertain save retains only its original
request for checking or an unchanged retry; do not start a replacement while it
is unresolved. Downloading a batch checks current access with the server again.

## Agreed scheduling times

From a person's Team page, **When they can be scheduled** shows current and future
agreements and change requests. Management-agreed restrictions are enforceable;
availability preferences remain separate. Review the effective Monday and changed
days before saving or deciding a request. A missing legacy agreement does not mean
an explicit unrestricted agreement.

## Pay rates and scheduled pay

Only Owners see pay rates. From a person's Team page, **Pay rate** shows the rate
at each location now, any change set to start later, and the history with who
changed it, when and why. **No rate** means the location has no rate; a recorded
zero shows as **$0.00/h, Saved as zero**. Use **Change pay rate** to set or
remove a rate at the locations you pick from a day you choose, then review each
location's old and new rate before **Save rate**. If the save isn't confirmed,
use **Check again** before changing anything else. Saving a rate doesn't run
payroll; payroll asks you to confirm new terms before it pays with them.

**Base scheduled pay** on the Schedule is an estimate for the week and the
locations in view, drafts included: scheduled time at each person's rate in
effect. **Incomplete** says how many shifts are priced; **No pay rates** links to
Team. It leaves out overtime, premiums, breaks, employer taxes, benefits and
deductions, and it isn't payroll.

## Time off policies and balances

In **Settings**, **Time off policies** lists each policy with its hours in a full
day, the hours earned per 100 hours worked and the most hours carried into a new
year. Add **Vacation** and **Sick**, or another policy with its own code. The code
can't change later, so its balances stay together. Turning a policy off removes it
from the request form; balances and history stay.

From a person's Team page, **Time off balance** shows their balance for each policy
and the latest 100 entries: opening balances, time earned from finalized
timecards, approved and cancelled time off, carryover and adjustments, with who
made each change and why. Use **Adjust balance** to add or take away time, or to
enter the balance they had before NEVORA, with a date and a reason. You review the
balance now, the change and the result before saving. A change that would leave the
balance below zero isn't saved. If a save isn't confirmed, use **Check again**
before changing anything else.

For a paid request, the review shows the policy and requested charge. Open the
employee's balance to check available time, then use **Back to request** to
return to that decision. Pending requests do not reserve time.

To cancel approved time off, open **Requests → Approved time off** and use
**Cancel approval**. The request becomes cancelled, any paid time it used goes back
to the balance, and the person is told.

To review earned time, open **Settings → Time off policies → Paid time accrual**.
Find the finalized timecard for the exact start and end dates, then select the
employee and revision. Use the payroll and employment records for that period to
complete the evidence. Choose **Preview accrual** to see the proposed credit and
the change to each balance. Resolve any review message before posting.

Choose **Post reviewed accrual** once the preview agrees with the records. A
period can have a recorded result of zero. If confirmation is interrupted, use
**Check recorded result** to look up that same period before taking another
action. The receipt link lets you reopen it later.

## Tablet setup and uncertain punches

Open **Clocker tablets** and choose **Add tablet** (the last row of the list) to register a tablet. The setup card offers a QR code, **Copy link** and **Show code**; use the link only on the intended tablet. The person holding it must tap to connect it. The code works once for 15 minutes. Browser and Home Screen app cookies can differ, so check registration in the actual kiosk you will use.

Open a tablet's row to choose **How staff sign in**:

- **Employee ID + PIN**: each person types their Employee ID, then their PIN.
- **Name picker + PIN**: people tap their name, then type their PIN. Choosing it
  shows **Names are visible to anyone near this tablet**, so use it only in
  staff-only areas, then choose **Turn on name picker**. Each person still needs
  their own PIN, and Employee ID stays available on the tablet.

Only a connected tablet at an active location can change how staff sign in. A
replaced tablet starts again with Employee ID + PIN.

On a tablet with the name picker, staff see **Choose your name**, tap their name,
then enter their PIN on **Enter your PIN**. The back arrow (**Choose another
name**) returns to the list. The list shows active people who have a Clocker PIN
and may clock in at that location (see **Clock in at**), by first name and last
initial. **Use Employee ID** is always there for anyone who isn't listed.

A retained punch may say **not confirmed yet**. **Check if it saved** checks its original reference; **Send it again** retains that reference. **See current status** is a separate current observation. **Ask Owner to check** and **Check your last punch** are recovery routes. A failed check or a disabled service is not proof that a previous punch was never recorded. Offline punches are not queued automatically.

## Deactivate a location

Open **Settings → Locations**, choose the location and switch **Active** off,
then save. NEVORA asks **Deactivate {location}?** and explains: "The Clocker link
will stop working here. Past schedules and time records will stay available."
Choose **Deactivate** to continue or **Keep active** to leave it as it is.

If work at the location is still open, the save stops with **{location} can’t be
deactivated yet** and lists what to review. Each link opens in a new tab, so your
edits stay on the form:

- **Reassign or cancel shifts, then publish changes**: ongoing or future shifts,
  draft or published, are still scheduled there.
- **Review posted open shifts**: unclaimed open shifts there are still posted;
  withdraw the ones you no longer need.
- **Review open time in Timecards**: someone is still clocked in there; close the
  open punch with the verified time.
- **Review pending time corrections**: decide the time corrections waiting for
  that location.
- **Review pending shift requests**: decide the can't-work, swap or cover
  requests waiting on its shifts.

Resolve each one, then save again. When it succeeds, the page says **{location}
is inactive**: the Clocker link is unavailable, and past schedules and time
records are kept. If the result can't be confirmed, choose **Check again** before
trying a second time; your entries are kept.

## Activity log

Open **Settings → Activity log** to see recorded changes, newest first. Only
Owners can open it. It lists published schedules and edits to a published
schedule, schedule changes after a shift exchange or a can't-work request,
Manager access assigned or removed, employees activated or deactivated, and wage
changes. Each entry says who made the change (**Changed by**) and the week or
locations it affected. Use **Older changes** and **Newer changes** to move
through the log. It is a record of what changed, not an approval or a way to undo
a change.

## Delete your own account

Open **Profile → Delete my account**. This deletes your NEVORA account, not the
company. The page shows what happens before you confirm:

- **What we delete**: "Your access ends right away: you’re signed out on every
  device and can’t sign in again with your password or a passkey. Calendar feed
  links and device alerts stop." and "Within 30 calendar days after we receive
  the request, we aim to delete your profile, sign-in details, notification
  subscriptions, calendar links and the content you contributed. After you
  confirm, you can’t cancel it in the app."
- **What {company} keeps**: "Deleting your NEVORA account doesn’t end your
  employment or remove records your employer has to keep." and "Your company’s
  workspace stays open for the rest of your team. To close it, email
  support@thevelani.com." **What may be kept** opens the retention details.

To confirm, enter your password, check **I understand my NEVORA account will be
deleted and I won’t be able to sign in again.** and choose **Delete my account**.
**This can’t be undone.** NEVORA then signs you out everywhere and shows your
reference; keep it until the deletion is done.

If you're the only Owner, nothing is deleted: the page says **You’re the only
Owner** because a workplace needs at least one Owner who can sign in. Add another
Owner first (**Go to Team**), wait until they can sign in, then confirm again.
Closing the company is a separate request: "Email support and we will walk you
through it. Writing to us does not close the company or cancel billing by
itself."

## Follow an employee's request to its outcome

Review leave in **Requests → Time off**. Approve or decline a waiting request. When you cancel an approval, the employee can see that management cancelled it. A paid approval uses the policy linked to the request. Cancellation returns that deduction, and withdrawing a waiting request leaves the balance untouched. Reopen the record when checking an interrupted decision.

An employee can find coworkers’ offers and shifts posted by management from **Schedule → Open shifts**. Review pending coworker transfers in **Requests → Shift requests**. Review a posted shift in **Schedule → Posted open shifts**. The filled posting and the assignment identify who claimed it. Check the publication status before promising the shift to the employee.

Open **Schedule settings → Open shift claims** and choose **Wait for the
Owner** to reserve new claims until you publish the schedule. The employee can
see the reservation under **Open shifts**. Select **Publish automatically**
for future claims to follow the location's usual publication rules.

Use the employee's timecard to review a correction and its effective hours. A Sunday-night punch can span two workweeks. Compare the part inside each week and use the original record for both punch times and breaks.
