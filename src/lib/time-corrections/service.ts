import {listCorrectionReviewPermissions,assertCorrectionReviewPermission,correctionReviewStatements} from './review-authority.server';
import {assertIndependentReview} from '../workforce/authority.server';
import {correctionFootprintGuard,correctionReviewSubjectSql,type CorrectionReviewSubject} from './footprint.server';
import {assertOperationalAccess,operationalScopeStatements,isOperationalAuthorizationError} from '../company-access/operational-scope.server';
import { createHash } from 'node:crypto';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import type { SessionMutationProof } from '../shift-changes/types';
import { assertManagementProof, managementSessionStatements, isManagementAuthorizationError } from '../data/management-session';
import { neonNotificationExecutor } from '../data/notification-transactions';
import { getWorkspace, workspaceReadGuard } from '../data/workspaces';
import {
  parseCorrectionRequestCommand,
  parseCorrectionReviewCommand,
  type CorrectionRequestCommand,
  type CorrectionReviewCommand,
} from './validation';

export type CorrectionBlockedReason =
  | 'self_review'
  | 'stale_source'
  | 'overlap'
  | 'live_state'
  | 'finalized_period'
  | 'invalid_interval';

export type CorrectionMutationResult =
  | { status: 'pending'; operationId: string; requestId: string; revision: number }
  | { status: 'approved'; operationId: string; requestId: string; revision: number; adjustmentId: string; ownChange?: true }
  | { status: 'rejected'; operationId: string; requestId: string; revision: number }
  | { status: 'blocked'; reason: CorrectionBlockedReason }
  | { status: 'conflict' }
  | { status: 'unavailable'; reason?: 'permission_required' }
  | { status: 'outcome-unknown'; operationId: string };

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const positiveRevision = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

function parseDatabaseResult(value: unknown): Exclude<CorrectionMutationResult, { status: 'blocked'|'conflict'|'unavailable'|'outcome-unknown' }> {
  if (!object(value) || !uuid(value.operationId) || !uuid(value.requestId) || !positiveRevision(value.revision)) {
    throw new Error('Invalid correction result');
  }
  if (value.status === 'pending') {
    return { status: 'pending', operationId: value.operationId, requestId: value.requestId, revision: value.revision };
  }
  if (value.status === 'rejected') {
    return { status: 'rejected', operationId: value.operationId, requestId: value.requestId, revision: value.revision };
  }
  if (value.status === 'approved' && uuid(value.adjustmentId)) {
    return {
      status: 'approved',
      operationId: value.operationId,
      requestId: value.requestId,
      revision: value.revision,
      adjustmentId: value.adjustmentId,
      ...(value.ownChange === true ? { ownChange: true as const } : {}),
    };
  }
  throw new Error('Invalid correction result');
}

function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
}
function message(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function knownFailure(error: unknown): CorrectionMutationResult | null {
  if(isManagementAuthorizationError(error)||isOperationalAuthorizationError(error))return {status:'unavailable'};
  const detail = message(error);
  if (/nevora_correction_(COMMAND_REUSED|PENDING_EXISTS|STALE_STATE)/.test(detail) || errorCode(error) === '23505') {
    return { status: 'conflict' };
  }
  const reasons: readonly [RegExp, CorrectionBlockedReason][] = [
    [/nevora_correction_SELF_REVIEW/, 'self_review'],
    [/nevora_correction_STALE_SOURCE/, 'stale_source'],
    [/nevora_correction_OVERLAP/, 'overlap'],
    [/nevora_correction_LIVE_STATE/, 'live_state'],
    [/nevora_correction_FINALIZED_PERIOD/, 'finalized_period'],
    [/nevora_correction_INVALID_INTERVAL/, 'invalid_interval'],
  ];
  for (const [pattern, reason] of reasons) {
    if (pattern.test(detail)) return { status: 'blocked', reason };
  }
  if (/nevora_correction_(AUTH_REQUIRED|NOT_FOUND|INVALID|INTEGRITY)/.test(detail)) {
    return { status: 'unavailable' };
  }
  return null;
}

const retryable = (error: unknown) => ['40001', '40P01', '55P03'].includes(errorCode(error));
const uncertain = (error: unknown) => {
  const code = errorCode(error);
  return !code || /^(ECONN|ETIMEDOUT|UND_ERR|FETCH|57014)/.test(code);
};

/** Retry transaction aborts with the original operation; transport uncertainty must not become a fresh submission. */
async function transactResult(
  statements: readonly SqlStatement[],
  operationId: string,
  executor: SqlExecutor,
): Promise<CorrectionMutationResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await executor.transaction(statements);
      const index = statements.findLastIndex((statement) =>
        statement.text.includes('nevora_submit_time_correction') ||
        statement.text.includes('nevora_submit_delegated_time_correction') ||
        statement.text.includes('nevora_submit_assigned_time_correction') ||
        statement.text.includes('nevora_review_time_correction'));
      const row = result[index]?.[0] as { result?: unknown } | undefined;
      const receipt = parseDatabaseResult(row?.result);
      return receipt.status === 'approved' && receipt.ownChange
        ? { ...receipt, operationId } : receipt;
    } catch (error) {
      const known = knownFailure(error);
      if (known) return known;
      if (retryable(error) && attempt < 2) continue;
      if (retryable(error)) return { status: 'conflict' };
      if (uncertain(error)) return { status: 'outcome-unknown', operationId };
      throw error;
    }
  }
  return { status: 'conflict' };
}

/**
 * Submit a proposal for the authenticated employee; callers cannot choose its
 * employee identity. The SQL function owns source freshness and adjustment rules,
 * bracketed by fresh session guards after the employee lock. No punch is edited
 * merely by creating a pending request. Invalid command shapes throw before I/O.
 */
export async function submitTimeCorrection(
  proof: SessionMutationProof,
  input: CorrectionRequestCommand,
  executor: SqlExecutor = neonNotificationExecutor(),
  admission: readonly SqlStatement[] = [],
): Promise<CorrectionMutationResult> {
  try {
    assertManagementProof(proof, proof?.employee?.id);
  } catch {
    return { status: 'unavailable' };
  }
  const command = parseCorrectionRequestCommand(input);
  if(command.kind==='MISSING_ENTRY'&&command.assignmentId)throw new Error('Invalid self correction assignment');
  let workspace;
  try {
    workspace = await getWorkspace(executor);
  } catch {
    return { status: 'unavailable' };
  }
  const actor = proof.employee.id;
  const ownChange = proof.employee.role === 'OWNER';
  const roles = ownChange ? ['OWNER'] as const : ['OWNER', 'MANAGER', 'LEAD', 'EMPLOYEE'] as const;
  const requestHash = fingerprint(ownChange ? { mode: 'owner-own-change', command } : command);
  const timeEntryId = command.kind === 'MISSING_ENTRY' ? null : command.timeEntryId;
  const breakEntryId = command.kind === 'BREAK_BOUNDARY' ? command.breakEntryId : null;
  const locationId = command.kind === 'MISSING_ENTRY' ? command.locationId : null;
  const supersession = command.kind === 'MISSING_ENTRY' && command.targetAdjustmentId !== undefined;
  const call: SqlStatement = {
    text: supersession
      ? 'SELECT nevora_submit_time_correction($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz,$11,$12,$13::uuid,$14::integer) AS result'
      : 'SELECT nevora_submit_time_correction($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz,$11,$12) AS result',
    values: [
      command.operationId,
      workspace.id,
      actor,
      actor,
      command.kind,
      timeEntryId,
      breakEntryId,
      locationId,
      command.proposedStartAt,
      command.proposedEndAt,
      command.reason,
      requestHash,
      ...(supersession ? [command.targetAdjustmentId, command.expectedBaseRevision] : []),
    ],
  };
  const review: SqlStatement[] = [];
  if (ownChange) {
    // The approval has a separate deterministic ledger ID so both events can
    // be replayed in a single transaction with the original submission ID.
    const hash = fingerprint({ requestId: command.operationId, mode: 'owner-own-approval' });
    const decisionId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
    review.push({
      text: "SELECT nevora_review_time_correction($1::uuid,$2::uuid,$3,1,'APPROVE',NULL,$4) AS result",
      values: [decisionId, command.operationId, actor, hash],
    });
  }
  const statements: SqlStatement[] = [
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR UPDATE', values: [actor] },
    ...admission,
    ...managementSessionStatements(proof, actor, roles),
    call,
    ...review,
    ...managementSessionStatements(proof, actor, roles),
  ];
  return transactResult(statements, command.operationId, executor);
}

/** Delegated proposals use the existing Company correction permission. They
 * retain the real requester and never impersonate the target's session. */
export async function submitDelegatedTimeCorrection(
  proof:SessionMutationProof,employeeId:string,input:CorrectionRequestCommand,
  executor:SqlExecutor=neonNotificationExecutor(),
):Promise<CorrectionMutationResult>{
  try{assertManagementProof(proof,proof?.employee?.id);}catch{return {status:'unavailable'};}
  if(!['OWNER','MANAGER'].includes(proof.employee.role)||!employeeId||employeeId.length>200||employeeId!==employeeId.trim()||/[\p{Cc}\p{Cf}]/u.test(employeeId))return {status:'unavailable'};
  if(employeeId===proof.employee.id) {
    if(proof.employee.role!=='OWNER')return {status:'blocked',reason:'self_review'};
    return submitTimeCorrection(proof,input,executor);
  }
  const command=parseCorrectionRequestCommand(input);
  let access:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{access=await assertOperationalAccess(proof,{kind:'COMPANY'},executor);}catch{return {status:'unavailable'};}
  const supersession=command.kind==='MISSING_ENTRY'&&command.targetAdjustmentId!==undefined;
  const assigned=command.kind==='MISSING_ENTRY'?command.assignmentId:undefined;
  const call:SqlStatement={
    text:supersession?'SELECT nevora_submit_delegated_time_correction($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz,$11,$12,$13::uuid,$14::integer) AS result':'SELECT nevora_submit_delegated_time_correction($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz,$11,$12) AS result',
    values:[command.operationId,access.workspace.id,employeeId,proof.employee.id,command.kind,command.kind==='MISSING_ENTRY'?null:command.timeEntryId,command.kind==='BREAK_BOUNDARY'?command.breakEntryId:null,command.kind==='MISSING_ENTRY'?command.locationId:null,command.proposedStartAt,command.proposedEndAt,command.reason,fingerprint({mode:'delegated',employeeId,command}),...(supersession?[command.targetAdjustmentId,command.expectedBaseRevision]:[])],
  };
  if(command.kind==='MISSING_ENTRY'&&assigned){
    call.text='SELECT nevora_submit_assigned_time_correction($1::uuid,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz,$9,$10) AS result';
    call.values=[command.operationId,access.workspace.id,employeeId,proof.employee.id,command.locationId,assigned,command.proposedStartAt,command.proposedEndAt,command.reason,fingerprint({mode:'delegated',employeeId,command})];
  }
  const assignmentLocks:SqlStatement[]=assigned?[{text:`WITH weeks AS (
    SELECT r.week_start FROM schedule_publication_revision_shifts sh JOIN schedule_publication_revisions r ON r.id=sh.revision_id WHERE sh.id=$1
    UNION SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id WHERE left($1,7)='legacy:' AND sh.id=substr($1,8)
    UNION SELECT e.week_start FROM schedule_pending_edits e WHERE left($1,7)='legacy:' AND e.shift_id=substr($1,8)
  ) SELECT pg_advisory_xact_lock_shared(hashtextextended('schedule-week:'||week_start::text,0)) FROM weeks ORDER BY week_start`,values:[assigned]}]:[];
  const guards=operationalScopeStatements(proof,access.workspace,{kind:'COMPANY'},access.authority);
  return transactResult([...workspaceReadGuard(access.workspace),...assignmentLocks,{text:'SELECT id FROM employees WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',values:[[...new Set([proof.employee.id,employeeId])].sort()]},...guards,call,...guards],command.operationId,executor);
}

/**
 * Review the displayed request revision under current worksite-specific
 * authority. The source pre-read selects lock identities only; ordered employee
 * locks and the database command recheck lifecycle/source rules in the transaction.
 * Approval records an adjustment through SQL rather than rewriting raw punches.
 */
export async function reviewTimeCorrection(
  proof: SessionMutationProof,
  input: CorrectionReviewCommand,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<CorrectionMutationResult> {
  try {
    assertManagementProof(proof, proof?.employee?.id);
  } catch {
    return { status: 'unavailable' };
  }
  if (!['OWNER', 'MANAGER'].includes(proof.employee.role)) return { status: 'unavailable' };
  const command = parseCorrectionReviewCommand(input);

  const actor = proof.employee.id;
  let access: Awaited<ReturnType<typeof assertCorrectionReviewPermission>>;
  let source: CorrectionReviewSubject;
  try {
    const admission = await listCorrectionReviewPermissions(proof, executor);
    if (proof.employee.role !== 'OWNER' && !admission.permissions.some(g => g.permission === 'REVIEW_TIME_EXCEPTION')) {
      return { status: 'unavailable', reason: 'permission_required' };
    }
    const [subject] = await executor.query<CorrectionReviewSubject>({
      text: correctionReviewSubjectSql, values: [command.requestId, admission.access.workspace.id],
    });
    if (!subject) return { status: 'unavailable' };
    source = subject;
    access = await assertCorrectionReviewPermission(proof, source.locationIds, executor, admission, command.requestId);
    // The canonical SQL also enforces independent review.
    try { assertIndependentReview(actor, subject.employeeId, subject.requestedByEmployeeId); }
    catch { return { status: 'blocked', reason: 'self_review' }; }
  } catch {
    return { status: 'unavailable' };
  }
  const { workspace, authority } = access;
  const employeeIds = [...new Set([actor, source.employeeId])].sort();
  const operationHash = fingerprint(command);
  const call: SqlStatement = {
    text: 'SELECT nevora_review_time_correction($1::uuid,$2::uuid,$3,$4,$5,$6,$7) AS result',
    values: [
      command.operationId,
      command.requestId,
      actor,
      command.expectedRevision,
      command.decision,
      command.note ?? null,
      operationHash,
    ],
  };
  const scope = [
    correctionFootprintGuard(command.requestId, workspace.id, source),
    ...correctionReviewStatements(proof, workspace, source.locationIds, authority, access.historical, command.requestId),
  ];
  const statements: SqlStatement[] = [
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE', values: [employeeIds] },
    ...scope,
    call,
    ...scope,
  ];
  return transactResult(statements, command.operationId, executor);
}
