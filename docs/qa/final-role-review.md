# NEVORA Owner and Employee workflow review

The walkthrough covers 84 signed-in page routes, including role restrictions, record details and both presentations of reporting an absence or proposing a shift exchange. Start with the [walkthrough dashboard](final-role-review.html). Choose Owner or Employee, pick a screen size and search for the work you want to complete. The original [Owner checklist](owner-workflow-review.html) is also available. Each dashboard saves your notes in the browser where you open it.

**Release assessment.** Claude can import this candidate for review. The open findings remain part of the merge decision. The page register contains 251 open observations out of 333 numbered findings. 1 open observations are rated high and 0 critical. Three earlier page reports also describe findings in narrative form. They are included in the archive and sit outside the numbered total. An open observation may be a data-dependent risk, a navigation or copy problem, or a reproduced defect. Each disposition identifies its evidence. Each remaining observation has its trigger, expected outcome and source in the [open findings](final-role-evidence/open-findings.csv). Several are source findings that still need reproduction with the named fixture.

**Source and environment.** Jose identified Collab `8b7286bb` as the hosted starting point. Its preview redirected to Vercel sign-in. The prior integrated Owner and Employee handoff was `73c86cbb4`. This review used that checkout and recorded later changes by commit. The majority of the independent page reads used `91c09c0e9`. Screenshots and individual scenario reports identify their own revision. Authenticated browser checks used the actual Next.js application, fictional people and disposable local PostgreSQL. The latest tested application revision in the package is `942ec2e489dc5c65ecc824d4539579f6ec226b84`. The ZIP README identifies the final local commit and verified Git tree.

## How the work fits the two roles

| What the person wants to do | Shortest route and consequence |
|---|---|
| Find today’s work or a team exception | Start on Home. An Employee can open a published shift or its action. An Owner opens the relevant person, week or decision. Employee Coming up excludes an approved absence. |
| Make a request or find its outcome | Open Requests. Choose time off, shift requests, an hours correction or an agreed-time change. Things to do gives an Owner a shortcut to outstanding decisions. The case history belongs to the corresponding request. |
| Exchange a shift or find cover | Open the published shift in Schedule. An offer, a swap, a posted open shift and an absence have different consequences. Show the workplace and overnight dates before someone agrees. Confirm any assignment change against the stored schedule. |
| Plan hours in more than one location | Start in Schedule or open a person’s week from Team. Keep that employee, week and return location. Nonoverlapping shifts can share a date. Time overlap across sites prevents an assignment. A single shift always has one worksite. |
| Review working hours and pay | Employees open My hours for recorded time and corrections, and My pay for their own statements. Owners use Team timecards for actual time, Schedule for estimated labor and Payroll for approved pay. Help and notification links return to their relevant destination. |
| Change agreed times or leave | An Employee submits a dated request. Authorized management records or approves the change. Leave approval, balance posting and covering a shift each have a separate receipt. |
| Manage identity and settings | My profile concerns the signed-in person. Owners manage other employees through Team and workspace rules through Settings. The Owner’s own Team record uses the signed-in account as evidence of activation. |

## Changes exercised

| Area | What changed and how it was checked |
|---|---|
| Schedule | Week navigation kept the browser document and selected filters. Templates save to the chosen location. The selected employee’s week and the return from offers keep their context. Previous-week copy states its company-wide scope and genuine outcomes use a scoped receipt. |
| Shift exchanges and open work | Site, date and overnight boundaries appear before consent. A repeated callout recovers the pending report. The open-shift board shows which action is saving. Authenticated journeys covered an employee offer, coworker response, Owner review and a posted-shift claim. |
| Leave and availability | The correct week owns the deadline. A request compares against the agreement effective on the relevant date. An insufficient balance keeps the request and its balance link open. Approved leave can lead to a staffing repair. An invalid accrual search clears the previous employee’s Post action. Concurrent balance adjustments display the stored result, and stale editors keep their original revision. |
| Timecards and hourly targets | Overnight rows agree with the selected period’s total. A missing punch with a pending correction appears in Needs review. The 51st correction remains available to its owner. An Owner can return to the historical employee and pay period. Refreshing the same timecard keeps an in-progress correction. Two editors can update separate schedule rules without clobbering each other’s changes. |
| Payroll and wage records | The correct approved replacement opens for the selected payroll period. An unapproved correction retains the approved original. Export preserves the pay period and an explicitly empty employee list. An Owner granting or removing payroll review changes the eligible Manager’s effective access in either payroll mode. Provider mapping errors return to editing. A malformed rate such as `18,25` stays out of the payroll record. A sole future rate can be withdrawn with dated history preserved. |
| Imports and saved drafts | Retrying an unconfirmed location add recovers the original location. Roster import waits for the active row edit to finish. A newly selected payroll or business file invalidates the previous preview. A newer company-knowledge version protects the text already saved by the other Owner. |
| Notifications and account | Genuine partial lists identify the scope checked. Expired links offer an English or Spanish return, including keyboard access. The calendar’s one-time link prompt retires after a refresh. Employee policies keep the Help or deletion-review return route and Spanish navigation. A changed recovery target or method requires a fresh identity check. Team distinguishes an unknown Clocker status from an employee who is off. |

## Fewer steps for the next walkthrough

| Where a person gets stuck | Smallest change for Claude to verify |
|---|---|
| On Employee Home the first task can announce the same destination twice to a keyboard user. | Give the row one link. Keep its action visible and verify the same task opens with Enter on desktop and touch on a phone. |
| An Owner following a staffing gap from Things to do has to find the date and workplace again. | Carry both into Coverage. When only one requirement is unfilled, show it directly. Offer a choice when several requirements could be filled. |
| An Employee opening a completed swap from a notification can land among collapsed requests. | Open the matching case, name both workplaces and return to the same history tab. Use the same outcome in Requests, Schedule and the notification. |
| The Requests hub has four kinds of history. Its Waiting count can be mistaken for a total across all four. | Name the queues included in the count. Keep time off, shifts, agreed times and hours corrections independently reachable after a decision. |
| A manager reviewing work hours needs the same person and period after an adjustment. | Use the historical correction flow in this candidate as the reference. Carry that context through the remaining correction-queue and export links. |
| A person with six decided agreed-time changes can only reach the latest five from the agreement screen. | Keep the recent list short and provide a way to reach earlier decisions. Check the sixth result and return to the original week. |

## Verification

| Check | Recorded outcome |
|---|---|
| Full unit suite on the complete checkout | 17345 passed | 1000 skipped (18345). Opt-in and platform-specific skips remain recorded. |
| Compiler, formatting and manuals | TypeScript, changed-file lint, critical formatting, the six generated web guides and 12 onboarding inventory checks passed. |
| Mixed-location publishing | A desktop Owner published a draft at one location and held edits elsewhere with one revision and returned to the selected roster. The database test also checked a replay and a third unselected draft. |
| Calendar on three engines | 45 recorded checkpoints across Chromium, WebKit and Firefox. The suite failed its final console assertion on three unused CSS preload warnings in Firefox. |
| SQL integrations | 195 tests across leave, agreed times, postings, published hours, schedule publish and employee scope. Separate targeted suites include 86 scheduling-rule tests, 70 swap tests, 21 template tests and 59 native payroll tests. Do not add these to the unit total. |
| Browser coverage | 355 route visits with role and access probes. 221 screenshots from desktop and phone-sized sessions. 110 main-content accessibility scans, 0 reported violations. Physical hardware and full-site WCAG certification remain outside those results. |
| Keyboard and panels | 165 tab or keyboard activations, and 172 of 176 native disclosures opened. |
| Loading, offline, error and retry | A held write identified the affected shift. Unavailable Team status stayed unknown. A lost time-off response recovered against the recorded request. A lost location-save response recovered one site. The calendar exercise included offline and expired-session states. Each page report lists the conditional states that still need a matching fixture. |
| Access changes | An Owner granted payroll review at one location. The Manager could read runs without approval permission. Revocation persisted across reload and the Manager’s next read was denied. |
| Individual controls | 1989 observations over 222 role/device page visits in the verified control ledger. The ledger distinguishes clicks, focus, disabled controls and inconclusive actions. Some POST requests read data. An intercepted request alone cannot establish a saved change. See validation.json and the per-control evidence. |
| Weekly schedule example | On local production Chromium, three week changes took 834, 612, 470 ms from click through the newly displayed week. The JavaScript marker survived and document navigation requests stayed at zero. This is a small local sample. Hosted latency is still unmeasured. |
| QA dashboard | Search, an empty result, keyboard use, separate Owner/Employee and desktop/mobile notes, and progress after reload. The QA browser had isolated storage. |
| Migration order | The ordered runner applies `0080_time_off_decline_note.sql` after `0079_timecard_missing_shift_disposition.sql` and before `0081_owner_feature_intake.sql`. This review adds no migration. |

## What still needs customer-flow review

| Workflow | Claude verification |
|---|---|
| /app/exchange | Open a specific completed request and return to the same tab. Check each participant and the Owner after the deadline passes, after a partial read, and after reload. |
| /app/timecards | Start a correction in a prior week from a phone and return to that person’s original timecard. Check disabled export and Spanish failure messages. |
| /app/availability/agreement | Create more than five decided agreed-time requests. Check how an Employee can reach older decisions and recover an interrupted submission after navigating away. |
| /app/payroll/history | Review records outside the first 300 runs and 1,000 statements, including an authorized bookmarked correction. |
| /app/settings/features | With time-off or swaps intake changed, follow the pending-work link. Check that the displayed count and the landing tab describe the same set. |
| /app/settings/clocker | After registering a fictional tablet, interrupt its reply and dismiss the sheet. Check the existing device before allowing the Owner to create another. |
| /app/reports | Compare a half-day absence and a late clock-in with the attendance totals and the explanation shown to the Owner. |
| /app/schedule/coverage | Carry position and lead requirements into Add shift. Verify that a saved replacement is backed by a committed shift and the original gap is filled. |
| /app/settings/company-policies | Edit a location’s overtime week start and switch locations with a dirty form. Confirm the changed week start is preserved through saving. |
| /app/profile/edit | Keep the original save available for verification if the Owner leaves a pending personal profile edit. Check how a failed verification lets them recover. |

**Open high-priority observations.**

- **payroll.review-1** — Status corrected in d53bfb378. The candidate deliberately withholds payment instructions on an original during an open correction. Owner expectations for that hold still need review. Label and link to the pending correction while identifying which run is still approved. Base any action restrictions on the actual operation policy.

The follow-up control pass reopened collapsed sections and looked for previously inaccessible controls in 55 role and screen-size visits. Of 575 repeated observations, 26 controls stayed hidden in that fixture and 25 activations still need reproduction. The portable ledger records each result.

The final browser pass gave each of 76 inconclusive controls a fresh tab. It used the current fictional update ID, waited for the destination and clicked visible labels. The [control ledger](final-role-evidence/remaining-controls.csv) gives the disposition and next check for each one.

An Owner selected a different set of team terms on desktop in English and on a phone in Spanish. In each case the dots appeared while the save was held, the new terms persisted after a reload, and restoring the original choice also persisted.

## Claude Cloud handoff

The archive contains the Git bundle, all 84 page reports, the screen and control ledgers, the business-reference map, the screenshots and replay instructions. Import the bundle in a separate checkout, verify the commit and tree, rerun the affected workflows with fictional identities, then inspect the authenticated preview. The short list above is a starting point. The open register retains the additional issues, suggested simplifications and fixture gaps by page.

Claude owns UI review, Codex owns backend and hosting, and development is the combined acceptance line. The local candidate includes the earlier Owner and Employee handoff. Jose retains the push and deployment decision.
