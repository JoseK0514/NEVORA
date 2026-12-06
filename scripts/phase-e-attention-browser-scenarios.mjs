import assert from 'node:assert/strict';
import {join} from 'node:path';
import {Client} from 'pg';
import {readFile,writeFile} from 'node:fs/promises';
import {seedOwnedScenario,TEST_PASSWORD} from '../src/test/integration/owned-app-fixture.ts';
import {publishScheduleWithRevision} from '../src/test/integration/management-api.ts';
import {safeEvaluationFailure,safeScheduleServerRequests,safeDatabaseWaits} from './release-browser-diagnostics.mjs';
import {observeDocumentNavigation} from './browser-navigation-diagnostic.mjs';
import {runBeforeRecoveryDeadline} from './browser-response-deadline.mjs';
import {waitForPrivateIntentClear} from './browser-render-readiness.mjs';
import {observeRevocationActions,captureRevocationFailure} from './attention-revocation-diagnostic.mjs';
import {observeAttentionNotificationReads,navigateAttentionScheduleReady} from './attention-navigation-readiness.mjs';
import {waitForAttentionLoginReady} from './attention-login-readiness.mjs';
import {returnAttentionScheduleForLayout,verifyAttentionLayoutReturn} from './attention-layout-return.mjs';

export async function runScenario({app,context,page,engine,width,evidenceDirectory,runtimeErrors:cellRuntimeErrors}){
 const label=`AT${engine==='chromium'?'C':'W'}${width}`,index=[320,375,390,430,768,1024,1440].indexOf(width)+(engine==='webkit'?7:0);
 const scenario=await seedOwnedScenario(app.database.executor,label,index+56),actor=scenario.actors[0],q=(text,values=[])=>app.database.executor.query({text,values});
 const checks=[],runtimeErrors=[],details={engine,width,actor,week:scenario.week,actions:[]};let stage='login';page.on('pageerror',error=>{if(!cellRuntimeErrors.isNavigationDiagnostic(error))runtimeErrors.push({stage,name:error.name,message:error.message.replace(/https?:[^\s]+/g,'[URL]')});});
 const finishNotificationReads=observeAttentionNotificationReads(page,app.url);
 const startedAt=performance.now(),navigation=observeDocumentNavigation(page,()=>app.url),browser=context.browser();details.lifecycle=[];
 const atMs=()=>Math.round(performance.now()-startedAt);
 details.notificationReads=[];const readIds=new WeakMap();let readId=0;
 for(const event of ['request','response','requestfinished','requestfailed'])page.on(event,value=>{
  const request=event==='response'?value.request():value;let own=false;try{const url=new URL(request.url());own=url.origin===app.url&&url.pathname==='/api/notifications';}catch{}if(!own)return;
  if(event==='request')readIds.set(request,++readId);
  details.notificationReads.push({stage,event,id:readIds.get(request)??null,atMs:atMs(),method:request.method(),mainFrame:request.frame()===page.mainFrame(),navigation:navigation.snapshot(),...(event==='response'?{status:value.status()}:{}),...(event==='requestfailed'?{failure:request.failure()?.errorText??null}:{})});
 });
 const revocationActions=observeRevocationActions(page,app.url,()=>stage,atMs);
 const record=(event,fields={})=>{details.lifecycle.push({stage,event,atMs:atMs(),...fields});if(details.lifecycle.length>64)details.lifecycle.shift();};
 const disconnected=()=>record('browser-disconnected');browser?.on('disconnected',disconnected);
 for(const event of ['close','crash','domcontentloaded','load'])page.on(event,()=>record(event));
 page.on('request',request=>{
  if(request.method()==='POST')details.actions.push({stage,atMs:atMs(),event:'request',serverAction:!!request.headers()['next-action'],documentNavigation:request.isNavigationRequest()});
  if(request.isNavigationRequest()&&request.frame()===page.mainFrame())record('document-request',{navigation:navigation.snapshot()});
 });
 for(const event of ['response','requestfinished','requestfailed'])page.on(event,value=>{
  const request=event==='response'?value.request():value;
  if(stage==='unavailable-retry'&&request.method()==='POST'&&request.headers()['next-action'])
   details.actions.push({stage,atMs:atMs(),event,...(event==='response'?{status:value.status()}:{} )});
 });
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())record('document-history-or-commit',{navigation:navigation.snapshot()});});
 await context.exposeBinding('__nevoraQaAttentionLifecycle',(source,value)=>{
  if(source.page!==page||!value||!['focus','blur','pagehide','pageshow','visibilitychange'].includes(value.event))return;
  record(value.event,{visibility:['visible','hidden'].includes(value.visibility)?value.visibility:'unknown',focused:value.focused===true});
 });
 await context.addInitScript(()=>{
  const report=event=>{void globalThis.__nevoraQaAttentionLifecycle({event,visibility:document.visibilityState,focused:document.hasFocus()}).catch(()=>{});};
  for(const event of ['focus','blur','pagehide','pageshow'])window.addEventListener(event,()=>report(event));
  document.addEventListener('visibilitychange',()=>report('visibilitychange'));
 });
 cellRuntimeErrors.setStageReader(()=>stage);
 const screenshot=async (name,options={})=>page.screenshot({path:join(evidenceDirectory,`attention-${engine}-${width}-${name}.png`),fullPage:true,...options});
 async function login(target=page){await target.goto(app.url+'/login');await target.getByLabel('Employee ID',{exact:true}).fill(actor);await target.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);const readiness=await waitForAttentionLoginReady({page:target,origin:app.url,signIn:()=>target.getByRole('button',{name:'Sign in',exact:true}).click()});(details.loginReadiness??=[]).push(readiness);}
 async function schedule(extra='',sourceUnavailable=false){record('notification-navigation-readiness',await finishNotificationReads());const ready=await navigateAttentionScheduleReady({page,origin:app.url,sourceUnavailable,navigate:()=>page.goto(app.url+`/app/schedule?week=${scenario.week}${extra}`)});record('notification-document-ready',ready);}
 async function publish(start){if(start)await q('UPDATE shifts SET start_time=$1 WHERE id=$2',[start,scenario.sourceId]);await publishScheduleWithRevision({locationId:'loc-1',weekStart:scenario.week,managerId:'QAOWNER'},app.database.executor);}
 const confirm=()=>page.getByRole('button',{name:'Confirm schedule',exact:true});
 const operation=()=>page.locator('input[name="operationId"]').inputValue();
 let scenarioFailure;
 try{
 if(width===320)await verifyAttentionLayoutReturn(browser,{persist:control=>writeFile(join(evidenceDirectory,`attention-layout-return-${engine}-report.json`),JSON.stringify({engine,...control},null,2))});
 await login();stage='full-review';await schedule('&acknowledged=1');
 assert.equal(await page.getByText('Schedule confirmed.',{exact:true}).count(),0,'query cannot fabricate success');assert(await confirm().isEnabled());
 details.reviewedRevision=await page.locator('input[name="expectedRevisionId"]').inputValue();
 assert.equal(await page.getByRole('heading',{level:1,name:'Schedule',exact:true}).count(),1);assert.equal(await page.getByRole('link',{name:'Previous week',exact:true}).count(),1);assert.equal(await page.getByRole('link',{name:'Next week',exact:true}).count(),1);const dayHref='/app/schedule?week='+scenario.week+'&day='+scenario.sourceDate;const dayLink=width<768?page.getByRole('navigation',{name:'Days in this week',exact:true}).locator('a[href="'+dayHref+'"]'):page.locator('main .eb-wkc:visible .eb-wk a[href="'+dayHref+'"]');await dayLink.waitFor();assert.equal(await dayLink.count(),1);assert.equal(await dayLink.getAttribute('href'),dayHref);assert.equal(await page.locator('input[name="sessionTokenHash"]').count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const rect=await confirm().evaluate(element=>{const r=element.getBoundingClientRect(),after=getComputedStyle(element,'::after'),top=parseFloat(after.top),bottom=parseFloat(after.bottom);return {x:r.x,y:r.y,width:r.width,visualHeight:r.height,height:after.content!=='none'&&after.position==='absolute'&&Number.isFinite(top)&&Number.isFinite(bottom)?Math.max(r.height,r.height-top-bottom):r.height};});assert(rect.height>=44&&rect.x>=0&&rect.x+rect.width<=width);
 await confirm().evaluate(element=>{window.__confirmationTargetHit=false;element.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();window.__confirmationTargetHit=event.isTrusted;},{capture:true,once:true});});
 await page.mouse.click(rect.x+rect.width/2,rect.y+(rect.visualHeight<44?-3:1));assert.equal(await page.evaluate(()=>window.__confirmationTargetHit),true,'The outer native target reaches the confirmation control');assert.equal((await q('SELECT * FROM schedule_acknowledgements WHERE employee_id=$1 AND week_start=$2',[actor,scenario.week])).length,0,'Geometry probe records no acknowledgement');
 await screenshot('review');checks.push('Actual authenticated weekly content and displayed revision; forged success query ignored; 44px bounded control; no raw session proof in form');
 // The trusted pointer probe focuses the button. Start the independent keyboard
 // traversal at the title so Tab reaches it before leaving browser content.
 await page.getByRole('heading',{name:'Schedule',exact:true}).click();
 stage='native-focus';const tab=process.platform==='darwin'&&engine==='webkit'?'Alt+Tab':'Tab';let reached=false;
 for(let i=0;i<50;i++){await page.keyboard.press(tab);if(await confirm().evaluate(e=>e===document.activeElement)){reached=true;break;}}
 assert(reached,'native keyboard reaches confirmation');assert(await confirm().evaluate(e=>e.matches(':focus-visible')));checks.push('Native keyboard traverses to visible confirmation focus');
 stage='revision-conflict';const original=await operation();let release;const gate=new Promise(r=>{release=r;});let started;const seen=new Promise(r=>{started=r;});let captured;
 const route=async request=>{if(request.request().method()==='POST'&&request.request().headers()['next-action']){captured={headers:request.request().headers(),body:request.request().postData()};started();await gate;}await request.continue();};
 await page.route('**/app/schedule?*',route);
 if(width<768)await confirm().tap();else await confirm().click();await seen;
 await page.getByRole('button',{name:'Confirming…',exact:true}).waitFor();assert(await page.getByRole('button',{name:'Confirming…',exact:true}).isDisabled());await screenshot('pending');
 await publish('09:00');release();await page.getByRole('alert').filter({hasText:'The schedule changed.'}).waitFor();await page.unroute('**/app/schedule?*',route);
 assert.equal(await operation(),original);assert.equal((await q('SELECT * FROM schedule_acknowledgements WHERE employee_id=$1 AND week_start=$2',[actor,scenario.week])).length,0);await screenshot('conflict');
 checks.push('Actual delayed server command shows pending/disabled state; unseen republish returns conflict and no canonical acknowledgement');
 stage='confirmation';await page.getByRole('button',{name:'Review current schedule',exact:true}).click();await confirm().waitFor();await page.waitForFunction(old=>document.querySelector('input[name="operationId"]')?.value!==old,original);
 const current=await operation();assert.notEqual(current,original);await confirm().click();await page.locator('.b-week__h .b-chip--ok:visible').filter({hasText:'Confirmed'}).waitFor();
 const canonical=await q('SELECT publication_revision_id FROM schedule_acknowledgements WHERE employee_id=$1 AND week_start=$2',[actor,scenario.week]);const latest=await q('SELECT id FROM schedule_publication_revisions WHERE week_start=$1 ORDER BY revision_number DESC LIMIT 1',[scenario.week]);assert.equal(canonical[0].publication_revision_id,latest[0].id);await screenshot('success');
 checks.push('Review current schedule issues a new displayed intent; explicit confirmation is proven against current canonical revision');
 stage='republish';await publish();await schedule();assert.equal(await confirm().count(),0);assert.equal(await page.locator('.b-week__h .b-chip--ok:visible').filter({hasText:'Confirmed'}).count(),1);checks.push('Equivalent own-shift republish preserves canonical confirmation');
 await publish('10:00');await schedule();assert(await confirm().isEnabled());
 stage='response-loss';
 // Abort one action response in the browser after the actual server commit.
 let lost=false;await page.route('**/app/schedule?*',async route=>{if(!lost&&route.request().method()==='POST'&&route.request().headers()['next-action']){lost=true;details.actions.push({stage,atMs:atMs(),event:'response-loss-intercept'});const response=await route.fetch();details.actions.push({stage,atMs:atMs(),event:'response-loss-upstream',status:response.status()});await route.abort('failed');details.actions.push({stage,atMs:atMs(),event:'response-loss-aborted'});}else await route.continue();});
 const recoveryOp=await operation();await confirm().click();
 try{await page.getByRole('alert').filter({hasText:'Confirmation outcome unknown.'}).waitFor();}
 catch(error){details.responseLoss={intercepted:lost,atMs:atMs(),pageClosed:page.isClosed(),browserConnected:browser?.isConnected()??null,navigation:navigation.snapshot()};
  try{details.responseLoss.canonicalOperations=(await q('SELECT * FROM employee_attention_operations WHERE employee_id=$1 AND operation_id=$2',[actor,recoveryOp])).length;}catch{details.responseLoss.canonicalReadFailed=true;}
  try{details.responseLoss.view=await runBeforeRecoveryDeadline(()=>page.evaluate(()=>({unknown:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('Confirmation outcome unknown.')),blocked:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('no longer authorized')),confirmation:document.querySelector('button[aria-busy]')?.getAttribute('aria-busy')??null,success:!![...document.querySelectorAll('.b-week__h .b-chip--ok')].find(e=>e.getClientRects().length&&e.textContent==='Confirmed')})),performance.now()+5000);}catch(error){details.responseLoss.viewReadFailure=safeEvaluationFailure(error);}
  await screenshot('response-loss-failure',{timeout:5000}).catch(error=>{details.responseLoss.screenshotFailure=safeEvaluationFailure(error);});throw error;}
 assert.equal(await operation(),recoveryOp);await screenshot('unknown');
 await page.unroute('**/app/schedule?*');await page.getByRole('button',{name:'Retry confirmation',exact:true}).click();await page.locator('.b-week__h .b-chip--ok:visible').filter({hasText:'Confirmed'}).waitFor();
 assert.equal((await q('SELECT * FROM employee_attention_operations WHERE employee_id=$1 AND operation_id=$2',[actor,recoveryOp])).length,1);checks.push('Actual committed action response loss renders outcome_unknown; original operation retry recovers one canonical result');
 stage='leave-and-revoke';await publish('11:00');await schedule();await page.locator('input[name="authority"]').waitFor({state:'attached'});assert.equal(await page.locator('input[name="authority"]').count(),1);await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));assert.equal(await waitForPrivateIntentClear(page),0);checks.push('Leaving the view clears obsolete private intent and prevents late-response reuse');
 await schedule();stage='session-revocation';await q('DELETE FROM employee_sessions WHERE employee_id=$1',[actor]);await confirm().click();
 try{await page.waitForURL(u=>u.pathname==='/login');}
 catch(error){
  details.sessionRevocation={failedAtMs:atMs(),pageClosed:page.isClosed(),browserConnected:browser?.isConnected()??null,navigation:navigation.snapshot(),actionsAtFailure:revocationActions.snapshot()};
  try{Object.assign(details.sessionRevocation,await captureRevocationFailure({
   view:()=>page.evaluate(()=>({route:location.pathname==='/login'?'login':location.pathname==='/app/schedule'?'schedule':'other',readyState:document.readyState,focused:document.hasFocus(),visibility:document.visibilityState,signInVisible:[...document.querySelectorAll('button')].some(e=>e.textContent?.trim()==='Sign in'&&e.getClientRects().length>0),confirmPending:[...document.querySelectorAll('button')].some(e=>e.textContent?.trim()==='Confirming…'),authorityInputs:document.querySelectorAll('input[name="authority"]').length,operationPresent:!!document.querySelector('input[name="operationId"]')})),
   sessions:()=>q('SELECT count(*)::int AS sessions FROM employee_sessions WHERE employee_id=$1',[actor]),
   databaseWaits:()=>q('SELECT state,wait_event_type,wait_event,count(*)::int AS connections,sum(cardinality(pg_blocking_pids(pid)))::int AS blockers FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event ORDER BY state,wait_event_type,wait_event'),
   serverRequests:()=>readFile(join(app.root,'next.log'),'utf8'),
   screenshot:()=>screenshot('session-revocation-failure',{timeout:5000,mask:[page.locator('input')]}),
  }));}catch(captureError){details.sessionRevocation.captureFailure=safeEvaluationFailure(captureError);}
  throw error;
 }
 checks.push('Actual session revocation is denied by server action and routes to login');
 await login();await schedule();
 if(width===390){
  stage='unavailable-retry';const blocker=new Client({connectionString:app.database.connectionString});await blocker.connect();
  try{
   const unavailableOperation=await operation();await blocker.query('BEGIN');await blocker.query('LOCK TABLE employee_attention_operations IN ACCESS EXCLUSIVE MODE');
   await confirm().click();
   try{await page.getByRole('alert').filter({hasText:'Confirmation unavailable.'}).waitFor();}
   catch(error){
    details.unavailableRetry={atMs:atMs(),pageClosed:page.isClosed(),browserConnected:browser?.isConnected()??null,navigation:navigation.snapshot()};
    try{details.unavailableRetry.view=await runBeforeRecoveryDeadline(()=>page.evaluate(()=>({
     unavailable:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('Confirmation unavailable.')),
     unknown:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('Confirmation outcome unknown.')),
     blocked:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('no longer authorized')),
     confirmation:document.querySelector('button[aria-busy]')?.getAttribute('aria-busy')??null,
     authorityFields:document.querySelectorAll('input[name="authority"]').length,
     success:!![...document.querySelectorAll('.b-week__h .b-chip--ok')].find(e=>e.getClientRects().length&&e.textContent==='Confirmed'),
    })),performance.now()+5000);}catch(error){details.unavailableRetry.viewReadFailure=safeEvaluationFailure(error);}
    try{details.unavailableRetry.databaseWaits=await q('SELECT wait_event_type,wait_event,count(*)::int AS connections FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY wait_event_type,wait_event ORDER BY wait_event_type,wait_event');}catch{details.unavailableRetry.databaseReadFailed=true;}
    await screenshot('unavailable-failure',{timeout:5000}).catch(error=>{details.unavailableRetry.screenshotFailure=safeEvaluationFailure(error);});throw error;
   }
   assert.equal(await operation(),unavailableOperation);await screenshot('unavailable');
   await blocker.query('COMMIT');details.retryAfterRelease={lockReleasedAtMs:atMs()};await page.getByRole('button',{name:'Retry confirmation',exact:true}).click();
   try{await page.locator('.b-week__h .b-chip--ok:visible').filter({hasText:'Confirmed'}).waitFor();}
   catch(error){
    const diagnostic=details.retryAfterRelease;
    try{
    diagnostic.failedAtMs=atMs();diagnostic.pageClosed=page.isClosed();diagnostic.browserConnected=browser?.isConnected()??null;diagnostic.navigation=navigation.snapshot();
    const deadline=performance.now()+5000;
    const observations=await Promise.allSettled([
     runBeforeRecoveryDeadline(()=>page.evaluate(operation=>({unavailable:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('Confirmation unavailable.')),unknown:!![...document.querySelectorAll('[role="alert"]')].find(e=>e.textContent?.includes('Confirmation outcome unknown.')),pending:!!document.querySelector('button[aria-busy="true"]'),success:!![...document.querySelectorAll('.b-week__h .b-chip--ok')].find(e=>e.getClientRects().length&&e.textContent==='Confirmed'),authorityFields:document.querySelectorAll('input[name="authority"]').length,sameOperation:document.querySelector('input[name="operationId"]')?.value===operation}),unavailableOperation),deadline),
     runBeforeRecoveryDeadline(()=>q('SELECT count(*)::int AS committed FROM employee_attention_operations WHERE employee_id=$1 AND operation_id=$2',[actor,unavailableOperation]),deadline),
     runBeforeRecoveryDeadline(()=>q('SELECT state,wait_event_type,wait_event,count(*)::int AS connections,sum(cardinality(pg_blocking_pids(pid)))::int AS blockers FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event ORDER BY state,wait_event_type,wait_event'),deadline),
     runBeforeRecoveryDeadline(async()=>safeScheduleServerRequests(await readFile(join(app.root,'next.log'),'utf8')),deadline),
    ]);
    for(const [index,name] of ['view','operation','databaseWaits','serverRequests'].entries()){const observation=observations[index];if(observation.status==='rejected'){diagnostic[name+'Failure']=safeEvaluationFailure(observation.reason);continue;}diagnostic[name]=name==='databaseWaits'?safeDatabaseWaits(observation.value):name==='operation'?{committed:Number.isSafeInteger(observation.value[0]?.committed)?observation.value[0].committed:null}:observation.value;}
    await screenshot('retry-after-release-failure',{timeout:5000,mask:[page.locator('input')]}).catch(error=>{diagnostic.screenshotFailure=safeEvaluationFailure(error);});
    }catch(failure){diagnostic.captureFailure=safeEvaluationFailure(failure);}
    throw error;
   }
   assert.equal((await q('SELECT * FROM employee_attention_operations WHERE employee_id=$1 AND operation_id=$2',[actor,unavailableOperation])).length,1);
   await schedule('&day='+scenario.sourceDate);const agenda=page.locator('#b-my-agenda:visible');await agenda.waitFor();
   const assigned=await agenda.locator('a[href]:visible').evaluateAll((links,id)=>links.filter(link=>new URL(link.href).searchParams.get('shift')===id).map(link=>({path:new URL(link.href).pathname,shift:new URL(link.href).searchParams.get('shift')})),scenario.sourceId);assert.deepEqual(assigned,[{path:'/app/schedule',shift:scenario.sourceId}],'The actual private assignment is visible before the source lock');
   // The bell reads a schedule source only for a due notification. Routine
   // publications created during workspace quiet hours otherwise wait until
   // 07:00, so locking this source alone legitimately leaves an empty bell ready.
   // Make only this owned actor/week's current event eligible for this outage
   // scenario; do not change notification policy, reminders, or product clocks.
   const dueEvents=await q(`UPDATE notifications SET due_at=LEAST(due_at,clock_timestamp()-interval '1 second')
    WHERE employee_id=$1 AND source_kind='SCHEDULE' AND source_id=$2
     AND environment='test' AND purpose='EVENT' AND cancelled_at IS NULL AND expires_at>clock_timestamp()
    RETURNING id,due_at::text AS "dueAt",expires_at::text AS "expiresAt",due_at<=clock_timestamp() AS due`,[actor,scenario.week]);
   assert.equal(dueEvents.length,1,'The source outage fixture has exactly one current actor/week schedule event');
   assert.equal(dueEvents[0].due,true,'The source outage fixture event is due regardless of local quiet hours');
   details.sourceOutageNotification={week:scenario.week,...dueEvents[0]};
   await blocker.query('BEGIN');await blocker.query('LOCK TABLE schedule_publication_revisions IN ACCESS EXCLUSIVE MODE');
   await schedule('&day='+scenario.sourceDate,true);assert.equal(await confirm().count(),0);assert.equal(await page.locator('#b-my-agenda').count(),0,'Unavailable source removes the actual private agenda');assert.equal(await page.locator('main a[href*="shift="]:visible').count(),0,'No current private shift row survives');assert(await page.getByRole('status').filter({hasText:'Schedule unavailable'}).isVisible());await screenshot('source-unavailable');
   await blocker.query('COMMIT');checks.push('Actual lock timeout renders unavailable and original-operation retry commits once; blocked weekly source displays no private assignments');
  }finally{await blocker.query('ROLLBACK');await blocker.end();}
 }
 // Empty week is a true source state, not a false success.
 stage='empty';const empty=new Date(scenario.week+'T12:00:00Z');empty.setUTCDate(empty.getUTCDate()+7);await page.goto(app.url+'/app/schedule?week='+empty.toISOString().slice(0,10));await page.waitForLoadState('networkidle');assert.equal(await confirm().count(),0);assert.equal(await page.getByText('Schedule not published yet',{exact:true}).filter({visible:true}).count(),1,'v5 shows the chosen day; an unpublished day says so');assert.equal(await page.getByText('Off — no assignment',{exact:true}).count(),0);assert.equal(await page.locator('main .b-note,main .eb-cardnote,main .eb-wkc__sum,main .c-note,main [data-week-note]').filter({hasText:'published this week yet'}).filter({visible:true}).count(),1,'The visible publication note names the unpublished week and says an empty day is not a day off');assert(await page.getByText(/An empty day isn’t a day off yet\./).filter({visible:true}).count());await screenshot('empty');checks.push('Unpublished empty week has no confirmation and no fabricated off/success state');
 // Return to real schedule for driver's WCAG scan.
 stage='layout';details.layoutTitleObservations=[];details.layoutReturn=await returnAttentionScheduleForLayout({page,origin:app.url,week:scenario.week,onTitleObservation:value=>details.layoutTitleObservations.push(value),ready:async()=>{
  await dayLink.waitFor();assert.equal(await dayLink.count(),1);assert.equal(await dayLink.getAttribute('href'),dayHref);
  const confirmed=page.locator('.b-week__h .b-chip--ok:visible').filter({hasText:'Confirmed'});
  if(width===390){await confirmed.waitFor();assert.equal(await confirmed.count(),1);assert.equal(await confirm().count(),0);}
  else{await confirm().waitFor();assert(await confirm().isEnabled());assert.equal(await confirmed.count(),0);}
  assert.equal(await page.getByText('Schedule not published yet',{exact:true}).filter({visible:true}).count(),0);
 }});checks.push('Native Previous week returns the exact reviewed week and day in the original document with the current confirmation state, original network-idle boundary, stable declared Schedule title and no main-frame document request');details.responseCaptured=!!captured;
 return {checks};
 }catch(error){scenarioFailure=error;throw error;}
 finally{revocationActions.close();details.sessionRevocationActions=revocationActions.snapshot();browser?.off('disconnected',disconnected);details.stage=stage;details.checks=checks;details.runtimeErrors=runtimeErrors;try{await writeFile(join(evidenceDirectory,`attention-${engine}-${width}-report.json`),JSON.stringify(details,null,2));}catch(error){if(!scenarioFailure)throw error;console.error('Attention diagnostic report unavailable; original scenario failure retained');}}
}
