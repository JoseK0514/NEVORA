import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import type {SessionMutationProof} from '../shift-changes/types';
import type {CalendarClientState} from './client';
import type {CalendarCommand} from './types';

const session=rs.hoisted(()=>({read:rs.fn()}));
rs.mock('server-only',()=>({}));
rs.mock('../auth/session',()=>({
 readSessionMutationProof:session.read,
 requireSessionMutationProof:async()=>{const proof=await session.read();if(!proof)throw Error('NEXT_REDIRECT');return proof;},
}));
rs.mock('./service.server',()=>({calendarAuthority:()=> 'fixture-authority',getEmployeeCalendarSubscription:rs.fn(),manageEmployeeCalendarSubscription:rs.fn(),revokeEmployeeCalendarSubscription:rs.fn(),validCalendarCommand:()=>true}));
import {employeeCalendarHandler,managerCalendarRevokeHandler} from './http.server';
import {getEmployeeCalendarSubscription,manageEmployeeCalendarSubscription} from './service.server';
import {createCalendarClient} from './client';

const proof:SessionMutationProof={employee:{id:'fictional-self',firstName:'Fictional',lastName:'Self',role:'EMPLOYEE',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
const request=(method='GET',body?:unknown)=>new Request('https://fixture.invalid/api/employee/calendar-subscriptions',{method,headers:{'X-Nevora-Calendar':'1','X-Nevora-Calendar-Authority':'fixture-authority',Origin:'https://fixture.invalid',Host:'fixture.invalid','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
beforeEach(()=>{rs.clearAllMocks();session.read.mockResolvedValue(proof);rs.stubEnv('NEVORA_WORKSPACE_MODE','single_company');rs.stubEnv('FUEL_PORTAL_ORIGIN','https://fixture.invalid');});
afterEach(()=>{rs.unstubAllEnvs();rs.unstubAllGlobals();rs.useRealTimers();});

it('retains401 for a genuinely missing session',async()=>{
 session.read.mockResolvedValue(null);const response=await employeeCalendarHandler(request());expect(response.status).toBe(401);expect(await response.json()).toEqual({state:'unauthorized'});
});
it('retains403 for a real role mismatch',async()=>{
 session.read.mockResolvedValue({...proof,employee:{...proof.employee,role:'MANAGER'}});expect((await employeeCalendarHandler(request())).status).toBe(403);
});
it('returns503 for a database failure while reading the session instead of denying authentication',async()=>{
 session.read.mockRejectedValue(Object.assign(Error('private database detail'),{code:'08006'}));const response=await employeeCalendarHandler(request());expect(response.status).toBe(503);expect(await response.json()).toEqual({state:'unavailable',reason:'read_failed'});
});
it('returns503 for an unexpected calendar reader failure under a valid session',async()=>{
 rs.mocked(getEmployeeCalendarSubscription).mockRejectedValue(Object.assign(Error('private query detail'),{code:'57014'}));const response=await employeeCalendarHandler(request());expect(response.status).toBe(503);expect(await response.text()).not.toContain('private');
});
it('manager revocation reports a session-store outage as503 rather than an access denial',async()=>{
 session.read.mockRejectedValue(Error('private storage detail'));const response=await managerCalendarRevokeHandler(request('POST',{kind:'REVOKE'}),'fictional-target');expect(response.status).toBe(503);expect(await response.json()).toEqual({status:'unavailable',reason:'source_unavailable'});
});
it('write exceptions return a valid retryable receipt rather than401',async()=>{
 rs.mocked(manageEmployeeCalendarSubscription).mockRejectedValue(Error('private acknowledgement detail'));const response=await employeeCalendarHandler(request('POST',{kind:'ISSUE'}));expect(response.status).toBe(503);expect(await response.json()).toEqual({status:'unavailable',reason:'source_unavailable'});
});
it('the real calendar client automatically recovers after a session-store outage',async()=>{
 rs.useFakeTimers();session.read.mockRejectedValueOnce(Error('temporary storage outage')).mockResolvedValue(proof);
 rs.mocked(getEmployeeCalendarSubscription).mockImplementation(async()=>({state:'none',id:null,generation:null,issuedAt:null,allowedLocationIds:[],authority:'fixture-authority',observedAt:new Date().toISOString(),validForMs:45000,canIssue:true}));
 let calls=0;const states:CalendarClientState[]=[];
 rs.stubGlobal('fetch',async()=>{calls++;return employeeCalendarHandler(request());});
 const client=createCalendarClient('fixture-authority',state=>states.push(state));
 try{client.start();await rs.advanceTimersByTimeAsync(0);expect(states.at(-1)?.status?.state).toBe('unavailable');await rs.advanceTimersByTimeAsync(30001);expect(calls).toBe(2);expect(states.at(-1)?.status?.state).toBe('none');}finally{client.stop();}
});
it('a write outage retains the same operation for an explicit retry',async()=>{
 rs.useFakeTimers();rs.stubGlobal('location',{origin:'https://fixture.invalid'});
 rs.mocked(getEmployeeCalendarSubscription).mockImplementation(async()=>({state:'none',id:null,generation:null,issuedAt:null,allowedLocationIds:[],authority:'fixture-authority',observedAt:new Date().toISOString(),validForMs:45000,canIssue:true}));
 const commands:CalendarCommand[]=[],states:CalendarClientState[]=[];
 rs.mocked(manageEmployeeCalendarSubscription).mockImplementation(async(_proof,command)=>{
  commands.push(command);if(commands.length===1)throw Error('temporary acknowledgement outage');
  return {status:'active_url_unavailable',operationId:command.operationId,id:'11111111-1111-4111-8111-111111111111',generation:'22222222-2222-4222-8222-222222222222'};
 });
 rs.stubGlobal('fetch',async(_url:unknown,init?:RequestInit)=>employeeCalendarHandler(request(init?.method??'GET',init?.body?JSON.parse(String(init.body)):undefined)));
 const client=createCalendarClient('fixture-authority',state=>states.push(state));
 try{
  client.start();await rs.advanceTimersByTimeAsync(0);client.command('ISSUE');await rs.advanceTimersByTimeAsync(0);
  expect(states.at(-1)?.pendingKind).toBe('ISSUE');expect(states.at(-1)?.notice).toContain('result is unknown');expect(commands).toHaveLength(1);
  client.retry();await rs.advanceTimersByTimeAsync(0);expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);expect(states.at(-1)?.pendingKind).toBeNull();
 }finally{client.stop();}
});

it.each(['before-write-reply', 'before-status-reply', 'after-reveal', 'after-copy'] as const)(
 'keeps calendar settings available when focus moves and conceals the one-time link %s',
 async when => {
  rs.useFakeTimers();
  const origin = 'https://fixture.invalid';
  rs.stubGlobal('location', {origin});
  const id = '11111111-1111-4111-8111-111111111111';
  const generation = '22222222-2222-4222-8222-222222222222';
  const url = origin + '/api/calendar/' + 'A'.repeat(43) + '/schedule.ics';
  const held = Promise.withResolvers<void>();
  const states: CalendarClientState[] = [];
  let writes = 0;
  rs.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
   if (init.method === 'POST') {
    writes++;
    if (when === 'before-write-reply') await held.promise;
    return Response.json({status:'created', operationId:JSON.parse(String(init.body)).operationId, id, generation, url});
   }
   if (writes && when === 'before-status-reply') await held.promise;
   const at = new Date().toISOString();
   return Response.json({state:writes ? 'active' : 'none', id:writes ? id : null, generation:writes ? generation : null,
    issuedAt:writes ? at : null, allowedLocationIds:[], authority:'fixture-authority', observedAt:at, validForMs:45000, canIssue:true});
  });
  const client = createCalendarClient('fixture-authority', state => states.push(state));
  try {
   client.start();
   await rs.advanceTimersByTimeAsync(0);
   client.command('ISSUE');
   await rs.advanceTimersByTimeAsync(0);
   expect(states.at(-1)?.url).toBe(when.startsWith('after-') ? url : null);
   if (when === 'after-copy') {
    rs.stubGlobal('navigator', {clipboard:{writeText:async () => {}}});
    await client.copy();
    expect(states.at(-1)?.notice).toBe('Link copied.');
   }
   const countBeforeBlur = states.length;
   client.concealLink();
   held.resolve();
   await rs.advanceTimersByTimeAsync(0);
   expect(states.slice(countBeforeBlur).every(state => state.url === null && !state.paused)).toBe(true);
   expect(states.at(-1)?.status?.state).toBe('active');
   // One plain sentence whether or not the link was copied.
   expect(states.at(-1)?.notice).toBe('For your privacy the link is hidden now. Get a new link if you didn’t copy it.');
   expect(writes).toBe(1);
  } finally { held.resolve(); client.stop(); }
 });

/** A fictional subscription served by a stubbed fetch: `none` until the first write, then the link it created. */
function fictionalCalendar(origin = 'https://fixture.invalid') {
 const link = {id:'11111111-1111-4111-8111-111111111111', generation:'22222222-2222-4222-8222-222222222222', url:origin + '/api/calendar/' + 'B'.repeat(42) + 'A' + '/schedule.ics'};
 const server = {writes:0, reads:0, generation:link.generation, holdWrite:null as Promise<void> | null};
 rs.stubGlobal('location', {origin});
 rs.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
  if (init.method === 'POST') {
   server.writes++;
   if (server.holdWrite) await server.holdWrite;
   return Response.json({status:'created', operationId:JSON.parse(String(init.body)).operationId, id:link.id, generation:link.generation, url:link.url});
  }
  server.reads++;
  const at = new Date().toISOString();
  return Response.json({state:server.writes ? 'active' : 'none', id:server.writes ? link.id : null, generation:server.writes ? server.generation : null,
   issuedAt:server.writes ? at : null, allowedLocationIds:[], authority:'fixture-authority', observedAt:at, validForMs:45000, canIssue:true});
 });
 return {link, server};
}

it('the 30-second check keeps the last status on screen: only the first read shows Checking', async () => {
 rs.useFakeTimers();
 const {server} = fictionalCalendar();
 const states: CalendarClientState[] = [];
 const client = createCalendarClient('fixture-authority', state => states.push(state));
 try {
  client.start();
  await rs.advanceTimersByTimeAsync(0);
  expect(states.at(-1)?.status?.state).toBe('none');
  const settled = states.length;
  await rs.advanceTimersByTimeAsync(30001);
  await rs.advanceTimersByTimeAsync(30001);
  expect(server.reads).toBe(3);
  // No state after the first answer drops the status (that is what drew "Checking your calendar link…").
  expect(states.slice(settled).every(state => state.status?.state === 'none')).toBe(true);
 } finally { client.stop(); }
});

it('the 30-second check keeps a just-created link on screen while the person stays, and Copy still works', async () => {
 rs.useFakeTimers();
 const {link, server} = fictionalCalendar();
 const states: CalendarClientState[] = [];
 const client = createCalendarClient('fixture-authority', state => states.push(state));
 try {
  client.start();
  await rs.advanceTimersByTimeAsync(0);
  client.command('ISSUE');
  await rs.advanceTimersByTimeAsync(0);
  expect(states.at(-1)?.url).toBe(link.url);
  expect(states.at(-1)?.notice).toBe('Link created.');
  const shown = states.length;
  await rs.advanceTimersByTimeAsync(30001);
  await rs.advanceTimersByTimeAsync(30001);
  expect(server.reads).toBe(4);
  expect(states.slice(shown).every(state => state.url === link.url && state.status?.state === 'active' && !state.busy)).toBe(true);
  rs.stubGlobal('navigator', {clipboard:{writeText:async () => {}}});
  await client.copy();
  expect(states.at(-1)?.notice).toBe('Link copied.');
  expect(states.at(-1)?.url).toBe(link.url);
 } finally { client.stop(); }
});

it('a link changed somewhere else leaves the screen on the next check, with one message', async () => {
 rs.useFakeTimers();
 const {server} = fictionalCalendar();
 const states: CalendarClientState[] = [];
 const client = createCalendarClient('fixture-authority', state => states.push(state));
 try {
  client.start();
  await rs.advanceTimersByTimeAsync(0);
  client.command('ISSUE');
  await rs.advanceTimersByTimeAsync(0);
  expect(states.at(-1)?.url).not.toBeNull();
  server.generation = '33333333-3333-4333-8333-333333333333';
  await rs.advanceTimersByTimeAsync(30001);
  expect(states.at(-1)?.url).toBeNull();
  expect(states.at(-1)?.status?.state).toBe('active');
  expect(states.at(-1)?.notice).toBe('The link or your access changed. Review the current status before continuing.');
 } finally { client.stop(); }
});

it('keeps the last status while a command runs and holds it busy until its read finishes', async () => {
 rs.useFakeTimers();
 const {server} = fictionalCalendar();
 const held = Promise.withResolvers<void>();
 server.holdWrite = held.promise;
 const states: CalendarClientState[] = [];
 const client = createCalendarClient('fixture-authority', state => states.push(state));
 try {
  client.start();
  await rs.advanceTimersByTimeAsync(0);
  const before = states.length;
  client.command('ISSUE');
  await rs.advanceTimersByTimeAsync(0);
  expect(states.at(-1)?.busy).toBe(true);
  // A second press while busy sends nothing.
  client.command('ISSUE');
  held.resolve();
  await rs.advanceTimersByTimeAsync(0);
  expect(server.writes).toBe(1);
  const during = states.slice(before, states.findIndex((state, index) => index >= before && !state.busy));
  expect(during.length).toBeGreaterThan(0);
  expect(during.every(state => state.status !== null)).toBe(true);
  expect(states.at(-1)?.busy).toBe(false);
  expect(states.at(-1)?.status?.state).toBe('active');
 } finally { held.resolve(); client.stop(); }
});
