import { createHash, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { createPunchFixture } from './clocker-punch-fixture';
import { hashPassword } from '../../lib/auth/password';
import { isPublicAccountProof } from '../../lib/auth/public-proof';
import { resetPasswordWithProof } from '../../lib/auth/recovery.server';
import { issueOwnerRecovery, readOwnerClockerPin, setOwnerClockerPin } from '../../lib/native-api/owner-sign-in-help.server';
import type { SessionMutationProof } from '../../lib/shift-changes/types';

// "Help someone sign in" (Phase 2 Owner, Dec 7, 2026), end to end on an owned, disposable PostgreSQL with fictional
// people: the web's assisted recovery and Clocker PIN writer. Nothing is emailed or texted; codes stay in this test.
const proof = (id: string, role: 'OWNER' | 'EMPLOYEE', hash: string): SessionMutationProof => ({
  sessionTokenHash: hash.repeat(64), employee: { id, role, firstName: 'QA', lastName: 'Fictional', primaryLocationId: 'loc-1' },
});
const owner = proof('c34-owner', 'OWNER', 'a'), employee = proof('c34-a', 'EMPLOYEE', 'd');
let f: Awaited<ReturnType<typeof createPunchFixture>>;

beforeEach(async () => {
  f = await createPunchFixture({ companyAccess: true });
  await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'c34-a',now()+interval '1 day')");
  await f.q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) SELECT id,$1,false FROM employees', [await hashPassword('Fictional previous password')]);
});
afterEach(async () => { await f?.db.dispose(); });

it('sets a new Clocker PIN once per operation, never sends it back, and refuses one already in use', async () => {
  const before = await readOwnerClockerPin(owner, 'c34-a', f.db.executor);
  expect(before).toEqual({ status: 200, body: { state: 'ready', employeeId: 'c34-a', configured: true, version: 1 } });
  const op = randomUUID();
  const set = (employeeId: string, pin: string, expectedVersion: number, operationId = randomUUID()) =>
    setOwnerClockerPin(owner, employeeId, { pin, expectedVersion, operationId }, f.db.executor, f.key);
  const saved = await set('c34-a', '8902', 1, op);
  expect(saved).toEqual({ status: 200, body: { state: 'done', version: 2 } });
  // The reply was lost and the app resends the same operation: the same answer, not a version conflict.
  expect(await set('c34-a', '8902', 1, op)).toEqual(saved);
  expect(JSON.stringify(saved)).not.toContain('8902');
  // A new operation from an old view: changed, reload.
  expect((await set('c34-a', '5830', 1)).body).toMatchObject({ state: 'changed' });
  // Two people can't share a PIN in one company.
  expect((await set('c34-b', '8902', 1)).body).toEqual({ state: 'refused', reason: 'pin_taken' });
  // The new PIN works on the Clocker, and the old one doesn't.
  await expect(f.identity(0, '8902')).resolves.toBeTruthy();
  await expect(f.identity(0, '0123')).rejects.toBeTruthy();
  expect((await readOwnerClockerPin(employee, 'c34-b', f.db.executor)).status).toBe(403);
});

it('issues a one-time reset code to hand over in person; a new one retires the last, and only for someone else', async () => {
  const issue = () => issueOwnerRecovery(owner, 'c34-a', 'Checked their badge in person at Calle Loíza.', f.db.executor);
  const first = await issue();
  expect(first.status).toBe(200);
  const body = first.body as { state: string; code: string; expiresAt: string; employeeId: string };
  expect(body).toMatchObject({ state: 'done', employeeId: 'c34-a' });
  expect(isPublicAccountProof(body.code)).toBe(true);
  const minutes = (Date.parse(body.expiresAt) - Date.now()) / 60000;
  expect(minutes).toBeGreaterThan(0);
  expect(minutes).toBeLessThanOrEqual(15);
  // Only a hash is stored; nothing went out by email or text.
  const stored = await f.q('SELECT token_hash FROM password_recovery_proofs WHERE employee_id=$1', ['c34-a']);
  expect(stored.map(r => r.token_hash)).toContain(createHash('sha256').update(body.code).digest('hex'));
  const second = (await issue()).body as { code: string };
  expect(await resetPasswordWithProof(body.code, 'quiet meadows under winter skies', f.db.executor)).toEqual({ state: 'invalid' });
  expect(await resetPasswordWithProof(second.code, 'quiet meadows under winter skies', f.db.executor)).toEqual({ state: 'reset' });
  expect((await issueOwnerRecovery(owner, 'c34-owner', 'Checked my own badge in person.', f.db.executor)).body).toEqual({ state: 'refused', reason: 'self' });
  expect((await issueOwnerRecovery(employee, 'c34-b', 'Checked their badge in person.', f.db.executor))).toEqual({ status: 403, body: { state: 'denied' } });
});
