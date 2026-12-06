# Owner workflow verification

November 28, 2026 · Local Collab acceptance · Owner, English web UI

[Open the standalone walkthrough](owner-workflow-review.html). The checklist records each reviewer's desktop result, mobile result and follow-up note in that browser.

## Source and changes

The handoff cited base `595d33bf8`. Fetched Collab contained the 85-file integration at `59f9fe097`. Git produced tree `e2c5e4399997058460d22cb91d0cfbce0864e3a7`, matching the tree named in that commit. The original text attachment could not be located in the supplied checkout, so independent byte comparison with that file remains open. Verification retained the subsequent privacy, lint and focus changes through `e7938e7a1`.

- `255152e2f` exposes the existing pay card below the phone schedule. Previously its parent hid the reminder and its dismissal control.
- `eda8b8f67` keeps template edit controls busy until the server supplies the new revision. Previously a second edit could start immediately after a successful rename and be rejected as stale.
- The six source-qualified manuals were regenerated after the full suite detected a stale application fingerprint. Their manifest records application revision `eda8b8f67`.

## Workflow coverage

The app ran in production build mode on loopback with fictional accounts and disposable PostgreSQL. Browser checks used Chromium and WebKit. Phone and desktop refer to browser viewports.

| Owner route | Interaction and observed result |
| --- | --- |
| Schedule | Dismissed the missing-rate warning on the phone. After reload at desktop width the estimate was visible and the dismissal persisted. |
| Add shift | Added two shifts in one form, observed saving feedback and verified both rows. Database tests cover a rejected batch rolling back. |
| Add employee | Selected hire, termination and birth dates and checked keyboard focus returned to each trigger. Selected all eligible locations, cleared one and checked the mixed selection. |
| Staff import | Opened the isolated, provisioned company workspace, selected a roster file, reviewed the preview, saved and inspected the receipt. |
| Time-off requests | Opened Approved and Declined. Recorded decisions with a note and without a note, and checked the stored text or SQL NULL. The list and pending count use one guarded read. The local timing comparison appears below. |
| Copy previous week | Dropped the response after the copy committed, retried with the same operation ID and reached the receipt. The weekly-hours warning opened the weekly limit settings. |
| Saved weeks | Opened a saved template, renamed it, immediately edited a shift, then reloaded and verified the note. The targeted regression passed on both engines at 390 and 1440 px. |
| Standalone dashboard | Search returned matches and an empty result. Different desktop and mobile statuses and a follow-up note survived reload in both engines and both viewport sizes. The test used fresh browser profiles. |

## Verification results

| Check | Result |
| --- | --- |
| TypeScript and repository lint | Typecheck passed. Lint exited successfully with four warnings outside the changed files. |
| Affected unit files | Reproduced the original 143 passes. The expanded set passed all 217 tests in 17 files. |
| Repository unit suite | 16,957 passed, 1,000 skipped and zero failures. |
| Company access, scheduling and leave database integration | 108 passed on the corrected application. |
| Migration and restore | 21 passed on the corrected application. Migration 0080 follows 0079. The canonical onboarding manifest matched the source. |
| Roster integration | 18 passed on fetched Collab. The routed import browser scenario also passed on that revision. |
| Responsive layout | Five Owner routes, five widths from 320 to 1440 px, default and 200% root text, two engines. All 100 layouts had zero document overflow. Axe reported zero violations in 20 sampled views. The responsive sweep used the final pay-card CSS. The consecutive-edit regression separately exercised the final template code. |

## Time-off tab timings

On the same Mac, each build ran separately against its own local PostgreSQL database with the same fictional decision records. The clock ran from clicking a tab until the matching employee row appeared. Each cell gives the median of eight measured transitions after one warm-up. The baseline was `595d33bf8` and the candidate contained the application from `eda8b8f67`. Values describe this small local fixture.

| Browser | Width | Approved before → after | Declined before → after |
| --- | --- | --- | --- |
| Chromium | 390 px | 89.5 → 51.5 ms | 92 → 44 ms |
| Chromium | 1440 px | 91 → 53.5 ms | 90 → 50 ms |
| WebKit | 390 px | 209.5 → 154.5 ms | 222.5 → 152.5 ms |
| WebKit | 1440 px | 213.5 → 156 ms | 220.5 → 153 ms |

The candidate median was lower in 8 of eight browser, width and tab combinations.

## Open findings and limits

- **Owner Inbox, English.** In the existing Owner Inbox browser test, sign in and follow the desktop Inbox link. The test waited 15 seconds for `#todo-not-clocked-in`, which stayed hidden. The Inbox assertions after that point remain unverified. Owner Inbox requires separate triage.
- **Schedule visual audit, English.** The geometry scan flagged possible overlap around disclosures and the schedule grid and a 12 px card-radius difference on phones. These are open visual-review items. The contrast probe also flagged the desktop week label. Sampling the rendered 1440 px screenshot gave 6.11:1 for its white text against the teal background.
- The Linux scan launcher assumes a system PostgreSQL user. On macOS the underlying scan ran with a disposable local cluster. An optional payroll-settings fixture step reported payroll disabled. The wages regression separately exercised the pay estimate with published shifts.
- Browser evidence covers the English Owner workflows above. Physical devices, a bilingual visual certification and the full role inventory were outside this walkthrough.

The local evidence directory is named `owner-workflows-e7938e7a1`. It includes raw test logs, responsive screenshots, the roster report and a visual comparison. Jose owns walkthrough acceptance and the decision to push or deploy.
