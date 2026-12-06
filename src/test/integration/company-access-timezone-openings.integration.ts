import {expect,it,rs} from '@rstest/core';
import {companyAccessFixture} from './company-access-fixture';
import {getWorkspace,saveWorkspaceProfile} from '../../lib/data/workspaces';
import {readOwnPlanRequests,readPlanPeople} from '../../lib/data/schedule-plan-requests.server';
import type {SqlStatement} from '../../lib/notifications/types';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('server-only',()=>({}));
it('holds a reviewed zone change while a future posted opening exists, allowing name edits and resolved openings',async()=>{
 const f=await companyAccessFixture();
 try{
  await f.q(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   SELECT id,'00000000-0000-4000-8000-000000000001','loc-1','2030-10-07','2030-10-07','09:00','17:00','2030-10-07T13:00Z',time_zone,1,1,'REQUESTS','owner' FROM workspaces WHERE singleton`);
  await f.q(`INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('target','loc-1');
   INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('c',64),'target',clock_timestamp()+interval '1 hour');
   INSERT INTO schedule_plan_requests(workspace_id,opening_id,employee_id,state)
   SELECT id,'00000000-0000-4000-8000-000000000001','target','PENDING' FROM workspaces WHERE singleton`);
  const worker:SessionMutationProof={employee:{id:'target',firstName:'Target',lastName:'QA',role:'EMPLOYEE',primaryLocationId:'loc-1'},sessionTokenHash:'c'.repeat(64)};
  const applicantsBefore=await readPlanPeople(f.owner,'2030-10-07',['loc-1'],f.db.executor);
  const ownBefore=await readOwnPlanRequests(worker,true,f.db.executor);
  expect(applicantsBefore.applicants).toHaveLength(1);expect(ownBefore[0]?.requestState).toBe('PENDING');
  const original=await getWorkspace(f.db.executor);
  const save=(timeZone:string,expectedUpdatedAt:string,name=original.name)=>saveWorkspaceProfile({name,timeZone,expectedUpdatedAt,actorEmployeeId:'owner',proof:f.owner},f.db.executor);
  await expect(save('America/New_York',original.updatedAt)).rejects.toThrow('future open shifts');
  expect(await getWorkspace(f.db.executor)).toEqual(original);
  expect(await readPlanPeople(f.owner,'2030-10-07',['loc-1'],f.db.executor)).toEqual(applicantsBefore);
  expect(await readOwnPlanRequests(worker,true,f.db.executor)).toEqual(ownBefore);
  const renamed=await save(original.timeZone,original.updatedAt,'Renamed');
  await f.q("UPDATE schedule_plan_openings SET state='CLOSED'");
  expect((await save('America/New_York',renamed.updatedAt)).timeZone).toBe('America/New_York');
  expect(await f.q('SELECT time_zone FROM schedule_plan_openings')).toEqual([{time_zone:original.timeZone}]);
 }finally{await f.db.dispose();}
});

it.each(['CLOSED','FILLED','past','legacy-zone'] as const)('allows a reviewed zone change with %s opening history without rewriting it',async(kind)=>{
 const f=await companyAccessFixture();
 try{
  await f.q(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   SELECT id,'00000000-0000-4000-8000-000000000002','loc-1','2030-10-07','2030-10-07','09:00','17:00',$1,$2,1,$3,$4,'owner' FROM workspaces WHERE singleton`,
   [kind==='past'?'2020-10-07T13:00Z':'2030-10-07T13:00Z',kind==='legacy-zone'?'America/Chicago':'America/Puerto_Rico',kind==='FILLED'?0:1,['CLOSED','FILLED'].includes(kind)?kind:'REQUESTS']);
  const before=await f.q('SELECT * FROM schedule_plan_openings');
  const workspace=await getWorkspace(f.db.executor);
  const result=await saveWorkspaceProfile({name:workspace.name,timeZone:'America/New_York',expectedUpdatedAt:workspace.updatedAt,actorEmployeeId:'owner',proof:f.owner},f.db.executor);
  expect(result.timeZone).toBe('America/New_York');expect(await f.q('SELECT * FROM schedule_plan_openings')).toEqual(before);
 }finally{await f.db.dispose();}
});

it('rechecks newly committed postings after waiting for their workspace share lock',async()=>{
 const f=await companyAccessFixture();const {Client}=await import('pg');
 const posting=new Client({connectionString:f.db.connectionString});const setting=new Client({connectionString:f.db.connectionString});
 await posting.connect();await setting.connect();
 try{
  const workspace=await getWorkspace(f.db.executor);
  await posting.query('BEGIN');await posting.query('SELECT id FROM workspaces WHERE singleton FOR SHARE');
  const pid=(await setting.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  const executor:import('../../lib/notifications/types').SqlExecutor={query:async<T>(s:SqlStatement)=>(await setting.query(s.text,[...s.values])).rows as T[],transaction:async statements=>{
   await setting.query('BEGIN');try{const results=[];for(const s of statements)results.push((await setting.query(s.text,[...s.values])).rows);await setting.query('COMMIT');return results;}
   catch(error){await setting.query('ROLLBACK');throw error;}
  }};
  const result=saveWorkspaceProfile({name:workspace.name,timeZone:'America/New_York',expectedUpdatedAt:workspace.updatedAt,actorEmployeeId:'owner',proof:f.owner},executor).catch(error=>error);
  for(let tries=0;;tries++){
   const [state]=await f.q<{blocked:boolean}>('SELECT cardinality(pg_blocking_pids($1))>0 AS blocked',[pid]);
   if(state.blocked)break;if(tries===499)throw Error('Workspace lock did not block the setting writer');
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  await posting.query(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   SELECT id,'00000000-0000-4000-8000-000000000003','loc-1','2030-10-07','2030-10-07','09:00','17:00','2030-10-07T13:00Z',time_zone,1,1,'REQUESTS','owner' FROM workspaces WHERE singleton`);
  await posting.query('COMMIT');
  expect(await result).toMatchObject({message:expect.stringContaining('future open shifts')});
  expect(await getWorkspace(f.db.executor)).toEqual(workspace);
 }finally{await posting.query('ROLLBACK');await posting.end();await setting.end();await f.db.dispose();}
});
