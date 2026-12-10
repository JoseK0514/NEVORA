/**
 * Native Employee API v1: time off. The web phone view splits one planning read into Waiting and Decided on the
 * client; this projection does the same split on the server from a single read, so the app's two tabs switch without
 * another request (iPhone finding: the Waiting and Decided tabs were slow). Pure; covered by time-off.test.ts.
 */
import type { EmployeePlanningSnapshot, PlanningResult } from '@/lib/employee-planning';
import { employeeLeaveDecisionAt, employeeLeaveStatus, newestLeaveDecisionFirst } from '@/lib/employee-leave-status';
import { isoInstant } from './projections';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type NativeTimeOffRequest = {
  id: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null; note: string | null;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED' | 'WITHDRAWN'; requestedAt: string; decidedAt: string | null;
  decidedBy: string | null; declineNote: string | null; paidTimeOff: { label: string | null; minutes: number } | null; canWithdraw: boolean; ownChange?: true;
};

export type NativeTimeOff =
  | { state: 'ready'; enabled: boolean; timeZone: string; waiting: NativeTimeOffRequest[]; decided: NativeTimeOffRequest[] }
  | { state: 'unavailable' };

export function projectTimeOff(read: EmployeePlanningSnapshot): NativeTimeOff {
  if (read.state !== 'ready' || read.view !== 'timeoff') return { state: 'unavailable' };
  return projectTimeOffRows(read.data.requests, read.timeZone, read.enabled);
}

export function projectTimeOffRows(rows: Extract<EmployeePlanningSnapshot, { view: 'timeoff' }>['data']['requests'], timeZone: string, enabled = true, allowWithdrawal = true): NativeTimeOff {
  const one = (r: (typeof rows)[number]): NativeTimeOffRequest => {
    const status = employeeLeaveStatus(r) as NativeTimeOffRequest['status'];
    return {
      id: r.id, startDate: r.startDate, endDate: r.endDate, startTime: r.startTime?.slice(0, 5) ?? null, endTime: r.endTime?.slice(0, 5) ?? null,
      note: r.note, status, requestedAt: isoInstant(r.createdAt), decidedAt: isoInstant(employeeLeaveDecisionAt(r)),
      decidedBy: status === 'CANCELLED' ? r.cancelledByName ?? r.reviewer : status === 'WITHDRAWN' ? null : r.reviewer,
      declineNote: r.declineNote ?? null,
      paidTimeOff: r.ptoPolicyId && typeof r.ptoMinutes === 'number' ? { label: r.ptoPolicyLabel ?? null, minutes: r.ptoMinutes } : null,
      canWithdraw: allowWithdrawal && r.status === 'PENDING' && V4.test(r.id),
      ...(r.ownChange ? { ownChange: true as const } : {}),
    };
  };
  return {
    state: 'ready', enabled, timeZone,
    waiting: rows.filter(r => r.status === 'PENDING').sort((a, b) => a.startDate.localeCompare(b.startDate)).map(one),
    decided: rows.filter(r => r.status !== 'PENDING').sort(newestLeaveDecisionFirst).map(one),
  };
}

/** Planning outcomes in the shared native command vocabulary (see commands.server.ts). */
export function planningOutcome(result: PlanningResult): { status: number; body: Record<string, unknown> } {
  switch (result.state) {
    case 'complete': return { status: 200, body: { state: 'done', id: result.requestId } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    case 'unknown': return { status: 202, body: { state: 'unknown' } };
    case 'missing': return { status: 202, body: { state: 'unknown' } };
    case 'invalid': return { status: 400, body: { state: 'invalid' } };
    default: return { status: 422, body: { state: 'refused', reason: result.state } };
  }
}
