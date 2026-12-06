import {beforeEach, expect, it, rs} from '@rstest/core';
import {createHash} from 'node:crypto';
import {nativeSignIn, nativeSignOut} from './session.server';

const credential = (role = 'EMPLOYEE') => ({id: 'AUDIT-E', first_name: 'Alexandra', last_name: 'Rivera', role, primary_location_id: 'loc-1', active: true,
  password_hash: 'hash', must_change_password: false, updated_at: '2026-12-01 10:00:00+00', password_updated_at: '2026-12-01 10:00:00+00'});
const transaction = rs.fn(async () => [] as unknown[][]);
const executor = () => ({query: rs.fn(), transaction});
const env = {...process.env};
beforeEach(() => { transaction.mockReset(); transaction.mockResolvedValue([]); process.env = {...env, NEXT_PUBLIC_NEVORA_RELEASE_PROFILE: 'first'}; });

it('passes refusals through without creating a session', async () => {
  for (const state of ['invalid', 'busy', 'deleting'] as const) {
    expect(await nativeSignIn('x', 'y', null, {check: async () => ({state}), executor})).toEqual({state});
  }
  const replacement = rs.fn(async () => ({state: 'issued' as const, proof: 'p'.repeat(43), expiresAt: '2026-12-05T12:15:00Z'}));
  const sealRecovery = rs.fn(async (proof: string) => `sealed:${proof.length}`);
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'replace', employee: credential() as never}), executor, replacement: replacement as never, sealRecovery}))
    .toEqual({state: 'password_setup_required', replacementProof: 'sealed:43'});
  expect(replacement).toHaveBeenCalledWith('AUDIT-E', expect.objectContaining({id: 'AUDIT-E'}));
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'replace', employee: credential() as never}), executor, replacement: async () => ({state: 'unavailable'}) as never, sealRecovery}))
    .toEqual({state: 'password_setup_required', replacementProof: null});
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'replace', employee: credential('MANAGER') as never}), executor, replacement: replacement as never, sealRecovery}))
    .toEqual({state: 'role_unsupported'});
  for (const role of ['MANAGER', 'LEAD'])
    expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'verified', employee: credential(role) as never}), executor})).toEqual({state: 'role_unsupported'});
  expect(transaction).not.toHaveBeenCalled();
});

it('commits the guarded session row and returns only the raw token, storing just its digest', async () => {
  const result = await nativeSignIn('audit-e', 'pw', '203.0.113.9', {check: async (id, pw, ip) => { expect([id, pw, ip]).toEqual(['audit-e', 'pw', '203.0.113.9']); return {state: 'verified', employee: credential() as never}; }, executor});
  if (result.state !== 'signed_in') throw Error('expected sign-in');
  expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(result.employee).toEqual({id: 'AUDIT-E', firstName: 'Alexandra', lastName: 'Rivera', role: 'EMPLOYEE'});
  expect(Date.parse(result.expiresAt) - Date.now()).toBeGreaterThan(13.9 * 24 * 3600 * 1000);
  const statements = (transaction.mock.calls[0] as unknown[])[0] as {text: string; values: unknown[]}[];
  const insert = statements.at(-1)!;
  expect(insert.text).toContain('INSERT INTO employee_sessions');
  expect(insert.values[0]).toBe(createHash('sha256').update(result.token).digest('hex'));
  expect(JSON.stringify(statements)).not.toContain(result.token);
});

it('treats a credential change between check and issue as invalid', async () => {
  transaction.mockRejectedValue(new Error('invalid input syntax for type integer: "session_login_changed"'));
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'verified', employee: credential() as never}), executor})).toEqual({state: 'invalid'});
});

it('signs out by deleting only the presented session digest', async () => {
  const query = rs.fn(async () => []);
  await nativeSignOut('B'.repeat(43), {query, transaction} as never);
  expect(query).toHaveBeenCalledWith({text: 'DELETE FROM employee_sessions WHERE token_hash = $1', values: [createHash('sha256').update('B'.repeat(43)).digest('hex')]});
});

it('signs an Owner in through the same guarded session as an Employee', async () => {
  const result = await nativeSignIn('qaowner', 'pw', null, {check: async () => ({state: 'verified', employee: credential('OWNER') as never}), executor});
  expect(result.state).toBe('signed_in');
  if (result.state === 'signed_in') expect(result.employee.role).toBe('OWNER');
});

// Company closure (Jose, Dec 5, 2026): a closed company answers workspace_closed, whether the password check saw it or
// the closing transaction fenced the session insert.
it('answers workspace_closed for a closed company and creates no session', async () => {
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'closed'}), executor})).toEqual({state: 'workspace_closed'});
  expect(transaction).not.toHaveBeenCalled();
  transaction.mockRejectedValue(new Error('invalid input syntax for type integer: "session_workspace_closed"'));
  expect(await nativeSignIn('x', 'y', null, {check: async () => ({state: 'verified', employee: credential() as never}), executor})).toEqual({state: 'workspace_closed'});
  const statements = (transaction.mock.calls[0] as unknown[])[0] as {text: string}[];
  expect(statements.some(s => s.text.includes('session_workspace_closed'))).toBe(true);
});
