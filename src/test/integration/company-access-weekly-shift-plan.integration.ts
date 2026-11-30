import { expect, it, rs } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import { readWeeklyShiftPlan, saveWeeklyShiftPlan } from '../../lib/data/weekly-shift-plan.server';
import { companyAccessFixture } from './company-access-fixture';
rs.mock('server-only', () => ({}));

it('preserves per-location private drafts, atomically blocks stale writes and refuses out-of-scope locations', async () => {
  const f = await companyAccessFixture();
  const ex = f.db.executor;
  const employee = { employee: { id: 'target', role: 'EMPLOYEE' as const, firstName: 'Target', lastName: 'QA', primaryLocationId: 'loc-1' }, sessionTokenHash: 'c'.repeat(64) };
  const week = '2026-11-30';
  const next = '2026-12-07';
  const target = (locationId: string, startTime: string, expectedRevision = 0) => ({ locationId, expectedRevision,
    rows: [{ days: [6], startTime, endTime: '14:00', people: 2, positionId: null }] });
  const command = { weekStart: week, locations: [target('loc-1', '09:00'), target('loc-2', '10:00')] };
  try {
    await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('c',64),'target',now()+interval '1 hour')");
    const before = await f.q('SELECT * FROM shifts ORDER BY id');
    expect(await saveWeeklyShiftPlan(f.owner, command, ex)).toEqual({ status: 'saved', revisions: { 'loc-1': 1, 'loc-2': 1 } });
    expect(await saveWeeklyShiftPlan(f.owner, command, ex)).toEqual({ status: 'saved', revisions: { 'loc-1': 1, 'loc-2': 1 } });
    expect(await saveWeeklyShiftPlan(f.owner, { ...command, locations: [target('loc-1', '11:00', 1), target('loc-2', '12:00')] }, ex))
      .toEqual({ status: 'changed' });
    expect(await f.q('SELECT * FROM shifts ORDER BY id')).toEqual(before);
    const reload = await readWeeklyShiftPlan(f.owner, week, ex);
    if (reload.state !== 'ready') throw new Error('Expected a saved draft');
    expect(reload.data.locations.map(place => [place.id, place.revision, place.rows[0]?.startTime]).sort())
      .toEqual([['loc-1', 1, '09:00'], ['loc-2', 1, '10:00']]);
    expect(await readWeeklyShiftPlan(f.owner, next, ex)).toMatchObject({ state: 'ready', data: { locations: [{ revision: 0 }, { revision: 0 }] } });
    const concurrent = await Promise.all(['11:00', '12:00'].map(time =>
      saveWeeklyShiftPlan(f.owner, { weekStart: week, locations: [target('loc-1', time, 1)] }, ex)));
    expect(concurrent.map(result => result.status).sort()).toEqual(['changed', 'saved']);
    const context = await readOwnerOperationalScope(f.owner, f.manager.employee.id, ex);
    if (context.state !== 'ready') throw new Error('Expected Owner scope');
    const current = context.data.current;
    const changed = await assignOperationalScope(f.owner, f.manager.employee.id, {
      action: 'ASSIGN', operationId: randomUUID(), expectedEmployeeVersion: current.employeeUpdatedAt,
      expectedScopeRevision: current.scopeRevision, expectedRoleGeneration: current.roleGeneration,
      scope: { mode: 'LOCATIONS', locationIds: ['loc-1'] },
    }, ex);
    expect(changed.state).toBe('saved');
    expect(await readWeeklyShiftPlan(f.manager, week, ex)).toMatchObject({ state: 'ready', data: { locations: [{ id: 'loc-1' }] } });
    expect(await saveWeeklyShiftPlan(f.manager, { weekStart: week, locations: [target('loc-2', '13:00', 1)] }, ex))
      .toEqual({ status: 'access' });
    expect(await readWeeklyShiftPlan(employee, week, ex)).toMatchObject({ state: 'unavailable', reason: 'access_denied' });
  } finally {
    await f.db.dispose();
  }
});
