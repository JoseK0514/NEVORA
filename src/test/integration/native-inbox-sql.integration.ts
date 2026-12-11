import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {afterEach,beforeEach,expect,it} from '@rstest/core';
import {createDisposableNotificationDatabase} from './local-postgres';
import {previewCommunicationAudience,executeCommunicationCommand} from '../../lib/communications/service.server';
import {businessTime} from '../../lib/business-time';
import {markManagementNotificationRead,openNotification,readPortalNotificationList} from '../../lib/data/portal-notification-list.server';
import {notificationPolicyFor} from '../../lib/notifications/policy';
import {nativeDestination,projectInbox} from '../../lib/native-api/notifications';
import type {CommunicationDraft} from '../../lib/communications/types';
import type {SessionMutationProof} from '../../lib/shift-changes/types';

// The native inbox (docs/native/notifications-inbox-contract.md) on real SQL with fictional people: an Employee can
// open their own item under the same checks as the web's open link. Fixtures follow
// phase-e-communication-notifications.integration.ts.
let db:Awaited<ReturnType<typeof createDisposableNotificationDatabase>>;
const owner:SessionMutationProof={employee:{id:'owner',firstName:'Fictional',lastName:'Owner',role:'OWNER',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
const employee:SessionMutationProof={employee:{id:'employee',firstName:'Fictional',lastName:'Self',role:'EMPLOYEE',primaryLocationId:'loc-1'},sessionTokenHash:'b'.repeat(64)};
const foreign:SessionMutationProof={employee:{id:'foreign',firstName:'Fictional',lastName:'Other',role:'EMPLOYEE',primaryLocationId:'loc-2'},sessionTokenHash:'c'.repeat(64)};
const draft:CommunicationDraft={type:'LOCATION_ANNOUNCEMENT',scope:{kind:'LOCATION',locationId:'loc-1'},title:'Fictional title',body:'Fictional body',acknowledgement:'NONE',expiresAt:null};
const q=(text:string,values:unknown[]=[])=>db.executor.query<Record<string,unknown>>({text,values});

/** A named zone whose current hour is midday, so quiet hours never hold the item back. */
function middayZone(){const now=new Date(),zone=Intl.supportedValuesOf('timeZone').find(value=>Number(businessTime(now,value).slice(0,2))===12);if(!zone)throw Error('No midday zone');notificationPolicyFor(zone);return zone;}

beforeEach(async()=>{
 db=await createDisposableNotificationDatabase();
 await q('UPDATE workspaces SET time_zone=$1 WHERE singleton=true',[middayZone()]);
 await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('owner','Fictional','Owner','QA-NO-PHONE','OWNER','loc-1'),('employee','Fictional','Self','QA-NO-PHONE','EMPLOYEE','loc-1'),('foreign','Fictional','Other','QA-NO-PHONE','EMPLOYEE','loc-2')");
 for(const p of [owner,employee,foreign])await q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[p.sessionTokenHash,p.employee.id]);
 for(const file of ['0031_native_payroll.sql','0032_company_access_invitations.sql'])await q(await readFile('db/migrations/'+file,'utf8'));
});
afterEach(async()=>{await db?.dispose();});

async function publish(){
 const preview=await previewCommunicationAudience(owner,draft,db.executor);if(preview.state!=='ready')throw Error('No preview');
 const result=await executeCommunicationCommand(owner,{kind:'PUBLISH',operationId:randomUUID(),authority:preview.authority,draft,audienceFingerprint:preview.fingerprint},db.executor);
 if(result.status!=='committed')throw Error('No publish');
 const [row]=await q('SELECT id FROM notifications WHERE source_id=$1',[result.id]);
 return {id:String(row.id),updateId:result.id};
}
const readAt=async(id:string)=>(await q('SELECT read_at::text AS read FROM notifications WHERE id=$1',[id]))[0]?.read??null;

it('an Employee opens their own item: it leads where the web link leads and, as on the web, writes nothing',async()=>{
 const {id,updateId}=await publish();
 const before=projectInbox(await readPortalNotificationList(employee,'test',db.executor));
 expect(before).toMatchObject({state:'ready',unread:1,items:[{id,type:'COMMUNICATION',read:false}]});
 expect(await openNotification(employee,id,'test',db.executor)).toBe('/app/updates/'+updateId);
 expect(await openNotification(employee,id,'test',db.executor)).toBe('/app/updates/'+updateId);
 // The read state belongs to the screen behind the item (a receipt for the version seen), not to opening it.
 expect(await readAt(id)).toBeNull();
 expect(projectInbox(await readPortalNotificationList(employee,'test',db.executor))).toMatchObject({state:'ready',unread:1,items:[{id,read:false}]});
 // Team updates aren't in the app yet: the person stays in the inbox.
 expect(nativeDestination('/app/updates/'+updateId,'EMPLOYEE')).toEqual({screen:'updates',id:updateId});
});

it('nobody else can open it, the web mark-read still refuses Employees, and an ended session or wrong environment changes nothing',async()=>{
 const {id}=await publish();
 expect(await openNotification(owner,id,'test',db.executor)).toBeNull();
 expect(await openNotification(foreign,id,'test',db.executor)).toBeNull();
 expect(await markManagementNotificationRead(employee,id,'test',db.executor)).toBe(false);
 expect(await openNotification(employee,id,'production',db.executor)).toBeNull();
 expect(await openNotification({...employee,sessionTokenHash:'f'.repeat(64)},id,'test',db.executor)).toBeNull();
 expect(await openNotification({...employee,employee:{...employee.employee,role:'LEAD'}},id,'test',db.executor)).toBeNull();
 expect(await readAt(id)).toBeNull();
 await q('DELETE FROM employee_sessions WHERE employee_id=$1',[employee.employee.id]);
 expect(await openNotification(employee,id,'test',db.executor)).toBeNull();
 expect(await readAt(id)).toBeNull();
});

it('an item whose source is no longer visible is gone, and stays unread',async()=>{
 const {id}=await publish();
 await q("UPDATE employees SET primary_location_id='loc-2' WHERE id='employee'");
 expect(await openNotification(employee,id,'test',db.executor)).toBeNull();
 expect(await readAt(id)).toBeNull();
});
