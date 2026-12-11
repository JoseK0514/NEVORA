import { expect, it } from '@rstest/core';
import type { IssuedStatement } from '@/lib/payroll/issued-statements';
import { PayrollError } from '@/lib/payroll/model';
import { payStubCursor, payStubFailure, payStubFilename, payStubId, projectPayStubs } from './pay-stubs';

const stub = (id: string, payday: string, over: Partial<IssuedStatement> = {}): IssuedStatement => ({
  id, employeeId: 'e1', issuer: 'Fictional Payroll Co', reference: '', startDate: '2035-11-01', endDate: '2035-11-15', payday,
  createdAt: '2035-11-20 12:00:00+00', sha256: 'a'.repeat(64), downloadUrl: `/api/payroll/issued-statements/${id}`, ...over,
});

it('lists only the person’s own stubs, newest payday first, without the web’s download path', () => {
  const stubs = projectPayStubs([
    stub('11111111-1111-4111-8111-111111111111', '2035-11-20'),
    stub('22222222-2222-4222-8222-222222222222', '2035-12-05', { reference: 'Run 48', createdAt: '2035-12-04T10:00:00Z' }),
    stub('33333333-3333-4333-8333-333333333333', '2035-12-20', { employeeId: 'someone-else' }),
  ], 'e1');
  expect(stubs.map(s => s.id)).toEqual(['22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111']);
  expect(stubs[0]).toEqual({
    id: '22222222-2222-4222-8222-222222222222', issuer: 'Fictional Payroll Co', reference: 'Run 48',
    startDate: '2035-11-01', endDate: '2035-11-15', payday: '2035-12-05', issuedAt: '2035-12-04T10:00:00.000Z', sha256: 'a'.repeat(64),
  });
  expect(stubs[1].reference).toBeNull();
  expect(stubs[1].issuedAt).toBe('2035-11-20T12:00:00.000Z');
  expect(JSON.stringify(stubs)).not.toContain('downloadUrl');
  expect(JSON.stringify(stubs)).not.toContain('employeeId');
});

it('takes only well-formed ids and cursors from the path', () => {
  expect(payStubId('22222222-2222-4222-8222-22222222222A')).toBe('22222222-2222-4222-8222-22222222222a');
  expect(payStubId('../x')).toBeNull();
  expect(payStubId('older')).toBeNull();
  expect(payStubCursor('eyJpZCI6IngifQ')).toBe('eyJpZCI6IngifQ');
  expect(payStubCursor('a.b')).toBeNull();
  expect(payStubCursor('x'.repeat(513))).toBeNull();
});

it('names the file by payday only', () => {
  expect(payStubFilename('2035-12-05')).toBe('pay-stub-2035-12-05.pdf');
  expect(payStubFilename('nope"')).toBe('pay-stub.pdf');
});

it('reads payroll off as turned off and keeps the fixed state set', () => {
  expect(payStubFailure(new PayrollError('PAYROLL_DISABLED', 503))).toEqual({ status: 404, body: { state: 'unsupported' } });
  expect(payStubFailure(new PayrollError('INVALID_INPUT', 400))).toEqual({ status: 400, body: { state: 'invalid' } });
  expect(payStubFailure(new PayrollError('ACCESS_DENIED', 403))).toEqual({ status: 403, body: { state: 'denied' } });
  expect(payStubFailure(new PayrollError('DOCUMENT_UNAVAILABLE', 404))).toEqual({ status: 404, body: { state: 'not_found' } });
  // A stored file whose bytes no longer match its digest is withheld, not served.
  expect(payStubFailure(new PayrollError('DOCUMENT_UNAVAILABLE', 503))).toEqual({ status: 503, body: { state: 'unavailable' } });
  expect(payStubFailure(new Error('boom'))).toEqual({ status: 503, body: { state: 'unavailable' } });
});
