import { expect, it } from '@rstest/core';
import { parseRosterTable } from '@/lib/onboarding/roster';
import { parseRosterPreview, parseRosterSave, projectRosterPreview, rosterCommand, rosterPreviewFailure, rosterSaveReply, rosterTable } from './owner-roster';

const op = '6f1c2a4e-8b3d-4c5e-9f00-112233445566';
const ana = { id: '0042', firstName: 'Ana "La Jefa"', lastName: 'Pérez, Ruiz', phone: '787-555-0101', email: null };
const jo = { id: 'e-7', firstName: 'Jo', lastName: 'Rivera', phone: '7875550102', email: ' jo@example.invalid ' };

it('reads up to fifty people with exact keys and refuses cells that could split the table', () => {
  expect(parseRosterPreview({ locationId: 'cafe', people: [ana, jo] })?.people[1]).toEqual({ ...jo, email: 'jo@example.invalid' });
  expect(parseRosterPreview({ locationId: 'cafe', people: [{ ...ana, id: '', firstName: '' }] })?.people[0].id).toBe('');
  for (const bad of [
    { locationId: 'cafe', people: [] },
    { locationId: 'cafe', people: Array.from({ length: 51 }, () => ana) },
    { locationId: '', people: [ana] },
    { locationId: 'cafe', people: [{ ...ana, firstName: 'Ana\tB' }] },
    { locationId: 'cafe', people: [{ ...ana, lastName: 'Line\nbreak' }] },
    { locationId: 'cafe', people: [{ ...ana, role: 'MANAGER' }] },
    { locationId: 'cafe', people: [ana], extra: true },
    null,
  ]) expect(parseRosterPreview(bad)).toBeNull();
  expect(parseRosterSave({ operationId: op.toUpperCase(), expectedVersion: '12', locationId: 'cafe', people: [ana] })?.operationId).toBe(op);
  expect(parseRosterSave({ operationId: op, expectedVersion: 'v12', locationId: 'cafe', people: [ana] })).toBeNull();
  expect(parseRosterSave({ operationId: 'nope', expectedVersion: '12', locationId: 'cafe', people: [ana] })).toBeNull();
});

it('builds a table the web parser reads back exactly, with quotes and commas kept as text', () => {
  const body = parseRosterPreview({ locationId: 'cafe', people: [ana, jo] })!;
  const table = rosterTable(body);
  const parsed = parseRosterTable({ format: table.format, text: table.text, defaults: table.defaults });
  expect(parsed.state).toBe('ready');
  if (parsed.state !== 'ready') return;
  expect(parsed.valid).toBe(true);
  expect(parsed.rows.map(r => r.person?.employee)).toEqual([
    { id: '0042', firstName: 'Ana "La Jefa"', lastName: 'Pérez, Ruiz', phone: '787-555-0101', email: null, role: 'EMPLOYEE', primaryLocationId: 'cafe', eligibleLocationIds: ['cafe'], positionIds: [] },
    { id: 'E-7', firstName: 'Jo', lastName: 'Rivera', phone: expect.any(String), email: 'jo@example.invalid', role: 'EMPLOYEE', primaryLocationId: 'cafe', eligibleLocationIds: ['cafe'], positionIds: [] },
  ]);
});

it('projects the preview in the order sent, naming each problem and whether the plan has room', () => {
  const body = parseRosterPreview({ locationId: 'cafe', people: [ana, { ...jo, phone: 'nope' }, { ...ana, id: '0043' }] })!;
  const preview = {
    expectedVersion: '7', valid: false,
    rows: [
      { rowNumber: 2, values: {}, person: { employee: { id: '0042', phone: '787-555-0101', email: null } }, fieldErrors: [] },
      { rowNumber: 3, values: {}, person: null, fieldErrors: [{ field: 'phone', code: 'INVALID_PHONE' }] },
      { rowNumber: 4, values: {}, person: { employee: { id: '0043', phone: '787-555-0101', email: null } }, fieldErrors: [{ field: 'id', code: 'ID_IN_USE' }, { field: 'row', code: 'COLUMN_COUNT' }] },
    ],
    capacity: { activeEmployees: 9, employeeLimit: 10, remaining: 1, importAdds: 1 },
  };
  const out = projectRosterPreview(preview, body);
  expect(out.people.map(p => p.problems)).toEqual([[], [{ field: 'phone', problem: 'phone' }], [{ field: 'id', problem: 'id_in_use' }, { field: 'row', problem: 'other' }]]);
  expect(out.people[1].id).toBe('E-7');
  expect(out.ready).toBe(false);
  expect(out.capacity).toEqual({ activeEmployees: 9, employeeLimit: 10, remaining: 1, adds: 1 });
  const clean = projectRosterPreview({ ...preview, rows: [preview.rows[0]], capacity: { ...preview.capacity, remaining: 0 } }, { locationId: 'cafe', people: [ana] });
  expect(clean.ready).toBe(false); // No room left on the plan.
  expect(projectRosterPreview({ ...preview, rows: [preview.rows[0]], capacity: { ...preview.capacity, remaining: null } }, { locationId: 'cafe', people: [ana] }).ready).toBe(true);
});

it('sends the web command with upper-cased IDs and maps every result to the app states', () => {
  const save = parseRosterSave({ operationId: op, expectedVersion: '7', locationId: 'cafe', people: [jo] })!;
  expect(rosterCommand(save)).toEqual({ schemaVersion: 1, operationId: op, expectedVersion: '7', payload: { people: [{ employee: {
    id: 'E-7', firstName: 'Jo', lastName: 'Rivera', phone: '7875550102', email: 'jo@example.invalid', role: 'EMPLOYEE', primaryLocationId: 'cafe', eligibleLocationIds: ['cafe'], positionIds: [] } }] } });
  expect(rosterSaveReply({ state: 'saved', createdEmployeeIds: ['E-7'] })).toEqual({ status: 200, body: { state: 'done', added: ['E-7'] } });
  expect(rosterSaveReply({ state: 'invalid', fieldErrors: [{ field: 'people', code: 'EMPLOYEE_LIMIT' }] }).body).toEqual({ state: 'refused', reason: 'employee_limit' });
  expect(rosterSaveReply({ state: 'invalid', fieldErrors: [{ field: 'people.2.phone', code: 'CANONICAL_VALIDATION_FAILED' }] }).body).toEqual({ state: 'refused', reason: 'details', index: 2 });
  expect(rosterSaveReply({ state: 'invalid', fieldErrors: [{ field: 'people', code: 'INVALID_ROSTER' }] }).status).toBe(400);
  expect(rosterSaveReply({ state: 'conflict', reason: 'version_changed' })).toEqual({ status: 409, body: { state: 'changed', reason: 'version_changed' } });
  expect(rosterSaveReply({ state: 'outcome_unknown' }).status).toBe(202);
  expect(rosterSaveReply({ state: 'unavailable', reasonCode: 'ACCESS_DENIED' }).status).toBe(403);
  expect(rosterSaveReply({ state: 'limited' }).status).toBe(503);
  expect(rosterPreviewFailure({ state: 'invalid', fieldErrors: [{ field: 'text', code: 'ROW_COUNT' }] }).body).toEqual({ state: 'invalid', reason: 'row_count' });
  expect(rosterPreviewFailure({ state: 'conflict', reason: 'version_changed' }).status).toBe(409);
});
