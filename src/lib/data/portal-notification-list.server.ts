import {notificationListPresentation} from '../notifications/list-presentation';
import {notificationSubject} from './employee-notification-list.server';
import {notificationVisibleCandidateSql,notificationOperationalAllowedSql,notificationOperationalGuard,isNotificationOperationalAuthorizationError} from './notification-operational-sql';
import 'server-only';
import {readEmployeeNotificationList,notificationReadManifest} from './employee-notification-list.server';
import {employeeReadLimits,employeeViewGuards} from './employee-profile.server';
import { getWorkspace } from './workspaces';
import {isManagementAuthorizationError,managementSessionStatements} from './management-session';
import {parseEmployeeView} from '../employee-view';
import {sqlNotificationStateRepository} from './notification-state';
import {neonNotificationExecutor} from './notification-transactions';
import {safeNotificationOpenPath,safeReturnTo} from '../notifications/destinations';
import type {EmployeeViewSnapshot,EmployeeNotificationItem} from '../employee-view';
import type {SqlExecutor,SqlStatement,SourceKind} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {faceAlertCandidatesSql,faceAlertId,faceAlertScope,faceAlertWorkspace} from '../clocker/face-verification/alerts.server';
import {FACE_ALERT_EVENT,FACE_ALERT_TITLE} from '../clocker/face-verification/contracts';

const LIMIT=25,MAX_BYTES=1_000_000;
const labels:Record<SourceKind,string>={STAFF_TASK:'Checklist reminder',SCHEDULE:'Schedule update',TIME_OFF:'Time-off update',EXCHANGE:'Shift request update',CALLOUT:'Can’t-work update',AVAILABILITY:'Availability update',MANAGER_SUMMARY:'Operations need review',SELF_TEST:'Device notification test',COMMUNICATION:'Team update',PAYROLL_PREPARATION:'Payroll preparation update',PAYROLL_STATEMENT:'Pay statement update',MISSED_CLOCK_IN:'Someone hasn’t clocked in',OPEN_SHIFT_CLAIM:'Open shift claimed'};
const candidatesSql=(actor='$1',environment='$2',includeFace=false)=>{
 const ordinary=`SELECT id,created_at::text AS at,read_at::text AS read${includeFace?',false AS face,NULL::text AS "expiresAt"':''}
   FROM notifications n WHERE employee_id=${actor} AND environment=${environment} AND ${notificationVisibleCandidateSql()} AND ${notificationOperationalAllowedSql()}`;
 if(!includeFace)return ordinary+' ORDER BY created_at DESC,id DESC LIMIT 26';
 return `SELECT * FROM (${ordinary} UNION ALL ${faceAlertCandidatesSql(actor)}) candidates ORDER BY "at"::timestamptz DESC,id DESC LIMIT 26`;
};
const jsonRows=(sql:string)=>`(SELECT COALESCE(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (${sql}) r)`;
function rows(value:unknown):Record<string,unknown>[]{
 if(!Array.isArray(value)||value.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw Error('Missing notification observation');
 return value;
}
/** Cancellation also settles callers when an adapter cannot finish its promise.
 * The same signal still reaches every underlying request for transport cleanup. */
function abortable<T>(work:()=>Promise<T>,signal:AbortSignal):Promise<T>{
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(signal.reason);
  signal.addEventListener('abort',abort,{once:true});
  void work().then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
}
function boundedExecutor(executor:SqlExecutor,signal:AbortSignal):SqlExecutor{
 return {
  query:async<T>(statement:SqlStatement)=>{
   const result=await abortable(()=>executor.transaction([...employeeReadLimits,statement],signal),signal);
   return result[employeeReadLimits.length] as T[];
  },
  transaction:statements=>abortable(()=>executor.transaction([...employeeReadLimits,...statements],signal),signal).then(result=>result.slice(employeeReadLimits.length)),
 };
}

/** Discovery enumerates finite canonical SELECTs only. A final protected SELECT
 * observes candidate membership, source authority and session validity together.
 * Output replays canonical policy exclusively against that fresh observation. */
export async function readPortalNotificationList(proof:SessionMutationProof,environment:unknown,executor:SqlExecutor=neonNotificationExecutor()):Promise<EmployeeViewSnapshot>{
 if(['EMPLOYEE','LEAD'].includes(proof.employee.role))return readEmployeeNotificationList(proof,environment,executor);
 if(!['OWNER','MANAGER'].includes(proof.employee.role)||!/^[a-f0-9]{64}$/.test(proof.sessionTokenHash))return {state:'unavailable',reason:'access_denied'};
 if(environment!=='test'&&environment!=='production')return {state:'unavailable',reason:'read_failed'};
 const started=performance.now(),signal=AbortSignal.timeout(8000),bounded=boundedExecutor(executor,signal);
 try{
  const workspace=await getWorkspace(bounded);
  const includeFace=proof.employee.role==='OWNER'&&environment==='test'&&faceAlertWorkspace()===workspace.id;
  const guards=[...employeeViewGuards(proof,workspace,false),...(includeFace?[faceAlertScope(workspace.id)]:[])];
  const initial=await bounded.transaction([...guards,{text:candidatesSql('$1','$2',includeFace),values:[proof.employee.id,environment]},
   {text:`SELECT LEAST(15000,FLOOR(EXTRACT(EPOCH FROM(s.expires_at-clock_timestamp()))*1000)) AS "validForMs" FROM employee_sessions s JOIN employees e ON e.id=s.employee_id WHERE s.token_hash=$1 AND e.id=$2 AND e.active AND e.role=$3 AND s.expires_at>clock_timestamp()`,values:[proof.sessionTokenHash,proof.employee.id,proof.employee.role]}]);
  const originalBudget=Number((initial[guards.length+1]?.[0] as {validForMs:unknown}|undefined)?.validForMs);
  if(!Number.isFinite(originalBudget)||originalBudget<=0)return {state:'unavailable',reason:'access_denied'};
  const manifest=notificationReadManifest(true),cache=new Map<string,Promise<Record<string,unknown>[]>>();
  let bytes=0;
  const collecting:SqlExecutor={transaction:async()=>{throw Error('Unexpected notification transaction');},query:async<T>(statement:SqlStatement)=>{
   signal.throwIfAborted();const entry=manifest.identify(statement);
   if(!cache.has(entry.key))cache.set(entry.key,(async()=>{
    const [result]=await bounded.query<{rows:unknown}>({text:`SELECT ${jsonRows(statement.text)} AS rows`,values:entry.values});
    const observed=rows(result?.rows);bytes+=Buffer.byteLength(JSON.stringify(observed));
    if(bytes>MAX_BYTES)throw Error('Notification observation too large');return observed;
   })());
   return structuredClone(await cache.get(entry.key)!) as T[];
  }};
  async function project(db:SqlExecutor,candidates:Record<string,unknown>[],now:Date){
   const repository=sqlNotificationStateRepository(db,workspace),items:EmployeeNotificationItem[]=[];
   let expires=Infinity,requiresCompany=false;
   for(const row of candidates.slice(0,LIMIT)){
    signal.throwIfAborted();if(typeof row.id!=='string'||typeof row.at!=='string')throw Error('Invalid notification candidate');
    if(row.face===true){
     const href=safeNotificationOpenPath(row.id),expiry=typeof row.expiresAt==='string'?Date.parse(row.expiresAt):NaN;
     if(!includeFace||!faceAlertId(row.id)||!href||!(expiry>now.getTime()))continue;
     expires=Math.min(expires,expiry);
     items.push({id:row.id,eventType:FACE_ALERT_EVENT,label:FACE_ALERT_TITLE,at:new Date(row.at).toISOString(),href,reviewState:row.read?'read':'unread',actionState:'available'});
     continue;
    }
    const intent=await repository.findIntent(row.id);
    if(!intent||intent.employeeId!==proof.employee.id||intent.environment!==environment||Date.parse(intent.dueAt)>now.getTime()||Date.parse(intent.expiresAt)<=now.getTime())continue;
    const check=await repository.check(intent,proof.employee.id,now,'open');
    if(check.reason==='workspace_unavailable'||check.reason==='payroll_source_unavailable')throw Error('Notification source unavailable');
    const href=safeNotificationOpenPath(row.id);
    if(!check.deliverable||check.effectiveVersion!==intent.effectiveVersion||!href||!safeReturnTo(check.destination)||!(Date.parse(check.expiresAt)>now.getTime()))continue;
    expires=Math.min(expires,Date.parse(check.expiresAt));
    if(!['PAYROLL_PREPARATION','PAYROLL_STATEMENT','SELF_TEST'].includes(intent.source.kind))requiresCompany=true;
    const source=await repository.readSource(intent.source);
    items.push({id:row.id,...notificationListPresentation(intent,source,labels[intent.source.kind]),subject:source?notificationSubject(source):null,at:new Date(row.at).toISOString(),href,reviewState:row.read?'read':'unread',actionState:'available'});
   }
   const access=requiresCompany?await repository.recipientAccess(proof.employee.id,'operational'):null;
   if(requiresCompany&&(!access?.operationalCompany||!access.operationalAuthority))throw Error('notification_operational_authorization');
   return {items,expires,operationalAuthority:access?.operationalAuthority,coverage:candidates.length>LIMIT?'partial' as const:'complete' as const};
  }
  await project(collecting,rows(initial[guards.length]),new Date());
  const entries=[...manifest.entries.values()],values:unknown[]=[proof.employee.id,proof.sessionTokenHash,proof.employee.role,workspace.id,environment];
  const observations=entries.map(entry=>{
   const args=entry.values.map(value=>{values.push(value);return `$${values.length}`;});
   return jsonRows(entry.template.sql(args));
  });
  const statement:SqlStatement={text:`WITH facts AS MATERIALIZED (SELECT ${jsonRows(candidatesSql('$1','$5',includeFace))} AS candidates,jsonb_build_array(${observations.join(',')}) AS reads),
   observed AS MATERIALIZED (SELECT facts.*,clock_timestamp() AS at FROM facts)
   SELECT candidates,reads,to_jsonb(at) AS "observedAt",
    (SELECT LEAST(15000,FLOOR(EXTRACT(EPOCH FROM (s.expires_at-at))*1000)) FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
     WHERE s.token_hash=$2 AND e.id=$1 AND e.active AND e.role=$3 AND s.expires_at>at) AS "validForMs",
    (SELECT active FROM workspaces WHERE id=$4 AND singleton=true) AS active FROM observed`,values};
  const finalStarted=performance.now(),result=await bounded.transaction([...guards,statement]);
  const final=result[guards.length]?.[0] as {candidates:unknown;reads:unknown;observedAt:string;validForMs:number|null;active:boolean}|undefined;
  if(!final?.active||!final.validForMs||!Number.isFinite(Date.parse(final.observedAt)))throw Error('Notification final authority unavailable');
  if(Buffer.byteLength(JSON.stringify(final))>MAX_BYTES||!Array.isArray(final.reads)||final.reads.length!==entries.length)throw Error('Invalid notification observation');
  const fresh=new Map(entries.map((entry,i)=>[entry.key,rows((final.reads as unknown[])[i])]));
  const replay:SqlExecutor={transaction:async()=>{throw Error('Unexpected notification replay transaction');},query:async<T>(statement:SqlStatement)=>{
   signal.throwIfAborted();const entry=manifest.identify(statement),observed=fresh.get(entry.key);
   if(!observed)throw Error('Unobserved notification source');
   return observed.map(row=>entry.template.clockField?{...structuredClone(row),[entry.template.clockField]:final.observedAt}:structuredClone(row)) as T[];
  }};
  const projected=await project(replay,rows(final.candidates),new Date(final.observedAt));signal.throwIfAborted();
  await bounded.transaction([...guards,...(projected.operationalAuthority?[notificationOperationalGuard(proof.employee.id,proof.employee.role,projected.operationalAuthority)]:[]),...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])]);
  const now=performance.now(),validForMs=Math.floor(Math.min(Number(final.validForMs)-(now-finalStarted),originalBudget-(now-started),projected.expires-Date.parse(final.observedAt)));
  if(validForMs<=0)return {state:'unavailable',reason:'access_denied'};
  return parseEmployeeView({state:'ready',kind:'notifications',timeZone:workspace.timeZone,items:projected.items,coverage:projected.coverage,observedAt:final.observedAt,validForMs},'notifications');
 }catch(error){return {state:'unavailable',reason:isManagementAuthorizationError(error)||isNotificationOperationalAuthorizationError(error)?'access_denied':'read_failed'};}
}

/** Read only the exact canonical manifest, then fence the normalized source
 * observation before/after the actual UPDATE. The only normalized intent field
 * is read_at, the timestamp this command itself changes. */
export async function markManagementNotificationRead(proof:SessionMutationProof,id:string,environment:unknown,executor:SqlExecutor=neonNotificationExecutor()):Promise<boolean>{
 if(!['OWNER','MANAGER'].includes(proof.employee.role))return false;
 return (await openNotification(proof,id,environment,executor))!==null;
}

/** Look up the same authorized destination as openNotification without recording a read. */
export async function previewNotificationDestination(proof:SessionMutationProof,id:string,environment:unknown):Promise<string|null>{
 return (await notificationDestination(proof,id,environment,neonNotificationExecutor(),false))?.destination??null;
}

/** Opens the person's own item. Owners and Managers: also marks it read. Employees: no write. */
export async function openNotification(proof:SessionMutationProof,id:string,environment:unknown,executor:SqlExecutor=neonNotificationExecutor()):Promise<string|null>{
 return (await notificationDestination(proof,id,environment,executor,true))?.destination??null;
}

/** The mobile client uses the authorized source to record read receipts for decision alerts. */
export function openEmployeeNotification(proof:SessionMutationProof,id:string,environment:unknown,executor:SqlExecutor=neonNotificationExecutor()){
 if(proof.employee.role!=='EMPLOYEE')return Promise.resolve(null);
 return notificationDestination(proof,id,environment,executor,false);
}

async function notificationDestination(proof:SessionMutationProof,id:string,environment:unknown,executor:SqlExecutor,markRead:boolean){
 const management=['OWNER','MANAGER'].includes(proof.employee.role);
 if(!(management||proof.employee.role==='EMPLOYEE')||!/^[a-f0-9]{64}$/.test(proof.sessionTokenHash)||!id||id.length>100||(environment!=='test'&&environment!=='production'))return null;
 const signal=AbortSignal.timeout(8000),bounded=boundedExecutor(executor,signal),workspace=await getWorkspace(bounded),guards=employeeViewGuards(proof,workspace,false);
 try{
  await bounded.transaction(guards);
  const manifest=notificationReadManifest(management),cache=new Map<string,Record<string,unknown>[]>();let bytes=0;
  const collecting:SqlExecutor={transaction:async()=>{throw Error('Unexpected notification read transaction');},query:async<T>(statement:SqlStatement)=>{
   signal.throwIfAborted();const entry=manifest.identify(statement);
   if(!cache.has(entry.key)){
    const [observed]=await bounded.query<{rows:unknown}>({text:`SELECT ${jsonRows(statement.text)} AS rows`,values:entry.values}),data=rows(observed?.rows);
    bytes+=Buffer.byteLength(JSON.stringify(data));if(bytes>MAX_BYTES)throw Error('Notification read observation too large');cache.set(entry.key,data);
   }
   return structuredClone(cache.get(entry.key)!) as T[];
  }};
  const state=sqlNotificationStateRepository(collecting,workspace),intent=await state.findIntent(id),now=new Date();
  if(!intent||intent.employeeId!==proof.employee.id||intent.environment!==environment||Date.parse(intent.dueAt)>now.getTime()||Date.parse(intent.expiresAt)<=now.getTime())return null;
  const check=await state.check(intent,proof.employee.id,now,'open');
  if(check.reason==='workspace_unavailable'||check.reason==='payroll_source_unavailable')throw Error('Notification source unavailable');
  const destination=safeReturnTo(check.destination);
  if(!check.deliverable||check.effectiveVersion!==intent.effectiveVersion||!destination||Date.parse(check.expiresAt)<=now.getTime())return null;
  const entries=[...manifest.entries.values()],values:unknown[]=[];
  const normalized=entries.map(entry=>(cache.get(entry.key)??[]).map(row=>{
   const copy={...row};if(entry.template.clockField)delete copy[entry.template.clockField];if(entry.template.name==='intent')delete copy.read_at;return copy;
  }));
  const reads=entries.map(entry=>{
   const args=entry.values.map(value=>{values.push(value);return `$${values.length}`;}),removed=[...(entry.template.clockField?[entry.template.clockField]:[]),...(entry.template.name==='intent'?['read_at']:[])];
   const row='to_jsonb(r)'+removed.map(key=>`-'${key}'`).join('');
   return `(SELECT COALESCE(jsonb_agg(${row}),'[]'::jsonb) FROM (${entry.template.sql(args)}) r)`;
  });
  values.push(JSON.stringify(normalized));const expected=`$${values.length}`;values.push(check.expiresAt);const until=`$${values.length}`;
  const current:SqlStatement={text:`SELECT(CASE WHEN jsonb_build_array(${reads.join(',')})=${expected}::jsonb AND clock_timestamp()<${until}::timestamptz THEN '1' ELSE 'notification_read_conflict' END)::integer`,values};
  const update:SqlStatement={text:`UPDATE notifications SET read_at=COALESCE(read_at,clock_timestamp()) WHERE id=$1 AND employee_id=$2 AND environment=$3 AND cancelled_at IS NULL AND expires_at>clock_timestamp() AND due_at<=clock_timestamp() AND ${notificationOperationalAllowedSql('notifications')} RETURNING id`,values:[id,proof.employee.id,environment]};
  // An Employee's read state lives on the screen behind the item (a receipt for the exact version they saw), so
  // opening only checks access and leads there, as the web's open link does.
  const opened={destination,source:intent.source};
  if(!management||!markRead){await bounded.transaction([...guards,current,...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])]);return opened;}
  const prefix=[...guards,current],result=await bounded.transaction([...prefix,update,current,...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])]);
  if(result[prefix.length]?.length!==1)return null;
  // Post-await loss suppresses acknowledgement without rewriting known history.
  await bounded.transaction([...guards,current,...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])]);
  return opened;
 }catch(error){
  if(isManagementAuthorizationError(error)||isNotificationOperationalAuthorizationError(error)||error&&typeof error==='object'&&'code'in error&&error.code==='22P02'&&'message'in error&&error.message==='invalid input syntax for type integer: "notification_read_conflict"')return null;
  throw error;
 }
}
