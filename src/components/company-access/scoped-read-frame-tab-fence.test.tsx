import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';

// Inspection Oct 24: every frame instance fenced its own access (an authority read after mount, then a second page
// render newer than it), so each tab tap cost two extra round trips. The fence is now kept once per tab. These tests
// pin the security rule: a later frame skips the extra work only if nothing retired since the tab's cutoff, the page
// was rendered after that cutoff, and its authority matches the fence. Otherwise it fences again, as before.
const fixture=rs.hoisted(()=>({
 states:[] as unknown[],effects:[] as (()=>void|(()=>void))[],
 start:rs.fn(),pause:rs.fn(),stop:rs.fn(),
 changed:null as null|((state:unknown)=>void),
 settled:null as null|(()=>void),
 router:{refresh:rs.fn(),replace:rs.fn()},
}));
rs.mock('react', ()=>({
 ...rstestOriginal0,
 useState:(initial:unknown)=>{
  const index=fixture.states.length;fixture.states.push(initial);
  return [initial,(value:unknown)=>{fixture.states[index]=typeof value==='function'?value(fixture.states[index]):value;}];
 },
 useRef:(current:unknown)=>({current}),
 useEffect:(effect:()=>void|(()=>void))=>{fixture.effects.push(effect);},
}));
rs.mock('next/navigation',()=>({useRouter:()=>fixture.router}));
const navigation={
 pending:()=>false,
 subscribe:(settled:()=>void)=>{fixture.settled=settled;return ()=>{if(fixture.settled===settled)fixture.settled=null;};},
};
rs.mock('../app-navigation',()=>({useAppNavigation:()=>navigation}));
rs.mock('@/lib/private-snapshot-client',()=>({
 createPrivateSnapshotController:(changed:(state:unknown)=>void)=>{fixture.changed=changed;return {start:fixture.start,pause:fixture.pause,stop:fixture.stop};},
}));

import {ScopedReadFrame,resetScopedReadTab} from './scoped-read-frame';

const at=(seconds:number)=>new Date(Date.UTC(2026,9,24,12,0,seconds)).toISOString();
const disposers:(()=>void)[]=[];
async function mount(observation:{authority:string;observedAt:string;validForMs:number},settleDuringCommit=false){
 fixture.states=[];fixture.effects=[];
 ScopedReadFrame({observation,children:'Fictional schedule'});
 const dispose=fixture.effects[0]();if(typeof dispose==='function')disposers.push(dispose);
 if(settleDuringCommit)fixture.settled?.();
 await Promise.resolve();
}
/** The first frame fences: its controller reports a fresh authority read observed at `seconds`. */
async function fenceAt(seconds:number,authority='fictional-authority-A'){
 await mount({authority,observedAt:at(seconds-2),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
 fixture.changed!({snapshot:{state:'ready',authority,observedAt:at(seconds),validForMs:15000,requestStartedAt:performance.now()},refreshing:false,paused:false});
 rs.clearAllMocks();
}
beforeEach(()=>{
 resetScopedReadTab();rs.clearAllMocks();
 rs.stubGlobal('window',new EventTarget());
 rs.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible',hasFocus:()=>true}));
 rs.stubGlobal('navigator',{onLine:true});
});
afterEach(()=>{while(disposers.length)disposers.pop()!();rs.unstubAllGlobals();});

it('a later page rendered after the tab cutoff, same authority, opens without a second check or render',async()=>{
 await fenceAt(10);
 Object.assign(document,{hasFocus:()=>false});
 window.dispatchEvent(new Event('blur'));
 await mount({authority:'fictional-authority-A',observedAt:at(12),validForMs:15000});
 expect(fixture.start).not.toHaveBeenCalled();
 expect(fixture.router.refresh).not.toHaveBeenCalled();
 expect(fixture.router.replace).not.toHaveBeenCalled();
 expect(fixture.states[1]).toEqual({required:false,view:null});
});

it('committing a later page can adopt an eligible tab fence before checking again',async()=>{
 await fenceAt(10);
 await mount({authority:'fictional-authority-A',observedAt:at(12),validForMs:15000},true);
 expect(fixture.start).not.toHaveBeenCalled();
 expect(fixture.router.refresh).not.toHaveBeenCalled();
 expect(fixture.states[1]).toEqual({required:false,view:null});
});

it('committing a page with a different authority starts only one check and keeps the barrier',async()=>{
 await fenceAt(10);
 await mount({authority:'fictional-authority-B',observedAt:at(12),validForMs:15000},true);
 expect(fixture.start).toHaveBeenCalledTimes(1);
 expect(fixture.states[1]).toEqual({required:true,view:null});
});

it.each(['pagehide','offline','storage','pageshow','online'])('after %s anywhere in the tab, the next page fences again',async event=>{
 await fenceAt(10);
 window.dispatchEvent(new Event(event));
 rs.clearAllMocks();
 await mount({authority:'fictional-authority-A',observedAt:at(30),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
 expect(fixture.states[1]).toEqual({required:true,view:null});
});

it('a page carrying a different authority fences again',async()=>{
 await fenceAt(10);
 await mount({authority:'fictional-authority-B',observedAt:at(12),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
});

it('a page rendered before the cutoff (an older prefetch) fences again',async()=>{
 await fenceAt(10);
 await mount({authority:'fictional-authority-A',observedAt:at(9),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
});

it('a fresh tab with no fence yet checks first, exactly as before',async()=>{
 await mount({authority:'fictional-authority-A',observedAt:at(12),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
 expect(fixture.states[1]).toEqual({required:true,view:null});
});

it('a page outside its validity window (a prefetch left in the cache) fences again and refreshes for real',async()=>{
 await mount({authority:'fictional-authority-A',observedAt:at(8),validForMs:15000});
 fixture.changed!({snapshot:{state:'ready',authority:'fictional-authority-A',observedAt:at(10),validForMs:15000,requestStartedAt:performance.now()-20000},refreshing:false,paused:false});
 rs.clearAllMocks();
 await mount({authority:'fictional-authority-A',observedAt:at(11),validForMs:15000});
 expect(fixture.start).toHaveBeenCalledTimes(1);
 expect(fixture.states[1]).toEqual({required:true,view:null});
});
