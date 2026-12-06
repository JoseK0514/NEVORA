import {randomUUID} from 'node:crypto';
import {expect,it,rs} from '@rstest/core';
import {companyAccessFixture} from './company-access-fixture';
import {readPortalNotificationList} from '../../lib/data/portal-notification-list.server';
import {readEmployeeNotificationPage} from '../../lib/data/employee-notification-list.server';
import {notificationIntentStatements} from '../../lib/data/notifications';
import type {NotificationIntent} from '../../lib/notifications/types';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('server-only',()=>({}));
rs.mock('@/lib/db',()=>({getDb:()=>{throw Error('Only the disposable executor is allowed');},queryRows:(r:unknown)=>r}));

it.each(['OWNER','EMPLOYEE'] as const)('%s scan keeps an older current notice behind 26 internal seeds, expired and future notices',async role=>{
 const f=await companyAccessFixture();
 try{
  await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'target',clock_timestamp()+interval '1 hour')");
  const proof=role==='OWNER'?f.owner:{employee:{id:'target',role:'EMPLOYEE',primaryLocationId:'loc-1'},sessionTokenHash:'d'.repeat(64)} as SessionMutationProof;
  const sourceId=randomUUID();
  await f.q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES($1,'target','2035-10-02','2035-10-03','APPROVED')",[sourceId]);
  const notice=(extra:Partial<NotificationIntent>={}):NotificationIntent=>({id:randomUUID(),employeeId:proof.employee.id,type:'TIME_OFF_APPROVED',title:'Fictional',body:'Fictional',eventKey:randomUUID(),environment:'test',source:{kind:'TIME_OFF',id:sourceId,version:'APPROVED'},effectiveVersion:'APPROVED',purpose:'EVENT',urgency:'high',dueAt:new Date(Date.now()-60000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),...extra});
  const visible=notice();
  await f.db.executor.transaction(notificationIntentStatements([visible]));
  await f.q("UPDATE notifications SET created_at=clock_timestamp()-interval '1 day' WHERE id=$1",[visible.id]);
  const hidden=[...Array.from({length:26},()=>notice({purpose:'SUMMARY'})), notice({expiresAt:new Date(Date.now()-1000).toISOString()}),notice({dueAt:new Date(Date.now()+3600000).toISOString()}),notice({environment:'production'})];
  for(const row of hidden) await f.q(`INSERT INTO notifications(id,employee_id,type,title,body,event_key,environment,source_kind,source_id,source_version,effective_version,purpose,urgency,due_at,expires_at) VALUES($1,$2,$3,'Fictional','Fictional',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[row.id,row.employeeId,row.type,row.eventKey,row.environment,row.source.kind,row.source.id,row.source.version,row.effectiveVersion,row.purpose,row.urgency,row.dueAt,row.expiresAt]);
  const snapshot=await readPortalNotificationList(proof,'test',f.db.executor);
  expect(snapshot).toMatchObject({state:'ready',kind:'notifications',coverage:'complete',items:[{id:visible.id}]});
  if(role==='EMPLOYEE'){
   const page=await readEmployeeNotificationPage(proof,'test',f.db.executor);
   expect(page.nextCursor).toBeNull();expect(page.value).toMatchObject({state:'ready',coverage:'complete',items:[{id:visible.id}]});
   const more=Array.from({length:26},()=>notice());await f.db.executor.transaction(notificationIntentStatements(more));
   const first=await readEmployeeNotificationPage(proof,'test',f.db.executor);
   expect(first.nextCursor).not.toBeNull();expect(first.value.state==='ready'&&first.value.kind==='notifications'&&first.value.items).toHaveLength(25);
   const last=await readEmployeeNotificationPage(proof,'test',f.db.executor,first.nextCursor);
   expect(last.nextCursor).toBeNull();expect(last.value.state==='ready'&&last.value.kind==='notifications'&&last.value.items).toHaveLength(2);
  }
  expect(await f.q('SELECT count(*)::int AS n FROM notifications WHERE id=ANY($1::text[])',[hidden.map(row=>row.id)])).toEqual([{n:29}]);
 }finally{await f.db.dispose();}
},30000);


it('keeps a real manager digest while internal summary seeds remain stored',async()=>{
 const f=await companyAccessFixture();
 try{
  const sourceId=randomUUID(),id=randomUUID();
  await f.q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES($1,'target','2035-10-02','2035-10-03','PENDING')",[sourceId]);
  const summary:NotificationIntent={id,employeeId:'owner',type:'MANAGER_REVIEW',title:'Fictional',body:'Fictional',eventKey:randomUUID(),environment:'test',source:{kind:'MANAGER_SUMMARY',id,version:'v1'},effectiveVersion:'v1',purpose:'SUMMARY',urgency:'normal',dueAt:new Date(Date.now()-60000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),itemKeys:[JSON.stringify(['TIME_OFF',sourceId,'PENDING','TIME_OFF:'+sourceId,new Date().toISOString().slice(0,10)])]};
  await f.db.executor.transaction(notificationIntentStatements([summary]));
  const snapshot=await readPortalNotificationList(f.owner,'test',f.db.executor);
  expect(snapshot).toMatchObject({state:'ready',coverage:'complete',items:[{id,eventType:'MANAGER_REVIEW',count:1}]});
 }finally{await f.db.dispose();}
},30000);
