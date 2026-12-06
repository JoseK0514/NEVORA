import 'server-only';
import { createHash } from 'node:crypto';
import { checkPasswordSignIn } from '@/lib/auth/password-sign-in.server';
import { issueInitialPasswordReplacement } from '@/lib/auth/recovery.server';
import { prepareSession } from '@/lib/auth/session-issuance';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { nativeApiRole } from '@/lib/native-api/roles';
import { privateWorkspaceToken, publicWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';
import type { UserRole } from '@/lib/domain';
import type { SqlExecutor } from '@/lib/notifications/types';

export type NativeSignIn =
  | { state: 'signed_in'; token: string; expiresAt: string; employee: { id: string; firstName: string; lastName: string; role: UserRole } }
  | { state: 'password_setup_required'; replacementProof: string | null }
  | { state: 'invalid' | 'busy' | 'deleting' | 'workspace_closed' | 'role_unsupported' };

type Deps = {
  check: typeof checkPasswordSignIn; executor: () => SqlExecutor; seal: (token: string, expiresAt: number) => Promise<string>;
  replacement: typeof issueInitialPasswordReplacement; sealRecovery: (proof: string, expiresAt: number) => Promise<string>;
};
const defaults: Deps = {
  check: checkPasswordSignIn, executor: neonNotificationExecutor, replacement: issueInitialPasswordReplacement,
  sealRecovery: (proof, expiresAt) => publicWorkspaceToken('RECOVERY', proof, expiresAt),
  // The raw token in a single-company deployment; sealed to this request's company in isolated hosting.
  seal: (token, expiresAt) => publicWorkspaceToken('SESSION', token, expiresAt),
};

/**
 * Password sign-in for the native app. Uses the web's password check, then issues a session row through the same
 * guarded transaction as the web cookie, and returns the opaque token for the app's Keychain instead of a cookie.
 * No session is created for an account that must replace its temporary password: like the web form (app/login/actions.ts),
 * the right temporary password earns a one-time replacement code, which the app spends on /auth/reset to set the
 * person's own password, then signs in. No session is created for a role the app doesn't serve.
 */
export async function nativeSignIn(employeeId: string, password: string, forwardedFor: string | null, overrides: Partial<Deps> = {}): Promise<NativeSignIn> {
  const deps: Deps = { ...defaults, ...overrides };
  const check = await deps.check(employeeId, password, forwardedFor);
  if (check.state === 'invalid' || check.state === 'busy' || check.state === 'deleting') return { state: check.state };
  if (check.state === 'closed') return { state: 'workspace_closed' };
  if (check.state === 'replace') {
    if (!nativeApiRole(check.employee.role)) return { state: 'role_unsupported' };
    const replacement = await deps.replacement(check.employee.id, check.employee);
    return { state: 'password_setup_required',
      replacementProof: replacement.state === 'issued' ? await deps.sealRecovery(replacement.proof, Date.parse(replacement.expiresAt)) : null };
  }
  const employee = check.employee;
  if (!nativeApiRole(employee.role)) return { state: 'role_unsupported' };
  const prepared = prepareSession(employee.id, employee);
  try {
    await deps.executor().transaction([...prepared.guards, prepared.insert]);
  } catch (error) {
    if (error instanceof Error && error.message.includes('session_login_changed')) return { state: 'invalid' };
    if (error instanceof Error && error.message.includes('session_workspace_closed')) return { state: 'workspace_closed' };
    throw error;
  }
  return {
    state: 'signed_in', token: await deps.seal(prepared.token, prepared.expiresAt.getTime()), expiresAt: prepared.expiresAt.toISOString(),
    employee: { id: employee.id, firstName: employee.first_name, lastName: employee.last_name, role: employee.role },
  };
}

/** Ends exactly the presented session. Idempotent: an already-ended token is not an error. */
export async function nativeSignOut(presented: string, executor: SqlExecutor = neonNotificationExecutor()): Promise<void> {
  const token = await privateWorkspaceToken('SESSION', presented);
  if (!token) return;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await executor.query({ text: 'DELETE FROM employee_sessions WHERE token_hash = $1', values: [tokenHash] });
}
