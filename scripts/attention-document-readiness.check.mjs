import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {observeAttentionNotificationReads,navigateAttentionScheduleReady} from './attention-navigation-readiness.mjs';
const runtime=createRequire(resolve(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE)),pw=runtime('playwright');
const evidence=resolve(process.env.ATTENTION_READINESS_EVIDENCE);await mkdir(evidence,{recursive:true});
const html=`<button class="portal-notification-bell" data-state="loading">Notifications</button><script>window.startRead=()=>{const control=new AbortController();return fetch('/api/notifications',{signal:control.signal,headers:{'X-Nevora-Employee-View':'fictional-view'}}).then(r=>{if(window.rejectNonOk&&!r.ok){control.abort();document.querySelector('button').dataset.state='unavailable';throw Error('Notifications unavailable');}return r.json();}).then(body=>{document.querySelector('button').dataset.state=body.state;}).catch(()=>{});};</script>`;
let sourceMode='',sourceReads=[];
const server=createServer((req,res)=>{
 if(req.url==='/api/notifications'){
  const sameSession=req.headers.cookie==='fixture-session=fictional',sameView=req.headers['x-nevora-employee-view']==='fictional-view';
  sourceReads.push({sameSession,sameView});
  if(!sameSession||!sameView){res.writeHead(403);res.end('{}');return;}
  const recovered=sourceMode==='source-unavailable-recovered-source';
  res.writeHead(recovered?200:503,{'content-type':'application/json'});
  const body=JSON.stringify(recovered?{state:'ready',kind:'notifications'}:{state:'unavailable',reason:sourceMode==='source-unavailable-wrong-contract'?'access_denied':'read_failed'});
  res.write(body.slice(0,9));setTimeout(()=>res.end(body.slice(9)),200);return;
 }
 res.writeHead(200,{'content-type':'text/html'});res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`,results=[];
try{for(const engine of ['webkit','chromium']){
 const browser=await pw[engine].launch();
 try{for(const mode of ['delayed-start-held-body','never-started','wrong-body','source-unavailable','source-unavailable-unconsumed','source-unavailable-wrong-contract','source-unavailable-recovered-source']){
  sourceMode=mode;sourceReads=[];
  const page=await browser.newPage();await page.context().addCookies([{name:'fixture-session',value:'fictional',url:origin}]);await page.goto(origin);const drain=observeAttentionNotificationReads(page,origin);
  let release,seen;const held=new Promise(r=>release=r),requested=new Promise(r=>seen=r);
  await page.route('**/api/notifications',async route=>{seen();if(mode==='source-unavailable-unconsumed'){await route.continue();return;}if(mode==='delayed-start-held-body')await held;await route.fulfill({status:mode.startsWith('source-unavailable')?503:200,json:mode.startsWith('source-unavailable')?{state:'unavailable',reason:'read_failed'}:mode==='wrong-body'?{state:'unavailable'}:{state:'ready',kind:'notifications'}});});
  let settled=false;const result=navigateAttentionScheduleReady({page,origin,sourceUnavailable:mode.startsWith('source-unavailable'),navigate:()=>page.goto(origin+'/new'),deadline:performance.now()+(mode==='never-started'?1500:10000)}).then(value=>({value}),error=>({error:String(error)})).finally(()=>settled=true);
  await page.waitForURL(origin+'/new');await page.waitForLoadState('networkidle');
  assert.deepEqual(await drain(),{startedWith:0,pending:0},'Old empty-drain precondition accepts a reader that never started');
  assert.equal(settled,false,'Current-document readiness must still wait after load and network idle');
  if(mode!=='never-started'){
   await page.evaluate(reject=>{window.rejectNonOk=reject;void window.startRead();},mode==='source-unavailable-unconsumed');await requested;
   if(mode==='delayed-start-held-body'){assert.equal(settled,false,'Native GET with a held body cannot release readiness');release();}
  }
  const observed=await result;
  results.push({engine,mode,oldEmptyDrainAcceptedBeforeRead:true,newReadinessRejectedPrematureCompletion:true,sourceReads:[...sourceReads],...observed});
  if(mode==='delayed-start-held-body'){
   assert.equal(observed.value?.notificationReady,true);assert.equal(observed.value?.bodyFinished,true);assert.equal(sourceReads.length,0);
  }else if(['source-unavailable','source-unavailable-unconsumed'].includes(mode)){
   assert.equal(observed.value?.sourceUnavailable,true);assert.equal(observed.value?.independentSourceBodyVerified,true);
   assert.equal(observed.value?.bodyFinished,false,'Do not claim the retired browser body completed');
   assert.equal(sourceReads.length,mode==='source-unavailable-unconsumed'?2:1);
   assert(sourceReads.every(read=>read.sameSession&&read.sameView),'Independent read retains the original session and view');
  }else assert(observed.error,mode+' must fail readiness');
  await page.close();
 }}finally{await browser.close();}
}}finally{server.close();await writeFile(join(evidence,'controls.json'),JSON.stringify(results,null,2));}
console.log(JSON.stringify(results));
