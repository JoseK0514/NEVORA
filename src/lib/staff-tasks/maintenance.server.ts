import 'server-only';
import {randomUUID} from 'node:crypto';
import {Temporal} from '@js-temporal/polyfill';
import {workspaceReadGuard} from '../data/workspaces';
import {notificationIntentStatements} from '../data/notifications';
import {heldShiftEditSql} from '../data/held-edits-sql';
import {currentCalloutReleaseSql} from '../data/shift-change-release';
import type {NotificationConfig, NotificationIntent, SourceSnapshot, SqlExecutor} from '../notifications/types';
import type {TaskDraft} from './types';
import {planTaskOccurrences} from './model';

export type ChecklistMaintenanceReport={scanned:number;created:number;reminders:number};
export const checklistSourceSql=`SELECT i.id,i.assignee_id AS "employeeId",i.location_id AS "locationId",i.reminder_generation::text AS version,
 i.due_at::text AS "dueAt",i.reminder_at::text AS "reminderAt",
 ((i.business_date+1)::timestamp AT TIME ZONE w.time_zone)::text AS "expiresAt"
 FROM staff_task_instances i JOIN workspaces w ON w.id=i.workspace_id JOIN employees e ON e.id=i.assignee_id
 JOIN locations home ON home.id=e.primary_location_id JOIN locations l ON l.id=i.location_id
 WHERE w.singleton AND w.active AND e.active AND home.workspace_id=w.id AND l.workspace_id=w.id AND l.active
 AND(e.primary_location_id=l.id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id))
 AND NOT i.superseded AND i.status IN('OPEN','IN_PROGRESS')
 AND NOT EXISTS(SELECT 1 FROM staff_task_reminder_acks a WHERE a.task_id=i.id AND a.generation=i.reminder_generation AND a.employee_id=i.assignee_id)
 AND EXISTS(SELECT 1 FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id WHERE sh.employee_id=i.assignee_id AND sh.date=i.business_date
 AND s.location_id=i.location_id AND s.status='PUBLISHED' AND NOT ${heldShiftEditSql()}
 AND NOT EXISTS(SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql()}))`;
type ReminderRow={id:string;employeeId:string;locationId:string;version:string;dueAt:string;reminderAt:string|null;expiresAt:string};
export async function readChecklistReminderSource(id:string,ex:SqlExecutor):Promise<Extract<SourceSnapshot,{kind:'STAFF_TASK'}>|null>{
 if(!/^[a-f0-9-]{36}$/i.test(id))return null;
 const [row]=await ex.query<ReminderRow>({text:checklistSourceSql+' AND i.id=$1::uuid',values:[id]});
 return row?{kind:'STAFF_TASK',source:{kind:'STAFF_TASK',id,version:row.version},updatedAt:new Date(row.dueAt).toISOString(),employeeId:row.employeeId,locationId:row.locationId,dueAt:new Date(row.dueAt).toISOString(),reminderAt:row.reminderAt?new Date(row.reminderAt).toISOString():null,expiresAt:new Date(row.expiresAt).toISOString()}:null;
}
export function checklistReminderIntent(source:Extract<SourceSnapshot,{kind:'STAFF_TASK'}>,now:Date,environment:NotificationConfig['environment']):NotificationIntent|null{
 const late=now.getTime()>=Date.parse(source.dueAt);
 if(now.getTime()>=Date.parse(source.expiresAt)||(!late&&(!source.reminderAt||now.getTime()<Date.parse(source.reminderAt))))return null;
 return {id:randomUUID(),employeeId:source.employeeId,type:late?'CHECKLIST_LATE':'CHECKLIST_DUE',title:late?'Checklist overdue':'Checklist due soon',body:'Open your checklists to review the remaining items.',actionHref:'/app/checklists',eventKey:['STAFF_TASK',source.source.id,source.source.version,source.employeeId,late?'LATE':'DUE'].join(':'),environment,source:source.source,effectiveVersion:source.source.version,purpose:'REMINDER',urgency:'normal',dueAt:late?source.dueAt:source.reminderAt!,expiresAt:late?source.expiresAt:source.dueAt};
}
/** Ten templates and twenty reminders per invocation. Fairness comes from next_date:
 * a completed page moves beyond the rolling horizon. Overdue gaps start today.
 * Runs on the existing configured worker; does not activate any scheduler/provider. */
export async function runChecklistMaintenance({executor:ex,config,clock}:{executor:SqlExecutor;config:NotificationConfig;clock():Date},deliverReminders:boolean):Promise<ChecklistMaintenanceReport>{
 const report={scanned:0,created:0,reminders:0},w=config.workspace;if(!w)return report;
 const [day]=await ex.query<{today:string}>({text:'SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS today',values:[w.timeZone]});
 const horizon=Temporal.PlainDate.from(day.today).add({days:30}).toString();
 const templates=await ex.query<{id:string;revision:number;draft:TaskDraft;nextDate:string}>({text:`SELECT t.id,t.revision,t.draft,t.next_date::text AS "nextDate" FROM staff_task_templates t JOIN employees e ON e.id=t.assignee_id JOIN locations l ON l.id=t.location_id
 WHERE t.workspace_id=$1 AND NOT t.archived AND t.next_date<=$2::date AND e.active AND l.active
 AND(e.primary_location_id=l.id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id)) ORDER BY t.next_date,t.id LIMIT 10`,values:[w.id,horizon]});
 for(const t of templates){
  report.scanned++;
  const plan=planTaskOccurrences(t.draft,t.nextDate<day.today?day.today:t.nextDate,horizon,w.timeZone);
  const rows=await ex.transaction([...workspaceReadGuard(w),{text:'SELECT id FROM employees WHERE id=$1 FOR SHARE',values:[t.draft.assigneeId]},{text:'SELECT id FROM locations WHERE id=$1 FOR SHARE',values:[t.draft.locationId]},{text:'SELECT staff_task_continue($1,$2::uuid,$3,$4::jsonb) AS created',values:[w.id,t.id,t.revision,JSON.stringify(plan)]},...workspaceReadGuard(w)]);
  report.created+=Number((rows[rows.length-workspaceReadGuard(w).length-1][0] as {created:number}).created);
 }
 if(!deliverReminders)return report;
 const candidates=await ex.query<{id:string}>({text:checklistSourceSql+` AND i.workspace_id=$1 AND i.business_date=$2::date
 AND COALESCE(i.reminder_at,i.due_at)<=clock_timestamp()
 AND($3::text[] IS NULL OR i.assignee_id=ANY($3::text[]))
 AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.environment=$4 AND n.event_key=concat_ws(':','STAFF_TASK',i.id::text,i.reminder_generation::text,i.assignee_id,CASE WHEN i.due_at<=clock_timestamp() THEN 'LATE' ELSE 'DUE' END)) ORDER BY i.due_at,i.id LIMIT 20`,values:[w.id,day.today,config.environment==='test'?[...config.testAccountIds]:null,config.environment]});
 for(const {id} of candidates){
  const source=await readChecklistReminderSource(id,ex);if(!source)continue;
  const intent=checklistReminderIntent(source,clock(),config.environment);if(!intent)continue;
  await ex.transaction([...workspaceReadGuard(w),...notificationIntentStatements([intent]),...workspaceReadGuard(w)]);report.reminders++;
 }
 return report;
}
