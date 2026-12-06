import {readTimecards,mutateTimecard} from '../../lib/timecards/service';
import {recordShiftAbsence} from '../../lib/timecards/shift-absence.server';
import { applyWorkforceCommand } from '../../lib/workforce/settings.server';
import {randomUUID} from 'node:crypto';
import {afterEach,beforeEach,expect,it} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import {submitDelegatedTimeCorrection,reviewTimeCorrection,submitTimeCorrection} from '../../lib/time-corrections/service';
import {readDelegatedTimeCorrections,readManagerTimeCorrections} from '../../lib/data/time-corrections.server';
import {assignOperationalScope,readOwnerOperationalScope} from '../../lib/company-access/operational-scope.server';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
import type {CorrectionRequestCommand} from '../../lib/time-corrections/validation';
import type {SqlExecutor} from '../../lib/notifications/types';
import {Client} from 'pg';
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const actor=(id:string,role:'OWNER'|'MANAGER'|'EMPLOYEE',hash:string):SessionMutationProof=>({employee:{id,firstName:'Fictional',lastName:'QA',role,primaryLocationId:'loc-1'},sessionTokenHash:hash.repeat(64)});
const owner=actor('c34-owner','OWNER','a'),manager=actor('delegated-manager','MANAGER','c'),worker=actor('c34-a','EMPLOYEE','d');
const ago=(m:number)=>new Date(Date.now()-m*60000).toISOString();
const command=():CorrectionRequestCommand=>({operationId:randomUUID(),kind:'ENTRY_BOUNDARY',timeEntryId:'delegated-entry',proposedStartAt:ago(235),proposedEndAt:ago(125),reason:'Confirmed with the worker; a different manager must review.'});
beforeEach(async()=>{
 f=await createPunchFixture({breaks:true,companyAccess:true});
 await f.q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('delegated-manager','Morgan','QA','559','MANAGER','loc-1');INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('c',64),'delegated-manager',clock_timestamp()+interval '1 day'),(repeat('d',64),'c34-a',clock_timestamp()+interval '1 day')");
 expect((await applyWorkforceCommand(owner,{kind:'PERMISSION',operationId:randomUUID(),employeeId:manager.employee.id,
  locationId:'loc-1',permission:'REVIEW_TIME_EXCEPTION',granted:true,expectedRevision:0},f.db.executor)).state).toBe('saved');
 await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('delegated-entry','c34-a','loc-1',$1,$2,$3,'CLOCKED_OUT',4)",[f.devices[0].device.id,ago(240),ago(120)]);
});
afterEach(async()=>{if(f)await f.db.dispose();});
async function grant(mode:'COMPANY'|'LOCATIONS'='COMPANY'){
 const v=await readOwnerOperationalScope(owner,manager.employee.id,f.db.executor);if(v.state!=='ready')throw Error('Scope unavailable');const c=v.data.current;
 expect((await assignOperationalScope(owner,manager.employee.id,{operationId:randomUUID(),action:'ASSIGN',expectedEmployeeVersion:c.employeeUpdatedAt,expectedScopeRevision:c.scopeRevision,expectedRoleGeneration:c.roleGeneration,scope:mode==='COMPANY'?{mode,locationIds:[]}:{mode,locationIds:['loc-1']}},f.db.executor)).state).toBe('saved');
}
async function submit(who=owner,c=command(),target='c34-a'){return submitDelegatedTimeCorrection(who,target,c,f.db.executor);}
async function review(who:SessionMutationProof,id:string,decision:'APPROVE'|'REJECT'='APPROVE'){return reviewTimeCorrection(who,{operationId:randomUUID(),requestId:id,expectedRevision:1,decision},f.db.executor);}
it('records a delegated proposal without changing raw or effective time and keeps its real requester',async()=>{
 const before=await f.q("SELECT to_jsonb(t) AS value FROM time_entries t WHERE id='delegated-entry'");const c=command(),result=await submit(owner,c);expect(result).toMatchObject({status:'pending',operationId:c.operationId});
 expect(await f.q('SELECT employee_id,requested_by_employee_id FROM time_correction_requests WHERE id=$1',[c.operationId])).toEqual([{employee_id:'c34-a',requested_by_employee_id:'c34-owner'}]);
 expect(await f.q('SELECT actor_employee_id,event_kind FROM time_correction_events WHERE request_id=$1',[c.operationId])).toEqual([{actor_employee_id:'c34-owner',event_kind:'REQUESTED'}]);
 expect(await f.q("SELECT to_jsonb(t) AS value FROM time_entries t WHERE id='delegated-entry'")).toEqual(before);expect(await f.q('SELECT count(*)::int AS n FROM time_correction_adjustments')).toEqual([{n:0}]);
});
it.each(['APPROVE','REJECT'] as const)('blocks the requester and target from %s, including direct SQL ledger insertion',async decision=>{
 const c=command();expect((await submit(owner,c)).status).toBe('pending');expect(await review(owner,c.operationId,decision)).toEqual({status:'blocked',reason:'self_review'});
 expect(await review(worker,c.operationId,decision)).toEqual({status:'unavailable'});
 for(const actorId of ['c34-owner','c34-a'])await expect(f.q("INSERT INTO time_correction_events(id,request_id,revision,event_kind,actor_employee_id,operation_hash,adjustment_id,result) VALUES($1,$2,2,$3,$4,repeat('1',64),$5,'{}')",[randomUUID(),c.operationId,decision==='APPROVE'?'APPROVED':'REJECTED',actorId,decision==='APPROVE'?randomUUID():null])).rejects.toThrow(/SELF_REVIEW/);
 expect(await f.q('SELECT count(*)::int AS n FROM time_correction_adjustments')).toEqual([{n:0}]);
});
it('lets a different currently authorized Manager approve and records an adjustment without rewriting the punch',async()=>{
 await grant();const c=command();expect((await submit(owner,c)).status).toBe('pending');expect((await review(manager,c.operationId)).status).toBe('approved');
 expect(await f.q("SELECT version FROM time_entries WHERE id='delegated-entry'")).toEqual([{version:4}]);expect(await f.q('SELECT created_by FROM time_correction_adjustments')).toEqual([{created_by:'delegated-manager'}]);
});
it('lets a Company Manager request and a different Owner review, with submitter controls visible in the queue',async()=>{
 await grant();const c=command();expect((await submit(manager,c)).status).toBe('pending');const queue=await readManagerTimeCorrections(manager,f.db.executor);expect(queue.state).toBe('ready');if(queue.state==='ready')expect(queue.requests).toEqual([expect.objectContaining({isSelf:true,requestedByName:'Morgan QA'})]);
 expect((await review(owner,c.operationId)).status).toBe('approved');
});
it('requires current Company management access for both delegated read and write',async()=>{
 for(const who of [worker,manager]){expect((await submit(who)).status).toBe('unavailable');expect(await readDelegatedTimeCorrections(who,'c34-a',f.db.executor)).toMatchObject({state:'unavailable',reason:'access_denied'});}
 await grant('LOCATIONS');expect((await submit(manager)).status).toBe('unavailable');await grant();expect((await submit(manager)).status).toBe('pending');
});
it('rejects self-targeting and wrong employee ownership and does not broaden the existing self command',async()=>{
 expect((await submit(owner,command(),'c34-owner')).status).toBe('unavailable');expect((await submit(owner,command(),'c34-b')).status).toBe('unavailable');
 expect(await submitTimeCorrection(owner,{...command(),employeeId:'c34-a'} as unknown as CorrectionRequestCommand,f.db.executor).catch(()=>({status:'invalid'}))).toEqual({status:'invalid'});
});
it('replays exactly once, rejects changed intent and checks current authority before receipt recovery',async()=>{
 await grant();const c=command(),first=await submit(manager,c);expect(first.status).toBe('pending');expect(await submit(manager,c)).toEqual(first);expect(await submit(manager,{...c,reason:'Different reason.'})).toEqual({status:'conflict'});
 await f.q("DELETE FROM employee_sessions WHERE employee_id='delegated-manager'");expect((await submit(manager,c)).status).toBe('unavailable');expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:1}]);
});
it('rejects a NULL fingerprint even when a direct SQL caller reuses an existing delegated operation',async()=>{
 const c=command();expect((await submit(owner,c)).status).toBe('pending');const [w]=await f.q<{id:string}>('SELECT id FROM workspaces WHERE singleton');
 await expect(f.q("SELECT nevora_submit_delegated_time_correction($1::uuid,$2,'c34-a','c34-owner','ENTRY_BOUNDARY','delegated-entry',NULL,NULL,$3::timestamptz,$4::timestamptz,$5,NULL)",[c.operationId,w.id,c.proposedStartAt,c.proposedEndAt,c.reason])).rejects.toThrow(/nevora_correction_INVALID/);
});
it('refuses a revoked Company grant and inactive actor before returning a saved proposal',async()=>{
 await grant();const c=command();expect((await submit(manager,c)).status).toBe('pending');await grant('LOCATIONS');expect((await submit(manager,c)).status).toBe('unavailable');expect(await readDelegatedTimeCorrections(manager,'c34-a',f.db.executor)).toMatchObject({state:'unavailable',reason:'access_denied'});await grant();await f.q("UPDATE employees SET active=false WHERE id='delegated-manager'");expect((await submit(manager,c)).status).toBe('unavailable');
});
it.each(['expired_session','inactive_actor'] as const)('rechecks %s after a real target employee lock wait before inserting a delegated proposal',async change=>{
 await grant();const blocker=new Client({connectionString:f.db.connectionString});await blocker.connect();let pending:ReturnType<typeof submit>|undefined;
 try{
  await blocker.query('BEGIN');await blocker.query("SELECT id FROM employees WHERE id='c34-a' FOR UPDATE");pending=submit(manager);
  const deadline=Date.now()+5000;let waiting=false;
  while(Date.now()<deadline){const [row]=await f.q<{waiting:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM employees WHERE id=ANY%') AS waiting");if(row.waiting){waiting=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}
  expect(waiting).toBe(true);
  await f.q(change==='expired_session'?"UPDATE employee_sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE employee_id='delegated-manager'":"UPDATE employees SET active=false WHERE id='delegated-manager'");
  await blocker.query('COMMIT');expect((await pending).status).toBe('unavailable');expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:0}]);
 }finally{await blocker.query('ROLLBACK').catch(()=>{});await blocker.end();await pending?.catch(()=>{});}
});
it('recovers an actual committed proposal after its transaction acknowledgement is lost',async()=>{
 const c=command();let lost=false;const transport:SqlExecutor={query:s=>f.db.executor.query(s),transaction:async statements=>{const result=await f.db.executor.transaction(statements);if(!lost&&statements.some(s=>s.text.includes('nevora_submit_delegated_time_correction'))){lost=true;throw Error('Fictional lost acknowledgement');}return result;}};
 expect(await submitDelegatedTimeCorrection(owner,'c34-a',c,transport)).toEqual({status:'outcome-unknown',operationId:c.operationId});expect((await submit(owner,c)).status).toBe('pending');expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:1}]);
});
it('preserves recorded break evidence and allows a separately reviewed delegated break adjustment',async()=>{
 await grant();const type=f.breakType!;await f.q("INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at,version,break_type_id,break_type_snapshot) VALUES('delegated-break','delegated-entry',$1,$2,2,$3,$4)",[ago(190),ago(175),type.id,JSON.stringify({id:type.id,version:type.version,name:type.name,category:type.category,targetMinutes:type.targetMinutes})]);
 const before=await f.q("SELECT to_jsonb(b) AS value FROM break_entries b WHERE id='delegated-break'"),c:CorrectionRequestCommand={operationId:randomUUID(),kind:'BREAK_BOUNDARY',timeEntryId:'delegated-entry',breakEntryId:'delegated-break',proposedStartAt:ago(185),proposedEndAt:ago(170),reason:'Break boundaries confirmed for a separate review.'};expect((await submit(owner,c)).status).toBe('pending');expect((await review(manager,c.operationId)).status).toBe('approved');expect(await f.q("SELECT to_jsonb(b) AS value FROM break_entries b WHERE id='delegated-break'")).toEqual(before);
});
it('serializes concurrent identical submissions and rejects a second pending business proposal',async()=>{
 const c=command(),results=await Promise.all([submit(owner,c),submit(owner,c)]);expect(results.every(r=>r.status==='pending')).toBe(true);expect((await submit(owner,{...c,operationId:randomUUID()})).status).toBe('conflict');expect(await f.q('SELECT count(*)::int AS n FROM time_correction_events')).toEqual([{n:1}]);
});
it('supports inactive targets without reactivating their account or fabricating their session',async()=>{
 await f.q("UPDATE employees SET active=false WHERE id='c34-a';DELETE FROM employee_sessions WHERE employee_id='c34-a'");expect((await submit()).status).toBe('pending');expect(await f.q("SELECT active FROM employees WHERE id='c34-a'")).toEqual([{active:false}]);
});
it('supports missing-time proposals and explicit approved missing-time supersession with separate reviewers',async()=>{
 await grant();const c:CorrectionRequestCommand={operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:ago(600),proposedEndAt:ago(500),reason:'Unrecorded work confirmed for review.'};expect((await submit(owner,c)).status).toBe('pending');const approved=await review(manager,c.operationId);expect(approved.status).toBe('approved');if(approved.status!=='approved')throw Error('Approval unavailable');
 const next={...c,operationId:randomUUID(),targetAdjustmentId:approved.adjustmentId,expectedBaseRevision:2,proposedEndAt:ago(490)};expect((await submit(manager,next)).status).toBe('pending');expect((await review(owner,next.operationId)).status).toBe('approved');expect(await f.q('SELECT count(*)::int AS n FROM time_correction_adjustments WHERE supersedes_adjustment_id=$1',[approved.adjustmentId])).toEqual([{n:1}]);
});

it('selects the exact historical timecard entries and current missing adjustments for this employee',async()=>{
 const period={startDate:'2020-05-04',endDate:'2020-05-10'};
 await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
   SELECT 'historical-'||n,'c34-a','loc-1',$1,'2020-05-05T14:00Z'::timestamptz+n*interval '1 day',
     '2020-05-05T16:00Z'::timestamptz+n*interval '1 day','CLOCKED_OUT',1 FROM generate_series(0,29) n`,[f.devices[0].device.id]);
 const proposed:CorrectionRequestCommand={operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',
   proposedStartAt:'2020-05-04T14:00Z',proposedEndAt:'2020-05-04T15:00Z',reason:'Historical missing shift'};
 await grant();
 expect((await submit(owner,proposed)).status).toBe('pending');
 const approved=await review(manager,proposed.operationId);
 expect(approved.status).toBe('approved');
 for(let i=0;i<51;i++){
   const proposal={...proposed,operationId:randomUUID(),proposedStartAt:ago(660+i*3),proposedEndAt:ago(659+i*3)};
   expect((await submit(owner,proposal)).status).toBe('pending');
 }
 const historic=await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,period);
 if(historic.state!=='ready')throw Error('Historical read unavailable: '+historic.reason);
 expect(historic.targets.map(item=>item.timeEntryId).sort()).toEqual(Array.from({length:6},(_,i)=>'historical-'+i));
 expect(historic.requests.map(item=>item.id)).toEqual([proposed.operationId]);
 expect(historic.requests[0].currentAdjustmentId).toBe(approved.status==='approved'?approved.adjustmentId:null);
 const other=await readDelegatedTimeCorrections(owner,'c34-b',f.db.executor,period);
 expect(other).toMatchObject({state:'ready',requests:[],targets:[]});
 await grant('LOCATIONS');
 expect(await readDelegatedTimeCorrections(manager,'c34-a',f.db.executor,period)).toMatchObject({state:'unavailable',reason:'access_denied'});
});

it('resolves only the current published missing assignment and flags an existing pending request',async()=>{
 const period={startDate:'2020-05-04',endDate:'2020-05-10'};
 await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('context-week','loc-1','2020-05-04','PUBLISHED','c34-owner');INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('context-shift','context-week','c34-a','2020-05-05','08:00','16:00')");
 const read=()=>readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,period,'legacy:context-shift');
 expect(await read()).toMatchObject({state:'unavailable'});
 await f.q("UPDATE shifts SET legacy_is_published=true WHERE id='context-shift'");
 expect(await read()).toMatchObject({state:'ready',employeeId:'c34-a',shiftContext:{assignmentId:'legacy:context-shift',date:'2020-05-05',locationId:'loc-1',blocked:null,requestId:null}});
 expect(await readDelegatedTimeCorrections(owner,'c34-b',f.db.executor,period,'legacy:context-shift')).toMatchObject({state:'unavailable'});
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,undefined,'legacy:context-shift')).toMatchObject({state:'unavailable'});
 expect(await readDelegatedTimeCorrections(worker,'c34-a',f.db.executor,period,'legacy:context-shift')).toMatchObject({state:'unavailable',reason:'access_denied'});
 const proposal:CorrectionRequestCommand={operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:'2020-05-05T12:00Z',proposedEndAt:'2020-05-05T13:00Z',reason:'Person confirmed actual worked interval.'};
 expect((await submit(owner,proposal)).status).toBe('pending');
 expect(await read()).toMatchObject({state:'ready',shiftContext:{blocked:'pending',requestId:proposal.operationId}});
 await f.q("UPDATE schedules SET status='DRAFT' WHERE id='context-week'");
 expect(await read()).toMatchObject({state:'ready',shiftContext:{blocked:'pending',requestId:proposal.operationId}});
 await f.q("UPDATE shifts SET legacy_is_published=false WHERE id='context-shift'");
 expect(await read()).toMatchObject({state:'unavailable'});
});

it('returns site-only independent-review advice without identities and distinguishes absent permission from qualified review',async()=>{
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',false),('c34-a','fictional-unused',false)");
 const read=()=>readDelegatedTimeCorrections(owner,'c34-a',f.db.executor);
 expect(await read()).toMatchObject({state:'ready',reviewPreflight:{status:'ready',independentlyReviewableLocationIds:[],targetCanSelfRequest:true}});
 await grant('LOCATIONS');
 const qualified=await read();
 expect(qualified).toMatchObject({state:'ready',reviewPreflight:{status:'ready',independentlyReviewableLocationIds:['loc-1'],targetCanSelfRequest:true}});
 if(qualified.state==='ready')expect(Object.keys(qualified.reviewPreflight!).sort()).toEqual(['hasOtherReviewerInWorkspace','independentlyReviewableLocationIds','scope','status','targetCanSelfRequest']);
 expect((await applyWorkforceCommand(owner,{kind:'PERMISSION',operationId:randomUUID(),employeeId:manager.employee.id,locationId:'loc-1',permission:'REVIEW_TIME_EXCEPTION',granted:false,expectedRevision:1},f.db.executor)).state).toBe('saved');
 expect(await read()).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[]}});
});
it('reports no reviewer with only one Owner and never recommends self service to an inactive target or Owner',async()=>{
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('c34-a','fictional-unused',false)");
 await f.q("UPDATE employees SET active=false WHERE id='delegated-manager'");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{status:'ready',independentlyReviewableLocationIds:[],targetCanSelfRequest:true}});
 await f.q("UPDATE employees SET active=false WHERE id='c34-a'");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{targetCanSelfRequest:false}});
 await f.q("UPDATE employees SET active=true,role='OWNER' WHERE id='c34-a'");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[],targetCanSelfRequest:false}});
});
it('excludes a Manager with only another location scope and excludes proposer from the candidate set',async()=>{
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',false),('c34-owner','fictional-unused',false) ON CONFLICT(employee_id) DO NOTHING");
 await grant();
 const current=await readOwnerOperationalScope(owner,manager.employee.id,f.db.executor);if(current.state!=='ready')throw Error('missing scope');
 expect((await assignOperationalScope(owner,manager.employee.id,{operationId:randomUUID(),action:'ASSIGN',expectedEmployeeVersion:current.data.current.employeeUpdatedAt,expectedScopeRevision:current.data.current.scopeRevision,expectedRoleGeneration:current.data.current.roleGeneration,scope:{mode:'LOCATIONS',locationIds:['loc-2']}},f.db.executor)).state).toBe('saved');
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[]}});
 await grant();
 expect(await readDelegatedTimeCorrections(manager,'c34-owner',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[],targetCanSelfRequest:false}});
});

it('treats forced credential recovery as unavailable capability for reviewer and self-service target',async()=>{
 await grant();
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',true),('c34-a','fictional-unused',true)");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[],targetCanSelfRequest:false}});
});

it('does not suggest an unregistered target or count an unregistered independent Manager',async()=>{
 await grant();
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:[],targetCanSelfRequest:false}});
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',false),('c34-a','fictional-unused',false)");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{independentlyReviewableLocationIds:['loc-1'],targetCanSelfRequest:true}});
});

it('proves workspace-wide absence for inactive targets with recorded entry and break targets',async()=>{
 await f.q("INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at,version) VALUES('preflight-break','delegated-entry',$1,$2,1)",[ago(200),ago(190)]);
 await f.q("UPDATE employees SET active=false WHERE id IN ('delegated-manager','c34-a')");
 const result=await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor);
 expect(result).toMatchObject({state:'ready',reviewPreflight:{hasOtherReviewerInWorkspace:false,targetCanSelfRequest:false}});
 if(result.state==='ready'){expect(result.targets.some(t=>t.kind==='ENTRY_BOUNDARY'&&t.timeEntryId==='delegated-entry')).toBe(true);expect(result.targets.some(t=>t.kind==='BREAK_BOUNDARY'&&t.breakEntryId==='preflight-break')).toBe(true);}
});
it('distinguishes a reviewer at another granted site from no reviewer anywhere',async()=>{
 await f.q("DELETE FROM employee_location_eligibility WHERE employee_id='c34-a' AND location_id='loc-2'");
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',false)");
 await grant();
 expect((await applyWorkforceCommand(owner,{kind:'PERMISSION',operationId:randomUUID(),employeeId:manager.employee.id,locationId:'loc-2',permission:'REVIEW_TIME_EXCEPTION',granted:true,expectedRevision:0},f.db.executor)).state).toBe('saved');
 const current=await readOwnerOperationalScope(owner,manager.employee.id,f.db.executor);if(current.state!=='ready')throw Error('missing scope');
 expect((await assignOperationalScope(owner,manager.employee.id,{operationId:randomUUID(),action:'ASSIGN',expectedEmployeeVersion:current.data.current.employeeUpdatedAt,expectedScopeRevision:current.data.current.scopeRevision,expectedRoleGeneration:current.data.current.roleGeneration,scope:{mode:'LOCATIONS',locationIds:['loc-2']}},f.db.executor)).state).toBe('saved');
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{hasOtherReviewerInWorkspace:true,independentlyReviewableLocationIds:[]}});
 expect((await applyWorkforceCommand(owner,{kind:'PERMISSION',operationId:randomUUID(),employeeId:manager.employee.id,locationId:'loc-2',permission:'REVIEW_TIME_EXCEPTION',granted:false,expectedRevision:1},f.db.executor)).state).toBe('saved');
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor)).toMatchObject({reviewPreflight:{hasOtherReviewerInWorkspace:false}});
});


const historicalPeriod={startDate:'2020-05-04',endDate:'2020-05-10'};
async function historicalAssignments(){
 await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
 VALUES('r3-pub','2020-05-04',1,'PUBLISH','c34-owner');
 INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
 VALUES('r3-am','r3-pub','r3-am-shift','r3-week','loc-1','c34-a','2020-05-05','08:00','12:00'),
 ('r3-pm','r3-pub','r3-pm-shift','r3-week','loc-1','c34-a','2020-05-05','13:00','17:00'),
 ('r3-night','r3-pub','r3-night-shift','r3-week','loc-1','c34-a','2020-05-06','22:00','06:00')`);
}
const historicalProposal=():Extract<CorrectionRequestCommand,{kind:'MISSING_ENTRY'}>=>({operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:'2020-05-05T12:00:00Z',proposedEndAt:'2020-05-05T16:00:00Z',reason:'Verified historical work.'});
it('R3 keeps a legacy morning proposal separate from an afternoon missing shift',async()=>{
 await historicalAssignments();const proposal=historicalProposal();expect((await submit(owner,proposal)).status).toBe('pending');
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-am')).toMatchObject({state:'ready',shiftContext:{blocked:'pending',requestId:proposal.operationId}});
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-pm')).toMatchObject({state:'ready',shiftContext:{blocked:null,requestId:null}});
});
it('R3 opens the verified historical shift at a retired location',async()=>{
 await historicalAssignments();await grant();
 await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('delegated-manager','fictional-unused',false)");
 await f.q("UPDATE locations SET active=false WHERE id='loc-1';DELETE FROM employee_location_eligibility WHERE employee_id='c34-a' AND location_id='loc-1'");
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-am')).toMatchObject({state:'ready',locations:expect.arrayContaining([expect.objectContaining({id:'loc-1'})]),shiftContext:{blocked:null},reviewPreflight:{independentlyReviewableLocationIds:['loc-1']}});
});

it('R3 saves retired-site work only with a verified assignment and permits an independent retained Company reviewer',async()=>{
 await historicalAssignments();await grant();
 await f.q("UPDATE locations SET active=false WHERE id='loc-1';DELETE FROM employee_location_eligibility WHERE employee_id='c34-a' AND location_id='loc-1'");
 const original=await f.q('SELECT to_jsonb(p) AS value FROM schedule_publication_revision_shifts p ORDER BY id');
 const generic=historicalProposal();expect((await submit(owner,generic)).status).toBe('unavailable');
 const assigned={...generic,assignmentId:'r3-am'};
 expect((await submit(owner,{...assigned,assignmentId:'r3-pm'})).status).toBe('blocked');
 expect((await submit(owner,assigned,'c34-b')).status).toBe('blocked');
 const saved=await submit(owner,assigned);expect(saved.status).toBe('pending');expect(await submit(owner,assigned)).toEqual(saved);
 expect(await readManagerTimeCorrections(manager,f.db.executor)).toMatchObject({state:'ready',requests:expect.arrayContaining([expect.objectContaining({id:assigned.operationId,assignmentId:'r3-am'})])});
 expect((await review(owner,assigned.operationId)).status).toBe('blocked');
 expect((await review(manager,assigned.operationId)).status).toBe('approved');
 expect(await f.q('SELECT location_id,effective_start_at::text FROM time_correction_adjustments')).toEqual([{location_id:'loc-1',effective_start_at:'2020-05-05 12:00:00+00'}]);
 expect(await f.q('SELECT to_jsonb(p) AS value FROM schedule_publication_revision_shifts p ORDER BY id')).toEqual(original);
 expect(await f.q("SELECT active FROM locations WHERE id='loc-1'")).toEqual([{active:false}]);
});
it('R3 binds non-overlapping proposals to one assignment and serializes concurrent requests',async()=>{
 await historicalAssignments();const a={...historicalProposal(),assignmentId:'r3-am',proposedEndAt:'2020-05-05T13:00:00Z'};
 const b={...a,operationId:randomUUID(),proposedStartAt:'2020-05-05T14:00:00Z',proposedEndAt:'2020-05-05T15:00:00Z'};
 const outcomes=await Promise.all([submit(owner,a),submit(owner,b)]);expect(outcomes.map(r=>r.status).sort()).toEqual(['conflict','pending']);
 expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:1}]);
 const night={...a,operationId:randomUUID(),assignmentId:'r3-night',proposedStartAt:'2020-05-07T04:00:00Z',proposedEndAt:'2020-05-07T08:00:00Z'};
 expect((await submit(owner,night)).status).toBe('pending');
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-night')).toMatchObject({state:'ready',shiftContext:{blocked:'pending',requestId:night.operationId}});
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-pm')).toMatchObject({state:'ready',shiftContext:{blocked:null}});
});

it('R3 preserves active-site eligibility and rejects callouts, worked and superseded assignments',async()=>{
 await historicalAssignments();const assigned={...historicalProposal(),assignmentId:'r3-am'};
 await f.q("DELETE FROM employee_location_eligibility WHERE employee_id='c34-a' AND location_id='loc-1'");
 expect((await submit(owner,assigned)).status).toBe('unavailable');
 await f.q("INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('c34-a','loc-1')");
 await f.q(`INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
 VALUES('r3-callout','r3-pub','r3-callout-shift','r3-week','loc-1','c34-a','2020-05-08','08:00','12:00',true)`);
 expect((await submit(owner,{...assigned,assignmentId:'r3-callout',proposedStartAt:'2020-05-08T12:00:00Z',proposedEndAt:'2020-05-08T16:00:00Z'})).status).toBe('blocked');
 await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('r3-work','c34-a','loc-1',$1,'2020-05-05T12:00:00Z','2020-05-05T13:00:00Z','CLOCKED_OUT',1)",[f.devices[0].device.id]);
 expect((await submit(owner,assigned)).status).toBe('blocked');
 await f.q("INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('r3-republish','2020-05-04',2,'PUBLISH','c34-owner')");
 expect((await submit(owner,{...assigned,assignmentId:'r3-pm',proposedStartAt:'2020-05-05T17:00:00Z',proposedEndAt:'2020-05-05T19:00:00Z'})).status).toBe('blocked');
 expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:0}]);
});
it('R3 rejects a resolved absence and preserves the finalized-period interlock',async()=>{
 await historicalAssignments();let view=await readTimecards(owner,historicalPeriod,f.db.executor);if(view.state!=='ready')throw Error('Ready card required');
 const current=view.cards.find(c=>c.source.employeeId==='c34-a')!;
 expect((await recordShiftAbsence(owner,{operationId:randomUUID(),employeeId:'c34-a',assignmentId:'r3-am',locationId:'loc-1',...historicalPeriod,expectedRevision:current.revision,expectedSourceHash:current.sourceHash,decision:{action:'RECORD',notice:'NONE',noticeAt:null,reason:'Confirmed absent'}},f.db.executor)).status).toBe('saved');
 expect((await submit(owner,{...historicalProposal(),assignmentId:'r3-am'})).status).toBe('blocked');
 // Finalize the empty prior week, then publish its historical assignment. The
 // correction must honor the already-finalized source even if the schedule arrives later.
 const closed={startDate:'2020-04-27',endDate:'2020-05-03'};
 for(const action of ['APPROVE','FINALIZE'] as const){
  view=await readTimecards(owner,closed,f.db.executor);if(view.state!=='ready')throw Error('Ready card required');const card=view.cards.find(c=>c.source.employeeId==='c34-a')!;
  expect((await mutateTimecard(owner,{operationId:randomUUID(),employeeId:'c34-a',...closed,action,expectedRevision:card.revision,expectedSourceHash:card.sourceHash},f.db.executor)).status).toBe(action==='APPROVE'?'approved':'finalized');
 }
 await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('r3-final-pub','2020-04-27',1,'PUBLISH','c34-owner');
 INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
 VALUES('r3-final','r3-final-pub','r3-final-shift','r3-final-week','loc-1','c34-a','2020-04-28','08:00','12:00')`);
 expect(await submit(owner,{...historicalProposal(),assignmentId:'r3-final',proposedStartAt:'2020-04-28T12:00:00Z',proposedEndAt:'2020-04-28T16:00:00Z'})).toEqual({status:'blocked',reason:'finalized_period'});
 expect(await f.q('SELECT count(*)::int AS n FROM time_correction_requests')).toEqual([{n:0}]);
});
it('R3 does not extend a retired-site grant to an unrelated correction or a revoked Company reviewer',async()=>{
 await historicalAssignments();await grant();const generic=historicalProposal();expect((await submit(owner,{...generic,proposedStartAt:'2020-05-04T12:00:00Z',proposedEndAt:'2020-05-04T13:00:00Z'})).status).toBe('pending');
 await f.q("UPDATE locations SET active=false WHERE id='loc-1'");
 const assigned={...historicalProposal(),assignmentId:'r3-am'};expect((await submit(owner,assigned)).status).toBe('pending');
 const queue=await readManagerTimeCorrections(manager,f.db.executor);expect(queue.state).toBe('ready');if(queue.state==='ready')expect(queue.requests.map(r=>r.id)).toEqual([assigned.operationId]);
 expect((await review(manager,generic.operationId)).status).toBe('unavailable');
 await f.q("UPDATE employees SET active=false WHERE id='delegated-manager'");
 expect((await review(manager,assigned.operationId)).status).toBe('unavailable');
 expect(await f.q('SELECT count(*)::int AS n FROM time_correction_adjustments')).toEqual([{n:0}]);
});

it('R3 follows an identical republication without losing the immutable pending assignment or its reviewer',async()=>{
 await historicalAssignments();await grant();
 await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('r3-week','loc-1','2020-05-04','PUBLISHED','c34-owner');
 INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('r3-am-shift','r3-week','c34-a','2020-05-05','08:00','12:00')`);
 const assigned={...historicalProposal(),assignmentId:'r3-am'};expect((await submit(owner,assigned)).status).toBe('pending');
 const before=await f.q('SELECT to_jsonb(r) AS value FROM time_correction_requests r');
 await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('r3-identical-pub','2020-05-04',2,'PUBLISH','c34-owner');
 INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
 VALUES('r3-am-new','r3-identical-pub','r3-am-shift','r3-week','loc-1','c34-a','2020-05-05','08:00','12:00');
 UPDATE locations SET active=false WHERE id='loc-1'`);
 expect(await readDelegatedTimeCorrections(owner,'c34-a',f.db.executor,historicalPeriod,'r3-am-new')).toMatchObject({state:'ready',shiftContext:{blocked:'pending',requestId:assigned.operationId}});
 expect((await submit(owner,{...assigned,operationId:randomUUID(),assignmentId:'r3-am-new'})).status).toBe('conflict');
 expect((await review(manager,assigned.operationId)).status).toBe('approved');
 expect(await f.q('SELECT to_jsonb(r) AS value FROM time_correction_requests r')).toEqual(before);
});
