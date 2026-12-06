import 'server-only';
import { validatedMailTransport } from '@/lib/auth/mail-transport.server';
import { workspaceClosedEmail, type AccountEmail } from '@/lib/auth/account-email-copy';
import { localRequest } from '@/lib/dev/local-only';
import { SUPPORT_EMAIL } from '@/lib/legal/policies';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';
// Erased in production; avoid top-level await in CLI imports.
const developmentCapture: typeof import('../dev/capture-gate.cjs') | null = process.env.NODE_ENV !== 'production' ? require('../dev/capture-gate.cjs') : null;

/**
 * The one email each employee gets after their company closed (docs/native/company-closure-contract.md). Email only:
 * closing ended every session, so push can't reach anyone. Each notice is leased before it is sent, so two workers
 * never send the same one; a failure waits longer each time and stops after five attempts.
 */
export const NOTICE_MAX_ATTEMPTS = 5;
export const NOTICE_BATCH = 20;
const LEASE = "interval '2 minutes'";

type Sender = { origin: string; send: (email: string, message: AccountEmail) => Promise<void> };

/** Same channel choice as the contact-email confirmation: local capture when it is requested, never falling through
 * to live mail; otherwise the configured SMTP transport. null: this company can't send account email. */
export function closureNoticeSender(env: Record<string, string | undefined> = process.env, requestHeaders?: Pick<Headers, 'get'>): Sender | null {
  if (process.env.NODE_ENV !== 'production' && developmentCapture) {
    const directory = developmentCapture.captureDirectory(env);
    if (directory === null) return null;
    if (directory !== undefined) {
      if (!requestHeaders || !localRequest(requestHeaders)) return null;
      const capturedEnv = { ...env };
      return { origin: new URL(env.FUEL_PORTAL_ORIGIN!).origin, async send(email, message) {
        const captured = (await import('../dev/capture.server')).devAccountEmailCapture(capturedEnv, requestHeaders);
        if (!captured) throw Error('Local account email capture is unavailable');
        await captured.send(email, message);
      } };
    }
  }
  const mail = validatedMailTransport(env);
  if (!mail) return null;
  return { origin: mail.origin, async send(email, message) { await mail.sendRegistered(email, message.subject, message.text, message.html); } };
}

type Claimed = { closure_id: string; employee_id: string; attempts: number; email: string | null; first_name: string | null; company: string | null; time_zone: string | null };

/** Backoff after a failed attempt: 1, 4, 16, 64 minutes. */
export const retryDelayMinutes = (attempts: number) => 4 ** Math.max(0, attempts - 1);

/** Sends the notices that are due. Returns how many were sent, skipped (no address) and failed for good. A company
 * that can't send account email leaves its notices waiting; nothing is lost. */
export async function sendClosureNotices(sender: Sender | null, executor: SqlExecutor = neonNotificationExecutor()): Promise<{ sent: number; skipped: number; failed: number }> {
  const totals = { sent: 0, skipped: 0, failed: 0 };
  if (!sender) return totals;
  let claimed: Claimed[];
  try {
    claimed = await executor.query({ text: `
      WITH due AS (
        SELECT n.closure_id, n.employee_id FROM workspace_closure_notices n
        WHERE n.state = 'pending' AND n.next_attempt_at <= now() AND n.attempts < $1
          AND (n.lease_until IS NULL OR n.lease_until < now())
        ORDER BY n.next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED),
      leased AS (
        UPDATE workspace_closure_notices n SET attempts = n.attempts + 1, lease_until = now() + ${LEASE}
        FROM due WHERE n.closure_id = due.closure_id AND n.employee_id = due.employee_id
        RETURNING n.closure_id, n.employee_id, n.attempts)
      SELECT l.closure_id, l.employee_id, l.attempts,
        COALESCE(NULLIF(btrim(e.contact_email), ''), NULLIF(btrim(e.email), '')) AS email,
        e.first_name, w.name AS company, w.time_zone
      FROM leased l JOIN employees e ON e.id = l.employee_id
      JOIN workspace_closures c ON c.id = l.closure_id JOIN workspaces w ON w.id = c.workspace_id`,
      values: [NOTICE_MAX_ATTEMPTS, NOTICE_BATCH] }) as Claimed[];
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && String((error as { code: unknown }).code) === '42P01') return totals;
    throw error;
  }
  for (const notice of claimed) {
    const key = [notice.closure_id, notice.employee_id];
    if (!notice.email || !notice.company) {
      await executor.query({ text: `UPDATE workspace_closure_notices SET state = 'skipped', finished_at = now(), lease_until = NULL
        WHERE closure_id = $1 AND employee_id = $2 AND state = 'pending'`, values: key });
      totals.skipped++;
      continue;
    }
    try {
      await sender.send(notice.email, workspaceClosedEmail(sender.origin, {
        companyName: notice.company, firstName: notice.first_name, timeZone: notice.time_zone ?? undefined, supportEmail: SUPPORT_EMAIL }));
      await executor.query({ text: `UPDATE workspace_closure_notices SET state = 'sent', finished_at = now(), lease_until = NULL
        WHERE closure_id = $1 AND employee_id = $2 AND state = 'pending'`, values: key });
      totals.sent++;
    } catch {
      const final = notice.attempts >= NOTICE_MAX_ATTEMPTS;
      await executor.query({ text: final
        ? `UPDATE workspace_closure_notices SET state = 'failed', finished_at = now(), lease_until = NULL
           WHERE closure_id = $1 AND employee_id = $2 AND state = 'pending'`
        : `UPDATE workspace_closure_notices SET lease_until = NULL, next_attempt_at = now() + make_interval(mins => $3)
           WHERE closure_id = $1 AND employee_id = $2 AND state = 'pending'`,
        values: final ? key : [...key, retryDelayMinutes(notice.attempts)] }).catch(() => undefined);
      if (final) totals.failed++;
    }
  }
  return totals;
}
