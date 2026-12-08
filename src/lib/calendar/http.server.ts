import 'server-only';
import type {CalendarFeedRead} from './types';
import {serializeCalendar} from './ical';
import {readSessionMutationProof} from '../auth/session';
import {
  calendarAuthority,
  getEmployeeCalendarSubscription,
  manageEmployeeCalendarSubscription,
  manageEmployeeCalendarCredentials,
  revokeEmployeeCalendarSubscription,
  validCalendarCommand,
} from './service.server';
import {correctionBoundary, readCorrectionJson} from '../time-corrections/http.server';
export const calendarHeaders = {
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};
const json = (body: object, status = 200) =>
  Response.json(body, {status, headers: {...calendarHeaders, Vary: 'Cookie'}});
/** HEAD performs the same authorization/read as GET; unknown and revoked capabilities share a private generic 404. */
export function createCalendarFeedHandler(read: (token: string) => Promise<CalendarFeedRead>, authenticated=false) {
  return async (
    request: Request,
    context: {params: Promise<{token: string}>},
  ): Promise<Response> => {
    const head = request.method === 'HEAD';
    const failure = (status: number) =>
      new Response(head ? null : 'Calendar unavailable.', {
        status,
        headers: {
          ...calendarHeaders,
          'Content-Type': 'text/plain; charset=utf-8',
          ...(status === 405 ? {Allow: 'GET, HEAD'} : {}),
          ...(status === 401 ? {'WWW-Authenticate':'Basic realm="NEVORA Calendar", charset="UTF-8"'} : {}),
        },
      });
    if (!['GET', 'HEAD'].includes(request.method)) return failure(405);
    if (new URL(request.url).search) return failure(404);
    try {
      const unauthorizedStatus = authenticated ? 401 : 404;
      const token = authenticated ? authenticatedFeedToken(request.headers) : (await context.params).token;
      if (!token) return failure(unauthorizedStatus);
      const result = await read(token);
      if (result.state !== 'ready') return failure(result.state === 'unauthorized' ? unauthorizedStatus : 503);
      const body = serializeCalendar(result.events);
      return new Response(head ? null : body, {
        headers: {...calendarHeaders, 'Content-Type': 'text/calendar; charset=utf-8'},
      });
    } catch {
      return failure(503);
    }
  };
}
function authenticatedFeedToken(headers: Headers) {
  const authorization = headers.get('authorization') ?? '';
  if (authorization.length > 5600) return null;
  const bearer = /^Bearer ([A-Za-z0-9_.-]{20,4100})$/i.exec(authorization);
  if (bearer) return bearer[1];
  const basic = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization);
  if (!basic) return null;
  const bytes = Buffer.from(basic[1], 'base64');
  if (bytes.toString('base64') !== basic[1]) return null;
  return /^nevora:([A-Za-z0-9_.-]{20,4100})$/.exec(bytes.toString('utf8'))?.[1] ?? null;
}
export const employeeCalendarHandler = (request: Request) => employeeCalendarHttp(request,false);
export const employeeCalendarCredentialsHandler = (request: Request) => employeeCalendarHttp(request,true);

async function employeeCalendarHttp(request: Request, authenticated: boolean): Promise<Response> {
  const write = request.method === 'POST';
  if (!write && (authenticated || request.method !== 'GET')) return json({state: 'unavailable'}, 405);
  const boundary = correctionBoundary(request, write, 'x-nevora-calendar', 4096);
  if (boundary) return json({state: 'unavailable'}, boundary);
  try {
    const proof = await readSessionMutationProof();
    if (!proof) return json({state: 'unauthorized'}, 401);
    if (
      !['EMPLOYEE', 'LEAD'].includes(proof.employee.role) ||
      request.headers.get('x-nevora-calendar-authority') !== calendarAuthority(proof)
    )
      return json({state: 'unauthorized'}, 403);
    if (!write) {
      const result = await getEmployeeCalendarSubscription(proof);
      return json(
        result,
        result.state === 'unauthorized' ? 403 : result.state === 'unavailable' ? 503 : 200,
      );
    }
    let command;
    try {
      command = await readCorrectionJson(request, 4096);
    } catch {
      return json({status: 'blocked', reason: 'invalid_command'}, 400);
    }
    if (!validCalendarCommand(command) || authenticated && command.kind === 'REVOKE')
      return json({status: 'blocked', reason: 'invalid_command'}, 400);
    const result = authenticated ? await manageEmployeeCalendarCredentials(proof, command) : await manageEmployeeCalendarSubscription(proof, command);
    if (result.status === 'credentials_created') {
      const { path, ...receipt } = result;
      return json({...receipt, url: new URL(path, request.headers.get('origin')!).href});
    }
    // Next may expose an internal request URL behind a proxy. The POST boundary
    // has already required this exact browser Origin to match the allowed origin.
    if (result.status === 'created')
      return json({...result, url: new URL(result.url, request.headers.get('origin')!).href});
    return json(
      result,
      result.status === 'conflict'
        ? 409
        : result.status === 'blocked'
          ? 403
          : result.status === 'unavailable' || result.status === 'outcome_unknown'
            ? 503
            : 200,
    );
  } catch {
    return json(
      write
        ? {status: 'unavailable', reason: 'source_unavailable'}
        : {state: 'unavailable', reason: 'read_failed'},
      503,
    );
  }
}
export async function managerCalendarRevokeHandler(
  request: Request,
  employeeId: string,
): Promise<Response> {
  if (request.method !== 'POST') return json({status: 'blocked', reason: 'method'}, 405);
  const boundary = correctionBoundary(request, true, 'x-nevora-calendar', 4096);
  if (boundary) return json({status: 'blocked', reason: 'request_boundary'}, boundary);
  try {
    const proof = await readSessionMutationProof();
    if (!proof) return json({status: 'blocked', reason: 'access_denied'}, 401);
    if (
      !['OWNER', 'MANAGER'].includes(proof.employee.role) ||
      request.headers.get('x-nevora-calendar-authority') !== calendarAuthority(proof) ||
      !employeeId ||
      employeeId.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(employeeId)
    )
      return json({status: 'blocked', reason: 'access_denied'}, 403);
    let command;
    try {
      command = await readCorrectionJson(request, 4096);
    } catch {
      return json({status: 'blocked', reason: 'invalid_command'}, 400);
    }
    if (!validCalendarCommand(command) || command.kind !== 'REVOKE')
      return json({status: 'blocked', reason: 'invalid_command'}, 400);
    const result = await revokeEmployeeCalendarSubscription(proof, employeeId, command);
    return json(
      result,
      result.status === 'revoked'
        ? 200
        : result.status === 'conflict'
          ? 409
          : result.status === 'blocked'
            ? 403
            : 503,
    );
  } catch {
    return json({status: 'unavailable', reason: 'source_unavailable'}, 503);
  }
}
