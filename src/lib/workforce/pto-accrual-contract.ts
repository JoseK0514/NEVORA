import {parsePeriod} from '../timecards/project';
import {isWorkforceUuid} from './contracts';
import type {PuertoRicoAccrualEvidence} from './puerto-rico-pto';
export type AccrualSelector = {operationId: string} | {startDate: string; endDate: string};
export type AccrualEntry = {
  policyCode: 'VACATION' | 'SICK';
  policyId: string;
  qualifyingMinutes: number;
  awardMinutes: number;
  changeMinutes: number;
  ledgerEntryId: string | null;
};
export type AccrualReceipt = AccrualEntry & {
  policyLabel: string;
  policyRevision: number;
  recordedAt: string;
  evidence: PuertoRicoAccrualEvidence | null;
};
export type AccrualOperation = {
  operationId: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  revision: number;
  current: boolean;
  receipts: AccrualReceipt[];
};
export type AccrualCommand = {
  timecardOperationId: string;
  policyIds: {vacation: string; sick: string};
  evidence: PuertoRicoAccrualEvidence;
};
export function parseAccrualSelector(value: unknown): AccrualSelector | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length === 1 && isWorkforceUuid(v.operationId))
    return {operationId: v.operationId};
  if (
    Object.keys(v).length !== 2 ||
    typeof v.startDate !== 'string' ||
    typeof v.endDate !== 'string'
  )
    return null;
  try {
    return parsePeriod(v.startDate, v.endDate);
  } catch {
    return null;
  }
}
export function receiptStatus(
  receipts: readonly {policyCode: string}[],
): 'not_posted' | 'partial' | 'recorded' {
  const codes = new Set(receipts.map(r => r.policyCode));
  return codes.has('SICK') && codes.has('VACATION')
    ? 'recorded'
    : codes.size
      ? 'partial'
      : 'not_posted';
}

/** Return context is derived only from the authorized receipt read, never a supplied URL. */
export function accrualBackHref(
  from: unknown,
  operation?: Pick<AccrualOperation, 'startDate' | 'endDate' | 'employeeId'>,
): string {
  return from === 'timecards' && operation
    ? `/app/timecards?start=${operation.startDate}&end=${operation.endDate}#timecard-${encodeURIComponent(operation.employeeId)}`
    : '/app/settings/time-off';
}
