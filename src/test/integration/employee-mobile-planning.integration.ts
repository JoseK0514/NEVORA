import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createOwnedNextApp} from './owned-next-app';
import {OWNED_COLLAB_ORIGIN} from './owned-collab-origin';
import {startOwnedTlsProxy} from './owned-tls-proxy';
import {seedOwnedApp,seedOwnedScenario,TEST_PASSWORD} from './owned-app-fixture';
import {fixtureProof} from './shift-change-api';
import {replaceAvailability} from '../../lib/data/availability';
import {timeoffCopy} from '../../components/employee-mobile/copy/timeoff';
import {addDays,weekStartFor} from '../../lib/date-utils';
import {publishScheduleWithRevision} from '../../lib/data/publication-revisions';
import {measureRenderedContrast} from '../../../scripts/browser-contrast.mjs';
it('integrates own mobile time-off and availability with canonical saves, drafts, current permission and deliberate recovery',async()=>{
 const evidence=process.env.NEVORA_EMPLOYEE_PLANNING_EVIDENCE;if(!evidence)throw Error('Choose external NEVORA_EMPLOYEE_PLANNING_EVIDENCE');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright'),app=await createOwnedNextApp(evidence);
 const checks:{engine:string;name:string}[]=[],captures:string[]=[],contrasts:unknown[]=[],messages:{engine:string;stage:string;type:string;text:string;expected:boolean}[]=[],failedRequests:unknown[]=[];
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 let browser:{close():Promise<void>}|undefined,failure:(()=>Promise<void>)|undefined;
 try{
  await seedOwnedApp(app.database.executor);
  for(const [index,engine]of ['chromium','webkit','firefox'].entries()){
   const f=await seedOwnedScenario(app.database.executor,'PLANUI'+index,index),actor=f.actors[0],record=(name:string)=>checks.push({engine,name});
   await q('UPDATE employees SET role=$1,first_name=$2,last_name=$3 WHERE id=$4',[index===1?'LEAD':'EMPLOYEE','Alex','Rivera',actor]);
   const proof=await fixtureProof(app.database.executor,actor);await replaceAvailability(actor,[{dayOfWeek:1,startTime:'09:00',endTime:'12:00'},{dayOfWeek:1,startTime:'13:00',endTime:'17:00'},...[2,3,4,5].map(dayOfWeek=>({dayOfWeek,startTime:'09:00',endTime:'17:00'}))],proof,app.database.executor);
   await q('DELETE FROM schedule_week_settings');
   await q("INSERT INTO schedule_week_settings(week_start,availability_deadline,updated_by) VALUES($1,clock_timestamp()+interval '2 days','QAOWNER')",[f.week]);
   const activeBrowser=await runtime[engine].launch({headless:true});browser=activeBrowser;const context=await activeBrowser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);
   let expected=false,stage='login';
   page.on('console',(message:{type():string;text():string})=>{if(['error','warning'].includes(message.type()))messages.push({engine,stage,type:message.type(),text:message.text(),expected});});
   page.on('pageerror',(error:Error)=>messages.push({engine,stage,type:'pageerror',text:error.stack??error.message,expected:false}));
   page.on('requestfailed',(request:{url():string;failure():{errorText:string}|null})=>failedRequests.push({engine,stage,url:request.url(),error:request.failure()?.errorText??null,expected}));
   await context.route('**/*',async(route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(app.url).origin){await route.abort();return;}await route.continue();});
   failure=async()=>{await page.screenshot({path:evidence+'/'+engine+'-failure.png',fullPage:false,caret:'initial'});await writeFile(evidence+'/'+engine+'-failure.html',await page.locator('body').innerHTML());};
   // Release 1 boards (E-TimeOffSheet, E-TimeOffDetail, E-Availability) removed the page footer Refresh. A private read is renewed when the person returns to the app (window focus), the real refresh path that remains, so rereads use it.
   const ready=async(selection?:string)=>{await page.locator('.em-planning:visible[data-planning-state="ready"]'+(selection?'[data-planning-selection="'+selection+'"]':'')).waitFor();};
   const reread=async(selection?:string)=>{const read=page.waitForResponse((response:{url():string})=>new URL(response.url()).pathname.startsWith('/api/employee/planning/'));await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await read;await ready(selection);};
   const load=async(path:string)=>{await page.goto(app.url+path);await ready();};
   const hubReady=()=>page.locator('.em-requests-corp:visible [data-requests-state="ready"]').waitFor();
   const sheet=page.locator('dialog[open]');
   const openDay=async(day:string)=>{await page.locator('.em-planning:visible .c-avail__day').filter({has:page.locator('.c-avail__name',{hasText:day})}).click();await sheet.getByRole('heading',{name:day,exact:true}).waitFor();};
   const closeDay=async()=>{await sheet.getByRole('button',{name:'Done',exact:true}).click();await sheet.waitFor({state:'hidden'});};
   // The status comes from the current read; a save is followed by a fresh read, so wait for that read's status.
   const statusIs=(text:string)=>page.locator('.em-planning:visible .c-avail--phone[data-availability-status="'+text+'"]').waitFor();
   const shot=async(name:string)=>{const file=engine+'-'+name+'.png';await page.screenshot({path:evidence+'/'+file,fullPage:false,caret:'initial',style:'nextjs-portal {visibility:hidden;}'});captures.push(file);};
   const matrix=async(label:string,prefix:string)=>{
    for(const theme of ['light','dark'])for(const width of [320,390,430]){await page.setViewportSize({width,height:844});await page.evaluate((theme:string)=>document.documentElement.dataset.theme=theme,theme);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);const button=page.getByRole('button',{name:label,exact:true});/* The approved corporate kit's large button is 44px, the minimum touch target (the v5 pages used 48px). */expect(await button.evaluate((el:HTMLElement)=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);const c=await button.evaluate(measureRenderedContrast);expect(c.ratio).toBeGreaterThanOrEqual(4.5);contrasts.push({engine,theme,width,control:prefix,ratio:c.ratio});if(prefix==='timeoff-partial-form'&&width===430){const dateBox=await page.getByLabel('Date',{exact:true}).boundingBox(),startBox=await page.getByLabel('Start',{exact:true}).boundingBox(),endBox=await page.getByLabel('End',{exact:true}).boundingBox();expect(startBox.y).toBeGreaterThan(dateBox.y+dateBox.height);expect(Math.abs(startBox.y-endBox.y)).toBeLessThan(1);}await shot(prefix+'-'+theme+'-'+width);}
    // 200% text: the page's own primary action (the removed footer Refresh used to be the last control) stays clear of the tab bar.
    await page.setViewportSize({width:320,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='200%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);const primary=page.getByRole('button',{name:label,exact:true});/* Centre it as a person scrolling would: a fixed tab bar can cover an in-view control. */await primary.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));/* Upscale M2: the phone time-off sheet hides the tab bar, so clear the rendered bar when there is one, else the screen's bottom edge. */expect(await primary.evaluate((el:HTMLElement)=>{const bar=[...document.querySelectorAll('.mobile-nav')].find(nav=>nav.getBoundingClientRect().height>0&&getComputedStyle(nav).visibility!=='hidden'),r=el.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=(bar?bar.getBoundingClientRect().top:innerHeight)+1;})).toBe(true);await shot(prefix+'-text-200');await page.evaluate(()=>{document.documentElement.style.fontSize='100%';document.documentElement.dataset.theme='light';});await page.setViewportSize({width:390,height:844});record(prefix+' passes Light/Dark320390430,44px kit primary contrast and200%text/nav clearance');
   };
   await page.goto(app.url+'/login');await page.getByLabel('Employee ID',{exact:true}).fill(actor);await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(app.url+'/app');await page.locator('[data-home-state="ready"]:visible,[data-home-state="partial"]:visible').waitFor();await page.locator(index===1?'.employee-time-badge:visible':'#home-shift:visible').waitFor();record('Actual sign-in completes its Home and next-shift card before the planning journey');
   stage='timeoff-empty';await load('/app/requests');await page.locator('.em-planning:visible .c-empty').getByText('Nothing waiting',{exact:true}).waitFor();const tabs=page.getByRole('navigation',{name:'Time-off requests',exact:true}),waiting=tabs.locator('a[aria-current="page"]'),decided=tabs.locator('a:not([aria-current])');expect(await waiting.innerText()).toBe('Waiting');expect(await decided.innerText()).toBe('Decided');expect(await waiting.evaluate((el:HTMLElement)=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);/* The kit's segmented control draws the selected segment's white chip on ::before. */expect(await waiting.evaluate((el:HTMLElement)=>getComputedStyle(el,'::before').backgroundColor)).not.toBe(await decided.evaluate((el:HTMLElement)=>getComputedStyle(el,'::before').backgroundColor));await shot('timeoff-empty');await page.getByRole('link',{name:'Request time off',exact:true}).click();await ready('new');expect(await page.locator('.em-planning:visible .c-nav__back').innerText()).toBe('Cancel');await page.getByRole('button',{name:'Send request',exact:true}).click();await page.locator('.em-planning:visible').getByRole('alert').waitFor();expect(await page.locator('input[name="startDate"]').evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);expect(await page.locator('input[name="startDate"]').getAttribute('aria-invalid')).toBe('true');expect(await page.locator('input[name="startDate"]').getAttribute('aria-describedby')).toBeTruthy();record('Own empty list and first invalid field focus work without creating a record');
   const start=addDays(f.week,1),end=addDays(f.week,2),note='PRIVATE_TIMEOFF_'+index,noteField=page.getByLabel('Reason (optional)',{exact:true});await page.getByLabel('From',{exact:true}).fill(start);await page.getByLabel('To',{exact:true}).fill(end);await noteField.fill(note);await matrix('Send request','timeoff-full-form');
   await reread('new');expect(await noteField.inputValue()).toBe(note);expected=true;await context.setOffline(true);await page.locator('.em-planning:visible[data-planning-state="paused"]').waitFor();expect(await page.locator('.em-planning:visible').innerText()).not.toContain(note);expect(await page.locator('.em-planning:visible input').count()).toBe(0);await context.setOffline(false);await ready('new');expected=false;expect(await noteField.inputValue()).toBe(note);record('Time-off draft survives a return-to-app reread and offline in memory while private form fields release');
   await noteField.focus();await page.keyboard.press('Tab');if(await page.evaluate(()=>document.hasFocus()))expect(await page.getByRole('button',{name:'Send request',exact:true}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);else{await page.locator('.em-planning:visible[data-planning-state="paused"]').waitFor();await page.getByRole('heading',{name:'Request time off',exact:true}).click();await ready();}record('Native form Tab remains in its task or browser blur releases private facts');
   let dropped=false;stage='timeoff-lost-response';await page.route('**/app/requests*',async(route:{request():{method():string;headers():Record<string,string>};fetch(options:{timeout:number}):Promise<unknown>;abort():Promise<void>;continue():Promise<void>})=>{if(!dropped&&route.request().method()==='POST'&&route.request().headers()['next-action']){dropped=true;await route.fetch({timeout:10000});await route.abort();return;}await route.continue();});expected=true;await page.getByRole('button',{name:'Send request',exact:true}).click();await page.getByRole('button',{name:'Check submission status',exact:true}).waitFor();expect(dropped).toBe(true);expect(await noteField.isDisabled()).toBe(true);await shot('timeoff-uncertain');await page.getByRole('button',{name:'Check submission status',exact:true}).click();await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).waitFor();expected=false;await page.unroute('**/app/requests*');expect(await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);const own=await q<{id:string;start_date:string;end_date:string}>('SELECT id,start_date::text,end_date::text FROM time_off_requests WHERE employee_id=$1',[actor]);expect(own).toHaveLength(1);expect(own[0].start_date).toBe(start);expect(own[0].end_date).toBe(end);record('Lost committed full-day response reconciles one original request and focuses known receipt');
   const detailErrors: string[] = [];
   await page.exposeFunction('reportTimeOffDetailError', (message:string)=>detailErrors.push(message));
   await page.evaluate(()=>{
    const scan=()=>{
     if(!new URLSearchParams(location.search).has('requestId'))return;
     const failed=Array.from(document.querySelectorAll<HTMLElement>('.em-planning .b-statecard[data-kind="failed"] .b-statecard__s')).find(state=>
      state.getClientRects().length&&/Your time off didn.t load/.test(state.innerText));
     if(failed)void (window as unknown as {reportTimeOffDetailError:(message:string)=>Promise<void>}).reportTimeOffDetailError(failed.innerText);
    };
    new MutationObserver(scan).observe(document.body,{subtree:true,childList:true,characterData:true});
   });
   await page.getByRole('link',{name:'View my request',exact:true}).click();await page.waitForURL(/\/app\/requests\?requestId=/);expect(new URL(page.url()).searchParams.get('requestId')).toBe(own[0].id);await ready(own[0].id);expect(await page.locator('.em-planning:visible').innerText()).toContain(note);expect(await page.locator('.em-planning:visible [data-employee-status="PENDING"]').count()).toBe(1);/* Upscale S4: the state is said once, in the decision row (no pill in the card head). */expect((await page.locator('.em-planning:visible .tof-who .c-row__title').innerText()).replace(/\s+/g,' ')).toBe('Waiting for your manager');expect(await page.locator('.em-planning:visible [data-employee-status="PENDING"] .c-card__head .c-pill').count()).toBe(0);await shot('timeoff-own-detail');
   expect(detailErrors).toEqual([]);
   record('Opening the submitted request waits for its own detail without flashing an error');
   await page.goBack();await page.waitForURL(app.url+'/app/requests?tab=new');await ready('new');await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).waitFor();await page.getByRole('button',{name:'Make another request',exact:true}).click();expect(await noteField.inputValue()).toBe('');expect(await page.getByRole('button',{name:'Send request',exact:true}).isEnabled()).toBe(true);record('A mounted known receipt can deliberately start a new, empty request');
   await page.getByRole('link',{name:'Cancel',exact:true}).click();await page.waitForURL(app.url+'/app/requests');await ready('list');await page.locator('[id="timeoff-'+own[0].id+'"]').click();await page.waitForURL(app.url+'/app/requests?requestId='+own[0].id);await ready(own[0].id);await page.locator('.em-planning:visible .c-nav__back').click();await page.waitForURL(app.url+'/app/requests/hub');await hubReady();expect(await page.locator('#requests-waiting a[href="/app/requests?requestId='+own[0].id+'"]').count()).toBe(1);/* Upscale S4/S7: the card says once who it waits on; the row carries no grey "Waiting" (no pill). */expect(await page.locator('#requests-waiting-label').innerText()).toBe('Waiting for your manager');expect(await page.locator('#requests-waiting a[href="/app/requests?requestId='+own[0].id+'"] :is(.c-row__trail,.c-pill)').count()).toBe(0);expect(await page.locator('.c-ereq:visible .c-title__sub').innerText()).toMatch(/^(Time off and shift changes you’ve sent|Time off you’ve asked for)$/);record('Exact own detail shows note and Waiting status; the list row opens it and back goes to Requests, whose Waiting card lists it');
   await page.goto(app.url+'/app/requests?tab=my#request-'+own[0].id);await page.waitForURL(app.url+'/app/requests?requestId='+own[0].id);await ready(own[0].id);expect(await page.locator('.em-planning:visible').innerText()).toContain(note);record('Retained legacy request fragments resolve to the exact protected own detail');
   stage='partial-request';await load('/app/requests');await ready('list');await page.getByRole('link',{name:'Request time off',exact:true}).click();await ready('new');await page.getByRole('button',{name:'Part of day',exact:true}).click();expect(await page.getByRole('button',{name:'Part of day',exact:true}).getAttribute('aria-pressed')).toBe('true');await page.getByLabel('Date',{exact:true}).fill(addDays(f.week,3));await page.getByLabel('Start',{exact:true}).fill('10:00');await page.getByLabel('End',{exact:true}).fill('12:30');await matrix('Send request','timeoff-partial-form');await page.getByRole('button',{name:'Send request',exact:true}).click();await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).waitFor();await page.getByRole('link',{name:'View my request',exact:true}).click();await page.waitForURL(/\/app\/requests\?requestId=/);await ready(new URL(page.url()).searchParams.get('requestId')!);expect(await page.locator('.em-planning:visible').innerText()).toContain('Part of day');const [partial]=await q<{id:string}>('SELECT id FROM time_off_requests WHERE employee_id=$1 AND start_time IS NOT NULL',[actor]);expect(partial).toBeTruthy();await page.getByRole('button',{name:'Withdraw request',exact:true}).click();expect((await q('SELECT status FROM time_off_requests WHERE id=$1',[partial.id]))[0].status).toBe('PENDING');await page.getByRole('button',{name:'Withdraw',exact:true}).click();await page.getByText('Request withdrawn. Your scheduled shifts stay the same.',{exact:true}).waitFor();await page.locator('.em-planning:visible [data-employee-status="CANCELLED"]').waitFor();await ready();expect((await q('SELECT status FROM time_off_requests WHERE id=$1',[partial.id]))[0].status).toBe('CANCELLED');await shot('timeoff-withdrawn');
   const normalViewport=page.viewportSize();
   await page.setViewportSize({width:320,height:844});
   await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
   try {
    const fits=await page.locator('#b-timeoff-request').evaluate((card:HTMLElement)=>{
     const bounds=card.getBoundingClientRect();
     return ['h2','.b-chip'].every(selector=>{
      const node=card.querySelector(selector);
      if(!node)return false;
      const range=document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects()).every(rect=>rect.left>=bounds.left-1&&rect.right<=bounds.right+1);
     });
    });
    expect(fits).toBe(true);
    record('Time-off detail date and decision fit within their card at 320px and 200% text');
   } finally {
    await page.evaluate(()=>{document.documentElement.style.fontSize='';});
    await page.setViewportSize(normalViewport);
   }
   await page.locator('.em-planning:visible .c-nav__back').click();await page.waitForURL(app.url+'/app/requests/hub');await hubReady();const decidedRow=page.locator('#requests-decided a[href="/app/requests?requestId='+partial.id+'"]');expect(await decidedRow.innerText()).toContain('Withdrawn');await page.getByRole('link',{name:'See all decided requests',exact:true}).click();await page.waitForURL(app.url+'/app/requests?filter=decided');await ready('list');expect(await page.locator('[id="timeoff-'+partial.id+'"]').innerText()).toContain('Withdrawn');record('Own partial-day submission and confirmed pending withdrawal persist; Requests moves it to Decided and Decided lists it as Withdrawn');
   stage='usual-availability';await load('/app/availability');/* Board E-Availability: an Employee's Availability lights the Schedule tab (a Lead keeps the v5 tab bar). */if(index!==1)expect(await page.locator('.mobile-nav a[aria-current="page"]').innerText()).toBe('Schedule');expect(await page.locator('.em-planning:visible .c-nav__back').innerText()).toBe('Schedule');await openDay('Monday');expect(await sheet.locator('input[type="time"]').count()).toBe(4);await page.getByLabel('Monday start time 1',{exact:true}).fill('08:00');await closeDay();await openDay('Friday');await sheet.getByRole('button',{name:'Add another time',exact:true}).click();await closeDay();await page.getByRole('button',{name:'Save',exact:true}).click();await sheet.getByRole('heading',{name:'Friday',exact:true}).waitFor();await sheet.getByRole('alert').waitFor();const invalidFriday=page.getByLabel('Friday start time 2',{exact:true});await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Friday start time 2');expect(await invalidFriday.getAttribute('aria-invalid')).toBe('true');expect(await invalidFriday.getAttribute('aria-describedby')).toBeTruthy();await shot('availability-invalid-friday');await page.getByRole('button',{name:'Remove Friday time 2',exact:true}).click();await closeDay();record('Invalid overlapping Friday hours open that day and focus the actual invalid field with its error association');await matrix('Save','availability-usual');await reread('normal');await openDay('Monday');expect(await page.getByLabel('Monday start time 1',{exact:true}).inputValue()).toBe('08:00');await closeDay();
   expected=true;await context.setOffline(true);await page.locator('.em-planning:visible[data-planning-state="paused"]').waitFor();expect(await page.locator('.em-planning:visible input').count()).toBe(0);expect(await sheet.count()).toBe(0);await context.setOffline(false);await ready();expected=false;await openDay('Monday');expect(await page.getByLabel('Monday start time 1',{exact:true}).inputValue()).toBe('08:00');await closeDay();record('Split usual hours and edited draft survive reread/pause; private editor releases');
   await q("UPDATE availability_windows SET end_time='15:00' WHERE employee_id=$1 AND day_of_week=2",[actor]);await reread('normal');await page.getByRole('heading',{name:'Saved hours changed',exact:true}).waitFor();await shot('availability-conflict');/* Kit buttons carry a transparent 44px hit border (B4); the painted buttons stay 8px apart and the hit areas never overlap. */const painted=(name:string)=>page.getByRole('button',{name,exact:true}).evaluate((el:HTMLElement)=>{const box=el.getBoundingClientRect(),style=getComputedStyle(el);return {top:box.top+parseFloat(style.borderTopWidth),bottom:box.bottom-parseFloat(style.borderBottomWidth),hitTop:box.top,hitBottom:box.bottom};});const keep=await painted('Keep my edited days'),useSaved=await painted('Use saved hours');expect(useSaved.top-keep.bottom).toBeGreaterThanOrEqual(8);expect(useSaved.hitTop).toBeGreaterThanOrEqual(keep.hitBottom);await page.getByRole('button',{name:'Keep my edited days',exact:true}).click();await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('heading',{name:'Usual hours saved',exact:true}).waitFor();expect((await q<{time:string}>("SELECT end_time::text AS time FROM availability_windows WHERE employee_id=$1 AND day_of_week=2",[actor]))[0].time).toBe('15:00:00');expect((await q<{time:string}>("SELECT start_time::text AS time FROM availability_windows WHERE employee_id=$1 AND day_of_week=1 ORDER BY start_time LIMIT 1",[actor]))[0].time).toBe('08:00:00');record('Deliberate draft rebase preserves the newer unedited Tuesday hours');
   stage='weekly-availability';await page.getByRole('button',{name:'Review saved hours',exact:true}).click();await page.getByRole('link',{name:'Change one week',exact:true}).click();await ready(f.week);await statusIs('Not submitted');await openDay('Monday');await sheet.getByRole('switch',{name:'Available on Monday',exact:true}).uncheck();await closeDay();expect(await page.locator('.em-planning:visible .c-avail__day').filter({has:page.locator('.c-avail__name',{hasText:'Monday'})}).innerText()).toContain('Not available');await matrix('Submit this week','availability-weekly');
   let availabilityDropped=false;await page.route('**/app/availability*',async(route:{request():{method():string;headers():Record<string,string>};fetch(options:{timeout:number}):Promise<unknown>;abort():Promise<void>;continue():Promise<void>})=>{if(!availabilityDropped&&route.request().method()==='POST'&&route.request().headers()['next-action']){availabilityDropped=true;await route.fetch({timeout:10000});await route.abort();return;}await route.continue();});expected=true;await page.getByRole('button',{name:'Submit this week',exact:true}).click();await page.getByRole('button',{name:'Check submission status',exact:true}).waitFor();await page.getByRole('button',{name:'Check submission status',exact:true}).click();await page.getByRole('heading',{name:'Weekly availability submitted',exact:true}).waitFor();expected=false;await page.unroute('**/app/availability*');expect(availabilityDropped).toBe(true);expect((await q<{count:number}>('SELECT count(*)::integer FROM weekly_availability_submissions WHERE employee_id=$1 AND week_start=$2',[actor,f.week]))[0].count).toBe(1);record('Weekly lost response reconciles canonical matching hours without fabricating an operation receipt');
   await ready();await page.getByRole('button',{name:'Review saved hours',exact:true}).click();for(const day of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']){await openDay(day);await sheet.getByRole('switch',{name:'Available on '+day,exact:true}).uncheck();await closeDay();}await page.getByRole('button',{name:'Submit this week',exact:true}).click();await page.locator('.em-planning:visible').getByRole('alert').waitFor();await page.getByRole('checkbox',{name:'I am unavailable for the entire week.',exact:true}).check();await page.getByRole('button',{name:'Submit this week',exact:true}).click();await page.getByRole('heading',{name:'Weekly availability submitted',exact:true}).waitFor();await ready();await statusIs('Submitted · unavailable all week');await shot('availability-unavailable-week');record('An explicitly confirmed empty week is submitted unavailability, distinct from not submitted');
   await q("UPDATE schedule_week_settings SET availability_deadline=clock_timestamp()-interval '1 second' WHERE week_start=$1",[f.week]);await reread(f.week);await statusIs('Closed · submitted');expect(await page.getByRole('button',{name:'Submit this week',exact:true}).count()).toBe(0);await shot('availability-closed');await load('/app/availability');await ready('normal');/* Upscale B4: the usual week's Save stays disabled until something changes; an edit enables it and Discard changes returns it to disabled. */const usualSave=page.getByRole('button',{name:'Save',exact:true});expect(await usualSave.isDisabled()).toBe(true);await openDay('Monday');await page.getByLabel('Monday start time 1',{exact:true}).fill('08:15');await closeDay();expect(await usualSave.isEnabled()).toBe(true);await page.getByRole('button',{name:'Discard changes',exact:true}).click();expect(await usualSave.isDisabled()).toBe(true);await openDay('Monday');expect(await page.getByLabel('Monday start time 1',{exact:true}).inputValue()).toBe('08:00');await closeDay();record('Closed weekly deadlines are read only while usual availability remains independently editable (Save enables on a change)');
   stage='desktop';await page.setViewportSize({width:1440,height:1000});await page.locator('.c-page.c-avail:visible').waitFor();expect(await page.locator('.em-planning:visible').count()).toBe(0);await shot('desktop-availability');await page.goto(app.url+'/app/requests/hub');await page.locator('.c-ereq:visible').waitFor();expect(await page.locator('.em-requests-corp:visible').count()).toBe(0);expect(await page.locator('.c-ereq:visible').getByRole('link',{name:'New request',exact:true}).count()).toBe(0);await page.locator('.c-ereq:visible').getByRole('link',{name:'Request time off',exact:true}).click();await page.waitForURL(app.url+'/app/requests?tab=new');await page.locator('.tof-desk:visible').waitFor();expect(await page.locator('.em-planning:visible').count()).toBe(0);record('Desktop retains its own availability and time-off surfaces');
   stage='authority-loss';await page.setViewportSize({width:390,height:844});await ready('new');await page.getByRole('link',{name:'Cancel',exact:true}).click();await page.waitForURL(app.url+'/app/requests');await ready('list');await page.locator('.em-planning:visible .c-nav__back').click();await page.waitForURL(app.url+'/app/requests/hub');await hubReady();if(index===1)await page.goto(app.url+'/app/availability');else{await page.locator('.mobile-nav').getByRole('link',{name:'Schedule',exact:true}).click();await page.waitForURL(/\/app\/schedule/);await page.getByRole('link',{name:'Availability',exact:true}).click();await page.waitForURL(app.url+'/app/availability');}await ready();await q('UPDATE employees SET active=false WHERE id=$1',[actor]);expected=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('.em-planning:visible[data-planning-state="denied"]').waitFor();expect(await page.locator('.em-planning:visible input').count()).toBe(0);await shot('authority-denied');record('Current authority loss removes private planning and all editor controls');
   await context.close();await activeBrowser.close();browser=undefined;failure=undefined;
  }
  const unmatched=messages.filter(row=>row.type==='pageerror'||row.type==='error'&&(!row.expected||!/Failed to (fetch|load resource)|Load failed|NetworkError|status of (401|403|503)/.test(row.text)));expect(unmatched).toEqual([]);
 }catch(error){await failure?.().catch(()=>{});throw error;}
 finally{await browser?.close();await app.close();await writeFile(evidence+'/results.json',JSON.stringify({checks,captures,contrasts,messages,failedRequests},null,2));}
});

it('recovers a mobile time-off submission after reload and identifies timezone blocker shifts in Owner Settings',async()=>{
 const root=process.env.NEVORA_EMPLOYEE_PLANNING_EVIDENCE;
 if(!root)throw Error('Choose external NEVORA_EMPLOYEE_PLANNING_EVIDENCE');
 const evidence=resolve(root,'round-4');
 await mkdir(evidence,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const origin=OWNED_COLLAB_ORIGIN;
 const app=await createOwnedNextApp(evidence,{production:true,portalHttpsOrigin:origin});
 const proxy=await startOwnedTlsProxy({[origin]:app.url}).catch(async error=>{await app.close();throw error;});
 const ex=app.database.executor;
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>ex.query<T>({text,values});
 let browser:{close():Promise<void>}|undefined;
 try{
  await seedOwnedApp(ex);
  const {actors,week}=await seedOwnedScenario(ex,'ROUND4',0,{mixedRoleSwap:true});
  const activeBrowser=await runtime.chromium.launch({headless:true,proxy:{server:proxy.server}});
  browser=activeBrowser;
  const employee=await activeBrowser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',ignoreHTTPSErrors:true});
  const page=await employee.newPage();
  page.setDefaultTimeout(30000);
  const signIn=async(target:typeof page,actor:string)=>{
   await target.goto(origin+'/login');
   await target.getByLabel('Employee ID',{exact:true}).fill(actor);
   await target.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
   await target.getByRole('button',{name:'Sign in',exact:true}).click();
   await target.waitForURL(origin+'/app');
  };
  const formPath=origin+'/app/requests?tab=new';
  const ready=()=>page.locator('.em-planning:visible[data-planning-state="ready"][data-planning-selection="new"]').waitFor();
  const send=()=>page.getByRole('button',{name:'Send request',exact:true});
  const status=()=>page.getByRole('button',{name:'Check submission status',exact:true});
  const count=()=>q<{id:string}>('SELECT id FROM time_off_requests WHERE employee_id=$1 ORDER BY start_date',[actors[1]]);
  const stored=()=>page.evaluate(()=>Object.keys(sessionStorage)
   .filter(key=>key.startsWith('nevora:timeoff:submission:')).map(key=>sessionStorage.getItem(key)));
  const fill=async(date:string,note:string)=>{
   await page.getByLabel('From',{exact:true}).fill(date);
   await page.getByLabel('To',{exact:true}).fill(date);
   await page.getByLabel('Reason (optional)',{exact:true}).fill(note);
  };
  type ActionResponse={text():Promise<string>};
  let drop:'before'|'after'|'capture'|null=null;
  const commitReceipt=Promise.withResolvers<{state:string;requestId:string}|undefined>();
  await page.route('**/app/requests*',async(route:{request():{method():string;headers():Record<string,string>};fetch(options:{timeout:number}):Promise<ActionResponse>;fulfill(options:{response:ActionResponse}):Promise<void>;abort():Promise<void>;continue():Promise<void>})=>{
   if(!drop||route.request().method()!=='POST'||!route.request().headers()['next-action'])return route.continue();
   const mode=drop;
   drop=null;
   if(mode==='capture'){
    const response=await route.fetch({timeout:20000});
    const captured=(await response.text()).match(/"state":"([a-z]+)","requestId":"([a-z0-9-]+)"/);
    commitReceipt.resolve(captured?{state:captured[1],requestId:captured[2]}:undefined);
    await route.fulfill({response});
    return;
   }
   if(mode==='after')await route.fetch({timeout:20000});
   await route.abort();
  });
  await signIn(page,actors[1]);
  await page.goto(formPath);
  await ready();
  await send().click();
  expect(await page.locator('#tof-from').getAttribute('aria-invalid')).toBe('true');
  const first=addDays(week,1), second=addDays(week,3);
  await fill(first,'Fictional note in memory only');
  drop='before';
  await send().click();
  await status().waitFor();
  const [firstId]=await stored();
  expect(firstId).toMatch(/^[0-9a-f-]{36}$/);
  expect(await count()).toEqual([]);
  await page.reload();
  await ready();
  await status().waitFor();
  expect(await send().count()).toBe(0);
  await status().click();
  await page.getByText('No saved request was found. Enter the details again to send it.',{exact:true}).waitFor();
  expect(await page.getByLabel('Reason (optional)',{exact:true}).inputValue()).toBe('');
  await fill(first,'Fictional note entered again');
  drop='capture';
  await send().click();
  expect(await commitReceipt.promise).toEqual({state:'complete',requestId:firstId});
  expect(await count()).toEqual([{id:firstId}]);
  try{await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).waitFor();}
  catch(error){await page.screenshot({path:resolve(evidence,'retry-receipt-failed.png')});throw error;}
  await page.getByRole('button',{name:'Make another request',exact:true}).click();
  await fill(second,'Second fictional request');
  drop='after';
  await send().click();
  await status().waitFor();
  const [secondId]=await stored();
  expect(secondId).toMatch(/^[0-9a-f-]{36}$/);
  expect(await count()).toEqual([{id:firstId},{id:secondId}]);
  await page.reload();
  await ready();
  await status().waitFor();
  await page.screenshot({path:resolve(evidence,'employee-check-after-reload.png'),animations:'disabled'});
  expect(await send().count()).toBe(0);
  await status().click();
  await page.getByRole('heading',{name:timeoffCopy.en.requestSent,exact:true}).waitFor();
  expect(await page.getByRole('link',{name:'View my request',exact:true}).getAttribute('href')).toBe('/app/requests?requestId='+secondId);
  expect(await count()).toEqual([{id:firstId},{id:secondId}]);
  await expect.poll(stored,{timeout:5000}).toEqual([]);
  await employee.close();

  const nextMarch=(year:number)=>{
   const march=new Date(Date.UTC(year,2,1));
   return addDays(march.toISOString().slice(0,10),(7-march.getUTCDay())%7+7);
  };
  const now=new Date(),thisMarch=nextMarch(now.getUTCFullYear());
  const invalidDate=thisMarch>now.toISOString().slice(0,10)?thisMarch:nextMarch(now.getUTCFullYear()+1);
  const invalidWeek=weekStartFor(invalidDate);
  await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('qa-round4-zone','loc-2',$1,'DRAFT','QAOWNER') ON CONFLICT(location_id,week_start) DO NOTHING",[invalidWeek]);
  await q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time)
   SELECT 'qa-zone-gap',id,$2,$1,'02:30','04:30' FROM schedules WHERE location_id='loc-2' AND week_start=$3`,[invalidDate,actors[2],invalidWeek]);
  const ownerProof=await fixtureProof(ex,'QAOWNER');
  await publishScheduleWithRevision({locationId:'loc-2',weekStart:invalidWeek,managerId:'QAOWNER',proof:ownerProof},ex);
  const owner=await activeBrowser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true});
  const ownerPage=await owner.newPage();
  ownerPage.setDefaultTimeout(30000);
  await signIn(ownerPage,'QAOWNER');
  await ownerPage.goto(origin+'/app/settings/workspace');
  await ownerPage.getByLabel('Time zone',{exact:true}).selectOption('America/New_York');
  await ownerPage.getByRole('form',{name:'Company profile',exact:true}).getByRole('button',{name:'Save',exact:true}).click();
  const alert=ownerPage.getByRole('alert').filter({hasText:'Correct and publish the shifts below'});
  await alert.waitFor();
  const link=alert.getByRole('link',{name:/2:30 AM.*4:30 AM.*West Office/});
  expect(await link.getAttribute('href')).toContain('/app/schedule/edit?shiftId=qa-zone-gap');
  expect(await q('SELECT time_zone FROM workspaces WHERE singleton')).toEqual([{time_zone:'America/Puerto_Rico'}]);
  await ownerPage.screenshot({path:resolve(evidence,'owner-timezone-blocker-desktop.png')});
  await ownerPage.setViewportSize({width:390,height:844});
  await ownerPage.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  await ownerPage.waitForFunction(()=>document.documentElement.dataset.textStep==='200');
  expect(await ownerPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const linkBox=await link.boundingBox();
  expect(linkBox.x+linkBox.width).toBeLessThanOrEqual(391);
  await ownerPage.screenshot({path:resolve(evidence,'owner-timezone-blocker-mobile.png'),fullPage:true});
  await owner.close();
 }finally{
  try{await browser?.close();}finally{try{await proxy.close();}finally{await app.close();}}
 }
});
