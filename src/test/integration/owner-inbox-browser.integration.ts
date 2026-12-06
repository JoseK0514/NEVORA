import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createOwnedNextApp} from './owned-next-app';
import {OWNED_COLLAB_ORIGIN} from './owned-collab-origin';
import {startOwnedTlsProxy} from './owned-tls-proxy';
import {seedOwnedApp,seedOwnedScenario,assignOwnedManagerCompanyAccess,grantOwnedManagerWorkforcePermission,TEST_PASSWORD} from './owned-app-fixture';
import {publishScheduleWithRevision} from './management-api';
import {businessDate,businessTime} from '../../lib/business-time';
import {weekStartFor} from '../../lib/date-utils';
import {AUTH_LANG_COOKIE} from '../../lib/auth-copy';
import {assignOperationalScope, readOwnerOperationalScope} from '../../lib/company-access/operational-scope.server';
import {fixtureProof} from './shift-change-api';

it('keeps real Owner coverage first with matching selection, keyboard return and preserved Manager order',async()=>{
 const evidence=process.env.NEVORA_OWNER_INBOX_EVIDENCE;if(!evidence)throw Error('Select explicit external Owner Inbox evidence');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const origin=OWNED_COLLAB_ORIGIN;
 const app=await createOwnedNextApp(evidence,{production:true,portalHttpsOrigin:origin}),checks:unknown[]=[],captures:string[]=[],errors:string[]=[],messages:unknown[]=[],failedRequests:unknown[]=[];
 let proxy: Awaited<ReturnType<typeof startOwnedTlsProxy>> | undefined;
 // Keep Node and PostgreSQL on their real clock, but keep the test day at least
 // six hours from midnight in the fictional workspace for the entire run.
 const fixtureNow = new Date();
 const puertoRicoHour = Number(businessTime(fixtureNow, 'America/Puerto_Rico').slice(0,2));
 const timeZone = puertoRicoHour >= 6 && puertoRicoHour < 18 ? 'America/Puerto_Rico' : 'Asia/Singapore';
 const q=(text:string,values:unknown[]=[])=>app.database.executor.query({text,values});let browser:{close():Promise<void>}|undefined,shotFailure:(()=>Promise<void>)|undefined;
 try{
  proxy=await startOwnedTlsProxy({[origin]:app.url});
  await q('UPDATE workspaces SET time_zone=$1 WHERE singleton=true',[timeZone]);
  await seedOwnedApp(app.database.executor);
  const f=await seedOwnedScenario(app.database.executor,'OWNERINBOX',0),manager=f.actors[0],scopedManager=f.actors[2];
  const reviewer=(await seedOwnedScenario(app.database.executor,'INBOXREVIEWER',1)).actors[2];
  await q("UPDATE employees SET role='MANAGER' WHERE id=$1",[manager]);await assignOwnedManagerCompanyAccess(app.database.executor,manager);
  const ownerProof=await fixtureProof(app.database.executor,'QAOWNER');
  for(const actor of [scopedManager,reviewer]){
   await q("UPDATE employees SET role='MANAGER' WHERE id=$1",[actor]);
   const scopeView=await readOwnerOperationalScope(ownerProof,actor,app.database.executor);
   if(scopeView.state!=='ready')throw Error('Scoped Manager fixture unavailable');
   const current=scopeView.data.current;
   const assigned=await assignOperationalScope(ownerProof,actor,{
    action:'ASSIGN',operationId:randomUUID(),expectedEmployeeVersion:current.employeeUpdatedAt,
    expectedRoleGeneration:current.roleGeneration,expectedScopeRevision:current.scopeRevision,scope:{mode:'LOCATIONS',locationIds:['loc-1']},
   },app.database.executor);
   expect(assigned.state).toBe('saved');
  }
  await grantOwnedManagerWorkforcePermission(app.database.executor,reviewer,'loc-1','APPROVE_LEAVE');
  const today=businessDate(fixtureNow,timeZone),week=weekStartFor(today);
  for(const [index,locationId]of ['loc-1','loc-2'].entries()){
   const id='owner-inbox-'+index;await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES($1,$2,$3,'DRAFT','QAOWNER')",[id,locationId,week]);
   if(!index)await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,position_id) VALUES('owner-inbox-missed',$1,$2,$3,'00:00','24:00','qa-pos')",[id,f.actors[1],today]);
   await publishScheduleWithRevision({locationId,weekStart:week,managerId:'QAOWNER'},app.database.executor);
  }
  for(const engine of ['chromium','webkit','firefox']){
   const active=await runtime[engine].launch({headless:true});browser=active;
   for(const actor of ['QAOWNER',manager,scopedManager,reviewer]){
    const context=await active.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',serviceWorkers:'block',proxy:{server:proxy.server},ignoreHTTPSErrors:true}),page=await context.newPage();page.setDefaultTimeout(15000);
    let step='sign-in';
    const enterInbox=async()=>{
     step='open Inbox';
     await page.locator('.sidebar a[href="/app/inbox"]').click();
     await page.waitForURL(origin+'/app/inbox');
    };
    const closeContext=async()=>{step='close test context';await context.close();};
    const observePage=(observed:typeof page)=>{
     observed.on('pageerror',(error:Error)=>errors.push(engine+' '+actor+' '+step+': '+error.message));
     observed.on('requestfailed',(request:{url():string;method():string;failure():{errorText:string}|null})=>{
      failedRequests.push({engine,actor,step,url:request.url(),method:request.method(),failure:request.failure()?.errorText});
     });observed.on('console',(m:{type():string;text():string})=>{if(['error','warning'].includes(m.type()))messages.push({engine,actor,type:m.type(),text:m.text()});});
     // The loopback TLS proxy rejects other destinations. Observe every request without
     // transferring it through Playwright routing while WebKit swaps documents.
     observed.on('request',(request:{url():string})=>{
      const url=new URL(request.url());
      if(['http:','https:'].includes(url.protocol)&&url.origin!==origin)errors.push(engine+' '+actor+': External origin '+url.origin);
     });
    };
    observePage(page);
    shotFailure=async()=>{await page.screenshot({path:evidence+'/'+engine+'-'+actor+'-failure.png',fullPage:false});};
    await page.goto(origin+'/login');await page.getByLabel('Employee ID',{exact:true}).fill(actor);await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(origin+'/app');
    if(actor===scopedManager||actor===reviewer){
     const read=page.waitForResponse((response:{url():string})=>new URL(response.url()).pathname==='/api/manager/action-center');
     await enterInbox();
     await page.setViewportSize({width:engine==='webkit'?390:1440,height:900});
     const response=await read;
     expect(response.status()).toBe(200);
     expect(response.request().headers()['x-nevora-action-center-scope']).toBe('assigned');
     const snapshot=await response.json();
     expect(snapshot.state).toBe('ready');
     expect(snapshot.items.some((item:{locationId?:string})=>item.locationId==='loc-1')).toBe(true);
     expect(snapshot.items.every((item:{locationId?:string})=>!item.locationId||item.locationId==='loc-1')).toBe(true);
     await page.locator('[data-todo-state="ready"]').waitFor({state:'attached'});
     expect(snapshot.canReviewTimeOff).toBe(actor===reviewer);
     const timeOff=page.locator('main a[href="/app/requests"]:visible');
     expect(await timeOff.count()).toBe(actor===reviewer?1:0);
     if(actor===reviewer){
      step='open assigned Time off requests';
      await timeOff.click();
      await page.waitForURL(origin+'/app/requests');
      await page.getByRole('heading',{name:'Time off requests',exact:true}).filter({visible:true}).first().waitFor();
     }
     expect(await page.locator('main a[href="/app/exchange"]:visible').count()).toBe(0);
     expect(await page.getByRole('button',{name:'Try again',exact:true}).count()).toBe(0);
     checks.push({engine,actor,name:actor===reviewer?'Location Manager with the leave approval grant opens Time off requests':'Location Manager without the leave approval grant sees no Time off shortcut'});
     await closeContext();
     continue;
    }
    // Things to do (board O-Inbox): one card per kind with its count; each row opens the full review (no inline detail pane).
    await enterInbox();
    await page.locator('[data-todo-state="ready"]').waitFor({state:'attached'});await page.locator('#b-todo-not-clocked-in').waitFor();await page.locator('#b-todo-open').waitFor();
    const ordered=await page.locator('main section[id^="b-todo-"]').evaluateAll((els:HTMLElement[])=>els.map(el=>el.id));expect(ordered.slice(0,2)).toEqual(['b-todo-open','b-todo-not-clocked-in']);
    const first=page.locator('main section[id^="b-todo-"]').first();
    expect(await first.innerText()).toContain('Today');
    const runningShift=page.locator('#b-todo-not-clocked-in').getByRole('button',{name:/QA OWNERINBOX Blair/});
    await runningShift.press('Enter');
    const inspection=page.getByRole('dialog',{name:'Scheduled',exact:true});
    await inspection.getByRole('heading',{name:'QA OWNERINBOX Blair',exact:true}).waitFor();
    await inspection.getByText('Main Office · Customer Support · Not clocked in',{exact:true}).waitFor();
    expect(await inspection.getByRole('link',{name:'View schedule',exact:true}).getAttribute('href'))
     .toBe('/app/schedule?week='+week+'&location=loc-1&day='+today);
    await page.keyboard.press('Escape');
    await inspection.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.matches('#b-todo-not-clocked-in button'));
    expect(await runningShift.evaluate((button:HTMLElement)=>button===document.activeElement)).toBe(true);
    checks.push({engine,actor,name:'Coverage stays first; Enter opens the correct running shift and Escape returns focus to its row'});
    if(actor==='QAOWNER'){
     step='open shift and return to Inbox';
     const cover=page.locator('#b-todo-open a').first(),target=await cover.getAttribute('href');expect(target).toBeTruthy();await cover.focus();await page.keyboard.press('Enter');await page.waitForURL((url:URL)=>url.pathname+url.search+url.hash===target||url.pathname===new URL(target!,origin).pathname);await page.goBack();await page.waitForURL(origin+'/app/inbox');await page.locator('#b-todo-open a').first().waitFor();checks.push({engine,actor,name:'Keyboard Enter on the first open shift opens its full review; Back returns to Things to do'});
     step='measure responsive Inbox';
     for(const theme of ['light','dark'])for(const width of [320,390,768,844,1024,1280,1440])for(const scale of [100,200]){
      await page.setViewportSize({width,height:width===844?390:1000});await page.evaluate(({theme,scale}:{theme:string;scale:number})=>{document.documentElement.dataset.theme=theme;document.documentElement.style.fontSize=scale+'%';},{theme,scale});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),engine+' '+theme+' '+width+' '+scale).toBe(true);
      const filename=evidence+'/'+engine+'-'+theme+'-'+width+'-'+scale+'.png';await page.screenshot({path:filename,fullPage:false});captures.push(filename);
     }
     checks.push({engine,actor,name:'Viewport reflow across 7 widths, both themes,100/200 text; viewport captures only'});
    }
    if((engine==='chromium'&&actor==='QAOWNER')||(engine==='webkit'&&actor===manager)){
     // Finish the protected task read before the clock-ins read. Only the task
     // list is emptied for this boundary test; the attendance reply is real.
     const spanish=engine==='webkit';
     // Start with a fresh document so unloading an existing one cannot cancel
     // speculative navigation requests while the two authoritative reads are held.
     const waitingPage=await context.newPage();
     waitingPage.setDefaultTimeout(15000);
     observePage(waitingPage);
     await waitingPage.setViewportSize({width:spanish?390:1440,height:900});
     await context.addCookies([{name:AUTH_LANG_COOKIE,value:spanish?'es':'en',url:origin}]);
     type HeldResponse={json():Promise<Record<string,unknown>>};
     type HeldRoute={fetch():Promise<HeldResponse>;fulfill(value:{response:HeldResponse;json?:unknown}):Promise<void>};
     let releaseClockIns:()=>void=()=>{};
     const clockInsGate=new Promise<void>(resolve=>{releaseClockIns=resolve;});
     await waitingPage.route('**/api/manager/action-center',async(route:HeldRoute)=>{
      const response=await route.fetch(),data=await response.json();
      await route.fulfill({response,json:data.state==='ready'
       ? {...data,items:[],counts:{total:0,scheduling:0,requests:0,timekeeping:0}} : data});
     });
     await waitingPage.route('**/api/manager/today',async(route:HeldRoute)=>{
      const response=await route.fetch();
      await clockInsGate;
      await route.fulfill({response});
     });
     try {
      step='open a fresh Inbox for the clock-in waiting state';
      await waitingPage.goto(origin+'/app/inbox',{waitUntil:'domcontentloaded'});
      const waiting=waitingPage.locator('.b-statecard[data-kind="loading"] .b-statecard__s');
      const checking=spanish?'Verificando los ponches de entrada…':'Checking clock-ins…';
      await waiting.filter({hasText:checking}).waitFor();
      expect(await waitingPage.getByText(spanish?'Estás al día':'You’re all set',{exact:true}).count()).toBe(0);
      expect(await waitingPage.locator('[data-todo-state="clear"]').count()).toBe(0);
      if(spanish){
       await waitingPage.evaluate(()=>{document.documentElement.style.fontSize='200%';});
       expect(await waitingPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
      }
      const filename=evidence+'/'+engine+'-clock-ins-pending.png';
      await waitingPage.screenshot({path:filename,fullPage:false});captures.push(filename);
     } finally {
      releaseClockIns();
      // Finish any held or renewing requests before disposing their browser context.
      await waitingPage.unrouteAll({behavior:'wait'});
     }
     await waitingPage.locator('#b-todo-not-clocked-in').getByRole('button',{name:/QA OWNERINBOX Blair/}).waitFor();
     expect(await waitingPage.locator('[data-todo-state="clear"]').count()).toBe(0);
     checks.push({engine,actor,name:'An empty task result stays pending until real clock-ins arrive; the missed punch then appears'});
    }
    await closeContext();
   }
   await active.close();browser=undefined;
  }
  expect(errors).toEqual([]);
 }catch(error){await shotFailure?.().catch(()=>{});throw error;}finally{await browser?.close();await proxy?.close();await app.close();await writeFile(evidence+'/results.json',JSON.stringify({fixtureNow:fixtureNow.toISOString(),timeZone,checks,captures,errors,messages,failedRequests,scope:'Owned real Owner Inbox ordering and shared Manager compatibility, no policy/decision/provider mutation'},null,2));}
},600000);
