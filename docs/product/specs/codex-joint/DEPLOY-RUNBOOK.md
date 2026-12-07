# B7: production deployment and rollback

Status: repository-specific runbook, **not authorization to deploy or migrate**. Owner: Jose; application/migration execution by the explicitly authorized operator. Freeze a final merged SHA, record exact CI/hosted/independent evidence and obtain Jose’s production approval. Local rehearsal and cloud fictional tests do not close hosted Neon, independent QA/UI or physical-device gates.

October29 Release1 preparation: [the current filename inventory and pending combined rehearsal](../../../execution/release-1-2026-10-29/MIGRATIONS.md) distinguish collab's installed source chain from PR34's proposed supplemental files. That preparation is not a completed release or permission to run the examples below.

## What this repository actually deploys

- `README.md` identifies `main` as the production branch and one company per database. `DATABASE_URL` is the existing single-workspace Neon HTTP runtime. Phase F tenant runtime/provisioning remains deferred.
- **`vercel.json` sets `git.deploymentEnabled:false`. A GitHub push does not enable automatic Vercel Git deployment.** `.github/workflows/ci.yml` validates source/build/tests; it has no deployment or migration job. There is no automatic migration in `npm run build` or `npm start`.
- Build is `npm ci` then `npm run build` (current package: Next16.4.2; current CI: Node24.19.0); conventional self-hosted start is `npm start`. Recheck both against the final candidate. On Vercel, Next uses the platform’s framework deployment. Choose the approved Vercel team/project explicitly; do not rely on a CLI’s last-linked project. Repository files do not establish the live project ID, team, Production Branch, domains, cron registration or current deployment SHA.
- **Live project/team/deployment mapping and live Production env-variable status are unverified.** An installed plugin or CLI is not proof of authentication or the selected environment. Use authorized read-only metadata to record those identities and key names/status; never copy secret values into reports.
- Jose permits only `development`, `main` and `claude-codex-collab-nevora`. The general CI workflow runs on development/main pushes; the dedicated Mobile Access workflow also runs on collab pushes. Neither creates a deployment. A Mobile Access pass does not prove every required CI job passed. Run all required checks on the exact final candidate through an authorized existing branch/PR path; do not create a legacy branch just because an old workflow pattern matches it.

## Preflight and release order

1. Record the final authorized candidate SHA and source ancestry, exact required CI jobs, lockfile/runtime versions and independent QA/UI acceptance. Resolve all open findings and re-run the exact final candidate. Later code changes create a new candidate. Release1 finishing work on collab does not authorize merging to development/main or deploying.
2. In Vercel, read the intended team/project, Production domain and deployed SHA; in Neon, verify the intended production project/branch/database and exact current schema. Preview must use a separately proven isolated branch, not a name that merely says Preview. Never put a connection string in a command log or this document.
3. Obtain and record a recoverable Neon restore point/backup immediately before the migration, retention/expiry, and an actual successful restore rehearsal into a new isolated branch. Retain the previous app SHA/artifact and its private environment configuration. Take a private backup of per-employee `management_alert_choices` and affected notification suppression/audit state before any destructive schema reversal. Keep notification workers paused through a rollback-sensitive window; provider activation and real delivery require separate authorization.
4. Verify which migrations the existing database already has, against this exact order. Never sort by filename: prefixes `0023`–`0027`, `0031` and `0032` each appear twice, and filename order runs the held tenant file `0026_tenant_ownership_expand.sql`, which fails on this schema (`f10_expand_source_catalog_drift:tables`).
   - Apply `0084_leave_paid_overlap.sql` immediately after `0083_timezone_history.sql` in the base order. It replaces the existing PTO transition function under its existing grants. Test two intersecting requests for one employee and policy against an isolated company. One approval posts, the other stays pending. Application rollback can leave this protection installed. Historical charges retain their original entries and reversals.
   - **Current Development base chain**, as `BASE_MIGRATIONS` in `db/migrations/order.ts` and matched by the test adapter: `0001`–`0022`, then `0023_employee_attention_receipts`, `0024_contextual_communications`, `0025_calendar_subscriptions`, `0023_template_ownership`, `0024_schedule_copy_receipts`, `0025_company_policies`, `0026_attendance_observations`, `0027_payroll_period_custody`, `0028_configurable_payroll`, `0029_payroll_private_notices`, `0030_notification_source_kinds`, `0031_workspace_presentation`, `0032_workspace_words_modules`, `0033_management_alert_preferences`, `0034_account_deletion_requests`, `0035_passkeys`, `0036_owner_advisor`, `0037_owner_briefing_reviews`, `0038_read_path_indexes`, `0039_native_payroll_setup_records`, `0038_clocker_pin_operation_reference`, `0039_clocker_review_requests`, `0040_clocker_photo_policy_evidence`, `0041_clocker_photo_platform_cleanup`, `0043_schedule_pending_edits`, `0044_owner_advisor_notebook`, `0045_owner_coverage_actions`, `0046_native_push`, `0047_isolated_workspace_runtime`, `0048_self_service_onboarding`, `0049_initial_owner_activation`, `0050_onboarding_invitation_batch_authority`, `0051_onboarding_restore_receipts`, `0052_onboarding_canonical_revision`, `0053_onboarding_worker_capabilities`, `0054_onboarding_commerce_binding`, `0055_onboarding_commerce_worker_scope`, `0056_clocker_identified_person_limits`, `0057_management_time_close`, `0058_delegated_time_corrections`, `0059_payroll_export_business_identity`, `0060_monotonic_login_fence`, `0061_staff_tasks`, `0046_owner_advisor_memory`, `0063_initial_password_replacement`, `0065_scheduling_restrictions`, `0064_owner_company_knowledge`, `0066_owner_advisor_weekly`, `0067_owner_business_evidence`, `0068_employee_employment_dates`, `0069_clocker_early_grace`, `0070_scheduling_authority_pto`, `0071_user_language_preferences`, `0072_delegated_time_off`, `0073_pto_timecard_accrual`, `0074_puerto_rico_pto`, `0075_manager_open_shifts`, `0076_location_addresses`, `0077_clocker_face_verification`, `0078_clocker_picker`. Preserve this declared order; it is exactly `BASE_MIGRATIONS` and `src/test/migration-order.test.ts` (the PR34 files `0038_read_path_indexes` and `0039_native_payroll_setup_records` are part of it, between 0037 and the Clocker files).
   - **Then, last:** `0031_native_payroll`, then `0032_company_access_invitations`, then `0042_company_invitation_lifetime`, then `0062_conversations` (`FINAL_MIGRATIONS`). These four are **not** in `local-postgres.ts`. `scripts/company-setup.ts` applies them last, after the company and Owner exist. An older PR16 restore receipt does not prove the later0042 or supplemental PR34 chain; repeat the combined rehearsal on the final source.
   - **Never apply** `0026_tenant_ownership_expand` or `0027_tenant_ownership_validate`. They are held Phase F preparation and belong to no deployed chain.
   - Read-only presence checks are in the SQL below. Do not run `setup:company` against an existing production database: it is a fresh-empty install that refuses existing schemas.
5. **Apply each missing migration, in the order above, before deploying the new app or workers.**
   - **`0033_management_alert_preferences.sql`:** Profile, notification producers and readers, and workers use its columns and functions. It is additive: default choices `{}` keep prior behavior, and suppression defaults to false. The file has no transaction of its own, so wrap it in one, as in the first SQL block below.
   - **`0100_missed_clock_in_alert.sql`:** the "Someone hasn't clocked in" alert (Dec 2, 2026, finding 50) stores rows of source kind `MISSED_CLOCK_IN` and the Owner/Manager topic `missed-clock-in`. It only widens two checks and adds one case to `management_alert_topic()`, so older code keeps working on a database that has it. Apply it after `0033` and before deploying code that has the alert; without it the reminders worker's alert step fails its insert and is skipped (routine reminders still run). The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0101_workspace_closure.sql`:** company closure from the app (Dec 5, 2026, `docs/native/company-closure-contract.md`). It adds `workspace_closures` and `workspace_closure_notices` and grants the app role access. It is additive: older code ignores both tables, and a company that never closes has no rows. Apply it after `0100` and before deploying code with the closure routes; without it the closure routes answer `unavailable` and sign-in is unchanged. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0102_closure_apple_billing.sql`:** a company billed through the App Store can close (`workspace_closures.billing` accepts `apple`). It only widens one check. Apply it after `0101`.
   - **`0103_plan_limits_30_50.sql`:** Small covers 30 active employees and Team 50, the trial 50 (Dec 6, 2026, `docs/native/pricing-and-subscription-contract.md`). It moves each stored limit up one plan (15 to 30, 30 to 50), sets the default to 50 and makes `nevora_commerce_apply_capacity` accept only 30 and 50. Apply it once, after `0102`, together with the app code, and before the commerce service that sends 30 and 50: if that service ran first, a Small company could already hold 30 and this file would move it to 50. Until the new commerce service runs, the old one's 15 is refused (the sync retries) and its 30 for Team lands as 30, which the next sync or reconcile corrects. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0104_owner_sign_in_email_change.sql`:** an Owner changes their sign-in and recovery email from the iPhone app (Dec 6, 2026, Jose's option A). It adds `owner_email_changes` (token hashes only) and the functions `nevora_owner_account_view`, `nevora_owner_phone_save`, `nevora_owner_email_request`, `nevora_owner_email_cancel` and `nevora_owner_email_confirm`, and grants the app role access to the table. `employees.email` changes only when the single-use link sent to the new address is opened before it expires; the app then sends a notice to the old address. It is additive: older code never calls the functions, and the routes that do (`/api/mobile/v1/owner/account`, `/api/mobile/v1/owner/account/email`, `/api/auth/confirm-sign-in-email`) answer `unavailable` until it is applied. Apply it after `0103`, before the app code that uses it. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0105_invitation_qr.sql`:** invite by QR code from the iPhone app (Dec 7, 2026, Jose's option A, 15 minutes; `docs/native/phase-4-plan.md`). It adds `company_invitation_qr_issues` (append-only: which invitations were shown as a QR) and `company_invitation_qr_notices` (the activation notice queue), and grants the app role access. It changes no existing table. **Apply it after `0104`, before the app code:** from that code on, the invitation status (web and iPhone) and every activation read these tables. The route `POST /api/mobile/v1/owner/team/{id}/invitation/link` answers `unavailable` (`qr_unavailable`) unless account email is configured. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0031_native_payroll.sql`:** native payroll code reads its tables (`src/lib/payroll/native/*`, `payroll/store.ts`, `payroll/notices.ts`). It is additive and adds immutable ledgers. The file has its own `BEGIN`/`COMMIT`: run it as is, not inside another transaction.
   - **`0032_company_access_invitations.sql`: required by all code from `a6f516d5` (2026-10-15) onward.** Without it, every Owner and Manager operational read and write (schedule publishing, employees, timecards, reports, payroll export, period close) fails as `operational_authorization`, which looks like an access denial rather than a missing table. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0042_company_invitation_lifetime.sql`: required by all code from the October 27, 2026 Access refinements onward.** It widens 0032's invitation lifetime check from 15 minutes to 7 days. Code that issues 7-day invitations against a database without it fails every invitation with a check violation, so apply it before deploying that code. Older code keeps working on a database that has it (its 15-minute invitations still satisfy the wider check). The file has its own `BEGIN`/`COMMIT`: run it as is.
     - Preconditions: exactly one workspace, active, with `singleton=true`; otherwise it raises `company_access_workspace_unavailable`. It takes `SHARE ROW EXCLUSIVE` locks on `workspaces` and `employees`, so writes to them wait until it commits. Schedule the window.
     - Effect on people: every Manager who is active **at that moment** gets company-wide scope (`LEGACY_ADOPTION`). The census of those Managers is stored. Owners narrow it afterwards under Company & Access. Managers created later have no management access until an Owner assigns it.
     - Reversal: the adoption, scope, invitation and operation tables reject UPDATE, DELETE and TRUNCATE, and there is no inverse SQL. A failed run rolls back completely and can be retried; the PR16 rehearsal's `failed-upgrade-rollback` covers this. After COMMIT, only the recorded restore point reverses it.
   - **`0038_read_path_indexes.sql`: no transaction of its own, and it builds two plain (not `CONCURRENTLY`) indexes** on `schedule_publication_revision_shifts(source_shift_id)` and `time_entries(clock_out_at)`. A plain build blocks writes to those tables while it runs, including tablet punches. Run it as its own step: check both tables' sizes first, keep tablets idle (outside opening hours), wrap it in a transaction with `lock_timeout='5s'` and `statement_timeout='60s'`. If the tables are large, pre-build each index with `CREATE INDEX CONCURRENTLY` outside a transaction under the exact names and definitions the file checks; the file then accepts the valid pre-built index and stops on any mismatch.
   - **`0038_clocker_pin_operation_reference.sql` and `0039_clocker_review_requests.sql`: no transaction of their own.** Wrap each in `BEGIN … COMMIT` with the same bounded timeouts, as the 0033 example below.
   - **`0019_payroll_export_mappings.sql`: no transaction of its own (Codex preflight PRE-02, Oct 31).** It runs several `CREATE` statements and two `DO` blocks; under statement-wise autocommit, a failure after the first statement leaves a partial schema that a rerun cannot repair (Codex reproduced this on an owned local database, and an explicit wrapper rolled it back). Wrap it in `BEGIN … COMMIT` with the same bounded timeouts, as the 0033 example below. The file bytes stay unchanged.
   - **In all, five files in the applied chain have no outer transaction:** `0019_payroll_export_mappings`, `0033_management_alert_preferences`, `0038_read_path_indexes`, `0038_clocker_pin_operation_reference` and `0039_clocker_review_requests`. Wrap every one of them as above, never run one bare. Every other file in the chain has its own `BEGIN`/`COMMIT`: run those as is, never inside another `BEGIN`.
   - **`0043_schedule_pending_edits.sql`: required by Publish changes (Jose, October 29, 2026).** Manual edits to a published week write a held-edit history row in the same transaction, and Publish changes marks those rows, so that code fails on a database without the table. It is additive: one new table, two indexes and an update-guard trigger; no existing rows change. It references `workspaces`, `locations`, `employees` and `schedule_publication_revisions` only. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0068_employee_employment_dates.sql`: optional hire, termination and birth dates on `employees`.** Three nullable `date` columns and two CHECK constraints (termination on or after hire; birth on or after 1900-01-01); no backfill, so existing rows stay NULL and pass. Adding the constraints scans `employees` under its table lock, so writes to it wait briefly. Code from this change writes and reads the columns (employee create/edit and the Christmas bonus hours report), so apply it before deploying that code. App rollback can leave the columns in place. The file has its own `BEGIN`/`COMMIT`: run it as is.
   - **`0046_native_push.sql`: prepared native transport storage; activation remains gated.** Three new native-only tables and indexes, with an outer `BEGIN`/`COMMIT`; no notification backfill or Web Push changes. Apply only to a separately authorized frozen target. Keep `NATIVE_PUSH_REGISTRATION_ENABLED` unset until the configured origin/apps/protection key, bounded cleanup and native acceptance gates are satisfied. No provider delivery is enabled by this migration. App rollback leaves these additive tables installed, preserves receipts/tombstones, and keeps native registration/dispatch off. Never requeue cancelled native deliveries during rollback.
   - **`0069_clocker_early_grace.sql`: the Owner's early clock-in grace for Clocker schedule matching.** Additive: two new tables (`clocker_schedule_match_policy` and its append-only `clocker_schedule_match_policy_revisions`) with guard and audit triggers, `CREATE OR REPLACE` of `clocker_resolve_schedule_context` with the same signature, and, only where an isolated workspace's APP role already exists, `SELECT,INSERT,UPDATE` on the setting and `SELECT,INSERT` on its revisions for that role (as 0061 does). No existing row, constraint or captured schedule context changes, and with no saved setting (the default, 0 minutes) every punch matches exactly as before. Apply it before deploying code that saves the setting. Punching code tolerates its absence: the grace read fails closed to 0 (strict matching). Older code keeps working on a database that has it, because its prepared captures carry no grace and so match strictly. The file has its own `BEGIN`/`COMMIT`: run it as is. An app rollback leaves the tables installed; a saved grace has no effect until code that reads it returns, and contexts already captured keep the grace they recorded.
   - For every file: use bounded lock and statement timeouts, stop on SQL error, and roll back rather than retrying blindly under traffic. The examples below use psql, already connected through the approved private operator connection; do not paste credentials here.
6. Verify schema/constraints/trigger/functions and existing row counts. The migration does not scan existing people and invent opt-outs or resend historical notifications. Confirm no invalid/unreviewed production scheduling profile has been replaced with the fictional test profile.
7. Deploy the approved SHA to an isolated Preview first; verify actual Neon HTTP transactions, upgrade compatibility for 0033, 0031_native_payroll and 0032_company_access_invitations, an Owner publishing a schedule, session/role boundaries and Profile/Inbox semantics. Local substituted PostgreSQL tests do not prove that transport. Complete approvals, then create a Production-scoped deployment from that same frozen source using the verified Production configuration. Do not promote an isolated Preview artifact that retains Preview database/settings. Any organization-specific promotion must prove the resulting Production bindings. Since Git deployment is disabled, the authorized operator uses the organization’s explicit Vercel deployment/promotion workflow; do not enable Git auto-deploy just to release.
8. Confirm hosted build/runtime map to that SHA and the intended database; perform authorized minimal production smoke checks. Re-enable only previously approved workers/features, in stages, while monitoring. Record the release timestamp, operator, schema revision and rollback decision owner.

```sql
-- Partial examples for already-reviewed missing steps, not a complete upgrade script.
-- First reconcile every full filename in the final manifest with the verified target.
-- In the approved private psql connection; migration content comes from the frozen SHA.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
\i db/migrations/0033_management_alert_preferences.sql
COMMIT;
-- Verify presence and behavior without selecting names, emails or credentials.
SELECT column_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public'
  AND ((table_name='employees' AND column_name='management_alert_choices')
    OR (table_name='notifications' AND column_name='management_alert_suppressed'));
SELECT tgname FROM pg_trigger
WHERE tgrelid='notifications'::regclass AND NOT tgisinternal
  AND tgname='management_alert_preference';
SELECT to_regprocedure('management_alert_topic(text,text)'),
       to_regprocedure('management_alert_on(text,text)'),
       to_regprocedure('apply_management_alert_preference()');
```

```sql
-- Read-only: which of the last two migrations are present? NULL means not applied.
SELECT to_regclass('public.native_payroll_ledger')   AS native_payroll_0031,
       to_regclass('public.company_access_adoption') AS company_access_0032;
-- 0032 precondition: must return exactly 1.
SELECT count(*) FROM workspaces WHERE singleton AND active;

-- Each file has its own BEGIN/COMMIT, so run it as is, never inside another BEGIN.
\set ON_ERROR_STOP on
SET lock_timeout = '5s';
SET statement_timeout = '60s';
\i db/migrations/0031_native_payroll.sql
\i db/migrations/0032_company_access_invitations.sql
\i db/migrations/0042_company_invitation_lifetime.sql
RESET lock_timeout;
RESET statement_timeout;

-- Verify adoption without selecting names, emails or credentials.
SELECT state, protocol_version, jsonb_array_length(legacy_manager_census) AS adopted_managers
FROM company_access_adoption;
```

The timeout values above are deployment-session bounds, not changes to production application policy. An ALTER needs an exclusive lock: schedule the window and inspect blockers first. If migration fails, ensure the transaction is rolled back; do not deploy code requiring partially applied schema.

Fresh installs: `scripts/company-setup.ts` consumes `BASE_MIGRATIONS` through `0043` from `db/migrations/order.ts`, creates the configured company, location and Owner, then applies `FINAL_MIGRATIONS` (`0031_native_payroll`, `0032_company_access_invitations`, `0042_company_invitation_lifetime`) last, all in one transaction. Its actual-Postgres regression creates an empty database, runs the real setup and reads the new Owner’s Profile. This does not replace the reviewed incremental migration procedure above. The held tenant-ownership files remain excluded.

## Passkey migration 0035 (October 20 addition)

`0035_passkeys.sql` is included for review and was applied only to disposable local databases with fictional accounts. **No production migration or passkey activation is authorized by this branch.** See [the server/UI handoff](PASSKEY-SERVER-HANDOFF.md) for the endpoint contract and local evidence.

The combined development candidate now includes compliance `0034` and passkey `0035`. Apply them in that order after the exact canonical prerequisites. Migration `0035` now includes the deletion-request interlock, so `0034` is a prerequisite: accepting deletion revokes passkeys, sessions and calendar feeds, and advances the employee revision to fence in-flight password sign-ins. Fresh-empty company setup and current owned test databases include both migrations; never use fresh setup to upgrade an existing database. This local integration does not authorize any hosted migration. Before a future production operation, regenerate the complete candidate manifest and repeat review/backup/restore rehearsal against the combined source; the earlier approved planning manifest does not cover these changed bytes.

Migration `0035` contains its own `BEGIN`/`COMMIT`. Run the checked-in file with stop-on-error and bounded lock/statement timeouts in the authorized private operator session; do not wrap it in the `0033` transaction example above. Verify the five new tables, indexes, checks and revocation/audit triggers. Rehearse register/sign-in/remove, disabled-account and password-reset revocation on an isolated environment before production activation. The triggers apply even when the UI flag is off.

Keep `NEXT_PUBLIC_NEVORA_PASSKEYS` unset/off until migration verification and the final domain are approved. Enabling requires a new build with `NEXT_PUBLIC_NEVORA_PASSKEYS=on`, and runtime `NEVORA_PASSKEY_RP_ID` plus `NEVORA_PASSKEY_ORIGIN` set to the exact final HTTPS host/origin. Never choose a production RP from request headers or assume localhost registrations transfer to production. Production-mode previews also require their own explicit matching host/origin and isolated database.

Preferred rollback: rebuild with passkeys off and restore the approved app artifact/environment while retaining additive `0035`, credentials, revocations and audit history. Existing password sign-in remains available, and its shared passkey-enabled limiter is bypassed with the flag off. Never automatically undo revocation or remove the append-only audit trigger to roll back. Schema reversal or data restoration needs a separately reviewed plan and Jose's explicit approval.

## Environment inventory (names and status only)

| Setting | Production requirement |
|---|---|
| `NODE_ENV` | `production` in build and runtime; supplied by Next/platform |
| `DATABASE_URL` | Private, verified intended single-company production Neon connection; never a disposable/Preview DB |
| `FUEL_PORTAL_ORIGIN` | Exact HTTPS Production portal origin with no credentials/path/query |
| `NEXT_PUBLIC_NEVORA_PASSKEYS` | Default unset/off; `on` in build and runtime only after explicit passkey activation approval and verified migration 0035 |
| `NEVORA_PASSKEY_RP_ID`, `NEVORA_PASSKEY_ORIGIN` | Required if passkeys are enabled in production mode: exact final DNS hostname and matching HTTPS origin, no port/path/query/credentials; no final domain selected by this task |
| `NEVORA_RECOVERY_SMTP_HOST`, `NEVORA_RECOVERY_SMTP_PORT`, `NEVORA_RECOVERY_SMTP_USER`, `NEVORA_RECOVERY_SMTP_PASSWORD`, `NEVORA_RECOVERY_FROM` | Existing approved SMTP configuration if recovery is enabled; TLS verification required. No local transport, test mailbox or outbound test to a real person |
| `PUSH_ENVIRONMENT` | `production` only for separately authorized production push; no test enrollments carried across environments |
| `PUSH_FEATURE_ENABLED`, `PUSH_DELIVERY_ENABLED` | Keep current approved status; do not activate providers as part of this runbook |
| `PUSH_TEST_DELIVERY_ENABLED`, `PUSH_TEST_ACCOUNT_IDS` | Test delivery off; fictional allowlists absent from Production |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT`, `PUSH_SUBSCRIPTION_ENCRYPTION_KEY`, `NOTIFICATION_WORKER_SECRET` | Approved existing production material if enabled; do not rotate implicitly during deploy/rollback. Key continuity matters for existing subscriptions |
| `NEVORA_PAYROLL_ENABLED` | Current approved exact boolean setting; never turn payroll on to show the new topic |
| `NEVORA_CLOCKER_PUNCH_ENABLED`, `NEVORA_CLOCKER_PIN_KEY`, `NEVORA_CLOCKER_ORIGIN` | Existing separately authorized Clocker state/key/origin; activation stays separate |
| `NEVORA_CLOCKER_UI_V2` | No longer read (Nov 8, 2026). Direction B is the only Clocker presentation; leaving the variable set is harmless and it can be removed from the environment. Punch enablement and Owner-only Clocker administration stay independent |
| Company updates (no variable) | Off by itself in Release 1: while Updates' live activation is held (`communicationDevelopmentGuard`, D04), the app reads Updates as off on any database but an owned local test database. Home, More and the menus leave it out, nothing new can be posted, past updates are kept, and Settings → Features shows it as "Coming in a later release". Opening D04 later needs its own review; the Owner's switch then decides again. No setting to change at deploy |
| `NEVORA_APP_DATABASE_URL`, `NEVORA_WORKER_DATABASE_URL` | Deferred tenant-runtime principals are not a fallback for this single-company release; configure only with separate tenancy authorization |
| `NEVORA_DEV_FORCE_ERRORS`, `NEVORA_DEV_CAPTURE_DELIVERY`, `NEVORA_DEV_CAPTURE_OUT` | **Unset** in Production build/runtime settings |
| `NEVORA_OWNED_APP_*`, `NEVORA_PREMIUM_*`, `FUEL_TEST_DATABASE_URL`, `FUEL_TEST_ALLOW_DESTRUCTIVE_TEARDOWN`, `PREVIEW_OUT` | **Absent** from Production; owned test transport is never an app deployment option |

Production-absence test: `npm run test:dev:production` deliberately sets both dev flags during a production build, then scans every artifact for their names/cookie/capture markers. Passing proves the switch/capture code is erased even if those flags were accidentally supplied. It does **not** prove the live Vercel key inventory is empty. That live inventory check remains open until Vercel plugin access/metadata is available; do not report “confirmed unset” from a local shell or source search.

## Rollback, including 0033

**Preferred app rollback:** stop/pause dispatch/reminder workers, disable only separately authorized delivery paths if needed, restore the previous approved app SHA/artifact and verify its environment/database identity. **Leave additive migration 0033 installed.** Preserve employee choices, suppression audit rows, cancellations and delivery leases. Retain the saved settings so rollback does not silently resume notifications users opted out of. Verify old app auth/scheduling/Profile behavior and worker compatibility before resuming workers. Older workers without delivery-time preference rechecks must stay paused or be upgraded: the INSERT trigger alone does not prove safety for an in-flight producer/opt-out race. Resume only a worker version that supports the 0033 delivery recheck, or leave delivery disabled until repaired. Do not blindly requeue cancelled notifications or resurrect old delivery jobs.

**Leave `0031_native_payroll` and `0032_company_access_invitations` installed too.** Their ledgers are immutable and have no inverse SQL; only the restore point reverses them. Whether an app built before these migrations still runs on a database that has them hasn't been verified. Check it in the isolated Preview before relying on that rollback.

**Leave `0043_schedule_pending_edits` installed; publish held edits before an app rollback.** Under the Release 1 app, Owner edits to a published week are held: they are live `shifts` rows that employees were not shown or notified about. An app built before Release 1 reads live published shifts, so after a rollback employees would suddenly see those unannounced edits. Before rolling back, run the read-only check `SELECT count(*) FROM schedule_pending_edits WHERE published_revision_id IS NULL;`. If it is not zero, have the Owner tap Publish changes (which notifies normally) or get Jose's decision; then roll back the app. The old app ignores the 0043 table.

**Schema reversal is exceptional:** first stop every app/worker using new columns/functions, verify the backup/restore point, export choices and notification audit state privately, assess any writes since deployment and obtain Jose’s explicit approval for the data-loss/risk boundary. A code rollback normally needs no schema rollback. If reversal is required, the exact inverse structural order is:

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DROP TRIGGER management_alert_preference ON notifications;
DROP FUNCTION apply_management_alert_preference();
DROP FUNCTION management_alert_on(text,text);
DROP FUNCTION management_alert_topic(text,text);
ALTER TABLE notifications DROP COLUMN management_alert_suppressed;
ALTER TABLE employees DROP COLUMN management_alert_choices;
COMMIT;
```

Do not add CASCADE or run this against an unverified target. **Dropping the columns loses preferences/suppression metadata, and does not undo notification cancellations. Reapplying 0033 resets choices to `{}`; it does not restore opt-outs.** The owned regression proves that loss, the inverse SQL order, and atomic rollback of a failed reversal. Restore preserved choice/audit data through a separately reviewed procedure or roll back the verified database restore point. A database point-in-time restore can lose legitimate post-release submissions; reconcile them before cutover and never point the app at a newly restored branch by guesswork.

## First hour

Record baselines immediately before release and at 5, 15, 30 and 60 minutes. Watch authenticated request volume, p50/p95, 5xx/503, Vercel execution duration/memory, cold starts and Neon connection/CPU/query metrics. Compare the same routes and periods; local workload numbers are not a hosted SLO.

- Watch **HTTP-200 unavailable Profile/count snapshots** and rendered Home error states as well as HTTP status. A failed count must not appear as zero. Check expected 401/403 behavior and role/location scoping.
- Watch `57014` statement timeout, `55P03` lock timeout, `53300` connection exhaustion, `40P01` deadlock, missing column/table/function errors and “Workspace configuration is unavailable”. That message masks storage/validation errors; diagnose the original protected logs without logging SQL values, cookies, recovery links or subscription material.
- Manager Schedule was 10.6-second p95 and inbox-count 3.0-second p95 at concurrency 20 locally after pooling. Treat both as open profiling risks. Check overlapping count refreshes and Schedule query/CPU/render payload before deciding a capacity threshold with Jose.
- Check migration lock waits, transaction error rate, session expiry, persisted submission receipts/idempotent retries, notification pending/cancelled/accepted/retry counts and suppression behavior. No real delivery tests are authorized by this work.
- Recovery remains an identical generic HTTP 202 regardless of account/channel state. Do not infer email delivery from that response. Confirm only approved provider telemetry; never expose proofs or trigger messages to real people for inspection.
- On sustained errors, wrong database identity, privacy/scope failure or lost preference behavior: pause new work, retain the exact SHA/timestamps/error classes, notify Jose and execute the approved rollback decision. Do not accept a partial-data fallback or weaken authorization/timeouts to keep a dashboard green.

## Personal language preference migration 0071

Apply `0071_user_language_preferences.sql` to the authorized company database after the isolated-runtime table `onboarding_runtime_roles` exists and before serving the new language API. Apply the migration as a standalone file with stop-on-error and bounded lock and statement timeouts. Fresh installs use the canonical manifest. The migration creates an empty preference table and grants the APP role read, insert and language-column update access. Confirm the WORKER role has no access. Validate one saved choice from two Owner or Employee sessions on a disposable database. Coordinate the manifest change with the provisioner and reconcile any unresolved bootstrap receipt from the previous manifest before switching candidate workers. Roll back the application first if necessary and retain saved preferences for the next deployment. Review incremental authorization and backup custody before applying to a hosted company.

## Manager-posted open shifts migration 0075

Apply `0075_manager_open_shifts.sql` before serving the open-shift board or API.
The migration creates the posting and receipt table and allows `OPEN_SHIFT`
publication revisions. It grants an existing workspace APP role access to read,
insert, and update the lifecycle columns. Fresh installs set the same grants
through the provisioner. The WORKER role needs no access. Coordinate the
application and provisioner with the updated onboarding manifest. Preserve
postings, assignments, and publication history during rollback. Any application
version serving publication reports against claimed postings must accept the
`OPEN_SHIFT` revision source.

## Optional location address migration 0076

Apply `0076_location_addresses.sql` to each authorized company database before deploying the location and employee schedule readers. Use the existing standalone migration procedure with stop-on-error and bounded lock and statement timeouts. The migration adds a nullable `locations.address` column with a 300-character check. Existing locations have a null address. Fresh installs use the canonical bootstrap manifest. When rolling back application code, retain the column and saved addresses.
