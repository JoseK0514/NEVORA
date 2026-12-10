import type { FieldError } from '@/lib/onboarding/contracts';

/**
 * Several people at once from the iPhone (Dec 10, 2026), over the web's roster import (onboarding/roster.server.ts):
 * the app sends the people it read from Contacts or a pasted list, and the server turns them into the web's own table
 * so the same checks run (phone format, duplicate IDs and emails, IDs and emails already in use, locations, plan
 * capacity). Everyone is added as an Employee at one location, as the phone's single Add person does.
 */

export const ROSTER_PHONE_MAX = 50;

export type RosterPersonInput = { id: string; firstName: string; lastName: string; phone: string; email: string | null };
export type RosterPreviewBody = { locationId: string; people: RosterPersonInput[] };
export type RosterSaveBody = RosterPreviewBody & { operationId: string; expectedVersion: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVISION = /^(0|[1-9][0-9]{0,18})$/;
const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
/** Text the table can carry: trimmed, bounded, and free of control characters (tabs and line breaks would split cells). */
const cell = (v: unknown, max: number, empty = false): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if ((!empty && !t) || [...t].length > max || /[\p{Cc}\p{Cf}]/u.test(t)) return null;
  return t;
};

function person(v: unknown): RosterPersonInput | null {
  if (!record(v) || !exact(v, ['id', 'firstName', 'lastName', 'phone', 'email'])) return null;
  const id = cell(v.id, 128, true), firstName = cell(v.firstName, 160, true), lastName = cell(v.lastName, 160, true), phone = cell(v.phone, 40, true);
  const email = v.email === null ? '' : cell(v.email, 254, true);
  if (id === null || firstName === null || lastName === null || phone === null || email === null) return null;
  return { id, firstName, lastName, phone, email: email || null };
}

/** {locationId, people: 1 to 50 of {id, firstName, lastName, phone, email|null}}. Empty cells pass, so the preview can
 * name them; anything else malformed is a 400. */
export function parseRosterPreview(value: unknown): RosterPreviewBody | null {
  if (!record(value) || !exact(value, ['locationId', 'people'])) return null;
  const locationId = cell(value.locationId, 200);
  if (!locationId || !Array.isArray(value.people) || !value.people.length || value.people.length > ROSTER_PHONE_MAX) return null;
  const people = value.people.map(person);
  return people.every((p): p is RosterPersonInput => p !== null) ? { locationId, people } : null;
}

/** The preview's body plus {operationId, expectedVersion}: the version the preview read. */
export function parseRosterSave(value: unknown): RosterSaveBody | null {
  if (!record(value) || !exact(value, ['operationId', 'expectedVersion', 'locationId', 'people'])) return null;
  if (typeof value.operationId !== 'string' || !UUID.test(value.operationId) || typeof value.expectedVersion !== 'string' || !REVISION.test(value.expectedVersion)) return null;
  const rest = parseRosterPreview({ locationId: value.locationId, people: value.people });
  return rest ? { operationId: value.operationId.toLowerCase(), expectedVersion: value.expectedVersion, ...rest } : null;
}

/** Every cell quoted, so a quote or comma in a name is text, never table structure. */
const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** The web preview's body: a TSV the web parser reads with its own headers, everyone at the chosen location. */
export function rosterTable(body: RosterPreviewBody) {
  const rows = [['id', 'firstName', 'lastName', 'phone', 'email'], ...body.people.map(p => [p.id, p.firstName, p.lastName, p.phone, p.email ?? ''])];
  return {
    schemaVersion: 1 as const, format: 'tsv' as const, text: rows.map(r => r.map(quote).join('\t')).join('\n'),
    defaults: { primaryLocationId: body.locationId, eligibleLocationIds: [body.locationId] },
  };
}

/** The web save's command. IDs are upper-cased as the web table does; the service validates every value again. */
export function rosterCommand(body: RosterSaveBody) {
  return {
    schemaVersion: 1 as const, operationId: body.operationId, expectedVersion: body.expectedVersion,
    payload: {
      people: body.people.map(p => ({
        employee: {
          id: p.id.toUpperCase(), firstName: p.firstName, lastName: p.lastName, phone: p.phone, email: p.email, role: 'EMPLOYEE',
          primaryLocationId: body.locationId, eligibleLocationIds: [body.locationId], positionIds: [],
        },
      })),
    },
  };
}

type PreviewRow = { rowNumber: number; values: Record<string, string>; person: { employee: { id: string; phone: string; email: string | null } } | null; fieldErrors: FieldError[] };
type PreviewReady = { expectedVersion: string; valid: boolean; rows: PreviewRow[]; capacity: { activeEmployees: number; employeeLimit: number | null; remaining: number | null; importAdds: number } };

/** Field problems the app names, one per field, in the order the row shows them. */
const PROBLEMS: Record<string, string> = {
  REQUIRED: 'missing', INVALID_TEXT: 'text', INVALID_PHONE: 'phone', INVALID_EMAIL: 'email', DUPLICATE_ID: 'duplicate_id',
  DUPLICATE_EMAIL: 'duplicate_email', ID_IN_USE: 'id_in_use', EMAIL_IN_USE: 'email_in_use', LOCATION_UNAVAILABLE: 'location', LOCATION_REQUIRED: 'location',
};
const FIELDS = ['id', 'firstName', 'lastName', 'phone', 'email'];

/** The preview in the app's words: each person in the order sent, with the values the save will use and what to fix. */
export function projectRosterPreview(preview: PreviewReady, sent: RosterPreviewBody) {
  const byIndex = new Map(preview.rows.map(r => [r.rowNumber - 2, r]));
  const people = sent.people.map((p, index) => {
    const row = byIndex.get(index);
    const problems = row ? row.fieldErrors.map(e => ({ field: FIELDS.includes(e.field) ? e.field : 'row', problem: PROBLEMS[e.code] ?? 'other' })) : [{ field: 'row', problem: 'other' }];
    return {
      index, firstName: p.firstName, lastName: p.lastName,
      id: row?.person?.employee.id ?? p.id.toUpperCase(), phone: row?.person?.employee.phone ?? p.phone, email: row?.person?.employee.email ?? p.email,
      problems,
    };
  });
  const { remaining, employeeLimit, activeEmployees } = preview.capacity;
  const adds = people.filter(p => !p.problems.length).length;
  return {
    expectedVersion: preview.expectedVersion,
    ready: people.every(p => !p.problems.length) && (remaining === null || adds <= remaining),
    people,
    capacity: { activeEmployees, employeeLimit, remaining, adds },
  };
}

type Reply = { status: number; body: Record<string, unknown> };

/** Failures of the preview: a table the parser refused is invalid; the rest follow the onboarding result. */
export function rosterPreviewFailure(result: { state: string; reasonCode?: string; reason?: string; fieldErrors?: FieldError[] }): Reply {
  switch (result.state) {
    case 'invalid': return { status: 400, body: { state: 'invalid', reason: result.fieldErrors?.[0]?.code === 'ROW_COUNT' ? 'row_count' : 'table' } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: 'version_changed' } };
    case 'unavailable': return result.reasonCode === 'ACCESS_DENIED' ? { status: 403, body: { state: 'denied' } } : { status: 503, body: { state: 'unavailable' } };
    default: return { status: 503, body: { state: 'unavailable' } };
  }
}

/** The save's result. A refusal names one reason; a person-level one carries the index of the person to fix. */
export function rosterSaveReply(result: { state: string; reasonCode?: string; reason?: string; fieldErrors?: FieldError[]; createdEmployeeIds?: string[] }): Reply {
  switch (result.state) {
    case 'saved': return { status: 200, body: { state: 'done', added: result.createdEmployeeIds ?? [] } };
    case 'invalid': {
      const first = result.fieldErrors?.[0];
      if (!first || first.code === 'INVALID_ROSTER') return { status: 400, body: { state: 'invalid' } };
      const index = /^people\.(\d+)\./.exec(first.field)?.[1];
      const reason = first.code === 'ID_OR_EMAIL_IN_USE' ? 'id_or_email_in_use' : first.code === 'EMPLOYEE_LIMIT' ? 'employee_limit'
        : first.code === 'CATALOGUE_CHANGED' ? 'location_changed' : 'details';
      return { status: 422, body: { state: 'refused', reason, ...(index === undefined ? {} : { index: Number(index) }) } };
    }
    case 'conflict': return { status: 409, body: { state: 'changed', reason: result.reason === 'changed_replay' ? 'changed_replay' : 'version_changed' } };
    case 'outcome_unknown': case 'pending': return { status: 202, body: { state: 'unknown' } };
    case 'unavailable': return result.reasonCode === 'ACCESS_DENIED' ? { status: 403, body: { state: 'denied' } } : { status: 503, body: { state: 'unavailable' } };
    default: return { status: 503, body: { state: 'unavailable' } };
  }
}
