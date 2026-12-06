import {expect,it} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,assignOwnedManagerCompanyAccess,grantOwnedManagerWorkforcePermission,TEST_PASSWORD} from './owned-app-fixture';
import {hashPassword} from '../../lib/auth/password';
import {formatBusinessDateTimeInput} from '../../lib/business-time';
import {AUTH_LANG_COOKIE} from '../../lib/auth-copy';
it('creates delegated proposals through real management UI and requires separate review with private same-operation recovery',async()=>{
 const evidence=process.env.NEVORA_DELEGATED_UI_EVIDENCE;if(!evidence)throw Error('Choose external delegated UI evidence');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright'),app=await createOwnedNextApp(evidence),q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 const {observePendingBrowserReads}=await import(pathToFileURL(resolve('scripts/browser-response-deadline.mjs')).href);
 const period='start=2020-05-04&end=2020-05-10';
 const diagnostics:unknown[]=[];const errors:string[]=[],checks:string[]=[],captures:string[]=[],releases:(()=>void)[]=[];let browser:{close():Promise<void>}|undefined,failure:(()=>Promise<void>)|undefined,complete=false;
 try{
  await seedOwnedApp(app.database.executor);const password=await hashPassword(TEST_PASSWORD);
  await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('R11-MANAGER','Fictional','Manager','r11-manager','MANAGER','loc-1')");await q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('R11-MANAGER',$1,false)",[password]);await assignOwnedManagerCompanyAccess(app.database.executor,'R11-MANAGER');
  await grantOwnedManagerWorkforcePermission(app.database.executor,'R11-MANAGER','loc-1','REVIEW_TIME_EXCEPTION');
  await q("INSERT INTO clocker_devices(id,name,location_id,active) VALUES('ui-r11-retired','Fictional retired tablet','loc-1',false)");
  let n=0;
  for(const [engine,actor,reviewer,width] of [['chromium','QAOWNER','R11-MANAGER',1440],['webkit','R11-MANAGER','QAOWNER',390]] as const){
   const active=await runtime[engine].launch({headless:true});browser=active;const employee='R11-WORKER-'+n++,entry='R11-ENTRY-'+n,name='Fictional Worker '+n;
   await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id,active) VALUES($1,'Fictional',$2,$1,'EMPLOYEE','loc-1',false)",[employee,'Worker '+n]);await q('INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES($1,$2)',[employee,'loc-1']);
   await q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) VALUES($1,$2,'loc-1','ui-r11-retired','2020-05-05T14:00Z','2020-05-05T16:00Z','CLOCKED_OUT',4)",[entry,employee]);
   await q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    SELECT $1||'-later-'||i,$2,'loc-1','ui-r11-retired','2020-06-01T14:00Z'::timestamptz+i*interval '1 day',
    '2020-06-01T16:00Z'::timestamptz+i*interval '1 day','CLOCKED_OUT',1 FROM generate_series(0,23) i`,[entry,employee]);
   const contexts:{close():Promise<void>}[]=[];
   async function login(who:string){
    const context=await active.newContext({viewport:{width,height:1000},serviceWorkers:'block',reducedMotion:'reduce'});contexts.push(context);const page=await context.newPage();page.setDefaultTimeout(20000);
    const finishAuthority=observePendingBrowserReads(page,{origin:app.url,pathname:'/api/company-access/operational-authority',method:'GET'});
    const record=(kind:string,detail:unknown)=>diagnostics.push({at:Date.now(),engine,who,kind,path:new URL(page.url()).pathname,detail});
    page.on('requestfailed',(request:any)=>record('requestfailed',{method:request.method(),path:new URL(request.url()).pathname,error:request.failure()?.errorText}));
    page.on('framenavigated',(frame:any)=>{if(frame===page.mainFrame())record('document-commit',new URL(frame.url()).pathname);});
    page.on('request',(request:any)=>{if(request.isNavigationRequest()||new URL(request.url()).pathname==='/api/company-access/operational-authority')record('request',{method:request.method(),path:new URL(request.url()).pathname,document:request.isNavigationRequest()});});
    page.on('pageerror',(error:Error)=>{record('pageerror',error.message);errors.push(engine+' '+who+': '+error.message+' '+(error.stack??''));});
    await context.route('**/*',async(route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{const u=new URL(route.request().url());if(['http:','https:'].includes(u.protocol)&&u.origin!==app.url){errors.push('External origin '+u.origin);await route.abort();}else await route.continue();});
    await page.goto(app.url+'/login');await page.getByLabel('Employee ID',{exact:true}).fill(who);await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
    const reads=Promise.all(['/api/notifications','/api/manager/inbox-count','/api/company-access/operational-authority'].map(path=>page.waitForResponse((r:{url():string;status():number})=>new URL(r.url()).pathname===path&&r.status()===200).then((r:{finished():Promise<unknown>})=>r.finished())));
    await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(app.url+'/app');await reads;
    // A URL commit precedes hydration. Keep the original hard period entry below, but let the
    // actual Timecards reader and authority check finish before retiring their document.
    const cards=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/timecards'&&r.request().method()==='POST'&&r.status()===200);
    await page.locator('a[href="/app/timecards"]:visible').first().click();await page.waitForURL(app.url+'/app/timecards');
    const response=await cards;expect(await response.finished()).toBeNull();expect((await response.json()).state).toBe('ready');
    record('timecards-entry-ready',await finishAuthority());return page;
   }
   const page=await login(actor);failure=()=>page.screenshot({path:resolve(evidence,engine+'-failure.png'),fullPage:true}).then(()=>{});
   const board=app.url+'/app/timecards?'+period, form=app.url+'/app/timecards/corrections/new/'+employee+'?'+period;
   await page.goto(board);
   // The phone row's accessible name comes from its visible employee name, status and hours.
   const employeeRow=width===390?page.getByRole('button',{name:new RegExp(name)}):page.locator('[id="timecard-'+employee+'"] button:visible').first();
   await employeeRow.click();
   const requestLink=page.getByRole('link',{name:'Request time correction',exact:true}),back=board+'#timecard-'+employee;
   await requestLink.focus();await page.keyboard.press('Enter');await page.waitForURL(form);
   await page.getByText(name,{exact:true}).waitFor();expect(await page.locator('main a:visible').first().getAttribute('href')).toBe(back.slice(app.url.length));
   await page.goBack();await page.waitForURL(back);await requestLink.focus();await page.keyboard.press('Enter');await page.waitForURL(form);
   await page.locator('main a[href="'+back.slice(app.url.length)+'"]:visible').first().click();
   await page.waitForURL(back);await requestLink.focus();await page.keyboard.press('Enter');await page.waitForURL(form);
   await page.getByText(name,{exact:true}).waitFor();checks.push(engine+': historical employee and period restored by browser Back and the form back link');
   const selection=page.getByLabel('Time to correct',{exact:true}),start=page.getByLabel('Proposed start time',{exact:true}),end=page.getByLabel('Proposed end time',{exact:true}),reason=page.getByLabel('Reason for correction',{exact:true}),confirmation=page.getByLabel('I checked the hours and the reason.',{exact:true});
   await selection.selectOption('missing');expect(await start.inputValue()).toBe('');expect(await end.inputValue()).toBe('');expect(await page.getByLabel('Location',{exact:true}).inputValue()).toBe('');expect(await page.getByRole('button',{name:'Send correction request',exact:true}).isDisabled()).toBe(true);
   await selection.selectOption(JSON.stringify(['ENTRY_BOUNDARY',entry,null]));await start.fill(formatBusinessDateTimeInput('2020-05-05T14:05Z','America/Puerto_Rico'));await end.fill(formatBusinessDateTimeInput('2020-05-05T15:55Z','America/Puerto_Rico'));await reason.fill('Verified proposal for an unavailable worker; requires separate review.');expect(await reason.evaluate((el:HTMLTextAreaElement)=>el.labels![0].textContent)).toBe('Reason for correction');await confirmation.check();
   for(const [w,scale] of [[320,100],[390,100],[1440,100],[390,200]]){await page.setViewportSize({width:w,height:1000});await page.evaluate((scale:number)=>{document.documentElement.style.fontSize=scale+'%';},scale);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),engine+' '+w+' '+scale).toBe(true);}
   await page.evaluate(()=>{document.documentElement.style.fontSize='100%';});await page.setViewportSize({width,height:1000});const shot=resolve(evidence,engine+'-proposal.png');await page.screenshot({path:shot,fullPage:true});captures.push(shot);
   const bodies:string[]=[];let holdReads=false,readRequested:()=>void=()=>{},releaseRead:()=>void=()=>{};const requestedRead=new Promise<void>(resolve=>{readRequested=resolve;}),readGate=new Promise<void>(resolve=>{releaseRead=resolve;});releases.push(releaseRead);let foreign=false,interrupted=false,commit:()=>void=()=>{},release:()=>void=()=>{};const committed=new Promise<void>(resolve=>{commit=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});releases.push(release);
   if(engine==='chromium')await page.route('**/api/manager/time-corrections/delegated/'+employee,async(route:{request():{method():string;postData():string|null};fetch():Promise<{json():Promise<unknown>}>;fulfill(options:unknown):Promise<void>;abort(reason:string):Promise<void>;continue():Promise<void>})=>{
    if(route.request().method()==='GET'&&holdReads){const response=await route.fetch();readRequested();await readGate;await route.fulfill({response});return;}
    if(route.request().method()==='GET'&&foreign){const response=await route.fetch(),body=await response.json() as Record<string,unknown>;await route.fulfill({response,json:{...body,recoveryScope:'d'.repeat(64)}});return;}
    if(route.request().method()==='POST'){bodies.push(route.request().postData()!);if(!interrupted){interrupted=true;await route.fetch();commit();await gate;await route.abort('failed');return;}}await route.continue();
   });
   await page.getByRole('button',{name:'Send correction request',exact:true}).click();
   if(engine==='chromium'){
    await Promise.race([committed,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Actual delegated commit barrier not reached')),20000))]);expect(await q('SELECT count(*)::int AS n FROM time_correction_requests WHERE employee_id=$1',[employee])).toEqual([{n:1}]);
    holdReads=true;await page.evaluate(()=>window.dispatchEvent(new Event('storage')));release();await Promise.race([requestedRead,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Delayed recovery read barrier not reached')),20000))]);expect(await page.locator('textarea').count()).toBe(0);expect(await page.getByText(name,{exact:true}).count()).toBe(0);expect(await page.getByText('Verified proposal for an unavailable worker; requires separate review.',{exact:true}).count()).toBe(0);holdReads=false;releaseRead();await page.getByRole('button',{name:'Retry same request',exact:true}).waitFor();await page.getByText(name,{exact:true}).waitFor();
    foreign=true;await page.getByRole('button',{name:'Refresh correction information',exact:true}).click();await page.getByText('Current correction information is unavailable.',{exact:true}).waitFor();expect(await page.getByRole('button',{name:'Retry same request',exact:true}).isDisabled()).toBe(true);expect(await page.getByText('Verified proposal for an unavailable worker; requires separate review.',{exact:true}).count()).toBe(0);expect(bodies).toHaveLength(1);
    foreign=false;await page.getByRole('button',{name:'Refresh correction information',exact:true}).click();await page.getByText(name,{exact:true}).waitFor();await page.getByRole('button',{name:'Retry same request',exact:true}).click();expect(bodies).toHaveLength(2);expect(bodies[1]).toBe(bodies[0]);checks.push('Real lost-ACK commit survives storage/protected-tree retirement; foreign-company context refuses recovery; exact retry creates one request');
   }
   await page.getByText('Correction request sent',{exact:true}).waitFor();const [request]=await q<{id:string}>('SELECT id FROM time_correction_requests WHERE employee_id=$1',[employee]);if(actor==='QAOWNER'){
    await page.getByRole('link',{name:'See correction requests',exact:true}).click();
   }else{
    // A receipt returns to the original inspector. URL commit alone precedes its
    // protected projection; exercise that destination before leaving it again.
    const [returned]=await Promise.all([
     page.waitForResponse((response:any)=>new URL(response.url()).pathname==='/api/timecards'&&response.request().method()==='POST'),
     page.getByRole('link',{name:'Back to Time',exact:true}).click(),
    ]);
    await page.waitForURL(back);
    expect(returned.status()).toBe(200);expect(await returned.finished()).toBeNull();
    const projection=await returned.json();expect(projection.state).toBe('ready');
    const returnedCard=projection.cards.find((item:any)=>item.card.employeeId===employee)?.card;
    expect(returnedCard).toMatchObject({employeeId:employee,startDate:'2020-05-04',endDate:'2020-05-10'});
    expect(returnedCard.issues).toContain('pending_correction');
    const inspector=page.locator('.c-tc-sheet:visible');
    await inspector.getByRole('heading',{name,exact:true}).waitFor();
    expect(await inspector.locator('.c-tc-sheet__who').innerText()).toContain('May\u00a04–10');
    await inspector.getByText('Correction awaiting review',{exact:true}).waitFor();
    await inspector.getByRole('button',{name:'Done',exact:true}).click();
    await inspector.waitFor({state:'hidden'});
    await page.locator('main a[href="/app/timecards/corrections"]:visible').click();
    await page.waitForURL(app.url+'/app/timecards/corrections');
    checks.push(engine+': Manager receipt restores ready original employee/period inspector; Done then visible correction-queue link');
   }
   const row=page.locator('[id="correction-'+request.id+'"]');await row.waitFor();expect(await row.getByRole('button',{name:'Approve correction for '+name,exact:true}).isDisabled()).toBe(true);await row.getByText('Requested by Fictional '+(actor==='QAOWNER'?'Owner':'Manager')+' for this employee.',{exact:true}).waitFor();
   const reviewerPage=await login(reviewer);await reviewerPage.locator('main a[href="/app/timecards/corrections"]:visible').click();await reviewerPage.waitForURL(app.url+'/app/timecards/corrections');const other=reviewerPage.locator('[id="correction-'+request.id+'"]');await other.getByRole('button',{name:'Approve correction for '+name,exact:true}).click();await reviewerPage.locator('.manager-corrections-notice[data-result]').getByText('Correction approved',{exact:true}).waitFor();
   expect(await q('SELECT requested_by_employee_id FROM time_correction_requests WHERE id=$1',[request.id])).toEqual([{requested_by_employee_id:actor}]);expect(await q('SELECT created_by FROM time_correction_adjustments WHERE request_id=$1',[request.id])).toEqual([{created_by:reviewer}]);expect(await q('SELECT version FROM time_entries WHERE id=$1',[entry])).toEqual([{version:4}]);checks.push(engine+' '+actor+': actual Timecards entry, explicit proposal/labels, inactive target, desktop/phone/reflow, requester disabled and different '+reviewer+' approval; immutable raw punch');
   for(const context of contexts)await context.close();await active.close();browser=undefined;
  }
  expect(errors).toEqual([]);complete=true;
 }catch(error){await failure?.().catch(()=>{});throw error;}
 finally{for(const release of releases)release();await browser?.close();await app.close();await writeFile(resolve(evidence,'results.json'),JSON.stringify({complete,checks,errors,captures,diagnostics,scope:'Owned current development only; no held Claude UI import, hosted/native/production or real payroll/provider action'},null,2));}
},360000);

it('R4 reads paged revision 101 history and finalized same-day absence records through Owner Timecards',async()=>{
 const evidence=process.env.NEVORA_DELEGATED_UI_EVIDENCE;if(!evidence)throw Error('Choose external delegated UI evidence');
 const dir=resolve(evidence,'r4-timecard-read');await mkdir(dir,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(dir),q=(text:string,values:unknown[]=[])=>app.database.executor.query({text,values});
 const {fixtureProof}=await import('./shift-change-api');
 const {readTimecards,mutateTimecard}=await import('../../lib/timecards/service');
 const {recordShiftAbsence}=await import('../../lib/timecards/shift-absence.server');
 const {randomUUID}=await import('node:crypto');
 const period={startDate:'2020-05-04',endDate:'2020-05-10'},employeeId='R4-READ';
 const checks:string[]=[],errors:string[]=[],captures:string[]=[];
 let browser:any,page:any,complete=false;
 try{
  await seedOwnedApp(app.database.executor);
  await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('R4-READ','Fictional','Read Worker','r4-read','EMPLOYEE','loc-1')");
  await q("INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('R4-READ','loc-1')");
  await q("INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('R4-PUB','2020-05-04',1,'PUBLISH','QAOWNER')");
  await q(`INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
   VALUES('R4-AM','R4-PUB','R4-AM-SOURCE','R4-SCHEDULE','loc-1','R4-READ','2020-05-05','08:00','12:00',false),
         ('R4-PM','R4-PUB','R4-PM-SOURCE','R4-SCHEDULE','loc-1','R4-READ','2020-05-05','13:00','17:00',false)`);
  const owner=await fixtureProof(app.database.executor,'QAOWNER');
  async function current(){const result=await readTimecards(owner,period,app.database.executor);if(result.state!=='ready')throw Error('Fixture card unavailable');return result.cards.find(c=>c.card.employeeId===employeeId)!;}
  for(const [assignmentId,notice,reason] of [['R4-AM','RECEIVED','Called before the morning shift.'],['R4-PM','NONE','No notice for the afternoon shift.']] as const){
   const c=await current();expect((await recordShiftAbsence(owner,{...period,employeeId,assignmentId,locationId:'loc-1',operationId:randomUUID(),expectedRevision:c.revision,expectedSourceHash:c.sourceHash,
    decision:{action:'RECORD',notice,noticeAt:notice==='RECEIVED'?'2020-05-05T11:00:00Z':null,reason}},app.database.executor)).status).toBe('saved');
  }
  for(let revision=0;revision<101;revision++){
   const c=await current(),action=(['APPROVE','FINALIZE','REOPEN'] as const)[revision%3];
   expect((await mutateTimecard(owner,{...period,employeeId,operationId:randomUUID(),expectedRevision:c.revision,expectedSourceHash:c.sourceHash,action,
    ...(action==='REOPEN'?{note:'Fictional audit-history review.'}:{})},app.database.executor)).status).toBe(action==='APPROVE'?'approved':action==='FINALIZE'?'finalized':'reopened');
  }
  browser=await runtime.chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',reducedMotion:'reduce'});
  page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',(error:Error)=>errors.push(error.message));
  await context.route('**/*',async(route:any)=>{const u=new URL(route.request().url());if(['http:','https:'].includes(u.protocol)&&u.origin!==app.url){errors.push('External origin '+u.origin);await route.abort();}else await route.continue();});
  await page.goto(app.url+'/login');await page.getByLabel('Employee ID',{exact:true}).fill('QAOWNER');await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(app.url+'/app');
  const read=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/timecards'&&r.request().method()==='POST'&&r.status()===200);
  await page.goto(app.url+'/app/timecards?start=2020-05-04&end=2020-05-10');
  const body=await (await read).json();const card=body.cards.find((c:any)=>c.card.employeeId===employeeId);
  expect(card.revision).toBe(101);expect(card.history).toHaveLength(100);expect(card.historyPaging.nextBeforeRevision).toBe(2);
  await page.locator('[id="timecard-'+employeeId+'"] button:visible').first().click();
  const inspector=page.locator('.c-tc-sheet:visible');
  await inspector.getByRole('button',{name:'View absence',exact:true}).first().click();
  const record=inspector.locator('section[aria-label="View absence"]');
  await record.getByText('Called before the morning shift.',{exact:true}).waitFor();
  await record.getByText('They gave notice',{exact:true}).waitFor();
  expect(await record.locator('input,select,textarea,form,[type="submit"]').count()).toBe(0);
  const desktop=resolve(dir,'finalized-absence-1440.png');
  await page.screenshot({path:desktop,fullPage:true});captures.push(desktop);
  await record.getByRole('button',{name:'Close',exact:true}).press('Enter');
  await record.waitFor({state:'hidden'});
  await inspector.getByRole('button',{name:'View absence',exact:true}).nth(1).click();
  await inspector.getByText('No notice for the afternoon shift.',{exact:true}).waitFor();
  await inspector.locator('section[aria-label="View absence"]').getByRole('button',{name:'Close',exact:true}).click();
  checks.push('Owner sees exact absence details for both same-day shifts, with no mutation controls and keyboard Close.');

  const history=inspector.locator('details.c-tc-sheet__history');await history.locator('summary').click();
  const olderButton=history.getByRole('button',{name:'View older versions',exact:true});
  await page.route('**/api/timecards/history',async(route:any)=>{
   await route.fulfill({status:503,json:{state:'unavailable'}});
  },{times:1});
  await olderButton.click();
  await history.getByRole('alert').getByText('Versions couldn’t be loaded. Try again.',{exact:true}).waitFor();
  expect(await olderButton.isEnabled()).toBe(true);
  const older=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/timecards/history'&&r.status()===200);
  await olderButton.click();
  expect((await (await older).json()).history.map((h:any)=>h.revision)).toEqual([1]);
  await olderButton.waitFor({state:'hidden'});
  const newerButton=history.getByRole('button',{name:'View newer versions',exact:true});
  await newerButton.waitFor();
  const capture=resolve(dir,'revision-one.png');await page.screenshot({path:capture,fullPage:true});captures.push(capture);
  const newer=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/timecards/history'&&r.status()===200);
  await newerButton.click();
  const latest=await (await newer).json();expect(latest.history).toHaveLength(100);expect(latest.history[0].revision).toBe(101);
  checks.push('History retry works; older page reaches revision 1 and newer returns revisions 101–2 without gaps.');

  await context.addCookies([{name:AUTH_LANG_COOKIE,value:'es',url:app.url}]);
  for(const width of [390,320]){
   await page.setViewportSize({width,height:1000});
   await page.goto(app.url+'/app/timecards?start=2020-05-04&end=2020-05-10');
   await page.getByRole('button',{name:/Fictional Read Worker/}).filter({visible:true}).first().click();
   await inspector.getByRole('button',{name:'Ver ausencia',exact:true}).first().click();
   const mobileRecord=inspector.getByRole('region',{name:'Ver ausencia',exact:true});
   const reason=mobileRecord.getByText('Called before the morning shift.',{exact:true});
   await reason.waitFor();
   await mobileRecord.getByText('Aviso recibido',{exact:true}).waitFor();
   await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
   await reason.scrollIntoViewIfNeeded();
   const mobile=resolve(dir,'finalized-absence-'+width+'.png');await page.screenshot({path:mobile,fullPage:false});captures.push(mobile);
   await mobileRecord.getByRole('button',{name:'Cerrar',exact:true}).press('Enter');
   await mobileRecord.waitFor({state:'hidden'});
  }
  checks.push('Spanish phone shows the finalized record at 390 and 320 pixels with 200% text and no horizontal overflow.');
  expect(errors).toEqual([]);complete=true;
 }catch(error){await page?.screenshot({path:resolve(dir,'failure.png'),fullPage:true}).catch(()=>{});throw error;}
 finally{await browser?.close();await app.close();await writeFile(resolve(dir,'results.json'),JSON.stringify({complete,checks,errors,captures},null,2));}
},360000);
