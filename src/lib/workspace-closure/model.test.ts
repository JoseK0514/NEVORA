import { expect, it } from '@rstest/core';
import { CLOSURE_REFERENCE, cancelReply, closureReply, newClosureReference, parseClosureCancel, parseClosureCommand, parseOwnerTransfer } from './model';

const operationId = '7C1F3A52-9D4E-4B8A-A6F2-0E5D9C3B1A77';

it('makes references support can read out: CLS- and 8 characters without 0, O, 1 or I', () => {
  for (let i = 0; i < 200; i++) expect(newClosureReference()).toMatch(CLOSURE_REFERENCE);
  expect(newClosureReference(new Uint8Array(8))).toBe('CLS-AAAAAAAA');
});

it('reads the closure commands with exact keys and sizes', () => {
  expect(parseClosureCommand({ operationId, mode: 'now', password: 'p' })).toEqual({ operationId: operationId.toLowerCase(), mode: 'now', password: 'p' });
  expect(parseClosureCommand({ operationId, mode: 'period_end', password: ' spaced ' })?.password).toBe(' spaced ');
  for (const bad of [null, [], { operationId, mode: 'later', password: 'p' }, { operationId, mode: 'now', password: '' },
    { operationId, mode: 'now', password: 'x'.repeat(1025) }, { operationId, mode: 'now' }, { operationId, mode: 'now', password: 'p', extra: 1 },
    { operationId: 'nope', mode: 'now', password: 'p' }]) expect(parseClosureCommand(bad)).toBeNull();
  expect(parseClosureCancel({ operationId })).toEqual({ operationId: operationId.toLowerCase() });
  expect(parseClosureCancel({ operationId, password: 'p' })).toBeNull();
  expect(parseOwnerTransfer({ operationId, expectedVersion: '2030-01-01 00:00:00+00', password: 'p' })).toMatchObject({ expectedVersion: '2030-01-01 00:00:00+00' });
  expect(parseOwnerTransfer({ operationId, expectedVersion: '', password: 'p' })).toBeNull();
  expect(parseOwnerTransfer({ operationId, expectedVersion: 'v', password: 'p', role: 'OWNER' })).toBeNull();
});

it('answers a wrong password with 422, never 401, and an unclear outcome with 202', () => {
  const closure = { reference: 'CLS-7KQ2M9XA', status: 'closed' as const, closesAt: '2030-01-01T00:00:00.000Z' };
  expect(closureReply({ outcome: 'closed', closure, deletionReference: 'DEL-7KQ2M9XA' })).toEqual({ status: 200, body: { state: 'closed', closure, deletion: { reference: 'DEL-7KQ2M9XA' } } });
  expect(closureReply({ outcome: 'closed', closure, deletionReference: null }).body.deletion).toBeNull();
  expect(closureReply({ outcome: 'scheduled', closure: { ...closure, status: 'scheduled' } }).status).toBe(200);
  expect(closureReply({ outcome: 'wrong_password' }).status).toBe(422);
  expect(closureReply({ outcome: 'refused', reason: 'other_owners' })).toEqual({ status: 409, body: { state: 'refused', reason: 'other_owners' } });
  expect(closureReply({ outcome: 'billing_unavailable' })).toEqual({ status: 503, body: { state: 'billing_unavailable' } });
  expect(closureReply({ outcome: 'unknown' })).toEqual({ status: 202, body: { state: 'unknown' } });
  expect(cancelReply({ outcome: 'cancelled' })).toEqual({ status: 200, body: { state: 'cancelled' } });
  expect(cancelReply({ outcome: 'refused', reason: 'too_late' }).status).toBe(409);
  expect(cancelReply({ outcome: 'unknown' }).status).toBe(202);
});
