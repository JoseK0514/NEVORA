# Release Preview and Owner workflow checks

The protected **nevora-release-ready** preview runs against **NEVORA Release Review — Fictional**. Its Owner and Employee have separate sign-ins. This is a private single-company installation in the dedicated Neon project. Public onboarding and production promotion were outside this walkthrough. [Open the release branch Preview](https://nevora-git-nevora-release-ready-josekarlo-5933s-projects.vercel.app/app)

## Hosting and database

| Check | Observed result |
| --- | --- |
| Original deployment inspected | The November 29 Isla Verde Cafés deployment at `281c4b1dd356` provided the comparison. Its signed-in Owner experience included the inert timecard count and payroll preparation prompt. |
| First integrated hosted build | Vercel marked `b61481cdd942156b884d6416b35cc14090d91c13` Ready. The deployment identifies the GitHub release branch and commit. The in-chat browser opened NEVORA’s sign-in form and displayed the workspace name read from the new database. |
| Private access | Anonymous requests for the app and company statement endpoint on the branch and immutable deployment URLs all went to Vercel team sign-in. The chat browser already had team access. NEVORA then asked for its own employee ID and password. |
| Dedicated database | `nevora_release_preview` on Neon project `patient-waterfall-36108601`, branch `br-ancient-sunset-bc1c5w66`. Normal setup installed the 94-entry application migration manifest. The application connects as a restricted login. Read/write qualification covered its permitted operations, and the schema-owner connection is excluded from the Preview. |
| Recovery rehearsal | The separate `nevora_release_ready` database and restore fixture retained their original fictional records. Migration 0086 was applied to the restore fixture first. Reading the original 1,407-byte PDF before and after yielded the same digest. |
| Scope of settings | The existing NEVORA Vercel project holds 25 settings scoped to this Preview branch. Email, push delivery, public onboarding, analytics and commerce are disabled. Test credentials are in the task’s macOS Keychain. An unused project reserved during setup has zero deployments and both of its connection values set to `UNCONFIGURED`. |

## Workflow evidence

| Owner’s task | Change and customer outcome | Verification |
| --- | --- | --- |
| Start the day | Home shows open shifts and attendance issues the Owner can act on. A count opens the relevant group. A single coverage gap opens that shift. | Keyboard and pointer on phone and desktop. All nine hours in the staffing chart opened their own people list, with Back restoring the selected hour. |
| Build and publish a week | Add shift uses the current week and location. Reuse a week groups copying and templates. A publication retry resumes the unfinished location. The pay estimate can be dismissed and reopened. | Local creation, editing, deletion, conflict and partial-publication checks with fictional assignments. |
| Check availability | Choosing a person opens their hours in place. Unsubmitted usual hours are identified as such. Deadline changes stay on the selected week, location, view and filter. | Desktop and phone. Saving, clearing and rereading the deadline verified the stored time and subsequent removal. |
| Decide a request | Approval confirms the saved decision and explains any coverage still owed. Withdrawn requests are separated from active decisions. | Separate Owner and Employee sessions verified approval over a published shift. The original assignment remained until the Owner reassigned and published it. |
| Review timecards | Missing shift time belongs in Needs attention. Bulk approval counts eligible recorded time. A closed zero-hour card requires its own decision. | Three missing-time cards offered correction and excluded approval. A confirmed zero-hour card was finalized and exported with zero hours. |
| Handle work in Things to do | Group counts let the Owner choose the person or shift. Missed clock-in opens the scheduled shift with time, location and contact. | Desktop and phone checked the actual record, close/back behavior and keyboard focus. A real in-app notification opened its specific request. |
| Manage Team and Settings | A roster entry leads to the employee task. Settings groups company configuration, policies and access. Employee import previews the records and checks whether a retried request already succeeded. | Fictional add, deactivate, reactivate and import. A lost import response left one imported person and zero invitations. Sole Owner account deletion was refused with focus on the explanation at both widths. |
| Use Insights | The report names its period, location and hours basis. An Owner can open Timecards to review the hours behind it, change the period and export. | Filter, download and report recovery checks. Bonus-report employee date edit, save, cancel and restore were exercised in a fictional workspace. |
| Share a pay statement | Select the employee and dates, choose the original PDF, check the recipient, and share. The issuer and reference are optional and collapsed below the file. | Local PDF upload and recipient download matched byte for byte. A separate Employee received a refusal. Repeating the same upload kept one document. The hosted receipt below covers the original download on the release branch. |
| Use Rondo | The conversation opens first. Supported scheduling checks remain available with regular navigation when the text provider is unavailable. | Deterministic scheduling actions and recovery were exercised. Free-form third-party model use was outside the hosted rehearsal. |

The [control inspection](2026-11-29-owner-control-audit.md), [Owner and Employee statement acceptance](2026-11-29-issued-statements-employee-acceptance.md), [Settings acceptance](2026-11-29-owner-settings-staff-import-acceptance.md) and [three research reports](../product/research/2026-11-29-owner-workflows/README.md) include step-by-step evidence and linked sources.

## Performance and accessibility

The optimized local build at `ee796dd6d` made 30 authenticated route visits across five workflows with 46 fictional employees. Cold document-ready times ranged from 122–289 ms on the phone viewport and 108–217 ms on desktop. Full waits ranged from 679–1,243 ms and include 500 ms of quiet network time. These figures cover the tested local machine and fixture. [Measurements and source](2026-11-29-production-local-performance.md)

The statement form was checked in WebKit at 390 pixels and Chromium at 1440 pixels. Keyboard input opened and closed the optional details without losing an entered value. Both forms had zero automated WCAG A/AA findings. Earlier Rams reviews ran during the release work. The final requested rules review reported that the workspace had exhausted its 15 credits. No paid review was started.

## Two people completing the same task on the hosted preview

The first hosted walkthrough used Owner desktop and Employee phone at the immutable build `b61481cdd942156b884d6416b35cc14090d91c13`. The release alias continues to track newer builds. The fictional records remain available for checking their state after a deployment.

1. The Employee proposed Monday working hours in Requests. The Owner approved. No separate weekly preference was submitted.
2. The Owner created a four-hour Monday shift and published it. Employee Home displayed the assignment.
3. The Employee requested the day off. The Owner saw the four-hour overlap with one published shift before approving. The Employee reloaded and saw the decision. The Owner’s **Fill shift** action opened that assignment on the right day. Reassignment and publication are distinct actions. Local tests separately exercised completion with a replacement.
4. The Owner shared an already-issued fictional PDF with the issuer and reference left blank. Employee Pay downloaded the original 1,512 bytes with matching SHA-256. Company listing and upload returned HTTP 403 to the Employee. A session with Vercel access alone received HTTP 401 for the document. The share receipt took 425 ms, opening Employee Pay to a download link took 2.13 seconds, and the download took 269 ms in this individual run.

### Defects found during these tasks

- A new Employee without working hours was incorrectly described as unavailable. The message now explains the Requests path. **Choose another person** focuses the person picker and preserves the draft. After the Owner accepts agreed hours, missing optional preferences no longer produce a preference-conflict warning. The focused rule and action checks passed 226 tests.
- The coverage summary overlapped the date on the desktop page opened from **Fill shift**. The repaired view leaves 12 pixels between the two rows. Phone day view was exercised separately.
- On a phone with enlarged text, the statement form clipped its help, confirmation and Spanish share button. Both languages now fit at 390 and 1440 pixels in the tested text-size settings. The current original-document validator accepts classic-object PDFs. It can refuse a valid, static PDF saved with compressed object streams. Owners see how to request a compatible original from its issuer, and their entered details stay in the form.
- A finalized week could point a statement-only workspace to payroll preparation. That workspace now opens Time exports for the same dates. The pay-rate page explains how rates affect scheduled cost. Three focused suites passed all 117 tests, including the separate provisional configuration.

## Hosted acceptance after the fixes

Vercel marked `42b051bbe2187f41491b111adc5210a22bcc6c01` Ready on the release branch. Owner and Employee sessions verified the saved shift, approved leave, original PDF and private document permissions. The new-hire refusal preserved the dates, time and note. The Owner returned to the person selector, discarded that draft, and successfully created and deleted a separate draft for an eligible employee. The final hosted coverage header had 40 pixels of clearance above the date. [Open the exact hosted build](https://nevora-85quioiid-josekarlo-5933s-projects.vercel.app/app)

The same leave case was then taken through replacement and publication on this build. An agreement could first take effect the following week because December 7 was already published. The replacement used the regular Employee availability form to record their usual Monday hours. The Owner opened **Fill shift** and reassigned the four-hour shift. While that change was a draft, the Owner still had a coverage task. The original Employee still saw the published assignment, and the replacement saw none. After publication the task cleared. The original Employee saw approved leave and no shifts that week. The replacement saw the published 9 am–1 pm shift and its location.

To exercise that third role without sending an invitation, the fictional replacement received a staging-only initial credential and completed the normal password reset and sign-in. Availability entry, assignment, publication and readback used the customer interface. In a separate hosted Rondo check, two successful refreshes with the same signed-in Owner preserved unsaved priorities. The server copy stayed unchanged throughout.

The [native browser zoom check](2026-11-29-owner-native-browser-zoom.md) exercised six Owner routes in Chromium at 200% page zoom. The effective widths were 720 and 390 CSS pixels. All 72 sampled keyboard stops were visible. Two long names in Timecards were abbreviated visually and retained their full accessible names. The [large-text inspection](2026-11-29-owner-large-text-acceptance.md) also records the English and Spanish corrections to Schedule and Pay statements.

Neon reported that the release database branch was Ready, was the project default and had no expiry. Two separate browser sessions read the same saved records after successive application deployments. The [November 29 release assessment](2026-11-29-release-ready.md) documents the independent restore rehearsal.

## Acceptance boundaries

The local release checks include 70 management, concurrency and history observations across Chromium and WebKit. The Rondo draft stayed intact across a completed access refresh, and both browsers verified week comparison, saving the selected draft, recovery after a lost reply and declining a proposal without writing shifts. A quiet-hours fixture correction made the notification-outage test exercise an actually due notice. The [management test handoff](2026-11-29-management-review-ci-repair.md) and [notification test handoff](2026-11-29-attention-quiet-hours-ci.md) record the original failures and exact conditions of the successful reruns.

The branch has an English Owner and Employee release scope. Spanish copy remains in the product and targeted bilingual checks are recorded. User research combined the actual deployed workflow, existing reports and official competitor documentation. There were no new customer interviews or measured customer conversion rates. Historical pay documents and the provisional development calculator remain available under their existing rules.

A held statement upload originally announced progress only on the disabled button. The updated form exposes a persistent polite status while sharing, after success and after a rejected document. Six situated browser checks at 390 and 1440 pixels verified the accessible status and focus. The share control regained focus when appropriate. If the Owner had moved focus to Home, it stayed there. Owner decision saving and saved states also appeared as polite announcements, and a failed decision exposed an alert. These are browser accessibility-tree checks. Speech output from a screen reader was not measured.

Physical-device acceptance, actual delivery through a shared Clocker and external notifications, and free-form use of a paid Rondo provider remain outside the hosted results. The remaining release checks include the exact candidate’s full GitHub CI result and the final Rams rules review. Rams returned `ran:false` after the included credits were exhausted. Production promotion requires separate approval.

## What the final hosted walkthrough found

The protected release at `76ff185ed` retained the approved leave, replacement assignment and original statement across deployments. The Owner shared a second fictional PDF through the normal form with optional fields blank. The employee downloaded the new 1,543-byte original and the earlier 1,512-byte original. Both matched their source bytes. Repeating the original upload returned the existing document. On desktop and phone a held response kept the saving announcement active until the server answered and returned keyboard focus to Share.

The Owner also completed 62 Schedule, Availability, Team and Settings interactions across the two widths. Checking an employee opened their hours and Back returned to the same week, location and roster view. Dismissing and reopening the scheduled-pay estimate worked. The print interaction reached the browser print event. A physical printer and an operating-system print dialog were outside this check.

Two findings changed the candidate again.

| Customer task | Hosted finding | Correction and evidence |
| --- | --- | --- |
| Open Home and find today's work | The Owner saw “Couldn't load everything.” Two worklist requests returned 503, including one PostgreSQL out-of-memory error. A newly provisioned staging database had statistics for only one of its 188 tables. The actual roster query estimated 210 people when there were four. Home also loaded the entire weekly report before showing the daily worklist even though the report was hidden. | Refreshed planner statistics on every application table in the private staging database. The roster estimate became four. Four desktop and phone visits then produced ten successful reads. The branch also removes the redundant server-side weekly report from the daily Owner view. The live worklist, authorization checks, shortcuts and first-week setup remain. The complete weekly data continues to serve Schedule activity. |
| Export hours for one employee | The employee requested a correction for November 20 from 9 to 11 am. A different signed-in Owner approved the correction, approved the two recorded hours on the timecard and finalized that employee alone. An export for November 16–22 included two hours for exactly that person, but its collapsed chooser still read “0 selected.” | The chooser now says when all eligible finalized employees are included by default. An explicit selection shows its own count. Clearing the selection disables export. The hosted CSV preserved two hours and zero break time, and the other employees' time records stayed unchanged. English and Spanish selection states were exercised at phone and desktop widths on the fixed build. |

On the next protected build, the same phone showed the first actionable Home worklist in 2.85 seconds, compared with 4.11 seconds before the duplicate weekly read was removed. Those are individual visits. Three independent sign-ins also confirmed the Owner's coverage decision, the replacement's published shift and access to both unchanged original PDFs.

Expanding **People in this export** uncovered a second problem. The only eligible employee had two finalized hours. The default export included those hours while the checkbox appeared empty. Removing that employee disabled **Create export**, but the headline still showed one person and two hours. The release now derives the checkboxes, people count and hours from the same selection used to create the file. Unchecking one person preserves the others.

The full navigation check exercised 14 screen-width and browser combinations. It recorded 246 scenario checks and 82 trusted touches. Mobile Exchange and desktop Open shifts each waited for their own protected read before checking the destination. A real tap that replaced the document kept its evidence. No runtime error was reported. [Navigation results](/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/navigation-a7b8ddf07-full/browser-report.json)

The November 29 private build at `5fa227a6b` confirmed the export correction at both widths. The only eligible employee started checked. Clearing the selection reduced the visible total from one person and two hours to zero people and zero hours. Reselecting restored the total and the existing CSV still matched its original bytes. Three separate accounts also confirmed the approved leave, published replacement shift and both unchanged statement originals. [Hosted walkthrough](/Users/josek0514/.codex/worktrees/nevora-release-ready/.omo/evidence/hosted-final-5fa227a6b/receipt.md)

That phone walkthrough showed three completed setup rows above the Owner’s shortcuts and a headline that read “You’re all set” alongside unfinished setup. The daily Owner Home now distinguishes a quiet worklist from onboarding. Unfinished setup stays visible, completed steps can be reopened and a pending decision or timecard review appears above setup. A separate recurring-coverage walkthrough found that an overnight entry produced a generic time error. The revised message explains how to split the two calendar days at midnight.

The [release checklist](/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/release-checks.md) tracks the current candidate and final CI. The [hosted Home investigation](/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/hosted-home-read.md) contains individual timings. The [hours walkthrough](/Users/josek0514/.codex/worktrees/nevora-owner-settings-final/.omo/evidence/hosted-hours-76ff/README.md) identifies the exact exported row, default membership, and independent Employee and Owner observations.

## Review recorded hours after a time-zone change

The November 30 release checks found a case where a published shift disappeared from both weeks. Moving a fictional workspace from Los Angeles to Puerto Rico at 04:30 UTC changed its local date from Sunday to Monday. The previous calculation treated 08:00 UTC as the start of Monday.

A single punch spanning the change now contributes 15 minutes to Sunday and 15 minutes to Monday. The Owner sees the Monday shift once. Missing time on that shift keeps approval blocked and the correction action available. The released calculation uses the instant of the workspace change. It preserves previously approved or finalized records and issued exports. If multiple changes make a date occur in disconnected intervals, the screen identifies the date and directs the Owner to Help before export.

A complete PostgreSQL test shard passed all 259 cases. Desktop and phone walkthroughs on a separate fictional workspace verified both weeks. The private release workspace retained its own original timezone for the database and hosted acceptance checks. Their results and the deployed revision are recorded in the [release checklist](/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/release-checks.md).

The Owner and Employee guides also follow the independent statement-sharing task. The Owner can attach an existing pay stub, check the recipient and share it. Uploading does not require an hours export or a payroll provider.
