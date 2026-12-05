/**
 * Which native API requests stay open when a company's workspace is paused (trial ended, payment failed) or its
 * billing status can't be read, and how the rest are refused. Presentation and routing only: every route keeps its own
 * session, role and rate-limit checks.
 */
export const NATIVE_PREFIX = '/api/mobile/v1/';

const SEGMENT = '[A-Za-z0-9_-]+';
const rule = (method: 'GET' | 'POST', path: string) => ({ method, pattern: new RegExp(`^${NATIVE_PREFIX}${path}$`) });

/** Public routes that never depend on a company's billing: signing in and out, password recovery, accepting an
 * invitation, the policy pages,
 * company discovery, signup, and the signed-out deletion check. */
const PUBLIC = [
  rule('POST', 'auth/sign-in'), rule('POST', 'auth/sign-out'), rule('POST', 'auth/recovery'), rule('POST', 'auth/reset'), rule('POST', 'auth/activation'),
  rule('GET', `legal/${SEGMENT}`), rule('POST', 'workspaces/resolve'), rule('POST', 'account/deletion/check'),
  rule('GET', 'signup'), rule('GET', 'signup/current'), rule('POST', `signup/${SEGMENT}`), rule('GET', `signup/operations/${SEGMENT}`),
];

/** Signed-in routes a person still needs while the workspace is paused: who they are and the company's access state,
 * account deletion, contact details and password, recorded hours (as the web keeps timecard reads), and the Owner's
 * billing step. */
const RECOVERY = [
  rule('GET', 'session'), rule('GET', 'employee/me'), rule('GET', 'owner/me'),
  rule('GET', 'account/deletion'), rule('POST', 'account/deletion'), rule('POST', 'account/workspace-closure'),
  rule('POST', 'account/contact'), rule('POST', 'account/password'),
  rule('GET', 'employee/hours'), rule('GET', `employee/hours/weeks/${SEGMENT}`),
  rule('GET', 'owner/billing'), rule('POST', `owner/billing/${SEGMENT}`),
];

const matches = (list: typeof PUBLIC, path: string, method: string) =>
  list.some(r => r.method === method && r.pattern.test(path));

export function isNativePath(path: string): boolean {
  return path.startsWith(NATIVE_PREFIX);
}

/** Native routes the proxy passes through before any company or billing lookup. */
export function nativePublicRequest(path: string, method: string): boolean {
  return matches(PUBLIC, path, method);
}

/** Native routes the billing gate admits for a paused workspace. */
export function nativeCommerceExempt(path: string, method: string): boolean {
  return matches(PUBLIC, path, method) || matches(RECOVERY, path, method);
}

/** The company's access as the app sees it. `paused` covers every non-operational state. */
export type NativeAccessReason = 'trial_ended' | 'payment_failed' | 'subscription_canceled' | 'payment_required' | 'employee_limit_exceeded' | 'setup_required' | 'other';
export type NativeAccess =
  | { state: 'trial'; trialEndsAt: string | null }
  | { state: 'paid' | 'grace'; trialEndsAt: string | null }
  | { state: 'paused'; reason: NativeAccessReason; trialEndsAt: string | null }
  | { state: 'unknown' };

const REASONS: readonly NativeAccessReason[] = ['trial_ended', 'payment_failed', 'subscription_canceled', 'payment_required', 'employee_limit_exceeded'];

/** Project the commerce authority to the app's named fields; nothing else from the billing service reaches the phone. */
export function projectNativeAccess(authority: { operational: boolean; state: string; reason?: unknown; trialEndsAt?: unknown } | null): NativeAccess {
  if (!authority) return { state: 'unknown' };
  const trialEndsAt = typeof authority.trialEndsAt === 'string' && Number.isFinite(Date.parse(authority.trialEndsAt)) ? new Date(authority.trialEndsAt).toISOString() : null;
  if (authority.operational) {
    if (authority.state === 'trial') return { state: 'trial', trialEndsAt };
    if (authority.state === 'paid' || authority.state === 'grace') return { state: authority.state, trialEndsAt };
    return { state: 'paid', trialEndsAt };
  }
  const reason = typeof authority.reason === 'string' && (REASONS as readonly string[]).includes(authority.reason)
    ? authority.reason as NativeAccessReason
    : authority.reason === 'setup_required' || authority.reason === 'setup_pending' ? 'setup_required' : 'other';
  return { state: 'paused', reason, trialEndsAt };
}

/** The native refusal for a paused workspace (402) or unreadable billing (503), in the native `{apiVersion, state}`
 * shape, so the app can show the trial-ended or billing-unavailable screen instead of a generic error. */
export function nativeCommerceDenial(code: 'subscription_required' | 'billing_status_unavailable', authority?: { operational: boolean; state: string; reason?: unknown; trialEndsAt?: unknown }): Response {
  const headers = { 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  if (code === 'billing_status_unavailable') return Response.json({ apiVersion: 1, state: 'billing_unavailable' }, { status: 503, headers });
  const access = projectNativeAccess(authority ?? { operational: false, state: 'restricted' });
  return Response.json({ apiVersion: 1, state: 'workspace_paused', access }, { status: 402, headers });
}
