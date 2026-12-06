import {Temporal} from '@js-temporal/polyfill';
import {parseAbsenceSelection, type AbsenceSelection} from './absence-check';

export const noticeChoices = ['NONE', 'RECEIVED', 'UNKNOWN'] as const;
export type ShiftNotice = typeof noticeChoices[number];
export type AbsenceDecision =
  | {action: 'RECORD'; notice: ShiftNotice; reason: string; noticeAt: string | null}
  | {action: 'UNDO'}
  | {action: 'CONVERT'; leaveId: string};
export type ShiftAbsenceCommand = AbsenceSelection & {
  operationId: string;
  expectedRevision: number;
  expectedSourceHash: string;
  decision: AbsenceDecision;
};
export type ShiftAbsenceDetail = {
  readOnly?: boolean;
  startAt: string;
  endAt: string;
  timeZone: string;
  notice: ShiftNotice | null;
  noticeAt: string | null;
  reason: string | null;
  leave: {id: string; kind: 'SICK' | 'VACATION'}[];
};
export const absenceResultStatuses = ['saved','conflict','finalized','check_time','leave_changed','report_waiting','unavailable'] as const;
export type ShiftAbsenceStatus = typeof absenceResultStatuses[number];
export type ShiftAbsenceResult = {status: 'saved'; operationId: string} | {status: Exclude<ShiftAbsenceStatus, 'saved'>};

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const isNotice = (v: unknown): v is ShiftNotice => noticeChoices.some(choice => v === choice);
const note = (v: unknown): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 500 && !/[\p{Cc}\p{Cf}]/u.test(v);
function instant(v: unknown) {
  if (typeof v !== 'string' || v.length > 100) throw Error('Invalid absence time');
  return Temporal.Instant.from(v).toString();
}

export function parseShiftAbsenceCommand(value: unknown): ShiftAbsenceCommand {
  if (!object(value)) throw Error('Invalid absence command');
  const {operationId, expectedRevision, expectedSourceHash, decision, ...selection} = value;
  if (!uuid(operationId) || typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision)
      || expectedRevision < 0 || expectedRevision > 2147483647
      || typeof expectedSourceHash !== 'string' || !/^[a-f0-9]{32}$/.test(expectedSourceHash) || !object(decision)) {
    throw Error('Invalid absence command');
  }
  let clean: AbsenceDecision;
  if (decision.action === 'UNDO' && Object.keys(decision).length === 1) {
    clean = {action: 'UNDO'};
  } else if (decision.action === 'CONVERT' && Object.keys(decision).length === 2 && uuid(decision.leaveId)) {
    clean = {action: 'CONVERT', leaveId: decision.leaveId};
  } else if (decision.action === 'RECORD' && Object.keys(decision).length === 4 && isNotice(decision.notice)
      && note(decision.reason) && (decision.noticeAt === null || decision.notice === 'RECEIVED')) {
    clean = {action: 'RECORD', notice: decision.notice, reason: decision.reason,
      noticeAt: decision.noticeAt === null ? null : instant(decision.noticeAt)};
  } else {
    throw Error('Invalid absence decision');
  }
  return {...parseAbsenceSelection(selection), operationId: operationId.toLowerCase(), expectedRevision, expectedSourceHash, decision: clean};
}

export function parseShiftAbsenceDetail(value: unknown): ShiftAbsenceDetail {
  if (!object(value) || !(value.readOnly === undefined || typeof value.readOnly === 'boolean') || !(value.notice === null || isNotice(value.notice)) || !(value.reason === null || note(value.reason))
    || typeof value.timeZone !== 'string' || !Array.isArray(value.leave) || value.leave.length > 100) throw Error('Invalid absence detail');
  const startAt = instant(value.startAt);
  const endAt = instant(value.endAt);
  Temporal.Instant.from(startAt).toZonedDateTimeISO(value.timeZone);
  if (Temporal.Instant.compare(startAt, endAt) >= 0) throw Error('Invalid absence interval');
  return {...(value.readOnly === undefined ? {} : {readOnly: value.readOnly}), startAt, endAt, timeZone: value.timeZone, notice: value.notice,
    noticeAt: value.noticeAt === null ? null : instant(value.noticeAt), reason: value.reason,
    leave: value.leave.map(row => {
      if (!object(row) || !uuid(row.id) || (row.kind !== 'SICK' && row.kind !== 'VACATION')) throw Error('Invalid approved leave');
      return {id: row.id, kind: row.kind};
    })};
}

export function parseShiftAbsenceResult(value: unknown, operationId: string): ShiftAbsenceResult {
  if (!object(value)) throw Error('Invalid absence receipt');
  if (value.status === 'saved' && value.operationId === operationId) return {status: 'saved', operationId};
  for (const status of absenceResultStatuses) {
    if (status !== 'saved' && value.status === status) return {status};
  }
  throw Error('Invalid absence receipt');
}
