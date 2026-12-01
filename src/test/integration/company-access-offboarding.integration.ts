import { randomUUID } from 'node:crypto';
import { expect, it, rs } from '@rstest/core';
import { companyAccessFixture } from './company-access-fixture';
import { readOffboardingWork } from '../../lib/company-access/offboarding.server';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import { submitTimeCorrection, reviewTimeCorrection } from '../../lib/time-corrections/service';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import { updateShift, deleteShift, publishScheduleWithRevision, publishScheduleChanges } from './management-api';
import { currentShiftFingerprintSql, currentShiftTermsSql } from '../../lib/data/shift-change-release';
rs.mock('server-only', () => ({}));

it.each(['revision', 'legacy'] as const)('keeps %s assignments open through held reassignment and deletion until publication', async mode => {
  const f = await setup();
  try {
    await f.q(`UPDATE employees SET active=true WHERE id='target';
      INSERT INTO employee_location_eligibility VALUES('other','loc-1');
      INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time)
        SELECT e||'-'||d,e,d,'00:00','24:00' FROM unnest(ARRAY['target','other']) e CROSS JOIN generate_series(0,6) d;`);
    if (mode === 'revision') expect((await publishScheduleWithRevision({locationId:'loc-1',weekStart:'2090-01-02',managerId:'owner'},f.db.executor)).published).toBe(true);
    else await f.q("UPDATE schedules SET status='PUBLISHED' WHERE id='offboarding-a'; UPDATE shifts SET legacy_is_published=true WHERE id='follow-a'");
    await f.q("UPDATE employees SET active=false WHERE id='target'");
    const shifts = async () => {
      const result = await readOffboardingWork(f.owner,'target',f.db.executor);
      if (result.state !== 'ready') throw Error('Offboarding unavailable');
      return result.data.items.filter(item => item.kind === 'shift');
    };
    expect((await shifts()).map(s=>s.id).sort()).toEqual(['follow-a','follow-b']);
    await updateShift({shiftId:'follow-a',employeeId:'other',date:'2090-01-03',startTime:'08:00',endTime:'09:00',actorEmployeeId:'owner'},f.db.executor);
    expect(await shifts()).toEqual(expect.arrayContaining([expect.objectContaining({id:'follow-a',publishWeek:'2090-01-02'})]));
    await deleteShift('follow-a','owner',f.db.executor);
    expect(await shifts()).toEqual(expect.arrayContaining([expect.objectContaining({id:'follow-a',publishWeek:'2090-01-02'})]));
    expect((await publishScheduleChanges({weekStart:'2090-01-02',managerId:'owner'},f.db.executor)).published).toBe(true);
    expect((await shifts()).map(s=>s.id)).toEqual(['follow-b']);
    await deleteShift('follow-b','owner',f.db.executor);
    expect(await shifts()).toEqual([]);
  } finally { await f.db.dispose(); }
});

it('keeps leave conflicts and unreviewed callouts open, honors exact legacy releases and published released snapshots', async () => {
  const f=await setup();
  try {
    await f.q(`UPDATE schedules SET status='PUBLISHED' WHERE id='offboarding-a';
      UPDATE shifts SET legacy_is_published=true WHERE id='follow-a';
      INSERT INTO shift_callouts(id,shift_id,employee_id,reason_code,status) VALUES('offboarding-callout','follow-a','target','OTHER','PENDING');
      INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES('offboarding-leave','target','2090-01-04','2090-01-04','APPROVED')`);
    const ids=async()=>{const result=await readOffboardingWork(f.owner,'target',f.db.executor);if(result.state!=='ready')throw Error('Offboarding unavailable');return result.data.items.filter(i=>i.kind==='shift').map(i=>i.id).sort();};
    expect(await ids()).toEqual(['follow-a','follow-b']);
    await f.q(`UPDATE shift_callouts c SET status='APPROVED',assignment_episode_id=sh.assignment_episode_id,
      reviewed_terms_fingerprint=${currentShiftFingerprintSql()},source_terms=${currentShiftTermsSql()}
      FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id WHERE c.shift_id=sh.id AND c.id='offboarding-callout'`);
    expect(await ids()).toEqual(['follow-b']);
    await f.q("UPDATE shifts SET start_time='07:00' WHERE id='follow-a'");
    expect(await ids()).toEqual(['follow-a','follow-b']);
    await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
      VALUES('offboarding-release','2090-01-02',1,'CALLOUT','owner');
      INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
      VALUES('offboarding-released-row','offboarding-release','follow-a','offboarding-a','loc-1','target','2090-01-03','07:00','09:00',true)`);
    expect(await ids()).toEqual(['follow-b']);
    await f.q("DELETE FROM shifts WHERE id='follow-a'");
    expect(await ids()).toEqual(['follow-b']);
  } finally { await f.db.dispose(); }
});

it('uses an older owning week for future published work and lets its latest empty revision close it', async () => {
  const f=await setup();
  try {
    await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
      VALUES('offboarding-old-week','2020-01-06',1,'PUBLISH','owner');
      INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
      VALUES('offboarding-old-row','offboarding-old-week','removed-future-shift','removed-schedule','loc-1','target','2090-01-05','07:00','09:00')`);
    const before=await readOffboardingWork(f.owner,'target',f.db.executor);
    expect(before).toMatchObject({state:'ready',data:{items:expect.arrayContaining([expect.objectContaining({id:'removed-future-shift',publishWeek:'2020-01-06'})])}});
    await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
      VALUES('offboarding-empty-week','2020-01-06',2,'PUBLISH','owner')`);
    const after=await readOffboardingWork(f.owner,'target',f.db.executor);
    expect(after.state).toBe('ready');
    if(after.state==='ready')expect(after.data.items.some(i=>i.id==='removed-future-shift')).toBe(false);
  } finally { await f.db.dispose(); }
});

async function setup() {
  const f = await companyAccessFixture();
  try {
    await f.q(`INSERT INTO employee_location_eligibility VALUES('target','loc-1'),('target','loc-2');
      INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('other','Other','QA','555004','EMPLOYEE','loc-1');
      INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'target',clock_timestamp()+interval '1 hour');
      INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES
        ('offboarding-a','loc-1','2090-01-02','DRAFT','owner'),('offboarding-b','loc-2','2090-01-02','DRAFT','owner');
      INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES
        ('follow-a','offboarding-a','target','2090-01-03','08:00','09:00'),
        ('follow-b','offboarding-b','target','2090-01-04','08:00','09:00'),
        ('other-shift','offboarding-a','other','2090-01-05','08:00','09:00');
      INSERT INTO clocker_devices(id,location_id,name) VALUES('offboarding-device','loc-2','Owned device');
      INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,status) VALUES
        ('follow-open','target','loc-2','offboarding-device',clock_timestamp()-interval '2 hours','CLOCKED_IN')`);
    const worker: SessionMutationProof = { employee: { id: 'target', firstName: 'Target', lastName: 'QA', role: 'EMPLOYEE', primaryLocationId: 'loc-1' }, sessionTokenHash: 'd'.repeat(64) };
    const pending = await submitTimeCorrection(worker, { operationId: randomUUID(), kind: 'MISSING_ENTRY', locationId: 'loc-2', proposedStartAt: '2026-09-23T12:00:00Z', proposedEndAt: '2026-09-23T13:00:00Z', reason: 'Fictional offboarding correction' }, f.db.executor);
    if (pending.status !== 'pending') throw Error('Pending correction fixture failed');
    await f.q("UPDATE employees SET active=false WHERE id='target'");
    return { ...f, pending };
  } catch (error) { await f.db.dispose(); throw error; }
}

it('reopened inactive-person follow-up reads all locations, exact records and cleared work without changing history', async () => {
  const f = await setup();
  try {
    const result = await readOffboardingWork(f.owner, 'target', f.db.executor);
    expect(result.state).toBe('ready');
    if (result.state !== 'ready') throw Error(`Offboarding SQL unavailable: ${result.reason}`);
    expect(result.data.items.map(item => item.id).sort()).toEqual([f.pending.requestId, 'follow-a', 'follow-b', 'follow-open'].sort());
    expect(result.data.items.some(item => item.id === 'other-shift')).toBe(false);
    expect(result.data.items.find(item => item.id === 'follow-b')?.location).toBeTruthy();
    // The owning workflows resolve work. The projection itself performs no mutation.
    const declined = await reviewTimeCorrection(f.owner, { operationId: randomUUID(), requestId: f.pending.requestId, expectedRevision: f.pending.revision, decision: 'REJECT', note: 'Fictional review complete' }, f.db.executor);
    expect(declined.status).toBe('rejected');
    await f.q("UPDATE shifts SET employee_id='other' WHERE id IN ('follow-a','follow-b'); UPDATE time_entries SET clock_out_at=clock_timestamp(),status='CLOCKED_OUT' WHERE id='follow-open'");
    const cleared = await readOffboardingWork(f.owner, 'target', f.db.executor);
    expect(cleared).toMatchObject({ state: 'ready', data: { items: [] } });
    expect(await f.q("SELECT id FROM time_entries WHERE id='follow-open'")).toEqual([{ id: 'follow-open' }]);
    expect(await f.q('SELECT id::text FROM time_correction_requests WHERE id=$1', [f.pending.requestId])).toEqual([{ id: f.pending.requestId }]);
    expect(f.sqlFailures).toEqual([]);
  } finally { await f.db.dispose(); }
});

it('offboarding denies Company and location Managers, active/missing people, stale Owner proof and expired sessions', async () => {
  const f = await setup();
  try {
    expect((await readOffboardingWork(f.manager, 'target', f.db.executor)).state).toBe('unavailable');
    const scope = await readOwnerOperationalScope(f.owner, 'manager', f.db.executor);
    if (scope.state !== 'ready') throw Error('Scope fixture failed');
    const c = scope.data.current;
    expect((await assignOperationalScope(f.owner, 'manager', { action: 'ASSIGN', operationId: randomUUID(), expectedEmployeeVersion: c.employeeUpdatedAt, expectedRoleGeneration: c.roleGeneration, expectedScopeRevision: c.scopeRevision, scope: { mode: 'LOCATIONS', locationIds: ['loc-1'] } }, f.db.executor)).state).toBe('saved');
    expect((await readOffboardingWork(f.manager, 'target', f.db.executor)).state).toBe('unavailable');
    expect((await readOffboardingWork({ ...f.manager, employee: { ...f.manager.employee, role: 'OWNER' } }, 'target', f.db.executor)).state).toBe('unavailable');
    expect((await readOffboardingWork(f.owner, 'missing-person', f.db.executor)).state).toBe('unavailable');
    expect((await readOffboardingWork(f.owner, 'other', f.db.executor)).state).toBe('unavailable');
    await f.q("UPDATE employee_sessions SET expires_at=clock_timestamp()-interval '1 minute' WHERE employee_id='owner'");
    expect((await readOffboardingWork(f.owner, 'target', f.db.executor)).state).toBe('unavailable');
  } finally { await f.db.dispose(); }
});
