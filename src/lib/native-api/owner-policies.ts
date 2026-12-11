import { validateBreakType, type BreakType, type BreakTypeInput } from '@/lib/clocker/break-types';

/**
 * Breaks and time off for the Owner's iPhone (Dec 10, 2026): the break types Clocker offers (GET/POST
 * /owner/break-types) and the time-off policies (GET/POST /owner/time-off/policies), on the web's own services. The
 * phone edits a policy's name, full-day hours and on/off; its earn rate and carryover cap stay as the web set them and
 * are copied from the current policy on the server, never from the phone.
 */

export type Reply = { status: number; body: Record<string, unknown> };
const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const integer = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;

// MARK: Break types

export type BreakTypeWrite = { operationId: string; id: string | null; expectedVersion: number; settings: BreakTypeInput };

/** `{operationId, id, expectedVersion, name, category, targetMinutes, active}`: id null and version 0 add a type;
 * an id and its current version edit one. */
export function parseBreakTypeWrite(input: unknown): BreakTypeWrite | null {
  if (!record(input) || !exact(input, ['operationId', 'id', 'expectedVersion', 'name', 'category', 'targetMinutes', 'active'])) return null;
  if (typeof input.operationId !== 'string' || !UUID.test(input.operationId)) return null;
  const id = input.id;
  if (id !== null && (typeof id !== 'string' || !id || id.length > 128)) return null;
  if (!integer(input.expectedVersion, 0, 2147483646) || (id === null ? input.expectedVersion !== 0 : input.expectedVersion < 1)) return null;
  let settings: BreakTypeInput;
  try { settings = validateBreakType({ name: input.name, category: input.category, targetMinutes: input.targetMinutes, active: input.active }); } catch { return null; }
  return { operationId: input.operationId.toLowerCase(), id, expectedVersion: input.expectedVersion, settings };
}

const sameSettings = (row: BreakType, s: BreakTypeInput) =>
  row.name === s.name && row.category === s.category && row.targetMinutes === s.targetMinutes && row.active === s.active;

/**
 * The break-type service keeps no operation receipts, so a retry after a lost answer is judged by value: the write
 * landed if the type now reads exactly as asked at the version that write would have made. Otherwise a duplicate name
 * is refused and a stale version is changed.
 */
export function judgeBreakTypeRetry(write: BreakTypeWrite, code: 'DUPLICATE' | 'STALE', current: BreakType[]): Reply {
  const landed = write.id === null
    ? current.find(row => row.version === 1 && sameSettings(row, write.settings))
    : current.find(row => row.id === write.id && row.version === write.expectedVersion + 1 && sameSettings(row, write.settings));
  if (landed) return reply(200, { state: 'done', breakType: landed });
  return code === 'DUPLICATE' ? reply(422, { state: 'refused', reason: 'duplicate_name' }) : reply(409, { state: 'changed', reason: 'conflict' });
}

// MARK: Time-off policies

export type PtoPolicyRow = { id: string; code: string; revision: number; label: string; enabled: boolean; fullDayMinutes: number;
  earnedMinutesPer100Hours: number; carryoverCapMinutes: number };

/** A time-off policy edit from the phone: only the fields the Owner can change there. */
export type PolicyCommandInput = {
  operationId: string; code: string; expectedRevision: number; label: string; enabled: boolean; fullDayMinutes: number;
};

export function projectPolicy(p: PtoPolicyRow) {
  return { code: p.code, revision: p.revision, label: p.label, enabled: p.enabled, fullDayMinutes: p.fullDayMinutes,
    earnedMinutesPer100Hours: p.earnedMinutesPer100Hours, carryoverCapMinutes: p.carryoverCapMinutes };
}

/** `{operationId, code, expectedRevision, label, enabled, fullDayMinutes}`. */
export function parsePolicyWrite(input: unknown): PolicyCommandInput | null {
  if (!record(input) || !exact(input, ['operationId', 'code', 'expectedRevision', 'label', 'enabled', 'fullDayMinutes'])) return null;
  const { operationId, code, expectedRevision, label, enabled, fullDayMinutes } = input;
  if (typeof operationId !== 'string' || !UUID.test(operationId)) return null;
  if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,31}$/.test(code)) return null;
  if (!integer(expectedRevision, 1, 2147483646) || !integer(fullDayMinutes, 1, 1440) || typeof enabled !== 'boolean') return null;
  if (typeof label !== 'string' || !label.trim() || label.length > 80 || /[\p{Cc}\p{Cf}]/u.test(label)) return null;
  return { operationId: operationId.toLowerCase(), code, expectedRevision, label: label.trim(), enabled, fullDayMinutes };
}

/** The web's PTO_POLICY command, with the earn rate and carryover cap of the policy as it stands now. */
export function policyCommand(write: PolicyCommandInput, current: PtoPolicyRow) {
  return { kind: 'PTO_POLICY' as const, operationId: write.operationId, code: write.code, label: write.label, enabled: write.enabled,
    fullDayMinutes: write.fullDayMinutes, earnedMinutesPer100Hours: current.earnedMinutesPer100Hours,
    carryoverCapMinutes: current.carryoverCapMinutes, expectedRevision: write.expectedRevision };
}

type Outcome = { state: 'saved'; receipt: { revision?: number } } | { state: 'conflict' | 'invalid' | 'unknown' } | { state: 'review_required'; reasons: string[] };

/** The workforce service's answer in the native vocabulary. Its operation receipt makes a resend of the same body safe. */
export function policyReply(outcome: Outcome): Reply {
  switch (outcome.state) {
    case 'saved': return reply(200, { state: 'done', revision: outcome.receipt.revision ?? null });
    case 'conflict': return reply(409, { state: 'changed', reason: 'conflict' });
    case 'invalid': return reply(400, { state: 'invalid' });
    case 'review_required': return reply(422, { state: 'refused', reason: 'review_required' });
    case 'unknown': return reply(202, { state: 'unknown' });
  }
}
