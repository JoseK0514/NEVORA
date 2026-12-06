import {randomUUID} from 'node:crypto';
import {afterEach,beforeEach,expect,it} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import {readClockMonitor} from '../../lib/data/clock-monitor.server';
import {readToday} from '../../lib/data/today.server';
import {ClockerPunchService} from '../../lib/clocker/punches.server';
import type {SessionMutationProof} from '../../lib/shift-changes/types';

// Fictional loopback PostgreSQL only. Avery works loc-2 and Blair works loc-1.
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const proof=(id:string,role:'OWNER'|'MANAGER',hash:string):SessionMutationProof=>({sessionTokenHash:hash,employee:{id,firstName:'Q',lastName:'A',role,primaryLocationId:'loc-1'}} as SessionMutationProof);
const owner=proof('c34-owner','OWNER','a'.repeat(64)),manager=proof('scope-mgr','MANAGER','c'.repeat(64));
beforeEach(async()=>{
 f=await createPunchFixture();
 await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('scope-mgr','Morgan','QA','558','MANAGER','loc-1');
  INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('c',64),'scope-mgr',now()+interval '1 day');
  INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('scope-pub',date_trunc('week',clock_timestamp() AT TIME ZONE 'America/Puerto_Rico'),1,'PUBLISH','c34-owner');
  INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time) VALUES
   ('scope-a','scope-pub','scope-source-a','scope-schedule-2','loc-2','c34-a',(clock_timestamp() AT TIME ZONE 'America/Puerto_Rico')::date,'00:00','24:00'),
   ('scope-b','scope-pub','scope-source-b','scope-schedule-1','loc-1','c34-b',(clock_timestamp() AT TIME ZONE 'America/Puerto_Rico')::date,'00:00','24:00');`);
 for(const [device,pin] of [[2,'0123'],[0,'4567']] as const){
  const {proof:clocker}=await f.identity(device,pin),service=new ClockerPunchService(f.key,f.db.executor),view=await service.read(clocker),s=view.snapshot;
  await service.execute(clocker,{commandId:randomUUID(),action:'CLOCK_IN',verificationId:view.verificationId,
   expected:{revision:s.revision,timeEntryId:null,timeEntryVersion:null,breakEntryId:null,breakEntryVersion:null}});
 }
});
afterEach(async()=>{if(f)await f.db.dispose();});

// Stand-in with the real column names and keys; the full F6 installer needs portal_authority.
async function installGrantStorage(){
 await f.q(`CREATE SCHEMA IF NOT EXISTS nevora_tenancy;
  CREATE TABLE nevora_tenancy.portal_administrative_authority(workspace_id text NOT NULL,employee_id text NOT NULL,
   scope_kind text NOT NULL CHECK (scope_kind IN ('ALL_TENANT','LOCATIONS')),scope_origin text NOT NULL,PRIMARY KEY(workspace_id,employee_id));
  CREATE TABLE nevora_tenancy.portal_administrative_location(workspace_id text NOT NULL,employee_id text NOT NULL,location_id text NOT NULL,
   PRIMARY KEY(workspace_id,employee_id,location_id),FOREIGN KEY(workspace_id,employee_id) REFERENCES nevora_tenancy.portal_administrative_authority);`);
}
async function grant(kind:'ALL_TENANT'|'LOCATIONS',locations:string[]=[]){
 await f.q("INSERT INTO nevora_tenancy.portal_administrative_authority VALUES('workspace-fuel','scope-mgr',$1,'EXPLICIT_GRANT')",[kind]);
 for(const location of locations)await f.q("INSERT INTO nevora_tenancy.portal_administrative_location VALUES('workspace-fuel','scope-mgr',$1)",[location]);
}
async function views(who:SessionMutationProof){
 const today=await readToday(who,f.db.executor),monitor=await readClockMonitor(who,f.db.executor);
 if(today.state!=='ready'||monitor.state!=='ready')return {today,monitor};
 return {today,monitor,shiftPeople:today.shifts.map(s=>s.employeeId).sort(),floor:monitor.employees.map(e=>e.employeeId).sort(),clockedIn:today.counts.clockedIn};
}

it('before grant storage exists, owners and managers keep the whole workspace (legacy ALL_TENANT)',async()=>{
 for(const who of [owner,manager])expect(await views(who)).toMatchObject({shiftPeople:['c34-a','c34-b'],floor:['c34-a','c34-b'],clockedIn:2});
});
it('a LOCATIONS grant sees only shifts, punches and names at its locations',async()=>{
 await installGrantStorage();await grant('LOCATIONS',['loc-1']);
 const v=await views(manager);
 expect(v).toMatchObject({shiftPeople:['c34-b'],floor:['c34-b'],clockedIn:1});
 expect(JSON.stringify(v)).not.toMatch(/c34-a|Avery|loc-2/);
});
it('owners and ALL_TENANT grants keep the whole workspace once storage exists',async()=>{
 await installGrantStorage();
 expect(await views(owner)).toMatchObject({shiftPeople:['c34-a','c34-b'],floor:['c34-a','c34-b']});
 await grant('ALL_TENANT');
 expect(await views(manager)).toMatchObject({shiftPeople:['c34-a','c34-b'],floor:['c34-a','c34-b']});
});
it('a manager with no grant row is denied, not shown an empty day',async()=>{
 await installGrantStorage();
 expect(await views(manager)).toEqual({today:{state:'unavailable',reason:'access_denied'},monitor:{state:'unavailable',reason:'access_denied'}});
});
it('a LOCATIONS grant with no locations shows nothing',async()=>{
 await installGrantStorage();await grant('LOCATIONS');
 expect(await views(manager)).toMatchObject({shiftPeople:[],floor:[],clockedIn:0});
});

it('counts a live punch with no captured match, made before the start, as clocked in for the running shift (Dec 2 rule)',async()=>{
 await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
   VALUES('r4-early','Fictional','Early','r4-early','EMPLOYEE','loc-1');
  WITH timing AS (
   SELECT date_trunc('minute',statement_timestamp() AT TIME ZONE 'America/Puerto_Rico')-interval '7 minutes' AS starts
  )
  INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
   SELECT 'r4-early-shift','scope-pub','r4-early-source','scope-schedule-1','loc-1','r4-early',starts::date,starts::time,
     (starts+interval '30 minutes')::time FROM timing;
  INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,status,version,schedule_context)
   SELECT 'r4-early-punch','r4-early','loc-1',t.device_id, p.at,'CLOCKED_IN',1,
     jsonb_build_object('version',1,'status','UNMATCHED','timeZone','America/Puerto_Rico','capturedAt',p.at,
       'candidateCount',0,'reviewedRevisionIds',jsonb_build_array('scope-pub'),'reason','NO_MATCH','match',NULL)
   FROM time_entries t CROSS JOIN LATERAL (
     SELECT (s.date+s.start_time-interval '5 minutes') AT TIME ZONE 'America/Puerto_Rico' AS at
     FROM schedule_publication_revision_shifts s WHERE s.id='r4-early-shift'
   ) p WHERE t.employee_id='c34-b'`);
 const v=await views(owner);
 expect(v).toMatchObject({floor:expect.arrayContaining(['r4-early']),clockedIn:3});
 expect(v.today).toMatchObject({shifts:expect.arrayContaining([
  expect.objectContaining({id:'r4-early-shift',status:'clocked_in',late:false,firstClockInAt:expect.any(String)}),
 ])});
});

// Jose, Dec 2, 2026 (DESIGN.MD "Product decisions"): anyone on the clock at the shift's location while it runs is shown
// as clocked in. A punch whose recorded shift was republished with changed terms is therefore shown on the new shift
// (it is not "Not clocked in"), but its recorded match, which time records rely on, is never rewritten.
it('retains a recorded match after identical publication, shows changed terms as clocked in, and never rewrites the record',async()=>{
 const recorded=async()=>(await f.q(`SELECT id,schedule_context::text AS context FROM time_entries WHERE employee_id IN ('c34-a','c34-b') ORDER BY id`));
 const contextBefore=await recorded();
 const before=await readToday(owner,f.db.executor);
 expect(before).toMatchObject({shifts:expect.arrayContaining([expect.objectContaining({id:'scope-a',status:'clocked_in'})])});
 await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
    SELECT 'scope-next',week_start,revision_number+1,'PUBLISH',created_by FROM schedule_publication_revisions WHERE id='scope-pub';
  INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
    SELECT id||'-next','scope-next',source_shift_id,schedule_id,location_id,employee_id,date,
      CASE WHEN id='scope-b' THEN '00:01'::time ELSE start_time END,end_time
    FROM schedule_publication_revision_shifts WHERE revision_id='scope-pub'`);
 const after=await readToday(owner,f.db.executor);
 expect(after).toMatchObject({counts:{clockedIn:2},shifts:expect.arrayContaining([
  expect.objectContaining({id:'scope-a-next',status:'clocked_in'}),expect.objectContaining({id:'scope-b-next',status:'clocked_in',firstClockInAt:expect.any(String)}),
 ])});
 expect(await recorded()).toEqual(contextBefore);
});
// Finding 14 (Dec 2, 2026): Today carries each published shift's position, so "Find someone to cover" asks for the same
// position. A shift with no position carries none (older payloads parse unchanged).
it('Today carries the published position id with the position name, and nothing for a shift without one',async()=>{
 await f.q(`INSERT INTO positions(id,workspace_id,name) VALUES('scope-pos','workspace-fuel','Barista QA');
  INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,position_id,position_name) VALUES
   ('scope-c','scope-pub','scope-source-c','scope-schedule-1','loc-1','c34-b',(clock_timestamp() AT TIME ZONE 'America/Puerto_Rico')::date,'00:00','24:00','scope-pos','Barista QA');`);
 const today=await readToday(owner,f.db.executor);
 if(today.state!=='ready')throw new Error('Today unavailable');
 expect(today.shifts.find(s=>s.id==='scope-c')).toMatchObject({positionId:'scope-pos',positionName:'Barista QA'});
 expect(today.shifts.find(s=>s.id==='scope-b')).not.toHaveProperty('positionId');
});
