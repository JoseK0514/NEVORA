import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createDeletionBrowserApp} from './deletion-browser-app';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,seedOwnedScenario,TEST_PASSWORD} from './owned-app-fixture';
import {AUTH_COPY,AUTH_LANG_COOKIE} from '../../lib/auth-copy';
import {POLICY_FACTS,SUPPORT_EMAIL} from '../../lib/legal/policies';
import {measureRenderedContrast} from '../../../scripts/browser-contrast.mjs';

type BrowserRequest={url():string;headers():Record<string,string>;method():string};
type Route={request():BrowserRequest;fetch():Promise<unknown>;abort(code?:string):Promise<void>;continue():Promise<void>;fallback():Promise<void>};

it('shows a receipt during manual fulfillment and revokes only the requesting account sessions and calendar link',async()=>{
 const evidence=process.env.NEVORA_EMPLOYEE_DELETION_EVIDENCE;
 if(!evidence)throw Error('Select explicit external deletion evidence directory');
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence);
 const browser=await runtime.chromium.launch({headless:true}).catch(async(error:unknown)=>{await app.close();throw error;});
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 const origin=new URL(app.url).origin;
 const deletionPath='/app/account/delete';
 try{
  await seedOwnedApp(app.database.executor);
  for(const [index,lang] of (['en','es'] as const).entries()){
   const expectedReceipt=lang==='es'?'Recibimos tu solicitud de eliminación':'Your deletion request was received';
   const {actors:[subject,peer]}=await seedOwnedScenario(app.database.executor,lang==='es'?'DELRECEIPTES':'DELRECEIPTEN',index);
   await q("UPDATE employees SET role='EMPLOYEE' WHERE id=ANY($1)",[[subject,peer]]);
   const feeds=[];
   for(const employee of [subject,peer]){
    const token=randomBytes(32).toString('base64url');
    const digest=createHash('sha256').update(token).digest('hex');
    await q("INSERT INTO calendar_subscriptions(id,workspace_id,employee_id,digest,generation,allowed_location_ids) VALUES(gen_random_uuid(),'workspace-fuel',$1,$2,gen_random_uuid(),ARRAY['loc-1','loc-2'])",[employee,digest]);
    feeds.push(app.url+'/api/calendar/'+token+'/schedule.ics');
   }
   const errors:string[]=[];
   const signIn=async(employee:string)=>{
    const context=await browser.newContext({viewport:{width:390,height:844},locale:lang==='es'?'es-PR':'en-US',serviceWorkers:'block'});
    await context.addCookies([{name:AUTH_LANG_COOKIE,value:lang,url:origin}]);
    await context.route('**/*',async(route:Route)=>{
     const target=new URL(route.request().url());
     if(['http:','https:'].includes(target.protocol)&&target.origin!==origin)await route.abort();
     else await route.continue();
    });
    const page=await context.newPage();
    page.setDefaultNavigationTimeout(90000);
    page.on('pageerror',(error:Error)=>errors.push(error.message));
    await page.goto(app.url+'/login?returnTo='+encodeURIComponent(deletionPath));
    await page.getByLabel(AUTH_COPY[lang].employeeId,{exact:true}).fill(employee);
    await page.getByLabel(AUTH_COPY[lang].password,{exact:true}).fill(TEST_PASSWORD);
    await page.getByRole('button',{name:AUTH_COPY[lang].signIn,exact:true}).click();
    await page.waitForURL(app.url+deletionPath);
    return page;
   };
   const requestPage=await signIn(subject),secondDevice=await signIn(subject),peerPage=await signIn(peer);
   for(const url of feeds){
    const response=await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('BEGIN:VCALENDAR');
   }
   const password=requestPage.locator('#deletion-password'),confirm=requestPage.locator('.em-delete-confirm');
   await password.fill('wrong-fictional-password');
   await requestPage.locator('#deletion-understand').check();
   await confirm.click();
   await expect.poll(()=>requestPage.locator('#deletion-password-error').isVisible()).toBe(true);
   expect(await q('SELECT id FROM account_deletion_requests WHERE employee_id=$1',[subject])).toEqual([]);
   await password.fill(TEST_PASSWORD);
   await confirm.click();
   const receipt=requestPage.locator('#b-deletion-done-title:visible');
   await receipt.waitFor();
   expect(await receipt.innerText()).toBe(expectedReceipt);
   const [saved]=await q<{reference:string;status:string}>('SELECT reference,status FROM account_deletion_requests WHERE employee_id=$1',[subject]);
   expect(saved.status).toBe('received');
   expect(await requestPage.locator('.em-delete .eb-ref__v:visible').innerText()).toBe(saved.reference);
   expect(await q('SELECT employee_id FROM employee_sessions WHERE employee_id=ANY($1)',[[subject,peer]])).toEqual([{employee_id:peer}]);
   const revoked=await fetch(feeds[0]);
   expect(revoked.status).toBe(404);
   expect(await revoked.text()).not.toContain('BEGIN:VCALENDAR');
   expect((await fetch(feeds[1])).status).toBe(200);
   await secondDevice.goto(app.url+deletionPath);
   expect(new URL(secondDevice.url()).pathname).toBe('/login');
   await peerPage.goto(app.url+deletionPath);
   expect(new URL(peerPage.url()).pathname).toBe(deletionPath);

   await q("UPDATE account_deletion_requests SET status='processing' WHERE reference=$1 AND employee_id=$2 AND status='received'",[saved.reference,subject]);
   expect(await receipt.innerText()).toBe(expectedReceipt);
   expect(await requestPage.locator('.em-delete .eb-ref__v:visible').innerText()).toBe(saved.reference);
   await requestPage.screenshot({path:resolve(evidence,'chromium-'+lang+'-receipt-processing.png')});
   expect(errors).toEqual([]);
  }
 }finally{
  try{await browser.close();}finally{await app.close();}
 }
});

// Own account-deletion request on Employee/Lead phones, against the actual Next server and PostgreSQL.
it('requests own account deletion with truthful unknown outcomes and a recoverable reference in three engines',async()=>{
 const evidence=process.env.NEVORA_EMPLOYEE_DELETION_EVIDENCE;if(!evidence)throw Error('Select explicit external deletion evidence directory');
 await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createDeletionBrowserApp(evidence),checks:{engine:string;name:string}[]=[],captures:string[]=[],contrasts:{engine:string;theme:string;width:number;subject:string;ratio:number}[]=[],messages:{engine:string;type:string;text:string;expected:boolean;stage:string}[]=[],media:Record<string,unknown>[]=[];
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 let browser:{close():Promise<void>}|undefined,failed:(()=>Promise<void>)|undefined;
 try{
  await seedOwnedApp(app.database.executor);
  for(const [index,engine] of ['chromium','webkit','firefox'].entries()){
   const f=await seedOwnedScenario(app.database.executor,'DELM'+index,index),[actor,landscapeActor,manager]=f.actors;
   await q("UPDATE employees SET role=$2 WHERE id=$1",[actor,index===1?'LEAD':'EMPLOYEE']);await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[landscapeActor]);
   const activeBrowser=await runtime[engine].launch({headless:true});browser=activeBrowser;
   const context=await activeBrowser.newContext({...app.network,viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   // Light is the default since PR36; this journey's theme checks follow the device, which is the explicit System choice.
   // B2: the theme script now clears this stored choice and fixes Light (Direction B is light only).
   await context.addInitScript(()=>{try{localStorage.setItem('nv-theme','system');}catch{}});
   const page=await context.newPage();
   page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);
   let stage='login',expectedFailure=false;
   const pending=new Map<BrowserRequest,string>();
   page.on('request',(request:BrowserRequest)=>{const path=new URL(request.url()).pathname;if(path.startsWith('/api/')||path.startsWith('/app'))pending.set(request,stage);});
   for(const event of ['requestfinished','requestfailed'])page.on(event,(request:BrowserRequest)=>pending.delete(request));
   const idle=()=>expect.poll(()=>pending.size,{timeout:10000}).toBe(0);
   const record=(name:string)=>checks.push({engine,name});
   page.on('console',(message:{type():string;text():string})=>{if(['error','warning'].includes(message.type()))messages.push({engine,type:message.type(),text:message.text(),expected:expectedFailure,stage});});
   page.on('pageerror',(error:Error)=>messages.push({engine,type:'pageerror',text:error.message,expected:false,stage}));
   await context.route('**/*',async(route:Route)=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(app.url).origin){await route.abort();return;}await route.continue();});
   // Viewport captures only: a full-page capture turns touch emulation off in installed Chromium.
   const shot=async(name:string)=>{const file=engine+'-'+name+'.png';await page.screenshot({path:evidence+'/'+file,style:'nextjs-portal {visibility:hidden;}',caret:'initial'});captures.push(file);};
   failed=async()=>{await shot('failure');await writeFile(evidence+'/'+engine+'-failure.html',await page.locator('body').innerHTML());await writeFile(evidence+'/'+engine+'-pending.json',JSON.stringify([...pending.values()],null,2));};
   // B2: Direction B is light only (review B1, NV-067, src/lib/theme.ts): a dark device keeps data-theme="light", so the dark captures prove the page stays light.
   const dark=async(name:string)=>{await page.emulateMedia({colorScheme:'dark'});await expect.poll(()=>page.locator('html').getAttribute('data-theme')).toBe('light');await shot(name+'-dark');await page.emulateMedia({colorScheme:'light'});await expect.poll(()=>page.locator('html').getAttribute('data-theme')).toBe('light');};
   const forwardKey=engine==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab';
   const focused=(locator:{evaluate(fn:(el:HTMLElement)=>boolean):Promise<boolean>})=>locator.evaluate((el:HTMLElement)=>document.activeElement===el);
   // Board E-DeleteAccount (Release 1): Employees and Leads get one corporate page on every width; its state is on the page's stack.
   // B2 (Phase 4): the phone screen (EmployeeDeleteB) draws the receipt and the ended outcomes itself and the form's stack,
   // which still carries data-deletion-state, is then hidden; the state is read from the stack and the visible B2 title.
   const state=async(kind:string)=>{await page.locator(`.em-delete [data-deletion-state="${kind}"]`).waitFor({state:'attached'});
    await page.locator(['received','duplicate'].includes(kind)?'.em-delete #b-deletion-done-title':['signed_out','changed'].includes(kind)?'.em-delete #b-deletion-ended-title':`.em-delete [data-deletion-state="${kind}"]`).waitFor();};
   const own=()=>q<{reference:string;status:string}>("SELECT reference,status FROM account_deletion_requests WHERE employee_id=$1",[actor]);
   const sessions=async(id:string)=>(await q<{n:number}>('SELECT count(*)::int n FROM employee_sessions WHERE employee_id=$1',[id]))[0].n;
   const login=async(target:typeof page,id:string)=>{const copy=AUTH_COPY.en;await target.getByLabel(copy.employeeId,{exact:true}).fill(id);await target.getByLabel(copy.password,{exact:true}).fill(TEST_PASSWORD);await target.getByRole('button',{name:copy.signIn,exact:true}).click();await target.waitForURL(app.url+'/app');};
   const matrix=async(name:string,subjects:[string,string][])=>{
    for(const theme of ['light','dark'])for(const width of [320,390,430]){
     await page.emulateMedia({colorScheme:theme as 'light'|'dark'});await page.setViewportSize({width,height:844});/* B2: light only; under a dark device the page stays light and every check below still runs. */await expect.poll(()=>page.locator('html').getAttribute('data-theme')).toBe('light');
     expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
     // B2: the kept form enters with a short fade (eb-keep-fade under reduced motion); paint is measured once finite animations finish.
     await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined))));
     for(const [subject,selector] of subjects){const measured=await page.locator(selector).first().evaluate(measureRenderedContrast);contrasts.push({engine,theme,width,subject,ratio:measured.ratio});expect(measured.ratio,subject).toBeGreaterThanOrEqual(4.5);}
     const small=await page.locator('.em-delete :is(a,button,summary,label.em-delete-check,input:not([type=hidden]):not([type=checkbox]))').evaluateAll((els:HTMLElement[])=>els.filter(el=>el.checkVisibility({visibilityProperty:true,opacityProperty:true})&&!el.closest('p')&&el.getBoundingClientRect().height<43.5).map(el=>el.outerHTML.slice(0,80)));expect(small).toEqual([]);
     // B2: the pushed-page title is the Direction B hero's display token (--b-fs-display, 30px), not the corp kit's 17px nav title; the first visible title is measured.
     expect(await page.locator('.em-delete h1:visible').first().evaluate((el:HTMLElement)=>getComputedStyle(el).fontSize)).toBe('30px');
     /* B2: the screen's cards are .b-card (the corp .c-card copies are hidden on a phone); their notices and rows are measured too. */const inset=await page.locator('.em-delete :is(.c-card,.b-card)').evaluateAll((cards:HTMLElement[])=>cards.flatMap(card=>{const box=card.getBoundingClientRect();return [...card.querySelectorAll<HTMLElement>('svg,strong,p,h2,h3,.c-row__title,.em-delete-detail,.b-notice__t,.b-notice__s,.b-row__tt')].filter(el=>{/* B2: a padded paragraph (eb-pad) spans its card; its text starts inside the padding, so the content box is measured. */const r=el.getBoundingClientRect(),cs=getComputedStyle(el),left=r.left+parseFloat(cs.paddingLeft),right=r.right-parseFloat(cs.paddingRight);return r.width>0&&(left<box.left+15.5||right>box.right-15.5);}).map(el=>el.textContent||el.tagName);}));expect(inset).toEqual([]);
     await page.evaluate(()=>scrollTo(0,0));await shot(name+'-'+theme+'-'+width+'-top');await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await shot(name+'-'+theme+'-'+width);
    }
    await page.setViewportSize({width:320,height:844});await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    /* The page's last action, centred as a person scrolling would (a fixed tab bar can cover an in-view control). *//* B2: the hidden corp receipt keeps its own Done, so the last visible action is taken. */const last=page.locator('.em-delete :is(.em-delete-confirm,form:not(.em-delete-form) button,.c-card a.c-btn,.b-card a.b-btn):visible').last();await last.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));
    expect(await last.evaluate((el:HTMLElement)=>{const nav=document.querySelector<HTMLElement>('.mobile-nav');const limit=nav&&getComputedStyle(nav).display!=='none'?nav.getBoundingClientRect().top:innerHeight;return el.getBoundingClientRect().bottom<=limit+1;})).toBe(true);
    expect(await page.locator('.em-delete-link').evaluateAll((els:HTMLElement[])=>els.filter(el=>getComputedStyle(el).hyphens!=='none').length)).toBe(0);
    await shot(name+'-text200');await page.evaluate(()=>{document.documentElement.style.fontSize='';});await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'light'});
   };

   await page.goto(app.url+'/login');await login(page,actor);await idle();
   stage='open-from-profile';/* An Employee reaches More from the header avatar (corporate shell); a Lead from its More tab. */await page.locator('a[href="/app/more"]:visible').first().click();await page.waitForURL(app.url+'/app/more');await page.locator('a[href="/app/profile"]:visible').first().click();await page.waitForURL(app.url+'/app/profile');
   // The own ID is visible only after the Profile controller hydrates.
   await page.locator('#b-profile-personal').getByText(actor,{exact:true}).waitFor();
   const deletionLink=page.locator('a#b-profile-account-deletion:visible');
   await deletionLink.evaluate((element:HTMLElement)=>element.scrollIntoView({block:'center',behavior:'instant'}));
   await expect.poll(()=>deletionLink.evaluate((element:HTMLElement)=>{
    const {x,y,width,height}=element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x+width/2,y+height/2));
   })).toBe(true);
   await deletionLink.click();await page.waitForURL(app.url+'/app/account/delete');await state('idle');await idle();
   const body=await page.locator('.em-delete').innerText();
   for(const text of ['What we delete','keeps','What may be kept','Enter your password to confirm','with your password or a passkey','This can’t be undone.',POLICY_FACTS.DELETION_COMPLETION_PERIOD!])expect(body).toContain(text);
   expect(await page.locator('.em-delete input[name="account"]').inputValue()).toBe(actor);
   expect(body.indexOf('What we delete')).toBeLessThan(body.indexOf('Enter your password to confirm'));
   /* The retention disclosure moved to the What may be kept page (board); its schedule is there. */await page.getByRole('link',{name:'What may be kept',exact:true}).click();await page.waitForURL(app.url+'/app/profile/account-deletion?from=deletion');/* B2: the policy page is the Direction B screen; its later sections are rows in #b-doc-sections. */const kept=page.locator('#b-doc-sections details.eb-doc__sec').filter({has:page.locator('summary',{hasText:'What may be kept'})});await kept.locator('summary').click();expect(await kept.innerText()).toContain(POLICY_FACTS.RETENTION_SCHEDULE!.slice(0,60));await page.goBack();await page.waitForURL(app.url+'/app/account/delete');await state('idle');
   record('Profile row opens the deletion review: own account, actual consequences, retention disclosure, password last');
   /* B2: consequences are the screen's notices, back is the hero's link, and "This can’t be undone." sits in the form's Confirm it’s you group. */await matrix('review',[['title','.em-delete h1:visible'],['consequence','#b-deletion-effects .b-notice__s'],['confirm','.em-delete-confirm'],['back','.em-delete .b-back'],['label','.em-delete .c-field__label'],['undone','.em-delete-form .eb-delete-go > .c-note']]);
   record('Review light/dark at 320/390/430, sampled contrast, 44px targets, token type, 200% text with actions above navigation');

   /* Board: Keep my account is the page's ‹ Profile back link. */stage='keep-account';/* B2: the hero's ‹ Profile link. */await page.locator('.em-delete .b-back').click();await page.waitForURL(app.url+'/app/profile#profile-account-deletion');
   await expect.poll(()=>focused(page.locator('a#b-profile-account-deletion'))).toBe(true);
   await page.locator('a#b-profile-account-deletion').click();await page.waitForURL(app.url+'/app/account/delete');await state('idle');
   record('Back to Profile (Keep my account) returns with focus on the exact Delete row');

   stage='validation';await page.locator('.em-delete-confirm').click();
   await page.locator('#deletion-password-error').waitFor();await expect.poll(()=>focused(page.locator('#deletion-password'))).toBe(true);
   expect(await page.locator('#deletion-password').getAttribute('aria-describedby')).toBe('deletion-password-help deletion-password-error');
   const semanticRed=(selector:string)=>page.locator(selector).evaluate((el:HTMLElement)=>{const probe=document.createElement('span');/* B2: the form's errors use the Direction B red token. */probe.style.color='var(--b-red)';el.parentElement!.append(probe);const red=getComputedStyle(probe).color;probe.remove();return getComputedStyle(el).color===red;});
   expect(await semanticRed('#deletion-password-error')).toBe(true);
   await page.locator('#deletion-password').fill('fictional-wrong-password');await page.keyboard.press('Enter');
   await page.locator('#deletion-understand-error').waitFor();await expect.poll(()=>focused(page.locator('#deletion-understand'))).toBe(true);
   expect(await semanticRed('#deletion-understand-error')).toBe(true);expect(await page.locator('#deletion-password').getAttribute('value')).toBeNull();
   expect(await own()).toEqual([]);await shot('validation');await dark('validation');
   await page.locator('#deletion-password').focus();await page.keyboard.press(forwardKey);
   const eye=page.getByRole('button',{name:'Show password',exact:true});expect(await focused(eye)).toBe(true);expect(await eye.getAttribute('aria-pressed')).toBe('false');await page.keyboard.press('Space');
   expect(await page.locator('#deletion-password').getAttribute('type')).toBe('text');expect(await focused(eye)).toBe(true);expect(await eye.getAttribute('aria-pressed')).toBe('true');await page.keyboard.press('Space');
   expect(await page.locator('#deletion-password').getAttribute('type')).toBe('password');
   await page.keyboard.press(forwardKey);expect(await focused(page.locator('#deletion-understand'))).toBe(true);await page.keyboard.press('Space');expect(await page.locator('#deletion-understand').isChecked()).toBe(true);
   record('Field-linked validation focuses the first problem; native '+forwardKey+' reaches show/hide and the confirmation checkbox');

   stage='resize-owner';await page.setViewportSize({width:1440,height:1000});await page.locator('.em-delete:visible #deletion-password').waitFor();
   expect(await page.locator('.q-deletion').count()).toBe(0);expect(await page.locator('.em-delete h1:visible').first().innerText()).toBe('Delete account');expect(await page.locator('#deletion-password').inputValue()).toBe('fictional-wrong-password');
   await page.setViewportSize({width:390,height:844});await state('idle');expect(await page.locator('#deletion-password').inputValue()).toBe('fictional-wrong-password');expect(await page.locator('#deletion-understand').isChecked()).toBe(true);
   record('Desktop shows the same kit page; one owner keeps the typed password and confirmation across resize');

   stage='wrong-password';await page.locator('.em-delete-confirm').click();await state('wrong_password');await shot('wrong-password');
   await expect.poll(()=>focused(page.locator('#deletion-password'))).toBe(true);expect(await page.locator('#deletion-password-error').innerText()).toBe('That password isn’t right. Try again.');expect(await page.locator('#deletion-password').inputValue()).toBe('');
   await page.setViewportSize({width:1024,height:900});
   const originalTextSize=await page.evaluate(()=>document.documentElement.style.fontSize);
   try {
    await page.evaluate(()=>{document.documentElement.style.fontSize='32px';});
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));});
    const errorLayout=await page.locator('#deletion-password-error').evaluate((error:HTMLElement)=>{
     const card=error.closest('.eb-confirm')!.getBoundingClientRect();
     const range=document.createRange();range.selectNodeContents(error);
     const password=document.querySelector<HTMLInputElement>('#deletion-password')!;
     const style=getComputedStyle(password);
     const focusBottom=password.getBoundingClientRect().bottom+parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset);
     const lines=Array.from(range.getClientRects(),rect=>({top:rect.top,left:rect.left,right:rect.right}));
     const consent=document.querySelector('.em-delete-check > span')!;
     const consentRange=document.createRange();consentRange.selectNodeContents(consent);
     const consentBounds=consent.getBoundingClientRect();
     const consentFits=[...consentRange.getClientRects()].every(rect=>rect.left>=consentBounds.left-1 && rect.right<=consentBounds.right+1);
     return {lines,focusBottom,consentFits,cardLeft:card.left,cardRight:card.right,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
    });
    await writeFile(resolve(evidence,engine+'-password-error-layout.json'),JSON.stringify(errorLayout));
    expect(errorLayout.lines.length).toBeGreaterThan(0);
    expect(errorLayout.lines[0].top).toBeGreaterThanOrEqual(errorLayout.focusBottom);
    for(const line of errorLayout.lines){
     expect(line.left).toBeGreaterThanOrEqual(errorLayout.cardLeft-1);
     expect(line.right).toBeLessThanOrEqual(errorLayout.cardRight+1);
    }
    expect(errorLayout.consentFits).toBe(true);
    expect(errorLayout.documentWidth).toBeLessThanOrEqual(errorLayout.viewport);
   } finally {
    await page.evaluate((value:string)=>{document.documentElement.style.fontSize=value;},originalTextSize);
    await page.setViewportSize({width:390,height:844});
   }
   expect(await own()).toEqual([]);expect(await sessions(actor)).toBe(1);await idle();
   record('Wrong password: field error, focus returns to the password, nothing saved, still signed in');

   stage='database-rejected';expectedFailure=true;
   await q(`CREATE OR REPLACE FUNCTION fictional_reject_deletion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fictional rejection' USING ERRCODE='P0001'; END $$`);
   await q('CREATE TRIGGER fictional_reject_deletion BEFORE INSERT ON account_deletion_requests FOR EACH ROW EXECUTE FUNCTION fictional_reject_deletion()');
   await page.locator('#deletion-password').fill(TEST_PASSWORD);await page.locator('.em-delete-confirm').click();await state('failed');
   await expect.poll(()=>focused(page.locator('.em-delete-outcome.c-callout--red'))).toBe(true);expect(await page.locator('.em-delete-outcome').innerText()).toContain('Nothing was saved and you’re still signed in.');
   expect(await own()).toEqual([]);expect(await sessions(actor)).toBe(1);expect(await page.locator('.em-delete-outcome #deletion-outcome-title').innerText()).toBe('Your request wasn’t sent');await shot('failed');await dark('failed');await idle();
   await q('DROP TRIGGER fictional_reject_deletion ON account_deletion_requests');expectedFailure=false;
   record('A database-rejected request says nothing was saved only because PostgreSQL rolled it back; the session stays');

   stage='lost-reply';expectedFailure=true;let delivered=false,held=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
   await page.route('**/app/account/delete',async(route:Route)=>{if(route.request().method()==='POST'&&route.request().headers()['next-action']){held=true;await gate;await route.fetch();delivered=true;await route.abort('connectionreset');return;}await route.fallback();});
   // React reset the field after the rejected reply; retrying is a deliberate re-entry.
   expect(await page.locator('#deletion-password').inputValue()).toBe('');await page.locator('#deletion-password').fill(TEST_PASSWORD);
   await page.locator('.em-delete-confirm').click();await expect.poll(()=>held).toBe(true);
   expect(await page.locator('.em-delete-form').getAttribute('aria-busy')).toBe('true');expect(await page.locator('.em-delete-confirm').innerText()).toBe('Sending request…');expect(await page.locator('.em-delete-confirm').isDisabled()).toBe(true);expect(await own()).toEqual([]);await shot('pending');
   release();await state('uncertain');expect(delivered).toBe(true);
   const [saved]=await own();expect(saved).toMatchObject({status:'received'});expect(await sessions(actor)).toBe(0);
   const unknown=await page.locator('.em-delete-outcome').innerText();expect(await page.locator('.em-delete-outcome.c-callout--red').count()).toBe(0);expect(unknown).toContain('We don’t know yet if your request was saved');expect(unknown).toContain('this sends your deletion request now');expect(unknown).not.toContain('Nothing was saved');expect(unknown).not.toContain(saved.reference);
   await expect.poll(()=>focused(page.locator('.em-delete-outcome'))).toBe(true);expect(page.url()).toBe(app.url+'/app/account/delete');
   await shot('uncertain');await dark('uncertain');await page.unroute('**/app/account/delete');await idle();expectedFailure=false;
   record('A reply lost after COMMIT shows an unconfirmed outcome on the same page: no false failure, no invented reference');

   stage='recover';expect(await page.locator('#deletion-password').inputValue()).toBe('');await page.locator('#deletion-password').fill(TEST_PASSWORD);await page.getByRole('button',{name:'Check my request',exact:true}).click();await state('received');
   /* B2: the receipt card on screen is the Direction B one. */await expect.poll(()=>focused(page.locator('.em-delete .b-card[aria-labelledby="b-deletion-done-title"]'))).toBe(true);
   expect(await page.locator('.em-delete .eb-ref__v').innerText()).toBe(saved.reference);expect((await own()).length).toBe(1);
   const receipt=await page.locator('.em-delete').innerText();
   for(const text of ['Your deletion request was received','Changed your mind? Contact support before the request is processed.','Received','You’re signed out everywhere','we’ll email you when it’s done','We’ll never ask for your password'])expect(receipt).toContain(text);
   expect(await page.locator('.em-delete :is(.c-nav__back,.b-back)').count()).toBe(0);expect(await page.locator('#deletion-password').count()).toBe(0);expect(await page.locator('.em-delete h1:visible').first().innerText()).toBe('Deletion requested');
   expect(await page.locator('.mobile-nav').evaluate((el:HTMLElement)=>getComputedStyle(el).display)).toBe('none');
   /* B2: the hidden corp receipt keeps its own copy of the link; the visible one is counted. */expect(await page.locator(`a[href="mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Account deletion '+saved.reference)}"]:visible`).count()).toBe(1);
   if(engine==='chromium')await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:app.url});
   await page.getByRole('button',{name:'Copy reference',exact:true}).click();await expect.poll(()=>page.locator('.em-delete .eb-copied').innerText()).toMatch(/^(Reference copied\.|Couldn’t copy\. Write the reference down instead\.)$/);
   if(engine==='chromium')expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(saved.reference);
   record('Check my request recovers the committed reference with a counted password check after every session ended');
   /* B2: the receipt's status, reference, time, next steps and Done are the Direction B screen's. */await matrix('receipt',[['title','.em-delete h1:visible'],['status','#b-deletion-done-title'],['reference','.em-delete .eb-ref__v'],['time','.em-delete .eb-ref .b-row__s'],['next','#b-deletion-next .b-notice__s'],['done','.em-delete .b-screen form button']]);
   record('Receipt light/dark at 320/390/430, contrast, targets, 200% text with Done above navigation');

   stage='done';await page.getByRole('button',{name:'Done',exact:true}).click();await page.waitForURL(app.url+'/login');await idle();
   expect((await context.cookies()).some((cookie:{name:string})=>cookie.name==='fuel_session')).toBe(false);
   await page.getByLabel(AUTH_COPY.en.employeeId,{exact:true}).fill(actor);await page.getByLabel(AUTH_COPY.en.password,{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:AUTH_COPY.en.signIn,exact:true}).click();await page.waitForURL(/\/login\?error=deleting/);
   /* Phase 9: the note's title is the message's first sentence and its body the rest, word for word. */expect((await page.locator('#login-error').innerText()).trim().replace(/\s*\n+\s*/,'. ')).toBe(AUTH_COPY.en.loginDeleting);expect(await sessions(actor)).toBe(0);await shot('signin-refused');
   record('Done removes the dead cookie; the right password still cannot sign in while the request is open');

   stage='coarse-landscape';
   const touch=engine!=='firefox';const landscape=await activeBrowser.newContext({...app.network,viewport:{width:844,height:390},hasTouch:touch,...(engine==='chromium'?{isMobile:true}:{}),reducedMotion:'reduce',serviceWorkers:'block'});
   try{
    const other=await landscape.newPage();await other.goto(app.url+'/login');await login(other,landscapeActor);await other.goto(app.url+'/app/account/delete');
    const metrics=await other.evaluate(()=>({coarse:matchMedia('(pointer: coarse)').matches,landscape:matchMedia('(orientation: landscape)').matches,touchPoints:navigator.maxTouchPoints,width:innerWidth,height:innerHeight}));
    media.push({engine,...metrics});
    if(metrics.coarse){
     await other.locator('.em-delete [data-deletion-state="idle"]').waitFor();expect(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
     const small=await other.locator('.em-delete :is(a,button,summary,label.em-delete-check)').evaluateAll((els:HTMLElement[])=>els.filter(el=>el.checkVisibility()&&!el.closest('p')&&el.getBoundingClientRect().height<43.5).length);expect(small).toBe(0);
     const confirm=other.locator('.em-delete-confirm');await confirm.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));/* B2: a phone held sideways gets the tablet layout (rail, no tab bar): .mobile-nav stays in the DOM with display:none, so its empty box is not the limit; as in the matrix, the viewport is. */expect(await confirm.evaluate((el:HTMLElement)=>{const nav=document.querySelector<HTMLElement>('.mobile-nav');const limit=nav&&getComputedStyle(nav).display!=='none'?nav.getBoundingClientRect().top:innerHeight;return el.getBoundingClientRect().bottom<=limit+1;})).toBe(true);
     const file=engine+'-landscape-coarse.png';await other.screenshot({path:evidence+'/'+file,style:'nextjs-portal {visibility:hidden;}'});captures.push(file);
     record('Genuine coarse landscape ('+metrics.touchPoints+' touch points): deletion review, targets, no overflow, actions above navigation');
     await q('DELETE FROM employee_sessions WHERE employee_id=$1',[landscapeActor]);
     await other.locator('#deletion-password').fill(TEST_PASSWORD);await other.locator('#deletion-understand').check();await other.locator('.em-delete-confirm').click();
     /* B2: the ended outcome is the Direction B screen's; the stack keeps the state. */await other.locator('.em-delete [data-deletion-state="signed_out"]').waitFor({state:'attached'});await other.locator('.em-delete #b-deletion-ended-title').waitFor();expect(await other.locator('.em-delete').innerText()).toContain('nothing was deleted');expect(await other.locator('a[href="/login"]').count()).toBeGreaterThan(0);
     const ended=engine+'-landscape-signed-out.png';await other.screenshot({path:evidence+'/'+ended,style:'nextjs-portal {visibility:hidden;}'});captures.push(ended);
     record('A session that ended elsewhere: the password check finds no request and says nothing was deleted, with Sign in');
    }else{
     // Without a coarse pointer the 844px landscape is desktop by definition; Employees get the same kit page there (board E-DeleteAccount).
     await other.locator('.em-delete:visible [data-deletion-state="idle"]').waitFor();expect(await other.locator('.q-deletion').count()).toBe(0);
     record('No coarse pointer in this engine: 844px landscape shows the same kit deletion page (recorded, not claimed as mobile)');
    }
    expect(await q("SELECT count(*)::int n FROM account_deletion_requests WHERE employee_id=$1",[landscapeActor])).toEqual([{n:0}]);
   }finally{await landscape.close();}

   if(engine==='chromium'){
    stage='role-separation';await q("UPDATE employees SET role='MANAGER' WHERE id=$1",[manager]);
    const managerContext=await activeBrowser.newContext({...app.network,viewport:{width:390,height:844},serviceWorkers:'block'});
    try{
     const m=await managerContext.newPage();
     await m.goto(app.url+'/login');await login(m,manager);await m.goto(app.url+'/app/account/delete');
     const screen=m.locator('.em-delete--team');
     await screen.waitFor();
     expect(await screen.locator('h1:visible').first().innerText()).toBe('Delete account');
     await screen.locator('#deletion-password:visible').waitFor();
     expect(await screen.locator('a[href="/app/profile#profile-privacy"]:visible').count()).toBeGreaterThan(0);
     expect(await screen.locator('a[href="/app/employees"], #last-owner-title').count()).toBe(0);
     expect(await m.locator('#employee-mobile').count()).toBe(0);
     const file=engine+'-manager-390.png';await m.screenshot({path:evidence+'/'+file,style:'nextjs-portal {visibility:hidden;}'});captures.push(file);
    }
    finally{await managerContext.close();}
    record('Manager at phone width uses the Direction B management screen and its own Profile return without employee navigation or Owner recovery');
   }
   await idle();await context.close();await browser!.close();browser=undefined;failed=undefined;
  }
  expect(messages.filter(m=>m.type==='pageerror')).toEqual([]);expect(messages.filter(m=>m.type==='error'&&!m.expected)).toEqual([]);
 }catch(error){await failed?.();throw error;}
 finally{await writeFile(evidence+'/results.json',JSON.stringify({checks,captures,contrasts,media,messages,limits:['Controlled loopback browsers and fictional accounts. Deletion acceptance is the recorded request; later erasure follows docs/compliance/account-deletion-runbook.md and is not exercised. Root 200% text is not OS Dynamic Type. Physical devices, screen readers, hosted transport and release remain separate.']},null,2));await browser?.close();await app.close();}
},900000);
