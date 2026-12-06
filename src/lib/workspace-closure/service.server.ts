import 'server-only';
import { randomUUID } from 'node:crypto';
import { verifyPassword } from '@/lib/auth/password';
import { newDeletionReference, rejectedByDatabase } from '@/lib/account-deletion/requests.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { changeClosureBilling, readClosureBilling, type ClosureBilling, type ClosureBillingMode } from '@/lib/commerce/closure.server';
import type { SqlExecutor, SqlStatement } from '@/lib/notifications/types';
import { newClosureReference, type CancelResult, type Closure, type ClosureCandidate, type ClosureMode, type RequestResult } from './model';

/**
 * Company closure from the app (docs/native/company-closure-contract.md; Jose, Dec 5, 2026). The only usable Owner
 * closes the company now, or at the end of the paid period with an undo until then. Billing changes first and the
 * company record second, so a refusal never leaves a half-closed company: if commerce can't confirm, nothing is saved.
 * Closing is one transaction: the company becomes inactive, every session ends (in-flight sign-ins are fenced), one
 * email notice is queued per employee, and the Owner's own account deletion request is saved for the runbook.
 */
export type ClosureDeps = {
  executor: () => SqlExecutor;
  readBilling: () => Promise<ClosureBilling>;
  changeBilling: (operationId: string, mode: ClosureBillingMode) => Promise<'done' | 'none'>;
};
const defaults: ClosureDeps = { executor: neonNotificationExecutor, readBilling: () => readClosureBilling(), changeBilling: (id, mode) => changeClosureBilling(id, mode) };
const deps = (overrides?: Partial<ClosureDeps>): ClosureDeps => ({ ...defaults, ...overrides });

const schemaMissing = (error: unknown) => !!error && typeof error === 'object' && 'code' in error
  && ['42P01', '42703'].includes(String((error as { code: unknown }).code));
const raised = (error: unknown, code: string) => error instanceof Error && error.message.includes(`"${code}"`);

/** An active, activated Owner other than `$1` without an open deletion request: the one predicate deletion uses. */
const OTHER_USABLE_OWNER = `EXISTS (
  SELECT 1 FROM employees e WHERE e.id <> $1 AND e.active AND e.role = 'OWNER'
    AND EXISTS (SELECT 1 FROM employee_credentials c WHERE c.employee_id = e.id AND NOT c.must_change_password)
    AND NOT EXISTS (SELECT 1 FROM account_deletion_requests r WHERE r.employee_id = e.id AND r.status IN ('received', 'processing')))`;

type ClosureRow = { reference: string; status: Closure['status']; closes_at: string; deletion: string | null };
const toClosure = (row: ClosureRow): Closure => ({ reference: row.reference, status: row.status, closesAt: new Date(row.closes_at).toISOString() });

/** What the Owner's screen needs: whether they are the only Owner, the company's name, what billing would stop, a
 * closure waiting for its date, and the people who could become Owner instead. */
export async function closureStatus(ownerId: string, overrides?: Partial<ClosureDeps>): Promise<{
  onlyOwner: boolean; company: string; billing: ClosureBilling | null; closure: Closure | null; candidates: ClosureCandidate[];
} | null> {
  const d = deps(overrides), ex = d.executor();
  try {
    const [facts] = await ex.query<{ company: string; other_owner: boolean }>({
      text: `SELECT w.name AS company, ${OTHER_USABLE_OWNER} AS other_owner FROM workspaces w WHERE w.active LIMIT 1`, values: [ownerId] });
    if (!facts) return null;
    const [open] = await ex.query<ClosureRow>({ text: `SELECT reference, status, closes_at::text AS closes_at, NULL::text AS deletion
      FROM workspace_closures WHERE status = 'scheduled' LIMIT 1`, values: [] });
    // Active people who could take over: activated, not already an Owner, not leaving NEVORA themselves.
    const candidates = await ex.query<ClosureCandidate>({ text: `SELECT e.id, e.first_name AS "firstName", e.last_name AS "lastName", e.role,
        GREATEST(e.updated_at, e.contact_updated_at)::text AS version
      FROM employees e JOIN employee_credentials c ON c.employee_id = e.id AND NOT c.must_change_password
      WHERE e.active AND e.role <> 'OWNER' AND e.id <> $1
        AND NOT EXISTS (SELECT 1 FROM account_deletion_requests r WHERE r.employee_id = e.id AND r.status IN ('received', 'processing'))
      ORDER BY e.first_name, e.last_name, e.id LIMIT 200`, values: [ownerId] });
    // Billing is read fresh; when commerce can't answer, the screen can still offer a transfer.
    const billing = await d.readBilling().catch(() => null);
    return { onlyOwner: !facts.other_owner, company: facts.company, billing, closure: open ? toClosure(open) : null, candidates };
  } catch (error) {
    if (schemaMissing(error)) return null;
    throw error;
  }
}

/** The statements that close the company for a closure already marked `closed`. Shared by "now" and the scheduled
 * close; each one is a no-op unless that closure is closed, and repeating them changes nothing more. */
function finalStatements(closureId: string): SqlStatement[] {
  const closed = `EXISTS (SELECT 1 FROM workspace_closures WHERE id = $1 AND status = 'closed')`;
  return [
    // Revokes every calendar feed through calendar_workspace_loss; sign-in and Clocker read it.
    { text: `UPDATE workspaces SET active = false, updated_at = clock_timestamp() WHERE active AND ${closed}`, values: [closureId] },
    { text: `INSERT INTO workspace_closure_notices (closure_id, employee_id)
        SELECT c.id, e.id FROM workspace_closures c JOIN employees e ON e.active AND e.id IS DISTINCT FROM c.requested_by
        WHERE c.id = $1 AND c.status = 'closed' ON CONFLICT DO NOTHING`, values: [closureId] },
    // Fences a sign-in that verified its password before this commit (session issuance compares updated_at).
    { text: `UPDATE employees SET updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond') WHERE ${closed}`, values: [closureId] },
    { text: `DELETE FROM employee_sessions WHERE ${closed}`, values: [closureId] },
    // The Owner's own account follows the existing deletion runbook. Its trigger also revokes their passkeys.
    { text: `INSERT INTO account_deletion_requests (id, reference, employee_id, workspace_id, channel, policy_version, status, verified_at, confirmed_at)
        SELECT $2, $3, e.id, c.workspace_id, c.channel, c.policy_version, 'received', clock_timestamp(), clock_timestamp()
          FROM workspace_closures c JOIN employees e ON e.id = c.requested_by AND e.active
         WHERE c.id = $1 AND c.status = 'closed'
        ON CONFLICT (employee_id) WHERE status IN ('received', 'processing') DO NOTHING`, values: [closureId, randomUUID(), newDeletionReference()] },
  ];
}

const readByOperation = (operationId: string, ownerId: string): SqlStatement => ({
  text: `SELECT c.reference, c.status, c.closes_at::text AS closes_at,
      (SELECT r.reference FROM account_deletion_requests r WHERE r.employee_id = $2 AND r.status IN ('received', 'processing') LIMIT 1) AS deletion
    FROM workspace_closures c WHERE c.operation_id = $1`, values: [operationId, ownerId] });

function outcomeOf(row: ClosureRow | undefined): RequestResult | null {
  if (!row) return null;
  if (row.status === 'closed') return { outcome: 'closed', closure: toClosure(row), deletionReference: row.deletion };
  if (row.status === 'scheduled') return { outcome: 'scheduled', closure: toClosure(row) };
  return { outcome: 'refused', reason: 'already_scheduled' };
}

/** Close now, or at the end of the paid period. Retrying with the same operation returns the same closure. */
export async function requestClosure(input: {
  ownerId: string; sessionTokenHash: string; password: string; mode: ClosureMode; operationId: string; channel: 'ios' | 'web'; policyVersion: string;
}, overrides?: Partial<ClosureDeps>): Promise<RequestResult> {
  const d = deps(overrides), ex = d.executor();
  let credential: { password_hash: string; password_updated_at: string } | undefined;
  try {
    const replay = outcomeOf((await ex.query<ClosureRow>(readByOperation(input.operationId, input.ownerId)))[0]);
    if (replay) return replay;
    [credential] = await ex.query<{ password_hash: string; password_updated_at: string }>({ text: `SELECT c.password_hash, c.password_updated_at::text AS password_updated_at
      FROM employee_credentials c JOIN employees e ON e.id = c.employee_id WHERE c.employee_id = $1 AND e.active AND e.role = 'OWNER' LIMIT 1`, values: [input.ownerId] });
  } catch (error) {
    if (schemaMissing(error)) return { outcome: 'unavailable' };
    throw error;
  }
  if (!credential || !(await verifyPassword(input.password, credential.password_hash))) return { outcome: 'wrong_password' };

  // Quick refusals before billing changes anything. The transaction checks them again under locks.
  const [state] = await ex.query<{ other_owner: boolean; open: string | null }>({
    text: `SELECT ${OTHER_USABLE_OWNER} AS other_owner, (SELECT status FROM workspace_closures WHERE status IN ('scheduled', 'closed') LIMIT 1) AS open`,
    values: [input.ownerId] });
  if (state?.other_owner) return { outcome: 'refused', reason: 'other_owners' };
  if (state?.open) return { outcome: 'refused', reason: 'already_scheduled' };

  let billing: ClosureBilling;
  try { billing = await d.readBilling(); } catch { return { outcome: 'billing_unavailable' }; }
  if (input.mode === 'period_end' && !billing.periodEnd) return { outcome: 'refused', reason: 'no_period' };
  // A paying company must hear back from billing first. A trial or a company without billing has nothing that renews,
  // so it can close even while commerce is unreachable; the call is still made in case a subscription exists.
  const stopBilling = d.changeBilling(input.operationId, input.mode);
  if (billing.source === 'stripe') { try { await stopBilling; } catch { return { outcome: 'billing_unavailable' }; } }
  else await stopBilling.catch(() => undefined);
  const resume = () => billing.source === 'stripe' && input.mode === 'period_end' ? d.changeBilling(input.operationId, 'resume').catch(() => undefined) : undefined;

  const closureId = randomUUID();
  const statements: SqlStatement[] = [
    // The same lock order as deletion and sign-in: lifecycle rows, then the credential, then the session.
    { text: `SELECT id FROM employees WHERE id = $1 OR (active AND role = 'OWNER') ORDER BY id FOR UPDATE`, values: [input.ownerId] },
    { text: `SELECT employee_id FROM employee_credentials WHERE employee_id = $1 FOR SHARE`, values: [input.ownerId] },
    { text: `SELECT token_hash FROM employee_sessions WHERE employee_id = $1 AND token_hash = $2 FOR UPDATE`, values: [input.ownerId, input.sessionTokenHash] },
    { text: `SELECT (CASE WHEN EXISTS (
        SELECT 1 FROM employees e JOIN employee_credentials c ON c.employee_id = e.id
         WHERE e.id = $1 AND e.active AND e.role = 'OWNER' AND c.password_hash = $3 AND c.password_updated_at::text = $4
           AND EXISTS (SELECT 1 FROM employee_sessions s WHERE s.employee_id = e.id AND s.token_hash = $2 AND s.expires_at > clock_timestamp())
      ) THEN '1' ELSE 'closure_authority_changed' END)::integer`,
      values: [input.ownerId, input.sessionTokenHash, credential.password_hash, credential.password_updated_at] },
    { text: `SELECT (CASE WHEN NOT ${OTHER_USABLE_OWNER} THEN '1' ELSE 'closure_other_owners' END)::integer`, values: [input.ownerId] },
    { text: `INSERT INTO workspace_closures (id, operation_id, reference, workspace_id, requested_by, channel, policy_version, mode, billing, status, closes_at, closed_at)
        SELECT $1, $2, $3, w.id, $4, $5, $6, $7, $8,
               CASE WHEN $7 = 'now' THEN 'closed' ELSE 'scheduled' END,
               CASE WHEN $7 = 'now' THEN clock_timestamp() ELSE $9::timestamptz END,
               CASE WHEN $7 = 'now' THEN clock_timestamp() END
          FROM workspaces w WHERE w.active AND ($7 = 'now' OR $9::timestamptz > clock_timestamp())
        ON CONFLICT DO NOTHING`,
      values: [closureId, input.operationId, newClosureReference(), input.ownerId, input.channel, input.policyVersion, input.mode, billing.source, billing.periodEnd] },
    ...finalStatements(closureId),
    readByOperation(input.operationId, input.ownerId),
  ];
  try {
    const results = await ex.transaction(statements);
    const outcome = outcomeOf((results.at(-1) as ClosureRow[] | undefined)?.[0]);
    if (outcome) return outcome;
    // Another closure won the race (the unique index), or the period ended meanwhile.
    await resume();
    return { outcome: 'refused', reason: 'already_scheduled' };
  } catch (error) {
    if (raised(error, 'closure_other_owners')) {
      await resume();
      return { outcome: 'refused', reason: 'other_owners' };
    }
    if (rejectedByDatabase(error)) return { outcome: 'unavailable' };
    // The reply may have been lost after COMMIT. Ask before saying anything.
    const saved = await ex.query<ClosureRow>(readByOperation(input.operationId, input.ownerId)).then(rows => outcomeOf(rows[0])).catch(() => null);
    return saved ?? { outcome: 'unknown' };
  }
}

/** Undo a scheduled closure before its date: renewal comes back on first, then the closure is cancelled. */
export async function cancelClosure(input: { ownerId: string; operationId: string }, overrides?: Partial<ClosureDeps>): Promise<CancelResult> {
  const d = deps(overrides), ex = d.executor();
  let open: { id: string; due: boolean; billing: string } | undefined;
  try {
    const [done] = await ex.query<{ status: string }>({ text: `SELECT status FROM workspace_closures WHERE cancel_operation_id = $1`, values: [input.operationId] });
    if (done) return { outcome: 'cancelled' };
    [open] = await ex.query<{ id: string; due: boolean; billing: string }>({ text: `SELECT id, closes_at <= clock_timestamp() AS due, billing
      FROM workspace_closures WHERE status = 'scheduled' LIMIT 1`, values: [] });
  } catch (error) {
    if (schemaMissing(error)) return { outcome: 'unavailable' };
    throw error;
  }
  if (!open) return { outcome: 'refused', reason: 'not_scheduled' };
  if (open.due) return { outcome: 'refused', reason: 'too_late' };
  // Only a paid plan was set to stop; a trial has nothing to turn back on.
  if (open.billing === 'stripe') { try { await d.changeBilling(input.operationId, 'resume'); } catch { return { outcome: 'billing_unavailable' }; } }
  try {
    const [row] = await ex.query<{ id: string }>({ text: `UPDATE workspace_closures
        SET status = 'cancelled', cancelled_at = clock_timestamp(), cancel_operation_id = $2, updated_at = clock_timestamp()
      WHERE id = $1 AND status = 'scheduled' AND closes_at > clock_timestamp()
        AND EXISTS (SELECT 1 FROM employees WHERE id = $3 AND active AND role = 'OWNER')
      RETURNING id`, values: [open.id, input.operationId, input.ownerId] });
    // Too late after all: the date passed while billing answered. The scheduled close stops billing again.
    return row ? { outcome: 'cancelled' } : { outcome: 'refused', reason: 'too_late' };
  } catch (error) {
    if (rejectedByDatabase(error)) return { outcome: 'unavailable' };
    const [saved] = await ex.query<{ status: string }>({ text: `SELECT status FROM workspace_closures WHERE cancel_operation_id = $1`, values: [input.operationId] }).catch(() => []);
    return saved ? { outcome: 'cancelled' } : { outcome: 'unknown' };
  }
}

/** Closes every scheduled closure whose date has come. Run by the worker route, and before the app's `me` reads so a
 * late worker never keeps the company open past its date. Billing was already set to stop at the period end; it is
 * asked to stop now as well, which is a no-op when the subscription already ended. Returns how many it closed. */
export async function finalizeDueClosures(overrides?: Partial<ClosureDeps>): Promise<number> {
  const d = deps(overrides), ex = d.executor();
  let due: { id: string; operation_id: string; billing: string }[];
  try {
    due = await ex.query({ text: `SELECT id, operation_id::text AS operation_id, billing FROM workspace_closures
      WHERE status = 'scheduled' AND closes_at <= clock_timestamp() ORDER BY closes_at LIMIT 5`, values: [] });
  } catch (error) {
    if (schemaMissing(error)) return 0;
    throw error;
  }
  let closed = 0;
  for (const closure of due) {
    await ex.transaction([
      { text: `UPDATE workspace_closures SET status = 'closed', closed_at = clock_timestamp(), updated_at = clock_timestamp()
          WHERE id = $1 AND status = 'scheduled' AND closes_at <= clock_timestamp()`, values: [closure.id] },
      ...finalStatements(closure.id),
    ]);
    closed += 1;
    if (closure.billing === 'stripe') await d.changeBilling(closure.operation_id, 'now').catch(() => undefined);
  }
  return closed;
}

/** Make an active, activated person Owner with the web's own profile command, after the Owner's password again.
 * Returns the person's current profile for the caller to save, or why it can't. */
export async function checkOwnerTransfer(input: { ownerId: string; employeeId: string; password: string }, executor: SqlExecutor = neonNotificationExecutor()):
  Promise<'ok' | 'wrong_password' | 'not_eligible'> {
  const [credential] = await executor.query<{ password_hash: string }>({ text: `SELECT c.password_hash FROM employee_credentials c JOIN employees e ON e.id = c.employee_id
    WHERE c.employee_id = $1 AND e.active AND e.role = 'OWNER' LIMIT 1`, values: [input.ownerId] });
  if (!credential || !(await verifyPassword(input.password, credential.password_hash))) return 'wrong_password';
  const [eligible] = await executor.query<{ ok: boolean }>({ text: `SELECT EXISTS (
      SELECT 1 FROM employees e JOIN employee_credentials c ON c.employee_id = e.id AND NOT c.must_change_password
       WHERE e.id = $1 AND e.active AND e.role <> 'OWNER'
         AND NOT EXISTS (SELECT 1 FROM account_deletion_requests r WHERE r.employee_id = e.id AND r.status IN ('received', 'processing'))) AS ok`,
    values: [input.employeeId] });
  return eligible?.ok ? 'ok' : 'not_eligible';
}
