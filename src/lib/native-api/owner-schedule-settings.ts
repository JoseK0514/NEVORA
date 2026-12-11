import type { LocationStaffingSetting } from '@/lib/data/schedule-health';
import type { ApprovalMode, ShiftChangePolicy, WorkflowPolicy } from '@/lib/shift-changes/types';

/**
 * Schedule settings for the Owner's iPhone (Dec 10, 2026), a subset of the web's Schedule > Scheduling rules: each
 * location's staffing (people per shift and whether a shift needs a Lead), the request policy for trades and coverage
 * (how they're approved, and how long before a shift they must be asked and finished), and the week start, read-only.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const exact = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
/** A deadline in minutes before the shift, up to a year, as the web's form allows; null is "not decided". */
const deadline = (v: unknown): v is number | null => v === null || whole(v, 0, 525600);

export type StaffingSave = { operationId: string; expectedVersion: string; people: number; lead: boolean };
export type RequestPolicySave = { operationId: string; expectedRevision: number; mode: ApprovalMode | null; askMinutes: number | null; finishMinutes: number | null };

/** POST /owner/schedule-settings/staffing/{locationId}: {operationId, expectedVersion, people, lead}. */
export function parseStaffingSave(input: unknown): StaffingSave | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'expectedVersion', 'people', 'lead'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (typeof v.expectedVersion !== 'string' || !/^\d{0,3}\|(?:true|false)?$/.test(v.expectedVersion)) return null;
  if (!whole(v.people, 1, 100) || typeof v.lead !== 'boolean') return null;
  return { operationId: v.operationId.toLowerCase(), expectedVersion: v.expectedVersion, people: v.people, lead: v.lead };
}

/** POST /owner/schedule-settings/requests/{swap|coverage}: {operationId, expectedRevision, mode, askMinutes,
 * finishMinutes}. Finishing can't be asked earlier than asking (finish ≤ ask), as on the web. */
export function parseRequestPolicySave(input: unknown): RequestPolicySave | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'expectedRevision', 'mode', 'askMinutes', 'finishMinutes'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (!whole(v.expectedRevision, 0, 2147483646)) return null;
  if (v.mode !== null && v.mode !== 'AUTOMATIC_WHEN_VALID' && v.mode !== 'MANAGER_REVIEW') return null;
  if (!deadline(v.askMinutes) || !deadline(v.finishMinutes)) return null;
  if (v.askMinutes !== null && v.finishMinutes !== null && v.finishMinutes > v.askMinutes) return null;
  return { operationId: v.operationId.toLowerCase(), expectedRevision: v.expectedRevision, mode: v.mode, askMinutes: v.askMinutes, finishMinutes: v.finishMinutes };
}

const EMPTY: WorkflowPolicy = { revision: 0, mode: null, submissionAdvanceMinutes: null, completionAdvanceMinutes: null };
const scope = (p: WorkflowPolicy) => ({ revision: p.revision, mode: p.mode, askMinutes: p.submissionAdvanceMinutes, finishMinutes: p.completionAdvanceMinutes });

/** A scope already reads as this save asked: an earlier try landed and its reply was lost. */
export function policyAlreadySaved(current: WorkflowPolicy, save: RequestPolicySave): boolean {
  return current.mode === save.mode && current.submissionAdvanceMinutes === save.askMinutes && current.completionAdvanceMinutes === save.finishMinutes;
}

export function projectScheduleSettings(input: {
  locations: readonly { id: string; name: string }[];
  staffing: readonly LocationStaffingSetting[];
  versions: ReadonlyMap<string, string>;
  policy: ShiftChangePolicy | null | 'unavailable';
  weekStartsOn: number | null;
}) {
  return {
    staffing: input.locations.map(l => {
      const s = input.staffing.find(x => x.locationId === l.id);
      return { locationId: l.id, name: l.name, people: s?.minimumStaffPerShift ?? null, lead: s?.requiresDesignatedLead ?? null, version: input.versions.get(l.id) ?? '|' };
    }),
    requests: input.policy === 'unavailable' ? null : {
      swap: scope(input.policy?.swap ?? EMPTY), coverage: scope(input.policy?.coverage ?? EMPTY),
    },
    weekStartsOn: input.weekStartsOn,
  };
}
