import {previewBuildWeek,readBuildWeek,saveBuildWeek,movePlanOpening,savedPrivateDraft} from '../../lib/data/build-week.server';
import {assignPlanOpening,changeOwnPlanRequest,readOwnPlanRequests,readPlanPeople} from '../../lib/data/schedule-plan-requests.server';
import {readOwnerSaturdayCoverage} from '../../lib/data/schedule-saturday-coverage.server';
import { randomUUID, createECDH, createHash } from 'node:crypto';
import { sqlSubscriptionRepository } from '../../lib/data/push-subscriptions';
import { sqlDeliveryRepository } from '../../lib/data/push-deliveries';
import { sqlNotificationStateRepository } from '../../lib/data/notification-state';
import { encryptSubscriptionMaterial } from '../../lib/notifications/installation';
import { loadWorkspaceNotificationConfig } from '../../lib/notifications/config';
import { runDispatch } from '../../lib/notifications/worker';
import { businessDate, localDateTimeToInstant } from '../../lib/business-time';
import { addDays } from '../../lib/date-utils';
import { afterAll, beforeAll, expect, it, rs } from '@rstest/core';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import { executeOpenShift, listClaimableOpenShifts, readManagedOpenShifts } from '../../lib/data/open-shifts.server';
import {readPortalNotificationList} from '../../lib/data/portal-notification-list.server';
import { readToday } from '../../lib/data/today.server';
import { projectOwnerToday } from '../../lib/native-api/owner';
import { readOwnerPublishReview } from '../../lib/native-api/owner-schedule.server';
import { readEmployeeSchedule } from '../../lib/data/employee-schedule';
import { readEmployeeWeeklyReview } from '../../lib/data/employee-weekly-review.server';
import {readTimecards} from '../../lib/timecards/service';
import { mutateSchedulingRestrictions } from '../../lib/data/scheduling-restrictions.server';
import { readOpenShiftOwnerConfirmation, saveOpenShiftOwnerConfirmation } from '../../lib/data/open-shift-policy.server';
import { publishScheduleChanges, publishScheduleWithRevision as publishRevision } from '../../lib/data/publication-revisions';
import { deleteShift, getShiftForManagement, updateShift } from '../../lib/data/schedules';
import { readSchedulePendingChanges } from '../../lib/company-access/operational-read.server';
import { OpenShiftOwnerConfirmationError } from '../../lib/scheduling/open-shifts';
import { PublicationLocationMoveError } from '../../lib/scheduling/pending-changes';
import type { SqlExecutor } from '../../lib/notifications/types';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import { applyWorkforceCommand } from '../../lib/workforce/settings.server';
import {publishScheduleWithRevision} from './management-api';
import { configured, fictionalProfile } from '../fixtures/shift-changes';
import { companyAccessFixture, grantFixtureWorkforcePermission } from './company-access-fixture';

rs.mock('server-only', () => ({}));

let f: Awaited<ReturnType<typeof companyAccessFixture>>;
const employee = (id: string, token: string): SessionMutationProof => ({
  employee: {id, firstName: id, lastName: 'QA', role: 'EMPLOYEE', primaryLocationId: 'loc-1'},
  sessionTokenHash: token.repeat(64),
});
const first = employee('target', 'c');
const second = employee('other', 'd');
const post = (date: string, locationId = 'loc-1') => ({
  kind: 'post' as const, id: randomUUID(), locationId, positionId: 'barista', date, startTime: '08:00', endTime: '12:00',
});
const claim = (id: string) => ({kind: 'claim' as const, id});

async function createOpenShiftFixture(standalone = false) {
  const original = process.env.FUEL_TEST_DATABASE_URL!;
  const database = new URL(original);
  if (standalone) database.pathname += '_' + randomUUID().slice(0,8);
  let f: Awaited<ReturnType<typeof companyAccessFixture>>;
  try {
    if (standalone) process.env.FUEL_TEST_DATABASE_URL=database.href;
    f=await companyAccessFixture({database:'exchange'});
  } finally {
    process.env.FUEL_TEST_DATABASE_URL=original;
  }
  try {
    await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('other','Other','QA','555004','EMPLOYEE','loc-1');
      INSERT INTO employee_sessions(token_hash,employee_id,expires_at)
      VALUES(repeat('c',64),'target',clock_timestamp()+interval '1 hour'),
            (repeat('d',64),'other',clock_timestamp()+interval '1 hour');
      INSERT INTO positions(id,workspace_id,name) VALUES('barista','workspace-fuel','Barista');
      INSERT INTO employee_positions VALUES('target','barista'),('other','barista');
      INSERT INTO employee_location_eligibility VALUES('target','loc-1'),('target','loc-2'),('other','loc-1');
      INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time)
        SELECT e.id||d,e.id,d,'00:00','24:00' FROM employees e CROSS JOIN generate_series(0,6) d WHERE e.id IN ('target','other');`);
    await f.q(`INSERT INTO employee_scheduling_settings(employee_id,target_weekly_hours,maximum_weekly_hours,operational_rule_profile)
      VALUES('target',40,40,$1),('other',40,40,$1)`, [JSON.stringify(fictionalProfile())]);
    return f;
  } catch (error) {
    await f.db.dispose();
    throw error;
  }
}
beforeAll(async () => { f=await createOpenShiftFixture(); });
afterAll(async () => f?.db.dispose());

it('keeps approved request history tied to the latest published hours', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor, week='2036-03-03';
    const row={locationId:'loc-1',date:week,startTime:'09:00',endTime:'11:00',positionId:'barista',people:1};
    const preview=await previewBuildWeek(f.owner,week,[row],ex);
    await saveBuildWeek(f.owner,week,[row],preview.version,randomUUID(),ex);
    const [opening]=(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings;
    await movePlanOpening(f.owner,opening.id,'REQUESTS',ex);
    await changeOwnPlanRequest(first,opening.id,'REQUEST',ex);
    await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),request:true,confirmWarnings:true},ex);
    await publishScheduleWithRevision({weekStart:week,locationId:'loc-1',managerId:f.owner.employee.id},ex);
    const [assignment]=await f.q<{id:string}>("SELECT id FROM shifts WHERE employee_id='target' AND date=$1",[week]);
    const shift=(await getShiftForManagement(assignment.id,ex))!;
    await updateShift({shiftId:assignment.id,expectedReviewVersion:shift.reviewVersion,employeeId:first.employee.id,date:week,
      startTime:'10:00',endTime:'13:00',actorEmployeeId:f.owner.employee.id,proof:f.owner},ex);
    const request=async()=>(await readOwnPlanRequests(first,true,ex)).find(item=>item.id===opening.id);
    expect(await request()).toMatchObject({published:true,scheduledAssignment:{startTime:'09:00',endTime:'11:00'}});
    await publishScheduleChanges({weekStart:week,managerId:f.owner.employee.id,proof:f.owner},ex);
    expect(await request()).toMatchObject({published:true,startTime:'09:00',endTime:'11:00',scheduledAssignment:{startTime:'10:00',endTime:'13:00'}});
  } finally {
    await f.db.dispose();
  }
});

it('reports an outstanding applicant’s lost qualification before the Owner submits approval', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor, week='2036-03-10';
    const row={locationId:'loc-1',date:week,startTime:'09:00',endTime:'11:00',positionId:'barista',people:1};
    const preview=await previewBuildWeek(f.owner,week,[row],ex);
    await saveBuildWeek(f.owner,week,[row],preview.version,randomUUID(),ex);
    const [opening]=(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings;
    await movePlanOpening(f.owner,opening.id,'REQUESTS',ex);
    await changeOwnPlanRequest(first,opening.id,'REQUEST',ex);
    await f.q("DELETE FROM employee_positions WHERE employee_id=$1 AND position_id='barista'",[first.employee.id]);
    try {
      expect((await readPlanPeople(f.owner,week,['loc-1'],ex)).applicants).toMatchObject([
        {openingId:opening.id,employeeId:first.employee.id,approvalBlocker:'POSITION_INELIGIBLE'},
      ]);
      await expect(assignPlanOpening(f.owner,{openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),request:true,confirmWarnings:true},ex))
        .rejects.toMatchObject({code:'POSITION_INELIGIBLE'});
      expect((await readOwnPlanRequests(first,true,ex)).find(item=>item.id===opening.id)?.requestState).toBe('PENDING');
    } finally {
      await f.q("INSERT INTO employee_positions VALUES($1,'barista')",[first.employee.id]);
    }
    expect((await readPlanPeople(f.owner,week,['loc-1'],ex)).applicants[0]).toMatchObject({approvalBlocker:null});
    await movePlanOpening(f.owner,opening.id,'CLOSED',ex);
  } finally {
    await f.db.dispose();
  }
});

it('needs a captured schedule before posting or claiming in a legacy week with Owner confirmation', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor, week='2036-03-17';
    const old=post(week), next=post(week);
    await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('legacy-open-revision','loc-1',$1,'PUBLISHED','owner')",[week]);
    expect(await executeOpenShift(f.owner,old,ex)).toMatchObject({state:'posted'});
    await saveOpenShiftOwnerConfirmation(f.owner,true,ex);
    try {
      expect(await executeOpenShift(f.owner,next,ex)).toMatchObject({state:'ineligible',reason:'PUBLICATION_REVIEW_REQUIRED'});
      expect((await listClaimableOpenShifts(first,ex)).some(item=>item.id===old.id)).toBe(false);
      expect(await executeOpenShift(first,claim(old.id),ex)).toMatchObject({state:'ineligible',reason:'PUBLICATION_REVIEW_REQUIRED'});
      await publishScheduleChanges({weekStart:week,managerId:f.owner.employee.id,proof:f.owner},ex);
      expect((await listClaimableOpenShifts(first,ex)).some(item=>item.id===old.id)).toBe(true);
      expect(await executeOpenShift(f.owner,next,ex)).toMatchObject({state:'posted'});
    } finally {
      await saveOpenShiftOwnerConfirmation(f.owner,false,ex);
    }
  } finally {
    await f.db.dispose();
  }
});

it('gives one assignment to the first of two concurrent eligible claimants', async () => {
  const posting = post('2035-10-02');
  expect(await executeOpenShift(f.owner, posting, f.db.executor)).toEqual({state: 'posted', id: posting.id});
  expect(await executeOpenShift(f.owner, posting, f.db.executor)).toEqual({state: 'posted', id: posting.id});
  expect(await listClaimableOpenShifts(first, f.db.executor)).toMatchObject([{id: posting.id, state: 'open'}]);
  expect(await listClaimableOpenShifts(second, f.db.executor)).toHaveLength(1);

  let arrivals = 0;
  let release!: () => void;
  const both = new Promise<void>(resolve => { release = resolve; });
  const synchronized: SqlExecutor = {...f.db.executor, mutationTransaction: async statements => {
    if (++arrivals === 2) release();
    await both;
    return f.db.executor.transaction(statements);
  }};
  const results = await Promise.all([first, second].map(actor => executeOpenShift(actor, claim(posting.id), synchronized)));
  expect(results.map(result => result.state).sort()).toEqual(['claimed', 'filled']);
  const winner = results[0].state === 'claimed' ? first : second;
  const receipt = results.find(result => result.state === 'claimed')!;
  expect(await f.q('SELECT id,employee_id FROM shifts WHERE date=$1', [posting.date]))
    .toEqual([{id: receipt.assignmentId, employee_id: winner.employee.id}]);
  expect(await readEmployeeSchedule(winner, '2035-10-01', f.db.executor))
    .toMatchObject({shifts: [{id: receipt.assignmentId}]});
  expect(await f.q("SELECT source_type,source_id FROM schedule_publication_revisions WHERE source_id=$1", [posting.id]))
    .toEqual([{source_type: 'OPEN_SHIFT', source_id: posting.id}]);
  expect(await listClaimableOpenShifts(first, f.db.executor)).toEqual([]);
});

it('returns the same assignment after the transaction response is lost', async () => {
  const posting = post('2035-10-03');
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  const transport: SqlExecutor = {...f.db.executor, mutationTransaction: async statements => {
    await f.db.executor.transaction(statements);
    throw new Error('Connection closed after commit');
  }};
  expect(await executeOpenShift(first, claim(posting.id), transport)).toEqual({state: 'outcome_unknown', id: posting.id});
  const rows = await f.q('SELECT id FROM shifts WHERE date=$1', [posting.date]);
  expect(rows).toHaveLength(1);
  const notifications = await f.q('SELECT id FROM notifications ORDER BY id');
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor))
    .toEqual({state: 'claimed', id: posting.id, assignmentId: rows[0].id, visibility: 'published'});
  expect(await f.q('SELECT id FROM shifts WHERE date=$1', [posting.date])).toEqual(rows);
  expect(await f.q('SELECT id FROM notifications ORDER BY id')).toEqual(notifications);
});

it('rejects a Manager whose publishing grant is revoked between admission and the write', async () => {
  const scope = await readOwnerOperationalScope(f.owner, 'manager', f.db.executor);
  expect(scope.state).toBe('ready');
  if (scope.state !== 'ready') throw new Error('Manager scope fixture unavailable');
  const assigned = await assignOperationalScope(f.owner, 'manager', {
    operationId: randomUUID(), expectedScopeRevision: scope.data.current.scopeRevision,
    expectedEmployeeVersion: scope.data.current.employeeUpdatedAt,
    expectedRoleGeneration: scope.data.current.roleGeneration, action: 'ASSIGN',
    scope: {mode: 'LOCATIONS', locationIds: ['loc-1']},
  }, f.db.executor);
  expect(assigned.state).toBe('saved');
  const posting = post('2035-10-04');
  expect(await executeOpenShift(f.manager, posting, f.db.executor)).toEqual({state: 'forbidden'});
  await grantFixtureWorkforcePermission(f, 'PUBLISH_SCHEDULE', 'loc-1');
  expect(await executeOpenShift(f.manager, {...posting, locationId: 'loc-2'}, f.db.executor)).toEqual({state: 'forbidden'});
  expect(await executeOpenShift(f.manager, posting, f.db.executor)).toEqual({state: 'posted', id: posting.id});
  expect(await readManagedOpenShifts(f.manager, f.db.executor))
    .toMatchObject({locations: [{id: 'loc-1'}], shifts: expect.arrayContaining([expect.objectContaining({id: posting.id, state: 'open'})])});
  const revoke = async () => {
    expect((await applyWorkforceCommand(f.owner, {kind: 'PERMISSION', employeeId: 'manager',
      permission: 'PUBLISH_SCHEDULE', locationId: 'loc-1', granted: false, expectedRevision: 1,
      operationId: randomUUID(),
    }, f.db.executor)).state).toBe('saved');
  };
  const revoked: SqlExecutor = {...f.db.executor, mutationTransaction: async statements => {
    await revoke();
    return f.db.executor.transaction(statements);
  }};
  const withdraw = {kind: 'withdraw', id: posting.id};
  expect(await executeOpenShift(f.manager, withdraw, revoked)).toEqual({state: 'forbidden'});
  expect(await executeOpenShift(f.manager, post('2035-10-05'), f.db.executor)).toEqual({state: 'forbidden'});
  expect(await readManagedOpenShifts(f.manager, f.db.executor)).toEqual({locations: [], positions: [], shifts: []});
  expect(await executeOpenShift(f.owner, withdraw, f.db.executor)).toEqual({state: 'withdrawn', id: posting.id});
  expect(await executeOpenShift(f.owner, withdraw, f.db.executor)).toEqual({state: 'withdrawn', id: posting.id});
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toEqual({state: 'withdrawn', id: posting.id});
  expect(await f.q('SELECT id FROM shifts WHERE date=$1', [posting.date])).toEqual([]);
});

it('does not publish an existing draft and retains the assignment for the normal publish flow', async () => {
  const posting = post('2035-10-09');
  await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('draft-open','loc-1','2035-10-08','DRAFT','owner')");
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  await f.q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('other-draft','draft-open','other','2035-10-09','08:00','12:00')");
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'claimed', visibility: 'draft'});
  expect(await f.q("SELECT status FROM schedules WHERE id='draft-open'")).toEqual([{status: 'DRAFT'}]);
  expect(await f.q("SELECT source_id FROM schedule_publication_revisions WHERE source_id=$1", [posting.id])).toEqual([]);
  expect(await f.q("SELECT employee_id FROM shifts WHERE schedule_id='draft-open' ORDER BY employee_id"))
    .toEqual([{employee_id: 'other'}, {employee_id: 'target'}]);
});

it('does not pick up a posting that expired at its start time', async () => {
  const posting = post('2035-10-10');
  await f.q(`INSERT INTO manager_open_shifts(workspace_id,id,location_id,position_id,date,start_time,end_time,time_zone,starts_at,posted_by,posted_at)
    VALUES('workspace-fuel',$1,'loc-1','barista','2020-01-01','08:00','12:00','America/Puerto_Rico','2020-01-01T12:00Z','owner','2019-12-30T12:00Z')`, [posting.id]);
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toEqual({state: 'expired', id: posting.id});
  expect(await executeOpenShift(f.owner, {kind: 'withdraw', id: posting.id}, f.db.executor)).toEqual({state: 'expired', id: posting.id});
});

it('rechecks eligibility after listing and hides postings the employee cannot claim', async () => {
  const posting = post('2035-11-15', 'loc-2');
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  expect((await listClaimableOpenShifts(first, f.db.executor)).map(shift => shift.id)).toContain(posting.id);
  expect((await listClaimableOpenShifts(second, f.db.executor)).map(shift => shift.id)).not.toContain(posting.id);

  await f.q("DELETE FROM employee_location_eligibility WHERE employee_id='target' AND location_id='loc-2'");
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'ineligible', reason: 'LOCATION_NOT_ELIGIBLE'});
  await f.q("INSERT INTO employee_location_eligibility VALUES('target','loc-2'); DELETE FROM employee_positions WHERE employee_id='target'");
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'ineligible', reason: 'POSITION_INELIGIBLE'});
  await f.q("INSERT INTO employee_positions VALUES('target','barista')");
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('cross-location','loc-1','2035-11-12','PUBLISHED','owner');
    INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('overlap','cross-location','target','2035-11-15','08:00','12:00')`);
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'ineligible', reason: 'SHIFT_OVERLAP'});
  await f.q("DELETE FROM shifts WHERE id='overlap'; UPDATE employee_scheduling_settings SET maximum_weekly_hours=3 WHERE employee_id='target'");
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'ineligible', reason: 'MAX_WEEKLY_HOURS'});

  await f.q("UPDATE employee_scheduling_settings SET maximum_weekly_hours=40 WHERE employee_id='target'");
  const approvedWhileWaiting: SqlExecutor = {...f.db.executor, mutationTransaction: async statements => {
    await f.q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status)
      VALUES('approved-while-claiming','target','2035-11-15','2035-11-15','APPROVED')`);
    return f.db.executor.transaction(statements);
  }};
  expect(await executeOpenShift(first, claim(posting.id), approvedWhileWaiting)).toMatchObject({state: 'ineligible', reason: 'APPROVED_TIME_OFF'});
  expect((await listClaimableOpenShifts(first, f.db.executor)).map(shift => shift.id)).not.toContain(posting.id);
  expect(await f.q('SELECT assignment_id FROM manager_open_shifts WHERE id=$1', [posting.id])).toEqual([{assignment_id: null}]);
});

it('honors a firm approved restriction even when normal availability allows the shift', async () => {
  const posting = post('2036-01-07');
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  await mutateSchedulingRestrictions(f.owner, first.employee.id, {
    kind: 'SET', operationId: randomUUID(), expectedRevision: 0, effectiveWeek: '2036-01-07',
    reason: 'Recorded agreement', unavailable: [{dayOfWeek: 1, startTime: '00:00', endTime: '24:00'}],
  }, f.db.executor);
  expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'ineligible', reason: 'AGREED_RESTRICTION'});
  expect((await listClaimableOpenShifts(first, f.db.executor)).map(shift => shift.id)).not.toContain(posting.id);
});

it('publishes the claimed assignment without releasing unrelated held changes', async () => {
  const posting = post('2035-10-04', 'loc-2');
  await f.q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time)
    SELECT 'held-open-test',id,'other','2035-10-05','08:00','12:00' FROM schedules
    WHERE location_id='loc-1' AND week_start='2035-10-01'`);
  const stamp = await f.q("SELECT updated_at FROM schedules WHERE location_id='loc-1' AND week_start='2035-10-01'");
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  const result = await executeOpenShift(first, claim(posting.id), f.db.executor);
  expect(result.state).toBe('claimed');
  if (result.state !== 'claimed') throw new Error('Claim unavailable');
  const captured = await f.q(`SELECT rs.source_shift_id FROM schedule_publication_revision_shifts rs
    JOIN schedule_publication_revisions r ON r.id=rs.revision_id WHERE r.source_id=$1`, [posting.id]);
  expect(captured).toContainEqual({source_shift_id: result.assignmentId});
  expect(captured).not.toContainEqual({source_shift_id: 'held-open-test'});
  expect(await f.q("SELECT updated_at FROM schedules WHERE location_id='loc-1' AND week_start='2035-10-01'")).toEqual(stamp);
});

it('rolls back the claim receipt if the assignment write fails', async () => {
  const posting = post('2035-11-27', 'loc-2');
  expect((await executeOpenShift(f.owner, posting, f.db.executor)).state).toBe('posted');
  const failing: SqlExecutor = {...f.db.executor, mutationTransaction: async statements => {
    const index = statements.findIndex(statement => statement.text.startsWith('INSERT INTO shifts'));
    return f.db.executor.transaction([...statements.slice(0, index + 1), {text: 'SELECT 1/0', values: []}, ...statements.slice(index + 1)]);
  }};
  await expect(executeOpenShift(first, claim(posting.id), failing)).rejects.toMatchObject({code: '22012'});
  expect(await f.q('SELECT assignment_id,claimed_by FROM manager_open_shifts WHERE id=$1', [posting.id]))
    .toEqual([{assignment_id: null, claimed_by: null}]);
  expect(await f.q('SELECT id FROM shifts WHERE date=$1', [posting.date])).toEqual([]);
  expect((await executeOpenShift(first, claim(posting.id), f.db.executor)).state).toBe('claimed');
});

it('saves a private two-location plan once and closes losing requests only when the last spot is filled', async () => {
  const week='2035-11-05';
  const rows=[
    {locationId:'loc-1',date:'2035-11-06',startTime:'08:00',endTime:'12:00',positionId:'barista',people:1},
    {locationId:'loc-2',date:'2035-11-08',startTime:'08:00',endTime:'12:00',positionId:'barista',people:2},
  ];
  const preview=await previewBuildWeek(f.owner,week,rows,f.db.executor);
  expect(preview.review.total).toBe(3);
  const operationId=randomUUID();
  const lost:SqlExecutor={...f.db.executor,mutationTransaction:async statements=>{
    await f.db.executor.transaction(statements);
    throw new Error('Saved before reply was lost');
  }};
  expect(await saveBuildWeek(f.owner,week,rows,preview.version,operationId,lost)).toEqual({added:3});
  expect(await saveBuildWeek(f.owner,week,rows,preview.version,operationId,f.db.executor)).toEqual({added:3});
  expect((await previewBuildWeek(f.owner,week,rows,f.db.executor)).review.rows).toMatchObject([
    {assigned:0,private:1,requests:0,add:0},{assigned:0,private:2,requests:0,add:0},
  ]);
  const {snapshot}=await readBuildWeek(f.owner,week,undefined,f.db.executor);
  expect(snapshot.openings).toHaveLength(2);
  expect(await readOwnPlanRequests(first,true,f.db.executor)).toEqual([]);
  const opening=snapshot.openings.find(item=>item.locationId==='loc-1')!;
  await movePlanOpening(f.owner,opening.id,'REQUESTS',f.db.executor);
  await expect(changeOwnPlanRequest(first,opening.id,'REQUEST',f.db.executor)).resolves.toBeUndefined();
  await expect(changeOwnPlanRequest(second,opening.id,'REQUEST',f.db.executor)).resolves.toBeUndefined();
  const attempts=[first,second].map(who=>assignPlanOpening(f.owner,{
    openingId:opening.id,employeeId:who.employee.id,operationId:randomUUID(),request:true,confirmWarnings:true,
  },f.db.executor));
  const completed=await Promise.allSettled(attempts);
  expect(completed.map(item=>item.status).sort()).toEqual(['fulfilled','rejected']);
  const selected=completed[0].status==='fulfilled'?first:second;
  const unselected=selected===first?second:first;
  expect(await readOwnPlanRequests(selected,true,f.db.executor)).toMatchObject([{id:opening.id,requestState:'APPROVED',published:false}]);
  expect(await readOwnPlanRequests(unselected,true,f.db.executor)).toMatchObject([{id:opening.id,requestState:'FILLED',published:false}]);
  expect((await previewBuildWeek(f.owner,week,[rows[0]],f.db.executor)).review.rows[0]).toMatchObject({assigned:1,private:0,requests:0,add:0});
  expect(await f.q('SELECT employee_id FROM shifts WHERE date=$1',[rows[0].date])).toEqual([{employee_id:selected.employee.id}]);
  expect(await readEmployeeSchedule(selected,week,f.db.executor)).toMatchObject({shifts:[]});
  await publishScheduleWithRevision({weekStart:week,locationId:'loc-1',managerId:f.owner.employee.id},f.db.executor);
  expect(await readOwnPlanRequests(selected,true,f.db.executor)).toMatchObject([{id:opening.id,requestState:'APPROVED',published:true}]);
  expect((await readEmployeeSchedule(selected,week,f.db.executor)).shifts).toHaveLength(1);
});

it('keeps a new opening and a live withdrawal available after 150 closed requests',async()=>{
 const ex=f.db.executor, openingId=randomUUID(), worker=employee('request-history-worker','e');
 const proof={...worker,sessionTokenHash:'e'.repeat(63)+'0'};
 await ex.transaction([
  {text:"INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES($1,'History','QA','555004','EMPLOYEE','loc-1')",values:[proof.employee.id]},
  {text:"INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($2,$1,clock_timestamp()+interval '1 hour')",values:[proof.employee.id,proof.sessionTokenHash]},
  {text:"INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",values:[proof.employee.id]},
  {text:`INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time)
    SELECT $1||d,$1,d,'00:00','24:00' FROM generate_series(0,6) d`,values:[proof.employee.id]},
  {text:'INSERT INTO employee_scheduling_settings(employee_id,target_weekly_hours,maximum_weekly_hours,operational_rule_profile) VALUES($1,40,40,$2)',values:[proof.employee.id,JSON.stringify(fictionalProfile())]},
 ]);
 await f.q(`WITH history AS (
   INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   SELECT 'workspace-fuel',md5('closed-history-'||i)::uuid,'loc-1','2039-11-07','2039-11-08','08:00','12:00',
     '2039-11-08 08:00:00-04','America/Puerto_Rico',1,0,'CLOSED','owner' FROM generate_series(1,150) i
   RETURNING workspace_id,id
 ) INSERT INTO schedule_plan_requests(workspace_id,opening_id,employee_id,state)
   SELECT workspace_id,id,$1,'CLOSED' FROM history`,[proof.employee.id]);
 await f.q(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   VALUES('workspace-fuel',$1,'loc-1','2039-11-07','2039-11-09','08:00','12:00','2039-11-09 08:00:00-04','America/Puerto_Rico',1,1,'REQUESTS','owner')`,[openingId]);
 const listed=async()=>(await readOwnPlanRequests(proof,true,ex)).find(row=>row.id===openingId);
 expect(await listed()).toMatchObject({requestable:true,requestState:null});
 await changeOwnPlanRequest(proof,openingId,'REQUEST',ex);
 expect(await listed()).toMatchObject({requestState:'PENDING'});
 await changeOwnPlanRequest(proof,openingId,'WITHDRAW',ex);
 expect(await listed()).toMatchObject({requestable:true,requestState:'WITHDRAWN'});
});

it('edits private draft terms once, preserves request and other-location spots, and rejects stale and oversized edits', async () => {
  const executor=f.db.executor, week='2035-11-19';
  const original={locationId:'loc-1',date:week,startTime:'08:00',endTime:'12:00',positionId:'barista',people:2};
  const requestRow={...original,date:'2035-11-24',people:1};
  const otherRow={...original,locationId:'loc-2'};
  const rows=[original,requestRow,otherRow];
  const firstReview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,firstReview.version,randomUUID(),executor);
  const before=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  const request=before.find(item=>item.date===requestRow.date)!;
  await movePlanOpening(f.owner,request.id,'REQUESTS',executor);
  await changeOwnPlanRequest(first,request.id,'REQUEST',executor);
  const read=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  const draft=savedPrivateDraft(week,read,'loc-1')!;
  const pendingBefore=await readOwnPlanRequests(first,true,executor);
  expect(pendingBefore.find(item=>item.id===request.id)?.requestState).toBe('PENDING');
  expect(draft.rows).toEqual([{days:[0],startTime:'08:00',endTime:'12:00',positionId:'barista',people:2}]);

  const edited={...original,startTime:'09:00',endTime:'13:00',people:40};
  await expect(previewBuildWeek(f.owner,week,[{...edited,people:41}],executor,draft.revision)).rejects.toThrow('INVALID_WEEK_PLAN');
  await expect(previewBuildWeek(f.owner,week,[edited,otherRow],executor,draft.revision)).rejects.toThrow('INVALID_WEEK_PLAN');
  const reviewed=await previewBuildWeek(f.owner,week,[edited],executor,draft.revision);
  expect(reviewed.review).toMatchObject({total:40,retiredDrafts:[{count:2}]});
  const operation=randomUUID();
  const save=()=>saveBuildWeek(f.owner,week,[edited],reviewed.version,operation,executor,'reconcile',draft.revision);
  expect(await save()).toEqual({added:40,removed:2});
  expect(await save()).toEqual({added:40,removed:2});
  await expect(previewBuildWeek(f.owner,week,[edited],executor,draft.revision)).rejects.toThrow('BUILD_WEEK_CHANGED');
  const after=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  expect(after).toHaveLength(3);
  expect(after.find(item=>item.id===request.id)).toMatchObject({state:'REQUESTS',remaining:1});
  expect(after.find(item=>item.locationId==='loc-2')).toEqual(before.find(item=>item.locationId==='loc-2'));
  expect(savedPrivateDraft(week,after,'loc-1')?.rows).toEqual([
    {days:[0],startTime:'09:00',endTime:'13:00',positionId:'barista',people:40},
  ]);
  expect(await readOwnPlanRequests(first,true,executor)).toEqual(pendingBefore);
});

it('blocks a short turnaround, asks for overtime review and leaves other requests pending while a spot remains', async () => {
  const executor=f.db.executor, week='2035-12-17';
  const rows=[{locationId:'loc-1',date:week,startTime:'08:00',endTime:'10:00',positionId:'barista',people:2}];
  const preview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,preview.version,randomUUID(),executor);
  const [opening]=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  await movePlanOpening(f.owner,opening.id,'REQUESTS',executor);
  await changeOwnPlanRequest(first,opening.id,'REQUEST',executor);
  await changeOwnPlanRequest(second,opening.id,'REQUEST',executor);
  await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('rest-prev-week','loc-2','2035-12-10','DRAFT','owner')");
  await f.q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('rest-prev-shift','rest-prev-week','target','2035-12-16','20:00','23:00')");
  const profile={...fictionalProfile(),minimumRest:configured({minutes:660,timeBasis:'ELAPSED'}),
    projectedOvertime:configured({weeklyMinutes:60,timeBasis:'ELAPSED',routing:'MANAGER_REVIEW'})};
  await f.q('UPDATE employee_scheduling_settings SET operational_rule_profile=$1 WHERE employee_id=$2',[JSON.stringify(profile),first.employee.id]);
  try {
    const command={openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),request:true};
    await expect(assignPlanOpening(f.owner,{...command,confirmWarnings:true},executor)).rejects.toMatchObject({
      code:'MIN_REST',details:{actualRestMinutes:540,requiredRestMinutes:660,previousEndLocal:'2035-12-16T23:00',nextStartLocal:'2035-12-17T08:00'},
    });
    expect((await readOwnPlanRequests(first,true,executor)).find(row=>row.id===opening.id)?.requestState).toBe('PENDING');
    await f.q("UPDATE shifts SET end_time='20:30' WHERE id='rest-prev-shift'");
    expect(await assignPlanOpening(f.owner,{...command,confirmWarnings:false},executor)).toMatchObject({
      status:'warnings',codes:['AVAILABILITY_NOT_SUBMITTED','PROJECTED_OVERTIME_REVIEW'],
    });
    expect(await assignPlanOpening(f.owner,{...command,confirmWarnings:true},executor)).toEqual({status:'saved'});
    expect((await readOwnPlanRequests(second,true,executor)).find(row=>row.id===opening.id)).toMatchObject({requestState:'PENDING',remaining:1});
    expect(await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:second.employee.id,operationId:randomUUID(),
      request:true,confirmWarnings:true},executor)).toEqual({status:'saved'});
  } finally {
    await f.q('UPDATE employee_scheduling_settings SET operational_rule_profile=$1 WHERE employee_id=$2',[JSON.stringify(fictionalProfile()),first.employee.id]);
  }
});


it('reduces a posted opening under its week lock and keeps applicants pending until the remaining spot is filled', async () => {
  const executor=f.db.executor, week='2035-12-03';
  const rows=[{locationId:'loc-1',date:week,startTime:'09:00',endTime:'11:00',positionId:'barista',people:3}];
  const firstReview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,firstReview.version,randomUUID(),executor);
  const [opening]=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  await movePlanOpening(f.owner,opening.id,'REQUESTS',executor);
  for (const employee of [first,second]) await changeOwnPlanRequest(employee,opening.id,'REQUEST',executor);
  await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),
    request:true,confirmWarnings:true},executor);

  const reduced=[{...rows[0],people:2}];
  const review=await previewBuildWeek(f.owner,week,reduced,executor);
  const operationId=randomUUID();
  await saveBuildWeek(f.owner,week,reduced,review.version,operationId,executor);
  await saveBuildWeek(f.owner,week,reduced,review.version,operationId,executor);
  expect((await readOwnPlanRequests(second,true,executor)).find(row=>row.id===opening.id))
    .toMatchObject({requestState:'PENDING',remaining:1});

  const third=employee('third-plan-applicant','f');
  await f.q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('third-plan-applicant','Third','QA','555008','EMPLOYEE','loc-1')");
  await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('f',64),'third-plan-applicant',now()+interval '1 hour')");
  await f.q("INSERT INTO employee_positions VALUES('third-plan-applicant','barista'); INSERT INTO employee_location_eligibility VALUES('third-plan-applicant','loc-1')");
  await f.q("INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) SELECT 'third-'||d,'third-plan-applicant',d,'00:00','24:00' FROM generate_series(0,6)d");
  await f.q("INSERT INTO employee_scheduling_settings(employee_id,target_weekly_hours,maximum_weekly_hours,operational_rule_profile) VALUES('third-plan-applicant',40,40,$1)",
    [JSON.stringify(fictionalProfile())]);
  await changeOwnPlanRequest(third,opening.id,'REQUEST',executor);
  await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:second.employee.id,operationId:randomUUID(),
    request:true,confirmWarnings:true},executor);
  expect((await readOwnPlanRequests(third,true,executor)).find(row=>row.id===opening.id))
    .toMatchObject({requestState:'FILLED',remaining:0});
  expect(await f.q('SELECT employee_id FROM shifts WHERE date=$1 ORDER BY employee_id DESC',[week])).toEqual([{employee_id:first.employee.id},{employee_id:second.employee.id}]);
});

it('keeps an unpublished assignment off employee timecards on a pre-revision published week', async () => {
  const executor=f.db.executor, week='2026-09-28', period={startDate:week,endDate:'2026-10-04'};
  await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('legacy-held','loc-1',$1,'PUBLISHED','owner')",[week]);
  const [before]=await f.q('SELECT count(*)::int AS count FROM schedule_publication_revisions WHERE week_start=$1',[week]);
  expect(before.count).toBe(0);
  const rows=[{locationId:'loc-1',date:week,startTime:'09:00',endTime:'11:00',positionId:'barista',people:1}];
  const preview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,preview.version,randomUUID(),executor);
  const [opening]=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  async function outcomes() {
    const cards=await readTimecards(second,period,executor);
    if (cards.state!=='ready') throw new Error('Unable to read fixture employee timecards');
    const entry=cards.cards.find(item=>item.card.employeeId===second.employee.id);
    if (!entry) throw new Error('Fixture employee is missing');
    return entry.card.shiftOutcomes??[];
  }
  expect(await outcomes()).toEqual([]);
  expect(await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:second.employee.id,operationId:randomUUID(),
    request:false,confirmWarnings:true},executor)).toEqual({status:'saved'});
  expect(await outcomes()).toEqual([]);
  await publishScheduleWithRevision({weekStart:week,locationId:'loc-1',managerId:f.owner.employee.id},executor);
  expect(await outcomes()).toMatchObject([{date:week,status:'UNRESOLVED'}]);
});


it('keeps both applicants active when two matching postings are reduced to one and then closed', async () => {
  const executor=f.db.executor, week='2035-12-24';
  const rows=[{locationId:'loc-1',date:week,startTime:'09:00',endTime:'11:00',positionId:'barista',people:1}];
  const save=async(mode:'reconcile'|'add-one')=>{
    const preview=await previewBuildWeek(f.owner,week,rows,executor);
    return saveBuildWeek(f.owner,week,rows,preview.version,randomUUID(),executor,mode);
  };
  await save('add-one');
  await save('add-one');
  const [one,two]=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  await movePlanOpening(f.owner,one.id,'REQUESTS',executor);
  await movePlanOpening(f.owner,two.id,'REQUESTS',executor);
  await changeOwnPlanRequest(first,one.id,'REQUEST',executor);
  await changeOwnPlanRequest(second,two.id,'REQUEST',executor);
  expect(await save('reconcile')).toEqual({added:0,removed:1});
  const [remaining]=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  expect(remaining.remaining).toBe(1);
  expect((await readPlanPeople(f.owner,week,['loc-1'],executor)).applicants)
    .toMatchObject([{openingId:remaining.id,employeeId:first.employee.id},{openingId:remaining.id,employeeId:second.employee.id}]);
  for (const [applicant,original] of [[first,one],[second,two]] as const)
    expect((await readOwnPlanRequests(applicant,true,executor)).find(item=>item.id===original.id)?.requestState).toBe('PENDING');
  await movePlanOpening(f.owner,remaining.id,'CLOSED',executor);
  for (const [applicant,original] of [[first,one],[second,two]] as const)
    expect((await readOwnPlanRequests(applicant,true,executor)).find(item=>item.id===original.id)?.requestState).toBe('CLOSED');
});

it('offers only requestable plan openings and keeps history when eligibility changes', async () => {
  const executor=f.db.executor, week='2036-02-04', worker=employee('plan-eligible','9');
  await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
    VALUES('plan-eligible','Plan','QA','5550123','EMPLOYEE','loc-1');
    INSERT INTO employee_sessions(token_hash,employee_id,expires_at)
    VALUES(repeat('9',64),'plan-eligible',clock_timestamp()+interval '1 hour');
    INSERT INTO positions(id,workspace_id,name) VALUES('qa-lead-position','workspace-fuel','Shift Lead');
    INSERT INTO employee_positions VALUES('plan-eligible','barista');
    INSERT INTO employee_location_eligibility VALUES('plan-eligible','loc-1');
    INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time)
      SELECT 'plan-eligible-'||d,'plan-eligible',d,'00:00','24:00' FROM generate_series(0,6) d;
    INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status)
      VALUES('plan-approved-leave','plan-eligible','2036-02-05','2036-02-05','APPROVED');
    INSERT INTO schedules(id,location_id,week_start,status,created_by)
      VALUES('plan-commitments','loc-2','2036-02-04','DRAFT','owner');
    INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES
      ('plan-overlap','plan-commitments','plan-eligible','2036-02-06','08:30','10:30'),
      ('plan-short-rest','plan-commitments','plan-eligible','2036-02-06','20:00','23:00');`);
  await f.q('INSERT INTO employee_scheduling_settings(employee_id,operational_rule_profile) VALUES($1,$2)',[
    worker.employee.id,JSON.stringify({...fictionalProfile(),minimumRest:configured({minutes:660,timeBasis:'ELAPSED'})}),
  ]);
  await mutateSchedulingRestrictions(f.owner,worker.employee.id,{
    kind:'SET',operationId:randomUUID(),expectedRevision:0,effectiveWeek:week,reason:'Agreed hours',
    unavailable:[{dayOfWeek:1,startTime:'00:00',endTime:'09:00'}],
  },executor);

  const rows=Array.from({length:7},(_,i)=>({
    date:`2036-02-${String(i+4).padStart(2,'0')}`,locationId:i===5?'loc-2':'loc-1',
    positionId:i===4?'qa-lead-position':'barista',startTime:'08:00',endTime:'10:00',people:1,
  }));
  const preview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,preview.version,randomUUID(),executor);
  const openings=(await readBuildWeek(f.owner,week,undefined,executor)).snapshot.openings;
  for (const opening of openings) await movePlanOpening(f.owner,opening.id,'REQUESTS',executor);
  const byDate=(date:string)=>openings.find(opening=>opening.date===date)!;
  const available=byDate('2036-02-10');
  const listed=async()=>(await readOwnPlanRequests(worker,true,executor)).filter(row=>openings.some(opening=>opening.id===row.id));

  expect(await listed()).toMatchObject([{id:available.id,requestState:null,requestable:true}]);
  const blockers=['AGREED_RESTRICTION','APPROVED_TIME_OFF','SHIFT_OVERLAP','MIN_REST'];
  for (const [i,code] of blockers.entries()) await expect(
    changeOwnPlanRequest(worker,byDate(rows[i].date).id,'REQUEST',executor),
  ).rejects.toMatchObject({code});
  for (const i of [4,5]) await expect(
    changeOwnPlanRequest(worker,byDate(rows[i].date).id,'REQUEST',executor),
  ).rejects.toThrow('build_week_changed');

  await changeOwnPlanRequest(worker,available.id,'REQUEST',executor);
  await changeOwnPlanRequest(worker,available.id,'WITHDRAW',executor);
  const newLeave:SqlExecutor={...executor,mutationTransaction:async statements=>{
    await f.q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status)
      VALUES('plan-new-leave','plan-eligible','2036-02-10','2036-02-10','APPROVED')`);
    return executor.transaction(statements);
  }};
  await expect(changeOwnPlanRequest(worker,available.id,'REQUEST',newLeave)).rejects.toThrow('build_week_changed');
  expect(await listed()).toMatchObject([{id:available.id,requestState:'WITHDRAWN',requestable:false}]);
  await expect(changeOwnPlanRequest(worker,available.id,'REQUEST',executor)).rejects.toMatchObject({code:'APPROVED_TIME_OFF'});
});

it('shows the Owner a Saturday coverage note with complete published history and removes it when covered', async () => {
  const executor=f.db.executor, week='2036-02-18', previous='2036-02-11';
  const candidates=[employee('saturday-target','6'),employee('saturday-overnight','7')];
  await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
    ('saturday-target','Coverage','QA','5550131','EMPLOYEE','loc-1'),
    ('saturday-overnight','Overnight','QA','5550132','EMPLOYEE','loc-1');
    INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES
    (repeat('6',64),'saturday-target',clock_timestamp()+interval '1 hour'),
    (repeat('7',64),'saturday-overnight',clock_timestamp()+interval '1 hour');
    INSERT INTO employee_positions VALUES('saturday-target','barista'),('saturday-overnight','barista');
    INSERT INTO employee_location_eligibility VALUES
      ('saturday-target','loc-1'),('saturday-target','loc-2'),('saturday-overnight','loc-1');
    INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time)
      SELECT e.id||d,e.id,d,'00:00','24:00' FROM employees e CROSS JOIN generate_series(0,6) d
      WHERE e.id IN ('saturday-target','saturday-overnight')`);
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES
    ('saturday-prior-home','loc-1',$1,'DRAFT','owner'),
    ('saturday-prior-second','loc-2',$1,'DRAFT','owner')`,[previous]);
  await f.q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES
    ('saturday-prior-weekday','saturday-prior-second','saturday-target','2036-02-12','08:00','12:00'),
    ('saturday-prior-overnight','saturday-prior-home','saturday-overnight','2036-02-15','22:00','02:00')`);
  const rows=[
    {date:'2036-02-18',locationId:'loc-1',positionId:'barista',startTime:'08:00',endTime:'10:00',people:2},
    {date:'2036-02-23',locationId:'loc-1',positionId:'barista',startTime:'08:00',endTime:'10:00',people:1},
  ];
  const preview=await previewBuildWeek(f.owner,week,rows,executor);
  await saveBuildWeek(f.owner,week,rows,preview.version,randomUUID(),executor);
  const {snapshot:{openings:[weekday,saturday]}}=await readBuildWeek(f.owner,week,undefined,executor);
  for(const opening of [weekday,saturday])await movePlanOpening(f.owner,opening.id,'REQUESTS',executor);
  for(const worker of candidates)await changeOwnPlanRequest(worker,weekday.id,'REQUEST',executor);
  const read=(proof=f.owner)=>readOwnerSaturdayCoverage(proof,week,['loc-1'],executor);
  await publishScheduleWithRevision({weekStart:previous,locationId:'loc-1',managerId:f.owner.employee.id},executor);
  expect(await read()).toEqual([]);
  await publishScheduleWithRevision({weekStart:previous,locationId:'loc-2',managerId:f.owner.employee.id},executor);
  expect(await read(candidates[0])).toEqual([]);
  expect(await read(f.manager)).toEqual([]);
  const notes=await read();
  expect(notes).toEqual([{openingId:saturday.id,people:[{id:candidates[0].employee.id,name:'Coverage QA'}]}]);
  await assignPlanOpening(f.owner,{
    openingId:saturday.id,employeeId:candidates[0].employee.id,operationId:randomUUID(),request:false,confirmWarnings:true,
  },executor);
  expect(await read()).toEqual([]);
});

it.each([true, false])('reserves a claim for the Owner when enabled (already published=%s)', async alreadyPublished => {
  const posting = post(alreadyPublished ? '2036-03-04' : '2035-12-11');
  const weekStart = alreadyPublished ? '2036-03-03' : '2035-12-10';
  if (alreadyPublished) {
    await f.q("INSERT INTO schedules(id,location_id,week_start,created_by) VALUES('publish-before-claim','loc-1',$1,'owner')", [weekStart]);
    await f.q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('published-before-claim','publish-before-claim','other',$1,'08:00','12:00')", [weekStart]);
    expect(await publishRevision({ locationId: 'loc-1', weekStart, managerId: 'owner', proof: f.owner }, f.db.executor)).toMatchObject({published: true});
  }
  expect(await readOpenShiftOwnerConfirmation(f.owner, f.db.executor)).toBe(false);
  await expect(saveOpenShiftOwnerConfirmation(first, true, f.db.executor)).rejects.toThrow();
  await saveOpenShiftOwnerConfirmation(f.owner, true, f.db.executor);
  try {
    expect(await executeOpenShift(f.owner, posting, f.db.executor)).toMatchObject({state: 'posted'});
    const receipt = await executeOpenShift(first, claim(posting.id), f.db.executor);
    expect(receipt).toMatchObject({state: 'claimed', visibility: 'pending'});
    const today = await readToday(f.owner, f.db.executor);
    expect(today).toMatchObject({state:'ready',pendingOpenShiftClaims:1});
    if(today.state==='ready') expect(projectOwnerToday(today).pendingOpenShiftClaims).toBe(1);
    const review = await readOwnerPublishReview(f.owner, weekStart, f.db.executor, async () => null);
    expect(review).toMatchObject({status:200,body:{hasChanges:true,people:expect.arrayContaining([
      expect.objectContaining({employeeId:first.employee.id,added:expect.arrayContaining([
        expect.objectContaining({date:posting.date,startTime:'08:00',endTime:'12:00',locationId:'loc-1'})
      ])})
    ])}});
    expect(await f.q("SELECT id FROM notifications WHERE source_kind='SCHEDULE' AND source_id=$1 AND employee_id=$2 AND purpose='EVENT'",[weekStart,first.employee.id])).toHaveLength(0);
    if (receipt.state !== 'claimed') throw new Error('Claim did not commit');
    expect((await readEmployeeSchedule(first, weekStart, f.db.executor)).shifts.map(shift => shift.id)).not.toContain(receipt.assignmentId);
    expect((await listClaimableOpenShifts(first, f.db.executor)).find(shift => shift.id === posting.id))
      .toMatchObject({state: 'filled', pendingOwnerConfirmation: true});
    expect((await listClaimableOpenShifts(second, f.db.executor)).find(shift => shift.id === posting.id)).toBeUndefined();
    expect(await f.q('SELECT source_shift_id FROM schedule_publication_revision_shifts WHERE source_shift_id=$1', [receipt.assignmentId])).toEqual([]);
    expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toEqual(receipt);
    expect(await executeOpenShift(second, claim(posting.id), f.db.executor)).toEqual({state: 'filled', id: posting.id});
    await saveOpenShiftOwnerConfirmation(f.owner, false, f.db.executor);
    expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toEqual(receipt);
    const input = {locationId: 'loc-1', weekStart, managerId: 'owner', proof: f.owner, strictLocation: true};
    if (!alreadyPublished) {
      expect((await applyWorkforceCommand(f.owner, {kind: 'PERMISSION', employeeId: 'manager',
        permission: 'PUBLISH_SCHEDULE', locationId: 'loc-1', granted: true, expectedRevision: 2,
        operationId: randomUUID(),
      }, f.db.executor)).state).toBe('saved');
      await expect(publishRevision({ ...input, proof: f.manager, managerId: 'manager' }, f.db.executor))
        .rejects.toBeInstanceOf(OpenShiftOwnerConfirmationError);
    }
    const ex=f.db.executor, subscriptions=sqlSubscriptionRepository(ex);
    const environment=(await loadWorkspaceNotificationConfig(process.env,ex)).environment;
    const deliveries=sqlDeliveryRepository(environment,ex), key=Buffer.alloc(32,3);
    const enrollment={employeeId:first.employee.id,installationHash:createHash('sha256').update('open-shift-fictional-'+weekStart).digest('hex'),environment,
      endpointFingerprint:'open-shift-fictional-'+weekStart,encryptedMaterial:'temporary',sessionHash:first.sessionTokenHash,
      generation:randomUUID(),expectedGeneration:null,expiresAt:null};
    const pair=createECDH('prime256v1');pair.setPrivateKey(Buffer.alloc(32,1));
    enrollment.encryptedMaterial=encryptSubscriptionMaterial({endpoint:'https://fcm.googleapis.com/fcm/send/FICTIONAL-never-contact',expirationTime:null,
      keys:{p256dh:pair.getPublicKey().toString('base64url'),auth:Buffer.alloc(16,2).toString('base64url')}},key,enrollment);
    await subscriptions.enroll(enrollment);
    const result = alreadyPublished
      ? await publishScheduleChanges(input, f.db.executor)
      : await publishRevision(input, f.db.executor);
    expect(result.published).toBe(true);
    expect(await readToday(f.owner,f.db.executor)).toMatchObject({state:'ready',pendingOpenShiftClaims:0});
    const alerts = await f.q("SELECT id,type,action_href FROM notifications WHERE source_kind='SCHEDULE' AND source_id=$1 AND employee_id=$2 AND purpose='EVENT' AND cancelled_at IS NULL",[weekStart,first.employee.id]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].action_href).toContain('/app/schedule');
    if (alreadyPublished) {
      // Real SQL enrollment, intent materialization and worker source rechecks;
      // the only replaced boundary is the provider transport. No network sends.
      const config={...await loadWorkspaceNotificationConfig({PUSH_ENVIRONMENT:environment},ex),featureEnabled:true,deliveryEnabled:true,
        testDeliveryEnabled:true,testAccountIds:[first.employee.id],subscriptionEncryptionKey:key.toString('base64url')};
      const observed=new Date(), day=businessDate(observed,config.policy.timeZone);
      let deliveryNow=new Date(localDateTimeToInstant(`${day}T12:00`,config.policy.timeZone));
      if(deliveryNow>observed) deliveryNow=new Date(localDateTimeToInstant(`${addDays(day,-1)}T12:00`,config.policy.timeZone));
      await f.q("UPDATE notifications SET due_at=$2::timestamptz-interval '1 second' WHERE id=$1",[alerts[0].id,deliveryNow.toISOString()]);
      await deliveries.materialize([String(alerts[0].id)]);
      await f.q("UPDATE push_deliveries SET status='retry_pending' WHERE notification_id=$1",[alerts[0].id]);
      let sent=0;
      const deps={executor:ex,config,clock:()=>deliveryNow,subscriptions,deliveries,state:sqlNotificationStateRepository(ex),
        sender:{send:async()=>{sent++;return {kind:'accepted' as const};}}};
      const report=await runDispatch({mode:'retry',deps});
      expect(report,JSON.stringify({report,notification:await f.q('SELECT push_state,environment FROM notifications WHERE id=$1',[alerts[0].id]),deliveries:await f.q('SELECT status,error_class,next_attempt_at FROM push_deliveries WHERE notification_id=$1',[alerts[0].id])})).toMatchObject({claimed:1,accepted:1});
      expect(sent).toBe(1);
      expect(await runDispatch({mode:'retry',deps})).toMatchObject({claimed:0,accepted:0});
      expect(sent).toBe(1);
    }
    expect((await readEmployeeSchedule(first, weekStart, f.db.executor)).shifts.map(shift => shift.id)).toContain(receipt.assignmentId);
    expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toMatchObject({state: 'claimed', visibility: 'published'});
    expect((await listClaimableOpenShifts(first, f.db.executor)).find(shift => shift.id === posting.id)).toBeUndefined();
  } finally {
    await saveOpenShiftOwnerConfirmation(f.owner, false, f.db.executor);
  }
});

it('keeps a location move private until the Owner publishes both ends together', async () => {
  const weekStart = '2036-01-07';
  const date = '2036-01-08';
  await f.q("INSERT INTO schedules(id,location_id,week_start,created_by) VALUES('move-source','loc-1',$1,'owner')", [weekStart]);
  await f.q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('move-shift','move-source','target',$1,'08:00','12:00')", [date]);
  const proof = f.owner;
  const publish = { weekStart, managerId: 'owner', proof };
  const before = (await publishRevision({ ...publish, locationId: 'loc-1' }, f.db.executor)).revision!;
  const shift = (await getShiftForManagement('move-shift', f.db.executor))!;
  const move = { shiftId: shift.id, expectedReviewVersion: shift.reviewVersion, employeeId: 'target', locationId: 'loc-2',
    date, startTime: '08:00', endTime: '12:00', actorEmployeeId: 'owner', proof };
  expect(await updateShift(move, f.db.executor)).toBe(true);
  const staged = await readSchedulePendingChanges(proof, { weekStart, locationId: 'loc-1' }, f.db.executor);
  expect(staged).toMatchObject({state: 'ready', data: {hasLocationMoves: true, changedShiftIds: ['move-shift']}});
  await expect(publishScheduleChanges({ ...publish, locationId: 'loc-1', strictLocation: true }, f.db.executor))
    .rejects.toBeInstanceOf(PublicationLocationMoveError);
  await expect(publishScheduleChanges(publish, f.db.executor)).rejects.toBeInstanceOf(PublicationLocationMoveError);
  expect(await f.q('SELECT location_id FROM schedule_publication_revision_shifts WHERE revision_id=$1 AND source_shift_id=$2', [before.id, shift.id]))
    .toEqual([{location_id: 'loc-1'}]);
  const after = (await publishScheduleChanges({ ...publish, draftLocationIds: ['loc-2'] }, f.db.executor)).revision!;
  expect(await f.q('SELECT location_id FROM schedule_publication_revision_shifts WHERE revision_id=$1 AND source_shift_id=$2', [after.id, shift.id]))
    .toEqual([{location_id: 'loc-2'}]);
});

it('clears a reservation when the Owner removes the pending assignment', async () => {
  const posting = post('2036-01-15');
  await saveOpenShiftOwnerConfirmation(f.owner, true, f.db.executor);
  try {
    expect(await executeOpenShift(f.owner, posting, f.db.executor)).toEqual({state: 'posted', id: posting.id});
    const receipt = await executeOpenShift(first, claim(posting.id), f.db.executor);
    expect(receipt).toMatchObject({state: 'claimed', visibility: 'pending'});
    if (receipt.state !== 'claimed') throw new Error('Claim did not commit');
    const shift = (await getShiftForManagement(receipt.assignmentId, f.db.executor))!;
    expect(await deleteShift(shift.id, f.owner, f.db.executor, shift.reviewVersion)).toBe(true);
    expect(await executeOpenShift(first, claim(posting.id), f.db.executor)).toEqual({state: 'withdrawn', id: posting.id});
    expect((await listClaimableOpenShifts(first, f.db.executor)).find(row => row.id === posting.id)).toBeUndefined();
    expect((await readManagedOpenShifts(f.owner, f.db.executor)).shifts.find(row => row.id === posting.id))
      .toMatchObject({state: 'withdrawn'});
  } finally {
    await saveOpenShiftOwnerConfirmation(f.owner, false, f.db.executor);
  }
});

it('rejects a 41st exact-window opening without a receipt and preserves independent windows', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor, week='2037-01-05';
    const row={locationId:'loc-1',date:week,startTime:'08:00',endTime:'12:00',positionId:'barista',people:40};
    const save=async(rows:typeof row[],mode:'reconcile'|'add-one'='reconcile',operation=randomUUID(),planWeek=week)=>{
      const review=await previewBuildWeek(f.owner,planWeek,rows,ex);
      return saveBuildWeek(f.owner,planWeek,rows,review.version,operation,ex,mode);
    };
    await save([row]);
    const operation=randomUUID();
    await expect(save([{...row,people:1}],'add-one',operation)).rejects.toThrow('BUILD_WEEK_LIMIT');
    await expect(save([{...row,people:1}],'add-one',operation)).rejects.toThrow('BUILD_WEEK_LIMIT');
    expect(await f.q('SELECT result FROM schedule_plan_receipts WHERE id=$1',[operation])).toEqual([]);
    expect(savedPrivateDraft(week,(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings,'loc-1')?.rows[0].people).toBe(40);
    for(const independent of [{...row,locationId:'loc-2'},{...row,date:'2037-01-06'},
      {...row,startTime:'13:00',endTime:'17:00'}]) {
      const review=await previewBuildWeek(f.owner,week,[independent],ex);
      expect(await saveBuildWeek(f.owner,week,[independent],review.version,randomUUID(),ex)).toEqual({added:40});
    }
    const anyPosition=[{...row,positionId:null,people:1}];
    const anyReview=await previewBuildWeek(f.owner,week,anyPosition,ex);
    expect(await saveBuildWeek(f.owner,week,anyPosition,anyReview.version,randomUUID(),ex,'add-one')).toEqual({added:1});
    expect(await save([{...row,date:'2037-01-12'}],'reconcile',randomUUID(),'2037-01-12')).toEqual({added:40});
  } finally {await f.db.dispose();}
});

it('serializes the 40th opening and replays its receipt across retries and double-clicks', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor,week='2037-01-19';
    const row={locationId:'loc-1',date:week,startTime:'08:00',endTime:'12:00',positionId:'barista',people:39};
    const preview=await previewBuildWeek(f.owner,week,[row],ex);
    await saveBuildWeek(f.owner,week,[row],preview.version,randomUUID(),ex);
    const one=[{...row,people:1}],review=await previewBuildWeek(f.owner,week,one,ex),operation=randomUUID();
    const save=()=>saveBuildWeek(f.owner,week,one,review.version,operation,ex,'add-one');
    expect(await Promise.all([save(),save()])).toEqual([{added:1},{added:1}]);
    expect(await save()).toEqual({added:1});
    const next=await previewBuildWeek(f.owner,week,one,ex);
    const results=await Promise.allSettled([0,1].map(()=>saveBuildWeek(f.owner,week,one,next.version,randomUUID(),ex,'add-one')));
    expect(results.every(result=>result.status==='rejected' && String(result.reason).includes('BUILD_WEEK_LIMIT'))).toBe(true);
    expect(await f.q('SELECT sum(remaining)::integer AS total FROM schedule_plan_openings')).toEqual([{total:40}]);
    expect(await f.q('SELECT count(*)::integer AS total FROM schedule_plan_receipts')).toEqual([{total:2}]);
    const racingWeek='2037-02-02',racingRow={...row,date:racingWeek};
    const initial=await previewBuildWeek(f.owner,racingWeek,[racingRow],ex);
    await saveBuildWeek(f.owner,racingWeek,[racingRow],initial.version,randomUUID(),ex);
    const racingOne=[{...racingRow,people:1}],racingReview=await previewBuildWeek(f.owner,racingWeek,racingOne,ex);
    const raced=await Promise.allSettled([0,1].map(()=>saveBuildWeek(f.owner,racingWeek,racingOne,racingReview.version,randomUUID(),ex,'add-one')));
    expect(raced.filter(result=>result.status==='fulfilled')).toHaveLength(1);
    const rejected=raced.find(result=>result.status==='rejected');
    expect(rejected?.status==='rejected' && String(rejected.reason).includes('BUILD_WEEK_CHANGED')).toBe(true);
    expect(await f.q('SELECT sum(remaining)::integer AS total FROM schedule_plan_openings WHERE week_start=$1',[racingWeek])).toEqual([{total:40}]);
    expect(await f.q('SELECT count(*)::integer AS total FROM schedule_plan_receipts')).toEqual([{total:4}]);
  } finally {await f.db.dispose();}
});

it('includes posted demand in the limit and reduces a visible oversized legacy private draft to 40', async () => {
  const f=await createOpenShiftFixture(true);
  try {
    const ex=f.db.executor,week='2037-01-26';
    const row={locationId:'loc-1',date:week,startTime:'20:00',endTime:'24:00',positionId:'barista',people:40};
    const preview=await previewBuildWeek(f.owner,week,[row],ex);
    await saveBuildWeek(f.owner,week,[row],preview.version,randomUUID(),ex);
    const [opening]=(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings;
    await movePlanOpening(f.owner,opening.id,'REQUESTS',ex);
    const one=[{...row,endTime:'00:00',people:1}],review=await previewBuildWeek(f.owner,week,one,ex);
    await expect(saveBuildWeek(f.owner,week,one,review.version,randomUUID(),ex,'add-one')).rejects.toThrow('BUILD_WEEK_LIMIT');
    await f.q("UPDATE schedule_plan_openings SET state='PRIVATE'");
    await f.q(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,position_id,start_time,end_time,starts_at,time_zone,capacity,remaining,created_by)
      SELECT workspace_id,$1,location_id,week_start,date,position_id,start_time,'00:00',starts_at,time_zone,1,1,created_by
      FROM schedule_plan_openings WHERE id=$2`,[randomUUID(),opening.id]);
    const draft=savedPrivateDraft(week,(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings,'loc-1')!;
    expect(draft.rows).toEqual([{days:[0],startTime:'20:00',endTime:'00:00',positionId:'barista',people:41}]);
    const independent=[{...row,locationId:'loc-2'}];
    const independentReview=await previewBuildWeek(f.owner,week,independent,ex);
    expect(await saveBuildWeek(f.owner,week,independent,independentReview.version,randomUUID(),ex)).toEqual({added:40});
    expect(savedPrivateDraft(week,(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings,'loc-1')?.rows[0].people).toBe(41);
    const reduced=await previewBuildWeek(f.owner,week,[row],ex,draft.revision);
    expect(await saveBuildWeek(f.owner,week,[row],reduced.version,randomUUID(),ex,'reconcile',draft.revision)).toEqual({added:0,removed:1});
    expect(savedPrivateDraft(week,(await readBuildWeek(f.owner,week,undefined,ex)).snapshot.openings,'loc-1')?.rows[0].people).toBe(40);
  } finally {await f.db.dispose();}
});

it('shows only established, unedited legacy assignments before the first publication revision', async () => {
  const weekStart = '2036-04-07';
  const date = '2036-04-08';
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES
    ('round3-legacy-north','loc-1',$1,'PUBLISHED','owner'),('round3-legacy-west','loc-2',$1,'PUBLISHED','owner')`, [weekStart]);
  await f.q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,legacy_is_published) VALUES
    ('round3-legacy-own','round3-legacy-north','target',$1,'07:00','11:00',true),
    ('round3-legacy-edited','round3-legacy-north','target',$1,'13:00','16:00',true),
    ('round3-unpublished-own','round3-legacy-west','target',$1,'17:00','19:00',false),
    ('round3-legacy-other','round3-legacy-north','other',$1,'07:00','11:00',true)`, [date]);
  await f.q(`INSERT INTO schedule_pending_edits(id,workspace_id,week_start,location_id,schedule_id,shift_id,kind,before_snapshot,after_snapshot,actor_employee_id)
    VALUES(gen_random_uuid(),'workspace-fuel',$1,'loc-1','round3-legacy-north','round3-legacy-edited','UPDATE','{}','{}','owner')`, [weekStart]);
  const review = await readEmployeeWeeklyReview(first, weekStart, f.db.executor);
  expect(review).toMatchObject({state:'published', displayedRevisionId:null, intent:null,
    shifts:[{id:'round3-legacy-own', startTime:'07:00', endTime:'11:00'}]});
  expect(await readEmployeeWeeklyReview(second, weekStart, f.db.executor)).toMatchObject({
    shifts:[{id:'round3-legacy-other'}],
  });
  await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
    VALUES('round3-empty-revision',$1,1,'PUBLISH','owner')`, [weekStart]);
  expect(await readEmployeeWeeklyReview(first, weekStart, f.db.executor)).toMatchObject({shifts:[]});
});

async function roundThreeOpening(week: string, date: string, startTime: string, endTime: string) {
  const executor = f.db.executor;
  const rows = [{locationId:'loc-1', date, startTime, endTime, positionId:'barista', people:1}];
  const preview = await previewBuildWeek(f.owner, week, rows, executor);
  await saveBuildWeek(f.owner, week, rows, preview.version, randomUUID(), executor);
  const opening = (await readBuildWeek(f.owner, week, undefined, executor)).snapshot.openings.find(row=>row.date===date)!;
  await movePlanOpening(f.owner, opening.id, 'REQUESTS', executor);
  await changeOwnPlanRequest(first, opening.id, 'REQUEST', executor);
  return opening;
}

it('keeps request history on the published assignment until the next publication', async () => {
  const executor = f.db.executor, week = '2036-04-14', date = '2036-04-15';
  const opening = await roundThreeOpening(week,date,'08:00','12:00');
  await assignPlanOpening(f.owner,{openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),request:true,confirmWarnings:true},executor);
  const publish = {weekStart:week,locationId:'loc-1',managerId:'owner',proof:f.owner};
  const request = async () => (await readOwnPlanRequests(first,true,executor)).find(row=>row.id===opening.id);
  expect(await request()).toMatchObject({requestState:'APPROVED',published:false,scheduledAssignment:null});
  await publishRevision(publish,executor);
  const [assignment] = await f.q<{id:string}>('SELECT assignment_id AS id FROM schedule_plan_requests WHERE opening_id=$1 AND employee_id=$2',[opening.id,first.employee.id]);
  const shift = (await getShiftForManagement(assignment.id,executor))!;
  await updateShift({shiftId:assignment.id,expectedReviewVersion:shift.reviewVersion,employeeId:first.employee.id,
    date,startTime:'10:00',endTime:'14:00',positionId:'barista',actorEmployeeId:'owner',proof:f.owner},executor);
  expect(await request()).toMatchObject({published:true,scheduledAssignment:{date,startTime:'08:00',endTime:'12:00',position:'Barista'}});
  await publishScheduleChanges(publish,executor);
  expect(await request()).toMatchObject({published:true,startTime:'08:00',scheduledAssignment:{date,startTime:'10:00',endTime:'14:00',position:'Barista'}});
  const updated = (await getShiftForManagement(assignment.id,executor))!;
  await deleteShift(assignment.id,f.owner,executor,updated.reviewVersion);
  await publishScheduleChanges(publish,executor);
  expect(await request()).toMatchObject({published:false,scheduledAssignment:null});
});

it('identifies approved time off on a pending overnight request, even when intake is closed', async () => {
  const executor = f.db.executor, week = '2036-04-21', date = '2036-04-22';
  const opening = await roundThreeOpening(week,date,'22:00','03:00');
  const request = async (intake = true) => (await readOwnPlanRequests(first,intake,executor)).find(row=>row.id===opening.id);
  await f.q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,start_time,end_time,status)
    VALUES('round3-leave','target','2036-04-23','2036-04-23','03:00','05:00','APPROVED')`);
  expect(await request()).toMatchObject({requestState:'PENDING',conflictsWithTimeOff:false});
  await f.q("UPDATE time_off_requests SET start_time='02:00' WHERE id='round3-leave'");
  expect(await request()).toMatchObject({requestState:'PENDING',conflictsWithTimeOff:true,requestable:false});
  expect(await request(false)).toMatchObject({requestState:'PENDING',conflictsWithTimeOff:true});
  await expect(assignPlanOpening(f.owner,{openingId:opening.id,employeeId:first.employee.id,operationId:randomUUID(),
    request:true,confirmWarnings:true},executor)).rejects.toMatchObject({code:'APPROVED_TIME_OFF'});
  await f.q("UPDATE time_off_requests SET status='CANCELLED',cancelled_by='owner',cancelled_at=clock_timestamp() WHERE id='round3-leave'");
  expect(await request()).toMatchObject({requestState:'PENDING',conflictsWithTimeOff:false,requestable:true});
});


it.each(['accepted','removed','published','role-changed'] as const)('Owner claim alert is atomic, replay-safe and rechecked before fake delivery (%s)',async phase=>{
 const owned=await createOpenShiftFixture(true);
 try {
  const ex=owned.db.executor, posting=post('2037-03-10'), owner=owned.owner;
  await saveOpenShiftOwnerConfirmation(owner,true,ex);
  const subscriptions=sqlSubscriptionRepository(ex), configBase=await loadWorkspaceNotificationConfig(process.env,ex);
  const environment=configBase.environment, key=Buffer.alloc(32,5), deliveries=sqlDeliveryRepository(environment,ex);
  const enrollment={employeeId:owner.employee.id,installationHash:createHash('sha256').update('claim-owner-'+phase).digest('hex'),environment,
    endpointFingerprint:'claim-owner-'+phase,encryptedMaterial:'temporary',sessionHash:owner.sessionTokenHash,generation:randomUUID(),expectedGeneration:null,expiresAt:null};
  const pair=createECDH('prime256v1');pair.setPrivateKey(Buffer.alloc(32,1));
  enrollment.encryptedMaterial=encryptSubscriptionMaterial({endpoint:'https://fcm.googleapis.com/fcm/send/FICTIONAL-owner-never-contact',expirationTime:null,
    keys:{p256dh:pair.getPublicKey().toString('base64url'),auth:Buffer.alloc(16,2).toString('base64url')}},key,enrollment);
  await subscriptions.enroll(enrollment);
  expect(await executeOpenShift(owner,posting,ex)).toMatchObject({state:'posted'});
  const receipt=await executeOpenShift(first,claim(posting.id),ex);
  expect(receipt).toMatchObject({state:'claimed',visibility:'pending'});
  if(receipt.state!=='claimed')throw Error('Missing claim');
  expect(await executeOpenShift(first,claim(posting.id),ex)).toEqual(receipt);
  const intents=await owned.q("SELECT id,employee_id FROM notifications WHERE source_kind='OPEN_SHIFT_CLAIM' AND source_id=$1",[posting.id]);
  expect(intents).toHaveLength(1);expect(intents[0].employee_id).toBe(owner.employee.id);
  const id=String(intents[0].id), state=sqlNotificationStateRepository(ex), intent=(await state.findIntent(id))!;
  expect((await state.check(intent,owner.employee.id,new Date())).deliverable).toBe(true);
  expect((await state.check(intent,first.employee.id,new Date())).deliverable).toBe(false);
  await owned.q("UPDATE notifications SET due_at=clock_timestamp()-interval '1 second' WHERE id=$1",[id]);
  const inbox=await readPortalNotificationList(owner,environment,ex);
  expect(inbox).toMatchObject({state:'ready',items:expect.arrayContaining([expect.objectContaining({id,label:'Open shift claimed'})])});
  const observed=new Date(),day=businessDate(observed,configBase.policy.timeZone);
  let deliveryNow=new Date(localDateTimeToInstant(`${day}T12:00`,configBase.policy.timeZone));
  if(deliveryNow>observed)deliveryNow=new Date(localDateTimeToInstant(`${addDays(day,-1)}T12:00`,configBase.policy.timeZone));
  await owned.q("UPDATE notifications SET due_at=$2::timestamptz-interval '1 second' WHERE id=$1",[id,deliveryNow.toISOString()]);
  await deliveries.materialize([id]);
  await owned.q("UPDATE push_deliveries SET status='retry_pending' WHERE notification_id=$1",[id]);
  let sent=0,changed=false;
  const mutate=async()=>{
    if(changed||phase==='accepted')return;changed=true;
    if(phase==='removed')await owned.q('DELETE FROM shifts WHERE id=$1',[receipt.assignmentId]);
    if(phase==='published')await publishRevision({weekStart:'2037-03-09',locationId:'loc-1',managerId:owner.employee.id,proof:owner},ex);
    if(phase==='role-changed')await owned.q("UPDATE employees SET role='MANAGER' WHERE id=$1",[owner.employee.id]);
  };
  const config={...configBase,featureEnabled:true,deliveryEnabled:true,testDeliveryEnabled:true,testAccountIds:[owner.employee.id],subscriptionEncryptionKey:key.toString('base64url')};
  const deps={executor:ex,config,clock:()=>deliveryNow,subscriptions,deliveries:{...deliveries,claim:async(input:Parameters<typeof deliveries.claim>[0])=>{
    const result=await deliveries.claim(input);await mutate();return result;
  }},state,sender:{send:async()=>{sent++;return {kind:'accepted' as const};}}};
  const report=await runDispatch({mode:'retry',deps});
  expect(report.claimed).toBe(1);expect(report.accepted).toBe(phase==='accepted'?1:0);expect(sent).toBe(phase==='accepted'?1:0);
  if(phase!=='accepted')expect(report.cancelled).toBe(1);
  expect((await runDispatch({mode:'retry',deps})).claimed).toBe(0);
  expect(sent).toBe(phase==='accepted'?1:0);
 }finally{await owned.db.dispose();}
});
