import 'server-only';
import {calendarAuthority, getEmployeeCalendarSubscription, manageEmployeeCalendarSubscription} from '@/lib/calendar/service.server';
import type {SqlExecutor} from '@/lib/notifications/types';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
import {calendarCommandBody, calendarResultReply, calendarStatusReply} from './calendar';
import type {NativeReply} from './profile';

/** The Employee's private calendar link from the iPhone app (Phase 2, Dec 7, 2026), over the web's own calendar service:
 * the same token, scope, one-time display, rotation and revocation as Profile → Add shifts to your calendar. The
 * service keeps every role, session, location and generation rule. `executor` is for the integration tests. */

export async function readNativeCalendar(proof: SessionMutationProof, executor?: SqlExecutor): Promise<NativeReply> {
  return calendarStatusReply(await getEmployeeCalendarSubscription(proof, executor));
}

/** body: {kind, operationId, expectedGeneration}. One operationId covers a tap and its retries. */
export async function manageNativeCalendar(proof: SessionMutationProof, body: unknown, executor?: SqlExecutor): Promise<NativeReply> {
  const command = calendarCommandBody(body, calendarAuthority(proof));
  if (!command) return {status: 400, body: {state: 'invalid'}};
  return calendarResultReply(await manageEmployeeCalendarSubscription(proof, command, executor));
}
