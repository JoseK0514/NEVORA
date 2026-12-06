import {afterEach,beforeEach,describe,expect,it} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import {readReports} from '../../lib/reports/service';
import {recordedByDay} from '../../lib/reports/recorded-days';
import type {SqlExecutor} from '../../lib/notifications/types';
import {mutateTimecard} from '../../lib/timecards/service';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
import {randomUUID} from 'node:crypto';
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const period={startDate:'2026-09-21',endDate:'2026-09-27'};
const owner:SessionMutationProof={employee:{id:'c34-owner',role:'OWNER',firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
beforeEach(async()=>{
 f=await createPunchFixture({companyAccess:true});
 await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
 VALUES('D4-T','c34-a','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT',1)`,[f.devices[0].device.id]);
 await f.q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status) VALUES('D4-TO','c34-a','2026-09-23','2026-09-23','PRIVATE ABSENCE REASON','PENDING')");
});
afterEach(async()=>{await f?.db.dispose();});
async function report(){const result=await readReports(owner,period,f.db.executor);if(result.state!=='ready')throw new Error(JSON.stringify(result));return result;}
describe('D4 current-authorized report source',()=>{
 it('reports canonical time, historical observations and private-minimized requests',async()=>{
  const result=await report();expect(result.report.summary.recordedNanoseconds).toBe('28800000000000');expect(result.report.timeOff[0]).toMatchObject({id:'D4-TO',status:'PENDING',employeeId:'c34-a'});
  expect(JSON.stringify(result.source)).not.toContain('PRIVATE ABSENCE REASON');expect(result.report.attendance.limitations).toEqual([{entryId:'D4-T',breakId:null,reason:'schedule_not_captured'}]);expect(result.report.attendance.unavailableEmployeeIds).toEqual([]);expect(result.validForMs).toBeGreaterThan(0);
 });
 it('assembles 301-plus people from one snapshot including the 6-hour employee after page one',async()=>{
  await f.q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) SELECT 'zz-report-'||lpad(n::text,3,'0'),'Report','Person '||n,'800'||n,'EMPLOYEE','loc-1' FROM generate_series(1,301) n");
  await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('D4-LAST','zz-report-301','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T18:00:00Z','CLOCKED_OUT',1)",[f.devices[0].device.id]);
  const result=await report();
  const [count]=await f.q<{count:number}>("SELECT count(*)::integer AS count FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE l.workspace_id=(SELECT workspace_id FROM locations WHERE id='loc-1')");
  expect(result.report.summary.employeeCount).toBe(count.count);
  expect(result.report.summary.recordedNanoseconds).toBe('50400000000000');
  expect(result.report.hoursByEmployee.find(e=>e.id==='zz-report-301')?.recordedNanoseconds).toBe('21600000000000');
 });
 it.each(['missing','stale','source-stale','duplicate'] as const)('refuses a %s report page without returning partial hours',async(mode)=>{
  await f.q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) SELECT 'zz-report-'||n,'Report','Person '||n,'800'||n,'EMPLOYEE','loc-1' FROM generate_series(1,301) n");
  let changed=false;
  const executor:SqlExecutor={...f.db.executor,transaction:async statements=>{
   const results=await f.db.executor.transaction(statements);
   return results.map(rows=>{
    if(!rows.length||!rows[0]||typeof rows[0]!=='object'||!('source' in rows[0]))return rows;
    changed=true;
    const pages=structuredClone(rows) as {observedAt:string;source:{observedAt:string}}[];
    if(mode==='missing')return pages.slice(0,1);
    if(mode==='duplicate')return [pages[0],pages[0]];
    if(mode==='stale'){pages[1].observedAt='2020-01-01T00:00:00Z';pages[1].source.observedAt=pages[1].observedAt;}
    else pages[1].source.observedAt='2020-01-01T00:00:00Z';
    return pages;
   });
  }};
  expect(await readReports(owner,period,executor)).toEqual({state:'unavailable',reason:'read_failed'});
  expect(changed).toBe(true);
 });
 it('keeps the live and finalized 105-minute daily chart across a stored PR-to-NY change',async()=>{
  // Keep the normal history trigger and guards; pin only its clock in this owned fixture.
  const [definition]=await f.q<{sql:string}>("SELECT pg_get_functiondef('record_workspace_time_zone_change()'::regprocedure) AS sql");
  await f.q(definition.sql.replaceAll('clock_timestamp()',"TIMESTAMPTZ '2026-11-02T18:00:00Z'"));
  await f.q("UPDATE workspaces SET time_zone='America/New_York'");await f.q(definition.sql);
  await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('D4-ZONE','c34-a','loc-1',$1,'2026-11-03T04:15:00Z','2026-11-03T06:00:00Z','CLOCKED_OUT',1)",[f.devices[0].device.id]);
  const transitionPeriod={startDate:'2026-11-02',endDate:'2026-11-03'};
  const live=await readReports(owner,transitionPeriod,f.db.executor);if(live.state!=='ready')throw Error(JSON.stringify(live));
  expect(live.report.summary.recordedNanoseconds).toBe('6300000000000');
  expect(recordedByDay(live.report)).toEqual([{date:'2026-11-02',minutes:45},{date:'2026-11-03',minutes:60}]);
  const card=live.report.cards.find(c=>c.card.employeeId==='c34-a')!;
  const command={...transitionPeriod,employeeId:'c34-a',expectedRevision:0,expectedSourceHash:card.sourceHash,operationId:randomUUID(),action:'APPROVE' as const};
  expect((await mutateTimecard(owner,command,f.db.executor)).status).toBe('approved');
  expect((await mutateTimecard(owner,{...command,expectedRevision:1,operationId:randomUUID(),action:'FINALIZE'},f.db.executor)).status).toBe('finalized');
  const frozen=await readReports(owner,transitionPeriod,f.db.executor);if(frozen.state!=='ready')throw Error(JSON.stringify(frozen));
  expect(frozen.report.cards.find(c=>c.card.employeeId==='c34-a')?.state).toBe('FINALIZED');
  expect(recordedByDay(frozen.report)).toEqual(recordedByDay(live.report));
 });
 it('includes future leave submitted during the week and preserves the leave-date report',async()=>{
  await f.q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status,created_at) VALUES
   ('D4-SUBMITTED','c34-a','2026-10-07','2026-10-07','PRIVATE FUTURE REASON','PENDING','2026-09-21T04:00:00Z'),
   ('D4-NEXT','c34-a','2026-10-08','2026-10-08','PRIVATE FUTURE REASON','PENDING','2026-09-28T04:00:00Z')`);
  const result=await report();
  expect(result.report.timeOffSubmitted.map(request=>request.id)).toEqual(['D4-SUBMITTED']);
  expect(result.report.timeOff.map(request=>request.id)).toEqual(['D4-TO']);
  expect(JSON.stringify(result.source)).not.toContain('PRIVATE FUTURE REASON');
 });
 it('preserves finalized snapshots in reporting after an employee label changes',async()=>{
  const current=(await report()).report.cards.find(c=>c.source.employeeId==='c34-a')!;
  const command={employeeId:'c34-a',...period,expectedRevision:0,expectedSourceHash:current.sourceHash,action:'APPROVE' as const,operationId:randomUUID()};
  expect((await mutateTimecard(owner,command,f.db.executor)).status).toBe('approved');
  expect((await mutateTimecard(owner,{...command,operationId:randomUUID(),action:'FINALIZE',expectedRevision:1},f.db.executor)).status).toBe('finalized');
  await f.q("UPDATE employees SET first_name='Changed label' WHERE id='c34-a'");
  const final=(await report()).report.approvals.find(c=>c.employeeId==='c34-a')!;expect(final.state).toBe('FINALIZED');expect(final.employeeName).toBe('Avery QA');
 });
 it('requires current management authority and refuses a stale role proof',async()=>{
  await f.q("UPDATE employees SET role='LEAD' WHERE id='c34-owner'");expect(await readReports(owner,period,f.db.executor)).toEqual({state:'unavailable',reason:'access_denied'});
 });
 it('refuses expired or revoked sessions',async()=>{
  await f.q("DELETE FROM employee_sessions WHERE employee_id='c34-owner'");expect(await readReports(owner,period,f.db.executor)).toEqual({state:'unavailable',reason:'access_denied'});
 });
 it('does not expose a report to employee or Lead roles',async()=>{
  expect((await readReports({...owner,employee:{...owner.employee,role:'EMPLOYEE'}},period,f.db.executor)).state).toBe('unavailable');
  expect((await readReports({...owner,employee:{...owner.employee,role:'LEAD'}},period,f.db.executor)).state).toBe('unavailable');
 });
 it('rechecks authority after source projection and returns no source on late logout',async()=>{
  const executor={...f.db.executor,query:async<T>(statement:Parameters<typeof f.db.executor.query>[0])=>{if(statement.text.includes('clock_timestamp()::text AS at'))await f.q("DELETE FROM employee_sessions WHERE employee_id='c34-owner'");return f.db.executor.query<T>(statement);}};
  expect(await readReports(owner,period,executor)).toEqual({state:'unavailable',reason:'access_denied'});
 });
});
