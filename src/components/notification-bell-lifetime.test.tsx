import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
const host=rs.hoisted(()=>({effect:undefined as undefined|(()=>void|(()=>void)),changed:rs.fn()}));
// The bell's words follow the person's language; this harness runs the component outside React, so it is English here.
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=>'en'}));
rs.mock('react',()=>({...rstestOriginal0,
 useState:(initial:unknown)=>[initial,host.changed],useRef:(initial:unknown)=>({current:initial}),
 useEffect:(effect:()=>void|(()=>void))=>{host.effect=effect;},
}));
rs.mock('next/navigation',()=>({usePathname:()=>'/app'}));
import {useNotificationsSnapshot} from './notification-bell';
let cleanup:void|(()=>void);
let pending:{signal:AbortSignal;resolve:(response:Response)=>void}[];
const flush=()=>rs.advanceTimersByTimeAsync(0);
function BellHarness(){useNotificationsSnapshot('a'.repeat(64));return null;}
async function mount(){BellHarness();cleanup=host.effect?.();await flush();}
async function ready(index:number){pending[index].resolve(Response.json({state:'ready',kind:'notifications',observedAt:new Date().toISOString(),validForMs:45000,coverage:'complete',items:[]}));await flush();}
beforeEach(()=>{
 pending=[];host.effect=undefined;host.changed.mockClear();
 rs.useFakeTimers({toFake:['setTimeout','clearTimeout','Date','performance']});
 rs.stubGlobal('window',new EventTarget());rs.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));rs.stubGlobal('navigator',{onLine:true});
 rs.stubGlobal('fetch',(_path:string,init?:RequestInit)=>new Promise<Response>(resolve=>{if(!init?.signal)throw Error('Expected fenced notification read');pending.push({signal:init.signal,resolve});}));
});
afterEach(()=>{cleanup?.();cleanup=undefined;rs.unstubAllGlobals();rs.useRealTimers();});

it('stops private notification reads when a confirmed deletion ends this session',async()=>{
 await mount();
 expect(pending).toHaveLength(1);
 window.dispatchEvent(new Event('nevora:session-ended'));
 expect(pending[0].signal.aborted).toBe(true);
 for(const event of ['blur','focus','pageshow','online','nevora:notifications-changed'])window.dispatchEvent(new Event(event));
 await rs.advanceTimersByTimeAsync(60000);
 expect(pending).toHaveLength(1);
});
it('duplicate foreground focus/pageshow/visibility events do not abort or restart a current notification read',async()=>{
 await mount();expect(pending).toHaveLength(1);
 window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pageshow'));document.dispatchEvent(new Event('visibilitychange'));await flush();
 expect(pending).toHaveLength(1);expect(pending[0].signal.aborted).toBe(false);
 await ready(0);expect(host.changed.mock.lastCall?.[0]).toMatchObject({paused:false,refreshing:false,snapshot:{state:'ready'}});
});
it('focus loss within a visible page retains the current snapshot and does not refetch on return',async()=>{
 await mount();await ready(0);const publications=host.changed.mock.calls.length;
 window.dispatchEvent(new Event('blur'));
 window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pageshow'));await flush();
 expect(pending).toHaveLength(1);expect(host.changed).toHaveBeenCalledTimes(publications);
 expect(host.changed.mock.lastCall?.[0]).toMatchObject({paused:false,refreshing:false,snapshot:{state:'ready'}});
});
it('an explicit notification change still refreshes and cannot publish the superseded response',async()=>{
 await mount();window.dispatchEvent(new Event('nevora:notifications-changed'));await flush();
 expect(pending).toHaveLength(2);expect(pending[0].signal.aborted).toBe(true);
 await ready(0);expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:null});
 await ready(1);expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:{state:'ready'}});
});
it('unmount aborts the protected read and ignores its late response',async()=>{
 await mount();cleanup?.();expect(pending[0].signal.aborted).toBe(true);
 const publications=host.changed.mock.calls.length;await ready(0);expect(host.changed).toHaveBeenCalledTimes(publications);
});
it.each(['offline','pagehide','hidden'])('%s still clears private counts and requires a current read on return',async event=>{
 await mount();await ready(0);
 if(event==='offline')Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
 if(event==='hidden'){Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));}
 else window.dispatchEvent(new Event(event));
 expect(host.changed.mock.lastCall?.[0]).toEqual({paused:true,refreshing:false,snapshot:null});
 Object.defineProperty(navigator,'onLine',{configurable:true,value:true});Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
 window.dispatchEvent(new Event('pageshow'));await flush();expect(pending).toHaveLength(2);
 expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:null,refreshing:true});await ready(1);
 expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:{state:'ready'}});
});
it('expiry removes a snapshot while its renewal is still pending',async()=>{
 await mount();await ready(0);
 await rs.advanceTimersByTimeAsync(45000);
 expect(host.changed.mock.lastCall?.[0].snapshot?.state).not.toBe('ready');
});
it('a denied scope never exposes items or keeps polling',async()=>{
 await mount();pending[0].resolve(new Response(null,{status:403}));await flush();
 expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:{state:'unavailable',reason:'access_denied'}});
 await rs.advanceTimersByTimeAsync(60000);expect(pending).toHaveLength(1);
});

it('records a signed-out 401 distinctly and stops polling like a denied read',async()=>{
 await mount();pending[0].resolve(new Response(null,{status:401}));await flush();
 expect(host.changed.mock.lastCall?.[0]).toMatchObject({snapshot:{state:'unavailable',reason:'access_denied',ended:true}});
 await rs.advanceTimersByTimeAsync(60000);expect(pending).toHaveLength(1);
});
