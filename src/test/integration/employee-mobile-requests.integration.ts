import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,seedOwnedScenario,TEST_PASSWORD} from './owned-app-fixture';
import {fixtureProof,reviewedFixtureSource} from './shift-change-api';
import {publishScheduleWithRevision} from './management-api';
import {executeShiftChange} from '../../lib/data/shift-changes';
import {readEmployeeRequests} from '../../lib/data/employee-requests.server';
import {measureRenderedContrast} from '../../../scripts/browser-contrast.mjs';
import {addDays} from '../../lib/date-utils';


it('integrates protected Employee Requests and eligible pickup using actual SQL and three browser engines',async()=>{
 const evidence=process.env.NEVORA_EMPLOYEE_MOBILE_EVIDENCE;
 if(!evidence)throw Error('Select explicit external evidence directory');
 await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence),checks:{engine:string;name:string}[]=[],captures:string[]=[],contrast:{engine:string;theme:string;width:number;ratio:number}[]=[],messages:{engine:string;type:string;text:string;expected:boolean;stage:string;url:string}[]=[];
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 let browser:{close():Promise<void>}|undefined,failed:(()=>Promise<void>)|undefined;
 try{
  await seedOwnedApp(app.database.executor);
  for(const [index,engine] of ['chromium','webkit','firefox'].entries()){
   const record=(name:string)=>checks.push({engine,name});
   const f=await seedOwnedScenario(app.database.executor,'REQ'+index,index),actor=f.actors[0];
   await q("UPDATE employees SET role='EMPLOYEE',first_name='Alex',last_name='Rivera' WHERE id=$1",[actor]);
   if(index===0){
    await q("SELECT nevora_set_workspace_presentation($1,'workspace-fuel','QAOWNER',0,$2,repeat('a',64))",[randomUUID(),JSON.stringify({version:1,brand:{},modules:{disabled:['marketplace','timeOff']}})]);
    const off=await readEmployeeRequests(await fixtureProof(app.database.executor,actor),app.database.executor);
    expect(off.state).toBe('ready');if(off.state==='ready'){expect(off.modules).toEqual({timeOff:false,marketplace:false});expect(off.open).toEqual([]);expect(off.recent).toEqual([]);}
    await q("SELECT nevora_set_workspace_presentation($1,'workspace-fuel','QAOWNER',1,$2,repeat('b',64))",[randomUUID(),JSON.stringify({version:1,brand:{},modules:{disabled:[]}})]);
    record('Real SQL: persisted disabled modules release no module-owned requests or pickup facts');
   }
   await q("UPDATE shifts SET start_time='22:00',end_time='06:00',is_designated_lead=false WHERE id=$1",[f.targetId]);
   const blockedId='req-blocked-'+index;
   await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,position_id) VALUES($1,$2,$3,$4,'08:00','16:00','qa-pos')",[blockedId,'qa-REQ'+index+'-schedule-1',f.actors[2],f.sourceDate]);
   await publishScheduleWithRevision({locationId:'loc-2',weekStart:f.week,managerId:'QAOWNER'},app.database.executor);
   for(const [sourceId,owner] of [[f.targetId,f.actors[1]],[blockedId,f.actors[2]]]){
    const result=await executeShiftChange(await fixtureProof(app.database.executor,owner),{kind:'OFFER_COVERAGE',...await reviewedFixtureSource(app.database.executor,sourceId),operationId:randomUUID()},app.database.executor);
    expect(result.status).toBe('pending');
   }
   await q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status) VALUES($1,$2,$3,$3,'OWN PRIVATE REASON','PENDING'),($4,$5,$3,$3,'PEER PRIVATE REASON','PENDING')",['req-own-'+index,actor,f.sourceDate,'req-peer-'+index,f.actors[1]]);
   const proof=await fixtureProof(app.database.executor,actor);
   const own=await readEmployeeRequests(proof,app.database.executor);
   expect(own.state).toBe('ready');if(own.state!=='ready')throw Error('Requests read not ready');
   expect(own.open?.filter(row=>row.check==='eligible')).toHaveLength(1);
   expect(own.open?.filter(row=>row.check==='refused')).toHaveLength(1);
   expect(own.open?.find(row=>row.check==='eligible')?.outcome).toBe('completed');
   await q("UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage,mode}','\"MANAGER_REVIEW\"')");
   const manual=await readEmployeeRequests(proof,app.database.executor);
   expect(manual.state).toBe('ready');if(manual.state==='ready')expect(manual.open?.find(row=>row.check==='eligible')?.outcome).toBe('pending');
   await q("UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage,mode}','\"AUTOMATIC_WHEN_VALID\"')");
   expect(JSON.stringify(own)).not.toMatch(/PRIVATE REASON|req-peer-|sessionTokenHash|requestedByName|reasonNote/);
   await q("UPDATE employees SET role='OWNER' WHERE id=$1",[actor]);
   expect(await readEmployeeRequests(proof,app.database.executor)).toEqual({state:'unavailable',reason:'access_denied'});
   await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[actor]);
   await q("UPDATE employees SET role='LEAD' WHERE id=$1",[actor]);
   expect((await readEmployeeRequests(await fixtureProof(app.database.executor,actor),app.database.executor)).state).toBe('ready');
   expect(await readEmployeeRequests(proof,app.database.executor)).toEqual({state:'unavailable',reason:'access_denied'});
   await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[actor]);
   record('Real SQL: own minimal projection, positive vs refused eligibility, actual role guard and no private reasons');
   const activeBrowser=await runtime[engine].launch({headless:true});browser=activeBrowser;
   const context=await activeBrowser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   const page=await context.newPage();
   page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);
   let expectedFailure=false,stage='login',binding='';
   page.on('request',(request:{url():string;headers():Record<string,string>})=>{if(new URL(request.url()).pathname==='/api/employee/requests')binding=request.headers()['x-nevora-employee-view']??'';});
   page.on('console',(message:{type():string;text():string})=>{if(['error','warning'].includes(message.type()))messages.push({engine,type:message.type(),text:message.text(),expected:expectedFailure,stage,url:page.url()});});
   page.on('pageerror',(error:Error)=>messages.push({engine,type:'pageerror',text:error.message,expected:false,stage,url:page.url()}));
   failed=async()=>{await page.screenshot({path:evidence+'/'+engine+'-failure.png',fullPage:false});await writeFile(evidence+'/'+engine+'-failure.html',await page.locator('body').innerHTML());};
   await context.route('**/*',async(route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(app.url).origin){await route.abort();return;}await route.continue();});
   // The visible Direction B view and the state marker share one private read. The marker lives in the hidden fallback.
   const view=page.locator('.em-requests-mobile .b-screen:visible');
   const observeState=(state:string)=>page.locator('.em-requests-mobile [data-requests-state="'+state+'"]').waitFor({state:'attached'});
   const ready=()=>observeState('ready');
   const reread=async()=>{const read=page.waitForResponse((response:{url():string})=>new URL(response.url()).pathname==='/api/employee/requests');await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await read;await ready();};
   const load=async(path:string)=>{await page.goto(app.url+path);await ready();};
   const shot=async(name:string)=>{const file=engine+'-'+name+'.png';await page.screenshot({path:evidence+'/'+file,fullPage:false,style:'nextjs-portal {visibility:hidden;}'});captures.push(file);};
   const shiftCards=view.locator('#b-open-eligible .b-row'),pickup=shiftCards.getByRole('button',{name:/^Pick up /});
   await page.goto(app.url+'/login');
   await page.getByLabel('Employee ID',{exact:true}).fill(actor);
   await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
   await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(app.url+'/app');
   await page.getByRole('heading',{name:'Welcome back, Alex',exact:true}).waitFor();
   await page.locator(':is(#b-home-shift,#home-shift):visible').waitFor();
   stage='requests';
   await load('/app/requests/hub');
   expect(await page.getByRole('heading',{name:'Requests',exact:true}).count()).toBe(1);
   expect(await view.getByRole('link',{name:'Request time off',exact:true}).getAttribute('href')).toBe('/app/requests?tab=new');expect(await view.getByRole('link',{name:'New request',exact:true}).count()).toBe(0);
   expect(await view.locator('#b-requests-waiting a[href="/app/requests?requestId=req-own-'+index+'"]').count()).toBe(1);
   expect(await view.locator('a[href*="req-peer-"]').count()).toBe(0);
   expect(await view.innerText()).not.toContain('PRIVATE REASON');
   expect(binding).toMatch(/^[a-f0-9]{64}$/);
   const foreign=await page.request.get(app.url+'/api/employee/requests?employeeId='+f.actors[1],{headers:{'X-Nevora-Employee-View':binding}});
   expect(foreign.status()).toBe(400);expect(await foreign.json()).toEqual({state:'unavailable',reason:'access_denied'});
   await shot('requests-hub');
   if(index===0){
    // Presentation-only partial-read fixture derived from the actual own response. No peer rows or authorization facts are fabricated.
    stage='controlled-incoming-unavailable';
    await page.route('**/api/employee/requests',async(route:{fetch(options:{timeout:number}):Promise<{json():Promise<Record<string,unknown>>}>;fulfill(options:{response:unknown;json:unknown}):Promise<void>})=>{
     const response=await route.fetch({timeout:10000});const body=await response.json();await route.fulfill({response,json:{...body,incoming:null}});
    });
    await reread();
    const incomingNotice=view.locator('#b-requests-waiting .eb-inline [role="status"]');await incomingNotice.waitFor();
    expect(await incomingNotice.innerText()).toContain('Swaps for you couldn’t be checked.');
    expect(await view.getByRole('link',{name:'Open swaps for you',exact:true}).getAttribute('href')).toBe('/app/exchange?tab=foryou');
    await shot('incoming-unavailable');
    await page.unroute('**/api/employee/requests');
    await view.getByRole('button',{name:'Try again',exact:true}).click();
    await incomingNotice.waitFor({state:'hidden'});
    record('Controlled incoming-null presentation has a recovery action and destination; retry restores actual checked zero');
    stage='requests';
   }
   // Board E-OpenShifts: Open shifts is reached from Schedule (the Open shifts row, then the shift's Pick up; the hub no longer lists it); its back goes to Schedule.
   // Nov 1 upscale S13: the Open shifts card is one row link (no View button), named by what it holds.
   // The page streams in after the document's load (React reveals the streamed Schedule a moment later and can swap it once),
   // so wait for the row and then for exactly one, as the old View click's auto-wait did.
   const [offer]=await q<{id:string}>("SELECT id FROM shift_exchanges WHERE source_shift_id=$1 AND status='OPEN'",[f.targetId]),[openShift]=await q<{date:string}>('SELECT date::text AS date FROM shifts WHERE id=$1',[f.targetId]);
   await page.goto(app.url+'/app/schedule?week='+f.week);
   const openHref='/app/schedule?week='+f.week+'&view=open';
   const openRow=page.locator('.b-screen a[href="'+openHref+'"]:visible');
   // The streamed schedule briefly renders its server frame before the private client read.
   await expect.poll(()=>openRow.count()).toBe(1);
   expect(await openRow.innerText()).toMatch(/shifts? offered by (?:a coworker|coworkers)/i);
   expect(await page.getByRole('link',{name:'View open shifts',exact:true}).count()).toBe(0);
   await openRow.click();await page.waitForURL(/\/app\/schedule\?.*view=open/);
   const offerHref='/app/exchange?tab=available#request-'+offer.id;
   await page.locator('.b-screen a[href="'+offerHref+'"]:visible').click();
   await page.waitForURL(app.url+offerHref);await ready();
   await view.getByRole('heading',{name:'Pick up and swap',exact:true}).waitFor();
   expect(await page.locator('.mobile-header .brand:visible').count()).toBe(0);
   const back=view.getByRole('link',{name:'Schedule',exact:true});
   expect(await back.getAttribute('href')).toBe('/app/schedule');
   await shiftCards.waitFor();
   expect(await shiftCards.count()).toBe(1);
   expect(await shiftCards.locator('[id="b-request-'+offer.id+'"]').getAttribute('data-selected')).toBe('true');
   const nextDay=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short'}).format(new Date(addDays(openShift.date,1)+'T12:00:00Z'));
   expect((await shiftCards.innerText()).replace(/\s+/g,' ')).toContain('10:00 PM – 6:00 AM');
   expect(await shiftCards.innerText()).toContain('ends '+nextDay);
   expect(await view.innerText()).toContain('Picking up a shift makes it yours right away');
   await back.focus();let reached=false;
   for(let i=0;i<20;i++){await page.keyboard.press(engine==='webkit'?'Alt+Tab':'Tab');reached=await pickup.evaluate((el:HTMLElement)=>el===document.activeElement&&el.matches(':focus-visible'));if(reached)break;}expect(reached).toBe(true);
   const why=view.locator('details.eb-why');await why.locator('summary').focus();await page.keyboard.press('Enter');expect(await why.evaluate((el:HTMLDetailsElement)=>el.open)).toBe(true);expect(await why.locator('li').count()).toBe(1);expect(await why.innerText()).toContain('West Office');
   await shot('open-options');
   record('Schedule open-shift entry, distinct eligibility (eligible card vs refused disclosure), keyboard reach and disclosure, and actual overnight pickup terms');
   for(const theme of ['light','dark'])for(const width of [320,390,430]){
    await page.setViewportSize({width,height:844});await page.evaluate((theme:string)=>document.documentElement.setAttribute('data-theme',theme),theme);
    const measurement=await pickup.evaluate(measureRenderedContrast);contrast.push({engine,theme,width,ratio:measurement.ratio});expect(measurement.ratio).toBeGreaterThanOrEqual(4.5);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    expect(await view.isVisible()).toBe(true);
    const small=await view.locator('a,button,summary').evaluateAll((elements:HTMLElement[])=>elements.filter(element=>{
      if(!element.getClientRects().length||element.getBoundingClientRect().height>=43.5)return false;
      // The segment thumb is 36 px. Its own pseudo-element extends the clickable target into the track.
      element.scrollIntoView({block:'center',behavior:'instant'});
      const box=element.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
      return ![-21.75,21.75].every(offset=>element.contains(document.elementFromPoint(x,y+offset)));
    }).map(element=>element.textContent));
    expect(small).toEqual([]);
    await shot('open-options-'+theme+'-'+width);
    await pickup.focus();await shot('open-'+theme+'-'+width);
   }
   record('Light/dark 320/390/430, actual pickup contrast, minimum targets, visible focus and no page overflow');
   await page.setViewportSize({width:320,height:844});
   await page.evaluate(()=>{document.documentElement.style.fontSize='200%';document.documentElement.dataset.textStep='200';});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
   // The page's last control (the removed footer Refresh used to be it) stays clear of the tab bar.
   const lastControl=view.locator(':is(a,button,summary):visible').last();/* Centre it as a person scrolling would: a fixed tab bar can cover an in-view control. */await lastControl.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));
   expect(await lastControl.evaluate((el:HTMLElement)=>el.getBoundingClientRect().bottom<=document.querySelector('.mobile-nav')!.getBoundingClientRect().top+1)).toBe(true);
   await shot('open-text-200');record('Enlarged root text reflows with measured navigation clearance');
   await page.evaluate(()=>{document.documentElement.style.fontSize='100%';delete document.documentElement.dataset.textStep;});
   await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
   if(index===0){
    await q("UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage,mode}','\"MANAGER_REVIEW\"')");
    await reread();
    await page.getByText('Your manager confirms before the shift is yours. You’ll get a notification either way.',{exact:true}).waitFor();
    await shot('manual-review-terms');
    await q("UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage,mode}','\"AUTOMATIC_WHEN_VALID\"')");
    await reread();
    await page.getByText('Picking up a shift makes it yours right away if it’s still open and you still meet the rules.',{exact:true}).waitFor();
    record('Current company review mode changes the explicit pickup consequence without changing the command planner');
    stage='interrupted-read';expectedFailure=true;
    await page.route('**/api/employee/requests',async(route:{abort():Promise<void>})=>route.abort());
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await observeState('unavailable');
    expect(await shiftCards.count()).toBe(0);
    expect(await page.getByText('No eligible open shifts right now.',{exact:false}).count()).toBe(0);
    await shot('read-unavailable');
    await page.unroute('**/api/employee/requests');expectedFailure=false;
    await view.getByRole('button',{name:'Try again',exact:true}).click();await ready();
    record('Interrupted read clears facts and offers recovery, never a false empty or eligible result');
   }
   await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
   await observeState('paused');
   expect(await view.innerText()).not.toContain('West Office');
   expect(await pickup.count()).toBe(0);
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await ready();
   await pickup.waitFor();
   record('Leaving the page clears private facts and actions; returning rereads current eligibility');
   // Real committed action with an intentionally lost transport response; reconciliation must reuse the original operation.
   let dropped=false;
   await page.route('**/app/exchange*',async(route:{request():{method():string;headers():Record<string,string>};fetch():Promise<unknown>;abort():Promise<void>;continue():Promise<void>})=>{
    if(!dropped&&route.request().method()==='POST'&&route.request().headers()['next-action']){dropped=true;await route.fetch();await route.abort();return;}await route.continue();
   });
   const manualPickup=engine==='firefox';
   if(manualPickup){
    await q("UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage,mode}','\"MANAGER_REVIEW\"')");
    await reread();
    await page.getByText('Your manager confirms before the shift is yours. You’ll get a notification either way.',{exact:true}).waitFor();
   }
   stage='lost-pickup-response';expectedFailure=true;await pickup.click();
   await page.getByRole('button',{name:'Check pickup status',exact:true}).waitFor();expect(dropped).toBe(true);
   await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await observeState('paused');
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await ready();
   await page.getByRole('button',{name:'Check pickup status',exact:true}).click();
   await view.getByText(manualPickup?'Pickup requested':'Shift picked up',{exact:true}).waitFor();
   await view.getByText(manualPickup?'A manager reviews it before the shift is yours.':'It is on your schedule now.',{exact:true}).waitFor();
   await shiftCards.waitFor({state:'hidden'});
   const assigned=await q('SELECT employee_id FROM shifts WHERE id=$1',[f.targetId]);expect(assigned[0].employee_id).toBe(manualPickup?f.actors[1]:actor);
   const receipts=await q("SELECT count(*)::integer AS count FROM shift_change_operations WHERE actor_employee_id=$1",[actor]);
   expect(receipts[0].count).toBe(1);
   await shot('pickup-reconciled');record(manualPickup?'Manual-review pickup survives lost response, reconciles one receipt and does not fabricate assignment':'Automatic pickup survives lost response, reconciles one receipt and canonical assignment');
   expectedFailure=false;stage='desktop-isolation';
   await page.unroute('**/app/exchange*');
   await page.setViewportSize({width:1440,height:1000});
   const desktopRequests=page.locator('.sidebar a[href="/app/requests/hub"]:visible');
   await desktopRequests.first().click();
   await page.waitForURL(app.url+'/app/requests/hub');
   await ready();await view.getByRole('heading',{name:'Requests',exact:true}).waitFor();
   expect(await view.locator('#b-requests-waiting a[href="/app/requests?requestId=req-own-'+index+'"]').count()).toBe(1);
   await shot('desktop-preserved');record('Desktop uses the same Requests data with a visible desktop sidebar and no foreign requests');
   await page.setViewportSize({width:390,height:844});await ready();
   expectedFailure=true;stage='authority-loss';await q('UPDATE employees SET active=false WHERE id=$1',[actor]);
   let refusal:unknown=null;
   await page.route('**/api/employee/requests',async(route:{fetch(options:{timeout:number}):Promise<{status():number;json():Promise<unknown>}>;fulfill(options:{response:unknown}):Promise<void>})=>{
    const response=await route.fetch({timeout:10000});expect([401,403]).toContain(response.status());refusal=await response.json();await route.fulfill({response});
   });
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await observeState('denied');
   expect(refusal).toEqual({state:'unavailable',reason:'access_denied'});
   expect(await view.locator('#b-requests-waiting').count()).toBe(0);expect(await view.locator('a[href*="requestId="]').count()).toBe(0);
   await shot('access-denied');record('Current authority loss clears request facts and refuses further actions');
   await context.close();await browser!.close();browser=undefined;failed=undefined;
   // Retire this engine's remaining fictional offer through the real owner command before the next independent scenario.
   const remaining=await q<{id:string;revision:number}>('SELECT id,request_revision AS revision FROM shift_exchanges WHERE source_shift_id=$1 AND status=\'OPEN\'',[blockedId]);
   for(const row of remaining)expect((await executeShiftChange(await fixtureProof(app.database.executor,f.actors[2]),{kind:'CANCEL',requestId:row.id,expectedRevision:row.revision,operationId:randomUUID()},app.database.executor)).status).toBe('closed');
  }
  const unexpected=messages.filter(row=>row.type==='pageerror'||row.type==='error'&&(!row.expected||!/Failed to (fetch|load resource)|Load failed|NetworkError|status of (401|403|503)/.test(row.text)));
  expect(unexpected).toEqual([]);
 }catch(error){await failed?.().catch(()=>{});throw error;}
 finally{
  await browser?.close();await app.close();
  await writeFile(evidence+'/results.json',JSON.stringify({checks,captures,contrast,messages},null,2));
 }
});
