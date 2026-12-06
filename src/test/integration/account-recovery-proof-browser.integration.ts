import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createOwnedNextApp} from './owned-next-app';
import {OWNED_COLLAB_ORIGIN} from './owned-collab-origin';
import {startOwnedTlsProxy} from './owned-tls-proxy';
import {seedOwnedApp,seedOwnedScenario,seedOwnedScenarioOwner,TEST_PASSWORD} from './owned-app-fixture';
import {passwordChangeCopy} from '../../app/app/profile/password/copy';
import {AUTH_COPY} from '../../lib/auth-copy';
import {profileContactCopy} from '../../components/employee-mobile/profile-contact-copy';
import {accountCopy} from '../../components/employee-b/account-copy';
import {momentsCopy} from '../../components/owner-b/moments-copy';
import {addDays} from '../../lib/date-utils';
import {SESSION_COOKIE} from '../../lib/auth/session-cookie';

it('retires reset A drafts and replies when proof B replaces it in the same tab',async()=>{
 const root=process.env.NEVORA_MOBILE_ACCESS_EVIDENCE;if(!root)throw Error('Select external proof-replacement evidence');
 const evidence=join(root,'proof-replacement');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence,{mobileAccessEnabled:true,pinDevTypeReferences:true});
 const cells:unknown[]=[];let complete=false;
 try{
  await seedOwnedApp(app.database.executor);
  for(const engine of ['chromium','webkit']){
   const browser=await runtime[engine].launch({headless:true});
   try{for(const lang of ['en','es'])for(const width of [320,1440])for(const oldOutcome of ['reset','invalid']){
    const context=await browser.newContext({viewport:{width,height:1000},locale:lang==='es'?'es-PR':'en-US',serviceWorkers:'block'});
    try{
     // Hold only the reset transport. It deliberately ignores AbortSignal: a
     // committed command's late response is not retractable by observation stop.
     // Assertions below exercise real mounted AccountRecovery DOM and state.
     await context.addInitScript(()=>{
      type Held={proof:string;finish:(state:string)=>void};
      const wire:{calls:Held[]}={calls:[]};
      (window as Window&{__resetWire?:typeof wire}).__resetWire=wire;
      const native=window.fetch.bind(window);
      window.fetch=((input:RequestInfo|URL,init?:RequestInit)=>{
       const url=new URL(input instanceof Request?input.url:String(input),location.href);
       if(url.pathname!=='/api/auth/reset-access')return native(input,init);
       const body=JSON.parse(String(init?.body));
       return new Promise<Response>(done=>wire.calls.push({proof:body.proof,finish:state=>done(new Response(JSON.stringify({state}),{status:state==='reset'?200:400,headers:{'Content-Type':'application/json'}}))}));
      }) as typeof fetch;
     });
     const page=await context.newPage();page.setDefaultTimeout(15000);
     const errors:string[]=[];page.on('pageerror',(error:Error)=>errors.push(error.message));
     const a=randomBytes(32).toString('base64url'),b=randomBytes(32).toString('base64url');
     await page.goto(app.url+'/reset-access#proof='+a);
     const proof=()=>page.locator('#reset-proof'),password=()=>page.locator('#reset-password'),confirm=()=>page.locator('#reset-confirm-password');
     const waitForProof=(token:string)=>page.waitForFunction((expected:string)=>
      document.querySelector<HTMLInputElement>('#reset-proof')?.value===expected && location.hash==='',token);
     await waitForProof(a);
     await password().fill('Fictional original password 123!');await confirm().fill('Fictional original password 123!');
     await page.locator('form button[type="submit"]:visible').click();
     await page.waitForFunction(()=>((window as Window&{__resetWire?:{calls:unknown[]}}).__resetWire?.calls.length)===1);
     await page.evaluate((token:string)=>{location.hash='proof='+token;},b);
     await waitForProof(b);
     expect(await password().inputValue(),'Selecting B clears the original password draft').toBe('');
     expect(await confirm().inputValue(),'Selecting B clears the original confirmation draft').toBe('');
     expect(await password().isEnabled(),'B has its own request state').toBe(true);
     await password().fill('Fictional replacement password 456!');await confirm().fill('Fictional replacement password 456!');
     await page.locator('form button[type="submit"]:visible').click();
     await page.waitForFunction(()=>((window as Window&{__resetWire?:{calls:unknown[]}}).__resetWire?.calls.length)===2);
     await page.evaluate(async (state:string)=>{
      (window as Window&{__resetWire?:{calls:{finish:(state:string)=>void}[]}}).__resetWire!.calls[0].finish(state);
      await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
     },oldOutcome);
     expect(await proof().inputValue()).toBe(b);
     expect(await password().inputValue()).toBe('Fictional replacement password 456!');
     expect(await password().isDisabled(),'A cannot end B pending state').toBe(true);
     const receipt=page.locator('.ar-done,.ar-done__line');
     expect(await receipt.count(),'A cannot complete B screen').toBe(0);
     await page.evaluate(()=>{(window as Window&{__resetWire?:{calls:{finish:(state:string)=>void}[]}}).__resetWire!.calls[1].finish('reset');});
     await receipt.waitFor();expect(await password().count()).toBe(0);
     const sent=await page.evaluate(()=>((window as Window&{__resetWire?:{calls:{proof:string}[]}}).__resetWire!.calls.map(call=>call.proof)));
     expect(sent).toEqual([a,b]);expect(errors).toEqual([]);
     cells.push({engine,lang,width,oldOutcome,retiredDrafts:true,lateReplyFenced:true,originalProofsDistinct:true});
    }finally{await context.close();}
   }}finally{await browser.close();}
  }
  expect(cells).toHaveLength(16);complete=true;
 }finally{await writeFile(join(evidence,'results.json'),JSON.stringify({complete,cells,scope:'Real mounted reset views; only delayed reset transport substituted, no credentials issued or reset'},null,2));await app.close();}
},180000);

it('changes a fictional Owner password from Profile and requires the new password at sign-in',async()=>{
 const root=process.env.NEVORA_MOBILE_ACCESS_EVIDENCE;if(!root)throw Error('Select external password-change evidence');
 const evidence=join(root,'owner-password');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence,{mobileAccessEnabled:true,passkeysEnabled:true,pinDevTypeReferences:true});
 const cells:{engine:string;width:number;lang:string}[]=[];
 try{
  await seedOwnedApp(app.database.executor);
  const original=TEST_PASSWORD, next='quiet Cafe\u0301  beneath summer stars';
  for(const [engine,width,lang] of [['chromium',1440,'en'],['webkit',390,'es']] as const){
   const t=passwordChangeCopy[lang],auth=AUTH_COPY[lang];
   const id=await seedOwnedScenarioOwner(app.database.executor,'PW'+engine.toUpperCase());
   const browser=await runtime[engine].launch({headless:true});
   const context=await browser.newContext({viewport:{width,height:900},locale:lang==='es'?'es-PR':'en-US',serviceWorkers:'block',reducedMotion:'reduce'});
   try{
    await context.addCookies([{name:'nv-lang',value:lang,url:app.url}]);
    await context.addInitScript(() => {
     const announcements:string[]=[];
     (window as Window&{passwordUpdateAnnouncements?:string[]}).passwordUpdateAnnouncements=announcements;
     new MutationObserver(records=>{
      for(const record of records){
       if((record.target as HTMLElement).id!=='login-password-updated-announcement')continue;
       for(const node of record.addedNodes){
        if(node.textContent)announcements.push(node.textContent);
       }
      }
     }).observe(document,{subtree:true,childList:true});
    });
    const page=await context.newPage();page.setDefaultTimeout(35_000);
    let stage='sign in';
    const errors:string[]=[];page.on('pageerror',(error:Error)=>errors.push(stage+' '+error.message));
    const signIn=async(password:string)=>{
     await page.getByLabel(auth.employeeId,{exact:true}).fill(id);
     await page.getByLabel(auth.password,{exact:true}).fill(password);
     await page.getByRole('button',{name:t.signIn,exact:true}).click();
    };
    await page.goto(app.url+'/login');
    await signIn(original);
    await page.waitForURL(app.url+'/app');
    stage='profile';
    if(width<768){
     await page.locator('.mobile-nav:visible a[href="/app/more"], a.c-top-avatar[href="/app/more"]:visible').first().click();
     await page.locator('main a[href="/app/profile"]:visible').click();
    }else{
     await page.getByRole('button',{name:/, account menu$/}).click();
     await page.getByRole('link',{name:'Your profile',exact:true}).click();
    }
    await page.waitForURL(app.url+'/app/profile');
    stage='open form';
    await page.getByRole('link',{name:t.title,exact:true}).click();
    await page.getByRole('heading',{name:t.title,exact:true}).waitFor();
    await expect.poll(()=>page.getByLabel(t.current,{exact:true}).isEnabled()).toBe(true);
    const current=page.getByLabel(t.current,{exact:true}),fresh=page.getByLabel(t.next,{exact:true});
    const confirm=page.getByLabel(t.confirm,{exact:true});
    expect(await page.getByRole('link',{name:t.cancel,exact:true}).getAttribute('href')).toBe('/app/profile#profile-password');
    expect(await current.getAttribute('autocomplete')).toBe('current-password');
    expect(await fresh.getAttribute('autocomplete')).toBe('new-password');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.screenshot({path:join(evidence,engine+'-'+width+'.png'),fullPage:true});
    stage='edit form';
    await page.getByRole('button',{name:t.showCurrent,exact:true}).click();
    expect(await current.getAttribute('type')).toBe('text');
    await page.getByRole('button',{name:t.showCurrent,exact:true}).press('Space');
    expect(await current.getAttribute('type')).toBe('password');
    await current.fill('Incorrect fictional password');
    await fresh.fill(next);await confirm.fill(next+' extra');
    const save=page.getByRole('button',{name:t.title,exact:true});
    const alert=page.locator('#password-change-announcement');
    expect(await alert.textContent()).toBe('');
    const liveNode=await alert.elementHandle();
    await confirm.press('Enter');
    await expect.poll(()=>alert.textContent()).toBe(t.mismatch);
    const error=page.locator('#password-change-result');
    expect(await error.textContent()).toBe(t.mismatch);
    expect(await error.getAttribute('role')).toBeNull();
    expect(await confirm.getAttribute('aria-describedby')).toBe('password-change-result');
    expect(await confirm.evaluate((node:HTMLElement)=>document.activeElement===node)).toBe(true);
    // The same already-mounted node handles an identical error after a retry.
    expect(await alert.evaluate((node:HTMLElement,original:HTMLElement)=>node===original,liveNode)).toBe(true);
    await confirm.fill(next+' again');
    await expect.poll(()=>alert.textContent()).toBe('');
    await confirm.press('Enter');
    await expect.poll(()=>alert.textContent()).toBe(t.mismatch);
    await confirm.fill(next);await save.click();
    await expect.poll(()=>error.textContent()).toBe(t.wrong_password);
    expect(await current.inputValue()).toBe('');
    expect(await current.evaluate((node:HTMLElement)=>document.activeElement===node)).toBe(true);
    expect(await current.getAttribute('aria-describedby')).toBe('password-change-result');
    expect(await alert.textContent()).toBe('');
    await page.screenshot({path:join(evidence,engine+'-'+width+'-error-focus.png'),fullPage:true});
    stage='save change';
    await current.fill(original);
    await fresh.fill(original+' ');await confirm.fill(original+' ');await save.click();
    await expect.poll(()=>error.textContent()).toBe(t.same_password);
    expect(await fresh.evaluate((node:HTMLElement)=>document.activeElement===node)).toBe(true);
    expect(await fresh.getAttribute('aria-describedby')).toBe('password-change-length password-change-result');
    await fresh.fill(next);await confirm.fill(next.normalize('NFC'));await save.click();
    await page.getByRole('heading',{name:t.changed,exact:true}).waitFor();
    await expect.poll(()=>page.evaluate(()=>document.activeElement?.textContent)).toBe(t.signInAgain);
    expect(await alert.textContent()).toBe('');
    await page.screenshot({path:join(evidence,engine+'-'+width+'-confirmed.png'),fullPage:true});
    stage='return to sign in';
    await page.getByRole('link',{name:t.signIn,exact:true}).click();
    stage='verify credentials';
    await page.waitForURL((url:URL)=>url.pathname==='/login');
    const feedback=page.locator('#login-password-updated-announcement');
    await expect.poll(()=>feedback.textContent()).toBe(auth.passwordUpdated);
    expect(await page.getByRole('status').filter({hasText:auth.passwordUpdated}).count()).toBe(1);
    expect(await page.evaluate(()=>((window as Window&{passwordUpdateAnnouncements?:string[]}).passwordUpdateAnnouncements))).toEqual([auth.passwordUpdated]);
    expect(await page.locator('.b-callout[data-tone="green"]').getByRole('status').count()).toBe(0);
    expect(await page.getByText(auth.sessionEndedReturn,{exact:true}).count()).toBe(0);
    await page.screenshot({path:join(evidence,engine+'-'+width+'-sign-in.png'),fullPage:true});
    await signIn(original);
    await page.waitForURL((url:URL)=>url.pathname==='/login'&&url.searchParams.has('error'));
    expect(await feedback.textContent()).toBe('');
    await signIn(engine==='chromium'?next.normalize('NFC'):next);await page.waitForURL(app.url+'/app');
    expect(errors).toEqual([]);
    cells.push({engine,width,lang});
   }finally{await context.close();await browser.close();}
  }
 }finally{
  await app.close();
  await writeFile(join(evidence,'results.json'),JSON.stringify({complete:cells.length===2,cells},null,2));
 }
},180_000);

it('edits contact details and changes passwords from Employee and Lead Profile on desktop and phone',async()=>{
 const root=process.env.NEVORA_MOBILE_ACCESS_EVIDENCE;
 if(!root)throw Error('Select external Employee Profile evidence');
 const evidence=join(root,'employee-profile-self-service');
 await mkdir(evidence,{recursive:true});
 const tools=createRequire(resolve('tools/ci-browser-runtime/package.json'));
 const runtime=tools('playwright'),axe=tools('axe-core');
 const origin=OWNED_COLLAB_ORIGIN;
 const app=await createOwnedNextApp(evidence,{production:true,portalHttpsOrigin:origin,mobileAccessEnabled:true,
  employeeMemosEnabled:true});
 const proxy=await startOwnedTlsProxy({[origin]:app.url}).catch(async error=>{await app.close();throw error;});
 const cells:{engine:string;width:number;lang:string;role:string}[]=[];
 try {
  const executor=app.database.executor;
  await seedOwnedApp(executor);
  const {actors,week}=await seedOwnedScenario(executor,'PROFILECONTACT',0,{mixedRoleSwap:true});
  const sunday=addDays(week,6), night=addDays(week,1), morning=addDays(week,2);
  await executor.query({text:`INSERT INTO schedule_plan_openings
   (workspace_id,id,location_id,week_start,date,start_time,end_time,starts_at,time_zone,capacity,remaining,state,created_by)
   VALUES('workspace-fuel',$1,'loc-1',$2,$3,'22:00','06:00',$4,'America/Puerto_Rico',1,1,'REQUESTS','QAOWNER')`,
   values:['11111111-1111-4111-8111-111111111111',week,night,night+'T22:00:00-04:00']});
  for(const [engine,width,lang,role,id] of [
   ['chromium',1440,'en','EMPLOYEE',actors[1]],['webkit',390,'es','LEAD',actors[0]],
  ] as const){
   const t=profileContactCopy[lang],password=passwordChangeCopy[lang],auth=AUTH_COPY[lang];
   const browser=await runtime[engine].launch({headless:true,proxy:{server:proxy.server}});
   const context=await browser.newContext({viewport:{width,height:900},locale:lang==='es'?'es-PR':'en-US',
    serviceWorkers:'block',reducedMotion:'reduce',ignoreHTTPSErrors:true});
   try {
    const registered=role.toLowerCase()+'-recovery@example.invalid';
    await executor.query({text:'UPDATE employees SET email=$1 WHERE id=$2',values:[registered,id]});
    await context.addCookies([{name:'nv-lang',value:lang,url:origin}]);
    await context.addInitScript({content:axe.source});
    const page=await context.newPage();
    page.setDefaultTimeout(30_000);
    const signIn=async(candidate:string)=>{
     await page.getByLabel(auth.employeeId,{exact:true}).fill(id);
     await page.getByLabel(auth.password,{exact:true}).fill(candidate);
     await page.getByRole('button',{name:password.signIn,exact:true}).click();
    };
    await page.goto(origin+'/login');
    await signIn(TEST_PASSWORD);
    await page.waitForURL(origin+'/app');
    expect((await context.cookies(origin)).find((cookie:{name:string})=>cookie.name===SESSION_COOKIE))
     .toMatchObject({secure:true,httpOnly:true});
    await executor.query({text:"DELETE FROM employee_location_eligibility WHERE employee_id=$1 AND location_id='loc-2'",values:[id]});
    await executor.query({text:"UPDATE locations SET active=false WHERE id='loc-1'",values:[]});
    await page.goto(origin+'/app/profile');
    const visible=(name:string)=>page.getByRole('link',{name,exact:true}).filter({visible:true});
    const profileLink=(target:string)=>page.locator(`a[href="/app/profile/${target}?from=profile"]:visible`);
    // Phone and Email open Edit contact details; there is no separate Edit row.
    const phoneRow=page.locator('a[href="/app/profile/edit?field=phone"]:visible');
    await phoneRow.waitFor();
    await page.locator('a[href="/app/profile/memos"]:visible').waitFor();
    await page.getByText(accountCopy(lang).profile.noLocations,{exact:true}).filter({visible:true}).waitFor();
    await executor.query({text:"UPDATE locations SET active=true WHERE id='loc-1'",values:[]});
    await executor.query({text:"INSERT INTO employee_location_eligibility VALUES($1,'loc-2')",values:[id]});
    if(engine==='webkit'){
     await profileLink('calendar').click();
     await page.waitForURL(origin+'/app/profile/calendar?from=profile');
     const calendar=page.locator('.em-calendar-page .b-screen:visible');
     await calendar.getByRole('button',{name:/Apple Calendar/}).click();
     const calendarCopy=accountCopy(lang);
     const guide=calendar.getByRole('link',{name:calendarCopy.calendar.provider.apple.guide+calendarCopy.common.opensNewTab,exact:true});
     await guide.waitFor();
     expect(await guide.innerText()).toBe(calendarCopy.calendar.provider.apple.guide+calendarCopy.common.opensNewTab);
     expect(await guide.getAttribute('target')).toBe('_blank');
     // Back carries the row's hash so Profile puts focus back on the Calendar row.
     await calendar.locator('a[href="/app/profile#profile-calendar-link"]:visible').click();
     await page.waitForURL(origin+'/app/profile#profile-calendar-link');
    }
    const schedule=origin+'/app/schedule?week='+week+'&day='+sunday;
    await page.goto(schedule);
    const extraShifts=page.getByRole('link',{name:lang==='es'?/^Turnos extra\b/:/^Extra shifts\b/})
      .and(page.locator('a[href^="/app/schedule/shift-requests"]')).filter({visible:true});
    await extraShifts.click();
    await page.waitForURL((url:URL)=>url.pathname==='/app/schedule/shift-requests');
    const overnight=page.locator('#available-shifts li').filter({has:page.locator(`time[datetime="${night}"]`)});
    await overnight.locator(`time[datetime="${morning}"]`).waitFor();
    await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:join(evidence,engine+'-overnight-request.png'),fullPage:true});
    await visible(lang==='es'?'Horario':'Schedule').and(page.locator(`a[href="/app/schedule?week=${week}&day=${sunday}"]`)).click();
    await page.waitForURL(schedule);
    await page.goto(origin+'/app/profile');
    await profileLink('calendar').waitFor();
    await profileLink('device-alerts').waitFor();
    await phoneRow.waitFor();
    await page.screenshot({path:join(evidence,engine+'-profile.png'),fullPage:true});
    await phoneRow.click();
    await page.getByRole('heading',{name:t.edit}).waitFor();
    const save=page.getByRole('button',{name:t.save,exact:true});
    const phone=page.getByLabel(t.phone,{exact:true}),email=page.getByLabel(t.email,{exact:true});
    expect(await save.getAttribute('aria-disabled')).toBe('true');
    await phone.fill('123');
    await visible(t.cancel).click();
    const discard=page.getByRole('alertdialog',{name:momentsCopy(lang).discardTitle});
    await discard.getByRole('button',{name:momentsCopy(lang).discardKeep}).click();
    expect(await phone.inputValue()).toBe('123');
    const contactResponse=(response:{url:()=>string;request:()=>{method:()=>string}})=>
     response.url()===origin+'/api/employee/profile'&&response.request().method()==='POST';
    // A value the form can already tell is wrong is said under its field without a request.
    await save.click();
    await page.locator('#employee-contact-phone-error').filter({hasText:t.invalid_phone}).waitFor();
    await expect.poll(()=>phone.evaluate((element:HTMLElement)=>document.activeElement===element)).toBe(true);
    // Pasted with a direction mark and a non-breaking hyphen, as a contact card gives it.
    await phone.fill('\u200e(787) 555\u20110142');
    await email.fill('name@example..invalid');
    await save.click();
    await page.locator('#employee-contact-email-error').filter({hasText:t.invalid_email}).waitFor();
    await expect.poll(()=>email.evaluate((element:HTMLElement)=>document.activeElement===element)).toBe(true);
    // A new contact email waits for its link (company-access-employee-contact-email.integration.ts covers it); this
    // run saves the phone alone, which applies at once.
    await email.fill(registered);
    for(const sample of [320,390,768,1440]){
     await page.setViewportSize({width:sample,height:900});
     await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
     for(const control of [phone,email,save]){
      const box=await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x+box!.width).toBeLessThanOrEqual(sample+1);
     }
    }
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>{document.documentElement.style.fontSize='';});
    const violations=await page.evaluate(async()=>{
     const result=await (window as unknown as {axe:{run:(selector:string,options:unknown)=>Promise<{violations:{id:string;impact:string}[]}>}}).axe
      .run('#employee-contact-form',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
     return result.violations.map(issue=>issue.id);
    });
    expect(violations).toEqual([]);
    await page.screenshot({path:join(evidence,engine+'-contact.png'),fullPage:true});
    const committed=Promise.withResolvers<void>(), release=Promise.withResolvers<void>();
    await page.route(origin+'/api/employee/profile',async (route:{request():{method():string};continue():Promise<void>;
     fetch():Promise<unknown>;fulfill(options:{response:unknown}):Promise<void>})=>{
     if(route.request().method()!=='POST')return route.continue();
     const response=await route.fetch();
     committed.resolve();
     await release.promise;
     await route.fulfill({response});
    },{times:1});
    const updating=page.waitForResponse(contactResponse);
    try {
     await save.click();
     await Promise.race([committed.promise,updating]);
     // While the save runs, Save says so and keeps focus (aria-disabled); Cancel stays a working link.
     expect(await page.getByRole('button',{name:t.saving,exact:true}).getAttribute('aria-disabled')).toBe('true');
     expect(await visible(t.cancel).count()).toBe(1);
     expect(await discard.count()).toBe(0);
    } finally {release.resolve();}
    const updated=await updating;
    expect(updated.status()).toBe(200);
    const savedTitle=page.getByRole('heading',{name:t.savedTitle,exact:true});
    await savedTitle.waitFor();
    await expect.poll(()=>savedTitle.evaluate((element:HTMLElement)=>document.activeElement===element)).toBe(true);
    await visible(t.done).click();
    await page.waitForURL((url:URL)=>url.pathname==='/app/profile');
    await page.getByText(registered,{exact:true}).filter({visible:true}).first().waitFor();
    await page.getByText(accountCopy(lang).profile.contactEmail,{exact:true}).filter({visible:true}).waitFor();
    await page.screenshot({path:join(evidence,engine+'-profile.png'),fullPage:true});
    const stored=await executor.query({text:'SELECT phone,email,contact_email,role FROM employees WHERE id=$1',values:[id]});
    expect(stored).toEqual([{phone:'787-555-0142',email:registered,contact_email:null,role}]);
    await visible(password.title).click();
    await page.getByRole('heading',{name:password.title,exact:true}).waitFor();
    const next='quiet lanterns beneath snowy mountains';
    await page.getByLabel(password.current,{exact:true}).fill(TEST_PASSWORD);
    await page.getByLabel(password.next,{exact:true}).fill(next);
    await page.getByLabel(password.confirm,{exact:true}).fill(next);
    await page.getByRole('button',{name:password.save,exact:true}).click();
    await page.getByRole('heading',{name:password.changed,exact:true}).waitFor();
    await page.screenshot({path:join(evidence,engine+'-password-confirmed.png'),fullPage:true});
    await visible(password.signIn).click();
    await page.waitForURL((url:URL)=>url.pathname==='/login');
    await signIn(next);
    await page.waitForURL(origin+'/app');
    await page.getByRole('main').waitFor();
    if(engine==='chromium'){
     const ownerContext=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true,serviceWorkers:'block'});
     try {
      const owner=await ownerContext.newPage();
      await owner.goto(origin+'/login');
      await owner.getByLabel(auth.employeeId,{exact:true}).fill('QAOWNER');
      await owner.getByLabel(auth.password,{exact:true}).fill(TEST_PASSWORD);
      await owner.getByRole('button',{name:password.signIn,exact:true}).click();
      await owner.waitForURL(origin+'/app');
      await owner.goto(origin+'/app/profile');
      await owner.locator('a[href="/app/profile/edit?field=phone"]:visible').waitFor();
      await owner.locator('a[href="/app/profile/edit?field=email"]:visible').waitFor();
      await owner.getByRole('link',{name:password.title,exact:true}).filter({visible:true}).waitFor();
      await owner.screenshot({path:join(evidence,'chromium-owner-profile.png'),fullPage:true});
     } finally {await ownerContext.close();}
    }
    cells.push({engine,width,lang,role});
   } finally {
    await context.close();
    await browser.close();
   }
  }
 } finally {
  try {await proxy.close();} finally {await app.close();}
  await writeFile(join(evidence,'results.json'),JSON.stringify({complete:cells.length===2,cells},null,2));
 }
},360_000);
