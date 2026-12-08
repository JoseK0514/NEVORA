import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client, Pool } from 'pg';
import type { SqlExecutor, SqlStatement } from '../../lib/notifications/types';
import {ownedMigrationObserver,traceOwnedMigration} from './owned-migration-diagnostics';

/** Keep this a literal equal to db/migrations/order.ts BASE_MIGRATIONS: the
 * PR16 database-restore rehearsal parses it from this file's source, and
 * src/test/migration-order.test.ts fails on any drift between the two. */
export const CURRENT_MIGRATIONS = [
  '0001_initial.sql',
  '0002_schedule_health.sql',
  '0003_schedule_assistance.sql',
  '0004_assistance_layer.sql',
  '0005_time_clock.sql',
  '0006_scheduling_rule_inputs.sql',
  '0007_portal_web_push.sql',
  '0008_workspace_positions.sql',
  '0009_schedule_generation.sql',
  '0010_shift_coverage_automation.sql',
  '0011_clocker_devices.sql',
  '0012_clocker_pins.sql',
  '0013_clocker_punches.sql',
  '0014_clocker_breaks.sql',
  '0015_clocker_schedule_context.sql',
  '0016_time_corrections.sql',
  '0017_missing_time_supersession.sql',
  '0018_timecards.sql',
  '0019_payroll_export_mappings.sql',
  '0020_account_recovery.sql',
  '0021_timecard_reassignment_interlock.sql',
  '0022_timecard_reopen_revision_authority.sql',
  '0023_employee_attention_receipts.sql',
  '0024_contextual_communications.sql',
  '0025_calendar_subscriptions.sql',
  '0023_template_ownership.sql',
  '0024_schedule_copy_receipts.sql',
  '0025_company_policies.sql',
  '0026_attendance_observations.sql',
  '0027_payroll_period_custody.sql', '0028_configurable_payroll.sql', '0029_payroll_private_notices.sql',
  '0030_notification_source_kinds.sql', '0031_workspace_presentation.sql', '0032_workspace_words_modules.sql',
  '0033_management_alert_preferences.sql', '0034_account_deletion_requests.sql', '0035_passkeys.sql', '0036_owner_advisor.sql', '0037_owner_briefing_reviews.sql', '0038_read_path_indexes.sql', '0039_native_payroll_setup_records.sql', '0038_clocker_pin_operation_reference.sql', '0039_clocker_review_requests.sql', '0040_clocker_photo_policy_evidence.sql', '0041_clocker_photo_platform_cleanup.sql',
  '0043_schedule_pending_edits.sql',
  '0044_owner_advisor_notebook.sql',
  '0045_owner_coverage_actions.sql',
  '0046_native_push.sql',
  '0047_isolated_workspace_runtime.sql',
  '0048_self_service_onboarding.sql',
  '0049_initial_owner_activation.sql',
  '0050_onboarding_invitation_batch_authority.sql',
  '0051_onboarding_restore_receipts.sql',
  '0052_onboarding_canonical_revision.sql',
  '0053_onboarding_worker_capabilities.sql',
  '0054_onboarding_commerce_binding.sql',
  '0055_onboarding_commerce_worker_scope.sql',
  '0056_clocker_identified_person_limits.sql',
  '0057_management_time_close.sql',
  '0058_delegated_time_corrections.sql',
  '0059_payroll_export_business_identity.sql',
  '0060_monotonic_login_fence.sql',
  '0061_staff_tasks.sql',
  '0046_owner_advisor_memory.sql',
  '0063_initial_password_replacement.sql',
  '0065_scheduling_restrictions.sql',
  '0064_owner_company_knowledge.sql',
  '0066_owner_advisor_weekly.sql',
  '0067_owner_business_evidence.sql',
  '0068_employee_employment_dates.sql',
  '0069_clocker_early_grace.sql',
  '0070_scheduling_authority_pto.sql',
  '0071_user_language_preferences.sql',
  '0072_delegated_time_off.sql',
  '0073_pto_timecard_accrual.sql',
  '0074_puerto_rico_pto.sql',
  '0075_manager_open_shifts.sql',
  '0076_location_addresses.sql',
  '0077_clocker_face_verification.sql',
  '0078_clocker_picker.sql',
  '0079_timecard_missing_shift_disposition.sql',
  '0080_time_off_decline_note.sql',
  '0081_owner_feature_intake.sql',
  '0082_frozen_period_time_zones.sql',
  '0083_timezone_history.sql',
  '0084_leave_paid_overlap.sql',
  '0085_issued_pay_statements.sql',
  '0086_issued_statement_optional_metadata.sql',
  '0087_timecard_transition_boundaries.sql',
  '0088_shift_absence.sql',
  '0089_schedule_plan_openings.sql',
  '0090_schedule_opening_reductions_and_publication.sql',
  '0091_open_shift_owner_confirmation.sql',
  '0091_employee_memos.sql',
  '0092_current_published_assignments.sql',
  '0093_historical_timecard_corrections.sql',
  '0094_finalized_correction_interlock.sql',
  '0095_finalized_absence_details.sql',
  '0096_employee_contact_email.sql',
  '0097_employee_contact_revision.sql',
  '0098_calendar_workspace_time_zone.sql',
  '0099_employee_contact_email_confirmation.sql',
  '0100_missed_clock_in_alert.sql',
  '0101_workspace_closure.sql',
  '0102_closure_apple_billing.sql',
  '0103_plan_limits_30_50.sql',
  '0104_owner_sign_in_email_change.sql',
  '0105_invitation_qr.sql',
  '0106_owner_own_time_changes.sql',
  '0107_clocker_offline_receipts.sql',
  '0108_company_team_updates.sql',
  '0109_offline_clocker_review_and_owner_finalization.sql',
  '0111_schedule_generation_undo.sql',
  '0112_staff_task_continuation.sql',
  '0113_open_shift_claim_notifications.sql',
] as const;

/** This adapter deliberately does not use the application's DATABASE_URL. Every
 * batch exclusively leases a connection: concurrent tests exercise actual
 * PostgreSQL locks. Reset successful sessions before reuse; failed or aborted
 * sessions are destroyed so a late cancellation cannot reach another batch. */
async function createOwnedDatabase(prefix: 'fuel_phase3_test_' | 'nevora_foundation_test_' | 'nevora_generation_test_' | 'nevora_exchange_test_', migrations: number): Promise<{
  executor: SqlExecutor; connectionString: string; dispose(): Promise<void>;
}> {
  if (process.env.DATABASE_URL) throw new Error('Refusing DATABASE_URL; unset it before disposable SQL tests.');
  const value = process.env.FUEL_TEST_DATABASE_URL;
  if (!value || process.env.FUEL_TEST_ALLOW_DESTRUCTIVE_TEARDOWN !== 'yes') {
    throw new Error('SQL prerequisites: FUEL_TEST_DATABASE_URL must name a NEW loopback database with the required disposable prefix; FUEL_TEST_ALLOW_DESTRUCTIVE_TEARDOWN=yes is required.');
  }
  const target = new URL(value);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    || !new RegExp(`^${prefix}[a-z0-9_]{1,40}$`).test(name) || target.search || target.hash) {
    throw new Error('Refusing non-disposable/remote SQL target.');
  }
  const adminUrl = new URL(target); adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 3000 });
  await admin.connect();
  const marker = `fuel-phase3-disposable:${randomUUID()}`;
  const assertOwned = async () => {
    const result = await admin.query('SELECT shobj_description(oid, \'pg_database\') AS marker FROM pg_database WHERE datname=$1', [name]);
    if (result.rows[0]?.marker !== marker) throw new Error('Disposable ownership marker missing; refusing teardown.');
  };
  let createdOid: number | undefined;
  try {
    if ((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount) throw new Error('Refusing existing database, even if its name has the disposable prefix.');
    await admin.query(`CREATE DATABASE "${name}"`);
    createdOid = (await admin.query('SELECT oid FROM pg_database WHERE datname=$1', [name])).rows[0]?.oid;
    if (createdOid === undefined) throw new Error('Created database identity missing.');
    await admin.query(`COMMENT ON DATABASE "${name}" IS '${marker}'`);
    await assertOwned();
    // Explicit injected executors and independent lock-holder clients must use
    // the same text-token contract as the production HTTP business transport.
    // These defaults affect only this newly created, ownership-verified database.
    // Hostile-default SDK tests use their separate owned workspace fixture.
    await admin.query(`ALTER DATABASE "${name}" SET TimeZone TO 'UTC'`);
    await admin.query(`ALTER DATABASE "${name}" SET DateStyle TO 'ISO, YMD'`);
    await admin.query(`ALTER DATABASE "${name}" SET default_transaction_isolation TO 'read committed'`);
  } catch (error) {
    // Successful CREATE plus its captured database identity is invocation evidence
    // even when COMMENT fails. Never recover an existing/replaced caller database.
    try {
      if (createdOid !== undefined) {
        const current = await admin.query('SELECT oid FROM pg_database WHERE datname=$1', [name]);
        if (current.rows[0]?.oid === createdOid) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      }
    } finally { await admin.end(); }
    throw error;
  }
  const pool = new Pool({ connectionString: target.href, connectionTimeoutMillis: 3000, statement_timeout: 5000, max: 20 });
  let disposed = false;
  let poolEnded = false;
  const dispose = async () => {
    if (disposed) return;
    await assertOwned();
    // A refused teardown (a leaked backend) may be retried; ending the pool
    // twice would mask that refusal with pg-pool's double-end error.
    if (!poolEnded) { poolEnded = true; await pool.end(); }
    // Pool drainage can precede the server processing each TCP Terminate.
    // Prove those backends are gone before DROP ... FORCE can race shutdown.
    const closedBy = performance.now() + 3000;
    while ((await admin.query('SELECT pid FROM pg_stat_activity WHERE datname=$1', [name])).rows.length) {
      if (performance.now() >= closedBy) throw Error('Owned fixture backend closure timed out; refusing forced teardown.');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    if ((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount) {
      throw new Error('Disposable database remains after teardown.');
    }
    disposed = true;
    await admin.end();
  };
  const run = async (statements: readonly SqlStatement[], transaction: boolean, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    if (disposed) throw new Error('Disposable database was disposed.');
    const client = await pool.connect();
    let pid: number | undefined;
    let failed = false;
    const abort = () => { if (pid !== undefined) void admin.query('SELECT pg_cancel_backend($1)', [pid]).catch(() => {}); };
    try {
      [{ pid }] = (await client.query('SELECT pg_backend_pid() AS pid')).rows;
      signal?.addEventListener('abort', abort, { once: true });
      signal?.throwIfAborted();
      if (transaction) await client.query('BEGIN');
      const results: unknown[][] = [];
      for (const statement of statements) {
        signal?.throwIfAborted();
        const result = await client.query(statement.text, [...statement.values]);
        results.push(result.rows);
      }
      signal?.throwIfAborted();
      if (transaction) await client.query('COMMIT');
      return results;
    } catch (error) {
      failed = true;
      if (transaction) await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      signal?.removeEventListener('abort', abort);
      try {
        if (!failed && !signal?.aborted) await client.query('DISCARD ALL');
      } catch (error) { failed = true; throw error; }
      finally { client.release(failed || signal?.aborted); }
    }
  };
  const executor: SqlExecutor = {
    query: async <T>(statement: SqlStatement, signal?: AbortSignal) => (await run([statement], false, signal))[0] as T[],
    transaction: (statements, signal) => run(statements, true, signal),
  };
  try {
    if (migrations > 0) {
      // Bootstrap is serial and owns no concurrent work. Keep each unchanged
      // file's transaction boundaries while avoiding a connection per file.
      // Close this connection before returning the independent runtime executor.
      const bootstrap = new Client({ connectionString: target.href, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
      let observer:ReturnType<typeof ownedMigrationObserver>|undefined;
      let bootstrapFailed=false;
      try {
        await bootstrap.connect();
        const [{pid,statement_timeout:statementTimeout}]=(await bootstrap.query("SELECT pg_backend_pid() AS pid,current_setting('statement_timeout') AS statement_timeout")).rows;
        observer=ownedMigrationObserver(target.href,pid);
        for (const [offset,file] of CURRENT_MIGRATIONS.slice(0, migrations).entries()) {
          await assertOwned();
          const sql=await readFile(resolve('db/migrations',file),'utf8');
          await traceOwnedMigration({file,index:offset+1,total:migrations,sql,pid,statementTimeout,execute:()=>bootstrap.query(sql,[]),sample:()=>observer!.sample()});
        }
      } catch(error){bootstrapFailed=true;throw error;}
      finally {
        try{
          try{await observer?.close();}catch{
            if(!bootstrapFailed)throw Error('Owned migration observer closure failed.');
            try{process.stderr.write('[OWNED_MIGRATION_OBSERVER_CLOSE_FAILED]\n');}catch{/* Preserve the bootstrap error. */}
          }
        }finally{await bootstrap.end();}
      }
    }
  } catch (error) { await dispose(); throw error; }
  return { executor, connectionString: target.href, dispose };
}

export function createDisposableFoundationDatabase({ mode }: { mode: 'upgrade' | 'empty' | 'phase-c-base' | 'phase-d2-base' | 'current-runtime' }) {
  return createOwnedDatabase('nevora_foundation_test_', mode === 'current-runtime' ? CURRENT_MIGRATIONS.length : mode === 'phase-c-base' ? 10 : mode === 'phase-d2-base' ? 17 : mode === 'upgrade' ? 7 : 0);
}
export function createDisposableNotificationDatabase({beforePayrollNotices=false}: {beforePayrollNotices?:boolean}={}) {
  return createOwnedDatabase('fuel_phase3_test_', beforePayrollNotices ? CURRENT_MIGRATIONS.indexOf('0029_payroll_private_notices.sql') : CURRENT_MIGRATIONS.length);
}

export function createDisposableGenerationDatabase({mode = 'current-runtime'}: {mode?: 'current-runtime' | 'historical-8'} = {}) {
  return createOwnedDatabase('nevora_generation_test_', mode === 'historical-8' ? 8 : CURRENT_MIGRATIONS.length);
}

export function createDisposableExchangeDatabase({mode}: {mode: 'empty' | 'historical-9' | 'current-runtime'}) {
  return createOwnedDatabase('nevora_exchange_test_', mode === 'empty' ? 0 : mode === 'historical-9' ? 9 : CURRENT_MIGRATIONS.length);
}
