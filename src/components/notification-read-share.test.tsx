import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import type {PrivatePanelState} from '../lib/private-snapshot-client';

// Review Dec 2, 2026 (finding 21): one notifications read serves the Notifications page and the header bell.
// A small hook host runs each hook's real effect, controller and fetch over fake timers (no DOM, fictional data).
type Hook='page'|'bell';
const host=rs.hoisted(()=>({current:'page' as 'page'|'bell',effects:{} as Record<string,()=>void|(()=>void)>,states:{page:[],bell:[]} as Record<'page'|'bell',PrivatePanelState<{state:string}>[]>,stateCalls:0}));
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=>'en'}));
rs.mock('next/navigation',()=>({usePathname:()=>'/app/notifications'}));
rs.mock('react',()=>({...rstestOriginal0,
 useRef:(initial:unknown)=>({current:initial}),
 useEffect:(effect:()=>void|(()=>void))=>{host.effects[host.current]=effect;},
 // The first useState of each hook is its read state; the bell's second (session ended) is ignored here.
 useState:(initial:unknown)=>{const owner=host.current,first=host.stateCalls++===0;return [initial,(next:PrivatePanelState<{state:string}>)=>{if(first)host.states[owner].push(next);}];},
}));
import {useNotificationsSnapshot} from './notification-bell';
import {useEmployeeAccountRead} from './employee-account-panel';
import {markNotificationRead} from '../lib/notification-read-client';

const AUTHORITY='a'.repeat(64);
const VALID_MS=15000; // the Owner and Manager freshness limit (unchanged)
let reads:number,unread:boolean,cleanups:Partial<Record<Hook,()=>void>>;
const flush=()=>rs.advanceTimersByTimeAsync(0);
const list=()=>({state:'ready',kind:'notifications',observedAt:new Date().toISOString(),validForMs:VALID_MS,coverage:'complete',items:[{id:'n1',label:'Time off request',at:new Date().toISOString(),href:'/app/notifications/open?notificationId=n1',reviewState:unread?'unread':'read',actionState:'none'}]});
const last=(hook:Hook)=>host.states[hook].at(-1) as PrivatePanelState<{state:string;items?:{reviewState:string}[]}>|undefined;
const unreadIn=(hook:Hook)=>{const state=last(hook);return state&&!state.paused&&state.snapshot?.state==='ready'?state.snapshot.items!.filter(item=>item.reviewState==='unread').length:undefined;};
function PageHarness(){useEmployeeAccountRead('notifications',AUTHORITY,'/api/notifications');return null;}
function BellHarness(){useNotificationsSnapshot(AUTHORITY);return null;}
function mount(hook:Hook){
 host.current=hook;host.stateCalls=0;
 if(hook==='page')PageHarness();else BellHarness();
 const cleanup=host.effects[hook]!();if(cleanup)cleanups[hook]=cleanup;
}
function unmount(hook:Hook){cleanups[hook]?.();delete cleanups[hook];}

beforeEach(()=>{
 reads=0;unread=true;cleanups={};host.effects={};host.states={page:[],bell:[]};
 rs.useFakeTimers({toFake:['setTimeout','clearTimeout','Date','performance']});
 rs.stubGlobal('window',new EventTarget());rs.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible',hasFocus:()=>true}));rs.stubGlobal('navigator',{onLine:true});
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  if(path==='/api/notifications/read'){unread=false;return new Response(null,{status:204});}
  if(path!=='/api/notifications'||!init?.signal)throw Error('Unexpected request');
  reads++;return Response.json(list());
 });
});
afterEach(()=>{unmount('bell');unmount('page');rs.unstubAllGlobals();rs.useRealTimers();});

it('the bell alone and the page alone each keep polling the list (the baseline)',async()=>{
 mount('bell');await flush();await rs.advanceTimersByTimeAsync(60000);
 const bellAlone=reads;unmount('bell');reads=0;
 mount('page');await flush();await rs.advanceTimersByTimeAsync(60000);
 expect(bellAlone).toBeGreaterThanOrEqual(5);expect(reads).toBeGreaterThanOrEqual(6);
});

it.each([['page','bell'],['bell','page']] as const)('with both mounted (%s first), one poller serves both: the page cadence, no second read',async(first,second)=>{
 mount(first);mount(second);await flush();
 expect(reads).toBe(1);
 await rs.advanceTimersByTimeAsync(60000);
 // Page alone renews 6 seconds before the 15-second limit: one read at 0 s, then about every 9 s.
 expect(reads).toBe(7);
 expect(unreadIn('page')).toBe(1);expect(unreadIn('bell')).toBe(1);
});

it('unmounting the page keeps the bell polling on its own; unmounting the bell keeps the page polling',async()=>{
 mount('page');mount('bell');await flush();await rs.advanceTimersByTimeAsync(20000);
 unmount('page');const atLeave=reads;await flush();
 expect(reads).toBe(atLeave+1);expect(unreadIn('bell')).toBe(1);
 await rs.advanceTimersByTimeAsync(30000);expect(reads).toBeGreaterThanOrEqual(atLeave+3);expect(unreadIn('bell')).toBe(1);

 unmount('bell');reads=0;host.states={page:[],bell:[]};
 mount('bell');mount('page');await flush();await rs.advanceTimersByTimeAsync(10000);
 unmount('bell');const before=reads;
 await rs.advanceTimersByTimeAsync(30000);expect(reads).toBeGreaterThanOrEqual(before+3);expect(unreadIn('page')).toBe(1);
});

it('marking a notice read updates both the page and the bell from the page read',async()=>{
 mount('page');mount('bell');await flush();
 expect(unreadIn('page')).toBe(1);expect(unreadIn('bell')).toBe(1);
 const before=reads;
 await markNotificationRead(AUTHORITY,'n1');await flush();
 expect(reads).toBe(before+1);
 expect(unreadIn('page')).toBe(0);expect(unreadIn('bell')).toBe(0);
});

it('the bell still pauses offline while the page holds its list read-only, and both read again online',async()=>{
 mount('page');mount('bell');await flush();
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'));await flush();
 expect(unreadIn('page')).toBe(1);
 expect(last('bell')).toEqual({snapshot:null,paused:true,refreshing:false});
 const before=reads;
 Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'));await flush();
 expect(reads).toBe(before+1);expect(unreadIn('page')).toBe(1);expect(unreadIn('bell')).toBe(1);
});

it('a hidden page clears both and makes no reads until it is visible again',async()=>{
 mount('page');mount('bell');await flush();
 Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));await flush();
 expect(last('page')?.snapshot).toBeNull();expect(last('bell')?.snapshot).toBeNull();
 const before=reads;await rs.advanceTimersByTimeAsync(60000);expect(reads).toBe(before);
 Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));await flush();
 expect(reads).toBe(before+1);expect(unreadIn('bell')).toBe(1);
});

it('opening the page from another page keeps the bell count until the page has its list',async()=>{
 mount('bell');await flush();expect(unreadIn('bell')).toBe(1);
 const before=reads;mount('page');
 expect(unreadIn('bell')).toBe(1);
 await flush();
 expect(unreadIn('page')).toBe(1);expect(unreadIn('bell')).toBe(1);
 await rs.advanceTimersByTimeAsync(60000);
 // From here the page's read alone: 1 on arrival, then about every 9 s.
 expect(reads-before).toBe(7);
});

it('a signed-out 401 from the page read still shows the bell an ended session',async()=>{
 mount('page');mount('bell');await flush();
 rs.stubGlobal('fetch',async()=>new Response(null,{status:401}));
 await rs.advanceTimersByTimeAsync(10000);
 expect(last('page')?.snapshot).toEqual({state:'unavailable',reason:'access_denied'});
 expect(last('bell')?.snapshot).toEqual({state:'unavailable',reason:'access_denied',ended:true});
});
