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

it.each(['before-write-reply', 'before-status-reply', 'after-reveal', 'after-copy', 'poll-before-copy', 'poll-after-copy'] as const)(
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
   expect(states.at(-1)?.url).toBe(when.startsWith('after-') || when.startsWith('poll-') ? url : null);
   if (when === 'after-copy' || when === 'poll-after-copy') {
    rs.stubGlobal('navigator', {clipboard:{writeText:async () => {}}});
    await client.copy();
    expect(states.at(-1)?.notice).toBe('Link copied.');
   }
   const countBeforeBlur = states.length;
   if (when.startsWith('poll-')) await rs.advanceTimersByTimeAsync(30001);
   else client.concealLink();
   held.resolve();
   await rs.advanceTimersByTimeAsync(0);
   expect(states.slice(countBeforeBlur).every(state => state.url === null && !state.paused)).toBe(true);
   expect(states.at(-1)?.status?.state).toBe('active');
   expect(states.at(-1)?.notice).toContain(when.endsWith('after-copy') ? 'Link copied.' : 'Get a new link');
   expect(writes).toBe(1);
  } finally { held.resolve(); client.stop(); }
 });
