import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,seedOwnedScenario,TEST_PASSWORD} from './owned-app-fixture';
import {AUTH_COPY} from '../../lib/auth-copy';
import {measureRenderedContrast} from '../../../scripts/browser-contrast.mjs';
import type {CalendarCommand} from '../../lib/calendar/types';
import {calendarFeedbackCopy} from '../../lib/calendar/client-copy';
type Route={request():{method():string;url():string;headers():Record<string,string>;postDataJSON():unknown};fetch():Promise<unknown>;fulfill(options:{response:unknown}):Promise<void>;continue():Promise<void>;abort():Promise<void>};
const redact=(value:string)=>value.replace(/(\/api\/calendar\/)[A-Za-z0-9_-]{43}/g,'$1[REDACTED]');
it('integrates the own finite Calendar lifecycle, deliberate mobile setup and exact recovery in three engines',async()=>{
 const evidence=process.env.NEVORA_EMPLOYEE_CALENDAR_EVIDENCE;if(!evidence)throw Error('Select explicit external Calendar evidence directory');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence),checks:{engine:string;name:string}[]=[],captures:string[]=[],contrasts:{engine:string;theme:string;width:number;subject:string;ratio:number}[]=[],messages:{engine:string;stage:string;type:string;text:string;expected:boolean}[]=[];
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 let browser:{close():Promise<void>}|undefined,failed:(()=>Promise<void>)|undefined;
 try{
  await seedOwnedApp(app.database.executor);
  for(const [index,engine] of ['chromium','webkit','firefox'].entries()){
   const f=await seedOwnedScenario(app.database.executor,'CALM'+index,index),actor=f.actors[0];await q('UPDATE employees SET role=$2 WHERE id=$1',[actor,index===1?'LEAD':'EMPLOYEE']);
   browser=await runtime[engine].launch({headless:true});const context=await (browser as typeof runtime.chromium).newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
   page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);let stage='login',expectedFailure=false,binding='';const commands:CalendarCommand[]=[];
   page.on('request',(request:{url():string;method():string;headers():Record<string,string>;postDataJSON():unknown})=>{if(new URL(request.url()).pathname==='/api/employee/calendar-subscriptions'){binding=request.headers()['x-nevora-calendar-authority']??binding;if(request.method()==='POST')commands.push(request.postDataJSON() as CalendarCommand);}});
   page.on('console',(message:{type():string;text():string})=>{if(['error','warning'].includes(message.type()))messages.push({engine,stage,type:message.type(),text:redact(message.text()),expected:expectedFailure||message.text().includes('Service Worker registration blocked by Playwright')||message.type()==='warning'&&/^The resource http:\/\/127\.0\.0\.1:\d+\/(?:_next\/static\/.*\.css|fonts\/typeface\/[^ ]+\.woff2) was preloaded using link preload but not used/.test(message.text())});});page.on('pageerror',(error:Error)=>messages.push({engine,stage,type:'pageerror',text:redact(error.message),expected:false}));
   await context.route('**/*',async(route:Route)=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(app.url).origin)await route.abort();else await route.continue();});
   const record=(name:string)=>checks.push({engine,name});
   const shot=async(name:string)=>{const file=engine+'-'+name+'.png';await page.screenshot({path:evidence+'/'+file,fullPage:false,mask:[page.locator('textarea[readonly]')],style:'nextjs-portal {visibility:hidden;}',caret:'initial'});captures.push(file);};
   failed=async()=>{await shot('failure');await writeFile(evidence+'/'+engine+'-failure.html',redact(await page.locator('body').innerHTML()));await writeFile(evidence+'/'+engine+'-media-diagnostic.json',JSON.stringify(await page.evaluate(()=>({width:innerWidth,height:innerHeight,coarse:matchMedia('(pointer:coarse)').matches,query:matchMedia('(max-width:767px), (max-height:500px) and (orientation:landscape) and (pointer:coarse)').matches})),null,2));};
   const forwardKey=engine==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab';
   const criticalControl=async(name:string,capture:string)=>{const control=panel.getByRole('button',{name,exact:true});await control.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));const box=await control.boundingBox(),nav=await page.locator('.mobile-nav:visible').boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);expect(box!.height).toBeGreaterThanOrEqual(44);expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));expect(box!.y).toBeGreaterThanOrEqual(0);expect(box!.y+box!.height).toBeLessThanOrEqual(nav!.y);expect(await control.evaluate((el:HTMLElement)=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1)).toBe(true);await shot(capture);};
   // Release 1 is light only: one theme. B7 wording: "Get a new link" (rotate, kind 'Reset') and "Turn off link" (kind 'Revoke').
   const confirmationMatrix=async(kind:'Reset'|'Revoke')=>{for(const theme of ['light']){await page.setViewportSize({width:320,height:844});await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});const group=panel.getByRole('group',{name:kind==='Reset'?'Get a new calendar link?':'Turn off your calendar link?',exact:true});await group.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'start'}));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await shot('calendar-'+kind.toLowerCase()+'-'+theme+'-text200-terms');await criticalControl(kind==='Reset'?'Get a new link':'Turn off link','calendar-'+kind.toLowerCase()+'-'+theme+'-text200-control');await page.evaluate(()=>{document.documentElement.style.fontSize='100%';});}await page.setViewportSize({width:390,height:844});};
   const panel=page.locator('.em-calendar-page .b-screen:visible');
   const copy={active:'Active',none:'Off',revoked:'Turned off',paused:'Calendar settings paused. Your link will be checked when you’re online and this page is open.',unavailable:'Calendar settings could not be checked. Try again to see the current status.',unauthorized:'Your access could not be confirmed. Sign in again to manage your link.'};
   const ready=(state:keyof typeof copy='active')=>panel.getByText(copy[state],{exact:true}).waitFor();
   const privateField=panel.getByLabel('Private link',{exact:true});
   const resume=async(state:keyof typeof copy='active')=>{await page.evaluate(()=>{window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('online'));});await ready(state);};
   await page.goto(app.url+'/login');await page.getByLabel(AUTH_COPY.en.employeeId,{exact:true}).fill(actor);await page.getByLabel(AUTH_COPY.en.password,{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:AUTH_COPY.en.signIn,exact:true}).click();await page.waitForURL(app.url+'/app');
   stage='more-entry';const avatar=page.locator('a.c-top-avatar:visible,.mobile-nav-link[href="/app/more"]:visible');await avatar.first().click();await page.waitForURL(app.url+'/app/more');await page.locator('main').getByRole('link',{name:/^Add shifts to your calendar/}).click();await page.waitForURL(app.url+'/app/profile/calendar');await ready('none');
   expect(await page.getByRole('heading',{name:'Add shifts to your calendar',exact:true}).count()).toBe(1);
   expect(await page.locator('[data-calendar-setting]').count()).toBe(1);expect(await panel.innerText()).not.toContain('Example week');expect(binding).toMatch(/^[a-f0-9]{64}$/);await shot('calendar-empty');
   await page.goto(app.url+'/app/profile#employee-calendar-title');await page.waitForURL(app.url+'/app/profile/calendar');await ready('none');expect(await page.locator('[data-calendar-setting]').count()).toBe(1);record('More opens the Add to calendar page; the older Profile calendar link redirects there; one current Calendar owner');
   const other=await page.request.get(app.url+'/api/employee/calendar-subscriptions?employeeId='+f.actors[1],{headers:{'X-Nevora-Calendar':'1','X-Nevora-Calendar-Authority':binding}});expect(other.status()).toBe(400);record('HTTP rejects an employee selector; no peer link or data exposed');
   stage='actual-own-issue';await panel.getByRole('button',{name:'Create calendar link',exact:true}).click();await privateField.waitFor();const firstUrl=await privateField.inputValue();expect(firstUrl.startsWith(app.url+'/api/calendar/')).toBe(true);expect((await q<{n:number}>('SELECT count(*)::integer n FROM calendar_subscriptions WHERE employee_id=$1 AND revoked_at IS NULL',[actor]))[0].n).toBe(1);expect((await q<{n:number}>('SELECT count(*)::integer n FROM calendar_subscriptions WHERE employee_id=$1',[f.actors[1]]))[0].n).toBe(0);
   await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Fictional clipboard denial');}}});});await panel.getByRole('button',{name:'Copy calendar link',exact:true}).click();await panel.getByRole('status').filter({hasText:'Copy was unavailable'}).waitFor();expect(await panel.getByRole('status').filter({hasText:'Copy was unavailable'}).innerText()).not.toContain('Select link');await privateField.focus();expect(await privateField.evaluate((el:HTMLTextAreaElement)=>document.activeElement===el&&el.selectionStart===0&&el.selectionEnd===el.value.length)).toBe(true);
   await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}});});await panel.getByRole('button',{name:'Copy calendar link',exact:true}).click();await panel.getByRole('status').filter({hasText:'Link copied.'}).waitFor();await shot('calendar-link-once-redacted');record('Actual own issue and peer isolation; controlled clipboard failure/success, focusing the link selects all of it; evidence redacts the secret');
   const feed=await page.request.get(firstUrl);expect(feed.status()).toBe(200);expect(await feed.text()).not.toMatch(/PRIVATE NOTE|PRIVATE COWORKER/);
   stage='provider-and-reflow';
   await privateField.focus();
   await page.keyboard.press(forwardKey);
   expect(await panel.getByRole('button',{name:'Copy calendar link',exact:true}).evaluate((el:HTMLElement)=>
    document.activeElement===el&&getComputedStyle(el).outlineStyle!=='none'&&parseFloat(getComputedStyle(el).outlineWidth)>=2)).toBe(true);
   await page.keyboard.press(forwardKey);
   const schedule=panel.getByRole('link',{name:'View your current schedule',exact:true});
   expect(await schedule.getAttribute('href')).toBe('/app/schedule');
   expect(await schedule.evaluate((el:HTMLElement)=>document.activeElement===el&&el.matches(':focus-visible'))).toBe(true);
   await page.keyboard.press(forwardKey);
   const apple=panel.getByRole('button',{name:/^Apple Calendar/});
   expect(await apple.evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);
   record('Native '+forwardKey+' traversal reaches the link, Copy calendar link, current schedule, and the calendar apps in order');
   // "Set up your calendar app": one app's steps open at a time; Enter on the focused row opens and closes them.
   for(const name of ['Apple Calendar','Google Calendar','Outlook']){const button=panel.getByRole('button',{name:new RegExp('^'+name)});await button.click();expect(await button.getAttribute('aria-expanded')).toBe('true');await panel.locator('#'+(await button.getAttribute('aria-controls'))).waitFor();}
   await apple.focus();await page.keyboard.press('Enter');expect(await apple.getAttribute('aria-expanded')).toBe('true');await page.keyboard.press('Enter');expect(await apple.getAttribute('aria-expanded')).toBe('false');await page.keyboard.press('Enter');expect(await apple.getAttribute('aria-expanded')).toBe('true');
   expect(await panel.innerText()).toContain('Paste the link');await panel.getByRole('button',{name:/^Google Calendar/}).click();expect(await panel.innerText()).toContain('Set up on a computer');expect(await panel.innerText()).toContain('phone app can’t add a link');
   for(const theme of ['light'])for(const width of [320,390,430]){
    await page.setViewportSize({width,height:844});await ready();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const targets=await panel.locator('button,a,summary').evaluateAll((els:HTMLElement[])=>els.filter(el=>el.getClientRects().length).filter(el=>{const box=el.getBoundingClientRect();return box.width<43.5||box.height<43.5;}).map(el=>({text:el.textContent?.trim(),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));expect(targets).toEqual([]);
    for(const [subject,locator] of [['support',panel.getByText('Anyone with it can see your shift times and locations.',{exact:true})],['status',panel.getByRole('status').getByText('Link copied.',{exact:true})],['privacy',panel.locator('#b-calendar-link-hint')]] as const){const m=await locator.evaluate(measureRenderedContrast);contrasts.push({engine,theme,width,subject,ratio:m.ratio});expect(m.ratio).toBeGreaterThanOrEqual(4.5);}
    await shot('calendar-'+theme+'-'+width);
    await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await shot('calendar-'+theme+'-'+width+'-text200');if(width===320){await privateField.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));await shot('calendar-'+theme+'-320-text200-secret');await criticalControl('Copy calendar link','calendar-'+theme+'-320-text200-copy');}await page.evaluate(()=>{document.documentElement.style.fontSize='100%';});
   }
   await page.setViewportSize({width:844,height:390});await panel.waitFor();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches)).toBe(true);await shot('calendar-coarse-landscape');
   record('Calendar app steps, light 320/390/430 and200% text plus coarse landscape; no overflow,44px targets and sampled text contrast');
   await page.setViewportSize({width:390,height:844});
   stage='visible-second-window';
   if(engine==='firefox'){
    // Headless Firefox keeps its top-level window focused when a child window takes focus.
    await page.evaluate(()=>window.dispatchEvent(new FocusEvent('blur')));
   }else{
    // Moving real keyboard focus into another browsing context blurs the window while its page remains visible.
    await privateField.focus();
    await page.evaluate(()=>{
     const frame=document.createElement('iframe');
     frame.id='calendar-focus-fixture';frame.srcdoc='<input aria-label="Second window">';
     window.addEventListener('blur',event=>{frame.dataset.trusted=String(event.isTrusted&&event.target===window);},{once:true});
     document.body.append(frame);
    });
    await page.frameLocator('#calendar-focus-fixture').getByRole('textbox',{name:'Second window'}).focus();
    await privateField.waitFor({state:'detached'});
    expect(await page.evaluate(()=>document.visibilityState)).toBe('visible');
    // The blur can move focus as the one-time field is removed. Read the event from the fixture that recorded it.
    expect(await page.locator('#calendar-focus-fixture').getAttribute('data-trusted')).toBe('true');
   }
   await ready('active');
   expect(await privateField.count()).toBe(0);
   expect(await panel.getByRole('button',{name:'Turn off link',exact:true}).isVisible()).toBe(true);
   await panel.getByRole('status').filter({hasText:calendarFeedbackCopy.en.hidden}).waitFor();
   if(engine!=='firefox')await page.locator('#calendar-focus-fixture').evaluate((frame:HTMLElement)=>frame.remove());
   record('Visible window blur preserves the active state and controls, conceals the one-time link and explains why ('+(engine==='firefox'?'simulated blur':'trusted blur')+')');
   // Headless pages keep their visibility; simulate that boundary independently of the real offline network below.
   await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
   await ready('paused');expect(await panel.getByRole('button',{name:'Turn off link',exact:true}).count()).toBe(0);
   await page.evaluate(()=>{Reflect.deleteProperty(document,'visibilityState');document.dispatchEvent(new Event('visibilitychange'));});
   await ready();expect(await privateField.count()).toBe(0);record('A hidden document pauses and cannot redisplay the secret when visible again');
   stage='private-pause';await context.setOffline(true);await ready('paused');expect(await privateField.count()).toBe(0);await shot('calendar-paused');await context.setOffline(false);await ready();expect(await privateField.count()).toBe(0);record('Pause releases the URL; resume reads actual active state without reconstructing its one-time credential');
   stage='reset-confirmation';await panel.getByRole('button',{name:'Get a new link',exact:true}).click();await panel.getByRole('group',{name:'Get a new calendar link?',exact:true}).waitFor();expect(commands).toHaveLength(1);
   // The review takes focus on the frame after it opens. Wait for that reveal before moving to Keep, so the sample is the
   // keyboard path a person takes (Reset, review focused, Keep) rather than a race with the reveal.
   await expect.poll(()=>panel.getByRole('group',{name:'Get a new calendar link?',exact:true}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);await panel.getByRole('button',{name:'Keep current link',exact:true}).focus();await page.keyboard.press('Enter');await expect.poll(()=>panel.getByRole('button',{name:'Get a new link',exact:true}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);expect(commands).toHaveLength(1);
   await panel.getByRole('button',{name:'Get a new link',exact:true}).focus();await page.keyboard.press('Space');await expect.poll(()=>panel.getByRole('group',{name:'Get a new calendar link?',exact:true}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true);await confirmationMatrix('Reset');await shot('calendar-reset-confirmation');await panel.getByRole('group',{name:'Get a new calendar link?',exact:true}).getByRole('button',{name:'Get a new link',exact:true}).click();await privateField.waitFor();expect((await page.request.get(firstUrl)).status()).toBe(404);const secondUrl=await privateField.inputValue();expect(secondUrl!==firstUrl).toBe(true);record('Reset requires explicit consequence review; Keep returns exact focus, confirmed rotation invalidates the former feed');
   stage='unknown-command-resize';await resume();let release!:()=>void,held=false;const gate=new Promise<void>(resolve=>{release=resolve;});
   await page.route('**/api/employee/calendar-subscriptions',async(route:Route)=>{if(route.request().method()!=='POST'){await route.continue();return;}const response=await route.fetch();held=true;await gate;try{await route.fulfill({response});}catch{/* The caller may already have cancelled the held response. */}});
   await panel.getByRole('button',{name:'Get a new link',exact:true}).click();await panel.getByRole('group',{name:'Get a new calendar link?',exact:true}).getByRole('button',{name:'Get a new link',exact:true}).click();await expect.poll(()=>held).toBe(true);const original=commands.at(-1)!;
   const ownerNode=await panel.elementHandle();await page.setViewportSize({width:1440,height:1000});await panel.getByRole('heading',{name:'Your calendar link',exact:true}).waitFor();expect(await ownerNode!.evaluate((el:HTMLElement)=>el.isConnected)).toBe(true);await shot('calendar-desktop-preserved');await page.setViewportSize({width:390,height:844});expect(await ownerNode!.evaluate((el:HTMLElement)=>el.isConnected)).toBe(true);
   await page.evaluate(()=>window.dispatchEvent(Object.assign(new Event('storage'),{key:'nv-theme'})));expectedFailure=true;await panel.getByRole('button',{name:'Retry original request',exact:true}).waitFor({timeout:15000});const retryBounds=await panel.getByRole('button',{name:'Retry original request',exact:true}).boundingBox(),navBounds=await page.locator('.mobile-nav:visible').boundingBox();expect(retryBounds!.y).toBeGreaterThanOrEqual(0);expect(retryBounds!.y+retryBounds!.height).toBeLessThanOrEqual(navBounds!.y);await shot('calendar-unknown-original');release();await page.unroute('**/api/employee/calendar-subscriptions');await panel.getByRole('button',{name:'Retry original request',exact:true}).click();await panel.getByRole('status').filter({hasText:'Your earlier request went through'}).waitFor();await ready();expectedFailure=false;expect(commands.at(-1)).toEqual(original);expect(await privateField.count()).toBe(0);expect((await q<{n:number}>('SELECT count(*)::integer n FROM calendar_operations WHERE actor_employee_id=$1',[actor]))[0].n).toBe(3);record('Lost actual committed rotation reply times out; media resize keeps owner/original; unrelated theme storage does not lose it; exact replay creates no second credential');
   stage='revoke-confirmation';await panel.getByRole('button',{name:'Turn off link',exact:true}).click();await panel.getByRole('group',{name:'Turn off your calendar link?',exact:true}).waitFor();await confirmationMatrix('Revoke');await shot('calendar-revoke-confirmation');await panel.getByRole('group',{name:'Turn off your calendar link?',exact:true}).getByRole('button',{name:'Turn off link',exact:true}).click();await ready('revoked');expect((await page.request.get(secondUrl)).status()).toBe(404);expect((await q<{n:number}>('SELECT count(*)::integer n FROM calendar_subscriptions WHERE employee_id=$1 AND revoked_at IS NULL',[actor]))[0].n).toBe(0);await shot('calendar-revoked');record('Confirmed own revoke stops future feed access and leaves truthful copied-event limits');
   stage='read-unavailable';expectedFailure=true;await page.route('**/api/employee/calendar-subscriptions',async(route:Route)=>{await route.abort();});await resume('unavailable');expect(await panel.getByRole('button',{name:'Create calendar link',exact:true}).count()).toBe(0);await shot('calendar-unavailable');await page.unroute('**/api/employee/calendar-subscriptions');await panel.getByRole('button',{name:'Try again',exact:true}).click();await ready('revoked');expectedFailure=false;record('Read failure removes all source actions and recovers only through an actual canonical read');
   stage='finite-session-lease';const session=(await context.cookies()).find((cookie:{name:string})=>cookie.name==='fuel_session');expect(session).toBeTruthy();const sessionHash=createHash('sha256').update(session!.value).digest('hex');await q("UPDATE employee_sessions SET expires_at=clock_timestamp()+interval '3 seconds' WHERE token_hash=$1",[sessionHash]);await resume('revoked');await ready('unavailable');expect(await panel.getByRole('button',{name:'Create calendar link',exact:true}).count()).toBe(0);await shot('calendar-lease-expired');await q("UPDATE employee_sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE token_hash=$1",[sessionHash]);await panel.getByRole('button',{name:'Try again',exact:true}).click();await ready('revoked');record('Actual DB session budget expires before polling; no stale actions; recovery requires current canonical session');
   stage='current-session-denial';await q('DELETE FROM employee_sessions WHERE token_hash=$1',[sessionHash]);expectedFailure=true;await resume('unauthorized');expect(await panel.getByRole('button',{name:'Create calendar link',exact:true}).count()).toBe(0);expect(await panel.getByRole('link',{name:'Sign in',exact:true}).count()).toBe(1);await shot('calendar-denied');expectedFailure=false;record('Actual session loss clears private facts and denies all Calendar actions');
   stage='native-signout';await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:/, account menu$/}).click();await page.locator('.portal-account-signout:visible').click();await page.waitForURL(app.url+'/login');expect(await page.locator('[data-calendar-setting]').count()).toBe(0);expect((await context.cookies()).some((cookie:{name:string})=>cookie.name==='fuel_session')).toBe(false);record('Native signout ends the mounted Calendar owner and removes the portal cookie');
   await context.close();await browser!.close();browser=undefined;failed=undefined;
  }
  expect(messages.filter(message=>message.type==='pageerror'||!message.expected)).toEqual([]);
  await writeFile(evidence+'/result.json',JSON.stringify({status:'passed',checks,captures,contrasts,messages,limits:['Owned Next development with fictional disposable PostgreSQL; no provider subscription/native clipboard or physical-device certification.','Network fault injection holds a real committed POST response; held-body deadline also tested at the actual component transport boundary in unit tests.']},null,2));
 }catch(error){await failed?.().catch(()=>{});await writeFile(evidence+'/failure.json',JSON.stringify({error:redact(String(error)),checks,captures,contrasts,messages},null,2));throw error;}
 finally{await browser?.close();await app.close();}
});
