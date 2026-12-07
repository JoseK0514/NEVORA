import type {CalendarCommand, CalendarManagementResult, CalendarSubscriptionStatus} from '@/lib/calendar/types';
import type {NativeReply} from './profile';

/** Native replies for the Employee's private calendar link (Phase 2, Dec 7, 2026). The link is the web's own calendar
 * subscription (src/lib/calendar): one capability per person, scoped to their own published shifts and work locations,
 * revocable at any time, rotated by "Get a new link", and shown once. Pure, so the mapping is tested on its own; the
 * routes add apiVersion. As elsewhere in the native API, a refusal is never 401: only an ended session answers 401. */

const reply = (status: number, body: Record<string, unknown>): NativeReply => ({status, body});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The one-time feed path the service builds; anything else is never passed on. */
const FEED_PATH = /^\/api\/calendar\/[A-Za-z0-9_.-]{20,4100}\/schedule\.ics$/;

/** GET: whether the person has a link (on), had one (off) or never had one (none). The generation is what the next
 * command is checked against, so a change made on the web in between is never overwritten. The link itself is never
 * readable again after it was shown. */
export function calendarStatusReply(status: CalendarSubscriptionStatus): NativeReply {
  if ('reason' in status) return status.state === 'unauthorized' ? reply(403, {state: 'denied'}) : reply(503, {state: 'unavailable'});
  return reply(200, {
    state: 'ready',
    link: status.state === 'active' ? 'on' : status.state === 'revoked' ? 'off' : 'none',
    generation: status.generation,
    issuedAt: status.issuedAt,
    canIssue: status.canIssue,
  });
}

const KINDS = {issue: 'ISSUE', rotate: 'ROTATE', revoke: 'REVOKE'} as const;

/** body: {kind: issue | rotate | revoke, operationId, expectedGeneration}. The session binding (the web's authority
 * header) is the bearer's own and is added by the server, never taken from the app. */
export function calendarCommandBody(body: unknown, authority: string): CalendarCommand | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const v = body as Record<string, unknown>;
  if (Object.keys(v).sort().join(',') !== 'expectedGeneration,kind,operationId') return null;
  if (typeof v.kind !== 'string' || !Object.hasOwn(KINDS, v.kind)) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (v.expectedGeneration !== null && (typeof v.expectedGeneration !== 'string' || !UUID.test(v.expectedGeneration))) return null;
  return {kind: KINDS[v.kind as keyof typeof KINDS], operationId: v.operationId.toLowerCase(), authority,
    expectedGeneration: v.expectedGeneration === null ? null : (v.expectedGeneration as string).toLowerCase()};
}

/** POST: created carries the feed's path once (the app joins it to the company origin it already talks to); a retried
 * operation that already went through answers shown_before, because the link is never stored readable. */
export function calendarResultReply(result: CalendarManagementResult): NativeReply {
  switch (result.status) {
    case 'created':
      if (!FEED_PATH.test(result.url)) return reply(503, {state: 'unavailable'});
      return reply(200, {state: 'created', path: result.url, generation: result.generation});
    case 'active_url_unavailable':
      return reply(200, {state: 'shown_before', generation: result.generation});
    case 'revoked':
      return reply(200, {state: 'off', generation: result.generation});
    case 'conflict':
      return reply(409, {state: 'changed'});
    case 'blocked':
      return result.reason === 'no_locations' ? reply(422, {state: 'no_locations'})
        : result.reason === 'no_link' ? reply(409, {state: 'changed'}) : reply(403, {state: 'denied'});
    case 'outcome_unknown':
      return reply(503, {state: 'unknown'});
    default:
      return reply(503, {state: 'unavailable'});
  }
}
