import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {observeAttentionNotificationReads,navigateAttentionScheduleReady} from './attention-navigation-readiness.mjs';
const runtime=createRequire(resolve(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE)),pw=runtime('playwright');
const evidence=resolve(process.env.ATTENTION_READINESS_EVIDENCE);await mkdir(evidence,{recursive:true});
const html=`<button class="portal-notification-bell" data-state="loading">Notifications</button><script>window.startRead=()=>fetch('/api/notifications').then(r=>r.json()).then(body=>{document.querySelector('button').dataset.state=body.state;}).catch(()=>{});</script>`;
const server=createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end(html);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`,results=[];
try{for(const engine of ['webkit','chromium']){
 const browser=await pw[engine].launch();
 try{for(const mode of ['delayed-start-held-body','never-started','wrong-body','source-unavailable']){
  const page=await browser.newPage();await page.goto(origin);const drain=observeAttentionNotificationReads(page,origin);
  let release,seen;const held=new Promise(r=>release=r),requested=new Promise(r=>seen=r);
  await page.route('**/api/notifications',async route=>{seen();if(mode==='delayed-start-held-body')await held;await route.fulfill({status:mode==='source-unavailable'?503:200,json:mode==='source-unavailable'?{state:'unavailable',reason:'read_failed'}:mode==='wrong-body'?{state:'unavailable'}:{state:'ready',kind:'notifications'}});});
  let settled=false;const result=navigateAttentionScheduleReady({page,origin,sourceUnavailable:mode==='source-unavailable',navigate:()=>page.goto(origin+'/new'),deadline:performance.now()+(mode==='never-started'?1500:10000)}).then(value=>({value}),error=>({error:String(error)})).finally(()=>settled=true);
  await page.waitForURL(origin+'/new');await page.waitForLoadState('networkidle');
  assert.deepEqual(await drain(),{startedWith:0,pending:0},'Old empty-drain precondition accepts a reader that never started');
  assert.equal(settled,false,'Current-document readiness must still wait after load and network idle');
  if(mode!=='never-started'){
   await page.evaluate(()=>{void window.startRead();});await requested;
   if(mode==='delayed-start-held-body'){assert.equal(settled,false,'Native GET with a held body cannot release readiness');release();}
  }
  const observed=await result;
  if(mode==='delayed-start-held-body')assert.equal(observed.value?.notificationReady,true);
  else if(mode==='source-unavailable')assert.equal(observed.value?.sourceUnavailable,true);else assert(observed.error,mode+' must fail readiness');
  results.push({engine,mode,oldEmptyDrainAcceptedBeforeRead:true,newReadinessRejectedPrematureCompletion:true,...observed});await page.close();
 }}finally{await browser.close();}
}}finally{server.close();await writeFile(join(evidence,'controls.json'),JSON.stringify(results,null,2));}
console.log(JSON.stringify(results));
