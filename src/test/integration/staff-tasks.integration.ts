import {readEmployeeNotificationList} from '../../lib/data/employee-notification-list.server';
import {getWorkspace} from '../../lib/data/workspaces';
import {runChecklistMaintenance,readChecklistReminderSource,checklistReminderIntent} from '../../lib/staff-tasks/maintenance.server';
import {sqlNotificationStateRepository} from '../../lib/data/notification-state';
import {DEFAULT_NOTIFICATION_POLICY} from '../../lib/notifications/policy';
import type {NotificationConfig} from '../../lib/notifications/types';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {beforeEach,afterEach,expect,it,rs} from '@rstest/core';
import {assignOperationalScope,readOwnerOperationalScope} from '../../lib/company-access/operational-scope.server';
import {createDisposableFoundationDatabase} from './local-postgres';
import {weekStartFor} from '../../lib/date-utils';
import {parseTaskResource} from '../../lib/staff-tasks/wire';
import {parseTaskDraft} from '../../lib/staff-tasks/model';
import {staffTaskAuthority,readStaffTaskContext,listStaffTasks,listTodayStaffTasks,readStaffTask,executeStaffTaskCommand,findStaffTaskOperation} from '../../lib/staff-tasks/service.server';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
import type {StaffTaskCommand,TaskDraft,TaskQuery,TaskHistoryCursor,TaskContextQuery} from '../../lib/staff-tasks/types';
import type {SqlExecutor,SqlStatement} from '../../lib/notifications/types';
let db:Awaited<ReturnType<typeof createDisposableFoundationDatabase>>,today:string;
const proof=(id:string,role:SessionMutationProof['employee']['role'],hash:string):SessionMutationProof=>({employee:{id,role,firstName:'Fictional',lastName:id,primaryLocationId:'loc-1'},sessionTokenHash:hash.repeat(64)});
const owner=proof('owner','OWNER','a'),self=proof('alice','EMPLOYEE','b'),bob=proof('bob','EMPLOYEE','c'),manager=proof('manager','MANAGER','d');
const itemId=randomUUID();
const q=(text:string,values:unknown[]=[])=>db.executor.query<Record<string,unknown>>({text,values});
const draft=():TaskDraft=>({title:'Fictional closing',description:'Close carefully',locationId:'loc-1',assigneeId:'alice',checklist:[{id:itemId,label:'Check door'}],schedule:{frequency:'DAILY',startDate:today,endDate:null,weekdays:[],dueTime:'00:01'},reminderMinutesBefore:60});
const run=(p:SessionMutationProof,c:Record<string,unknown>,ex=db.executor)=>executeStaffTaskCommand(p,{operationId:randomUUID(),authority:staffTaskAuthority(p),...c} as StaffTaskCommand,ex);
async function create(value=draft()){const templateId=randomUUID();expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId,draft:value})).toMatchObject({status:'committed',templateId,revision:1});return templateId;}
async function setup(value=draft()){const templateId=await create(value);expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:1})).toMatchObject({status:'committed',createdCount:31});const tasks=await listStaffTasks(self,{fromDate:today,toDate:today,view:'MINE',locationId:null},db.executor);if(tasks.state!=='ready')throw Error(JSON.stringify(tasks));return {templateId,task:tasks.tasks[0]};}
beforeEach(async()=>{db=await createDisposableFoundationDatabase({mode:'current-runtime'});await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('owner','Fictional','Owner','NONE','OWNER','loc-1'),('alice','Fictional','Alice','NONE','EMPLOYEE','loc-1'),('bob','Fictional','Bob','NONE','EMPLOYEE','loc-1'),('manager','Fictional','Manager','NONE','MANAGER','loc-1')");await q("INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('alice','loc-1'),('bob','loc-1'),('manager','loc-1')");for(const p of [owner,self,bob,manager])await q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[p.sessionTokenHash,p.employee.id]);for(const file of ['0031_native_payroll.sql','0032_company_access_invitations.sql'])await q(await readFile('db/migrations/'+file,'utf8'));today=String((await q("SELECT (clock_timestamp() AT TIME ZONE time_zone)::date::text AS today FROM workspaces WHERE singleton"))[0].today);});
afterEach(async()=>{await db?.dispose();});
it('creates bounded durable occurrences and completes only the current checked assignee',async()=>{const {task}=await setup();expect(task).toMatchObject({status:'OPEN',revision:1,checkedItemIds:[]});expect(await run(owner,{kind:'COMPLETE',taskId:task.id,expectedRevision:1})).toMatchObject({status:'blocked'});expect(await run(self,{kind:'COMPLETE',taskId:task.id,expectedRevision:1})).toMatchObject({status:'conflict'});expect(await run(self,{kind:'CHECK_ITEM',taskId:task.id,expectedRevision:1,itemId,checked:true})).toMatchObject({status:'committed',revision:2});expect(await run(self,{kind:'COMPLETE',taskId:task.id,expectedRevision:2})).toMatchObject({status:'committed',revision:3});expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'ready',task:{status:'COMPLETED',completedBy:'alice',reminder:null}});});
it('Today shows only checklists at locations with an effective published shift for the assignee',async()=>{
 const {task}=await setup();
 expect(await listTodayStaffTasks(self,null,db.executor)).toMatchObject({state:'ready',tasks:[]});
 await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('checklist-schedule','loc-1',$1,'DRAFT','owner')",[weekStartFor(today)]);
 await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('checklist-shift','checklist-schedule','alice',$1,'08:00','16:00')",[today]);
 expect(await listTodayStaffTasks(self,null,db.executor)).toMatchObject({state:'ready',tasks:[]});
 await q("UPDATE schedules SET status='PUBLISHED' WHERE id='checklist-schedule'");
 expect(await listTodayStaffTasks(self,null,db.executor)).toMatchObject({state:'ready',tasks:[expect.objectContaining({id:task.id})]});
 expect(await listTodayStaffTasks(self,task.id,db.executor)).toMatchObject({state:'ready',tasks:[]});
 expect(await listTodayStaffTasks(bob,null,db.executor)).toMatchObject({state:'ready',tasks:[]});
});
it.each([24, 25, 26, 525, 526])('Today lists all %i checklists exactly once across page boundaries', async (count) => {
  await q(
    "INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('checklist-schedule','loc-1',$1,'PUBLISHED','owner')",
    [weekStartFor(today)],
  );
  await q(
    "INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('checklist-shift','checklist-schedule','alice',$1,'08:00','16:00')",
    [today],
  );
  await q(`WITH added AS (
    INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date)
    SELECT gen_random_uuid(),'workspace-fuel','loc-1','alice',$1::jsonb,$2::date
    FROM generate_series(1,$3::int)
    RETURNING id,workspace_id,draft
  ) INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at)
    SELECT gen_random_uuid(),workspace_id,id,$2::date,'loc-1','alice',draft,clock_timestamp() FROM added`,
    [JSON.stringify(draft()), today, count],
  );

  const expected = (await q('SELECT id FROM staff_task_instances ORDER BY id')).map(row => row.id);
  expect(expected).toHaveLength(count);
  const seen: string[] = [];
  let cursor: string | null = null;

  for (let offset = 0; offset < count; offset += 25) {
    if (offset === 25) {
      const unavailable: SqlExecutor = { ...db.executor, transaction: async () => { throw new Error('temporary database outage'); } };
      expect(await listTodayStaffTasks(self, cursor, unavailable)).toMatchObject({ state: 'unavailable' });
    }

    const page = await listTodayStaffTasks(self, cursor, db.executor);
    if (page.state !== 'ready') throw new Error(`Today checklist page unavailable at offset ${offset}`);
    const ids = page.tasks.map(task => task.id);
    const hasMore = offset + 25 < count;
    expect(ids).toEqual(expected.slice(offset, offset + 25));
    expect(page.hasMore).toBe(hasMore);
    expect(page.nextTaskCursor).toEqual(hasMore ? { businessDate: today, id: ids[24] } : null);
    seen.push(...ids);
    cursor = page.nextTaskCursor?.id ?? null;
  }

  expect(seen).toEqual(expected);
  expect(new Set(seen).size).toBe(count);
  expect(await q('SELECT id FROM staff_task_instances ORDER BY id')).toEqual(expected.map(id => ({ id })));
});
it('context exposes active eligible people and safe short-lived authority; employees see only their locations',async()=>{const ctx=await readStaffTaskContext(owner,db.executor);expect(ctx).toMatchObject({state:'ready',management:true,hasMore:false,authority:staffTaskAuthority(owner)});if(ctx.state!=='ready')throw Error('context');expect(ctx.validForMs).toBeGreaterThan(0);expect(ctx.validForMs).toBeLessThanOrEqual(15000);expect(JSON.stringify(ctx)).not.toContain(owner.sessionTokenHash);expect(ctx.employees.find(e=>e.id==='alice')?.eligibleLocationIds).toEqual(['loc-1']);expect(await readStaffTaskContext(self,db.executor)).toMatchObject({state:'ready',management:false,employees:[expect.objectContaining({id:'alice'})],locations:[expect.objectContaining({id:'loc-1'})]});});
it('same actor/session replay recovers one immutable receipt; changed payload conflicts and ambiguous commit recovers',async()=>{const templateId=randomUUID(),c={kind:'CREATE_TEMPLATE',templateId,draft:draft(),operationId:randomUUID(),authority:staffTaskAuthority(owner)} as StaffTaskCommand;let dropped=false;const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{const r=await db.executor.transaction(s,signal);if(!dropped&&s.some(x=>x.text.includes('SELECT staff_task_apply'))){dropped=true;throw Error('synthetic lost commit response');}return r;}};expect(await executeStaffTaskCommand(owner,c,ex)).toEqual({status:'outcome_unknown',operationId:c.operationId});const recovered=await findStaffTaskOperation(owner,c.operationId,db.executor);expect(recovered).toMatchObject({status:'committed',templateId});expect(await Promise.all([executeStaffTaskCommand(owner,c,db.executor),executeStaffTaskCommand(owner,c,db.executor)])).toEqual([recovered,recovered]);expect(await executeStaffTaskCommand(owner,{...c,draft:{...draft(),title:'Changed'}} as StaffTaskCommand,db.executor)).toMatchObject({status:'conflict'});expect(await q('SELECT * FROM staff_task_operations')).toHaveLength(1);expect(await q('SELECT * FROM staff_task_templates')).toHaveLength(1);expect(await findStaffTaskOperation(bob,c.operationId,db.executor)).toMatchObject({status:'outcome_unknown'});});
it('concurrent synchronization and completion serialize exact revisions without duplicate dates or events',async()=>{const templateId=await create();const c={kind:'SYNC_TEMPLATE',templateId,expectedRevision:1,operationId:randomUUID(),authority:staffTaskAuthority(self)} as StaffTaskCommand;const results=await Promise.all([executeStaffTaskCommand(self,c,db.executor),executeStaffTaskCommand(self,c,db.executor)]);expect(results[0]).toMatchObject({status:'committed',createdCount:31,revision:2});expect(results[1]).toEqual(results[0]);expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(31);const list=await listStaffTasks(self,{fromDate:today,toDate:today,view:'MINE',locationId:null},db.executor);if(list.state!=='ready')throw Error('list');const task=list.tasks[0];await run(self,{kind:'CHECK_ITEM',taskId:task.id,expectedRevision:1,itemId,checked:true});const completed=await Promise.all([run(self,{kind:'COMPLETE',taskId:task.id,expectedRevision:2}),run(self,{kind:'COMPLETE',taskId:task.id,expectedRevision:2})]);expect(completed.map(r=>r.status).sort()).toEqual(['committed','conflict']);expect(await q("SELECT * FROM staff_task_events WHERE kind='COMPLETE'")).toHaveLength(1);});
it('reassignment resets progress and reminder identity; former assignee loses read, mutation and recovery',async()=>{const {task}=await setup();const comment={kind:'COMMENT',taskId:task.id,expectedRevision:1,body:'Private history',operationId:randomUUID(),authority:staffTaskAuthority(self)} as StaffTaskCommand;expect(await executeStaffTaskCommand(self,comment,db.executor)).toMatchObject({status:'committed',revision:2});expect(await run(self,{kind:'CHECK_ITEM',taskId:task.id,expectedRevision:2,itemId,checked:true})).toMatchObject({status:'committed',revision:3});expect(await run(owner,{kind:'REASSIGN',taskId:task.id,expectedRevision:3,assigneeId:'bob'})).toMatchObject({status:'committed',revision:4});expect(await readStaffTask(bob,task.id,db.executor)).toMatchObject({state:'ready',task:{assigneeId:'bob',checkedItemIds:[],status:'OPEN',reminder:{id:task.id+':2'}}});expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'blocked'});expect(await executeStaffTaskCommand(self,comment,db.executor)).toMatchObject({status:'blocked'});expect(await findStaffTaskOperation(self,comment.operationId,db.executor)).toEqual({status:'outcome_unknown',operationId:comment.operationId});});
it('reminder acknowledgement is own, stable per generation and idempotent; cancelled task has no reminder',async()=>{const {task}=await setup();expect(task.reminder).toMatchObject({id:task.id+':1',unread:true});expect(await run(owner,{kind:'ACK_REMINDER',taskId:task.id,expectedRevision:1})).toMatchObject({status:'blocked'});expect(await run(self,{kind:'ACK_REMINDER',taskId:task.id,expectedRevision:1})).toMatchObject({status:'committed',revision:1});expect(await run(self,{kind:'ACK_REMINDER',taskId:task.id,expectedRevision:1})).toMatchObject({status:'committed'});expect(await q('SELECT * FROM staff_task_reminder_acks')).toHaveLength(1);expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'ready',task:{reminder:{unread:false}}});expect(await run(owner,{kind:'CANCEL',taskId:task.id,expectedRevision:1})).toMatchObject({status:'committed'});expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'ready',task:{reminder:null}});expect(await run(owner,{kind:'REOPEN',taskId:task.id,expectedRevision:2})).toMatchObject({status:'committed'});expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'ready',task:{reminder:{id:task.id+':2',unread:true}}});});
it('template revisions preserve materialized snapshots; archival stops sync but retains tasks and immutable audit',async()=>{const {templateId,task}=await setup();expect(await run(owner,{kind:'REVISE_TEMPLATE',templateId,expectedRevision:2,draft:{...draft(),title:'Future only'}})).toMatchObject({status:'committed',revision:3});expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'ready',task:{title:'Fictional closing'}});expect(await run(owner,{kind:'ARCHIVE_TEMPLATE',templateId,expectedRevision:3})).toMatchObject({status:'committed',revision:4});expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:4})).toMatchObject({status:'conflict'});expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(31);await expect(q("UPDATE staff_task_events SET kind='ERASE'")).rejects.toThrow('staff_task_immutable');await expect(q('DELETE FROM staff_task_operations')).rejects.toThrow('staff_task_immutable');await expect(q('DELETE FROM staff_task_instances')).rejects.toThrow('staff_task_immutable');await expect(q("UPDATE staff_task_instances SET snapshot='{}'")).rejects.toThrow('staff_task_snapshot_immutable');});
it('rejects inactive, moved, foreign-company and ineligible targets without writes',async()=>{await q("UPDATE employees SET active=false WHERE id='bob'");expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:{...draft(),assigneeId:'bob'}})).toMatchObject({status:'blocked'});expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:{...draft(),locationId:'loc-2'}})).toMatchObject({status:'blocked'});await q("ALTER TABLE workspaces DROP CONSTRAINT workspaces_singleton_check");await q("INSERT INTO workspaces(id,name,time_zone,singleton) VALUES('foreign','Other company','UTC',false)");await q("INSERT INTO locations(id,name,short_name,workspace_id,clocker_key) VALUES('foreign-location','Foreign','Foreign','foreign','foreign')");await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('foreign-person','Fictional','Foreign','NONE','EMPLOYEE','foreign-location')");expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:{...draft(),assigneeId:'foreign-person'}})).toMatchObject({status:'blocked'});expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:{...draft(),locationId:'foreign-location',assigneeId:'foreign-person'}})).toMatchObject({status:'blocked'});expect(await q('SELECT * FROM staff_task_templates')).toHaveLength(0);});
it('expiry, logout, role mismatch and lost eligibility fail closed',async()=>{const {task,templateId}=await setup();await q("UPDATE employee_sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE employee_id='alice'");expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'blocked'});await q("UPDATE employee_sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE employee_id='alice'");await q("UPDATE employees SET role='LEAD' WHERE id='alice'");expect(await run(self,{kind:'COMMENT',taskId:task.id,expectedRevision:1,body:'stale role'})).toMatchObject({status:'blocked'});await q("UPDATE employees SET role='EMPLOYEE',primary_location_id='loc-2' WHERE id='alice'");await q("DELETE FROM employee_location_eligibility WHERE employee_id='alice'");expect(await readStaffTask(self,task.id,db.executor)).toMatchObject({state:'blocked'});expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:2})).toMatchObject({status:'blocked'});await q("DELETE FROM employee_sessions WHERE employee_id='owner'");expect(await readStaffTaskContext(owner,db.executor)).toMatchObject({state:'blocked'});});
it('rejects non-READ-COMMITTED business writes',async()=>{const ex:SqlExecutor={...db.executor,transaction:(s,signal)=>db.executor.transaction(s.some(x=>x.text.includes('SELECT staff_task_apply'))?[{text:'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ',values:[]},...s]:s,signal)};expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:draft()},ex)).toEqual({status:'unavailable',reason:'unsupported_isolation'});expect(await q('SELECT * FROM staff_task_templates')).toHaveLength(0);});
async function scope(locationIds:string[]|null,executor=db.executor){const view=await readOwnerOperationalScope(owner,'manager',db.executor);if(view.state!=='ready')throw Error('scope');const v=view.data.current;const base={operationId:randomUUID(),expectedEmployeeVersion:v.employeeUpdatedAt,expectedScopeRevision:v.scopeRevision,expectedRoleGeneration:v.roleGeneration};expect(await assignOperationalScope(owner,'manager',locationIds?{...base,action:'ASSIGN',scope:{mode:'LOCATIONS',locationIds}}:{...base,action:'REVOKE'},executor)).toMatchObject({state:'saved'});}
it('location-scoped managers see and manage only their footprint; revoked managers lose recovery',async()=>{await scope(['loc-1']);const {task}=await setup();expect(await readStaffTask(manager,task.id,db.executor)).toMatchObject({state:'ready'});const c={kind:'COMMENT',taskId:task.id,expectedRevision:1,body:'Manager context',operationId:randomUUID(),authority:staffTaskAuthority(manager)} as StaffTaskCommand;expect(await executeStaffTaskCommand(manager,c,db.executor)).toMatchObject({status:'committed'});expect(await run(manager,{kind:'CREATE_TEMPLATE',templateId:randomUUID(),draft:{...draft(),locationId:'loc-2'}})).toMatchObject({status:'blocked'});expect(await listStaffTasks(manager,{fromDate:today,toDate:today,view:'TEAM',locationId:'loc-2'},db.executor)).toMatchObject({state:'blocked'});await scope(null);expect(await readStaffTask(manager,task.id,db.executor)).not.toMatchObject({state:'ready'});expect(await findStaffTaskOperation(manager,c.operationId,db.executor)).not.toMatchObject({status:'committed'});});
it('revocation after discovery but before the write lock cannot commit; response fence hides late logout',async()=>{await scope(['loc-1']);const {task}=await setup();let changed=false;const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(!changed&&s.some(x=>x.text.includes('SELECT staff_task_apply'))){changed=true;await scope(null);}return db.executor.transaction(s,signal);}};expect(await run(manager,{kind:'COMMENT',taskId:task.id,expectedRevision:1,body:'must never commit'},ex)).toMatchObject({status:'blocked'});expect(await q("SELECT * FROM staff_task_events WHERE kind='COMMENT'")).toHaveLength(0);let revoked=false;const readEx:SqlExecutor={...db.executor,transaction:async(s,signal)=>{const rows=await db.executor.transaction(s,signal);if(!revoked&&s.some(x=>x.text.includes('FROM staff_task_events ev'))){revoked=true;await q("DELETE FROM employee_sessions WHERE employee_id='alice'");}return rows;}};expect(await readStaffTask(self,task.id,readEx)).toMatchObject({state:'blocked'});});
it('late target deactivation and eligibility movement cannot generate or complete work',async()=>{const {task,templateId}=await setup();let changed=false;const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(!changed&&s.some(x=>x.text.includes('SELECT staff_task_apply'))){changed=true;await q("UPDATE employees SET active=false WHERE id='alice'");}return db.executor.transaction(s,signal);}};expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:2},ex)).toMatchObject({status:'blocked'});expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(31);await q("UPDATE employees SET active=true WHERE id='alice'");changed=false;const moved:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(!changed&&s.some(x=>x.text.includes('SELECT staff_task_apply'))){changed=true;await q("UPDATE employees SET primary_location_id='loc-2' WHERE id='alice'");await q("DELETE FROM employee_location_eligibility WHERE employee_id='alice'");}return db.executor.transaction(s,signal);}};expect(await run(self,{kind:'CHECK_ITEM',taskId:task.id,expectedRevision:1,itemId,checked:true},moved)).toMatchObject({status:'blocked'});expect((await q('SELECT checked_item_ids FROM staff_task_instances WHERE id=$1',[task.id]))[0].checked_item_ids).toEqual([]);});
it('bounded reads report truncated task/template/history coverage and public timestamps use UTC ISO',async()=>{const {templateId,task}=await setup();const rows=await q('SELECT snapshot FROM staff_task_instances WHERE id=$1',[task.id]);await q(`WITH added AS (INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date) SELECT gen_random_uuid(),'workspace-fuel','loc-1','alice',$3::jsonb,$2::date FROM generate_series(1,101) RETURNING id) INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at) SELECT gen_random_uuid(),'workspace-fuel',id,$2::date,'loc-1','alice',$3::jsonb,clock_timestamp() FROM added WHERE $1::uuid IS NOT NULL`,[templateId,today,JSON.stringify(rows[0].snapshot)]);await q(`INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data) SELECT gen_random_uuid(),'workspace-fuel',$1::uuid,$2::uuid,'owner','COMMENT','{"body":"fixture history"}'::jsonb FROM generate_series(1,110)`,[templateId,task.id]);const query={fromDate:today,toDate:today,view:'TEAM' as const,locationId:null};const list=await listStaffTasks(owner,query,db.executor);expect(list).toMatchObject({state:'ready',hasMore:true});if(list.state!=='ready')throw Error('list');expect(list.tasks).toHaveLength(25);expect(list.templates).toHaveLength(25);expect(list.nextTaskCursor).toEqual({businessDate:list.tasks[24].businessDate,id:list.tasks[24].id});expect(list.nextTemplateCursor).toBe(list.templates[24].id);const detail=await readStaffTask(self,task.id,db.executor);expect(detail).toMatchObject({state:'ready',historyTruncated:true});if(detail.state!=='ready')throw Error('detail');expect(detail.events).toHaveLength(25);expect(detail.nextHistoryCursor?.id).toBe(detail.events[24].id);expect(detail.task.dueAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);expect(detail.events[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);});
it('waits on actual employee row locks then rejects deactivation from the fresh READ COMMITTED snapshot',async()=>{const templateId=await create();let blocker:Promise<unknown[][]>|undefined,waitObserved=false;const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(s.some(x=>x.text.includes('SELECT staff_task_apply'))){blocker=db.executor.transaction([{text:"UPDATE employees SET active=false WHERE id='alice'",values:[]},{text:"SELECT pg_sleep(0.7) /* staff-task-test-blocker */",values:[]}]);for(let n=0;n<100;n++){const sleeping=await q("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND query LIKE '%staff-task-test-blocker%' AND wait_event='PgSleep'");if(sleeping.length)break;await new Promise(resolve=>setTimeout(resolve,5));}const pending=db.executor.transaction(s,signal);for(let n=0;n<100;n++){const blocked=await q("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM employees%FOR UPDATE%'");if(blocked.length){waitObserved=true;break;}await new Promise(resolve=>setTimeout(resolve,5));}return pending;}return db.executor.transaction(s,signal);}};expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:1},ex)).toMatchObject({status:'blocked'});await blocker;expect(waitObserved).toBe(true);expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(0);});
it('completed assignments must reopen before reassignment and explicit template sync is own-only',async()=>{const {task,templateId}=await setup();expect(await run(bob,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:2})).toMatchObject({status:'blocked'});await run(self,{kind:'CHECK_ITEM',taskId:task.id,expectedRevision:1,itemId,checked:true});await run(self,{kind:'COMPLETE',taskId:task.id,expectedRevision:2});expect(await run(owner,{kind:'REASSIGN',taskId:task.id,expectedRevision:3,assigneeId:'bob'})).toMatchObject({status:'conflict'});expect(await run(owner,{kind:'REOPEN',taskId:task.id,expectedRevision:3})).toMatchObject({status:'committed',revision:4});expect(await run(owner,{kind:'REASSIGN',taskId:task.id,expectedRevision:4,assigneeId:'bob'})).toMatchObject({status:'committed',revision:5});expect(await readStaffTask(bob,task.id,db.executor)).toMatchObject({state:'ready',task:{completedAt:null,completedBy:null,checkedItemIds:[]}});});
it('manager losing scope while the actual workspace lock is pending cannot commit a stale command',async()=>{await scope(['loc-1']);const {task}=await setup();let revoking:Promise<void>|undefined,waitObserved=false;const revoker:SqlExecutor={...db.executor,transaction:(s,signal)=>db.executor.transaction(s.some(x=>x.text.includes('INSERT INTO operational_scope_revisions'))?[...s,{text:'SELECT pg_sleep(0.7) /* staff-task-scope-blocker */',values:[]}]:s,signal)};const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(s.some(x=>x.text.includes('SELECT staff_task_apply'))){revoking=scope(null,revoker);for(let n=0;n<100;n++){if((await q("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND query LIKE '%staff-task-scope-blocker%' AND wait_event='PgSleep'")).length)break;await new Promise(resolve=>setTimeout(resolve,5));}const pending=db.executor.transaction(s,signal);for(let n=0;n<100;n++){if((await q("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM workspaces%FOR NO KEY UPDATE%'")).length){waitObserved=true;break;}await new Promise(resolve=>setTimeout(resolve,5));}return pending;}return db.executor.transaction(s,signal);}};expect(await run(manager,{kind:'COMMENT',taskId:task.id,expectedRevision:1,body:'revoked while waiting'},ex)).toMatchObject({status:'blocked'});await revoking;expect(waitObserved).toBe(true);expect(await q("SELECT * FROM staff_task_events WHERE kind='COMMENT'")).toHaveLength(0);});
it('bounds an actual blocked business transaction and never commits after its lock deadline',async()=>{const templateId=await create();let blocker:Promise<unknown[][]>|undefined;const ex:SqlExecutor={...db.executor,transaction:async(s,signal)=>{if(s.some(x=>x.text.includes('SELECT staff_task_apply'))){blocker=db.executor.transaction([{text:'SELECT id FROM workspaces WHERE singleton FOR UPDATE',values:[]},{text:'SELECT pg_sleep(3) /* staff-task-timeout-blocker */',values:[]}]);for(let n=0;n<100;n++){if((await q("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND query LIKE '%staff-task-timeout-blocker%' AND wait_event='PgSleep'")).length)break;await new Promise(resolve=>setTimeout(resolve,5));}}return db.executor.transaction(s,signal);}};const started=performance.now();const result=await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:1},ex);await blocker;expect(result).toMatchObject({status:'outcome_unknown'});expect(performance.now()-started).toBeLessThan(6000);expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(0);});
it('backward wall-clock movement cannot extend a response authority lifetime beyond fifteen seconds',async()=>{const now=rs.spyOn(Date,'now').mockReturnValueOnce(1_000_000).mockReturnValue(0);try{const ctx=await readStaffTaskContext(owner,db.executor);expect(ctx.state).toBe('ready');if(ctx.state!=='ready')throw Error('context');expect(ctx.validForMs).toBeGreaterThan(0);expect(ctx.validForMs).toBeLessThanOrEqual(15000);}finally{now.mockRestore();}});
it('pagination reaches active templates behind more than one hundred archived templates and every task exactly once',async()=>{
 const value=draft(),activeId='ffffffff-ffff-4fff-8fff-ffffffffffff';
 await q(`INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date,archived) SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'workspace-fuel','loc-1','alice',$1::jsonb,$2::date,true FROM generate_series(1,105) n`,[JSON.stringify(value),today]);
 await q(`INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date) VALUES($1::uuid,'workspace-fuel','loc-1','alice',$2::jsonb,$3::date)`,[activeId,JSON.stringify(value),today]);
 await q(`INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at) SELECT gen_random_uuid(),workspace_id,id,$1::date,'loc-1','alice',draft,clock_timestamp() FROM staff_task_templates`,[today]);
 const expectedTasks=(await q('SELECT id FROM staff_task_instances ORDER BY business_date,id')).map(r=>r.id),expectedTemplates=(await q('SELECT id FROM staff_task_templates ORDER BY id')).map(r=>r.id);
 let query:TaskQuery={fromDate:today,toDate:today,view:'MINE',locationId:null};const taskIds:string[]=[],templateIds:string[]=[];
 for(let n=0;n<10;n++){
  const page=await listStaffTasks(self,query,db.executor);expect(page.state).toBe('ready');if(page.state!=='ready')throw Error('page');
  expect(page.tasks.length).toBeLessThanOrEqual(25);expect(page.templates.length).toBeLessThanOrEqual(25);
  taskIds.push(...page.tasks.map(t=>t.id));templateIds.push(...page.templates.map(t=>t.id));
  if(!page.hasMore){expect(page.nextTaskCursor).toBeNull();expect(page.nextTemplateCursor).toBeNull();break;}
  expect(page.nextTaskCursor).not.toBeNull();expect(page.nextTemplateCursor).not.toBeNull();query={...query,taskCursor:page.nextTaskCursor,templateCursor:page.nextTemplateCursor};
 }
 expect(taskIds).toEqual(expectedTasks);expect(templateIds).toEqual(expectedTemplates);expect(templateIds.at(-1)).toBe(activeId);expect(new Set(taskIds).size).toBe(106);
});
it('pagination retains microsecond history ties and maximal valid snapshot pages fit the strict one-megabyte wire contract',async()=>{
 const value:TaskDraft={...draft(),title:'é'.repeat(120),description:'界'.repeat(2000),checklist:Array.from({length:30},()=>({id:randomUUID(),label:'é'.repeat(120)}))};expect(parseTaskDraft(value)).toEqual(value);
 const {templateId,task}=await setup(value);
 await q(`WITH added AS(INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date) SELECT gen_random_uuid(),'workspace-fuel','loc-1','alice',$1::jsonb,$2::date FROM generate_series(1,100) RETURNING id) INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at) SELECT gen_random_uuid(),'workspace-fuel',id,$2::date,'loc-1','alice',$1::jsonb,clock_timestamp() FROM added`,[JSON.stringify(value),today]);
 await q(`INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,created_at,data) SELECT gen_random_uuid(),'workspace-fuel',$1::uuid,$2::uuid,'owner','COMMENT','2099-01-01T12:00:00Z'::timestamptz+((n-1)/2)*interval '1 microsecond',jsonb_build_object('before',to_jsonb(i),'after',to_jsonb(i),'body',$3::text) FROM staff_task_instances i CROSS JOIN generate_series(1,60) n WHERE i.id=$2::uuid`,[templateId,task.id,'界'.repeat(2000)]);
 const list=await listStaffTasks(self,{fromDate:today,toDate:today,view:'MINE',locationId:null},db.executor);expect(list.state).toBe('ready');expect(new TextEncoder().encode(JSON.stringify(list)).byteLength).toBeLessThanOrEqual(1_000_000);expect(parseTaskResource(list,staffTaskAuthority(self))).toEqual(list);
 const expected=(await q('SELECT id FROM staff_task_events WHERE task_id=$1::uuid ORDER BY created_at DESC,id DESC',[task.id])).map(r=>r.id),seen:string[]=[];
 let before:TaskHistoryCursor|null=null;
 for(let n=0;n<10;n++){
  const detail=await readStaffTask(self,task.id,db.executor,before);expect(detail.state).toBe('ready');if(detail.state!=='ready')throw Error('detail');
  expect(detail.events.length).toBeLessThanOrEqual(25);expect(new TextEncoder().encode(JSON.stringify(detail)).byteLength).toBeLessThanOrEqual(1_000_000);expect(parseTaskResource(detail,staffTaskAuthority(self))).toEqual(detail);
  expect(detail.events.every(e=>!Object.hasOwn(e,'cursorCreatedAt'))).toBe(true);seen.push(...detail.events.map(e=>e.id));
  if(!detail.historyTruncated){expect(detail.nextHistoryCursor).toBeNull();break;}
  expect(detail.nextHistoryCursor?.createdAt).toMatch(/\.\d{6}Z$/);expect(detail.nextHistoryCursor?.id).toBe(detail.events[24].id);before=detail.nextHistoryCursor;
 }
 expect(seen).toEqual(expected);expect(new Set(seen).size).toBe(61);
});
it('context pagination reaches more than one hundred eligible employees and locations without exposing out-of-scope people',async()=>{
 await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) SELECT 'roster-'||lpad(n::text,3,'0'),'Fictional','Roster','NONE','EMPLOYEE','loc-1' FROM generate_series(1,101) n`);
 await q(`INSERT INTO locations(id,name,short_name,workspace_id,clocker_key) SELECT 'page-location-'||lpad(n::text,3,'0'),'Fictional location','Fictional','workspace-fuel','page-'||n FROM generate_series(1,101) n`);
 const expectedEmployees=(await q('SELECT id FROM employees ORDER BY id')).map(r=>r.id),expectedLocations=(await q('SELECT id FROM locations ORDER BY id')).map(r=>r.id),employees:string[]=[],locations:string[]=[];
 let query:TaskContextQuery={employeeCursor:null,locationCursor:null},employeesDone=false,locationsDone=false;
 for(let n=0;n<30;n++){
  const page=await readStaffTaskContext(owner,db.executor,query);expect(page.state).toBe('ready');if(page.state!=='ready')throw Error('context');
  expect(page.employees.length).toBeLessThanOrEqual(5);expect(page.locations.length).toBeLessThanOrEqual(100);expect(parseTaskResource(page,staffTaskAuthority(owner))).toEqual(page);
  if(!employeesDone){employees.push(...page.employees.map(e=>e.id));employeesDone=page.nextEmployeeCursor===null;query.employeeCursor=page.nextEmployeeCursor??page.employees.at(-1)?.id??query.employeeCursor;}
  if(!locationsDone){locations.push(...page.locations.map(l=>l.id));locationsDone=page.nextLocationCursor===null;query.locationCursor=page.nextLocationCursor??page.locations.at(-1)?.id??query.locationCursor;}
  if(employeesDone&&locationsDone){expect(page.hasMore).toBe(false);break;}
  if(page.nextEmployeeCursor!==null)expect(page.nextEmployeeCursor).toBe(page.employees.at(-1)?.id);
  if(page.nextLocationCursor!==null)expect(page.nextLocationCursor).toBe(page.locations.at(-1)?.id);
 }
 expect(employeesDone&&locationsDone).toBe(true);expect(employees).toEqual(expectedEmployees);expect(locations).toEqual(expectedLocations);
 await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('outside-roster','Fictional','Outside','NONE','EMPLOYEE','loc-2')");await scope(['loc-1']);
 const scopedEmployees:string[]=[];let cursor:string|null=null;
 for(let n=0;n<30;n++){
  const scoped=await readStaffTaskContext(manager,db.executor,{employeeCursor:cursor,locationCursor:null});expect(scoped.state).toBe('ready');if(scoped.state!=='ready')throw Error('scope');
  expect(scoped.locations.map(l=>l.id)).toEqual(['loc-1']);expect(scoped.employees.every(e=>e.id!=='outside-roster'&&e.eligibleLocationIds.every(id=>id==='loc-1'))).toBe(true);scopedEmployees.push(...scoped.employees.map(e=>e.id));
  cursor=scoped.nextEmployeeCursor;if(cursor===null)break;
 }
 expect(cursor).toBeNull();expect(scopedEmployees).toEqual(expectedEmployees);
});
it('context capacity stays within one megabyte for five people eligible at one thousand maximum-length location IDs',async()=>{
 await q(`INSERT INTO locations(id,name,short_name,workspace_id,clocker_key) SELECT repeat('L',124)||lpad(n::text,4,'0'),repeat('é',160),'Fictional','workspace-fuel','capacity-'||n FROM generate_series(1,998) n`);
 await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) SELECT 'b'||lpad(n::text,4,'0'),'Fictional','Capacity','NONE','EMPLOYEE','loc-1' FROM generate_series(1,9) n`);
 await q(`INSERT INTO employee_location_eligibility(employee_id,location_id) SELECT e.id,l.id FROM employees e CROSS JOIN locations l WHERE e.id LIKE 'b0%'`);
 const page=await readStaffTaskContext(owner,db.executor,{employeeCursor:'alice',locationCursor:null});expect(page.state).toBe('ready');if(page.state!=='ready')throw Error('context');
 expect(page.employees).toHaveLength(5);expect(page.employees.map(e=>e.id)).toEqual(['b0001','b0002','b0003','b0004','b0005']);expect(page.employees.every(e=>e.eligibleLocationIds.length===1000)).toBe(true);expect(page.nextEmployeeCursor).toBe('b0005');expect(page.locations).toHaveLength(100);expect(page.nextLocationCursor).toBe(page.locations[99].id);
 expect(new TextEncoder().encode(JSON.stringify(page)).byteLength).toBeLessThanOrEqual(1_000_000);expect(parseTaskResource(page,staffTaskAuthority(owner))).toEqual(page);
 const next=await readStaffTaskContext(owner,db.executor,{employeeCursor:page.nextEmployeeCursor,locationCursor:page.nextLocationCursor});expect(next.state).toBe('ready');if(next.state!=='ready')throw Error('next');expect(next.employees.map(e=>e.id)).toEqual(['b0006','b0007','b0008','b0009','bob']);expect(next.nextEmployeeCursor).toBe('bob');expect(new TextEncoder().encode(JSON.stringify(next)).byteLength).toBeLessThanOrEqual(1_000_000);expect(parseTaskResource(next,staffTaskAuthority(owner))).toEqual(next);
});
it('migration upgrade grants only the recorded restricted APP enough staff access for real create sync and read',async()=>{
 const suffix=randomUUID().replaceAll('-','').slice(0,24),appRole='nv_app_'+suffix,workerRole='nv_worker_'+suffix;
 const relations=['staff_task_templates','staff_task_instances','staff_task_events','staff_task_operations','staff_task_reminder_acks'];
 // This disposable fixture starts current. Remove only this empty additive domain
 // to reproduce a previously bootstrapped database receiving migration0061.
 expect(await q('SELECT * FROM staff_task_templates')).toHaveLength(0);
 await q('DROP FUNCTION staff_task_apply(text,text,text,jsonb,text,jsonb,jsonb,text[])');
 await q('DROP FUNCTION staff_task_continue(text,uuid,integer,jsonb)');
 await q('DROP TABLE staff_task_reminder_acks,staff_task_operations,staff_task_events,staff_task_instances,staff_task_templates');
 await q('DROP FUNCTION staff_task_snapshot_guard(),staff_task_immutable()');
 await q(`CREATE ROLE "${appRole}" NOLOGIN NOINHERIT`);await q(`CREATE ROLE "${workerRole}" NOLOGIN NOINHERIT`);
 try{
  await q('INSERT INTO onboarding_runtime_roles(kind,login_role) VALUES($1,$2),($3,$4)',['APP',appRole,'WORKER',workerRole]);
  await q(`GRANT USAGE ON SCHEMA public TO "${appRole}"`);
  // Only pre-existing relations get prior-bootstrap privileges. No fixture grant
  // touches staff relations after migration application.
  await q(`GRANT SELECT,INSERT,UPDATE,DELETE ON workspaces,employees,locations,employee_sessions,employee_location_eligibility,operational_subject_versions,operational_scopes_current,company_access_adoption TO "${appRole}"`);
  // Current session admission reads replacement state; this staff-only fixture
  // needs no password hashes or credential writes to model that existing guard.
  await q(`GRANT SELECT(employee_id,must_change_password) ON employee_credentials TO "${appRole}"`);
  const attributes=()=>q('SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname',[[appRole,workerRole]]),before=await attributes();
  await q(await readFile('db/migrations/0061_staff_tasks.sql','utf8'));
  await q(await readFile('db/migrations/0112_staff_task_continuation.sql','utf8'));
  const transaction:SqlExecutor['transaction']=async(statements,signal)=>(await db.executor.transaction([{text:`SET LOCAL ROLE "${appRole}"`,values:[]},...statements],signal)).slice(1);
  const ex:SqlExecutor={transaction,query:async<T>(statement:SqlStatement,signal?:AbortSignal)=>(await transaction([statement],signal))[0] as T[]};
  expect((await ex.query<{role:string}>({text:'SELECT current_user AS role',values:[]}))[0].role).toBe(appRole);
  expect((await q("SELECT has_column_privilege($1,'employee_credentials','employee_id','SELECT') AS identity_read,has_column_privilege($1,'employee_credentials','must_change_password','SELECT') AS replacement_read,has_column_privilege($1,'employee_credentials','password_hash','SELECT') AS password_read,has_column_privilege($1,'employee_credentials','must_change_password','UPDATE') AS credential_write",[appRole]))[0]).toEqual({identity_read:true,replacement_read:true,password_read:false,credential_write:false});
  await expect(ex.query({text:'SELECT password_hash FROM employee_credentials',values:[]})).rejects.toThrow('permission denied');
  await expect(ex.query({text:'UPDATE employee_credentials SET must_change_password=false',values:[]})).rejects.toThrow('permission denied');
  expect(await ex.query({text:'SELECT count(*)::integer AS count FROM staff_task_templates',values:[]})).toEqual([{count:0}]);
  const templateId=randomUUID();expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId,draft:draft()},ex)).toMatchObject({status:'committed',revision:1});
  expect(await run(owner,{kind:'SYNC_TEMPLATE',templateId,expectedRevision:1},ex)).toMatchObject({status:'committed',createdCount:31});
  const list=await listStaffTasks(self,{fromDate:today,toDate:today,view:'MINE',locationId:null},ex);expect(list.state).toBe('ready');if(list.state!=='ready')throw Error('APP list');expect(list.tasks).toHaveLength(1);
  expect(await readStaffTask(self,list.tasks[0].id,ex)).toMatchObject({state:'ready',task:{assigneeId:'alice'}});
  for(const relation of relations){
   const rows=await q(`SELECT has_table_privilege($1,$3,'SELECT') AS read,has_table_privilege($1,$3,'INSERT') AS insert,has_table_privilege($1,$3,'UPDATE') AS update,has_table_privilege($1,$3,'DELETE') AS delete,has_table_privilege($1,$3,'TRUNCATE') AS truncate,has_table_privilege($1,$3,'REFERENCES') AS references,has_table_privilege($1,$3,'TRIGGER') AS trigger,has_table_privilege($1,$3,'SELECT WITH GRANT OPTION') AS grant_option,has_table_privilege($2,$3,'SELECT') AS worker_read,has_table_privilege($2,$3,'INSERT') AS worker_insert`,[appRole,workerRole,'public.'+relation]);
   expect(rows[0]).toEqual({read:true,insert:true,update:['staff_task_templates','staff_task_instances'].includes(relation),delete:false,truncate:false,references:false,trigger:false,grant_option:false,worker_read:relation!=='staff_task_operations',worker_insert:['staff_task_instances','staff_task_events'].includes(relation)});
  }
  await q(`GRANT USAGE ON SCHEMA public TO "${workerRole}"`);
  await q(`GRANT SELECT ON workspaces,employees,locations,employee_location_eligibility TO "${workerRole}"`);
  for(const table of ['workspaces','employees','locations'])await q(`GRANT UPDATE(onboarding_worker_lock) ON ${table} TO "${workerRole}"`);
  const workerTransaction:SqlExecutor['transaction']=async(statements,signal)=>(await db.executor.transaction([{text:`SET LOCAL ROLE "${workerRole}"`,values:[]},...statements],signal)).slice(1);
  const workerExecutor:SqlExecutor={transaction:workerTransaction,query:async<T>(statement:SqlStatement,signal?:AbortSignal)=>(await workerTransaction([statement],signal))[0] as T[]};
  const secondId=randomUUID();expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:secondId,draft:draft()},ex)).toMatchObject({status:'committed'});
  const workspace=await getWorkspace(db.executor);
  const config:NotificationConfig={workspace,featureEnabled:false,deliveryEnabled:false,testDeliveryEnabled:false,testAccountIds:[],environment:'test',portalOrigin:'https://fictional.invalid',policy:DEFAULT_NOTIFICATION_POLICY};
  expect(await runChecklistMaintenance({executor:workerExecutor,config,clock:()=>new Date()},false)).toEqual({scanned:1,created:31,reminders:0});
  await expect(workerExecutor.query({text:"UPDATE staff_task_instances SET status='COMPLETED'",values:[]})).rejects.toThrow('permission denied');
  const legacyTemplateId=randomUUID();expect(await run(owner,{kind:'CREATE_TEMPLATE',templateId:legacyTemplateId,draft:draft()},ex)).toMatchObject({status:'committed'});
  expect(await runChecklistMaintenance({executor:ex,config,clock:()=>new Date()},false)).toEqual({scanned:1,created:31,reminders:0});
  expect(await attributes()).toEqual(before);
  await expect(ex.query({text:"UPDATE staff_task_events SET kind='ERASE'",values:[]})).rejects.toThrow('permission denied');
  await expect(q("UPDATE staff_task_events SET kind='ERASE'")).rejects.toThrow('staff_task_immutable');
 }finally{
  await q('DELETE FROM onboarding_runtime_roles WHERE login_role=ANY($1::name[])',[[appRole,workerRole]]);
  await q(`DROP OWNED BY "${appRole}","${workerRole}"`);await q(`DROP ROLE "${appRole}","${workerRole}"`);
 }
});
it('worker upgrade preserves historical NOLOGIN role without grants and rejects other legacy shapes',async()=>{
 const migration=await readFile('db/migrations/0112_staff_task_continuation.sql','utf8');
 const upgrade=migration.slice(migration.indexOf('DO $worker_upgrade$'),migration.indexOf('END $worker_upgrade$;')+'END $worker_upgrade$;'.length);
 for(const [length,login,accepted] of [[20,false,true],[20,true,false],[22,false,false]] as const){
  const role='nv_worker_'+randomUUID().replaceAll('-','').slice(0,length);
  await q(`CREATE ROLE "${role}" ${login?'LOGIN':'NOLOGIN'} NOINHERIT`);
  try{
   await q("INSERT INTO onboarding_runtime_roles(kind,login_role) VALUES('WORKER',$1)",[role]);
   if(accepted)await q(upgrade);else await expect(q(upgrade)).rejects.toThrow('staff_task_worker_role_invalid');
   expect(await q("SELECT has_table_privilege($1,'staff_task_templates','SELECT') AS read,rolcanlogin FROM pg_roles WHERE rolname=$1",[role])).toEqual([{read:false,rolcanlogin:login}]);
  }finally{await q('DELETE FROM onboarding_runtime_roles WHERE login_role=$1',[role]);await q(`DROP OWNED BY "${role}"`);await q(`DROP ROLE "${role}"`);}
 }
});
it('migration upgrade fails closed for a malformed or missing recorded APP role',async()=>{
 await q('DROP FUNCTION staff_task_apply(text,text,text,jsonb,text,jsonb,jsonb,text[])');
 await q('DROP FUNCTION staff_task_continue(text,uuid,integer,jsonb)');
 await q('DROP TABLE staff_task_reminder_acks,staff_task_operations,staff_task_events,staff_task_instances,staff_task_templates');
 await q('DROP FUNCTION staff_task_snapshot_guard(),staff_task_immutable()');
 const suffix=randomUUID().replaceAll('-','').slice(0,24),migration=await readFile('db/migrations/0061_staff_tasks.sql','utf8');
 for(const role of ['nv_fixture_'+suffix,'nv_app_'+suffix]){
  expect(await q('SELECT rolname FROM pg_roles WHERE rolname=$1',[role])).toHaveLength(0);
  await q('INSERT INTO onboarding_runtime_roles(kind,login_role) VALUES($1,$2)',['APP',role]);
  await expect(db.executor.transaction([{text:migration,values:[]}])).rejects.toThrow('staff_task_app_role_invalid');
  expect(await q("SELECT to_regclass('public.staff_task_templates')::text AS relation")).toEqual([{relation:null}]);
  await q("DELETE FROM onboarding_runtime_roles WHERE kind='APP'");
 }
});

it('stopping a template hides untouched future copies but preserves today and work already started',async()=>{
 const {templateId,task}=await setup();
 const future=(await q('SELECT id,business_date::text AS date FROM staff_task_instances WHERE business_date>$1::date ORDER BY business_date LIMIT 3',[today]));
 expect(await run(self,{kind:'CHECK_ITEM',taskId:future[0].id,expectedRevision:1,itemId,checked:true})).toMatchObject({status:'committed'});
 expect(await run(self,{kind:'CHECK_ITEM',taskId:future[2].id,expectedRevision:1,itemId,checked:true})).toMatchObject({status:'committed'});
 expect(await run(self,{kind:'COMPLETE',taskId:future[2].id,expectedRevision:2})).toMatchObject({status:'committed'});
 expect(await run(owner,{kind:'ARCHIVE_TEMPLATE',templateId,expectedRevision:2})).toMatchObject({status:'committed'});
 const read=await listStaffTasks(owner,{fromDate:today,toDate:String(future[2].date),view:'TEAM',locationId:null},db.executor);
 expect(read.state).toBe('ready');if(read.state!=='ready')throw Error('read');
 expect(read.tasks.map(t=>t.id).sort()).toEqual([task.id,future[0].id,future[2].id].sort());
 expect(await q('SELECT * FROM staff_task_instances')).toHaveLength(31);
});

it('revision rewrites only untouched future days and records the original snapshot',async()=>{
 const {templateId,task}=await setup();
 const future=await q('SELECT id FROM staff_task_instances WHERE business_date>$1::date ORDER BY business_date LIMIT 2',[today]);
 expect(await run(self,{kind:'CHECK_ITEM',taskId:future[0].id,expectedRevision:1,itemId,checked:true})).toMatchObject({status:'committed'});
 const revised={...draft(),title:'Revised tomorrow',assigneeId:'bob'};
 expect(await run(owner,{kind:'REVISE_TEMPLATE',templateId,expectedRevision:2,draft:revised})).toMatchObject({status:'committed'});
 expect(await readStaffTask(owner,task.id,db.executor)).toMatchObject({state:'ready',task:{title:'Fictional closing',assigneeId:'alice'}});
 expect(await readStaffTask(owner,String(future[0].id),db.executor)).toMatchObject({state:'ready',task:{title:'Fictional closing',status:'IN_PROGRESS'}});
 expect(await readStaffTask(owner,String(future[1].id),db.executor)).toMatchObject({state:'ready',task:{title:'Revised tomorrow',assigneeId:'bob',revision:2}});
 expect(await q("SELECT data->'before'->'snapshot'->>'title' AS title FROM staff_task_events WHERE task_id=$1 AND kind='REVISE_FUTURE'",[future[1].id])).toEqual([{title:'Fictional closing'}]);
});

it('scheduled continuation fills a bounded horizon once and late reminders deduplicate and retire on completion',async()=>{
 const templateId=await create();
 const workspace=await getWorkspace(db.executor);
 const config:NotificationConfig={workspace,featureEnabled:true,deliveryEnabled:true,testDeliveryEnabled:true,testAccountIds:['alice'],environment:'test',portalOrigin:'https://fictional.invalid',policy:DEFAULT_NOTIFICATION_POLICY};
 const deps={executor:db.executor,config,clock:()=>new Date()};
 expect(await runChecklistMaintenance(deps,false)).toEqual({scanned:1,created:31,reminders:0});
 expect(await runChecklistMaintenance(deps,false)).toEqual({scanned:0,created:0,reminders:0});
 expect(await q('SELECT * FROM staff_task_instances WHERE template_id=$1',[templateId])).toHaveLength(31);
 await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('reminder-schedule','loc-1',$1,'PUBLISHED','owner')",[weekStartFor(today)]);
 await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('reminder-shift','reminder-schedule','alice',$1,'08:00','16:00')",[today]);
 expect((await runChecklistMaintenance(deps,true)).reminders).toBe(1);
 expect((await runChecklistMaintenance(deps,true)).reminders).toBe(0);
 const notices=await q("SELECT id,type,source_id FROM notifications WHERE source_kind='STAFF_TASK'");expect(notices).toHaveLength(1);expect(notices[0].type).toBe('CHECKLIST_LATE');
 const state=sqlNotificationStateRepository(db.executor,workspace),intent=await state.findIntent(String(notices[0].id));expect(intent).not.toBeNull();
 expect(await state.check(intent!,'alice',new Date())).toMatchObject({deliverable:true,destination:'/app/checklists'});
 expect(await readEmployeeNotificationList(self,'test',db.executor)).toMatchObject({state:'ready',coverage:'complete',items:[expect.objectContaining({eventType:'CHECKLIST_LATE',actionState:'required'})]});
 const taskId=String(notices[0].source_id);
 expect(await run(self,{kind:'CHECK_ITEM',taskId,expectedRevision:1,itemId,checked:true})).toMatchObject({status:'committed'});
 expect(await run(self,{kind:'COMPLETE',taskId,expectedRevision:2})).toMatchObject({status:'committed'});
 expect(await readChecklistReminderSource(taskId,db.executor)).toBeNull();
 expect(await state.check(intent!,'alice',new Date())).toMatchObject({deliverable:false});
});
it('due-soon reminder expires at the due instant and late reminder has a distinct durable identity',async()=>{
 const {task}=await setup();
 await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('due-schedule','loc-1',$1,'PUBLISHED','owner')",[weekStartFor(today)]);
 await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('due-shift','due-schedule','alice',$1,'08:00','16:00')",[today]);
 const source=await readChecklistReminderSource(task.id,db.executor);expect(source).not.toBeNull();if(!source)throw Error('source');
 const due=checklistReminderIntent(source,new Date(Date.parse(source.dueAt)-30*60000),'test'),late=checklistReminderIntent(source,new Date(Date.parse(source.dueAt)+1000),'test');
 expect(due).toMatchObject({type:'CHECKLIST_DUE',expiresAt:source.dueAt});expect(late).toMatchObject({type:'CHECKLIST_LATE',expiresAt:source.expiresAt});expect(due?.eventKey).not.toBe(late?.eventKey);
 await q("UPDATE employees SET active=false WHERE id='alice'");expect(await readChecklistReminderSource(task.id,db.executor)).toBeNull();
});
