import {it,expect,rs} from '@rstest/core';
import {companyAccessFixture} from './company-access-fixture';
rs.mock('server-only',()=>({}));
import {runMissedClockInAlerts,missedClockInCandidatesSql} from '../../lib/notifications/missed-clock-in-alerts';
import {sqlNotificationStateRepository} from '../../lib/data/notification-state';
import {notificationIntentStatements} from '../../lib/data/notifications';
import {notificationPolicyFor} from '../../lib/notifications/policy';
import {getWorkspace} from '../../lib/data/workspaces';
import {saveManagementAlertChoice,readManagementProfile} from '../../lib/data/management-profile.server';
import type {NotificationConfig,NotificationIntent} from '../../lib/notifications/types';

/* Finding 50 (Dec 2, 2026), owned PostgreSQL only. Fictional people; nothing is sent: the assertions read stored
 * intents. Shifts are placed against the database clock so "started N minutes ago" is real. */
type Fixture=Awaited<ReturnType<typeof companyAccessFixture>>;
const ZONE='America/Puerto_Rico';
async function setup(){
 const f=await companyAccessFixture();
 try{
  await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
    ('ana','Ana','Rivera','555010','EMPLOYEE','loc-1'),('early','Eva','Early','555011','EMPLOYEE','loc-1'),
    ('leave','Lia','Leave','555012','EMPLOYEE','loc-1'),('cantwork','Cam','Callout','555013','EMPLOYEE','loc-1'),
    ('later','Leo','Later','555014','EMPLOYEE','loc-1');
   INSERT INTO clocker_devices(id,location_id,name,active) VALUES('mci-device','loc-1','Owned',true);`);
  // One published revision for the week of "20 minutes ago" (local), with shifts relative to the database clock.
  await f.q(`WITH t AS (SELECT date_trunc('minute',(clock_timestamp() AT TIME ZONE $1)) AS now_local)
   INSERT INTO schedules(id,location_id,week_start,status,created_by) SELECT 'mci-s','loc-1',date_trunc('week',(now_local-interval '20 minutes'))::date,'PUBLISHED','owner' FROM t`,[ZONE]);
  await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) SELECT 'mci-r',week_start,1,'PUBLISH','owner' FROM schedules WHERE id='mci-s'`);
  const add=(id:string,employee:string,startOffset:string,callout=false)=>f.q(`WITH t AS (SELECT date_trunc('minute',(clock_timestamp() AT TIME ZONE $1)) AS now_local)
   INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
   SELECT $2,'mci-r',NULL,'mci-s','loc-1',$3,(now_local+$4::interval)::date,(now_local+$4::interval)::time,(now_local+interval '4 hours')::time,$5 FROM t`,[ZONE,id,employee,startOffset,callout]);
  await add('pub-ana','ana','-20 minutes');
  await add('pub-early','early','-20 minutes');
  await add('pub-leave','leave','-20 minutes');
  await add('pub-cantwork','cantwork','-20 minutes',true);
  await add('pub-later','later','+30 minutes');
  // Eva clocked in 3 minutes before her start (Wave 1: counts as clocked in). Lia has approved time off today.
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,status) VALUES('early-entry','early','loc-1','mci-device',clock_timestamp()-interval '23 minutes','CLOCKED_IN');
   INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) SELECT 'leave-r','leave',date,date,'APPROVED' FROM schedule_publication_revision_shifts WHERE id='pub-leave'`);
  return f;
 }catch(error){await f.db.dispose();throw error;}
}
async function deps(f:Fixture){
 const workspace=await getWorkspace(f.db.executor);
 const config:NotificationConfig={workspace,featureEnabled:true,deliveryEnabled:false,testDeliveryEnabled:false,testAccountIds:[],environment:'test',portalOrigin:'http://127.0.0.1',policy:notificationPolicyFor(workspace.timeZone)};
 return {executor:f.db.executor,config,state:sqlNotificationStateRepository(f.db.executor,workspace),clock:()=>new Date()};
}
const stored=(f:Fixture)=>f.q<{employee_id:string;source_id:string;urgency:string;purpose:string;push_state:string;title:string;body:string;type:string;cancelled_at:string|null;management_alert_suppressed:boolean}>(
 "SELECT employee_id,source_id,urgency,purpose,push_state,title,body,type,cancelled_at,management_alert_suppressed FROM notifications WHERE source_kind='MISSED_CLOCK_IN' ORDER BY employee_id,source_id");

it('stores one urgent alert per Owner and Company Manager for the person who has not clocked in, and only once',async()=>{
 const f=await setup();try{
  const d=await deps(f);
  expect(await runMissedClockInAlerts(d)).toBe(2);
  const rows=await stored(f);
  expect(rows.map(r=>[r.employee_id,r.source_id.split('|')[0]])).toEqual([['manager','ana'],['owner','ana']]);
  for(const row of rows)expect(row).toMatchObject({urgency:'high',purpose:'EVENT',push_state:'pending',type:'MISSED_CLOCK_IN',title:'Someone hasn’t clocked in',body:'Open NEVORA to see who.',cancelled_at:null});
  // Early clock-in, approved time off, approved can't-work and a shift that hasn't started: nothing.
  expect(rows.some(r=>/^(early|leave|cantwork|later)\|/.test(r.source_id))).toBe(false);
  // A later scan stores nothing new (stable event key), and the alerted shift no longer takes a candidate place, so
  // later shifts aren't starved behind the limit.
  const candidates=(env:string)=>f.q<{employeeId:string}>(missedClockInCandidatesSql(),[ZONE,10,env]);
  expect((await candidates('test')).map(r=>r.employeeId)).not.toContain('ana');
  expect((await candidates('other')).map(r=>r.employeeId)).toContain('ana');
  expect(await runMissedClockInAlerts(d)).toBe(0);
  expect(await stored(f)).toHaveLength(2);
 }finally{await f.db.dispose();}
});

it('re-checks the stored alert: deliverable while missing, resolved once Ana clocks in',async()=>{
 const f=await setup();try{
  const d=await deps(f);await runMissedClockInAlerts(d);
  const [{id}]=await f.q<{id:string}>("SELECT id FROM notifications WHERE source_kind='MISSED_CLOCK_IN' AND employee_id='owner'");
  const intent=(await d.state.findIntent(id))!;
  expect(await d.state.check(intent,'owner',new Date())).toMatchObject({deliverable:true,destination:'/app/inbox'});
  const source=await d.state.readSource(intent.source);
  expect(source).toMatchObject({kind:'MISSED_CLOCK_IN',shift:{employeeName:'Ana Rivera',excused:false}});
  await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,status) VALUES('ana-entry','ana','loc-1','mci-device',clock_timestamp(),'CLOCKED_IN')");
  expect(await d.state.check(intent,'owner',new Date(Date.now()+1000))).toMatchObject({deliverable:false,reason:'attendance_resolved'});
 }finally{await f.db.dispose();}
});

it('honours the "Hasn’t clocked in" switch: an opted-out Manager gets no alert and the topic reads back off',async()=>{
 const f=await setup();try{
  await saveManagementAlertChoice(f.manager,{topicId:'missed-clock-in',on:false},f.db.executor);
  const profile=await readManagementProfile(f.manager,f.db.executor);
  expect(profile.state==='ready'&&profile.alerts.map(a=>[a.id,a.on])).toEqual([['time-off',true],['shift-changes',true],['unable-to-work',true],['missed-clock-in',false],['clock-review',true]]);
  expect(await runMissedClockInAlerts(await deps(f))).toBe(1);
  expect((await stored(f)).map(r=>r.employee_id)).toEqual(['owner']);
 }finally{await f.db.dispose();}
});

it('0100: the preference function maps the new kind and the trigger cancels an opted-out insert; checks stay closed',async()=>{
 const f=await setup();try{
  expect(await f.q("SELECT management_alert_topic('MISSED_CLOCK_IN','MISSED_CLOCK_IN') AS topic, management_alert_topic('CALLOUT',NULL) AS callout")).toEqual([{topic:'missed-clock-in',callout:'unable-to-work'}]);
  await f.q(`UPDATE employees SET management_alert_choices='{"missed-clock-in":false}' WHERE id='owner'`);
  expect(await f.q("SELECT management_alert_on('owner','missed-clock-in') AS on")).toEqual([{on:false}]);
  await expect(f.q(`UPDATE employees SET management_alert_choices='{"missed-clock-in":"no"}' WHERE id='owner'`)).rejects.toThrow(/management_alert_choices_check/);
  await expect(f.q(`UPDATE employees SET management_alert_choices='{"something-else":false}' WHERE id='owner'`)).rejects.toThrow(/management_alert_choices_check/);
  // A direct insert for the opted-out Owner is kept for history but cancelled and suppressed.
  const intent:NotificationIntent={id:'00000000-0000-4000-8000-0000000000aa',employeeId:'owner',type:'MISSED_CLOCK_IN',title:'Someone hasn’t clocked in',body:'Open NEVORA to see who.',actionHref:'/app/inbox',
   eventKey:'test:MISSED_CLOCK_IN:owner:manual',environment:'test',source:{kind:'MISSED_CLOCK_IN',id:'ana|loc-1|2026-12-02|06:00',version:'v1'},effectiveVersion:'v1',purpose:'EVENT',urgency:'high',
   dueAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()};
  await f.db.executor.transaction(notificationIntentStatements([intent]));
  expect(await stored(f)).toEqual([expect.objectContaining({employee_id:'owner',push_state:'cancelled',management_alert_suppressed:true})]);
  await expect(f.q("INSERT INTO notifications(id,employee_id,type,title,body,source_kind) VALUES('unknown-kind','owner','X','T','B','MISSED_CLOCK_OUT')")).rejects.toThrow(/notifications_source_kind_check/);
 }finally{await f.db.dispose();}
});
