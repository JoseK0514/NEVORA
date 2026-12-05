import { randomUUID } from 'node:crypto';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listPendingCallouts } from '@/lib/data/callouts';
import { listManagerPendingExchanges } from '@/lib/data/exchanges';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { listWorkforceLeave, readTimeOffDecision, reviewTimeOffRequest } from '@/lib/data/requests';
import { executeShiftChange, readShiftChangeAvailability } from '@/lib/data/shift-changes';
import { readManagerTimeCorrections } from '@/lib/data/time-corrections.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { OWNER_SHIFT_CHANGE_KINDS, parseTimeOffDecision, projectShiftChanges, projectTimeFixes, projectTimeOff, type Approval, type Section } from '@/lib/native-api/owner';
import { shiftChangeOutcome } from '@/lib/native-api/shift-changes';
import { isShiftChangeCommand } from '@/lib/shift-changes/command-parser';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { reviewTimeCorrection } from '@/lib/time-corrections/service';
import { parseCorrectionReviewCommand } from '@/lib/time-corrections/validation';
import { LeaveReviewRefusal } from '@/lib/workforce/leave-authority.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const unavailable = { state: 'unavailable' } as const;

async function timeOff(proof: SessionMutationProof): Promise<Section<ReturnType<typeof projectTimeOff>[number]>> {
  const read = await listWorkforceLeave(proof, 'PENDING').catch(() => null);
  return read?.state === 'ready' ? { state: 'ready', items: projectTimeOff(read.data) } : unavailable;
}

/** The web's manager queue (src/components/manager-shift-requests.tsx): company-wide reads, then the same eligibility
 * check per request, four at a time. */
async function shiftChanges(proof: SessionMutationProof): Promise<Section<ReturnType<typeof projectShiftChanges>[number]>> {
  const source = await withOperationalCompany(proof, async () => {
    const [pending, callouts] = await Promise.all([listManagerPendingExchanges(), listPendingCallouts()]);
    const candidates = [
      ...pending.filter(e => e.status === 'MANAGER_PENDING').map(({ id, requestRevision }) => ({ id, requestRevision, kind: 'MANAGER_APPROVE' as const })),
      ...callouts.map(({ id, requestRevision }) => ({ id, requestRevision, kind: 'APPROVE_CALLOUT' as const })),
    ];
    const approvals = new Map<string, Approval>();
    for (let start = 0; start < candidates.length; start += 4) {
      await Promise.all(candidates.slice(start, start + 4).map(async ({ id, requestRevision, kind }) => {
        approvals.set(id, requestRevision
          ? await readShiftChangeAvailability(proof, { kind, requestId: id, expectedRevision: requestRevision, operationId: randomUUID() }).catch(() => ({ allowed: false, notice: null }))
          : { allowed: false, notice: null });
      }));
    }
    return projectShiftChanges(pending, callouts, approvals);
  }).catch(() => null);
  return source?.state === 'ready' ? { state: 'ready', items: source.data } : unavailable;
}

async function timeFixes(proof: SessionMutationProof): Promise<Section<ReturnType<typeof projectTimeFixes>[number]>> {
  const read = await readManagerTimeCorrections(proof).catch(() => null);
  return read?.state === 'ready' ? { state: 'ready', items: projectTimeFixes(read.requests) } : unavailable;
}

/** GET /owner/requests: what waits on the Owner, by kind. A kind that can't be read says so instead of looking empty. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  const [workspace, leave, changes, fixes] = await Promise.all([
    getWorkspace().catch(() => null), timeOff(proof), shiftChanges(proof), timeFixes(proof),
  ]);
  if (!workspace) return nativeFailure('unavailable', 503);
  return nativeJson({
    apiVersion: NATIVE_API_VERSION, state: 'ready', observedAt: new Date().toISOString(), timeZone: workspace.timeZone,
    timeOff: leave, shiftChanges: changes, timeFixes: fixes,
  });
});

const done = (id: string, outcome: string) => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'done', id, outcome });
const refused = (reason: string) => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'refused', reason }, 422);
const changed = () => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'changed', reason: 'conflict' }, 409);
const unknown = () => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'unknown' }, 202);

/** The web's time-off review (src/app/app/requests/actions.ts reviewTimeOffAction), with its lost-reply readback. */
async function decideTimeOff(proof: SessionMutationProof, body: unknown): Promise<Response> {
  const decision = parseTimeOffDecision(body);
  if (!decision) return nativeFailure('invalid', 400);
  const { requestId, status, note } = decision;
  const outcome = status === 'APPROVED' ? 'approved' : 'declined';
  try {
    if (await reviewTimeOffRequest({ requestId, managerId: proof.employee.id, proof, status, ...(note ? { declineNote: note } : {}) })) return done(requestId, outcome);
  } catch (error) {
    if (error instanceof Error && error.message === 'pto_overlapping_approval') return refused('pto_overlap');
    if (error instanceof Error && error.message === 'pto_insufficient_balance') return refused('pto_balance');
    if (error instanceof LeaveReviewRefusal) return refused(error.reason);
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return nativeFailure('denied', 403);
  }
  const readback = await readTimeOffDecision(proof, requestId, status, note).catch(() => null);
  if (readback === 'saved') return done(requestId, outcome);
  if (readback === 'changed') return changed();
  if (readback === null) return unknown();
  return refused('unavailable');
}

/** The web's manager shift change command, unchanged: one operationId per tap, replayed by the service. */
async function decideShiftChange(proof: SessionMutationProof, command: unknown): Promise<Response> {
  if (!isShiftChangeCommand(command) || !OWNER_SHIFT_CHANGE_KINDS.includes(command.kind)) return nativeFailure('invalid', 400);
  const { status, body } = shiftChangeOutcome(await executeShiftChange(proof, command));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
}

/** The web's time fix review (src/app/api/manager/time-corrections/route.ts POST). */
async function decideTimeFix(proof: SessionMutationProof, value: unknown): Promise<Response> {
  let command;
  try { command = parseCorrectionReviewCommand(value); } catch { return nativeFailure('invalid', 400); }
  const result = await reviewTimeCorrection(proof, command);
  switch (result.status) {
    case 'approved': case 'rejected': return done(result.requestId, result.status === 'approved' ? 'approved' : 'declined');
    case 'conflict': return changed();
    case 'blocked': return refused(result.reason);
    case 'outcome-unknown': return unknown();
    case 'unavailable': return result.reason === 'permission_required' ? nativeFailure('denied', 403) : refused('unavailable');
    default: return refused('unavailable');
  }
}

/**
 * POST /owner/requests: one decision.
 *  {type:'timeOff', requestId, decision:'approve'|'decline', note?}
 *  {type:'shiftChange', command:{kind, operationId, requestId, expectedRevision}}  (MANAGER_APPROVE/DECLINE, APPROVE/DECLINE_CALLOUT)
 *  {type:'timeFix', command:{operationId, requestId, expectedRevision, decision:'APPROVE'|'REJECT', note?}}
 * Replies: done 200, refused 422 (with the service's reason), changed 409, unknown 202 (refresh to see what happened).
 */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const body = await readNativeJson(request, 16384);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return nativeFailure('invalid', 400);
  const value = body as Record<string, unknown>;
  const wrapped = (key: string) => Object.keys(value).every(k => k === 'type' || k === key);
  switch (value.type) {
    case 'timeOff': return decideTimeOff(proof, value);
    case 'shiftChange': return wrapped('command') ? decideShiftChange(proof, value.command) : nativeFailure('invalid', 400);
    case 'timeFix': return wrapped('command') ? decideTimeFix(proof, value.command) : nativeFailure('invalid', 400);
    default: return nativeFailure('invalid', 400);
  }
});
