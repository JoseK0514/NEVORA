import {verifyReportDirectEntry} from './report-direct-entry-browser-check.mjs';
import {registerTestTablet, saveClockerPin} from './clocker-browser-setup.mjs';
import {publishScheduleWithRevision} from '../src/test/integration/management-api.ts';
import {boundCorrectionPost} from './phase-d-correction-http-fixture.mjs';
import {observePinReadiness,pinFailureCategory,runPinDiagnosticObservation} from './clocker-pin-readiness-diagnostic.mjs';
import {safeBrowserFailure} from './release-browser-diagnostics.mjs';
import {observeDocumentNavigation,observeWindowExceptions,verifyNavigationFetchDiagnostic} from './browser-navigation-diagnostic.mjs';
import {observeRscCaughtErrors} from './rsc-caught-error-observer.mjs';
import {verifyRscCaughtErrorDiagnostic} from './rsc-caught-error-diagnostic.mjs';
import {finalizeRoleRedirectDiagnostics,projectFrameworkNativeDiagnostic} from './role-redirect-diagnostic.mjs';
import {openPeriodReports,reportNavigationStage,reportNavigationObservation} from './phase-d-report-navigation.mjs';
import {verifyReportRecoveryNavigation} from './scoped-navigation-browser-check.mjs';
import {waitForPortalReady} from './browser-render-readiness.mjs';
import {measurePointerTarget} from './browser-pointer-target.mjs';
import {readVisibleInboxCards} from './phase-d-inbox-browser-support.mjs';
import {finishResponseByDeadline,runBeforeRecoveryDeadline} from './browser-response-deadline.mjs';
import {parseCurrentTimecards} from '../src/lib/timecards/client.ts';
import {projectReports} from '../src/lib/reports/project.ts';
import {verifyExportReply} from '../src/lib/payroll-export/client.ts';
import {stableExportJson} from '../src/lib/payroll-export/json.ts';
import {observeEmployeeHoursReturn} from './employee-hours-return-diagnostic.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createOwnedNextApp} from '../src/test/integration/owned-next-app.ts';
import {seedOwnedApp,assignOwnedManagerCompanyAccess,grantOwnedManagerWorkforcePermission,TEST_PASSWORD} from '../src/test/integration/owned-app-fixture.ts';
import {hashPassword} from '../src/lib/auth/password.ts';
import {createOwnedSmtp} from '../src/test/integration/owned-smtp.ts';
const evidence=resolve(process.env.PHASE_D_EVIDENCE_DIR??join(homedir(),'.codex/visualizations/nevora-phase-d-d3-d8'));
await mkdir(evidence,{recursive:true});
const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json'));
const {chromium,webkit}=runtime('playwright');
const checkpoint=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
const dirty=execFileSync('git',['status','--porcelain=v1'],{encoding:'utf8'}).trim();
if(process.env.PHASE_D_EXPECTED_SHA){assert.equal(checkpoint,process.env.PHASE_D_EXPECTED_SHA);assert.equal(dirty,'','Exact candidate browser verification requires a clean worktree');}
const report={checkpoint,tree,sourceClean:dirty==='',checks:[],errors:[],networkCancellations:[],screenshots:[],recovery:[],runtimeDiagnostics:[],windowExceptions:[],caughtRscErrors:[],omittedCaughtRscErrors:0,limitations:['Owned local runtime is not hosted verification.','Chromium/WebKit automation is not physical-device or screen-reader acceptance.']};
const runtimeStarted=performance.now();
async function waitUntil(test){const deadline=Date.now()+15000;while(!test()){if(Date.now()>deadline)throw Error('Expected browser request did not arrive');await new Promise(resolve=>setTimeout(resolve,10));}}
async function waitUntilAsync(test){const deadline=Date.now()+15000;while(!await test()){if(Date.now()>deadline)throw Error('Expected UI state did not arrive');await new Promise(resolve=>setTimeout(resolve,10));}}
const checked=name=>{report.checks.push(name);console.log('[Phase D browser] PASS '+name);};
let app,smtp,currentPage,recoveryEmployee,lifecycle='setup';const browsers=[],pinDiagnostics=[],hoursReturnDiagnostics=[];
const url='/app/timecards?start=2026-09-21&end=2026-09-27';
async function issueAssistedRecovery(page,employeeId,attestation){
 await page.getByLabel('Employee ID',{exact:true}).fill(employeeId);
 await page.getByRole('combobox',{name:'How you checked',exact:true}).selectOption('other');
 await page.getByRole('textbox',{name:'Describe how you checked',exact:true}).fill(attestation);
 await page.getByRole('switch',{name:'I confirmed who they are',exact:true}).check();
 await page.getByRole('button',{name:'Make reset link',exact:true}).click();
 await page.getByRole('button',{name:'Show code',exact:true}).click();
 await page.getByLabel('Reset code',{exact:true}).waitFor();
 assert(await page.getByLabel('Reset code',{exact:true}).evaluate(e=>e.readOnly),'Issued proof remains read-only and explicitly disclosed');
 return page.getByLabel('Reset code',{exact:true}).inputValue();
}
try{
  smtp=await createOwnedSmtp();
  const q=(text,values=[])=>app.database.executor.query({text,values});
  const password=await hashPassword(TEST_PASSWORD);
  const prepared=[];
  async function prepareEngine(engine){
    app=await createOwnedNextApp(evidence,{clockerPinKey:"3d".repeat(32),clockerPunchEnabled:true,recoverySmtpPort:smtp.port});
    for(const path of ['/app/inbox','/app/settings/clocker','/app/clocker-recovery','/app/schedule']){const response=await fetch(app.url+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});assert.equal(response.status,307);assert.equal(new URL(response.headers.get('location'),app.url).pathname,'/login');await response.text();prepared.push({engine,path,status:response.status});}
    await writeFile(join(evidence,'route-preparation-report.json'),JSON.stringify(prepared,null,2));
    await seedOwnedApp(app.database.executor);
    for(const [id,first,role] of [['D3-E','Avery','EMPLOYEE'],['D3-M','Morgan','MANAGER'],['D3-L','Taylor','LEAD']]){
      await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES($1,$2,'Period QA','555-0300',$3,'loc-1')",[id,first,role]);
      await q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)',[id,password]);
      await q("INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",[id]);
    }
    await q("INSERT INTO clocker_devices(id,location_id,name,active) VALUES('d3-device','loc-1','Fictional D3 tablet',true)");
    await assignOwnedManagerCompanyAccess(app.database.executor,'D3-M');
    await grantOwnedManagerWorkforcePermission(app.database.executor,'D3-M','loc-1','REVIEW_TIME_EXCEPTION');
    await grantOwnedManagerWorkforcePermission(app.database.executor,'D3-M','loc-1','APPROVE_LEAVE');
    await q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('D3-UI','D3-E','loc-1','d3-device','2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT',1)");
    await q("INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at) VALUES('D3-UI-B','D3-UI','2026-09-22T16:00:00Z','2026-09-22T16:30:00Z')");
    // Current Weeks rows link only when a week actually has recorded time.
    await q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES('D3-LATER','D3-E','loc-1','d3-device','2026-09-29T12:00:00Z','2026-09-29T20:00:00Z','CLOCKED_OUT',1)");
  }
  const engineName=id=>'Portal '+id;
  async function context(browser,id){
    const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
    await observeWindowExceptions(context,(page,kind)=>{
      report.errors.push(engineName(id)+': window '+kind);
      report.windowExceptions.push({portal:id,lifecycle,elapsedMs:Math.round(performance.now()-runtimeStarted),reportControl:reportNavigationStage(page),kind});
    });
    await observeRscCaughtErrors(context,(page,metadata)=>{
      if(report.caughtRscErrors.length>=64){report.omittedCaughtRscErrors++;return;}
      report.caughtRscErrors.push({portal:id,lifecycle,monotonicMs:Math.round(performance.now()),reportControl:reportNavigationStage(page),...metadata});
    });
    await context.route('**/*',route=>{const target=new URL(route.request().url());return ['http:','https:'].includes(target.protocol)&&target.origin!==app.url?route.abort():route.continue();});
    // Lifecycle record: window events, the access frame's state and the page body's identity (a remount replaces it).
    // settled() reads it; a failure reports it.
    await context.addInitScript(()=>{
      const log=[];let frame,body;window.__nevoraLifecycle=log;window.__nevoraQuietSince=Date.now();
      const note=(kind,detail)=>{window.__nevoraQuietSince=Date.now();if(log.length<300)log.push({at:Date.now(),kind,detail,focused:document.hasFocus(),visibility:document.visibilityState});};
      for(const type of ['blur','focus','pagehide','pageshow','online','offline','storage'])window.addEventListener(type,event=>{if(event.target===window)note(type,event.persisted);},true);
      document.addEventListener('visibilitychange',()=>note('visibility'),true);
      new MutationObserver(()=>{const state=document.querySelector('.portal-route-state h2')?.textContent??'ready',page=document.querySelector('[data-nv-page]');if(state!==frame){frame=state;note('frame',state);}if(page!==body){body=page;note('page',page?'mounted':'none');}}).observe(document,{subtree:true,childList:true});
    });
    const page=await context.newPage();currentPage=page;const documentNavigation=observeDocumentNavigation(page,()=>app.url);page.setDefaultTimeout(15000);page.on('pageerror',error=>{
      if(error.message.endsWith('due to access control checks.')&&error.message.includes(new URL(app.url).host+'/api/'))report.networkCancellations.push(engineName(id)+': '+error.message);
      else{
       const errorIndex=report.errors.length,navigationObservation=reportNavigationObservation(page);
       report.errors.push(engineName(id)+': '+error.message);
       report.runtimeDiagnostics.push({portal:id,lifecycle,errorIndex,monotonicMs:navigationObservation?.monotonicMs??Math.round(performance.now()),elapsedMs:Math.round(performance.now()-runtimeStarted),reportControl:reportNavigationStage(page),nativeFetchName:error.name==='Fetch API cannot load http',framework:projectFrameworkNativeDiagnostic(error,app.url,id),navigationObservation,pendingDocumentNavigation:documentNavigation.pending(),documentNavigation:documentNavigation.snapshot(),afterCheck:report.checks.at(-1),route:new URL(page.url()).pathname.replace(/[A-Za-z0-9_-]{32,}/g,'[opaque]'),failure:safeBrowserFailure(error),stack:safeBrowserFailure({message:error.stack}).summary});
      }
    });
    await page.goto(app.url+'/login');await page.getByLabel('Employee ID',{exact:true}).fill(id);await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
    const landingSources=['D3-M','QAOWNER'].includes(id)?[{path:'/api/manager/today',method:'GET'},{path:'/api/manager/action-center',method:'POST'},{path:'/api/manager/clock-monitor',method:'GET'}]:[];
    const landingDeadline=performance.now()+15000;
    const landingReads=landingSources.map(async({path,method})=>{const response=await page.waitForResponse(response=>response.url()===app.url+path&&response.request().method()===method,{timeout:Math.max(1,landingDeadline-performance.now())});assert.equal(response.status(),200,'The actual protected landing read succeeds');await finishResponseByDeadline(response,landingDeadline);(report.landingReads??=[]).push({portal:id,path,method,status:response.status()});});
    await Promise.all([page.waitForURL(u=>u.pathname==='/app'),page.getByRole('button',{name:'Sign in',exact:true}).click(),...landingReads]);
    await waitForPortalReady(page);
    return {context,page};
  }
  // WebKit can deliver window lifecycle events after a download; the access frame then re-checks and remounts its page.
  // Act only once the page has been ready, with no lifecycle event or remount, for 750 ms.
  const settled=page=>page.waitForFunction(()=>!document.querySelector('.portal-route-state')&&Date.now()-window.__nevoraQuietSince>=750,null,{polling:100});
  for(const [engine,type] of [['chromium',chromium],['webkit',webkit]].filter(([name])=>!process.env.PHASE_D_QA_ENGINES||process.env.PHASE_D_QA_ENGINES.split(',').includes(name))){
    // Give each engine a fresh owned database. The timecard history and its
    // immutable accrual receipts can then keep their foreign key and guards.
    currentPage=undefined;
    if(app){await app.close();app=undefined;}
    await prepareEngine(engine);
    lifecycle='scenario';
    const browser=await type.launch({headless:true});browsers.push(browser);
    if(engine==='webkit'){
      report.navigationDiagnosticControl=await verifyNavigationFetchDiagnostic(browser);
      assert.equal(report.navigationDiagnosticControl.windowObserverVerified,true,'Window exception observation must catch the real thrown/rejected negative controls');
      report.rscCaughtErrorControl=await verifyRscCaughtErrorDiagnostic(browser);
      assert.equal(report.rscCaughtErrorControl.observerVerified,true,'Caught RSC error observation must retain both network and processing controls without suppressing console output');
    }
    await verifyReportDirectEntry({browser,app,engine,report,evidence,openContext:context,managerId:'D3-M'});
    const {context:employee,page:ep}=await context(browser,'D3-E');await ep.goto(app.url+url);
    // Corporate Time (Release 1 board E-PastTimecards, Oct 30): an Employee's /app/timecards hands the chosen period over to
    // Time's pushed "Past timecards" page (/app/my-time?view=cards) on every screen. The period card carries the recorded
    // total and its breaks; each day row opens that day's punches, where "Request a correction" lives.
    const cardsUrl='/app/my-time?view=cards&start=2026-09-21&end=2026-09-27',periodCard=ep.locator(':is(#hours-timecard,#b-hours-timecard):visible');
    const pastCards=async()=>{await ep.waitForURL(u=>u.pathname+u.search===cardsUrl);await ep.locator('.c-hours[data-hours-view="cards"][data-hours-state="ready"]').waitFor();await ep.getByRole('heading',{name:'Past timecards',exact:true,level:1}).waitFor();await periodCard.waitFor();const laterHref='/app/my-time?view=cards&start=2026-09-28&end=2026-10-04';const laterLink=ep.locator('#b-hours-weeks').getByRole('link').filter({has:ep.getByText('Sep 28–Oct 4',{exact:true})});await laterLink.waitFor();assert.equal(await laterLink.getAttribute('href'),laterHref,'The adjacent week retains its canonical destination');await laterLink.getByText('1 shift · Not approved yet',{exact:true}).waitFor();assert.equal((await laterLink.locator('.b-row__end [aria-hidden="true"]').innerText()).trim(),'8 h','The adjacent week has its actual seeded eight-hour total, not an unavailable read');};
    await pastCards();assert.equal(await periodCard.count(),1);
    assert.match(await periodCard.locator('.c-big,.eb-sum__big').locator('[aria-hidden="true"]:visible').innerText(),/^8\s*h$/);assert(await periodCard.getByText('Hours · includes 30 min of breaks',{exact:true}).isVisible());checked(engine+': employee self period and break totals');
    await periodCard.locator('a[href*="entry=D3-UI"]').click();await ep.waitForURL(u=>u.pathname==='/app/my-time'&&u.searchParams.get('entry')==='D3-UI');
    await ep.getByRole('heading',{name:'Punches',exact:true}).waitFor();await ep.getByRole('link',{name:'Request a correction',exact:true}).waitFor();
    // Every width measures the same Past timecards page: its Back link, the day row, and the period controls that replaced
    // the old date form (Nov 1 upscale M4: Later week first, earlier weeks as cards with Show earlier weeks, then Your
    // corrections; the Earlier week row is gone). Same target floor, same overflow rule.
    for(const width of [320,375,390,430,768,1024,1440]){
      // The hand-over is a client router.replace during load; leave the page first so the measured navigation is the only
      // one in flight, then wait for commit and the handed-over URL.
      await ep.goto('about:blank');
      await ep.setViewportSize({width,height:1000});
      await ep.goto(app.url+url,{waitUntil:'commit'});await pastCards();
      assert.match(await periodCard.locator('.c-big,.eb-sum__big').locator('[aria-hidden="true"]:visible').innerText(),/^8\s*h$/,'Every width keeps the recorded total');
      const geometry=await ep.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
        controls:[...document.querySelectorAll('.c-hours[data-hours-view="cards"] a,.c-hours[data-hours-view="cards"] button,.c-hours[data-hours-view="cards"] input')].map(e=>{const box=e.getBoundingClientRect(),style=getComputedStyle(e),after=getComputedStyle(e,'::after'),top=parseFloat(after.top),bottom=parseFloat(after.bottom),height=after.content!=='none'&&after.content!=='normal'&&after.position==='absolute'&&style.position!=='static'&&Number.isFinite(top)&&Number.isFinite(bottom)?Math.max(box.height,box.height-top-bottom):box.height;return {tag:e.tagName,type:e.getAttribute('type'),href:e.getAttribute('href'),label:e.getAttribute('aria-label')??e.textContent?.trim(),className:typeof e.className==='string'?e.className:'',height,visualHeight:box.height,width:box.width,display:style.display,visibility:style.visibility,minimum:style.minHeight,rendered:e.getClientRects().length>0&&style.visibility!=='hidden'&&style.visibility!=='collapse'};})}));
      // A phone-only disclosure stays in the shared tree but is display:none on desktop.
      // Preserve every raw node; the same target threshold applies to actual rendered controls.
      (report.employeeControlGeometry??=[]).push({engine,viewport:width,surface:'past-timecards',...geometry});
      await writeFile(join(evidence,'employee-control-geometry-report.json'),JSON.stringify({checkpoint:report.checkpoint,tree:report.tree,measurements:report.employeeControlGeometry},null,2));
      const rendered=geometry.controls.filter(control=>control.rendered);
      assert(geometry.scroll<=geometry.width+2,`${engine} ${width} page overflow`);for(const name of ['Show earlier weeks','Your correction requests'])assert(rendered.some(control=>control.label?.startsWith(name)),name+' period control is rendered');assert(rendered.some(control=>control.href?.includes('start=2026-09-28')),'The later week period control is rendered');assert(!rendered.some(control=>control.label?.startsWith('Earlier week')),'The Earlier week row is replaced by earlier week cards');assert(rendered.some(control=>control.href===cardsUrl+'&entry=D3-UI'&&/Tuesday, September 22\b/.test(control.label??'')),'The period day row is rendered');assert(rendered.every(control=>control.height>=43.5),`${engine} ${width} rendered period controls keep the existing target floor`);checked(`${engine}: employee geometry ${width}`);
    }
    {const nativeTab=process.platform==='darwin'&&engine==='webkit'?'Alt+Tab':'Tab';
     const back=ep.locator('.b-screen .b-back:visible');await back.focus();assert(await back.evaluate(e=>document.activeElement===e));await ep.keyboard.press(nativeTab);assert(await periodCard.getByRole('link',{name:/^(?:Tue,? (?:Sep )?22|Tuesday, September 22)\b/}).evaluate(e=>document.activeElement===e),'Tab moves from Time into the chosen week’s first day');
     const showEarlier=ep.getByRole('button',{name:'Show earlier weeks',exact:true});await showEarlier.focus();assert(await showEarlier.evaluate(e=>document.activeElement===e));await ep.keyboard.press(nativeTab);assert(await ep.getByRole('link',{name:/^Your correction requests/}).evaluate(e=>document.activeElement===e),'Tab moves from Show earlier weeks to Your corrections');assert.equal(await ep.getByRole('link',{name:/^Your correction requests/}).getAttribute('href'),'/app/my-time?view=corrections','The focused correction link retains its canonical destination');}checked(engine+': period keyboard focus');
    const {context:management,page:mp}=await context(browser,'D3-M');await mp.goto(app.url+url);
    const card=mp.getByRole('dialog');
    const timecardOpener=()=>mp.getByRole('button',{name:/^(Avery|Renamed) Period QA(?:\s|,|$)/});
    const openCard=async()=>{await timecardOpener().click();await card.getByRole('heading',{name:/^(Avery|Renamed) Period QA$/}).waitFor();};
    // Owner premium: Timecards has no standing Refresh button (it reads fresh on load), so the re-read is a page reload.
    const refreshCards=async()=>{await card.getByRole('button',{name:'Done',exact:true}).click();await mp.reload();await openCard();};
    // Corporate timecard detail (board O-TimecardDetail): the state is the pill beside the name (Approved reads "Ready to
    // finalize"; a reopened card in an ended week reads "Ready to approve"), and every transition is a revision in Earlier versions.
    const pillText={Approved:'Ready to finalize',Finalized:'Finalized',Reopened:'Ready to approve'};
    const cardState=async state=>{await card.locator('.c-tc-sheet__who').getByText(pillText[state],{exact:true}).waitFor();if(state==='Reopened')await card.locator('.c-tc-sheet__history h3').filter({hasText:/^Reopened$/}).last().waitFor({state:'attached'});};
    // Jose (Nov 21, 2026): Finalize asks first. The button opens the question in the sheet (timecards.tsx: DecisionAsk,
    // .b-ask.c-tc-ask, "Finalize <First>’s timecard?"); its own "Finalize timecard" is the commit.
    const finalizeCard=async()=>{await card.getByRole('button',{name:'Finalize timecard',exact:true}).click();const ask=card.locator('.b-ask.c-tc-ask');await ask.getByText(/^Finalize .+ timecard\?$/).waitFor();await ask.getByRole('button',{name:'Finalize timecard',exact:true}).click();};
    await openCard();
    await card.getByRole('button',{name:'Approve timecard',exact:true}).click();await cardState('Approved');
    await finalizeCard();await cardState('Finalized');
    const frozenRevisions=await q("SELECT to_jsonb(t) AS row FROM timecard_revisions t WHERE employee_id='D3-E' ORDER BY revision");
    const labels=await q("SELECT name,short_name FROM locations WHERE id='loc-1'");
    await q("UPDATE employees SET first_name='Renamed' WHERE id='D3-E'");await q("UPDATE locations SET name='Renamed historical location',short_name='Renamed' WHERE id='loc-1'");
    await refreshCards();await cardState('Finalized');
    await card.getByRole('button',{name:'Reopen',exact:true}).click();await card.getByLabel('Reason for reopening').fill('Fictional correction review needs a new revision.');await card.getByRole('button',{name:'Reopen timecard',exact:true}).click();await cardState('Reopened');
    assert.deepEqual(await q("SELECT to_jsonb(t) AS row FROM timecard_revisions t WHERE employee_id='D3-E' AND revision<=(SELECT max(revision)-1 FROM timecard_revisions WHERE employee_id='D3-E') ORDER BY revision"),frozenRevisions);
    await q("UPDATE employees SET first_name='Avery' WHERE id='D3-E'");await q("UPDATE locations SET name=$1,short_name=$2 WHERE id='loc-1'",[labels[0].name,labels[0].short_name]);
    await refreshCards();await cardState('Reopened');checked(engine+': D-AUD-001 actual reopen after employee/location labels change preserves finalized history');
    assert.match(await card.textContent(),/Earlier versions \(3\)/);checked(engine+': actual Manager approve-finalize-reopen with history');
    for(const width of [320,375,390,430,768,1024,1440]){
      await mp.setViewportSize({width,height:1000});
      const geometry=await mp.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('*')].filter(e=>getComputedStyle(e).display!=='none'&&(e.getBoundingClientRect().right+window.scrollX>document.documentElement.clientWidth+2||e.scrollWidth>e.clientWidth+2)).map(e=>({tag:e.tagName,class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,scroll:e.scrollWidth,client:e.clientWidth,minWidth:getComputedStyle(e).minWidth,whiteSpace:getComputedStyle(e).whiteSpace})).slice(-25)}));
      if(geometry.scroll>geometry.width+2)console.log(JSON.stringify({engine,viewport:width,managerGeometry:geometry}));
      assert(geometry.scroll<=geometry.width+2,`${engine} ${width} manager overflow`);checked(`${engine}: manager geometry ${width}`);
    }
    const screen=join(evidence,`${engine}-timecards-390.png`);await mp.setViewportSize({width:390,height:1000});await mp.screenshot({path:screen,fullPage:true});report.screenshots.push(screen);
    // Failure capture must follow the asserted Employee, not the Manager created last.
    currentPage=ep;
    const hoursReturn=observeEmployeeHoursReturn({page:ep,origin:app.url,selection:'2026-09-21_2026-09-27',engine,source:report,artifactPath:join(evidence,`${engine}-employee-hours-return.json`)});
    hoursReturnDiagnostics.push({page:ep,observer:hoursReturn});await hoursReturn.install();
    await ep.bringToFront();await ep.evaluate(()=>window.dispatchEvent(new Event('focus')));await periodCard.waitFor();await employee.setOffline(true);await ep.evaluate(()=>window.dispatchEvent(new Event('offline')));await ep.locator('.app-shell[data-offline]').waitFor();assert(await periodCard.isVisible(),'A still-current own read stays visible offline');await ep.evaluate(()=>window.dispatchEvent(new Event('blur')));await ep.getByRole('status').filter({hasText:'Your time records are paused.'}).waitFor();assert.equal(await periodCard.count(),0);assert.equal(await ep.locator('.c-hours').getByText(/^8\s*h$/).count(),0);checked(engine+': current own period holds read-only offline; stepping away clears private period data');
    // The hours read restarts on 'online' only when navigator.onLine already says so; WebKit can still report offline just
    // after the context reconnects, which left the page paused. Announce the reconnection once the page itself is online.
    await employee.setOffline(false);await ep.waitForFunction(()=>navigator.onLine);await ep.evaluate(()=>window.dispatchEvent(new Event('online')));await pastCards();
    await hoursReturn.close('success');
    // The ready Past timecards page has no manual refresh (its only Try again belongs to the unavailable state), so the
    // failed read is the page's own scheduled renewal (at most 30 s away) while the period totals are on screen.
    const cardsRead=u=>new URL(u).pathname==='/api/employee/hours/cards/2026-09-21_2026-09-27';
    await ep.route(cardsRead,route=>route.fulfill({status:503,contentType:'application/json',body:'{"state":"unavailable","reason":"read_failed"}'}));
    assert.equal(await periodCard.count(),1,'The totals are on screen before the failed renewal');await ep.waitForResponse(response=>cardsRead(response.url())&&response.status()===503,{timeout:35000});await ep.getByRole('status').filter({hasText:'Your records couldn’t be checked.'}).waitFor();assert.equal(await periodCard.count(),0);checked(engine+': read error clears stale totals');
    await ep.unroute(cardsRead);
    const {context:lead,page:lp}=await context(browser,'D3-L');await lp.goto(app.url+url);await lp.waitForURL(u=>u.pathname+u.search===cardsUrl);await lp.locator('.c-hours[data-hours-view="cards"][data-hours-state="ready"]').waitFor();await lp.getByRole('heading',{name:'Past timecards',exact:true,level:1}).waitFor();
    assert.equal(await lp.locator(':is(#hours-timecard,#b-hours-timecard):visible').getByText('No hours this week',{exact:true}).count(),1,'Lead sees its own empty period');assert.equal(await lp.locator('a[href*="entry=D3-UI"]').count(),0,'Lead must not receive the Employee fixture entry');assert.equal(await lp.getByRole('button',{name:'Approve timecard',exact:true}).count(),0);checked(engine+': Lead self-service without management controls');
    currentPage=mp;
    // Exercise the real protected return even where headless windows keep focus.
    // This is an explicit lifecycle regression, not physical OS certification.
    const returnDeadline=performance.now()+15000,returnReceipt={engine,lifecycle:'explicit hidden/visible',stage:'starting',responseStatus:null,bodyFinished:false};(report.managerReturn??=[]).push(returnReceipt);
    await runBeforeRecoveryDeadline(async()=>{
      await mp.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
      await mp.locator('#timecard-D3-E').waitFor({state:'detached'});
      assert.equal(await mp.locator('#timecard-D3-E').count(),0,'Retired manager cards stay hidden before a fresh authority/page read');assert.equal(await timecardOpener().count(),0,'The actual phone or desktop employee control is absent while the manager view is retired');returnReceipt.stage='fresh-read';
      const [response]=await Promise.all([
        mp.waitForResponse(response=>{
          const request=response.request(),target=new URL(response.url());
          if(target.origin!==app.url||target.pathname!=='/api/timecards'||request.method()!=='POST'||request.headers()['x-nevora-actor']!=='D3-M')return false;
          try{const body=request.postDataJSON();return body.startDate==='2026-09-21'&&body.endDate==='2026-09-27';}catch{return false;}
        },{timeout:15000}),
        (async()=>{
          const rsc=mp.waitForRequest(request=>{const target=new URL(request.url());return target.origin===app.url&&target.pathname==='/app/timecards'&&request.headers().rsc==='1';},{timeout:15000});
          await mp.bringToFront();await mp.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});await rsc;
          // The existing RSC recovery owns this return to the selected period.
        })(),
      ]);
      returnReceipt.responseStatus=response.status();returnReceipt.stage='response-body';assert.equal(response.status(),200);await finishResponseByDeadline(response,returnDeadline);returnReceipt.bodyFinished=true;
      const current=parseCurrentTimecards(await response.json(),{startDate:'2026-09-21',endDate:'2026-09-27'});
      assert(current.cards.some(item=>item.card.employeeId==='D3-E'),'Fresh protected response contains the reviewed employee');
      assert.equal(new URL(mp.url()).pathname+new URL(mp.url()).search,url,'Foreground return preserves the exact selected period');
      returnReceipt.stage='open-current-row';await openCard();
      Object.assign(returnReceipt,{stage:'complete',observedAt:current.observedAt,validForMs:current.validForMs,period:current.period,elapsedMs:15000-(returnDeadline-performance.now())});
    },returnDeadline);
    checked(engine+': controlled Manager return hides retired cards and completes a fresh exact-period read within the original deadline');
    await card.getByRole('button',{name:'Approve timecard',exact:true}).click();await cardState('Approved');await finalizeCard();await cardState('Finalized');
    await mp.goto(app.url+'/app/payroll-export?start=2026-09-21&end=2026-09-27');// Corporate Time exports (board O-TimeExports, Release 1): one page at every width. With no one chosen, Create export
    // exports every finalized timecard; choosing people under "People in this export" exports exactly them.
    const exportFiles=mp.getByRole('region',{name:'Export ready',exact:true});
    const people=mp.locator('details.c-exp__item').filter({has:mp.locator('summary').filter({hasText:'People in this export'})}),openPeople=async()=>{if(!await people.evaluate(e=>e.open))await people.locator('summary').click();await waitUntilAsync(()=>people.evaluate(e=>e.open));};
    const averyExport=mp.getByRole('checkbox',{name:'Export Avery Period QA',exact:true});
    const exportReceipts=()=>q("SELECT workspace_id,actor_employee_id,operation_id::text,command_hash,payload->>'csvSha256' AS csv_sha256,payload->>'canonicalSha256' AS canonical_sha256 FROM payroll_export_receipts ORDER BY workspace_id,actor_employee_id,operation_id");
    const captureExportResponse=async(response,command)=>{
      const bodyText=await response.text();let body=null;try{body=JSON.parse(bodyText);}catch{/* Retain a malformed actual body before the contract assertion fails. */}
      return {status:response.status(),command,body,bodyText};
    };
    const createExport=async()=>{
      const pending=mp.waitForResponse(response=>{const target=new URL(response.url()),request=response.request();return target.origin===app.url&&target.pathname==='/api/payroll-export'&&request.method()==='POST'&&request.headers()['x-nevora-actor']==='D3-M';});
      await mp.getByRole('button',{name:'Create export',exact:true}).click();const response=await pending;
      return captureExportResponse(response,response.request().postDataJSON());
    };
    const beforeExports=await exportReceipts(),firstExport=await createExport(),exportEvidence={engine,firstCreate:firstExport,receiptStorage:{before:beforeExports}};
    (report.payrollExports??=[]).push(exportEvidence);assert.equal(firstExport.status,200);
    const firstPayload=await verifyExportReply(firstExport.body,firstExport.command);
    assert.deepEqual(firstExport.command.cards.map(item=>item.employeeId),['D3-E']);
    await exportFiles.getByRole('button',{name:'Download CSV',exact:true}).waitFor();assert.match(await exportFiles.innerText(),/Export ready/);
    const firstDownloads=[];
    for(const [name,extension] of [['Download CSV','csv'],['Download time record (JSON)','json']]){
      const [file]=await Promise.all([mp.waitForEvent('download'),mp.getByRole('button',{name,exact:true}).click()]);const path=join(evidence,`${engine}-payroll-neutral.${extension}`);await file.saveAs(path);
      const bytes=await readFile(path);firstDownloads.push({extension,filename:file.suggestedFilename(),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
    exportEvidence.firstCreate.downloads=firstDownloads;
    const firstCsv=await readFile(join(evidence,`${engine}-payroll-neutral.csv`)),firstCanonical=await readFile(join(evidence,`${engine}-payroll-neutral.json`));
    assert.equal(firstCsv.toString('utf8'),firstPayload.csv);assert.equal(firstCanonical.toString('utf8'),stableExportJson(firstPayload.model));
    assert.equal(createHash('sha256').update(firstCsv).digest('hex'),firstPayload.csvSha256);assert.equal(createHash('sha256').update(firstCanonical).digest('hex'),firstPayload.canonicalSha256);
    const afterFirst=await exportReceipts();exportEvidence.receiptStorage.afterFirst=afterFirst;assert.equal(afterFirst.length,beforeExports.length+1);assert.equal(afterFirst.filter(row=>row.operation_id===firstExport.command.operationId&&row.actor_employee_id==='D3-M').length,1);
    checked(engine+': finalized neutral export receipt verified');checked(engine+': canonical and mapped export downloads');
    await openPeople();assert.equal(await averyExport.isChecked(),true,'Exporting everyone chose every finalized timecard');
    await mp.getByRole('button',{name:'Clear employee selection',exact:true}).click();assert.equal(await exportFiles.count(),0,'Changing the people retires the earlier files');checked(engine+': Quiet phone finalized export produces current files');
    // The access frame gives each view a 15 s window and then re-checks it (remounting the page); start the wide steps on a
    // fresh view. Choosing the same sole finalized person is a fresh business duplicate, not another successful export.
    await mp.setViewportSize({width:1440,height:1000});await mp.reload();await settled(mp);
    await openPeople();
    assert.equal(await averyExport.isChecked(),true,'A fresh export shows its sole finalized employee checked');
    await averyExport.uncheck();
    assert.equal(await mp.getByRole('button',{name:'Create export',exact:true}).isDisabled(),true,'Removing the last employee disables export');
    await averyExport.check();
    assert.equal(await exportFiles.count(),0);
    const duplicateDownloads=[],observeDuplicateDownload=file=>duplicateDownloads.push(file.suggestedFilename());mp.on('download',observeDuplicateDownload);
    try{
      const duplicate=await createExport();exportEvidence.freshDuplicate={...duplicate,downloadEvents:duplicateDownloads};assert.equal(duplicate.status,409);assert.deepEqual(duplicate.body,{state:'already_generated'});
      assert.notEqual(duplicate.command.operationId,firstExport.command.operationId);assert.deepEqual({...duplicate.command,operationId:firstExport.command.operationId},firstExport.command);
      await mp.getByRole('status').filter({hasText:'This time record and CSV have already been exported. Use your original downloaded files. No new export was created.'}).waitFor();
      exportEvidence.freshDuplicate.viewports=[];
      for(const width of [320,1440]){
        await mp.setViewportSize({width,height:1000});
        const notice=mp.getByRole('status').filter({hasText:'This time record and CSV have already been exported.'});assert(await notice.isVisible());
        assert(await mp.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),`${engine}: duplicate-export feedback overflow ${width}`);
        const screen=join(evidence,`${engine}-export-duplicate-${width}.png`);await mp.screenshot({path:screen,fullPage:true});report.screenshots.push(screen);exportEvidence.freshDuplicate.viewports.push({width,noticeVisible:true,noHorizontalOverflow:true,screenshot:screen});
      }
      assert.equal(await exportFiles.count(),0);assert.equal(await mp.getByRole('button',{name:'Download CSV',exact:true}).count(),0);assert.equal(await mp.getByRole('button',{name:'Download time record (JSON)',exact:true}).count(),0);assert.equal(await mp.getByRole('button',{name:'Retry same export',exact:true}).count(),0);
      const afterDuplicate=await exportReceipts();exportEvidence.receiptStorage.afterDuplicate=afterDuplicate;assert.deepEqual(afterDuplicate,afterFirst);assert.equal(afterDuplicate.filter(row=>row.operation_id===duplicate.command.operationId).length,0);assert.deepEqual(duplicateDownloads,[]);
      checked(engine+': R12 fresh duplicate returns already_generated without a second operation/export or UI files');
      // Supported recovery is authenticated exact-command API replay. There is
      // no saved-export lookup UI here, and API replay must not restore UI files.
      const replay=await mp.request.post(app.url+'/api/payroll-export',{headers:{origin:app.url,'x-nevora-payroll-export':'1','x-nevora-actor':'D3-M'},data:firstExport.command}),replayResult=await captureExportResponse(replay,firstExport.command);
      exportEvidence.exactOperationRecovery={surface:'authenticated API replay; no saved-export lookup UI',...replayResult};assert.equal(replayResult.status,200);
      const recovered=await verifyExportReply(replayResult.body,firstExport.command);assert.deepEqual(recovered,firstPayload);
      assert.equal(recovered.operationId,firstExport.command.operationId);assert.deepEqual(Buffer.from(recovered.csv,'utf8'),firstCsv);assert.deepEqual(Buffer.from(stableExportJson(recovered.model),'utf8'),firstCanonical);
      const afterReplay=await exportReceipts();exportEvidence.receiptStorage.afterReplay=afterReplay;assert.deepEqual(afterReplay,afterFirst);assert.equal(await exportFiles.count(),0);assert.deepEqual(duplicateDownloads,[]);
      checked(engine+': R12 original operation API replay recovers identical bytes and receipt under current Manager authority');
    }finally{mp.off('download',observeDuplicateDownload);}
    await settled(mp);
    // The downloads above can use most of the access frame's 15 s view window; the mapping steps start on a fresh view so
    // a slow background refresh can't retire the page mid-save.
    await mp.reload();await settled(mp);await mp.locator('summary').filter({hasText:'File format'}).click();await mp.getByLabel('Profile name',{exact:true}).fill('Fictional customer CSV');await mp.getByLabel('Destination system',{exact:true}).fill('Fictional provider');await mp.getByRole('checkbox',{name:/I verified the required fields/}).check();await mp.getByRole('button',{name:'Save mapping profile',exact:true}).click();await mp.getByRole('status').filter({hasText:'Mapping saved as revision 1'}).waitFor();checked(engine+': current manager configurable mapping save');
    for(const width of [320,375,390,430,768,1024,1440]){await mp.setViewportSize({width,height:1000});const geometry=await mp.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,scrollX:window.scrollX,inner:window.innerWidth,overflow:[...document.querySelectorAll('*')].filter(e=>(e.getBoundingClientRect().right+window.scrollX>document.documentElement.clientWidth+2||e.scrollWidth>e.clientWidth+2)&&getComputedStyle(e).display!=='none').map(e=>({tag:e.tagName,class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,scroll:e.scrollWidth,client:e.clientWidth,minWidth:getComputedStyle(e).minWidth,overflow:getComputedStyle(e).overflow,caption:e.tagName==='LABEL'?e.textContent.slice(0,140):null,children:e.tagName==='LABEL'?[...e.children].map(child=>({tag:child.tagName,width:child.getBoundingClientRect().width,scroll:child.scrollWidth,overflow:getComputedStyle(child).overflow})):undefined})).slice(-25)}));if(geometry.scroll>geometry.width+2){console.log(JSON.stringify(geometry));await mp.screenshot({path:join(evidence,`${engine}-mapping-overflow.png`),fullPage:true});}assert(geometry.scroll<=geometry.width+2,`${engine}: mapping overflow ${width}`);checked(`${engine}: mapping geometry ${width}`);}
    currentPage=mp;await openPeriodReports(mp,app.url,engine,report);
    await verifyReportRecoveryNavigation(mp,app,engine,report,'D3-M');
    // Restoring the Manager role creates a new lifecycle generation. Restore
    // the explicit fixture grants before entering the next review scenario.
    await grantOwnedManagerWorkforcePermission(app.database.executor,'D3-M','loc-1','REVIEW_TIME_EXCEPTION');
    await grantOwnedManagerWorkforcePermission(app.database.executor,'D3-M','loc-1','APPROVE_LEAVE');
    // Insights (board O-Insights): the screen shows the board's cards. With no published plan the Recorded time, including breaks card shows the
    // canonical recorded total alone, with no planned figure or over/under-plan pill; the full report (print) keeps the
    // "Scheduled vs recorded" section with its unavailable-plan status, checked under print below.
    const labor=mp.locator('#ins-labor');await labor.waitFor();assert.match(await labor.locator('.c-ins__labor b').innerText(),/^8\s*h$/);assert.equal(await labor.locator('.c-ins__labor span').count(),0);assert.match(await labor.innerText(),/^Recorded time, including breaks/);assert.equal(await labor.locator('.c-ins__bar').count(),0);assert.equal(await labor.locator('.c-pill').count(),0);assert.doesNotMatch(await labor.innerText(),/planned|plan/);assert.equal(await mp.locator('#ins-days > .c-card__head > .c-card__aside').count(),0,'The period total is said once, on Recorded time, including breaks');assert.equal(await mp.locator('#ins-days .c-ins__chart').count(),0,'One recorded day does not produce a misleading chart');assert(await mp.locator('#ins-days').getByText('Not enough data yet',{exact:true}).isVisible());assert(await mp.locator('#ins-days').getByText('The chart appears once two days have recorded time.',{exact:true}).isVisible());assert.equal(await mp.locator('#ins-days').getByText('No recorded time in this period',{exact:true}).count(),0);
    const protectedReply=await mp.request.post(app.url+'/api/reports',{headers:{origin:app.url,'x-nevora-reports':'1'},data:{startDate:'2026-09-21',endDate:'2026-09-27'}});
    assert.equal(protectedReply.status(),200);
    const facts=projectReports((await protectedReply.json()).source);
    assert.deepEqual(facts.period,{startDate:'2026-09-21',endDate:'2026-09-27'});
    assert.equal(facts.summary.recordedNanoseconds,String(8n*60n*60n*1000000000n));
    assert.notEqual(facts.attendance.state,'ready');
    assert.equal(facts.attendance.groups.flatMap(group=>group.observations).filter(item=>item.kind==='CLOCK_IN_AFTER_SCHEDULE_START').length,0);
    assert.equal(facts.coverageReliability.observedCoverageRequests,0);
    assert.equal(facts.callouts.filter(request=>request.status!=='CANCELLED').length,0);
    assert.equal(facts.timeOffSubmitted.length,0);

    const requests=mp.locator('#ins-requests');
    for(const [label,empty,basis] of [
      ['People who sent a can’t-work request','No one sent a can’t-work request for these dates.','For shifts scheduled in this period. Each person is counted once.'],
      ['People who requested time off','No one requested time off in this period.','Submitted in this period, including requests for future dates. Each person is counted once.'],
    ]){
      const disclosure=requests.locator('details').filter({has:mp.getByText(label,{exact:true})});
      const summary=disclosure.locator('summary');
      await summary.waitFor();
      assert.equal(await summary.locator('strong').innerText(),'0');
      assert.equal(await disclosure.getAttribute('open'),null);
      await summary.click();
      await disclosure.getByText(empty,{exact:true}).waitFor();
      await disclosure.getByText(basis,{exact:true}).waitFor();
      await summary.click();
    }
    assert.equal(await mp.locator('#ins-attendance').count(),0,'The interactive report keeps historical attendance and coverage out of the summary');
    const printReport=mp.locator('.c-ins-print');
    assert.equal(await printReport.locator('[role="status"]').filter({hasText:'Scheduled totals and differences are unavailable'}).count(),1,'The full report keeps the unpublished-plan status');
    assert.equal(await printReport.getByText('No one asked for cover this period.',{exact:true}).count(),1,'The full report retains coverage history');
    checked(engine+': report canonical totals and unpublished-plan distinction');
    for(const width of [320,375,390,430,768,1024,1440]){await mp.setViewportSize({width,height:1000});assert(await mp.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));checked(`${engine}: reports geometry ${width}`);}
    await mp.getByLabel('First day',{exact:true}).focus();assert(await mp.getByLabel('First day',{exact:true}).evaluate(e=>document.activeElement===e));await mp.keyboard.press(process.platform==='darwin'&&engine==='webkit'?'Alt+Tab':'Tab');assert(await mp.getByLabel('First day',{exact:true}).evaluate(first=>{const active=document.activeElement;return document.hasFocus()&&!!active&&!!first.form?.contains(active)&&active.getClientRects().length>0;}),'Native Tab keeps visible focus inside the real period form');checked(engine+': report native date focus and Tab within the period form');
    const reportScreen=join(evidence,`${engine}-reports-390.png`);await mp.setViewportSize({width:390,height:1000});await mp.screenshot({path:reportScreen,fullPage:true});report.screenshots.push(reportScreen);
    // Corporate phone Insights (board O-Insights): the period's recorded total is the Labor hours figure.
    const phoneFigures=mp.locator('#ins-labor');assert(await phoneFigures.isVisible());assert.match(await phoneFigures.locator('.c-ins__labor b').innerText(),/^8\s*h$/);checked(engine+': corporate phone Insights figures retain canonical recorded hours');
    await mp.setViewportSize({width:1440,height:1000});await mp.getByRole('button',{name:'Export',exact:true}).click();const [download]=await Promise.all([mp.waitForEvent('download'),mp.getByRole('button',{name:'Download CSV',exact:true}).click()]);const csvPath=join(evidence,`${engine}-report.csv`);await download.saveAs(csvPath);checked(engine+': protected CSV download');
    await mp.emulateMedia({media:'print'});const printedDays=(await mp.locator('.c-ins-print #report-chart ul[aria-label="Recorded time by day"] li').allTextContents()).map(text=>text.replace(/\s+/g,' ').trim());assert(printedDays.some(text=>/^Tue,? Sep 22: 8\s*h$/.test(text)),'The actual printed day source preserves Sep22’s eight canonical hours');assert.equal(await mp.locator('.mobile-nav:visible').count(),0);assert.equal(await mp.getByRole('button',{name:'Download CSV',exact:true}).isVisible(),false);assert(await mp.getByRole('heading',{name:'Hours by person',exact:true}).isVisible());assert.equal(await mp.locator('#ins-labor').isVisible(),false,'Print shows the full report instead of the screen cards');await mp.getByRole('heading',{name:'Scheduled vs recorded',exact:true}).waitFor();assert(await printReport.getByRole('status').filter({hasText:'Scheduled totals and differences are unavailable'}).isVisible(),'Printed report shows the unpublished-plan distinction');checked(engine+': printable report without navigation or controls');
    await mp.locator('.c-ins-print .wb-definitions').getByText('Actual time uses D2 canonical effective entries and breaks; finalized cards use their immutable snapshots.',{exact:true}).waitFor();await mp.locator('.c-ins-print .wb-definitions ~ .wb-note').getByText(/^As of /).waitFor();checked(engine+': D5 print expands definitions and source observation');
    if(engine==='chromium'){const pdf=await mp.pdf({path:join(evidence,'period-report.pdf'),preferCSSPageSize:true,printBackground:true});assert.equal(pdf.subarray(0,5).toString(),'%PDF-');checked(engine+': generated useful PDF artifact');}
    await mp.emulateMedia({media:'screen'});
    assert.equal(await mp.getByText('Report definitions',{exact:true}).evaluate(e=>e.closest('details').open),false);checked(engine+': D5 print restores the collapsed disclosure');
    await mp.bringToFront();await management.setOffline(true);await mp.evaluate(()=>window.dispatchEvent(new Event('offline')));await mp.locator('.app-shell[data-offline]').waitFor();assert(await mp.locator('#ins-labor').isVisible(),'The current authorized report stays readable offline');await mp.evaluate(()=>window.dispatchEvent(new Event('blur')));await mp.getByRole('heading',{name:'You’re offline',exact:true}).waitFor();assert.equal(await mp.locator('#ins-labor').count(),0);assert.equal(await mp.locator('main').getByText(/Avery Period QA/).count(),0,'No private report row stays in the page, printable copy included');checked(engine+': report offline privacy clearing');
    await management.setOffline(false);await mp.evaluate(()=>window.dispatchEvent(new Event('online')));await mp.locator('#ins-labor').waitFor();
    await mp.route('**/api/reports',route=>route.fulfill({status:403,contentType:'application/json',body:'{"state":"unavailable"}'}));// The board's report refreshes itself; its only refresh control is in the printable copy, so the next protected read is the
    // Owner choosing another period.
    // R13: one period control per width; at this desktop width it is the period menu.
    await mp.locator('.c-ins__tools .cm-insights__picker').click();await mp.locator('#report-period-menu').getByRole('button',{name:'This week so far',exact:true}).click();await mp.getByRole('heading',{name:'You don’t have access to insights',exact:true}).waitFor();assert.equal(await mp.locator('#ins-labor').count(),0);assert.equal(await mp.locator('main').getByText(/Avery Period QA/).count(),0);checked(engine+': report authorization-loss clearing');
    await lp.goto(app.url+'/app/reports');await lp.getByText('Insights is for Owners and Managers',{exact:true}).filter({visible:true}).waitFor();assert.equal(await lp.locator('#ins-labor,.c-ins-print').count(),0);const leadReport=await lp.request.post(app.url+'/api/reports',{headers:{origin:app.url,'x-nevora-reports':'1'},data:{startDate:'2026-09-21',endDate:'2026-09-27'}});assert.equal(leadReport.status(),403);assert.equal(leadReport.headers()['x-nevora-failure'],'access_denied');assert.deepEqual(await leadReport.json(),{state:'unavailable'});checked(engine+': Lead denied reports');
    await mp.bringToFront();currentPage=mp;const corrections=mp.locator('main .manager-corrections');let releaseQueue;await mp.route('**/api/manager/time-corrections',route=>new Promise(resolve=>{releaseQueue=()=>route.continue().then(resolve);}));
    // Corporate Who's working (board O-OnShift): time corrections sit behind the "Time corrections" row; #review opens it.
    await mp.goto(app.url+'/app/timecards/corrections');await corrections.getByText('Loading correction requests',{exact:true}).waitFor();assert.equal(await corrections.getByText('Nothing to fix',{exact:true}).count(),0);checked(engine+': UX-04 loading never claims empty');
    await waitUntil(()=>releaseQueue);assert(releaseQueue);await releaseQueue();await mp.unroute('**/api/manager/time-corrections');await corrections.getByText('Nothing to fix',{exact:true}).waitFor();checked(engine+': UX-04 verified empty');
    const requestId=crypto.randomUUID(),submitted=await boundCorrectionPost(ep.request,app.url+'/api/employee/time-corrections',{headers:{origin:app.url,'x-nevora-time-correction':'1'},data:{operationId:requestId,kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:'2026-09-28T12:00:00Z',proposedEndAt:'2026-09-28T13:00:00Z',reason:'Fictional completed work for queue verification'}});assert(submitted.ok());const submittedBody=await submitted.json();
    await mp.evaluate(()=>window.dispatchEvent(new Event('nevora:time-correction-changed')));await corrections.locator('.manager-correction-row').filter({hasText:'Avery Period QA'}).waitFor();checked(engine+': UX-04 actual pending queue');
    await management.setOffline(true);await mp.evaluate(()=>window.dispatchEvent(new Event('offline')));await corrections.getByText('Correction requests unavailable offline',{exact:true}).waitFor();assert.equal(await corrections.locator('.manager-correction-row').count(),0,'The protected decision queue clears immediately offline');await mp.evaluate(()=>window.dispatchEvent(new Event('blur')));await mp.getByRole('heading',{name:'You’re offline',exact:true}).waitFor();assert.equal(await corrections.locator('.manager-correction-row').count(),0);assert.equal(await corrections.getByText('Nothing to fix',{exact:true}).count(),0);checked(engine+': UX-04 offline clears names and no false all-clear');
    releaseQueue=null;await mp.route('**/api/manager/time-corrections',route=>new Promise(resolve=>{releaseQueue=()=>route.continue().then(resolve);}));await management.setOffline(false);await mp.evaluate(()=>window.dispatchEvent(new Event('online')));await corrections.getByText('Loading correction requests',{exact:true}).waitFor();assert.equal(await corrections.getByText('Nothing to fix',{exact:true}).count(),0);await waitUntil(()=>releaseQueue);assert(releaseQueue);await releaseQueue();await mp.unroute('**/api/manager/time-corrections');await corrections.locator('.manager-correction-row').waitFor();checked(engine+': UX-04 reconnecting remains unconfirmed until response');
    await mp.route('**/api/manager/time-corrections',route=>route.fulfill({status:403,contentType:'application/json',body:'{"state":"unavailable"}'}));await mp.evaluate(()=>window.dispatchEvent(new Event('nevora:time-correction-changed')));await corrections.getByText('Correction access ended',{exact:true}).waitFor();assert.equal(await corrections.locator('.manager-correction-row').count(),0);assert.equal(await corrections.getByText('Nothing to fix',{exact:true}).count(),0);checked(engine+': UX-04 authorization-loss privacy state');await mp.unroute('**/api/manager/time-corrections');
    assert.equal((await mp.request.post(app.url+'/api/timecards',{headers:{origin:app.url,'x-nevora-timecards':'1','x-nevora-actor':'D3-E'},data:{startDate:'2026-09-21',endDate:'2026-09-27'}})).status(),403);assert.equal((await mp.request.post(app.url+'/api/manager/timecards',{headers:{origin:app.url,'x-nevora-timecards':'1','x-nevora-actor':'D3-E'},data:{action:'APPROVE'}})).status(),403);checked(engine+': D8 identity-switched actor cannot read or replay timecard commands');
    const periodRead=await mp.request.post(app.url+'/api/timecards',{headers:{origin:app.url,'x-nevora-timecards':'1','x-nevora-actor':'D3-M'},data:{startDate:'2026-09-21',endDate:'2026-09-27'}});assert(periodRead.ok());const reviewed=(await periodRead.json()).cards.find(item=>item.card.employeeId==='D3-E');assert(reviewed);
    const reopened=await mp.request.post(app.url+'/api/manager/timecards',{headers:{origin:app.url,'x-nevora-timecards':'1','x-nevora-actor':'D3-M'},data:{operationId:crypto.randomUUID(),employeeId:'D3-E',startDate:'2026-09-21',endDate:'2026-09-27',expectedRevision:reviewed.revision,expectedSourceHash:reviewed.sourceHash,action:'REOPEN',note:'Fictional D7 context review.'}});assert(reopened.ok());
    const timeOffId='D7-TO-'+engine;await q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason) VALUES($1,'D3-E','2030-10-21','2030-10-21','PRIVATE D7 ABSENCE REASON')",[timeOffId]);
    await q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES($1,'D3-E','loc-1','d3-device',clock_timestamp()-interval '1 hour',clock_timestamp(),'CLOCKED_OUT',1)",['D7-CURRENT-'+engine]);
    await q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES($1,'D3-M','loc-1','d3-device',clock_timestamp()-interval '90 minutes',clock_timestamp()-interval '30 minutes','CLOCKED_OUT',1)",['D7-OWN-'+engine]);
    // Things to do (approved board O-Inbox, Oct 26) replaced the three-filter Inbox and its detail pane: one card per kind with
    // its count, and every row opens the full review. The D7 guarantees run on it: no private rows, counts or false
    // all-clear while loading, offline, reconnecting, unavailable or signed out; every canonical action counted exactly
    // once; the private request note only on the review; the correction and timecard links keep their exact targets.
    await mp.bringToFront();currentPage=mp;const centerUrl=app.url+'/app/inbox',center=mp.locator('main .c-todo > .b-screen:visible');let releaseActions;
    const readyInbox=async()=>{const ready=await mp.waitForFunction(()=>['ready','clear'].includes(document.querySelector('main .c-todo [data-todo-state]')?.getAttribute('data-todo-state')));await ready.dispose();await center.waitFor();};
    const primaryRows='ul.b-list > li.b-li > a.b-row--link,ul.b-list > li.b-li > .b-row > a.b-row__hit';
    const todoCards=center.locator('section.b-card[id^="b-todo-"]:not(#b-todo-more)'),todoRows=todoCards.locator(primaryRows),todoRow=href=>todoCards.locator(':is('+primaryRows+')[href="'+href+'"]');
    // Actual B cards and primary links; trailing Review actions are not separate canonical rows.
    const moreRow=center.locator('#b-todo-more a.b-row--link[href="/app/inbox?view=more"]'),requestLists=['/app/requests','/app/exchange','/app/availability','/app/inbox?view=more'];
    const recheckInbox=()=>mp.evaluate(()=>window.dispatchEvent(new Event('nevora:time-correction-changed')));
    const assertNoInboxEmpty=async()=>{assert.equal(await center.getByText('You’re all set',{exact:true}).count(),0,'No empty title while unconfirmed');assert.equal(await center.getByText('Nothing needs you right now.',{exact:true}).count(),0,'No false empty explanation while unconfirmed');};
    // The More shortcuts wait during loading/reconnecting to avoid jumping below arriving cards.
    // Settled failures still expose the four public routes without private counts.
    const assertInboxCountsCleared=async(pendingState)=>{if(pendingState)assert.equal(await mp.locator('main .c-todo [data-todo-state]').getAttribute('data-todo-state'),pendingState,'The deferred shortcut assertion applies only to this pending read');assert.equal(await todoCards.count(),0,'No counted card while unconfirmed');assert.equal(await todoRows.count(),0,'No private row while unconfirmed');assert.deepEqual(await moreRow.evaluateAll(rows=>rows.filter(row=>/\d/.test(row.textContent)).length),0,'Later descriptions carry no private count while unconfirmed');assert.deepEqual(await center.locator(primaryRows).evaluateAll(rows=>rows.map(row=>row.getAttribute('href'))),pendingState?[]:requestLists,pendingState?'Public More shortcuts wait until the pending read settles':'Only the four public primary destinations remain anywhere on the settled unconfirmed surface');assert.equal(await center.locator('.b-card__h > h2 > .b-pill').count(),0,'No private group counter remains anywhere while unconfirmed');assert.doesNotMatch(await center.innerText(),/\(\d+\)/);};
    await mp.route('**/api/manager/action-center',route=>new Promise(resolve=>{releaseActions=()=>route.continue().then(resolve);}));await mp.goto(centerUrl);await center.getByText('Checking what needs you…',{exact:true}).first().waitFor();await assertNoInboxEmpty();await assertInboxCountsCleared('loading');await waitUntil(()=>releaseActions);const initialRead=mp.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/action-center');await releaseActions();await mp.unroute('**/api/manager/action-center');const inboxActions=await (await initialRead).json();await readyInbox();checked(engine+': D7 Things to do loading hides private rows and counts and never claims all clear');
    const centerReply=await mp.request.post(app.url+'/api/manager/action-center',{headers:{origin:app.url,'x-nevora-action-center':'1','x-nevora-actor':'D3-M'},data:{weekStart:'2026-09-21'}});assert(centerReply.ok());const actions=await centerReply.json();assert.equal(actions.items.length,new Set(actions.items.map(item=>item.id)).size);assert.equal(actions.counts.total,actions.counts.scheduling+actions.counts.requests+actions.counts.timekeeping);assert(actions.counts.scheduling>0&&actions.counts.requests>0&&actions.counts.timekeeping>0);assert(actions.items.some(i=>i.id==='TIME_CORRECTION:'+submittedBody.requestId));assert(actions.items.some(i=>i.type==='TIMECARD'&&i.employeeId==='D3-E'));assert(actions.items.some(i=>i.type==='TIME_OFF'));const noted=actions.items.filter(item=>JSON.stringify(item).includes('PRIVATE D7 ABSENCE REASON'));assert.equal(noted.length,1);assert.equal(noted[0].id,'TIME_OFF:'+timeOffId);assert.equal(noted[0].request.note,'PRIVATE D7 ABSENCE REASON');assert(!JSON.stringify(actions.items.map(({request,...compact})=>compact)).includes('PRIVATE D7 ABSENCE REASON'));assert(!JSON.stringify(actions).includes('Fictional completed work for queue verification'));checked(engine+': D7 canonical mixed-source counts, deduplication and authorized request-note scope and compact/private-correction exclusion');
    assert.equal(inboxActions.state,'ready');assert.equal(inboxActions.items.length,new Set(inboxActions.items.map(item=>item.id)).size);const ownReview=inboxActions.items.find(item=>item.type==='TIMECARD'&&item.employeeId==='D3-M');assert(ownReview,'The fixture contains an actual own timecard counterfactual');assert.equal(ownReview.review.independentReviewRequired,true);assert.equal(ownReview.review.actorMayReview,false);
    const todayReply=await mp.request.get(app.url+'/api/manager/today',{headers:{'x-nevora-today':'1'}}),todaySource=await todayReply.json();assert(['ready','unavailable'].includes(todaySource.state));if(todaySource.state==='ready')assert.equal(todayReply.status(),200);
    // Every canonical action and current missed shift is counted exactly once across the cards (the card counts are the items).
    await mp.bringToFront();await readyInbox();
    const fixtureNames=Object.fromEntries((await q('SELECT id,first_name FROM employees')).map(person=>[person.id,person.first_name]));
    const readCards=()=>readVisibleInboxCards(todoCards,inboxActions.items,fixtureNames);
    const sum=cards=>cards.reduce((total,card)=>total+(card.count??card.representedCount),0);
    const positiveCards=cards=>cards.every(card=>card.id==='todo-closed-timecards'||card.quietOnly?card.count===null&&(card.representedCount>0||card.nonReviewableCount>0):Number.isInteger(card.count)&&card.count>0);
    const cardCounts=await readCards();
    assert(positiveCards(cardCounts));
    {const more=center.locator('#b-todo-more');assert.equal(await more.getAttribute('aria-label'),'More');
     assert.deepEqual(await more.locator('a.b-row--link').evaluateAll(rows=>rows.map(row=>row.getAttribute('href'))),requestLists,'The current permanent More shortcuts stay reachable');
     assert.equal(await more.locator('a[href="/app/requests"]').count(),1,'The full Time off list is reachable from More');}
    // Later's category description is separate from the actionable badge; its page enumerates plan and earlier groups.
    assert.equal(await moreRow.count(),1,'Later and done is always reachable');const moreShown=await moreRow.count()>0;let moreCards=[];
    if(moreShown){assert.equal(await moreRow.locator('.b-pill').count(),0,'Later descriptions are separate from the actionable badge');assert.equal((await moreRow.locator('.b-row__tt').innerText()).trim(),'Later and done','The public destination is named by its visible title');
      await moreRow.click();await mp.waitForURL(u=>u.pathname==='/app/inbox'&&u.searchParams.get('view')==='more');await readyInbox();await mp.getByRole('heading',{name:'Later and done',exact:true,level:1}).waitFor();
      moreCards=await readCards();assert(positiveCards(moreCards));
      assert.deepEqual(moreCards.map(card=>card.id),['todo-plan','todo-earlier'].filter(id=>moreCards.some(card=>card.id===id)),'Later and done follows the approved order');
      await mp.goto(centerUrl);await readyInbox();
    }
    const planCount=moreCards.find(card=>card.id==='todo-plan')?.count??0,earlierCount=moreCards.find(card=>card.id==='todo-earlier')?.count??0;const laterDescription=[planCount?`${planCount} to plan`:null,earlierCount?`${earlierCount} done`:null].filter(Boolean).join(' · ')||'Nothing later or done';assert.equal((await moreRow.locator('.b-row__s').innerText()).trim(),laterDescription);assert.equal(await moreRow.getAttribute('href'),'/app/inbox?view=more','The visible later/done counts retain their canonical destination');
    (report.inboxVisibility??=[]).push({engine,cards:cardCounts,more:moreCards});
    const expectedTotal=inboxActions.items.filter(item=>!['TIMECARD','TIME_CORRECTION'].includes(item.type)||item.review?.actorMayReview===true&&item.review.unavailableReason!=='facts_unavailable').length+(todaySource.state==='ready'?todaySource.missed.length:0);
    assert.equal(sum(cardCounts)+sum(moreCards),expectedTotal,'Things to do and Later and done represent every eligible canonical action and current missed shift exactly once');
    // Owners see coverage first, then the approved card order.
    const order=['todo-repair','todo-open','todo-not-clocked-in','todo-missed','todo-now','todo-corrections','todo-timecards','todo-time-off','todo-swaps','todo-cant-work','todo-requests','todo-waiting-corrections','todo-waiting-timecards','todo-closed-timecards'];
    assert.deepEqual(cardCounts.map(card=>card.id),order.filter(id=>cardCounts.some(card=>card.id===id)),'Cards follow the approved order');
    // A row lives on Things to do when Home counts it, otherwise on Later and done; either way exactly once.
    const viewOf=href=>{const today=cardCounts.flatMap(card=>card.hrefs).filter(item=>item===href).length,later=moreCards.flatMap(card=>card.hrefs).filter(item=>item===href).length;assert.equal(today+later,1,'One row for '+href);return today?'':'?view=more';};
    const correctionHref='/app?view=attendance#correction-'+encodeURIComponent(submittedBody.requestId),correctionView=viewOf(correctionHref);
    const timeOffRow=center.locator('#b-todo-time-off :is('+primaryRows+')[href*="requestId='+encodeURIComponent(timeOffId)+'"]');assert.equal(await timeOffRow.count(),1,'The private time off request has one row');
    checked(engine+': D7 Things to do cards expose every actual current-week canonical action and current missed shift exactly once');
    for(const width of [320,375,390,430,768,1024,1440]){await mp.setViewportSize({width,height:1000});assert(await mp.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));await todoRows.first().scrollIntoViewIfNeeded();const geometry=await todoRows.first().evaluate(measurePointerTarget,44);(report.inboxGeometry??=[]).push({engine,width,geometry});assert(geometry.meetsMinimum,'The actual primary task link owns a 44px pointer area: '+JSON.stringify({engine,width,geometry}));checked(engine+': D7 action geometry '+width);}
    await todoRows.first().focus();assert(await todoRows.first().evaluate(e=>document.activeElement===e));await mp.keyboard.press(process.platform==='darwin'&&engine==='webkit'?'Alt+Tab':'Tab');assert(await center.evaluate(e=>e.contains(document.activeElement)&&document.hasFocus()),'Native traversal keeps focus within the foreground surface');checked(engine+': D7 keyboard focus through actual Things to do cards and rows');
    // The private note is never in the list; the request's review shows it to this authorized Manager.
    assert(!(await center.innerText()).includes('PRIVATE D7 ABSENCE REASON'));
    await Promise.all([mp.waitForURL(u=>u.pathname==='/app/requests'&&u.searchParams.get('requestId')===timeOffId),timeOffRow.click()]);await mp.locator('main').getByText('“PRIVATE D7 ABSENCE REASON”',{exact:true}).first().waitFor();checked(engine+': D7 authorized selected request note appears only on its review');await mp.screenshot({path:join(evidence,engine+'-inbox-authorized-note-1440.png'),fullPage:true});
    // The real legacy Inbox link forwards to the dedicated queue. Hold that queue's
    // actual protected GET and prove no private target exists before its read.
    let releaseCorrectionRead;let correctionReadHeld=false;const heldCorrectionRoutes=[];
    const correctionReadGate=new Promise(resolve=>{releaseCorrectionRead=resolve;});
    const correctionPattern='**/api/manager/time-corrections';
    const holdCorrectionRead=route=>{if(route.request().method()!=='GET')return route.continue();correctionReadHeld=true;const task=correctionReadGate.then(()=>route.continue());heldCorrectionRoutes.push(task);return task;};
    await mp.route(correctionPattern,holdCorrectionRead);
    const focusEvidence={states:[],reads:[]};
    const recordRead=response=>{const path=new URL(response.url()).pathname;if(['/api/manager/attendance','/api/manager/time-corrections'].includes(path))focusEvidence.reads.push({path,status:response.status()});};
    mp.on('response',recordRead);
    const recordFocus=async stage=>{focusEvidence.states.push({stage,...await mp.evaluate(id=>{
      const target=document.getElementById(id),active=document.activeElement;
      return {path:location.pathname,hashMatches:location.hash==='#'+id,view:new URL(location.href).searchParams.get('view'),documentFocused:document.hasFocus(),visibility:document.visibilityState,readyState:document.readyState,
        activeTag:active?.tagName??null,targetFocused:active===target,targetConnected:!!target?.isConnected,targetTabIndex:target?.tabIndex??null,targetRects:target?.getClientRects().length??0,
        sectionDisplay:target?.closest('.manager-corrections')?getComputedStyle(target.closest('.manager-corrections')).display:null,
        attendanceBusy:document.querySelector('.attendance-review-summary')?.getAttribute('aria-busy'),
        animations:target?.getAnimations().map(animation=>animation.playState)??[]};
    },'correction-'+submittedBody.requestId)});};
    try{
      // Keep the actual legacy Inbox pointer link; the owning UI forwards it to the dedicated fragment.
      await mp.goto(centerUrl+correctionView);await readyInbox();const correctionLink=todoRow(correctionHref);await correctionLink.waitFor();await correctionLink.click({delay:100});
      const targetedCorrection=mp.locator('main [id="correction-'+submittedBody.requestId+'"]');
      await waitUntil(()=>correctionReadHeld);await mp.waitForURL(u=>u.pathname==='/app/timecards/corrections'&&u.hash==='#correction-'+submittedBody.requestId);
      await recordFocus('protected-correction-read-held');assert.equal(await targetedCorrection.count(),0,'No private request before the real queue read');assert.equal(focusEvidence.states.at(-1).targetFocused,false);
      releaseCorrectionRead();await Promise.all(heldCorrectionRoutes);await mp.unroute(correctionPattern,holdCorrectionRead);
      await targetedCorrection.waitFor();await waitUntilAsync(()=>targetedCorrection.evaluate(e=>document.activeElement===e));
      await recordFocus('revealed-and-focused');checked(engine+': D7 pointer Inbox correction detail opens and focuses the protected request');
      await mp.screenshot({path:join(evidence,engine+'-correction-focus-1440.png'),fullPage:true});
    }finally{
      await recordFocus('final');mp.off('response',recordRead);
      await writeFile(join(evidence,engine+'-correction-focus.json'),JSON.stringify(focusEvidence,null,2));
      releaseCorrectionRead();await Promise.all(heldCorrectionRoutes);await mp.unroute(correctionPattern,holdCorrectionRead);
    }
    const currentTimecard=inboxActions.items.find(item=>item.type==='TIMECARD'&&item.employeeId==='D3-E'&&item.review?.independentReviewRequired!==true);assert(currentTimecard);const timecardDestination=new URL(currentTimecard.href,app.url),samePeriod=inboxActions.items.filter(item=>item.type==='TIMECARD'&&item.review?.independentReviewRequired!==true&&new URL(item.href,app.url).search===timecardDestination.search);
    // One row per pay period: with one waiting card it opens that card's canonical review; with several, the period.
    const expectedTimecardHref=samePeriod.length===1?currentTimecard.href:timecardDestination.pathname+timecardDestination.search;await mp.goto(centerUrl+viewOf(expectedTimecardHref));await readyInbox();const timecardLink=todoRow(expectedTimecardHref);assert.equal(await timecardLink.count(),1,'The timecard row opens the canonical employee/period review');await timecardLink.focus();await timecardLink.press('Enter');await timecardOpener().waitFor();assert.equal(new URL(mp.url()).searchParams.get('start'),timecardDestination.searchParams.get('start'));assert.equal(new URL(mp.url()).searchParams.get('end'),timecardDestination.searchParams.get('end'));if(samePeriod.length!==1)await timecardOpener().click();const timecardSheet=mp.getByRole('dialog',{name:'Avery Period QA',exact:false});await timecardSheet.waitFor();
    // Nov 1 upscale (review M5): from 1024px the timecard panel is a non-modal inspector beside the live table (this context
    // is 1440px wide): no backdrop, the page behind is not locked, and focus stays on the person's row instead of moving in.
    assert.equal(await timecardSheet.evaluate(e=>e.matches(':modal')),false,'The timecard inspector is not modal at 1440px');assert.equal(await mp.evaluate(()=>document.documentElement.hasAttribute('data-q-sheet')),false,'The table behind the inspector stays live');
    await waitUntilAsync(()=>timecardOpener().evaluate(opener=>{const row=opener.closest('tr[id="timecard-D3-E"]');return !!row&&row.getClientRects().length>0&&row.contains(document.activeElement);}));assert.equal(await timecardSheet.evaluate(e=>e.contains(document.activeElement)),false,'Focus stays on the row, not inside the inspector');assert(await timecardSheet.getByRole('button',{name:'Done',exact:true}).isVisible());checked(engine+': D7 keyboard Things to do timecard row preserves canonical employee/period context and focus (non-modal inspector at 1440px)');
    await mp.goto(centerUrl);await readyInbox();assert((await todoRows.count())>0);const heldInboxHrefs=await todoRows.evaluateAll(rows=>rows.map(row=>row.getAttribute('href')));await management.setOffline(true);await mp.evaluate(()=>window.dispatchEvent(new Event('offline')));await mp.locator('.app-shell[data-offline]').waitFor();assert.deepEqual(await todoRows.evaluateAll(rows=>rows.map(row=>row.getAttribute('href'))),heldInboxHrefs,'The current Inbox stays readable offline without a new authority lease');await mp.evaluate(()=>window.dispatchEvent(new Event('blur')));await center.getByText('You’re offline',{exact:true}).waitFor();await center.getByText('Things to do updates when you reconnect.',{exact:true}).waitFor();await assertInboxCountsCleared();assert(!(await center.innerText()).includes('PRIVATE D7 ABSENCE REASON'));checked(engine+': D7 offline clears current private Things to do snapshot and counts');
    releaseActions=null;await mp.route('**/api/manager/action-center',route=>new Promise(resolve=>{releaseActions=()=>route.continue().then(resolve);}));await management.setOffline(false);await mp.evaluate(()=>window.dispatchEvent(new Event('online')));await center.getByText('Reconnecting…',{exact:true}).first().waitFor();await assertInboxCountsCleared('reconnecting');await assertNoInboxEmpty();await waitUntil(()=>releaseActions);await releaseActions();await mp.unroute('**/api/manager/action-center');await readyInbox();checked(engine+': D7 reconnect waits for new current protected sources');
    assert((await todoRows.count())>0);await mp.route('**/api/manager/action-center',route=>route.fulfill({status:503,contentType:'application/json',body:'{"state":"unavailable"}'}));await recheckInbox();await center.getByText('Things to do didn’t load',{exact:true}).waitFor();await assertInboxCountsCleared();await assertNoInboxEmpty();checked(engine+': D7 same-view revalidation through existing correction event renders unavailable and never empty');await mp.unroute('**/api/manager/action-center');
    await center.getByRole('button',{name:'Try again',exact:true}).click();await readyInbox();assert((await todoRows.count())>0);await mp.route('**/api/manager/action-center',route=>route.fulfill({status:403,contentType:'application/json',body:'{"state":"unavailable"}'}));await recheckInbox();await center.getByText('You don’t have access to Things to do',{exact:true}).waitFor();await center.getByText('Ask the Owner if you need it.',{exact:true}).waitFor();await assertInboxCountsCleared();checked(engine+': D7 same-view revalidation authority loss clears Things to do snapshot');await mp.unroute('**/api/manager/action-center');
    assert.equal((await lp.request.post(app.url+'/api/manager/action-center',{headers:{origin:app.url,'x-nevora-action-center':'1','x-nevora-actor':'D3-L'},data:{weekStart:'2026-09-21'}})).status(),403);checked(engine+': D7 Lead denied management source');await q('DELETE FROM time_off_requests WHERE id=$1',[timeOffId]);await q('DELETE FROM time_entries WHERE id=ANY($1::text[])',[['D7-CURRENT-'+engine,'D7-OWN-'+engine]]);
    await mp.goto(centerUrl);await readyInbox();
    const d7Screen=join(evidence,engine+'-action-center-390.png');await mp.setViewportSize({width:390,height:1000});await mp.screenshot({path:d7Screen,fullPage:true});report.screenshots.push(d7Screen);
    const rejected=await boundCorrectionPost(mp.request,app.url+'/api/manager/time-corrections',{headers:{origin:app.url,'x-nevora-time-correction':'1'},data:{operationId:crypto.randomUUID(),requestId:submittedBody.requestId,expectedRevision:submittedBody.revision,decision:'REJECT'}});assert(rejected.ok());
    const uxWeek=engine==='chromium'?'2030-10-07':'2030-10-14',uxSchedule='ux3-'+engine;
    await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES($1,'loc-1',$2,'DRAFT','QAOWNER')",[uxSchedule,uxWeek]);
    await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,notes) VALUES($1,$2,'D3-E',$3,'08:00','12:00','PRIVATE UX3 DRAFT')",[uxSchedule+'-draft',uxSchedule,uxWeek]);
    await ep.bringToFront();currentPage=ep;await ep.goto(app.url+'/app/schedule?week='+uxWeek);await ep.getByRole('heading',{name:'Schedule',exact:true,level:1}).waitFor();
    await ep.getByRole('main').getByText('Schedule not published yet',{exact:true}).filter({visible:true}).first().waitFor();assert.equal(await ep.getByText(/^(Off — no assignment|Day off\b.*)$/).count(),0);assert(!(await ep.content()).includes('PRIVATE UX3 DRAFT'));assert.equal(await ep.getByText('8:00 AM – 12:00 PM',{exact:true}).count(),0);checked(engine+': UX-03 unpublished never confirms time off or discloses draft');
    for(const width of [320,390,768,1440]){await ep.setViewportSize({width,height:1000});assert(await ep.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));checked(engine+': UX-03 schedule geometry '+width);}
    await q('DELETE FROM shifts WHERE id=$1',[uxSchedule+'-draft']);await publishScheduleWithRevision({locationId:'loc-1',weekStart:uxWeek,managerId:'QAOWNER'},app.database.executor);
    // Corporate Schedule (board G-E-Schedule): a published empty week says "Day off all week." ("Day off." / "Day off today." for a chosen day).
    await ep.reload();await ep.getByText(/^Day off( all week| today)?\.$/).first().waitFor();const uxWeekView=await ep.locator('main .eb-wkc:visible').evaluate(card=>({days:[...card.querySelectorAll('.eb-wk > li > a.eb-wsh--off')].map(link=>({href:link.getAttribute('href'),label:link.getAttribute('aria-label')})),assigned:card.querySelectorAll('.eb-wk > li > a:not(.eb-wsh--off)').length}));assert.equal(uxWeekView.days.length,7);assert.equal(uxWeekView.assigned,0);const uxDates=Array.from({length:7},(_,index)=>{const date=new Date(uxWeek+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+index);return date.toISOString().slice(0,10);});assert.deepEqual(uxWeekView.days.map(link=>link.href),uxDates.map(date=>'/app/schedule?week='+uxWeek+'&day='+date));for(const {label} of uxWeekView.days)assert(!/assigned shift/.test(label),label);checked(engine+': UX-03 published empty week confirms no assignment');
    await q('ALTER TABLE schedules RENAME TO ux3_unavailable_schedules');
    try{await ep.goto(app.url+'/app/schedule?week='+uxWeek);await ep.getByText('Schedule unavailable',{exact:true}).first().waitFor();assert.equal(await ep.getByText(/^(Off — no assignment|Day off\b.*)$/).count(),0);checked(engine+': UX-03 actual unavailable schedule never confirms days off');}finally{await q('ALTER TABLE ux3_unavailable_schedules RENAME TO schedules');}
    await ep.goto(app.url+'/app');await ep.getByText(/published this week yet\. Shifts shown are published\.$|shifts are published\.|^No upcoming shift\. New shifts show here once they’re published\.$/).first().waitFor();assert.equal(await ep.getByText(/^Day off\b/).count(),0);assert.equal(await ep.getByText("You're all set.",{exact:true}).count(),0);assert.equal(await ep.getByText('You’re all caught up',{exact:true}).count(),0);checked(engine+': UX-03 Home unpublished stays unconfirmed');
    const {context:ownerContext,page:op}=await context(browser,'QAOWNER');
    const clockContext=await browser.newContext({viewport:{width:390,height:1000},serviceWorkers:'block'});await clockContext.route('**/*',route=>new URL(route.request().url()).origin===app.url?route.continue():route.abort());const cp=await clockContext.newPage();cp.setDefaultTimeout(15000);
    const pinDiagnostic=observePinReadiness({browser,context:clockContext,page:cp,origin:app.url,engine,source:report,artifactBase:join(evidence,engine+'-clocker-pin-readiness')});pinDiagnostics.push({page:cp,observer:pinDiagnostic});await pinDiagnostic.install();
    const pinA=engine==='chromium'?'2468':'6812',pinB=engine==='chromium'?'3579':'7935';
    await op.bringToFront();currentPage=op;
    for(const [id,first,pin] of [['UX5-A-'+engine,'FictionalAlpha',pinA],['UX5-B-'+engine,'FictionalBeta',pinB]]){
      await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES($1,$2,'Recovery QA','555-0500','EMPLOYEE','loc-1')",[id,first]);await q("INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",[id]);
      await op.goto(app.url+'/app/employees/'+id+'/clocker-pin');await saveClockerPin(op,pin);await op.waitForLoadState('networkidle');
    }
    const devicesNavigation=await op.goto(app.url+'/app/settings/clocker',{waitUntil:'domcontentloaded'});assert(devicesNavigation?.ok());const setupCode=await registerTestTablet(op,'UX5 '+engine+' tablet');
    const clockerEvidence={engine,pinAttempts:[],responses:[]};(report.clockerSetup??=[]).push(clockerEvidence);
    cp.on('response',response=>{if(new URL(response.url()).pathname!=='/api/clocker/2/pin')return;let action;try{action=response.request().postDataJSON()?.action;}catch{}if(clockerEvidence.responses.length===50)clockerEvidence.responses.shift();clockerEvidence.responses.push({action:['clear','verify','status'].includes(action)?action:'other',status:response.status()});});
    currentPage=cp;await cp.bringToFront();await cp.goto(app.url+'/clocker/2');await cp.getByRole('textbox',{name:'Setup code',exact:true}).fill(setupCode);await cp.getByRole('button',{name:'Connect tablet',exact:true}).click();
    async function pin(employeeId,value){
      currentPage=cp;pinDiagnostic.phase('readiness','before');await cp.bringToFront();await cp.waitForFunction(()=>document.hasFocus()&&document.visibilityState==='visible'&&navigator.onLine);
      await cp.getByRole('heading',{name:'Enter your Employee ID',exact:true}).waitFor();await cp.waitForFunction(()=>{const i=document.querySelector('input[name=employeeId]');return i&&!i.matches(':disabled');});assert.equal(await cp.getByLabel('Employee ID',{exact:true}).inputValue(),'','Each identity starts from a cleared ID');await cp.getByLabel('Employee ID',{exact:true}).fill(employeeId);await cp.getByRole('button',{name:'Continue',exact:true}).click();
      await cp.getByRole('heading',{name:'Enter your PIN',exact:true}).waitFor();await cp.waitForFunction(()=>{const i=document.querySelector('input[name=pin]');return i&&!i.matches(':disabled');});assert.equal(await cp.locator('input[name=pin]').inputValue(),'','Identity changes start with a blank PIN');
      const attempt=await cp.evaluate(()=>({focused:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine}));clockerEvidence.pinAttempts.push(attempt);pinDiagnostic.phase('readiness','after',attempt);
      pinDiagnostic.phase('keypad','before');
      for(const digit of value)await cp.getByRole('button',{name:'Number '+digit,exact:true}).click();
      attempt.enteredDigits=await cp.locator('input[name=pin]').evaluate(input=>input.value.length);assert.equal(attempt.enteredDigits,4);pinDiagnostic.phase('keypad','after',{enteredDigits:attempt.enteredDigits});
      pinDiagnostic.phase('continue','before');await cp.getByRole('button',{name:'Continue',exact:true}).click();attempt.submitted=true;pinDiagnostic.phase('continue','after');
    }
    let clockWrites=0;const observeClockWrite=request=>{if(request.method()==='POST'&&/^\/api\/clocker\/[^/]+\/punch$/.test(new URL(request.url()).pathname))clockWrites++;};cp.on('request',observeClockWrite);
    await pin('UX5-A-'+engine,pinA);await cp.getByRole('button',{name:'Clock in',exact:true}).waitFor();let dropped=false;
    await cp.route('**/api/clocker/2/punch',async route=>{if(!dropped&&route.request().postDataJSON()?.operation==='execute'){dropped=true;assert.equal((await route.fetch()).status(),200);await route.abort('failed');}else await route.continue();});
    await cp.getByRole('button',{name:'Clock in',exact:true}).click();await cp.getByRole('button',{name:'Check if it saved',exact:true}).waitFor();assert(dropped);
    // The Clocker keeps an uncertain action in its durable iPad journal (IndexedDB nevora.clocker.recovery, since Oct 27),
    // migrating any older sessionStorage record into it. Read the exact retained intent from there.
    const journal=(action,arg)=>cp.evaluate(([action,arg])=>new Promise((resolve,reject)=>{const open=indexedDB.open('nevora.clocker.recovery');open.onerror=()=>reject(Error('journal unavailable'));open.onsuccess=()=>{const db=open.result,tx=db.transaction('pending',action==='delete'?'readwrite':'readonly'),store=tx.objectStore('pending'),r=action==='delete'?store.delete(arg):store.getAll();tx.oncomplete=()=>{db.close();resolve(action==='delete'?null:r.result.map(slot=>({key:slot.key,location:slot.location,subject:slot.pending.subject,text:JSON.stringify(slot.pending)})));};tx.onerror=()=>reject(Error('journal failed'));};}),[action,arg]);
    const slots=await journal('list');assert.equal(slots.length,1,'Exactly one uncertain action is retained');const saved=slots[0];const reference=JSON.parse(saved.text).command.commandId;
    const legacyKey='nevora.clocker.pending.v1:'+saved.location,retained=async()=>(await journal('list')).some(slot=>slot.subject===saved.subject&&slot.text===saved.text);
    // Chromium also proves an older tab's sessionStorage record is migrated, not lost: move the intent back to the legacy key.
    if(engine==='chromium'){await cp.evaluate(([key,text])=>sessionStorage.setItem(key,text),[legacyKey,saved.text]);await journal('delete',saved.key);assert.equal(await retained(),false);}
    await cp.unroute('**/api/clocker/2/punch');await cp.reload();await pin('UX5-B-'+engine,pinB);await cp.getByRole('button',{name:'Clock in',exact:true}).waitFor();assert.equal(await cp.getByRole('button',{name:'Check if it saved',exact:true}).count(),0);checked(engine+': UX-05 identity switch preserves prior uncertain intent and enables own work');
    await cp.getByRole('button',{name:'Clock in',exact:true}).evaluate(button=>{button.click();button.click();});await cp.getByRole('heading',{name:'Clock in recorded',exact:true}).waitFor();
    assert.equal((await q("SELECT count(*)::int AS n FROM time_entries WHERE employee_id=$1",['UX5-B-'+engine]))[0].n,1);assert.equal(await retained(),true,'The prior uncertain intent is retained exactly');checked(engine+': UX-05 next employee records exactly once without discarding prior receipt');
    await cp.getByRole('button',{name:'Done',exact:true}).click();await pin('UX5-A-'+engine,pinA);await cp.getByRole('button',{name:'Check if it saved',exact:true}).click();await cp.getByRole('heading',{name:'Clock in recorded',exact:true}).waitFor();assert.equal((await q("SELECT count(*)::int AS n FROM time_entries WHERE employee_id=$1",['UX5-A-'+engine]))[0].n,1);assert.equal(await retained(),false,'The recovered intent is resolved, not kept pending');assert.equal(await cp.evaluate(key=>sessionStorage.getItem(key),legacyKey),null);checked(engine+': UX-05 refresh and re-PIN recover original receipt without replay');
    cp.off('request',observeClockWrite);assert(clockWrites>0,'Replay observer detects the actual location-scoped Clocker punch requests');clockWrites=0;
    await op.bringToFront();currentPage=op;await op.waitForLoadState('networkidle');
    const heldScripts=[],scriptPattern='**/_next/static/**/*.js';let releaseScripts;
    const scriptsReady=new Promise(resolve=>{releaseScripts=resolve;});
    const holdScript=route=>{if(new URL(route.request().url()).origin!==app.url)return route.abort();const pending=scriptsReady.then(()=>route.continue());heldScripts.push(pending);return pending;};
    await op.route(scriptPattern,holdScript);
    let preinitReceiptRequests=0;
    const beforeInitialization=request=>{if(new URL(request.url()).pathname==='/api/manager/clocker-recovery')preinitReceiptRequests++;};
    op.on('request',beforeInitialization);
    try{
      await op.goto(app.url+'/app/clocker-recovery',{waitUntil:'commit'});
      await op.locator('main .c-route-state [data-b-load]:visible').waitFor();
      assert.equal(await op.getByLabel('Code from the tablet',{exact:true}).count(),0,'Company Access withholds the recovery form before initialization');
      assert.equal(await op.getByRole('button',{name:'Check code',exact:true}).count(),0,'Receipt submission is unavailable before fresh authorization');
      assert.equal(preinitReceiptRequests,0,'No receipt lookup is sent while initialization is held');
    }finally{op.off('request',beforeInitialization);releaseScripts();await Promise.all(heldScripts);}
    await op.getByLabel('Code from the tablet',{exact:true}).waitFor();assert(await op.getByLabel('Code from the tablet',{exact:true}).isEnabled());assert(await op.getByRole('button',{name:'Check code',exact:true}).isEnabled());checked(engine+': UX-05 delayed scripts withhold receipt controls until current access and initialization');
    const receiptRequests=[],receiptReplies=[];
    const requestReceipt=request=>{if(request.url().endsWith('/api/manager/clocker-recovery'))receiptRequests.push({commandId:request.postDataJSON()?.commandId});};
    const responseReceipt=async response=>{if(!response.url().endsWith('/api/manager/clocker-recovery'))return;try{const data=await response.json();receiptReplies.push({status:response.status(),state:data.state,reason:data.reason,commandId:data.commandId,observedAt:data.observedAt,validForMs:data.validForMs,receiptCount:data.receipts?.length});}catch{receiptReplies.push({status:response.status(),body:'unavailable'});}};
    op.on('request',requestReceipt);op.on('response',responseReceipt);
    try{await op.getByLabel('Code from the tablet',{exact:true}).fill(reference);await op.getByRole('button',{name:'Check code',exact:true}).click();await op.getByRole('status').filter({hasText:'This punch was saved'}).waitFor();assert.match(await op.locator('main').innerText(),/FictionalAlpha Recovery QA/);}
    catch(error){console.log(JSON.stringify({engine,receiptReview:{requests:receiptRequests,replies:receiptReplies,ui:await op.locator('main').innerText(),input:await op.getByLabel('Code from the tablet',{exact:true}).inputValue(),browser:await op.evaluate(()=>({visibility:document.visibilityState,focused:document.hasFocus(),readyState:document.readyState}))}}));throw error;}
    finally{op.off('request',requestReceipt);op.off('response',responseReceipt);}
    checked(engine+': UX-05 actual manager-assisted immutable receipt review');
    const immutableClock=()=>q('SELECT to_jsonb(c) AS row FROM clocker_command_ledger c WHERE command_id=$1 ORDER BY employee_id,device_id',[reference]);
    const beforeReceiptRefresh=await immutableClock();assert(beforeReceiptRefresh.length>0);
    let focusReads=0,releaseReceiptRead;const recoveryRead=route=>{focusReads++;return new Promise(resolve=>{releaseReceiptRead=()=>route.continue().then(resolve);});};await op.route('**/api/manager/clocker-recovery',recoveryRead);
    op.on('request',observeClockWrite);
    try{
    await op.evaluate(()=>{window.dispatchEvent(new Event('focus'));return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});assert.equal(focusReads,0,'Duplicate foreground focus does not restart a current receipt lookup');assert.equal(await op.getByRole('status').filter({hasText:'This punch was saved'}).count(),1);
    // The controller clears synchronously; React and ScopedReadFrame commit the concealed DOM afterward.
    // Keep the protected read held and do not restore focus until that commit is observed.
    await op.evaluate(()=>window.dispatchEvent(new Event('blur')));await op.getByRole('status').filter({hasText:'This punch was saved'}).waitFor({state:'detached'});assert.equal(await op.getByRole('status').filter({hasText:'This punch was saved'}).count(),0);assert.equal(focusReads,0,'Blur conceals the prior receipt without another protected read');
    const freshReceipt=op.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/clocker-recovery');await op.evaluate(()=>window.dispatchEvent(new Event('focus')));await waitUntil(()=>releaseReceiptRead);assert.equal(focusReads,1);assert.equal(await op.getByRole('status').filter({hasText:'This punch was saved'}).count(),0,'Prior receipt stays hidden while the fresh protected read is held');const release=releaseReceiptRead;releaseReceiptRead=undefined;await release();const freshReceiptResponse=await freshReceipt;assert.equal(freshReceiptResponse.status(),200);assert.equal((await freshReceiptResponse.json()).commandId,reference);
    await op.getByRole('status').filter({hasText:'This punch was saved'}).waitFor();assert.equal(await op.getByLabel('Code from the tablet',{exact:true}).inputValue(),reference);assert.match(await op.locator('main').innerText(),/FictionalAlpha Recovery QA/);assert.deepEqual(await immutableClock(),beforeReceiptRefresh);assert.equal(clockWrites,0,'Receipt refresh never replays a clock command');
    }finally{if(releaseReceiptRead)await releaseReceiptRead();await op.unroute('**/api/manager/clocker-recovery',recoveryRead);op.off('request',observeClockWrite);}
    checked(engine+': UX-05 access return retains the selected reference, withholds private receipts until a fresh protected read, and preserves the immutable clock ledger');
    const missingReference=crypto.randomUUID(),beforeMissingReceipt=await immutableClock();clockWrites=0;op.on('request',observeClockWrite);
    try{
      await op.getByLabel('Code from the tablet',{exact:true}).fill(missingReference);const missingReply=op.waitForResponse(response=>new URL(response.url()).pathname==='/api/manager/clocker-recovery'&&response.request().postDataJSON()?.commandId===missingReference);await op.getByRole('button',{name:'Check code',exact:true}).click();
      const response=await missingReply;assert.equal(response.status(),200);const missing=await response.json();assert.equal(missing.state,'ready');assert.equal(missing.commandId,missingReference);assert.deepEqual(missing.receipts,[]);
      await op.getByRole('status').getByText('Nothing is saved for this code yet',{exact:true}).waitFor();await op.getByText('It may still be on its way. Ask the person to check again on the same tablet. Don’t add the time by hand yet.',{exact:true}).waitFor();assert.equal(await op.getByRole('status').filter({hasText:'This punch was saved'}).count(),0);assert.deepEqual(await immutableClock(),beforeMissingReceipt);assert.equal(clockWrites,0,'A missing receipt never replays or cancels a clock command');
    }finally{op.off('request',observeClockWrite);}
    checked(engine+': UX-05 manager missing receipt remains unconfirmed without mutating or replaying the recorded command');
    clockWrites=0;op.on('request',observeClockWrite);try{await op.getByLabel('Code from the tablet',{exact:true}).fill(reference);await op.getByRole('button',{name:'Check code',exact:true}).click();await op.getByRole('status').filter({hasText:'This punch was saved'}).waitFor();assert.equal(await op.getByLabel('Code from the tablet',{exact:true}).inputValue(),reference);assert.match(await op.locator('main').innerText(),/FictionalAlpha Recovery QA/);assert.deepEqual(await immutableClock(),beforeMissingReceipt);await ownerContext.setOffline(true);await op.evaluate(()=>window.dispatchEvent(new Event('offline')));await op.getByRole('status').filter({hasText:'This punch was saved'}).waitFor({state:'detached'});assert.equal(await op.getByText('FictionalAlpha Recovery QA',{exact:false}).count(),0);assert.deepEqual(await immutableClock(),beforeMissingReceipt);assert.equal(clockWrites,0,'Positive receipt lookup and offline retirement never replay a clock write');}finally{op.off('request',observeClockWrite);}checked(engine+': UX-05 manager review offline privacy clearing');
    const recoveryId='UX1-'+engine,recoveryEmail='ux1-'+engine+'@example.invalid';
    recoveryEmployee=recoveryId;
    await q("INSERT INTO employees(id,first_name,last_name,phone,email,role,primary_location_id) VALUES($1,'Fictional Recovery','Employee','555-0101',$2,'EMPLOYEE','loc-1')",[recoveryId,recoveryEmail]);await q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)",[recoveryId,password]);await q("INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",[recoveryId]);
    const {context:recoveree,page:rp}=await context(browser,recoveryId),publicContext=await browser.newContext({viewport:{width:390,height:1000},serviceWorkers:'block'});await publicContext.route('**/*',route=>new URL(route.request().url()).origin===app.url?route.continue():route.abort());const fp=await publicContext.newPage();currentPage=fp;fp.setDefaultTimeout(15000);fp.on('pageerror',error=>report.errors.push('Recovery runtime: '+error.message));
    const recovery={engine,calls:[]},calls=new Map();report.recovery.push(recovery);
    fp.on('request',request=>{const path=new URL(request.url()).pathname;if(!['/api/auth/recovery','/api/auth/reset-access'].includes(path))return;const call={path,startedAt:Date.now()};calls.set(request,call);recovery.calls.push(call);});
    fp.on('response',async response=>{const call=calls.get(response.request());if(!call)return;call.status=response.status();call.elapsedMs=Date.now()-call.startedAt;try{const data=await response.json();call.state=['accepted','reset','invalid','unavailable'].includes(data.state)?data.state:'unclassified';}catch{call.state='unreadable';}});
    fp.on('requestfailed',request=>{const call=calls.get(request);if(!call)return;call.elapsedMs=Date.now()-call.startedAt;call.failure=/aborted|cancelled/i.test(request.failure()?.errorText??'')?'cancelled':'failed';});
    const openReset=async path=>{
      await fp.bringToFront();currentPage=fp;
      if(new URL(fp.url()).pathname==='/reset-access')await fp.goto('about:blank');
      const response=await fp.goto(app.url+path,{waitUntil:'domcontentloaded'});assert(response?.ok());
      await fp.locator('#reset-password:enabled').waitFor();
      if(path.includes('#proof='))await fp.getByRole('status').getByText('Reset link accepted',{exact:true}).waitFor();
      else await fp.getByLabel('Reset code',{exact:true}).waitFor();
      await fp.waitForFunction(()=>window.location.hash==='');
    };
    const submitReset=async(password,success)=>{
      await fp.getByLabel('New password',{exact:true}).fill(password);
      await fp.getByLabel('Confirm password',{exact:true}).fill(password);
      const [response]=await Promise.all([fp.waitForResponse(app.url+'/api/auth/reset-access'),fp.getByRole('button',{name:'Save new password',exact:true}).click()]);
      assert.equal(response.status(),success?200:400);
      if(success){
        assert.deepEqual(await response.json(),{state:'reset'});
        await fp.getByRole('heading',{name:'Password updated',level:1,exact:true}).waitFor();
        await fp.getByRole('status').getByText('For your safety, we signed you out on every device.',{exact:true}).waitFor();
      }else{
        assert.equal((await response.json()).state,'invalid');
        const refusal=fp.getByRole('alert').filter({hasText:'This link can’t be used'});
        await refusal.getByText('This link has expired or was already used. Reset links last 15 minutes.',{exact:true}).waitFor();
        assert.equal(await refusal.getByRole('link',{name:'Get a new reset link',exact:true}).getAttribute('href'),'/forgot-access');
      }
    };
    const boundaryHeaders={origin:app.url,'x-nevora-recovery':'1'},unknownReply=await fp.request.post(app.url+'/api/auth/recovery',{headers:boundaryHeaders,data:{employeeId:'UNKNOWN-'+engine,email:'unknown@example.invalid'}});assert.equal(unknownReply.status(),202);const unknownBody=await unknownReply.json();
    await fp.goto(app.url+'/login');await fp.getByRole('link',{name:'Forgot password?',exact:true}).click();await fp.getByRole('heading',{name:'Reset your password',exact:true}).waitFor();await fp.getByLabel('Employee ID',{exact:true}).fill(recoveryId);await fp.getByLabel('Email',{exact:true}).fill(recoveryEmail);
    for(const width of [320,390,768,1440]){await fp.setViewportSize({width,height:1000});assert(await fp.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));checked(engine+': UX-01 recovery geometry '+width);}
    assert(await fp.locator('form').evaluate(form=>form.checkValidity()),'Recovery form validity');assert.equal(await fp.getByLabel('Email',{exact:true}).inputValue(),recoveryEmail);
    const sent=fp.waitForResponse(response=>response.url().endsWith('/api/auth/recovery')); await fp.getByRole('button',{name:'Email me a reset link',exact:true}).click();const knownReply=await sent;assert.equal(knownReply.status(),202);assert.deepEqual(await knownReply.json(),unknownBody);await waitUntil(()=>smtp.messages.some(m=>m.recipient.includes(recoveryEmail)));checked(engine+': UX-01 known/unknown identical response and fictional registered-channel delivery');
    const mail=smtp.messages.find(m=>m.recipient.includes(recoveryEmail)).body.replace(/=\r\n/g,'').replace(/=3D/g,'='),emailProof=mail.match(/reset-access#proof=([A-Za-z0-9_-]{43})/)?.[1];assert(emailProof);
    await openReset('/reset-access#proof='+emailProof);assert.equal(await fp.locator('#reset-proof').inputValue(),emailProof);checked(engine+': UX-01 fragment proof consumed into form without URL/query exposure');
    await submitReset('Fictional Reset Password '+engine,true);
    const staleSession=await rp.request.post(app.url+'/api/timecards',{headers:{origin:app.url,'x-nevora-timecards':'1','x-nevora-actor':recoveryId},data:{startDate:'2026-09-21',endDate:'2026-09-27'}});assert([401,403].includes(staleSession.status()));assert.equal((await q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id=$1",[recoveryId]))[0].n,0);checked(engine+': UX-01 reset invalidates current portal authority');
    await openReset('/reset-access#proof='+emailProof);await submitReset('Fictional Attempt Reuse',false);checked(engine+': UX-01 reused proof rejected with recovery path');
    await mp.bringToFront();currentPage=mp;await mp.goto(app.url+'/app/account-recovery');const assisted=await issueAssistedRecovery(mp,recoveryId,'Fictional in-person identity confirmed through established workplace process.');
    await openReset('/reset-access');await fp.getByLabel('Reset code',{exact:true}).fill(assisted);
    recovery.assistedSubmit=await fp.evaluate(()=>({focused:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine}));
    await submitReset(TEST_PASSWORD,true);checked(engine+': UX-01 inaccessible-channel assisted proof resets through the same protocol');
    await fp.getByRole('link',{name:'Sign in',exact:true}).click();await fp.getByLabel('Employee ID',{exact:true}).fill(recoveryId);await fp.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);await Promise.all([fp.waitForURL(u=>u.pathname==='/app'),fp.getByRole('button',{name:'Sign in',exact:true}).click()]);checked(engine+': UX-01 normal new-password sign-in after reset');
    await mp.bringToFront();currentPage=mp;await mp.goto(app.url+'/app/account-recovery');const expiring=await issueAssistedRecovery(mp,recoveryId,'Fictional established verification for expiry regression.');
    await q("UPDATE password_recovery_proofs SET created_at=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE token_hash=$1",[createHash('sha256').update(expiring).digest('hex')]);await openReset('/reset-access#proof='+expiring);await submitReset('Fictional Expired Reset',false);checked(engine+': UX-01 expired proof gives the safe recovery path');
    lifecycle='context-close';
    for(const context of [recoveree,publicContext,clockContext,ownerContext,lead,employee,management]){
      for(const page of context.pages())await page.waitForLoadState('networkidle');
      await context.close();
    }
  }
  report.scenarioComplete=true;
}catch(error){
  if(currentPage){
    await hoursReturnDiagnostics.find(entry=>entry.page===currentPage)?.observer.close('failure');
    const activePinDiagnostic=pinDiagnostics.find(entry=>entry.page===currentPage)?.observer;
    if(activePinDiagnostic)await activePinDiagnostic.captureFailure();
    report.failurePage=await runPinDiagnosticObservation(()=>currentPage.evaluate(()=>({path:location.pathname.replace(/[A-Za-z0-9_-]{32,}/g,'[opaque]'),focused:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine,clockerPin:document.querySelector('[data-clocker-pin]')?.getAttribute('data-clocker-pin'),alerts:document.querySelectorAll('[role=alert]').length}))).catch(error=>({state:'unavailable',category:pinFailureCategory(error)}));
    report.failureLifecycle=await runPinDiagnosticObservation(()=>currentPage.evaluate(()=>window.__nevoraLifecycle?.slice(-120)??null)).catch(error=>({state:'unavailable',category:pinFailureCategory(error)}));console.log(JSON.stringify({failureLifecycle:report.failureLifecycle}));
    await currentPage.screenshot({path:join(evidence,'recovery-failure.png'),fullPage:true,timeout:1000,mask:[currentPage.locator('input,textarea')]}).catch(error=>{report.failureScreenshot={state:'unavailable',category:pinFailureCategory(error)};activePinDiagnostic?.failure('screenshot',error);});
  }
  if(app){
    try{
      report.databaseWaits=await app.database.executor.query({text:"SELECT state,wait_event_type,wait_event,count(*)::int AS connections FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event",values:[]});
      if(recoveryEmployee)report.recoveryProofs=await app.database.executor.query({text:'SELECT method,used_at IS NOT NULL AS consumed,retired_at IS NOT NULL AS retired FROM password_recovery_proofs WHERE employee_id=$1 ORDER BY created_at',values:[recoveryEmployee]});
    }catch{report.databaseDiagnostics='unavailable';}
    try{
      const log=(await readFile(join(app.root,'next.log'),'utf8')).replace(/\[[0-9;]*m/g,'').replaceAll(String.fromCharCode(27),'');
      report.recoveryServerRequests=log.split('\n').flatMap(line=>{
        const match=line.match(/\b(POST|GET) (\/api\/auth\/(?:recovery|reset-access)|\/api\/manager\/account-recovery) (\d{3}) in ([\d.]+)(ms|s)/);
        const duration=pattern=>{const value=line.match(pattern);return value?Number(value[1])*(value[2]==='s'?1000:1):null;};
        return match?[{method:match[1],path:match[2],status:Number(match[3]),elapsedMs:Number(match[4])*(match[5]==='s'?1000:1),compileMs:duration(/compile: ([\d.]+)(ms|s)/),renderMs:duration(/render: ([\d.]+)(ms|s)/)}]:[];
      }).slice(-32);
    }catch{report.serverDiagnostics='unavailable';}
  }
  report.errors.push(error instanceof Error?error.stack:String(error));process.exitCode=1;console.error(error);
}
finally{
  for(const entry of hoursReturnDiagnostics)await entry.observer.close('unreached');
  report.employeeHoursReturn=hoursReturnDiagnostics.map(entry=>entry.observer.snapshot());
  lifecycle='browser-close';
  for(const browser of browsers)await browser.close();if(app)await app.close();if(smtp)await smtp.close();
  for(const entry of pinDiagnostics)await entry.observer.close();
  report.clockerPinReadiness=pinDiagnostics.map(entry=>entry.observer.snapshot());
  report.runtimeClosed=true;
  Object.assign(report,finalizeRoleRedirectDiagnostics(report,'D3-M'));
  await writeFile(join(evidence,'report.json'),JSON.stringify(report,null,2));
  if(report.errors.length)process.exitCode=1;
  console.log(JSON.stringify({checkpoint,sourceClean:report.sourceClean,checks:report.checks.length,errors:report.errors.length,evidence}));
}
