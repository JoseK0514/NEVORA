import { expect, it } from '@rstest/core';
import type { LocationReadiness } from '@/lib/scheduling/location-readiness';
import { alreadyEdited, parseLocationCreate, parseLocationEdit, projectLocations } from './owner-locations';

const op = '6f1c2a4e-8b3d-4c5e-9f00-112233445566';

it('accepts an add with the web limits and trims what it keeps', () => {
  expect(parseLocationCreate({ operationId: op.toUpperCase(), name: '  Plaza Las Américas ', shortName: 'Plaza', address: ' 525 Av. Roosevelt\r\nSan Juan ' }))
    .toEqual({ operationId: op, name: 'Plaza Las Américas', shortName: 'Plaza', address: '525 Av. Roosevelt\nSan Juan' });
  expect(parseLocationCreate({ operationId: op, name: 'Loíza', shortName: 'Loíza', address: '   ' })?.address).toBeNull();
  for (const bad of [
    { operationId: op, name: '', shortName: 'A', address: null },
    { operationId: op, name: 'A', shortName: 'x'.repeat(49), address: null },
    { operationId: op, name: 'x'.repeat(161), shortName: 'A', address: null },
    { operationId: op, name: 'A', shortName: 'A', address: 'x'.repeat(301) },
    { operationId: op, name: 'A', shortName: 'A', address: 'tab\there' },
    { operationId: 'nope', name: 'A', shortName: 'A', address: null },
    { operationId: op, name: 'A', shortName: 'A' },
    { operationId: op, name: 'A', shortName: 'A', address: null, active: true },
    null,
  ]) expect(parseLocationCreate(bad)).toBeNull();
});

it('accepts an edit only with its version and an explicit open or closed state', () => {
  const edit = { operationId: op, expectedVersion: '2026-12-10 14:00:00.123456+00', name: 'Plaza', shortName: 'Plaza', address: null, active: false };
  expect(parseLocationEdit(edit)).toEqual(edit);
  expect(parseLocationEdit({ ...edit, expectedVersion: '' })).toBeNull();
  expect(parseLocationEdit({ ...edit, active: 'false' })).toBeNull();
  const { active: _, ...missing } = edit;
  expect(parseLocationEdit(missing)).toBeNull();
});

it('hears done after a lost reply only when the location already reads as the edit asked', () => {
  const edit = parseLocationEdit({ operationId: op, expectedVersion: 'v1', name: 'Plaza', shortName: 'Plaza', address: null, active: false })!;
  const stored = { id: 'loc-1', name: 'Plaza', shortName: 'Plaza', address: null, active: false, updatedAt: 'v2' };
  expect(alreadyEdited(stored, edit)).toBe(true);
  expect(alreadyEdited({ ...stored, active: true }, edit)).toBe(false);
  expect(alreadyEdited({ ...stored, address: 'Calle 1' }, edit)).toBe(false);
  expect(alreadyEdited(undefined, edit)).toBe(false);
});

it('lists open locations first with what each still needs, and keeps closed ones to reopen', () => {
  const at = (id: string, state: LocationReadiness['state'], codes: LocationReadiness['issues'][number]['code'][] = []): [string, LocationReadiness] =>
    [id, { locationId: id, state, issues: codes.map(code => ({ code, message: code })) }];
  const list = projectLocations([
    { id: 'c', name: 'Cerrada', shortName: 'C', active: false, updatedAt: 'v3' },
    { id: 'b', name: 'Bayamón', shortName: 'B', address: 'Calle 2', active: true, updatedAt: 'v2' },
    { id: 'a', name: 'Arecibo', shortName: 'A', address: null, active: true, updatedAt: 'v1' },
  ], new Map([
    at('a', 'NEEDS_SETUP', ['NO_ELIGIBLE_EMPLOYEES', 'STAFFING_NOT_CONFIGURED', 'COVERAGE_NOT_CONFIGURED']),
    at('b', 'READY'), at('c', 'INACTIVE', ['LOCATION_INACTIVE']),
  ]), new Map([['b', 4]]));
  expect(list.map(l => [l.id, l.state, l.people])).toEqual([['a', 'setup', 0], ['b', 'ready', 4], ['c', 'closed', 0]]);
  expect(list[0].setup).toEqual(['COVERAGE_NOT_CONFIGURED', 'STAFFING_NOT_CONFIGURED', 'NO_ELIGIBLE_EMPLOYEES']);
  expect(list[1]).toMatchObject({ address: 'Calle 2', version: 'v2', setup: [] });
  expect(list[2]).toMatchObject({ address: null, active: false, setup: [] });
});
