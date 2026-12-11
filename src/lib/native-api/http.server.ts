import 'server-only';
import { readSessionForBearer } from '@/lib/auth/session';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { nativeApiRole, type NativeApiRole } from '@/lib/native-api/roles';
import { workspaceMode } from '@/lib/workspace-routing/config.server';
import { currentWorkspaceBinding } from '@/lib/workspace-routing/context.server';
import { privateWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';
import type { SessionMutationProof } from '@/lib/shift-changes/types';

/** Version of the native Employee API contract. Bump only with a compatible client release. */
export const NATIVE_API_VERSION = 1;

const securityHeaders = {
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
} as const;

export type NativeFailure = 'invalid' | 'denied' | 'signed_out' | 'session_ended' | 'role_unsupported' | 'not_found' | 'unsupported' | 'unavailable';

export function nativeJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: securityHeaders });
}

export function nativeFailure(state: NativeFailure, status: number): Response {
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state }, status);
}

// A single-company deployment hands out the raw 43-character session token. Isolated hosting seals it to the company
// (workspace, incarnation and canonical origin), so a token from one company never opens a session at another.
const BEARER = /^Bearer ([A-Za-z0-9_-]{43}|nw1_v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{1,4000}\.[A-Za-z0-9_-]{22})$/;
const JSON_TYPE = /^application\/json(?:;\s*charset=utf-8)?$/i;

/** The session token the app keeps in its Keychain, or null when absent or malformed. */
export function bearerToken(request: Request): string | null {
  return BEARER.exec(request.headers.get('authorization') ?? '')?.[1] ?? null;
}

/**
 * Transport rules for every native route. The app sends its session only as an Authorization bearer, so:
 * - a Cookie header is refused, keeping browser (ambient) credentials and native credentials apart;
 * - any Sec-Fetch-Site header is refused, because browsers always send it and the native client never does,
 *   so a web page can't drive these routes even if a token leaked into it;
 * - paths carry every selector, so a query string is refused;
 * - writes must be JSON.
 * Both single-company and isolated (one company per host) deployments are served. In isolated mode the request's host
 * selects the company, and withNativeAccount refuses a host that isn't an active company.
 */
export function nativeBoundary(request: Request, write: boolean): Response | null {
  if (new URL(request.url).search) return nativeFailure('invalid', 400);
  if (request.headers.has('cookie') || request.headers.has('sec-fetch-site')) return nativeFailure('denied', 403);
  if (write && !JSON_TYPE.test(request.headers.get('content-type') ?? '')) return nativeFailure('invalid', 415);
  try {
    workspaceMode();
  } catch {
    return nativeFailure('unavailable', 503);
  }
  return null;
}

/** Bounded JSON body; null for oversized or malformed bodies. */
export async function readNativeJson(request: Request, limit: number): Promise<unknown | null> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > limit) return null;
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > limit) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * Resolve the bearer to the same SessionMutationProof the web pages pass to its services. Services keep every
 * permission, scheduling and mutation rule; this layer only admits the transport and the native roles. A role the app
 * doesn't serve is role_unsupported (the app signs out); an Owner on an Employee endpoint, or the reverse, is denied.
 */
export async function withNativeAccount(
  request: Request,
  write: boolean,
  roles: readonly NativeApiRole[],
  handler: (proof: SessionMutationProof) => Promise<Response>,
): Promise<Response> {
  const refused = nativeBoundary(request, write);
  if (refused) return refused;
  const presented = bearerToken(request);
  if (!presented) return nativeFailure('signed_out', 401);
  try {
    const company = await nativeCompany();
    if (company === 'not_found') return nativeFailure('not_found', 404);
    const token = await privateWorkspaceToken('SESSION', presented);
    if (!token) return nativeFailure('session_ended', 401);
    const proof = await readSessionForBearer(token);
    if (!proof) return nativeFailure('session_ended', 401);
    if (!nativeApiRole(proof.employee.role)) return nativeFailure('role_unsupported', 403);
    if (!roles.includes(proof.employee.role)) return nativeFailure('denied', 403);
    return await handler(proof);
  } catch (error) {
    // The SQL guard can't say whether the session ended or the role changed; the app re-reads its me endpoint to decide.
    return isManagementAuthorizationError(error) ? nativeFailure('denied', 403) : nativeFailure('unavailable', 503);
  }
}

/** In isolated mode, the active company this request's host belongs to; not_found for any other host. */
export async function nativeCompany(): Promise<'single' | 'bound' | 'not_found'> {
  if (workspaceMode() === 'single_company') return 'single';
  try {
    await currentWorkspaceBinding();
    return 'bound';
  } catch {
    return 'not_found';
  }
}

/** Employee endpoints. */
export function withNativeEmployee(request: Request, write: boolean, handler: (proof: SessionMutationProof) => Promise<Response>): Promise<Response> {
  return withNativeAccount(request, write, ['EMPLOYEE'], handler);
}

/** Owner endpoints. */
export function withNativeOwner(request: Request, write: boolean, handler: (proof: SessionMutationProof) => Promise<Response>): Promise<Response> {
  return withNativeAccount(request, write, ['OWNER'], handler);
}
