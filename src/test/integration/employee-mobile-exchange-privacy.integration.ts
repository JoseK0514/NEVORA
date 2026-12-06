import {seedShiftChanges,fixtureShift,proof} from './shift-change-fixture';
import {saveWorkspacePresentation} from '../../lib/workspace-presentation/service';
import {createTimeOffRequest} from '../../lib/data/requests';
import {readEmployeeRequests} from '../../lib/data/employee-requests.server';
import {it,expect} from '@rstest/core';
import {randomUUID} from 'node:crypto';
import {createDisposableExchangeDatabase} from './local-postgres';
import {seedOwnedApp,seedOwnedScenario} from './owned-app-fixture';
import {fixtureProof,reviewedFixtureSource} from './shift-change-api';
import {publishScheduleWithRevision} from './management-api';
import {executeShiftChange} from '../../lib/data/shift-changes';
import {readEmployeeExchange} from '../../lib/data/employee-exchange.server';
import type {SqlExecutor,SqlStatement} from '../../lib/notifications/types';
it.each(['detail','list','final-admission','requests-overview'] as const)('rechecks captured location scope before publishing %s after eligibility is revoked during its read',async(point)=>{
 const db=await createDisposableExchangeDatabase({mode:'current-runtime'});
 try{
  await seedOwnedApp(db.executor);const f=await seedOwnedScenario(db.executor,'REV',0),[actor,requester]=f.actors;
  const q=(text:string,values:unknown[]=[])=>db.executor.query({text,values});
  await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[actor]);
  await q('UPDATE shifts SET is_designated_lead=false WHERE id IN($1,$2)',[f.sourceId,f.targetId]);
  for(const locationId of ['loc-1','loc-2'])await publishScheduleWithRevision({locationId,weekStart:f.week,managerId:'QAOWNER'},db.executor);
  const own=await reviewedFixtureSource(db.executor,f.sourceId),offer=await reviewedFixtureSource(db.executor,f.targetId);
  const proposal=await executeShiftChange(await fixtureProof(db.executor,requester),{kind:'PROPOSE_SWAP',operationId:randomUUID(),...offer,targetShiftId:own.sourceShiftId,targetEpisodeId:own.sourceEpisodeId,targetTermsFingerprint:own.sourceTermsFingerprint},db.executor);
  expect(proposal.status).toBe('pending');if(proposal.status!=='pending')throw Error('Fixture proposal failed');
  const proof=await fixtureProof(db.executor,actor);
  let revoked=false;
  const duringRead:SqlExecutor={query:db.executor.query,async transaction(statements:SqlStatement[],signal?:AbortSignal){
   const revoke=async()=>{revoked=true;await q('DELETE FROM employee_location_eligibility WHERE employee_id=$1 AND location_id=$2',[actor,'loc-2']);};
   if(point==='final-admission'&&!revoked&&statements.some(s=>s.text.includes('AS \"validForMs\"')))await revoke();
   const rows=await db.executor.transaction(statements,signal);
   if(point!=='final-admission'&&!revoked&&statements.some(s=>s.text.includes('allowed_location_ids')))await revoke();
   return rows;
  }};
  const result=point==='requests-overview'?await readEmployeeRequests(proof,duringRead):await readEmployeeExchange(proof,duringRead,point==='list'?null:proposal.requestId);
  expect(revoked).toBe(true);
  expect(result).toEqual({state:'unavailable',reason:'access_denied'});
 }finally{await db.dispose();}
});
it('does not label live replacement callout time as recorded report terms when history is unavailable',async()=>{
 const db=await createDisposableExchangeDatabase({mode:'current-runtime'});
 try{
  await seedOwnedApp(db.executor);const f=await seedOwnedScenario(db.executor,'HIS',0),[actor]=f.actors;
  const q=(text:string,values:unknown[]=[])=>db.executor.query({text,values});
  await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[actor]);
  const proof=await fixtureProof(db.executor,actor),source=await reviewedFixtureSource(db.executor,f.sourceId);
  const report=await executeShiftChange(proof,{kind:'SUBMIT_CALLOUT',operationId:randomUUID(),...source,reasonCode:'ILLNESS'},db.executor);
  expect(report.status).toBe('pending');if(report.status!=='pending')throw Error('Fixture report failed');
  await q("UPDATE shifts SET start_time='09:00' WHERE id=$1",[f.sourceId]);
  const historyUnavailable:SqlExecutor={query:db.executor.query,async transaction(statements:SqlStatement[],signal?:AbortSignal){
   if(statements.some(s=>s.text.includes('FROM shift_change_events h JOIN')))throw Error('Controlled history read outage');
   return db.executor.transaction(statements,signal);
  }};
  const result=await readEmployeeExchange(proof,historyUnavailable,report.requestId);
  expect(result.state).toBe('ready');if(result.state!=='ready')throw Error('Expected safe own report context');
  expect(result.detail?.offered).toBeNull();expect(result.detail?.history).toBeNull();
 }finally{await db.dispose();}
});

it('finds older own callouts by workspace month after newer reports fill the recent list, and follows an Owner decision with closed intake', async () => {
 const db=await createDisposableExchangeDatabase({mode:'current-runtime'});
 try {
  const ex=db.executor;
  await seedShiftChanges(ex,{companyAccess:true});
  const source=await fixtureShift(ex,'my-shift');
  await fixtureShift(ex,'other-shift','e2','2035-10-03');
  const report=await executeShiftChange(proof('e1'),{kind:'SUBMIT_CALLOUT',operationId:randomUUID(),...source,reasonCode:'ILLNESS'},ex);
  if(report.status!=='pending')throw Error('Missing pending employee report');
  expect((await executeShiftChange(proof('owner'),{kind:'DECLINE_CALLOUT',operationId:randomUUID(),requestId:report.requestId,expectedRevision:report.revision},ex)).status).toBe('closed');
  await ex.query({text:"UPDATE shift_callouts SET created_at='2025-02-01 03:59:00Z' WHERE id=$1",values:[report.requestId]});
  await ex.query({text:`INSERT INTO shift_callouts(id,shift_id,employee_id,reason_code,status,created_at)
    SELECT 'new-'||n,'my-shift','e1','OTHER','DENIED',timestamptz '2025-02-01 04:00Z'+n*interval '1 hour' FROM generate_series(0,21) n`,values:[]});
  await ex.query({text:"INSERT INTO shift_callouts(id,shift_id,employee_id,reason_code,status,created_at) VALUES('foreign','other-shift','e2','OTHER','DENIED','2025-02-01 03:59Z')",values:[]});
  await createTimeOffRequest({proof:proof('e1'),employeeId:'e1',requestId:randomUUID(),startDate:'2035-10-07',endDate:'2035-10-07'},ex);
  const offered=await fixtureShift(ex,'swap-A','e1','2035-10-04');
  const target=await fixtureShift(ex,'swap-B','e2','2035-10-05');
  const swap=await executeShiftChange(proof('e1'),{kind:'PROPOSE_SWAP',operationId:randomUUID(),...offered,
   targetShiftId:target.sourceShiftId,targetEpisodeId:target.sourceEpisodeId,targetTermsFingerprint:target.sourceTermsFingerprint},ex);
  if(swap.status!=='pending')throw Error('Missing pending swap');
  expect((await executeShiftChange(proof('e2'),{kind:'DECLINE',operationId:randomUUID(),requestId:swap.requestId,expectedRevision:swap.revision},ex)).status).toBe('closed');
  await ex.query({text:"UPDATE shift_exchanges SET created_at='2025-02-01 03:55:00Z' WHERE id=$1",values:[swap.requestId]});
  const recent=await readEmployeeExchange(proof('e1'),ex);
  expect(recent.state).toBe('ready');
  if(recent.state==='ready') {
   expect(recent.activity).toHaveLength(21);
   expect(recent.activity?.map(row=>row.id)).not.toContain(report.requestId);
  }
  let revision=0;
  for (const disabled of [[],['timeOff'],['marketplace'],['timeOff','marketplace']] as const) {
   const saved=await saveWorkspacePresentation(proof('owner'),{section:'modules',disabled:[...disabled],expectedRevision:revision,operationId:randomUUID()},ex);
   revision=saved.revision;
   const hub=await readEmployeeRequests(proof('e1'),ex);
   if(hub.state!=='ready')throw Error('Expected protected requests overview');
   const closed=new Set<string>(disabled);
   expect(hub.modules).toEqual({timeOff:!closed.has('timeOff'),marketplace:!closed.has('marketplace')});
   expect(hub.recent?.some(row=>row.kind==='timeOff')).toBe(!closed.has('timeOff'));
   expect(hub.recent?.some(row=>row.kind==='callout')).toBe(!closed.has('marketplace'));
  }
  for(const [month,expected] of [['2025-01',2],['2025-02',22]] as const) {
   const archive=await readEmployeeExchange(proof('e1'),ex,null,month);
   expect(archive).toMatchObject({state:'ready',enabled:true,intakeOpen:false,historyMonth:month,exchangeCounts:{open:0,forYou:0}});
   if(archive.state!=='ready')throw Error('Expected eligible history');
   expect(archive.activity).toHaveLength(expected);
   expect(archive.activity?.map(row=>row.id)).not.toContain('foreign');
   if(month==='2025-01') {
    expect(archive.activity?.map(row=>[row.id,row.status])).toEqual([[report.requestId,'DENIED'],[swap.requestId,'DENIED']]);
   }
  }
  expect(await readEmployeeExchange(proof('e1'),ex,report.requestId)).toMatchObject({state:'ready',detail:{summary:{id:report.requestId,status:'DENIED'}}});
  const foreign=await readEmployeeExchange(proof('e2'),ex,report.requestId);
  expect(foreign).toMatchObject({state:'ready',detail:null});
 } finally { await db.dispose(); }
});
