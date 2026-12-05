import 'server-only';
import { createHash } from 'node:crypto';
import { checkPasswordSignIn } from '@/lib/auth/password-sign-in.server';
import { prepareSession } from '@/lib/auth/session-issuance';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { nativeRoleSupported } from '@/lib/native-shell/context';
import type { UserRole } from '@/lib/domain';
import type { SqlExecutor } from '@/lib/notifications/types';

export type NativeSignIn =
  | { state: 'signed_in'; token: string; expiresAt: string; employee: { id: string; firstName: string; lastName: string; role: UserRole } }
  | { state: 'invalid' | 'busy' | 'deleting' | 'password_setup_required' | 'role_unsupported' };

type Deps = { check: typeof checkPasswordSignIn; executor: () => SqlExecutor };
const defaults: Deps = { check: checkPasswordSignIn, executor: neonNotificationExecutor };

/**
 * Password sign-in for the native app. Uses the web's password check, then issues a session row through the same
 * guarded transaction as the web cookie, and returns the opaque token for the app's Keychain instead of a cookie.
 * No session is created for an account that must replace its password (the app sends that person to the web flow)
 * or for a role the app doesn't serve.
 */
export async function nativeSignIn(employeeId: string, password: string, forwardedFor: string | null, deps: Deps = defaults): Promise<NativeSignIn> {
  const check = await deps.check(employeeId, password, forwardedFor);
  if (check.state === 'invalid' || check.state === 'busy' || check.state === 'deleting') return { state: check.state };
  if (check.state === 'replace') return { state: 'password_setup_required' };
  const employee = check.employee;
  if (!nativeRoleSupported(employee.role)) return { state: 'role_unsupported' };
  const prepared = prepareSession(employee.id, employee);
  try {
    await deps.executor().transaction([...prepared.guards, prepared.insert]);
  } catch (error) {
    if (error instanceof Error && error.message.includes('session_login_changed')) return { state: 'invalid' };
    throw error;
  }
  return {
    state: 'signed_in', token: prepared.token, expiresAt: prepared.expiresAt.toISOString(),
    employee: { id: employee.id, firstName: employee.first_name, lastName: employee.last_name, role: employee.role },
  };
}

/** Ends exactly the presented session. Idempotent: an already-ended token is not an error. */
export async function nativeSignOut(token: string, executor: SqlExecutor = neonNotificationExecutor()): Promise<void> {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await executor.query({ text: 'DELETE FROM employee_sessions WHERE token_hash = $1', values: [tokenHash] });
}
