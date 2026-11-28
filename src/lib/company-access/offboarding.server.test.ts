import { beforeEach, expect, it, rs } from '@rstest/core';
import type { SqlExecutor } from '@/lib/notifications/types';
import { readOffboardingWork } from './offboarding.server';
const f = rs.hoisted(() => ({ active: false, allowed: true, profile: true, currentRole: 'OWNER' }));
rs.mock('./operational-scope.server', () => ({ readOperationalAuthority: async () => ({ state: 'ready', role: f.currentRole }), withOperationalCompany: async (_proof: unknown, load: () => Promise<unknown>) => {
  if (!f.allowed) return { state: 'unavailable', reason: 'access_denied' };
  try { return { state: 'ready', data: await load() }; } catch { return { state: 'unavailable', reason: 'read_failed' }; }
} }));
rs.mock('./operational-read.server', () => ({ readOperationalEmployeeProfile: async () => f.profile ? { state: 'ready', data: { profile: { active: f.active } } } : { state: 'unavailable' } }));
rs.mock('@/lib/data/workspaces', () => ({ getWorkspace: async () => ({ id: 'fictional-workspace', timeZone: 'America/Puerto_Rico' }) }));
const proof = (role = 'OWNER') => ({ employee: { id: 'actor', role }, sessionTokenHash: 'a'.repeat(64) }) as never;
beforeEach(() => { f.active = false; f.allowed = true; f.profile = true; f.currentRole = 'OWNER'; });
it('binds all three record sources to the exact person and workspace, retaining inactive records and excluding released assignments', async () => {
  const rows = [{ kind: 'shift', id: 'shift-elsewhere', date: '2030-10-10', location: 'Other place' }, { kind: 'entry', id: 'open', date: '2030-09-04', location: 'Home place' }, { kind: 'correction', id: 'pending', date: '2030-09-04', location: null }];
  const query = rs.fn(async (_statement: { text: string; values: unknown[] }) => rows);
  const result = await readOffboardingWork(proof(), 'specific-person', { query } as unknown as SqlExecutor);
  expect(result).toMatchObject({ state: 'ready', data: { items: rows } });
  const sql = query.mock.calls[0][0] as unknown as { text: string; values: unknown[] };
  expect(sql.values).toEqual(['specific-person', 'fictional-workspace', 'America/Puerto_Rico']);
  for (const predicate of ['sh.employee_id=$1', 't.employee_id=$1', 'r.employee_id=$1', 'l.workspace_id=$2', 'r.workspace_id=$2', 't.clock_out_at IS NULL', 'nevora_pending_time_corrections', 'reviewed_terms_fingerprint', "s.status<>'ARCHIVED'"])
    expect(sql.text).toContain(predicate);
  expect(sql.text).not.toContain('e.active');
});
it.each(['MANAGER', 'EMPLOYEE', 'LEAD'])('refuses %s before reading records', async role => {
  const query = rs.fn();
  expect(await readOffboardingWork(proof(role), 'person', { query } as unknown as SqlExecutor)).toMatchObject({ state: 'unavailable' });
  expect(query).not.toHaveBeenCalled();
});
it('does not read records after access refusal, foreign profile or reactivation', async () => {
  const query = rs.fn(); const ex = { query } as unknown as SqlExecutor;
  f.allowed = false; expect(await readOffboardingWork(proof(), 'person', ex)).toMatchObject({ state: 'unavailable' });
  f.allowed = true; f.profile = false; expect(await readOffboardingWork(proof(), 'person', ex)).toMatchObject({ state: 'unavailable' });
  f.profile = true; f.active = true; expect(await readOffboardingWork(proof(), 'person', ex)).toMatchObject({ state: 'unavailable' });
  expect(query).not.toHaveBeenCalled();
});
it('fails closed for source errors and oversized lists rather than reporting no work', async () => {
  const ex = { query: rs.fn(async () => Array.from({ length: 501 }, () => ({ kind: 'entry', id: 'x', date: '2030-10-10', location: null }))) } as unknown as SqlExecutor;
  expect(await readOffboardingWork(proof(), 'person', ex)).toMatchObject({ state: 'unavailable' });
  expect(await readOffboardingWork(proof(), 'person', { query: async () => { throw Error('down'); } } as unknown as SqlExecutor)).toMatchObject({ state: 'unavailable' });
});

it('refuses a stale Owner proof after current authority becomes Manager', async () => {
  f.currentRole = 'MANAGER';
  const query = rs.fn();
  expect(await readOffboardingWork(proof(), 'person', { query } as unknown as SqlExecutor)).toMatchObject({ state: 'unavailable' });
  expect(query).not.toHaveBeenCalled();
});
