import {describe,it,expect} from '@rstest/core';
import {waitForAdvisorReadBeforeReload} from './integration/owner-advisor-readiness';
const deferred=<T,>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};};
function fixture(status=200){
 const body=deferred<unknown>(),applied=deferred<void>(),calls:string[]=[];
 const response={url:()=> 'http://fixture/api/owner/advisor',request:()=>({method:()=> 'GET'}),status:()=>status,finished:()=>{calls.push('body');return body.promise;},json:async()=>{calls.push('json');return{briefing:{observedAt:'2026-11-30T05:10:06.000Z'}};}};
 const page={waitForResponse:async(predicate:(r:typeof response)=>boolean)=>{calls.push('listen');expect(predicate(response)).toBe(true);expect(predicate({...response,request:()=>({method:()=> 'POST'})})).toBe(false);expect(predicate({...response,url:()=> 'http://other/api/owner/advisor'})).toBe(false);return response;},getByRole:()=>({click:async()=>{calls.push('refresh');}}),locator:(selector:string)=>({waitFor:async()=>{calls.push(selector);await applied.promise;}})};
 return{body,applied,calls,page};
}
describe('deliberate Rondo reload readiness',()=>{
 it('does not reload on headers or finished bytes until the exact response is rendered',async()=>{
  const f=fixture();let reloaded=false;
  const done=waitForAdvisorReadBeforeReload(f.page,'http://fixture').then(()=>{reloaded=true;});
  for(let n=0;n<5;n++)await Promise.resolve();
  expect(f.calls).toEqual(['listen','refresh','body']);expect(reloaded).toBe(false);
  f.body.resolve(null);for(let n=0;n<6;n++)await Promise.resolve();
  expect(f.calls.at(-1)).toBe('#oa-briefing time[datetime="2026-11-30T05:10:06.000Z"]');expect(reloaded).toBe(false);
  f.applied.resolve();await done;expect(reloaded).toBe(true);
 });
 it('keeps a real protected access failure fatal',async()=>{
  const f=fixture(403);await expect(waitForAdvisorReadBeforeReload(f.page,'http://fixture')).rejects.toThrow('successful protected read');expect(f.calls).toEqual(['listen','refresh']);
 });
 it('keeps failed response bodies fatal',async()=>{
  const f=fixture();f.body.resolve(Error('connection lost'));await expect(waitForAdvisorReadBeforeReload(f.page,'http://fixture')).rejects.toThrow('body failed');expect(f.calls).not.toContain('json');
 });
 it('keeps an unresolved body bounded by the original deadline',async()=>{
  const f=fixture();await expect(waitForAdvisorReadBeforeReload(f.page,'http://fixture',20)).rejects.toThrow('deadline');expect(f.calls).not.toContain('json');
 });
 it('consumes the response waiter even when the refresh click fails first',async()=>{
  const f=fixture();
  let rejectRead!:(reason:Error)=>void;
  const pending=new Promise<never>((_,reject)=>{rejectRead=reject;});
  const page={...f.page,waitForResponse:()=>pending,getByRole:()=>({click:async()=>{throw Error('Refresh control detached');}})};
  await expect(waitForAdvisorReadBeforeReload(page,'http://fixture')).rejects.toThrow('Refresh control detached');
  rejectRead(Error('Registered response wait expired'));
  await new Promise(resolve=>setTimeout(resolve,0));
 });

});
