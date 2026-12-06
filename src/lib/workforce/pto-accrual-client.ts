import {isWorkforceUuid} from './contracts';
import {parsePuertoRicoAccrualEvidence} from './puerto-rico-pto';
import {
  parseAccrualSelector,
  type AccrualCommand,
  type AccrualEntry,
  type AccrualOperation,
  type AccrualSelector,
} from './pto-accrual-contract';
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
export type AccrualFailure = 'signed_out' | 'denied' | 'unavailable' | 'invalid' | 'source_limit';
export type AccrualRead = {kind: 'ready'; operations: AccrualOperation[]} | {kind: AccrualFailure};
export type AccrualResult =
  | {
      kind: 'ready' | 'saved';
      entries: AccrualEntry[];
      vacationDeferred: boolean;
      deferredVacationMinutes?: number;
    }
  | {kind: 'review_required'; reasons: string[]}
  | {kind: 'conflict' | 'invalid' | 'signed_out' | 'denied' | 'unknown' | 'unavailable'};
async function request(path: string, value: unknown) {
  try {
    const r = await fetch(path, {
      method: 'POST',
      headers: {'x-nevora-workforce': '1', 'content-type': 'application/json'},
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      body: JSON.stringify(value),
    });
    let body: unknown = null;
    try {
      body = await r.json();
    } catch {
      /* status remains authoritative */
    }
    return {status: r.status, body};
  } catch {
    return null;
  }
}
function entry(v: unknown): v is AccrualEntry {
  return (
    object(v) &&
    (v.policyCode === 'SICK' || v.policyCode === 'VACATION') &&
    isWorkforceUuid(v.policyId) &&
    integer(v.qualifyingMinutes) &&
    v.qualifyingMinutes >= 0 &&
    integer(v.awardMinutes) &&
    v.awardMinutes >= 0 &&
    integer(v.changeMinutes) &&
    (v.ledgerEntryId === null || isWorkforceUuid(v.ledgerEntryId))
  );
}
export function parseAccrualRead(body: unknown, selector: AccrualSelector): AccrualOperation[] {
  if (
    !object(body) ||
    body.state !== 'ready' ||
    !Array.isArray(body.operations) ||
    body.operations.length > 500
  )
    throw Error('receipt');
  const ids = new Set<string>();
  return body.operations.map(v => {
    if (
      !object(v) ||
      !isWorkforceUuid(v.operationId) ||
      ids.has(v.operationId) ||
      typeof v.employeeId !== 'string' ||
      !v.employeeId ||
      typeof v.employeeName !== 'string' ||
      !integer(v.revision) ||
      v.revision < 1 ||
      typeof v.current !== 'boolean' ||
      !parseAccrualSelector({startDate: v.startDate, endDate: v.endDate}) ||
      !Array.isArray(v.receipts) ||
      v.receipts.length > 2
    )
      throw Error('operation');
    if (
      'operationId' in selector
        ? v.operationId !== selector.operationId
        : v.startDate !== selector.startDate || v.endDate !== selector.endDate
    )
      throw Error('identity');
    ids.add(v.operationId);
    const codes = new Set();
    for (const r of v.receipts) {
      const receipt = r as Record<string, unknown>;
      if (
        !entry(r) ||
        !object(r) ||
        codes.has(r.policyCode) ||
        typeof receipt.policyLabel !== 'string' ||
        !integer(receipt.policyRevision) ||
        receipt.policyRevision < 1 ||
        typeof receipt.recordedAt !== 'string' ||
        !Number.isFinite(Date.parse(receipt.recordedAt as string)) ||
        (receipt.evidence !== null && !parsePuertoRicoAccrualEvidence(receipt.evidence)) ||
        (r.changeMinutes === 0) !== (r.ledgerEntryId === null)
      )
        throw Error('receipt');
      codes.add(r.policyCode);
    }
    return v as AccrualOperation;
  });
}
export async function readAccruals(selector: AccrualSelector): Promise<AccrualRead> {
  const r = await request('/api/workforce/pto-accrual-receipts', selector);
  if (!r) return {kind: 'unavailable'};
  if (r.status === 401) return {kind: 'signed_out'};
  if (r.status === 403) return {kind: 'denied'};
  if (r.status === 400) return {kind: 'invalid'};
  if (r.status === 503 && object(r.body) && r.body.state === 'source_limit')
    return {kind: 'source_limit'};
  if (r.status !== 200) return {kind: 'unavailable'};
  try {
    return {kind: 'ready', operations: parseAccrualRead(r.body, selector)};
  } catch {
    return {kind: 'unavailable'};
  }
}
export function parseAccrualResult(
  status: number,
  body: unknown,
  command: AccrualCommand,
  action: 'preview' | 'post',
): AccrualResult {
  if (status === 401) return {kind: 'signed_out'};
  if (status === 403) return {kind: 'denied'};
  if (status === 400) return {kind: 'invalid'};
  if (status === 409 && object(body)) {
    if (body.state === 'conflict') return {kind: 'conflict'};
    if (
      body.state === 'review_required' &&
      Array.isArray(body.reasons) &&
      body.reasons.length > 0 &&
      body.reasons.every(r => typeof r === 'string')
    )
      return {kind: 'review_required', reasons: body.reasons};
  }
  if (
    status === 200 &&
    object(body) &&
    body.state === (action === 'preview' ? 'ready' : 'saved') &&
    body.rule === 'PR_ACT_180_2017' &&
    typeof body.vacationDeferred === 'boolean' &&
    Array.isArray(body.entries)
  ) {
    const expected = body.vacationDeferred ? ['SICK'] : ['SICK', 'VACATION'];
    if (
      body.entries.length === expected.length &&
      new Set(body.entries.map(e => (object(e) ? e.policyCode : null))).size === expected.length &&
      body.entries.every(
        e =>
          entry(e) &&
          expected.includes(e.policyCode) &&
          e.policyId === command.policyIds[e.policyCode === 'SICK' ? 'sick' : 'vacation'] &&
          (action !== 'post' ||
            (e.changeMinutes === 0 ? e.ledgerEntryId === null : isWorkforceUuid(e.ledgerEntryId))),
      ) &&
      (!body.vacationDeferred || integer(body.deferredVacationMinutes))
    )
      return {
        kind: action === 'preview' ? 'ready' : 'saved',
        entries: body.entries,
        vacationDeferred: body.vacationDeferred,
        ...(body.vacationDeferred
          ? {deferredVacationMinutes: body.deferredVacationMinutes as number}
          : {}),
      };
  }
  return {kind: action === 'post' ? 'unknown' : 'unavailable'};
}
export async function sendAccrual(
  command: AccrualCommand,
  action: 'preview' | 'post',
  preview?: {entries: AccrualEntry[]; vacationDeferred: boolean},
): Promise<AccrualResult> {
  const r = await request('/api/workforce/pto-accrual', {
    ...command,
    action,
    ...(preview
      ? {
          expectedEntries: preview.entries.map(
            ({policyCode, policyId, qualifyingMinutes, awardMinutes, changeMinutes}) => ({
              policyCode,
              policyId,
              qualifyingMinutes,
              awardMinutes,
              changeMinutes,
            }),
          ),
          expectedVacationDeferred: preview.vacationDeferred,
        }
      : {}),
  });
  return parseAccrualResult(r?.status ?? 0, r?.body, command, action);
}
