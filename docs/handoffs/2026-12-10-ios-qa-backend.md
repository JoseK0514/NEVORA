# iPhone QA backend verification · December 10, 2026

Build 7 on Jose’s iPhone uses `81765ea724a9ceff1d86a4ccbe9986316269ad37` from `ios-nevora`. It points to `signup-ios-qa.nevora.team` and uses the fictional `company-a` workspace at `company-a.portal-ios-qa.nevora.team`. The previous QA deployment served sign-in and Owner Home, and returned page-not-found responses to Checklist requests.

Vercel's isolated `ios-qa` environment now serves combined backend commit `6bba793237e22bf2c20f906cb9aaf4a26037f412` on the same QA domains. The commit merges the existing signup QA code with the integrated iPhone Development backend and keeps the QA deployment configuration. Signup reports `closed`. The workplace lookup still resolves `company-a`. [QA deployment](https://vercel.com/josekarlo-5933s-projects/nevora-ios-signup-qa-20261207/BtEhtL4Tqq5reMMgeWbXz8dVhrh3)

## Database

The QA workspace stays on `wild-field-11352801`, branch `br-steep-hill-awalhgdf`. Migrations 0106–0109 and 0111–0113 ran in canonical order, in one transaction. They passed first on a temporary child of the exact QA database. Retained counts before and after the migration were three employees, twelve shifts, zero Checklist instances, and two review accounts. The QA runtime can read and write Checklist templates and read the new schedule and Clocker records. Offline Clocker receipts remain immutable to the runtime role.

## Hosted checks

- Both fictional review accounts signed in through the native API. Employee access to the Owner Checklist endpoint returned HTTP 403. Both sign-outs returned HTTP 204.
- The Owner created and scheduled **Sample opening checklist**. A publication review showed only the new fictional Employee shift for December 10, and the Owner published it. The Employee saw the Checklist on Today, checked its item, and marked it done. The Owner saw the completion and reopened it for inspection. The database recorded one completion, one reopen, and final status `OPEN`.
- Authenticated reads passed for Owner Today, Team, Requests, Open Shifts, Clocker devices, timecard summary, and the schedule week. Employee profile, Home, schedule, Open Shifts, and calendar status also passed.
- TypeScript and all 31 owned PostgreSQL Checklist tests passed. The hosted walkthrough used the native API and the two QA accounts. The iPhone app was already installed.

For application rollback, the previous deployment is `dpl_BSM4fgrxy3yfgBzanLdBqF8NRDGN`. Check the QA aliases before changing them. The rehearsal branch `br-rough-union-aww7v2of` expires at 4:15 p.m. Puerto Rico time on December 10.
