import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import { mutateSchedulingRestrictions, readSchedulingRestrictions } from '../../lib/data/scheduling-restrictions.server';
import {recordEmployeeAttentionReceipt} from '../../lib/data/employee-attention-receipts.server';
import {readEmployeeMessageDestination} from '../../lib/data/employee-message-destination.server';
import { readEmployeeHome } from '../../lib/data/employee-home.server';
import { readEmployeeNotificationList } from '../../lib/data/employee-notification-list.server';
import { businessDate } from '../../lib/business-time';
import { mutateEmployeePlanning } from '../../lib/data/employee-planning-write.server';
import { readEmployeePlanning } from '../../lib/data/employee-planning.server';
import { createTimeOffRequest, listEmployeeTimeOffRequests, listWorkforceLeave, reviewTimeOffRequest } from '../../lib/data/requests';
import type { SqlExecutor } from '../../lib/notifications/types';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import { applyWorkforceCommand, readOwnerPtoPolicyBasis, readPtoAccount, readWorkforceSettings } from '../../lib/workforce/settings.server';
import { GET, POST } from '../../app/api/workforce/[resource]/[[...selector]]/route';
import { requireSessionMutationProof } from '../../lib/auth/session';
import * as actualExecutor from '../../lib/data/sql-executor' with { rstest: 'importActual' };
import { neonNotificationExecutor } from '../../lib/data/sql-executor';
import { companyAccessFixture } from './company-access-fixture';
import { policyCommand } from '../../lib/native-api/owner-policies';

rs.mock('server-only', () => ({}));
rs.mock('../../lib/auth/session', () => ({ requireSessionMutationProof: rs.fn() }));
rs.mock('../../lib/data/sql-executor', () => ({
  ...actualExecutor,
  neonNotificationExecutor: rs.fn(),
}));
let f: Awaited<ReturnType<typeof companyAccessFixture>>;
let employee: SessionMutationProof;

beforeEach(async () => {
  f = await companyAccessFixture();
  rs.mocked(neonNotificationExecutor).mockReturnValue(f.db.executor);
  await f.q(`INSERT INTO employee_location_eligibility VALUES ('target','loc-1');
    INSERT INTO employee_sessions(token_hash,employee_id,expires_at)
      VALUES(repeat('d',64),'target',clock_timestamp()+interval '1 hour')`);
  employee = {
    employee: { id:'target', firstName:'Target', lastName:'QA', role:'EMPLOYEE', primaryLocationId:'loc-1' },
    sessionTokenHash:'d'.repeat(64),
  };
});
afterEach(async () => f?.db.dispose());

const request = () => ({
  requestId: randomUUID(), employeeId: 'target', startDate: '2030-10-12', endDate: '2030-10-12',
});
const decide = (proof: SessionMutationProof, requestId: string, status: 'APPROVED' | 'CANCELLED', executor = f.db.executor) =>
  reviewTimeOffRequest({ proof, managerId: proof.employee.id, requestId, status }, executor);
async function grant(locationId: string) {
  expect(await applyWorkforceCommand(f.owner, {
    kind: 'PERMISSION', operationId: randomUUID(), employeeId: 'manager',
    locationId, permission: 'APPROVE_LEAVE', granted: true, expectedRevision: 0,
  }, f.db.executor)).toMatchObject({ state: 'saved' });
}

it('records delegated attribution once and shows the pending request to the employee', async () => {
  const command = { ...request(), proof: f.manager, reason: 'Fictional request' };
  await expect(createTimeOffRequest(command, f.db.executor)).rejects.toThrow('operational_authorization');
  await grant('loc-1');
  await Promise.all([createTimeOffRequest(command, f.db.executor), createTimeOffRequest(command, f.db.executor)]);
  const own = await readEmployeePlanning(employee, f.db.executor, 'timeoff', command.requestId);
  expect(own).toMatchObject({ state: 'ready', data: { requests: [{
    id: command.requestId, status: 'PENDING', enteredBy: expect.any(String),
  }] } });
  expect(await f.q('SELECT employee_id, requested_by_employee_id FROM time_off_requests WHERE id=$1', [command.requestId]))
    .toEqual([{ employee_id: 'target', requested_by_employee_id: 'manager' }]);
  await expect(f.q("UPDATE time_off_requests SET employee_id='manager' WHERE id=$1", [command.requestId]))
    .rejects.toThrow('workforce_leave_capture_immutable');
  expect(await mutateEmployeePlanning(employee, {
    kind: 'request', requestId: command.requestId, startDate: command.startDate, endDate: command.endDate,
    startTime: null, endTime: null, note: command.reason,
  }, f.db.executor)).toMatchObject({ state: 'conflict' });
  await expect(decide(f.manager, command.requestId, 'APPROVED')).rejects.toThrow('operational_authorization');
  expect(await decide(f.owner, command.requestId, 'APPROVED')).toBe(true);
  await expect(decide(f.manager, command.requestId, 'CANCELLED')).rejects.toThrow('operational_authorization');
});

it('requires the Manager’s grant at a scheduled secondary location even if it is outside the employee’s eligibility', async () => {
  const command = { ...request(), proof: f.manager };
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by)
    VALUES('delegated-week','loc-2','2030-10-07','DRAFT','owner');
    INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time)
    VALUES('delegated-shift','delegated-week','target','2030-10-12','08:00','09:00')`);
  await grant('loc-1');
  await expect(createTimeOffRequest(command, f.db.executor)).rejects.toThrow('operational_authorization');
  expect(await f.q('SELECT id FROM time_off_requests WHERE id=$1', [command.requestId])).toEqual([]);
  await grant('loc-2');
  await createTimeOffRequest(command, f.db.executor);
});

it('routes a Manager’s own leave to an Owner even if the requester later changes roles', async () => {
  const command = { ...request(), employeeId: 'manager', proof: f.manager };
  await createTimeOffRequest(command, f.db.executor);
  await createTimeOffRequest(command, f.db.executor);
  await grant('loc-1');
  await expect(decide(f.manager, command.requestId, 'APPROVED')).rejects.toThrow('operational_authorization');
  expect(await listWorkforceLeave(f.owner, 'PENDING', f.db.executor)).toMatchObject({
    state: 'ready', data: [{ id: command.requestId, ownerReviewRequired: true, submittedByEmployeeId: 'manager' }],
  });
  await expect(createTimeOffRequest({ ...request(), employeeId: 'owner', proof: f.owner }, f.db.executor)).rejects.toThrow();
  await f.q(`UPDATE employees SET role='EMPLOYEE' WHERE id='manager';
    INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('second-manager','Second','Manager','555004','MANAGER','loc-1');
    INSERT INTO employee_sessions(token_hash,employee_id,expires_at)
      VALUES(repeat('e',64),'second-manager',clock_timestamp()+interval '1 hour')`);
  const peer: SessionMutationProof = {
    employee: { ...f.manager.employee, id: 'second-manager' }, sessionTokenHash: 'e'.repeat(64),
  };
  expect(await applyWorkforceCommand(f.owner, {
    kind: 'PERMISSION', operationId: randomUUID(), employeeId: peer.employee.id,
    locationId: 'loc-1', permission: 'APPROVE_LEAVE', granted: true, expectedRevision: 0,
  }, f.db.executor)).toMatchObject({ state: 'saved' });
  const scope = await readOwnerOperationalScope(f.owner, peer.employee.id, f.db.executor);
  if (scope.state !== 'ready') throw Error('Peer scope unavailable');
  expect(await assignOperationalScope(f.owner, peer.employee.id, {
    action: 'ASSIGN', operationId: randomUUID(), expectedEmployeeVersion: scope.data.current.employeeUpdatedAt,
    expectedRoleGeneration: scope.data.current.roleGeneration, expectedScopeRevision: scope.data.current.scopeRevision,
    scope: { mode: 'LOCATIONS', locationIds: ['loc-1'] },
  }, f.db.executor)).toMatchObject({ state: 'saved' });
  expect(await listWorkforceLeave(peer, 'PENDING', f.db.executor)).toMatchObject({ state: 'ready', data: [] });
  await expect(decide(peer, command.requestId, 'APPROVED')).rejects.toThrow('operational_authorization');
  expect(await decide(f.owner, command.requestId, 'APPROVED')).toBe(true);
});

it('shows saved policy revisions and restores the pinned deduction after an edit and cancellation retry', async () => {
  const policy = {
    kind: 'PTO_POLICY', operationId: randomUUID(), code: 'VACATION', label: 'Fictional vacation',
    enabled: true, fullDayMinutes: 480, earnedMinutesPer100Hours: 0, carryoverCapMinutes: 0, expectedRevision: 0,
  };
  const first = await applyWorkforceCommand(f.owner, policy, f.db.executor);
  if (first.state !== 'saved') throw Error('PTO policy unavailable');
  const adjustment = {
    kind: 'PTO_POST', operationId: randomUUID(), employeeId: 'target', policyCode: 'VACATION',
    expectedPolicyRevision: 1, effectiveDate: businessDate(new Date(), 'America/Puerto_Rico'),
    entryKind: 'ADJUSTMENT', quantity: 600, sourceReference: null, note: 'Fictional adjustment',
  };
  await expect(applyWorkforceCommand(f.manager, adjustment, f.db.executor)).rejects.toThrow('management_authorization');
  const posted = await applyWorkforceCommand(f.owner, adjustment, f.db.executor);
  expect((await readPtoAccount(employee,undefined,f.db.executor))?.checkedOn).toBe(businessDate(new Date(),'America/Puerto_Rico'));
  expect(posted).toMatchObject({ state: 'saved', receipt: { balanceMinutes: 600 } });
  expect(await applyWorkforceCommand(f.owner, adjustment, f.db.executor)).toEqual(posted);
  const command = { ...request(), proof: employee, ptoPolicyId: first.receipt.policyId };
  await createTimeOffRequest(command, f.db.executor);
  const second = await applyWorkforceCommand(f.owner, {
    ...policy, operationId: randomUUID(), label: 'Renamed fictional vacation', fullDayMinutes: 300, expectedRevision: 1, enabled: false,
  }, f.db.executor);
  expect(second).toMatchObject({ state: 'saved', receipt: { revision: 2 } });
  expect((await readWorkforceSettings(f.owner, f.db.executor)).policies).toMatchObject([{ revision: 2, enabled: false }]);
  expect((await readWorkforceSettings(employee, f.db.executor)).policies).toEqual([]);
  // Every changed read model must keep the request's selected revision and captured charge after today's policy changes.
  const captured = { id: command.requestId, ptoPolicyId: first.receipt.policyId, ptoMinutes: 480,
    ptoPolicyLabel: 'Fictional vacation', ptoFullDayMinutes: 480 };
  expect(await listWorkforceLeave(f.owner, 'PENDING', f.db.executor)).toMatchObject({
    state: 'ready', data: [{ ...captured, status: 'PENDING' }],
  });
  expect(await listEmployeeTimeOffRequests('target', f.db.executor, command.requestId))
    .toMatchObject([{ ...captured, status: 'PENDING' }]);
  expect(await readEmployeePlanning(employee, f.db.executor, 'timeoff', command.requestId)).toMatchObject({
    state: 'ready', data: { requests: [{ ...captured, status: 'PENDING' }] },
  });
  expect(await decide(f.owner, command.requestId, 'APPROVED')).toBe(true);
  expect(await decide(f.owner, command.requestId, 'APPROVED')).toBe(false);
  expect(await listWorkforceLeave(f.owner, 'APPROVED', f.db.executor)).toMatchObject({
    state: 'ready', data: [{ ...captured, status: 'APPROVED' }],
  });
  expect(await readEmployeePlanning(employee, f.db.executor, 'timeoff', command.requestId)).toMatchObject({
    state: 'ready', data: { requests: [{ ...captured, status: 'APPROVED' }] },
  });
  expect((await readPtoAccount(employee, undefined, f.db.executor))?.balances)
    .toMatchObject([{ code: 'VACATION', balanceMinutes: 120 }]);
  const lost: SqlExecutor = {
    ...f.db.executor,
    async transaction(statements) {
      const result = await f.db.executor.transaction(statements);
      if (statements.some(s => s.text.includes('SET status=$3,cancelled_by'))) throw Error('Lost cancellation response');
      return result;
    },
  };
  await expect(decide(f.owner, command.requestId, 'CANCELLED', lost)).rejects.toThrow('Lost cancellation response');
  expect(await decide(f.owner, command.requestId, 'CANCELLED')).toBe(true);
  expect(await listWorkforceLeave(f.owner, 'CANCELLED', f.db.executor)).toMatchObject({
    state: 'ready', data: [{ ...captured, status: 'CANCELLED',cancelledByName:'Owner QA' }],
  });
  const cancelled = await readEmployeePlanning(employee, f.db.executor, 'timeoff', command.requestId);
  const [fact] = await f.q<{cancelled:string; approved:string}>(`SELECT cancelled_at AS cancelled, reviewed_at AS approved
    FROM time_off_requests WHERE id=$1`, [command.requestId]);
  expect(cancelled).toMatchObject({
    state: 'ready', data: { requests: [{ ...captured, status: 'CANCELLED', cancelledByName: 'Owner QA',
      cancelledAt: new Date(fact.cancelled).toISOString(), reviewedAt: new Date(fact.approved).toISOString() }] },
  });
  const notices = await f.q<{id:string;environment:string;employee_id:string;source_version:string}>(
    'SELECT id,environment,employee_id,source_version FROM notifications WHERE source_id=$1 AND type=$2',
    [command.requestId, 'TIME_OFF_CANCELLED']);
  expect(notices).toMatchObject([{employee_id:'target',source_version:'CANCELLED'}]);
  // Exercise the inbox's current-source and expiry guards independently of the fixture run's quiet hour.
  await f.q("UPDATE notifications SET due_at=clock_timestamp()-interval '1 minute' WHERE id=$1",[notices[0].id]);
  const home = await readEmployeeHome(employee,f.db.executor);
  expect(home).toMatchObject({snapshot:{attention:expect.arrayContaining([expect.objectContaining({
    ref:expect.objectContaining({id:command.requestId}),label:expect.stringMatching(/^Time off cancelled/),
    changedAt:expect.any(String)
  })])}});
  const inbox = await readEmployeeNotificationList(employee,notices[0].environment,f.db.executor);
  expect(inbox).toMatchObject({state:'ready',items:expect.arrayContaining([expect.objectContaining({
    id:notices[0].id,eventType:'TIME_OFF_CANCELLED',outcome:'CANCELLED',reviewState:'unread'
  })])});
  expect(await readEmployeeMessageDestination(employee,notices[0].id,notices[0].environment,f.db.executor)).toMatchObject({
    state:'ready',href:expect.stringContaining(command.requestId)
  });
  if(cancelled.state!=='ready'||cancelled.view!=='timeoff'||cancelled.data.receipt?.state!=='unread')throw Error('Missing unread decision');
  const receipt=cancelled.data.receipt;
  const mark={kind:'MARK_READ' as const,ref:{kind:'TIME_OFF' as const,id:command.requestId,version:receipt.version},
    authority:receipt.authority,operationId:receipt.operationId};
  expect(await recordEmployeeAttentionReceipt(employee,mark,f.db.executor)).toMatchObject({status:'committed'});
  expect(await recordEmployeeAttentionReceipt(employee,mark,f.db.executor)).toMatchObject({status:'committed'});
  expect(await readEmployeeNotificationList(employee,notices[0].environment,f.db.executor)).toMatchObject({
    state:'ready',items:expect.arrayContaining([expect.objectContaining({id:notices[0].id,reviewState:'read'})])
  });
  expect(await f.q('SELECT kind,minutes,policy_id FROM pto_ledger WHERE request_id=$1 ORDER BY recorded_at', [command.requestId]))
    .toEqual([{ kind: 'USAGE', minutes: -480, policy_id: first.receipt.policyId },
      { kind: 'REVERSAL', minutes: 480, policy_id: first.receipt.policyId }]);
  const account = await readPtoAccount(employee, undefined, f.db.executor);
  expect(account?.balances).toMatchObject([{ code: 'VACATION', balanceMinutes: 600 }]);
  expect(account?.entries).toMatchObject([
    { kind: 'REVERSAL', minutes: 480, policyId: first.receipt.policyId, note: null },
    { kind: 'USAGE', minutes: -480, policyId: first.receipt.policyId, note: null },
    { kind: 'ADJUSTMENT', minutes: 600, note: null },
  ]);
  expect((await readPtoAccount(f.owner, 'target', f.db.executor))?.entries.at(-1))
    .toMatchObject({ kind: 'ADJUSTMENT', note: 'Fictional adjustment' });
});


it('charges overlapping paid leave once across policy revisions and releases the time on cancellation', async () => {
  const vacation = {kind:'PTO_POLICY', code:'VACATION', label:'Fictional vacation', enabled:true,
    fullDayMinutes:480, earnedMinutesPer100Hours:0, carryoverCapMinutes:0};
  const first = await applyWorkforceCommand(f.owner,{...vacation,operationId:randomUUID(),expectedRevision:0},f.db.executor);
  if (first.state !== 'saved' || !first.receipt.policyId) throw Error('Missing first policy revision');
  const funded = await applyWorkforceCommand(f.owner,{kind:'PTO_POST',operationId:randomUUID(),employeeId:'target',
    policyCode:'VACATION',expectedPolicyRevision:1,effectiveDate:businessDate(new Date(),'America/Puerto_Rico'),
    entryKind:'ADJUSTMENT',quantity:960,sourceReference:null,note:'Fictional opening balance'},f.db.executor);
  expect(funded).toMatchObject({state:'saved',receipt:{balanceMinutes:960}});

  const submit = async (policyId:string,startTime:string|null,endTime:string|null,endDate='2030-10-12') => {
    const {requestId,startDate} = request();
    expect(await mutateEmployeePlanning(employee,{kind:'request',requestId,startDate,endDate,startTime,endTime,
      note:'',ptoPolicyId:policyId},f.db.executor)).toMatchObject({state:'complete'});
    return requestId;
  };
  const one = await submit(first.receipt.policyId,'09:00','10:30');
  const second = await applyWorkforceCommand(f.owner,{...vacation,label:'Updated vacation',operationId:randomUUID(),expectedRevision:1},f.db.executor);
  if (second.state !== 'saved' || !second.receipt.policyId) throw Error('Missing second policy revision');
  const two = await submit(second.receipt.policyId,'09:00','10:30');
  const decisions = await Promise.allSettled([one,two].map(id=>decide(f.owner,id,'APPROVED')));
  expect(decisions.filter(r=>r.status==='fulfilled')).toEqual([{status:'fulfilled',value:true}]);
  expect(decisions.filter(r=>r.status==='rejected')).toMatchObject([{reason:{message:'pto_overlapping_approval'}}]);
  const approved = decisions[0].status === 'fulfilled' ? one : two;
  const waiting = approved === one ? two : one;
  const balances = async () => (await readPtoAccount(employee,undefined,f.db.executor))?.balances;
  expect(await balances()).toMatchObject([{code:'VACATION',balanceMinutes:870}]);
  await expect(decide(f.owner,waiting,'APPROVED')).rejects.toThrow('pto_overlapping_approval');
  expect(await listWorkforceLeave(f.owner,'PENDING',f.db.executor)).toMatchObject({state:'ready',data:[{id:waiting}]});
  expect(await f.q("SELECT minutes FROM pto_ledger WHERE kind='USAGE'")).toEqual([{minutes:-90}]);
  expect(await f.q("SELECT id FROM notifications WHERE source_id=$1 AND type='TIME_OFF_APPROVED'",[waiting])).toEqual([]);

  const adjacent = await submit(second.receipt.policyId,'10:30','11:00');
  expect(await decide(f.owner,adjacent,'APPROVED')).toBe(true);
  expect(await balances()).toMatchObject([{code:'VACATION',balanceMinutes:840}]);
  const allDay = await submit(second.receipt.policyId,null,null,'2030-10-13');
  await expect(decide(f.owner,allDay,'APPROVED')).rejects.toThrow('pto_overlapping_approval');
  expect(await decide(f.owner,approved,'CANCELLED')).toBe(true);
  expect(await decide(f.owner,approved,'CANCELLED')).toBe(true);
  expect(await balances()).toMatchObject([{code:'VACATION',balanceMinutes:930}]);
  expect(await decide(f.owner,waiting,'APPROVED')).toBe(true);
  expect(await balances()).toMatchObject([{code:'VACATION',balanceMinutes:840}]);
  expect(await f.q("SELECT minutes FROM pto_ledger WHERE kind='REVERSAL'")).toEqual([{minutes:90}]);
});

it('returns an Owner decline note to the employee and leaves the balance untouched',async()=>{
  const {startDate,endDate,requestId}=request();
  expect(await mutateEmployeePlanning(employee,{kind:'request',requestId,startDate,endDate,startTime:'09:00',endTime:'10:30',note:''},f.db.executor))
    .toMatchObject({state:'complete'});
  const declineNote='Fictional coverage conflict.';
  expect(await reviewTimeOffRequest({proof:f.owner,managerId:'owner',requestId,status:'DENIED',declineNote},f.db.executor)).toBe(true);
  expect(await listWorkforceLeave(f.owner,'DENIED',f.db.executor)).toMatchObject({state:'ready',data:[{id:requestId,status:'DENIED',declineNote}]});
  expect(await readEmployeePlanning(employee,f.db.executor,'timeoff',requestId)).toMatchObject({state:'ready',data:{
    requests:[{id:requestId,status:'DENIED',reviewer:'Owner QA',reviewedAt:expect.any(String),declineNote}]}});
  expect(await f.q('SELECT employee_id FROM notifications WHERE source_id=$1 AND type=$2',[requestId,'TIME_OFF_DENIED'])).toEqual([{employee_id:'target'}]);
  expect(await f.q('SELECT id FROM pto_ledger WHERE request_id=$1',[requestId])).toEqual([]);
});

it('keeps a partial-day pending withdrawal distinct from cancellation of approved leave', async () => {
  const {requestId,startDate,endDate} = request();
  const input = {kind:'request',requestId,startDate,endDate,startTime:'09:00',endTime:'10:30',note:'Fictional appointment'};
  expect(await mutateEmployeePlanning(employee,input,f.db.executor)).toMatchObject({state:'complete'});
  expect(await listWorkforceLeave(f.owner,'PENDING',f.db.executor)).toMatchObject({state:'ready',data:[{id:input.requestId}]});
  const withdraw = {kind:'withdraw',requestId:input.requestId,confirmed:true};
  expect(await mutateEmployeePlanning(employee,withdraw,f.db.executor)).toMatchObject({state:'complete'});
  expect(await mutateEmployeePlanning(employee,withdraw,f.db.executor)).toMatchObject({state:'complete'});
  const read = await readEmployeePlanning(employee,f.db.executor,'timeoff',input.requestId);
  expect(read).toMatchObject({state:'ready',data:{requests:[{id:input.requestId,status:'CANCELLED',withdrawnByEmployee:true,
    reviewedAt:expect.any(String),reviewer:null,startTime:'09:00',endTime:'10:30'}]}});
  expect(JSON.stringify(read)).not.toMatch(/cancelledByName|cancelledAt/);
  const home=await readEmployeeHome(employee,f.db.executor);
  expect(home).toMatchObject({snapshot:{attention:expect.arrayContaining([expect.objectContaining({
    ref:expect.objectContaining({id:input.requestId}),label:expect.stringMatching(/^Time off withdrawn/)
  })])}});
  expect(await listWorkforceLeave(f.owner,'PENDING',f.db.executor)).toMatchObject({state:'ready',data:[]});
  expect(await listWorkforceLeave(f.owner,'CANCELLED',f.db.executor)).toMatchObject({state:'ready',data:[{id:input.requestId,withdrawnByEmployee:true}]});
  expect(await f.q('SELECT kind FROM pto_ledger WHERE request_id=$1',[input.requestId])).toEqual([]);
  expect(await f.q('SELECT id FROM notifications WHERE source_id=$1 AND type=$2',[input.requestId,'TIME_OFF_CANCELLED'])).toEqual([]);
});

it('enforces HTTP intent and session boundaries and exposes the Manager’s own saved request', async () => {
  const requestId = randomUUID();
  const body = {
    kind: 'request', requestId, startDate: '2030-10-12', endDate: '2030-10-12',
    startTime: null, endTime: null, note: '',
  };
  const origin = 'http://127.0.0.1:3000';
  const url = origin + '/api/workforce/leave';
  const headers = { 'x-nevora-workforce': '1', 'content-type': 'application/json', origin };
  const route = (selector: string[] = []) => ({ params: Promise.resolve({ resource: 'leave', selector }) });
  const post = (value: object, overrides: Record<string, string> = {}) =>
    POST(new Request(url, { method: 'POST', headers: { ...headers, ...overrides }, body: JSON.stringify(value) }), route());
  rs.stubEnv('NODE_ENV', 'test');
  rs.stubEnv('FUEL_PORTAL_ORIGIN', origin);
  try {
    rs.mocked(requireSessionMutationProof).mockResolvedValue(f.manager);
    expect((await post(body, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await post({ ...body, requestedByEmployeeId: 'owner' })).status).toBe(400);
    rs.mocked(requireSessionMutationProof).mockResolvedValue(employee);
    expect((await post(body)).status).toBe(403);
    rs.mocked(requireSessionMutationProof).mockResolvedValue(f.manager);
    const submitted = await post(body);
    expect(submitted.status).toBe(200);
    expect(await submitted.json()).toEqual({ state: 'saved', requestId });
    expect(await (await post(body)).json()).toEqual({ state: 'saved', requestId });
    const mine = await GET(new Request(url + '/mine', { headers }), route(['mine']));
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({ state: 'ready', data: [{ id: requestId, status: 'PENDING' }] });
    const withdraw = { kind: 'withdraw', requestId, confirmed: true };
    expect(await (await post(withdraw)).json()).toEqual({ state: 'saved', requestId });
    expect(await (await post(withdraw)).json()).toEqual({ state: 'saved', requestId });
  } finally {
    rs.unstubAllEnvs();
  }
});


it('lets the sole Owner record scheduling unavailability without creating leave or a ledger entry', async () => {
  const current = await readSchedulingRestrictions(f.owner, f.owner.employee.id, f.db.executor);
  expect(await mutateSchedulingRestrictions(f.owner, f.owner.employee.id, {
    kind: 'SET', operationId: randomUUID(), expectedRevision: current.document.revision,
    effectiveWeek: current.earliestWeek, reason: 'Fictional scheduling unavailability',
    unavailable: [{ dayOfWeek: 1, startTime: '00:00', endTime: '24:00' }],
  }, f.db.executor)).toMatchObject({ changed: true });
  expect(await f.q('SELECT id FROM time_off_requests')).toEqual([]);
  expect(await f.q('SELECT id FROM pto_ledger')).toEqual([]);
});

it('replays a native PTO edit after the web changes the non-editable policy fields', async () => {
  const settings = { kind:'PTO_POLICY', code:'VACATION', label:'Vacation', enabled:true,
    fullDayMinutes:480, earnedMinutesPer100Hours:0, carryoverCapMinutes:0 };
  const web = (expectedRevision:number, change = {}) =>
    applyWorkforceCommand(f.owner, {...settings, ...change, expectedRevision, operationId:randomUUID()}, f.db.executor);
  expect(await web(0)).toMatchObject({state:'saved', receipt:{revision:1}});
  const phone = { operationId:randomUUID(), code:'VACATION', label:'Fictional annual leave', enabled:true, fullDayMinutes:420, expectedRevision:1 };
  const command = async () => {
    const basis = await readOwnerPtoPolicyBasis(f.owner, phone.code, phone.expectedRevision, f.db.executor);
    if (basis?.earnedMinutesPer100Hours == null || basis.carryoverCapMinutes == null) throw Error('Policy revision unavailable');
    return policyCommand(phone, {earnedMinutesPer100Hours:basis.earnedMinutesPer100Hours,carryoverCapMinutes:basis.carryoverCapMinutes});
  };
  const saved = await applyWorkforceCommand(f.owner, await command(), f.db.executor);
  expect(saved).toMatchObject({state:'saved', receipt:{revision:2}});
  expect(await web(2, {earnedMinutesPer100Hours:10, carryoverCapMinutes:240})).toMatchObject({state:'saved', receipt:{revision:3}});
  expect(await applyWorkforceCommand(f.owner, await command(), f.db.executor)).toEqual(saved);
  expect((await readWorkforceSettings(f.owner,f.db.executor)).policies).toMatchObject([{revision:3,earnedMinutesPer100Hours:10,carryoverCapMinutes:240}]);
});
