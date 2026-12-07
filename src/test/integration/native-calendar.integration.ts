import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('next/headers',()=>({cookies:async()=>({set:rs.fn()})}));
rs.mock('../../lib/data/notification-transactions',()=>({...rs.requireActual<typeof import('../../lib/data/notification-transactions')>('../../lib/data/notification-transactions'),neonNotificationExecutor:()=>f.db.executor}));
import {manageNativeCalendar,readNativeCalendar} from '../../lib/native-api/calendar.server';
import {readCalendarFeed} from '../../lib/calendar/service.server';

// The iPhone app's private calendar link (Phase 2, Dec 7, 2026) over the web's calendar service, end to end on an owned,
// disposable PostgreSQL with fictional people. Nothing leaves this machine.
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const avery:SessionMutationProof={employee:{id:'c34-a',role:'EMPLOYEE',firstName:'Avery',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'b'.repeat(64)};
const blake:SessionMutationProof={employee:{id:'c34-b',role:'EMPLOYEE',firstName:'Blake',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'d'.repeat(64)};
const op=()=>crypto.randomUUID();
type Status={state:string;link:'on'|'off'|'none';generation:string|null;issuedAt:string|null;canIssue:boolean};

beforeEach(async()=>{
 f=await createPunchFixture({breaks:true,companyAccess:true});
 await f.q(`INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',now()+interval '1 day'),(repeat('d',64),'c34-b',now()+interval '1 day')`);
});
afterEach(async()=>{await f?.db.dispose();});

async function status(who=avery):Promise<Status>{
 const r=await readNativeCalendar(who,f.db.executor);
 expect(r.status).toBe(200);
 return r.body as Status;
}
const token=(path:unknown)=>{expect(typeof path).toBe('string');return String(path).split('/')[3];};

it('creates a link shown once, reads only the person’s own feed, and a retry never shows it again', async()=>{
 const before=await status();
 expect(before).toEqual({state:'ready',link:'none',generation:null,issuedAt:null,canIssue:true});
 const operationId=op();
 const created=await manageNativeCalendar(avery,{kind:'issue',operationId,expectedGeneration:null},f.db.executor);
 expect(created).toMatchObject({status:200,body:{state:'created'}});
 expect(String(created.body.path)).toMatch(/^\/api\/calendar\/[A-Za-z0-9_.-]+\/schedule\.ics$/);
 const on=await status();
 expect(on).toMatchObject({link:'on',generation:created.body.generation});
 // Only a digest is stored: the link can't be read back from the database.
 const stored=JSON.stringify(await f.q('SELECT * FROM calendar_subscriptions'))+JSON.stringify(await f.q('SELECT * FROM calendar_operations'));
 expect(stored).not.toContain(token(created.body.path));
 // The reply was lost and the app sends the same operation again: it went through, and the link isn't shown again.
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId,expectedGeneration:null},f.db.executor))
  .toEqual({status:200,body:{state:'shown_before',generation:created.body.generation}});
 // The feed answers for this link, and it holds only Avery's own shifts.
 const feed=await readCalendarFeed(token(created.body.path),f.db.executor);
 expect(feed.state).toBe('ready');
 // Blake has no link and can't see or change Avery's.
 expect(await status(blake)).toMatchObject({link:'none',generation:null});
 expect(await manageNativeCalendar(blake,{kind:'revoke',operationId:op(),expectedGeneration:on.generation},f.db.executor))
  .toEqual({status:409,body:{state:'changed'}});
 expect((await status()).link).toBe('on');
});

it('a new link stops the old one at once, and turning it off stops the feed', async()=>{
 const first=await manageNativeCalendar(avery,{kind:'issue',operationId:op(),expectedGeneration:null},f.db.executor);
 // A second create while one is on is refused: Get a new link replaces it instead.
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId:op(),expectedGeneration:String(first.body.generation)},f.db.executor))
  .toEqual({status:409,body:{state:'changed'}});
 const rotated=await manageNativeCalendar(avery,{kind:'rotate',operationId:op(),expectedGeneration:String(first.body.generation)},f.db.executor);
 expect(rotated).toMatchObject({status:200,body:{state:'created'}});
 expect(rotated.body.path).not.toBe(first.body.path);
 expect((await readCalendarFeed(token(first.body.path),f.db.executor)).state).toBe('unauthorized');
 expect((await readCalendarFeed(token(rotated.body.path),f.db.executor)).state).toBe('ready');
 // Acting on what the app last saw: a change made elsewhere in between is never overwritten.
 expect(await manageNativeCalendar(avery,{kind:'revoke',operationId:op(),expectedGeneration:String(first.body.generation)},f.db.executor))
  .toEqual({status:409,body:{state:'changed'}});
 const off=await manageNativeCalendar(avery,{kind:'revoke',operationId:op(),expectedGeneration:String(rotated.body.generation)},f.db.executor);
 expect(off).toEqual({status:200,body:{state:'off',generation:rotated.body.generation}});
 expect(await status()).toMatchObject({link:'off',generation:rotated.body.generation});
 expect((await readCalendarFeed(token(rotated.body.path),f.db.executor)).state).toBe('unauthorized');
 // A link can be created again after it was turned off.
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId:op(),expectedGeneration:String(rotated.body.generation)},f.db.executor))
  .toMatchObject({status:200,body:{state:'created'}});
});

it('refuses a malformed command and a person with no work location', async()=>{
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId:'nope',expectedGeneration:null},f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId:op(),expectedGeneration:null,employeeId:'c34-b'},f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
 // Every work location closed: the app can't offer a link, and a create is refused with the reason.
 await f.q("UPDATE locations SET active=false");
 expect(await status()).toMatchObject({link:'none',canIssue:false});
 expect(await manageNativeCalendar(avery,{kind:'issue',operationId:op(),expectedGeneration:null},f.db.executor)).toEqual({status:422,body:{state:'no_locations'}});
 await f.q("UPDATE locations SET active=true");
 expect((await status()).canIssue).toBe(true);
});
