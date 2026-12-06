import {boundCorrectionPost} from './phase-d-correction-http-fixture.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {finishResponseByDeadline,runBeforeRecoveryDeadline} from './browser-response-deadline.mjs';
import {Temporal} from '@js-temporal/polyfill';
import {hashPassword} from '../src/lib/auth/password.ts';
import {addDays,weekStartFor} from '../src/lib/date-utils.ts';
import {TEST_PASSWORD} from '../src/test/integration/owned-app-fixture.ts';
import {safeD2Error,safeD2Text,unexpectedD2Runtime,d2NavigationCancellation} from './d2-runtime-failures.mjs';
import {finishD2ForegroundRecovery,waitForD2RscQuiescence} from './d2-foreground-recovery.mjs';
import {clockText,fixForm,fixValues,hoursPage,whatToFix} from './employee-fix-time-browser.mjs';
import {verifyNavigationFetchDiagnostic} from './browser-navigation-diagnostic.mjs';
import {verifyReloadFetchDiagnostic} from './browser-reload-diagnostic.mjs';
import {observeBrowserCell} from './phase-e-browser-qa.mjs';
import {waitForD2HoursRouteFocus} from './d2-hours-route-focus.mjs';

// Runs only inside the existing owned PostgreSQL / exact-clean-SHA D2 gate.
export async function verifyD2UiRemediation({app,browser,engine,evidence,report,checked,context,login,geometry,widths}){
 const q=(text,values=[])=>app.database.executor.query({text,values});
 const employeeId=`UI-${engine}`,entryId=`ui-entry-${engine}`,breakId=`ui-break-${engine}`;
 const name=`UI ${engine} QA`;
 await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES($1,$2,'QA','555-0303','EMPLOYEE','loc-1')",[employeeId,`UI ${engine}`]);
 await q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)',[employeeId,await hashPassword(TEST_PASSWORD)]);
 await q("INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",[employeeId]);
 const dayStart=Temporal.Now.zonedDateTimeISO('America/Puerto_Rico').startOfDay().subtract({days:1}).toInstant();
 const [raw]=await q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
   VALUES($1,$2,'loc-1','d2-device',$3::timestamptz,$4::timestamptz,'CLOCKED_OUT',4)
   RETURNING clock_in_at::text AS start,clock_out_at::text AS finish,device_id,schedule_context,version`,
   [entryId,employeeId,dayStart.subtract({hours:3}).toString(),dayStart.add({hours:5}).toString()]);
 assert.notEqual(Temporal.Instant.from(raw.start).toZonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString(),
   Temporal.Instant.from(raw.finish).toZonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString(),'overnight fixture must cross a workspace-local date');
 const [rawBreak]=await q(`INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at,version)
   VALUES($1,$2,$3::timestamptz+interval '4 hours',$3::timestamptz+interval '4 hours 15 minutes',2)
   RETURNING break_start_at::text AS start,break_end_at::text AS finish,break_type_id,break_type_snapshot,version`,[breakId,entryId,raw.start]);
 const employee=await context(browser),owner=await context(browser);
 await login(employee,employeeId);await login(owner,'QAOWNER');
 const navigationProbe=engine==='webkit'?await verifyNavigationFetchDiagnostic(browser):null;
 const reloadProbe=engine==='webkit'?await verifyReloadFetchDiagnostic(browser):null;
 const authorityReloadProbe=engine==='webkit'?await verifyReloadFetchDiagnostic(browser,{resource:'authority',bothWitnesses:true}):null;
 const runtimeErrors=[],execution={engine,navigationDiagnostics:[]};
 const cell=observeBrowserCell(execution,runtimeErrors,{navigationDiagnosticVerified:navigationProbe?.verified===true,reloadDiagnosticVerified:reloadProbe?.verified===true,authorityDiagnosticVerified:authorityReloadProbe?.verified===true,navigationReadKinds:['notification-read','authority-read'],requireNotificationGetWitness:true,requireAuthorityGetWitness:true});
 const assertWindowClean=()=>assert.deepEqual(runtimeErrors.filter(event=>['window-javascript-error','unproven-notification-read','unproven-authority-read'].includes(event.type)),[],'Browser attribution cannot hide window exceptions or unproved private-read methods');
 await cell.observeContext(employee,'primary');await cell.observeContext(owner,'manager');
 const ep=await employee.newPage(),mp=await owner.newPage();
 ep.setDefaultTimeout(15000);mp.setDefaultTimeout(15000);
 let phase='normal',stage='initial',requestSequence=0,managerRscVersion=0,managerDecisionPosts=0;
 const observations={engine,console:[],runtime:[],failedRequests:[],injectedFailures:[],keyboard:[],states:[],network:[]};
 observations.nativeDocumentNavigation={navigationProbe,reloadProbe,authorityReloadProbe,execution,runtimeErrors};
 const startedAt=performance.now(),requests=new WeakMap(),consoleDetails=[],managerRscRequests=new Set();
 const clean=safeD2Text;
 const record=value=>{observations.network.push({atMs:Math.round(performance.now()-startedAt),stage,phase,...value});if(observations.network.length>300)observations.network.shift();};
 report.remediation??=[];report.remediation.push(observations);
 for(const [role,page] of [['employee',ep],['manager',mp]]){
  page.on('console',message=>{if(message.type()==='error'){
   const entry={role,phase,stage,atMs:Math.round(performance.now()-startedAt),text:clean(message.text()),reactBoundary:message.text().includes('The above error occurred in the <'),extractionFailed:false,errors:[]};observations.console.push(entry);
   consoleDetails.push(Promise.all(message.args().map(arg=>arg.evaluate(value=>value instanceof Error?{name:value.name,message:value.message,stack:value.stack}:null).then(error=>{if(error)entry.errors.push(safeD2Error(error));},()=>{entry.extractionFailed=true;}))));
  }});
  page.on('pageerror',error=>{if(phase!=='normal'||!cell.isNavigationDiagnostic(error))observations.runtime.push({role,phase,stage,atMs:Math.round(performance.now()-startedAt),...safeD2Error(error)});});
  page.on('request',request=>{
   const url=new URL(request.url());if(url.origin!==app.url||!(['/app','/app/timecards/corrections'].includes(url.pathname)||url.pathname.startsWith('/api/')||url.pathname==='/__nextjs_original-stack-frames'))return;
   if(role==='manager'&&url.pathname==='/app/timecards/corrections'&&request.headers().rsc==='1'){managerRscRequests.add(request);managerRscVersion++;}
   if(role==='manager'&&url.pathname==='/api/manager/time-corrections'&&request.method()==='POST')managerDecisionPosts++;
   const id=++requestSequence;requests.set(request,id);record({role,id,event:'request',path:clean(url.pathname),method:request.method(),rsc:request.headers().rsc==='1',serverAction:!!request.headers()['next-action'],document:request.isNavigationRequest()});
  });
  page.on('response',response=>{const id=requests.get(response.request());if(id)record({role,id,event:'response',status:response.status()});});
  page.on('requestfinished',request=>{managerRscRequests.delete(request);const id=requests.get(request);if(id)record({role,id,event:'finished'});});
  page.on('requestfailed',request=>{managerRscRequests.delete(request);const id=requests.get(request);if(id)record({role,id,event:'failed',reason:clean(request.failure()?.errorText)});});
  page.on('requestfailed',request=>observations.failedRequests.push({role,phase,path:clean(new URL(request.url()).pathname),method:request.method(),failure:clean(request.failure()?.errorText)}));
 }
 const headers={'X-Nevora-Time-Correction':'1',Origin:app.url};
 const add=(at,minutes)=>Temporal.Instant.from(at).add({minutes}).toString();
 const local=(at)=>Temporal.Instant.from(at).toZonedDateTimeISO('America/Puerto_Rico').toPlainDateTime().toString({smallestUnit:'minute'});
 const submit=async(kind,start,end)=>{
  const response=await boundCorrectionPost(employee.request,app.url+'/api/employee/time-corrections',{headers,data:{operationId:randomUUID(),kind,timeEntryId:entryId,...(kind==='BREAK_BOUNDARY'?{breakEntryId:breakId}:{}),proposedStartAt:start,proposedEndAt:end,reason:`Fictional ${kind} comparison.`}});
  assert.equal(response.status(),202);return (await response.json()).requestId;
 };
 const review=async(requestId,decision='APPROVE')=>{
  const response=await boundCorrectionPost(owner.request,app.url+'/api/manager/time-corrections',{headers,data:{operationId:randomUUID(),requestId,expectedRevision:1,decision,note:'Compared against fictional recorded time.'}});
  assert.equal(response.status(),200);
 };
 const shots=async(page,selector,state,stateWidths=widths)=>{
  for(const width of stateWidths){
   await page.setViewportSize({width,height:width<=430?844:1000});
   await geometry(page,selector,state,engine,width);
   const file=join(evidence,`${engine}-ui-${state}-${width}.png`);
   await page.screenshot({path:file,fullPage:true});report.screenshots.push(file);
  }
  observations.states.push(state);
 };
 // Employee surfaces: corporate Time (Release 1) is the same kit page at every width.
 const employeeShots=async(selector,state)=>{await shots(ep,selector,state);await ep.setViewportSize({width:1440,height:1000});};
 // Fix my time defaults: one Day (the start's date) and the start and end times; an end before the start is the next morning.
 const assertDefaults=async(expected,label)=>{
  const [startDate,startTime]=local(expected.start).split('T'),[,endTime]=local(expected.finish).split('T');
  const values=await fixValues(ep);
  assert.deepEqual({startDate:values.startDate,startTime:values.startTime,endTime:values.endTime},{startDate,startTime:clockText(startTime),endTime:clockText(endTime)},label+' defaults are the current effective time');
 };
 const safePause=async(label,selector='.manager-corrections')=>{
  const text=await mp.locator(selector).innerText();
  assert(!text.includes('Nothing to fix'));assert(!text.includes('When someone asks to fix a time, it shows up here.'));
  assert.equal(await mp.locator('.manager-corrections-count').count(),0);
  assert.equal(await mp.locator('.manager-correction-row').count(),0);
  const [count]=await q('SELECT count(*)::int AS count FROM nevora_pending_time_corrections WHERE employee_id=$1',[employeeId]);
  assert.equal(count.count,2);observations.states.push({label,pendingCount:count.count});
 };
 try{
  for(const offset of [15,30])await review(await submit('ENTRY_BOUNDARY',add(raw.start,offset),add(raw.finish,-offset)));
  for(const offset of [2,3])await review(await submit('BREAK_BOUNDARY',add(rawBreak.start,offset),add(rawBreak.finish,-offset)));
  const pendingEntry=await submit('ENTRY_BOUNDARY',add(raw.start,35),add(raw.finish,-35));
  const pendingBreak=await submit('BREAK_BOUNDARY',add(rawBreak.start,4),add(rawBreak.finish,-4));
  const [canonical]=await q('SELECT start_at::text AS start,end_at::text AS finish FROM nevora_effective_time_entries WHERE time_entry_id=$1',[entryId]);
  const [canonicalBreak]=await q('SELECT start_at::text AS start,end_at::text AS finish FROM nevora_effective_break_entries WHERE break_entry_id=$1',[breakId]);
  const response=await owner.request.get(app.url+'/api/manager/time-corrections',{headers});
  const snapshot=await response.json();assert.equal(snapshot.state,'ready');
  for(const [id,value] of [[pendingEntry,canonical],[pendingBreak,canonicalBreak]]){
   const item=snapshot.requests.find(r=>r.id===id);assert(item);
   assert.equal(item.context.state,'confirmed');assert.equal(item.context.sourceKind,'ADJUSTMENT');
   assert.equal(Temporal.Instant.compare(item.context.startAt,value.start),0);assert.equal(Temporal.Instant.compare(item.context.endAt,value.finish),0);
   assert.equal(item.context.totalDecisions,2);assert.equal(item.baseChanged,false);
   assert(item.context.decisions.every(d=>d.status==='APPROVED'));
  }
  observations.comparison={raw,rawBreak,canonical,canonicalBreak,requests:snapshot.requests.filter(r=>[pendingEntry,pendingBreak].includes(r.id))};
  stage='manager-initial';await mp.goto(app.url+'/app/timecards/corrections',{waitUntil:'networkidle'});
  await mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first().waitFor();
  assert.equal(await mp.locator('.manager-correction-row').filter({hasText:name}).getByText('Current effective',{exact:true}).count(),2);
  await shots(mp,'.manager-corrections','multiple-supersessions');
  // Nov 1 upscale: a page that replaces its loading placeholder fades in over 150ms (corp.css c-arrive, opacity only).
  // Measure once every finite animation on the corrections and their ancestors has finished, in settled colours.
  // In WebKit the comparison text was sometimes missing when measured right after the screenshots (an empty list, three
  // times, while the review list renews in the background); measure again for up to 10 s, and name what is on screen.
  const settle=()=>mp.locator('.manager-corrections').evaluate(root=>new Promise((done,fail)=>{
   const deadline=Date.now()+5000,nodes=[...root.querySelectorAll('*'),root];for(let node=root.parentElement;node;node=node.parentElement)nodes.push(node);
   const settled=()=>nodes.every(el=>el.getAnimations().every(animation=>!Number.isFinite(animation.effect?.getComputedTiming().endTime)||(!animation.pending&&animation.playState==='finished')));
   const poll=()=>settled()?done():Date.now()>deadline?fail(new Error('Correction animations did not settle within 5 s')):requestAnimationFrame(poll);poll();
  }));
  const measure=async()=>{await settle();return mp.locator('.manager-corrections').evaluate(root=>{
   const rgb=value=>value.match(/[\d.]+/g).map(Number);
   const luminance=colour=>rgb(colour).slice(0,3).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
   return [...root.querySelectorAll('.correction-comparison :is(small,strong),.correction-context-zone,.correction-prior-decisions :is(p,strong,span)')].map(el=>{
    const foreground=getComputedStyle(el).color;let background='rgb(255, 255, 255)',opacity=1,foundBackground=false;
    for(let node=el;node;node=node.parentElement){const s=getComputedStyle(node);opacity*=Number(s.opacity);const c=rgb(s.backgroundColor);if(!foundBackground&&(c.length===3||c[3]===1)){background=s.backgroundColor;foundBackground=true;}}
    const a=luminance(foreground),b=luminance(background);
    return {foreground,background,opacity,ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)};
   });
  });};
  let contrast=await measure();
  for(const deadline=Date.now()+10000;!contrast.length&&Date.now()<deadline;contrast=await measure())await mp.waitForTimeout(250);
  observations.contrast=contrast;
  assert(contrast.length>0,'Correction comparison text must be on screen to measure its contrast: '+JSON.stringify(await mp.locator('.manager-corrections').evaluate(root=>({rows:root.querySelectorAll('.manager-correction-row').length,comparisons:root.querySelectorAll('.correction-comparison').length,busy:root.getAttribute('aria-busy'),text:root.textContent.replace(/\s+/g,' ').trim().slice(0,160)}))));
  assert(contrast.every(pair=>pair.opacity===1&&pair.ratio>=4.5),'Correction text must be opaque at 4.5:1 or more: '+JSON.stringify(contrast.filter(pair=>!(pair.opacity===1&&pair.ratio>=4.5))));

  observations.keyboard.push({stage:'employee-before-foreground',employeeFocused:await ep.evaluate(()=>document.hasFocus()),managerFocused:await mp.evaluate(()=>document.hasFocus())});
  stage='employee-foreground';await ep.bringToFront();assert(await ep.evaluate(()=>document.hasFocus()),'Employee native keyboard page must be foreground');
  observations.keyboard.push({stage:'employee-after-foreground',employeeFocused:await ep.evaluate(()=>document.hasFocus())});
  // Corporate Time (Release 1): the day's row opens its punches; "Request a correction" opens Fix my time for that entry.
  // Time lists only this week (Monday to Sunday) and a recorded entry belongs to the day it starts. The overnight fixture
  // starts two days ago, so on a Monday or Tuesday its row is in last week's Past timecards, not on Time.
  const entryDate=Temporal.Instant.from(raw.start).toZonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString();
  const thisWeek=weekStartFor(Temporal.Now.plainDateISO('America/Puerto_Rico').toString());
  const entryWeek=weekStartFor(entryDate),fromCards=entryWeek<thisWeek;
  observations.entryPath={entryDate,thisWeek,view:fromCards?'cards':'records'};
  await ep.goto(app.url+(fromCards?`/app/my-time?view=cards&start=${entryWeek}&end=${addDays(entryWeek,6)}`:'/app/my-time'),{waitUntil:'networkidle'});
  const entryRow=hoursPage(ep,fromCards?'cards':'records').locator('a[href*="entry='+entryId+'"]:visible');
  const nativeRouteDeadline=performance.now()+15000;
  await entryRow.focus();await entryRow.press('Enter');
  await ep.waitForURL(url=>url.searchParams.get('entry')===entryId);
  const trigger=ep.getByRole('link',{name:'Request a correction',exact:true});await trigger.waitFor();
  observations.keyboard.push({stage:'entry-route-heading-focus',state:await waitForD2HoursRouteFocus(ep.locator('.c-hours :is(#hours-title,#b-hours-title):visible'),entryId,nativeRouteDeadline)});
  await trigger.focus();observations.keyboard.push({stage:'trigger-focus',state:await trigger.evaluate(e=>({documentFocused:document.hasFocus(),linkFocused:document.activeElement===e,activeTag:document.activeElement?.tagName}))});assert(await trigger.evaluate(e=>document.hasFocus()&&document.activeElement===e),'Correction trigger must have native foreground focus');await trigger.press('Enter');
  await ep.waitForURL(url=>url.searchParams.get('edit')==='entry:'+entryId);
  const form=fixForm(ep);await form.waitFor();
  await assertDefaults(canonical,'Entry');
  await employeeShots('.c-hours','employee-effective-defaults');
  await whatToFix(ep,'Break').click();await ep.waitForURL(url=>url.searchParams.get('edit')===`break:${entryId}:${breakId}`);await form.waitFor();
  await assertDefaults(canonicalBreak,'Break');
  await employeeShots('.c-hours','break-effective-defaults');
  // Keyboard: from the chosen "What to fix" option, Tab reaches the Day field with a visible focus ring.
  const chosen=form.getByRole('radio',{checked:true});await chosen.focus();await chosen.press('Tab');
  const focusDetails=()=>ep.evaluate(()=>{const el=document.activeElement,s=getComputedStyle(el);return {tag:el.tagName,name:el.getAttribute('name'),label:el.labels?.[0]?.textContent,outlineStyle:s.outlineStyle,outlineWidth:s.outlineWidth,focusVisible:el.matches(':focus-visible')};});
  let focus=await focusDetails();observations.keyboard.push({transition:'What to fix → Tab',focus});
  if(focus.name!=='startDate'){await chosen.focus();await chosen.press('Alt+Tab');focus=await focusDetails();observations.keyboard.push({transition:'What to fix → Alt+Tab',focus});}
  const focusShot=join(evidence,`${engine}-ui-native-date-focus.png`);await ep.screenshot({path:focusShot,fullPage:true});report.screenshots.push(focusShot);
  assert.equal(focus.name,'startDate',`${engine} Day field keyboard reachability`);
  // Actual visible focus is the contract.
  assert.equal(focus.outlineStyle,'solid');assert(parseFloat(focus.outlineWidth)>=2);
  observations.keyboard.push({stage:'manager-before-foreground',employeeFocused:await ep.evaluate(()=>document.hasFocus()),managerFocused:await mp.evaluate(()=>document.hasFocus())});
  stage='manager-return';const priorRequest=requestSequence,refreshDeadline=performance.now()+15000;
  const freshRsc=mp.waitForResponse(response=>{const request=response.request(),url=new URL(request.url());return url.origin===app.url&&url.pathname==='/app/timecards/corrections'&&request.headers().rsc==='1'&&(requests.get(request)??0)>priorRequest;});
  const freshCorrections=mp.waitForResponse(response=>{const request=response.request(),url=new URL(request.url());return url.origin===app.url&&url.pathname==='/api/manager/time-corrections'&&request.method()==='GET'&&(requests.get(request)??0)>priorRequest;});
  const [,foregroundResponse,correctionResponse]=await Promise.all([mp.bringToFront(),freshRsc,freshCorrections]);await finishD2ForegroundRecovery(foregroundResponse,correctionResponse,[pendingEntry,pendingBreak],refreshDeadline);
  assert(await mp.evaluate(()=>document.hasFocus()),'Manager native keyboard page must be foreground');
  observations.keyboard.push({stage:'manager-return',state:await mp.evaluate(()=>({visibility:document.visibilityState,focused:document.hasFocus(),routeState:document.querySelector('.portal-route-state h2')?.textContent??null,correctionRows:document.querySelectorAll('.manager-correction-row').length}))});
  // Foreground return starts a protected RSC recovery. Finish that tested
  // recovery before a separate hard reload, so the driver cannot cancel it.
  await mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first().waitFor();
  await mp.waitForLoadState('networkidle');
  const recoveryDeadline=performance.now()+15000;
  const quiescent=await waitForD2RscQuiescence(()=>({pending:managerRscRequests.size,version:managerRscVersion}),recoveryDeadline);
  assert.equal(await mp.locator('.manager-correction-row').filter({hasText:name}).count(),2);
  assert.equal(managerRscRequests.size,0,'Observed foreground RSC requests must be drained at the reload boundary');
  await Promise.all(consoleDetails);const beforeReload=unexpectedD2Runtime(observations);assert.deepEqual(beforeReload.runtime,[]);assert.deepEqual(beforeReload.console,[],'Foreground recovery must not emit a JavaScript exception');
  assert.equal(managerRscRequests.size,0,'Foreground RSC must remain drained after console extraction');
  assert.equal(managerRscVersion,quiescent.version,'A new foreground recovery cannot cross the reload boundary');
  record({role:'manager',event:'foreground-recovery-ready',pendingRscRequests:managerRscRequests.size,rscVersion:quiescent.version,quietMs:500,freshRscRequestId:requests.get(foregroundResponse.request()),freshCorrectionRequestId:requests.get(correctionResponse.request())});
  await mp.goto(app.url+'/app/timecards/corrections',{waitUntil:'networkidle'});
  const approve=mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first();await approve.waitFor();await approve.focus();
  const managerFocus=await approve.evaluate(el=>({active:document.activeElement===el,outlineStyle:getComputedStyle(el).outlineStyle,outlineWidth:getComputedStyle(el).outlineWidth}));
  assert(managerFocus.active);assert.equal(managerFocus.outlineStyle,'solid');assert(parseFloat(managerFocus.outlineWidth)>=2);observations.keyboard.push({role:'manager',focus:managerFocus});

  // Cleared states use real lifecycle events and preserve the authoritative count.
  stage='offline';phase='offline';await owner.setOffline(true);await mp.evaluate(()=>{window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('blur'));});await mp.getByRole('heading',{name:'You’re offline',exact:true}).waitFor();await safePause('offline','.c-route-state [data-b-state]');await shots(mp,'.c-route-state [data-b-state]','offline');
  await owner.setOffline(false);await mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first().waitFor();phase='normal';checked(`${engine}: offline → online protected refresh`);
  stage='pagehide-pageshow';await mp.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await mp.getByRole('heading',{name:'View paused',exact:true}).waitFor();await safePause('pagehide','.c-route-state [data-b-state]');
  await mp.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first().waitFor();
  stage='hidden-visible';await mp.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await mp.locator('.manager-correction-row').first().waitFor({state:'detached'});await safePause('hidden','main');assert.equal(await mp.getByRole('heading',{name:'View paused',exact:true}).count(),0);
  await mp.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
  await mp.getByRole('button',{name:`Approve correction for ${name}`,exact:true}).first().waitFor();

  // A visible-window focus checks authority without replacing a healthy private queue.
  stage='visible-window-focus';
  const focusRead=mp.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/time-corrections'&&response.request().method()==='GET');
  await mp.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
  assert.equal((await focusRead).status(),200);
  assert.equal(await mp.locator('.manager-correction-row').count(),2);
  checked(`${engine}: visible-window focus preserves both pending rows`);
  const restorePage=()=>mp.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
  const recoverQueue=async label=>{
   const button=mp.getByRole('button',{name:'Try again',exact:true});await button.waitFor();
   await button.focus();const focus=await button.evaluate(el=>({active:document.activeElement===el,outlineStyle:getComputedStyle(el).outlineStyle,outlineWidth:getComputedStyle(el).outlineWidth}));
   assert(focus.active);assert.equal(focus.outlineStyle,'solid');assert(parseFloat(focus.outlineWidth)>=2);
   const beforePosts=managerDecisionPosts,prior=requestSequence,deadline=performance.now()+15000;
   const fresh=mp.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/time-corrections'&&response.request().method()==='GET'&&(requests.get(response.request())??0)>prior);
   const [,response]=await Promise.all([button.press('Enter'),fresh]);
   await runBeforeRecoveryDeadline(async()=>{
    assert.equal(response.status(),200);await finishResponseByDeadline(response,deadline);const body=await response.json();assert.equal(body.state,'ready');
    assert.deepEqual(body.requests.filter(r=>[pendingEntry,pendingBreak].includes(r.id)).map(r=>r.id).sort(),[pendingEntry,pendingBreak].sort());
    for(const id of [pendingEntry,pendingBreak])await mp.locator(`[id="correction-${id}"]`).waitFor();
   },deadline);
   assert.equal(managerDecisionPosts,beforePosts,'Read retry must not send a correction decision');
   assert.deepEqual((await q('SELECT id FROM nevora_pending_time_corrections WHERE employee_id=$1 ORDER BY id',[employeeId])).map(r=>r.id),[pendingEntry,pendingBreak].sort());
   observations.readRecoveries??=[];observations.readRecoveries.push({label,keyboard:'Enter',focus,status:response.status(),pendingIds:[pendingEntry,pendingBreak],decisionPosts:managerDecisionPosts-beforePosts});
   checked(`${engine}: ${label} → Try again restores both pending records without a write`);
  };
  stage='delayed-read';let release;const delayed=new Promise(resolve=>{release=resolve;});
  const heldHandlers=[],heldErrors=[];let cancelledHeldReads=0;
  const delayRoute=route=>{
   const handled=(async()=>{
    if(route.request().method()==='GET')await delayed;
    if(route.request().failure()){cancelledHeldReads++;return;}
    try{await route.continue();}catch(error){if(route.request().failure())cancelledHeldReads++;else heldErrors.push(String(error));}
   })();heldHandlers.push(handled);return handled;
  };
  await mp.route('**/api/manager/time-corrections',delayRoute);
  await restorePage();
  await mp.getByText('Loading correction requests',{exact:true}).waitFor();await shots(mp,'.manager-corrections','loading');
  // Keep the transport held until the actual 10 s abandonment. This regression must always exercise customer recovery.
  await mp.getByText('Correction requests unavailable',{exact:true}).waitFor();observations.delayedRead='abandoned';
  await safePause('abandoned read');release();await Promise.all(heldHandlers);assert.deepEqual(heldErrors,[]);
  observations.cancelledHeldReads=cancelledHeldReads;await mp.unroute('**/api/manager/time-corrections',delayRoute);
  await recoverQueue('abandoned read');
  const unavailable=route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({state:'unavailable',reason:'read_failed'})});
  stage='injected-503';phase='injected-503';await mp.route('**/api/manager/time-corrections',unavailable);observations.injectedFailures.push('503 protected correction read');
  await restorePage();await mp.getByText('Correction requests unavailable',{exact:true}).waitFor();await safePause('read failure');await shots(mp,'.manager-corrections','unavailable');
  // The new action remains readable and reachable at doubled text size on a small phone.
  await mp.setViewportSize({width:320,height:844});
  await mp.evaluate(()=>document.documentElement.style.fontSize='200%');
  await shots(mp,'.manager-corrections','unavailable-200-text',[320]);
  const require=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??import.meta.url);
  await mp.addScriptTag({content:require('axe-core').source});
  const axe=await mp.evaluate(()=>window.axe.run(document.querySelector('.manager-corrections'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
  observations.recoveryAccessibility={violations:axe.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),passes:axe.passes.length};assert.deepEqual(observations.recoveryAccessibility.violations,[]);
  await mp.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await mp.unroute('**/api/manager/time-corrections',unavailable);await recoverQueue('503 read');
  phase='normal';
  stage='malformed-context';const malformed=route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...snapshot,requests:snapshot.requests.map(r=>({...r,context:{state:'confirmed',sourceKind:'ADJUSTMENT',startAt:'invalid'}}))})});
  await mp.route('**/api/manager/time-corrections',malformed);observations.injectedFailures.push('Malformed protected effective context');
  await restorePage();await mp.getByText('Correction requests unavailable',{exact:true}).waitFor();await safePause('malformed context');
  await mp.unroute('**/api/manager/time-corrections',malformed);await recoverQueue('malformed read');
  stage='stale-source';await q('UPDATE time_entries SET version=version+1 WHERE id=$1',[entryId]);
  await restorePage();
  /* B7 wording (NV-020) */await mp.getByText('The timecard changed after this request. Check the current times before deciding.',{exact:true}).first().waitFor();
  await shots(mp,'.manager-corrections','stale');
  // Declines do not consume stale-source approval authority; keyboard Enter is real.
  for(let i=0;i<2;i++){
   const decline=mp.getByRole('button',{name:`Decline correction for ${name}`,exact:true}).first();await decline.focus();await decline.press('Enter');
   // Jose (Nov 21, 2026): Decline asks first. Enter opened the question (.b-ask.manager-correction-ask, "Decline this
   // correction?"); its commit carries the same name, and Enter on it declines.
   const ask=mp.locator('.b-ask.manager-correction-ask');await ask.getByText('Decline this correction?',{exact:true}).waitFor();
   const commit=ask.getByRole('button',{name:`Decline correction for ${name}`,exact:true});await commit.focus();await commit.press('Enter');
   await mp.locator('.manager-corrections-notice[data-result]').getByText('Correction declined',{exact:true}).waitFor();
   await mp.waitForFunction(n=>document.querySelectorAll('.manager-correction-row').length===n,1-i);
   const focusTarget=mp.locator(i===0?'.manager-correction-row':'.manager-corrections-notice[data-result]');
   await mp.waitForFunction(selector=>document.activeElement===document.querySelector(selector),i===0?'.manager-correction-row':'.manager-corrections-notice[data-result]');
   assert(await focusTarget.evaluate(el=>document.activeElement===el));
   observations.keyboard.push({stage:'after-decision',remaining:1-i,target:i===0?'next pending row':'result notice',focused:true});
  }
  checked(`${engine}: keyboard declines restore focus to the next pending row then result notice`);
  // A user who moves away while the decision is pending keeps that chosen destination.
  const extra=await submit('ENTRY_BOUNDARY',add(raw.start,36),add(raw.finish,-36));await restorePage();
  const extraRow=mp.locator(`[id="correction-${extra}"]`);await extraRow.waitFor();
  await extraRow.getByRole('button',{name:`Decline correction for ${name}`,exact:true}).press('Enter');
  let releaseDecision,decisionStarted;const heldDecision=new Promise(resolve=>releaseDecision=resolve),decisionSeen=new Promise(resolve=>decisionStarted=resolve);
  const holdDecision=async route=>{if(route.request().method()==='POST'){decisionStarted();await heldDecision;}await route.continue();};
  await mp.route('**/api/manager/time-corrections',holdDecision);
  const extraCommit=extraRow.locator('.b-ask').getByRole('button',{name:`Decline correction for ${name}`,exact:true});await extraCommit.focus();await extraCommit.press('Enter');await decisionSeen;
  const elsewhere=mp.locator('a[href="/app/timecards"]').filter({visible:true}).first();await elsewhere.focus();assert(await elsewhere.evaluate(el=>document.activeElement===el));
  const completedRead=mp.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/time-corrections'&&response.request().method()==='GET');
  releaseDecision();assert.equal((await completedRead).status(),200);await extraRow.waitFor({state:'detached'});await mp.getByText('Correction declined',{exact:true}).waitFor();
  await mp.getByText('Loading correction requests',{exact:true}).waitFor({state:'hidden'});
  assert(await elsewhere.evaluate(el=>document.activeElement===el),'A completed correction must not steal a user-selected focus destination');
  await mp.unroute('**/api/manager/time-corrections',holdDecision);
  observations.keyboard.push({stage:'decision-focus-moved-away',preserved:true});checked(`${engine}: decision completion preserves focus moved elsewhere`);
  assert.equal((await q('SELECT count(*)::int AS count FROM nevora_pending_time_corrections WHERE employee_id=$1',[employeeId]))[0].count,0);
  const emptyPage=await owner.newPage();emptyPage.setDefaultTimeout(15000);
  try{
   await emptyPage.goto(app.url+'/app/timecards/corrections',{waitUntil:'networkidle'});
   await emptyPage.getByText('Nothing to fix',{exact:true}).waitFor();await shots(emptyPage,'.manager-corrections','confirmed-empty');
  }finally{await emptyPage.close();}
  observations.keyboard.push({decisions:'two declines activated with Enter'});
  stage='completed-history';await ep.goto(app.url+'/app/my-time?view=corrections&filter=decided',{waitUntil:'networkidle'});await hoursPage(ep,'corrections').getByRole('list',{name:'Decisions',exact:true}).getByText('Declined',{exact:true}).first().waitFor();await employeeShots('.c-hours','completed-history');
  // Restore only this disposable version mutation to compare untouched raw evidence.
  await q('UPDATE time_entries SET version=version-1 WHERE id=$1',[entryId]);
  assert.deepEqual((await q('SELECT clock_in_at::text AS start,clock_out_at::text AS finish,device_id,schedule_context,version FROM time_entries WHERE id=$1',[entryId]))[0],raw);
  assert.deepEqual((await q('SELECT break_start_at::text AS start,break_end_at::text AS finish,break_type_id,break_type_snapshot,version FROM break_entries WHERE id=$1',[breakId]))[0],rawBreak);
  assert.equal((await q('SELECT count(*)::int AS count FROM time_correction_adjustments WHERE employee_id=$1',[employeeId]))[0].count,4);
  const unrelated=await owner.request.get(app.url+'/api/employee/time-corrections',{headers});assert.equal(unrelated.status(),403);
  stage='authority-denied';phase='authority-denied';await q("UPDATE employees SET role='LEAD' WHERE id='QAOWNER'");
  await mp.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});await mp.locator('.manager-corrections').waitFor({state:'detached'});assert.equal(await mp.locator('.manager-correction-row').count(),0);
  assert.equal((await owner.request.get(app.url+'/api/manager/time-corrections',{headers})).status(),403);
  await q("UPDATE employees SET role='OWNER' WHERE id='QAOWNER'");
  // Proven browser navigation events remain recorded separately; window/React
  // exceptions and unproven native failures remain fatal.
  await Promise.all(consoleDetails);
  observations.navigationCancellations=observations.runtime.filter(d2NavigationCancellation);
  const unexpected=unexpectedD2Runtime(observations);
  observations.unexpectedRuntime=unexpected.runtime;observations.unexpectedConsole=unexpected.console;
  assert.deepEqual(observations.unexpectedRuntime,[]);
  assert.deepEqual(observations.unexpectedConsole,[],'React-handled JavaScript exceptions remain fatal');
  // Unclassified page events still pass through the existing D2 injected-fault
  // and foreground-read policy above; genuine window exceptions have no exemption.
  assertWindowClean();
  checked(`${engine}: 006 canonical comparisons/defaults/history, 008 lifecycle states and privacy`);
 }catch(error){
  observations.failureState=await mp.evaluate(()=>({visibility:document.visibilityState,focused:document.hasFocus(),routeState:document.querySelector('.portal-route-state h2')?.textContent??null,correctionRows:document.querySelectorAll('.manager-correction-row').length,correctionStatus:document.querySelector('.manager-corrections-empty')?.textContent??null})).catch(()=>null);
  await mp.screenshot({path:join(evidence,`${engine}-ui-manager-failure.png`),fullPage:true}).catch(()=>{});throw error;
 }finally{cell.setPhase('context-close');await employee.close();await owner.close();}
 assertWindowClean();
}
