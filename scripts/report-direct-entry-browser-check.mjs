import assert from 'node:assert/strict';
import {join} from 'node:path';
import {runBeforeRecoveryDeadline,finishResponseByDeadline} from './browser-response-deadline.mjs';

export async function waitForProtectedQueueRead(incoming,row,deadline) {
 await runBeforeRecoveryDeadline(()=>incoming,deadline);
 assert(row.queueReads>0,'The actual protected queue read is held');
}

/** Keep the original document-entry race and the normal UI route independent.
 * A real current-route RSC read is held until the destination request starts;
 * neither a quiet-time delay nor a native-error filter makes this pass. */
export async function verifyReportDirectEntry({browser,app,engine,report,evidence,openContext,managerId}) {
 for(const actor of ['QAOWNER',managerId])for(const method of ['link','document']) {
  const {context,page}=await openContext(browser,actor);
  const row={engine,actor,method,status:'pending',events:[],sourceRead:null,queueReads:0};
  (report.reportDirectEntry??=[]).push(row);
  let releaseSource,releaseQueue,sourceTask;
  const sourceGate=new Promise(resolve=>{releaseSource=resolve;});
  const queueGate=new Promise(resolve=>{releaseQueue=resolve;});
  let queueSeen;
  const queueIncoming=new Promise(resolve=>{queueSeen=resolve;});
  let sourceSeen;
  const sourceIncoming=new Promise(resolve=>{sourceSeen=resolve;});
  const requestFailed=request=>row.events.push({kind:'requestfailed',method:request.method(),path:new URL(request.url()).pathname,failure:request.failure(),at:Date.now()});
  const committed=frame=>{if(frame===page.mainFrame())row.events.push({kind:'commit',path:new URL(frame.url()).pathname,at:Date.now()});};
  page.on('requestfailed',requestFailed);page.on('framenavigated',committed);
  try {
   const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/reports'&&r.request().method()==='POST');
   await page.locator('#desktop-primary-navigation a[href="/app/reports"]').click();
   const ready=await response;assert.equal(ready.status(),200);await finishResponseByDeadline(ready,performance.now()+15000);
   await page.locator('#ins-labor').waitFor();
   await page.route('**/app/reports?*',route=>{
    const request=route.request(),headers=request.headers();
    if(row.sourceRead||headers.rsc!=='1'||headers['next-router-prefetch']||headers['next-router-segment-prefetch'])return route.continue();
    row.sourceRead={method:request.method(),sameOrigin:new URL(request.url()).origin===app.url,initiatingDocument:new URL(request.frame().url()).pathname,at:Date.now()};
    sourceTask=sourceGate.then(()=>route.continue());sourceSeen();return sourceTask;
   });
   // Wait for the actual automatic renewal, not a mocked fetch or a timer guess.
   await runBeforeRecoveryDeadline(()=>sourceIncoming,performance.now()+15000);
   assert.deepEqual({...row.sourceRead,at:0},{method:'GET',sameOrigin:true,initiatingDocument:'/app/reports',at:0});
   await page.route('**/api/manager/time-corrections',route=>{row.queueReads++;row.events.push({kind:'queue-request-held',at:Date.now()});queueSeen();return queueGate.then(()=>route.continue());});
   const path=method==='link'?'/app/timecards':'/app/timecards/corrections';
   let stopRequest;
   const destinationRequested=new Promise(resolve=>{
    const observe=request=>{if(new URL(request.url()).pathname===path){row.events.push({kind:'destination-request',method:request.method(),path,at:Date.now()});page.off('request',observe);resolve();}};
    stopRequest=()=>page.off('request',observe);page.on('request',observe);
   });
   let navigation;
   try {
    navigation=method==='document'?page.goto(app.url+path):page.locator('#desktop-primary-navigation a[href="/app/timecards"]').click({noWaitAfter:true});
    void navigation.catch(()=>{}); // Same rejection is awaited after releasing the controlled read.
    await runBeforeRecoveryDeadline(()=>destinationRequested,performance.now()+15000);
    releaseSource();await navigation;
   } finally {stopRequest();}
   if(method==='link') {
    await page.waitForURL(u=>u.pathname==='/app/timecards');
    await page.locator('main a[href="/app/timecards/corrections"]').filter({visible:true}).first().click();
   }
   await page.waitForURL(u=>u.pathname==='/app/timecards/corrections');
   const queue=page.locator('main .manager-corrections');
   await queue.getByText('Loading correction requests',{exact:true}).waitFor();
   row.events.push({kind:'queue-loader-visible',at:Date.now(),queueReads:row.queueReads});
   await waitForProtectedQueueRead(queueIncoming,row,performance.now()+15000);
   assert.equal(await queue.getByText('Nothing to fix',{exact:true}).count(),0,'Held read cannot claim empty');
   releaseQueue();await queue.getByText('Nothing to fix',{exact:true}).waitFor();
   row.finalPath=new URL(page.url()).pathname;assert.equal(row.finalPath,'/app/timecards/corrections');
   const screenshot=join(evidence,`${engine}-${actor}-${method}-report-entry.png`);
   await page.screenshot({path:screenshot,fullPage:true});report.screenshots.push(screenshot);
   row.status='passed';report.checks.push(`${engine}: ${actor} ${method} entry survives a held Reports renewal`);
  } catch(error) {row.status='failed';row.error=String(error);throw error;}
  finally {
   releaseSource();releaseQueue();await sourceTask;
   page.off('requestfailed',requestFailed);page.off('framenavigated',committed);
   await context.close();
  }
 }
}
