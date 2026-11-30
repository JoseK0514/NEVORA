import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import sharp from 'sharp';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,seedOwnedScenario,TEST_PASSWORD} from './owned-app-fixture';
import {AUTH_COPY} from '../../lib/auth-copy';
import {newRun,saveSettings} from '../../lib/payroll/service';
import {saveWorkspacePresentation} from '../../lib/workspace-presentation/service';
import {fixtureProof} from './shift-change-api';
import {measureRenderedContrast} from '../../../scripts/browser-contrast.mjs';

type BrowserRequest={url():string;method():string};
type Route={request():BrowserRequest;abort():Promise<void>;continue():Promise<void>};
// Own published Pay statements and protected PDFs on Employee/Lead phones, against the actual Next server and PostgreSQL.
const engines = ['chromium', 'webkit', 'firefox'] as const;
it.each(engines)('%s shows own published statements, linked corrections and protected PDFs with truthful recovery',async(engine)=>{
 const baseDirectory=process.env.NEVORA_EMPLOYEE_PAY_EVIDENCE;if(!baseDirectory)throw Error('Select explicit external pay evidence directory');
 const evidence=resolve(baseDirectory,engine);
 await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence,{payrollEnabled:true}),checks:{engine:string;name:string}[]=[],captures:string[]=[],contrasts:{engine:string;theme:string;width:number;subject:string;ratio:number}[]=[],messages:{engine:string;type:string;text:string;expected:boolean;stage:string}[]=[],media:Record<string,unknown>[]=[];
 const q=<T=Record<string,unknown>>(text:string,values:unknown[]=[])=>app.database.executor.query<T>({text,values});
 let presentation=0;
 const modules=async(disabled:('payStatements')[])=>{
  const result=await saveWorkspacePresentation(await fixtureProof(app.database.executor,'QAOWNER'), {
   expectedRevision:presentation,operationId:randomUUID(),section:'modules',disabled,payToolsEnabled:!disabled.includes('payStatements'),
  },app.database.executor);
  presentation=result.revision;
 };
 // Fictional published statements, shaped exactly like the publication rows the payroll worker writes: one
 // company run per period (or one correction of it), with one document per person.
 type Period={startDate:string;endDate:string};
 const run=async(period:Period,payday:string,correctionOf:string|null=null)=>{const id=randomUUID();
  await q("INSERT INTO payroll_runs(workspace_id,id,start_date,end_date,correction_of) VALUES('workspace-fuel',$1,$2,$3,$4)",[id,period.startDate,period.endDate,correctionOf]);
  await q("INSERT INTO payroll_run_revisions(workspace_id,run_id,revision,payload) VALUES('workspace-fuel',$1,1,$2::jsonb)",[id,JSON.stringify({...newRun(id,period,payday,correctionOf),status:'APPROVED'})]);
  await q("INSERT INTO payroll_publications(workspace_id,run_id) VALUES('workspace-fuel',$1)",[id]);return {id,period,payday};};
 const statement=async(owner:{id:string;period:Period;payday:string},employee:string,label:string,mismatched=false)=>{
  const id=randomUUID(),doc=await PDFDocument.create();doc.addPage().drawText('Fictional statement '+label);
  const bytes=Buffer.from(await doc.save()),digest=createHash('sha256').update(mismatched?Buffer.concat([bytes,Buffer.from('x')]):bytes).digest('hex');
  await q("INSERT INTO payroll_documents(workspace_id,id,run_id,employee_id,kind,filename,sha256,content,payload) VALUES('workspace-fuel',$1,$2,$3,'EMPLOYEE_STATEMENT',$4,$5,$6,$7::jsonb)",[id,owner.id,employee,`statement-${label}.pdf`,digest,bytes,JSON.stringify({period:owner.period,payday:owner.payday,coverage:{complete:true,locationIds:['loc-1']}})]);
  return {runId:owner.id,id,bytes};
 };
 let browser:{close():Promise<void>}|undefined,failed:(()=>Promise<void>)|undefined;
 try{
  await seedOwnedApp(app.database.executor);
  await modules([]);
  // The payroll service checks its flag in this test process too; restore it right after the one setup call.
  const flag=process.env.NEVORA_PAYROLL_ENABLED;process.env.NEVORA_PAYROLL_ENABLED='true';
  try{await saveSettings(await fixtureProof(app.database.executor,'QAOWNER'),{action:'SAVE_SETTINGS',operationId:randomUUID(),expectedRevision:0,effectiveFrom:'2026-01-01',reason:'Fictional pay schedule',
   preferences:{companyName:'Northside QA Workforce',language:'en',currency:'USD',schedule:{frequency:'WEEKLY',anchorDate:'2026-09-21',paydayOffsetDays:2},rules:[],automation:{prepare:false,publish:false,reminders:false,reminderLeadDays:[1]},bankProfile:'NEUTRAL_UNVERIFIED'}} as Parameters<typeof saveSettings>[1],app.database.executor);}
  finally{if(flag===undefined)delete process.env.NEVORA_PAYROLL_ENABLED;else process.env.NEVORA_PAYROLL_ENABLED=flag;}
  const index=engines.indexOf(engine);
  {
   const f=await seedOwnedScenario(app.database.executor,'PAYM'+index,index),[actor,emptyActor,manager]=f.actors;
   await q("UPDATE employees SET role=$2 WHERE id=$1",[actor,index===1?'LEAD':'EMPLOYEE']);await q("UPDATE employees SET role='EMPLOYEE' WHERE id=$1",[emptyActor]);
   const year=2040+index,first=await run({startDate:`${year}-01-01`,endDate:`${year}-01-14`},`${year}-01-19`),second=await run({startDate:`${year}-01-15`,endDate:`${year}-01-28`},`${year}-02-02`);
   const fixed=await run(second.period,second.payday,second.id),december=await run({startDate:`${year-1}-12-01`,endDate:`${year-1}-12-14`},`${year-1}-12-19`);
   const old=await statement(first,actor,`old-${engine}`),original=await statement(second,actor,`original-${engine}`),correction=await statement(fixed,actor,`correction-${engine}`);
   // A coworker's statement in the very same run: it must never be named or opened by this person.
   const peer=await statement(second,manager,`peer-${engine}`),tampered=await statement(december,actor,`tampered-${engine}`,true);
   void old;
   // The ledger is immutable, so a stored digest that doesn't match the bytes models storage corruption.
   const activeBrowser=await runtime[engine].launch({headless:true});browser=activeBrowser;
   const context=await activeBrowser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
   // Direction B clears legacy device-theme choices and stays light under either system preference.
   await context.addInitScript(()=>{try{localStorage.setItem('nv-theme','system');}catch{}});
   const page=await context.newPage();
   page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);
   let stage='login',expectedFailure=false;
   page.on('console',(message:{type():string;text():string})=>{if(['error','warning'].includes(message.type()))messages.push({engine,type:message.type(),text:message.text(),expected:expectedFailure,stage});});
   page.on('pageerror',(error:Error)=>messages.push({engine,type:'pageerror',text:error.message,expected:false,stage}));
   await context.route('**/*',async(route:Route)=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(app.url).origin){await route.abort();return;}await route.continue();});
   const record=(name:string)=>checks.push({engine,name});
   const shot=async(name:string)=>{const file=engine+'-'+name+'.png';await page.screenshot({path:evidence+'/'+file,style:'nextjs-portal {visibility:hidden;}',caret:'initial'});captures.push(file);};
   failed=async()=>{await shot('failure');await writeFile(evidence+'/'+engine+'-failure.html',await page.locator('body').innerHTML());};
   const forwardKey=engine==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab';
   const focused=(selector:string)=>page.locator(selector).evaluate((el:HTMLElement)=>document.activeElement===el);
   // Employee and Lead use the same responsive Pay page. WebKit signs in as Lead.
   const state=(kind:string)=>page.locator(`.c-pay[data-pay-state="${kind}"] .b-screen:visible`).waitFor();
   const login=async(target:typeof page,id:string)=>{await target.getByLabel(AUTH_COPY.en.employeeId,{exact:true}).fill(id);await target.getByLabel(AUTH_COPY.en.password,{exact:true}).fill(TEST_PASSWORD);await target.getByRole('button',{name:AUTH_COPY.en.signIn,exact:true}).click();await target.waitForURL(app.url+'/app');};
   const paycheck=(id:string)=>app.url+'/app/my-pay?paycheck='+id;
   await page.goto(app.url+'/login');await login(page,actor);
   stage='open-from-more';/* An Employee reaches More from the header avatar (corporate shell); a Lead from its More tab. */await page.locator('a[href="/app/more"]:visible').first().click();await page.waitForURL(app.url+'/app/more');
   await page.locator('a[href="/app/my-pay"]:visible').first().click();await page.waitForURL(app.url+'/app/my-pay');await state('ready');
   // Month and day are joined by a no-break space on screen (PAY-UI-7); compare words, not spacing.
   const screen=page.locator('.c-pay > .b-screen:visible');
   const body=(await screen.innerText()).replace(/ /g,' ');
   expect(body).toContain('Last pay statement');expect(body).toContain('Corrected');expect(body).toContain('Replaced by');expect(body).not.toMatch(/\$|deposit|net pay/i);
   expect(body).toContain('Your employer pays you. NEVORA shows your pay statement.');
   expect(body).toContain('Downloaded files may contain personal pay information.');
   expect((await screen.locator('.ep-next__k').innerText()).replace(/ /g,' ')).toMatch(/^Scheduled payday · (Today|Tomorrow|In \d+ days)$/i);
   expect((await screen.locator('.ep-next__v').innerText()).replace(/ /g,' ')).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}$/);
   expect(await screen.locator('.ep-next .b-chip').count()).toBe(0);
   const latest=screen.locator('#b-pay-last a[href*="paycheck="]');
   const earlier=screen.locator('#b-pay-recent a[href*="paycheck="]:visible');
   expect(await latest.getAttribute('href')).toBe('/app/my-pay?paycheck='+correction.id);
   expect((await latest.getAttribute('aria-label'))!.replace(/ /g,' ')).toContain(`February 2, ${year}`);
   expect(await earlier.count()).toBe(2);
   expect(await earlier.first().getAttribute('href')).toBe('/app/my-pay?paycheck='+original.id);
   expect(await earlier.nth(1).getAttribute('href')).toBe('/app/my-pay?paycheck='+old.id);
   expect(await earlier.first().innerText()).toContain('Replaced by');
   expect(await screen.innerHTML()).not.toContain(peer.id);
   await shot('next-payday');
   await screen.getByRole('link',{name:'See all statements',exact:true}).click();
   await page.waitForURL(app.url+'/app/my-pay?view=history');await state('ready');
   const history=screen.locator('a[href*="paycheck="]:visible');
   expect(await history.count()).toBe(4);
   expect(await history.evaluateAll((rows:HTMLAnchorElement[])=>rows.map(row=>new URL(row.href).searchParams.get('paycheck')))).toEqual([correction.id,original.id,old.id,tampered.id]);
   expect(await screen.innerHTML()).not.toContain(peer.id);await shot('pay-history');
   await screen.locator('.b-back:visible').click();await page.waitForURL(app.url+'/app/my-pay');await state('ready');
   record('More opens Pay, including the scheduled payday, own latest correction and complete statement history');

   stage='pay-owned-hours';await screen.getByRole('link',{name:'See your hours',exact:true}).click();await page.waitForURL(app.url+'/app/my-time');
   await page.getByRole('heading',{name:'Time',exact:true}).waitFor();
   expect(await page.locator('.mobile-nav a[aria-current="page"]:visible').innerText()).toBe('Time');
   await page.goBack();await page.waitForURL(app.url+'/app/my-pay');await state('ready');record('See your hours opens Time and browser Back returns to Pay');

   stage='correction-link';await earlier.first().click();await page.waitForURL(paycheck(original.id));await state('ready');
   const originalCard=screen.locator('#b-pay-paycheck');
   expect(await originalCard.innerText()).toContain('A corrected statement replaced this one.');expect(await originalCard.innerText()).toContain('Replaced');
   const actions=originalCard.locator('li a:visible');expect(await actions.first().innerText()).toBe('Use the corrected statement');expect(await actions.count()).toBe(2);
   expect(await actions.nth(1).getAttribute('id')).toBe(`b-pay-pdf-${original.id}`);expect(await actions.nth(1).innerText()).toBe('Pay statement (PDF)');
   expect(await actions.nth(1).getAttribute('href')).toBe(`/api/payroll/documents/${original.id}/view`);expect(await actions.nth(1).getAttribute('target')).toBe('_blank');
   expect(await originalCard.getByRole('link',{name:/^(View|Download) PDF$/}).count()).toBe(0);
   await actions.first().click();await page.waitForURL(paycheck(correction.id));
   await expect.poll(()=>focused('#b-pay-page-title')).toBe(true);
   expect(await originalCard.innerText()).toContain('This corrects your earlier statement for the same period.');
   expect(await originalCard.innerText()).toContain('Downloaded files may contain personal pay information.');
   record('Replaced statements open their correction while retaining the original file and moving keyboard focus');
   stage='view';const viewed=context.waitForEvent('response',(response:{url():string})=>response.url().endsWith(`/api/payroll/documents/${correction.id}/view`));
   // Real keyboard: from the focused Paycheck title, native Tab reaches Pay statement (PDF); Enter opens it.
   await page.keyboard.press(forwardKey);expect(await focused(`#b-pay-pdf-${correction.id}`)).toBe(true);
   const popup=context.waitForEvent('page');await page.keyboard.press('Enter');
   const response=await viewed,tab=await popup;expect(response.status()).toBe(200);
   const headers=await response.allHeaders();expect(headers['content-type']).toBe('application/pdf');expect(headers['cache-control']).toBe('no-store, private');expect(headers['content-disposition']).toBe(`inline; filename="statement-correction-${engine}.pdf"`);
   expect(createHash('sha256').update(correction.bytes).digest('hex')).toBe(headers['x-content-sha256']);
   await tab.close();await page.bringToFront();await expect.poll(()=>focused(`#b-pay-pdf-${correction.id}`)).toBe(true);expect(page.url()).toBe(paycheck(correction.id));
   record('Keyboard '+forwardKey+' and Enter open the verified PDF in a new tab (never cached); focus is on Pay statement (PDF) after returning and the Paycheck stays');

   // Upscale S8 retired the separate Download row (the PDF opens separately and its viewer offers Save). The attachment route
   // the row falls back to still delivers the exact published bytes, read here with this session's own cookies.
   stage='download';const attachment=await page.request.get(app.url+`/api/payroll/documents/${correction.id}`);expect(attachment.status()).toBe(200);
   const attachmentHeaders=attachment.headers();expect(attachmentHeaders['content-type']).toBe('application/pdf');expect(attachmentHeaders['content-disposition']).toBe(`attachment; filename="statement-correction-${engine}.pdf"`);
   const saved=evidence+'/'+engine+'-downloaded.pdf';await writeFile(saved,await attachment.body());
   expect(createHash('sha256').update(await readFile(saved)).digest('hex')).toBe(createHash('sha256').update(correction.bytes).digest('hex'));
   expect(page.url()).toBe(paycheck(correction.id));
   record('The statement file route delivers the exact published bytes as an attachment while the Paycheck stays open');
   stage='download-fails';expectedFailure=true;await modules(['payStatements']);
   // The Paycheck is still on screen; access ended on the server. Opening the PDF must land on Pay's notice, not save or show a file (PAY-CR-9).
   let downloadedAfterRevocation=false;
   const markDownload=()=>{downloadedAfterRevocation=true;};
   const trackDownloads=(opened:{on(event:'download',listener:()=>void):void})=>opened.on('download',markDownload);
   trackDownloads(page);context.on('page',trackDownloads);
   const failedTab=context.waitForEvent('page');
   await page.locator(`#b-pay-pdf-${correction.id}`).click();const failedPage=await failedTab;await failedPage.waitForURL(new RegExp('/app/my-pay\\?document=unavailable$'));
   await failedPage.waitForLoadState('domcontentloaded');expect(downloadedAfterRevocation).toBe(false);context.off('page',trackDownloads);page.off('download',markDownload);expect(page.url()).toBe(paycheck(correction.id));await failedPage.screenshot({path:evidence+'/'+engine+'-download-after-access-ended.png',style:'nextjs-portal {visibility:hidden;}',caret:'initial'});captures.push(engine+'-download-after-access-ended.png');await failedPage.close();await page.bringToFront();
   await modules([]);await page.goto(app.url+'/app/my-pay');await state('ready');expectedFailure=false;
   record('Opening a statement whose access ended navigates to Pay instead of saving or showing a file');

   stage='matrix';
   // The status dot is a painted flex sibling of the text. The conservative CSS contrast measurer
   // cannot bound inline pseudo-elements. Sample the actual background underneath the text range
   // with only its ink hidden, keeping the dot, layout, card and gradients painted normally.
   async function statusContrast(){
    const chip=screen.locator('#b-pay-last .b-chip');
    const area=await chip.evaluate((el:HTMLElement)=>{
     for(let node:HTMLElement|null=el;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.opacity!=='1'||style.mixBlendMode!=='normal'||style.filter!=='none')throw Error('Unsupported status text compositing');
     }
     const range=document.createRange();range.selectNodeContents(el);
     const text=range.getBoundingClientRect(),box=el.getBoundingClientRect();
     const foreground=getComputedStyle(el).color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
     if(!foreground||!text.width||!text.height)throw Error('Opaque visible status text required');
     return {left:Math.ceil(text.left-box.left),top:Math.ceil(text.top-box.top),right:Math.floor(text.right-box.left),bottom:Math.floor(text.bottom-box.top),rgb:foreground.slice(1).map(Number)};
    });
    const png=await chip.screenshot({scale:'css',style:'#b-pay-last .b-chip { color:transparent !important; text-shadow:none !important; }'});
    const {data,info}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const luminance=(rgb:readonly number[])=>rgb.reduce((sum,value,i)=>{const v=value/255;return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);},0);
    const ink=luminance(area.rgb);let minimum=Infinity;
    for(let y=area.top;y<Math.min(area.bottom,info.height);y++)for(let x=area.left;x<Math.min(area.right,info.width);x++){
     const offset=(y*info.width+x)*info.channels;const background=luminance([data[offset],data[offset+1],data[offset+2]]);
     minimum=Math.min(minimum,(Math.max(ink,background)+.05)/(Math.min(ink,background)+.05));
    }
    if(!Number.isFinite(minimum))throw Error('No painted status text background');
    return minimum;
   }
   const matrix=async(prefix:string,subjects:readonly (readonly [string,string])[])=>{
    for(const preference of ['light','dark'] as const)for(const width of [320,390,430]){
     await page.emulateMedia({colorScheme:preference});await page.setViewportSize({width,height:844});
     expect.soft(await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches)).toBe(preference==='dark');
     expect.soft(await page.locator('html').getAttribute('data-theme')).toBe('light');
     expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
     for(const [subject,selector] of subjects){const ratio=subject==='state'?await statusContrast():(await screen.locator(selector).first().evaluate(measureRenderedContrast)).ratio;contrasts.push({engine,theme:preference,width,subject:prefix+':'+subject,ratio});expect.soft(ratio,`${engine} ${prefix} ${subject}, ${width}px with ${preference} device preference`).toBeGreaterThanOrEqual(4.5);}
     const small=await screen.locator(':is(a,button,summary):visible').evaluateAll((controls:HTMLElement[])=>controls.filter(el=>!el.closest('p')&&el.getBoundingClientRect().height<43.5).map(el=>el.outerHTML.slice(0,90)));expect.soft(small,`${engine} ${prefix} target size at ${width}px`).toEqual([]);
     expect.soft(await screen.locator('h1').evaluate((el:HTMLElement)=>getComputedStyle(el).fontSize)).toBe('30px');
     await page.evaluate(()=>scrollTo(0,0));await shot(`${prefix}-device-${preference}-${width}-top`);await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await shot(`${prefix}-device-${preference}-${width}`);
    }
    await page.setViewportSize({width:320,height:844});await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const last=screen.locator('a:visible').last();await last.evaluate((el:HTMLElement)=>el.scrollIntoView({block:'center'}));
    expect.soft(await last.evaluate((el:HTMLElement)=>el.getBoundingClientRect().bottom<=document.querySelector('.mobile-nav')!.getBoundingClientRect().top+1)).toBe(true);
    await page.evaluate(()=>scrollTo(0,0));await shot(prefix+'-text200-top');await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await shot(prefix+'-text200');await page.evaluate(()=>{document.documentElement.style.fontSize='';});await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'light'});
   };
   await matrix('pay',[['title','#b-pay-title'],['earlier','#b-pay-recent h2'],['period','.ep-next__p'],['next-payday','.ep-next__v'],['payday','#b-pay-last .ep-big__v'],['dates','#b-pay-last .ep-big__s'],['state','#b-pay-last .b-chip']]);
   await page.goto(paycheck(correction.id));await state('ready');
   await matrix('paycheck',[['title','#b-pay-page-title'],['payday','#b-pay-paycheck .ep-big__v'],['view','#b-pay-paycheck .ep-pdf__t'],['privacy','#b-pay-paycheck .b-note']]);await page.goto(app.url+'/app/my-pay');await state('ready');
   record('Pay and statement under both device theme preferences at 320/390/430: contrast, 44px targets, current type scale, 200% text and navigation clearance');

   stage='notification-destination';await page.goto(app.url+`/app/my-pay?statement=${original.id}`);await state('ready');
   await expect.poll(()=>page.url()).toBe(paycheck(original.id));await expect.poll(()=>focused('#b-pay-page-title')).toBe(true);expect(await screen.locator('#b-pay-paycheck').innerText()).toContain('A corrected statement replaced this one.');await shot('notification-statement');
   await page.goto(app.url+`/app/my-pay?statement=${peer.id}`);await state('ready');await expect.poll(()=>focused('.ep-notice:visible')).toBe(true);
   expect(await screen.locator('.ep-notice:visible').innerText()).toContain('That statement isn’t available');expect(await page.locator('.c-pay').innerHTML()).not.toContain(peer.id);
   await page.emulateMedia({colorScheme:'dark'});await expect.poll(()=>page.locator('html').getAttribute('data-theme')).toBe('light');await shot('notification-missing-dark');await page.emulateMedia({colorScheme:'light'});
   record('A notification opens its exact own statement’s Paycheck; a statement that is not own and published is never revealed');

   stage='protected-documents';expectedFailure=true;
   for(const [id,suffix,notice] of [[peer.id,'/view','That statement isn’t available'],[peer.id,'','That statement isn’t available'],[tampered.id,'/view','We couldn’t open that statement'],[randomUUID(),'','That statement isn’t available']] as const){
    const fileUrl=app.url+`/api/payroll/documents/${id}${suffix}`;
    const redirected=page.waitForResponse((r:{url():string;status():number})=>r.url()===fileUrl&&r.status()===303);
    await page.goto(fileUrl);const response=await redirected;
    expect(new URL((await response.allHeaders()).location,app.url).searchParams.get('document')).toBe(id===tampered.id?'failed':'unavailable');
    await state('ready');
    await expect.poll(()=>page.url()).toBe(app.url+'/app/my-pay');
    await expect.poll(()=>focused('.ep-notice:visible')).toBe(true);expect(await screen.locator('.ep-notice:visible').innerText()).toContain(notice);
    if(id===tampered.id){await shot('document-integrity-failed');await page.emulateMedia({colorScheme:'dark'});await expect.poll(()=>page.locator('html').getAttribute('data-theme')).toBe('light');await shot('document-integrity-failed-dark');await page.emulateMedia({colorScheme:'light'});}
   }
   const scripted=await page.evaluate(async(path:string)=>{const r=await fetch(path,{headers:{'x-nevora-payroll':'1'}});return {status:r.status,type:r.headers.get('content-type')};},`/api/payroll/documents/${peer.id}`);
   expect(scripted.status).toBe(404);expect(scripted.type).toContain('application/json');await shot('document-unavailable');expectedFailure=false;
   record('Coworker, missing and integrity-failed PDFs return to Pay with calm recovery; scripted reads keep the JSON 404');

   stage='loading-and-error';expectedFailure=true;let releaseRead!:()=>void;const heldRead=new Promise<void>(resolve=>{releaseRead=resolve;});
   await page.route('**/api/payroll/statements',async(route:{fetch():Promise<unknown>;fulfill(o:{response:unknown}):Promise<void>})=>{const response=await route.fetch();await heldRead;await route.fulfill({response});});
   await page.evaluate(()=>{dispatchEvent(new Event('online'));});await state('loading');await shot('loading');releaseRead();await state('ready');await page.unroute('**/api/payroll/statements');
   await page.route('**/api/payroll/statements',(route:{abort():Promise<void>})=>route.abort());await page.evaluate(()=>{dispatchEvent(new Event('online'));});await state('error');
   expect(await page.locator('.c-pay').innerHTML()).not.toContain(correction.id);await shot('error');await page.unroute('**/api/payroll/statements');
   await page.getByRole('button',{name:'Try again',exact:true}).click();await state('ready');expectedFailure=false;
   record('Held read shows loading; a refused read shows a retryable error with no stale statement; Try again recovers');
   stage='module-off';expectedFailure=true;await modules(['payStatements']);
   await page.evaluate(()=>{dispatchEvent(new Event('offline'));});await state('paused');expect(await page.locator('.c-pay').innerHTML()).not.toContain(correction.id);await shot('paused');
   await page.evaluate(()=>{dispatchEvent(new Event('online'));});await state('module-off');expect(await page.locator('.c-pay').innerHTML()).not.toContain('/api/payroll/documents/');await shot('module-off');
   const directOff=await page.evaluate(async(path:string)=>(await fetch(path,{headers:{'x-nevora-payroll':'1'}})).status,`/api/payroll/documents/${correction.id}`);expect(directOff).toBe(404);
   await modules([]);await page.evaluate(()=>{dispatchEvent(new Event('online'));});await state('ready');expectedFailure=false;
   record('Pause and offline hide statements; turning Pay statements off mid-session removes them and their PDF access; turning it on restores');

   stage='session-ended';expectedFailure=true;const cookie=(await context.cookies()).find((c:{name:string})=>c.name==='fuel_session')!;
   await q('DELETE FROM employee_sessions WHERE token_hash=$1',[createHash('sha256').update(cookie.value).digest('hex')]);
   await page.evaluate(()=>{dispatchEvent(new Event('online'));});await state('signed-out');expect(await screen.locator('a[href="/login?returnTo=%2Fapp%2Fmy-pay"]:visible').count()).toBe(1);
   expect(await page.locator('.c-pay').innerHTML()).not.toContain(correction.id);await shot('signed-out');
   await page.goto(app.url+`/api/payroll/documents/${correction.id}/view`);await page.waitForURL(/\/login/);expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/app/my-pay');
   await page.getByLabel(AUTH_COPY.en.employeeId,{exact:true}).fill(actor);await page.getByLabel(AUTH_COPY.en.password,{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:AUTH_COPY.en.signIn,exact:true}).click();
   await page.waitForURL(app.url+'/app/my-pay');await state('ready');expectedFailure=false;
   record('An ended session hides statements, offers Sign in, and a PDF link returns to Pay after sign-in');

   stage='empty-and-landscape';
   const touch=engine!=='firefox';const landscape=await activeBrowser.newContext({viewport:{width:844,height:390},hasTouch:touch,...(engine==='chromium'?{isMobile:true}:{}),reducedMotion:'reduce',serviceWorkers:'block'});
   try{
    const other=await landscape.newPage();await other.goto(app.url+'/login');await login(other,emptyActor);await other.goto(app.url+'/app/my-pay');
    const metrics=await other.evaluate(()=>({coarse:matchMedia('(pointer: coarse)').matches,landscape:matchMedia('(orientation: landscape)').matches,touchPoints:navigator.maxTouchPoints,width:innerWidth,height:innerHeight}));media.push({engine,...metrics});
    if(metrics.coarse){await other.locator('.c-pay[data-pay-state="empty"]').waitFor();expect(await other.getByRole('heading',{name:'Pay',exact:true}).isVisible()).toBe(true);expect(await other.locator('.c-pay').innerText()).toContain('No published statements yet');expect(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
     const shotFile=engine+'-landscape-empty.png';await other.screenshot({path:evidence+'/'+shotFile,style:'nextjs-portal {visibility:hidden;}'});captures.push(shotFile);record('Genuine coarse landscape ('+metrics.touchPoints+' touch points): empty state, no overflow');}
    else{await other.locator('.c-pay[data-pay-state="empty"]').waitFor();expect(await other.locator('.q-pay').count()).toBe(0);record('No coarse pointer: 844px landscape shows the same kit Pay page for an Employee (recorded, not claimed as mobile)');}
    await other.setViewportSize({width:390,height:844});await other.locator('.c-pay[data-pay-state="empty"]').waitFor();const portrait=engine+'-empty-portrait.png';await other.screenshot({path:evidence+'/'+portrait,style:'nextjs-portal {visibility:hidden;}'});captures.push(portrait);
   }finally{await landscape.close();}
   if(engine==='chromium'){
    stage='role-separation';await q("UPDATE employees SET role='MANAGER' WHERE id=$1",[manager]);const managerContext=await activeBrowser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    try{const m=await managerContext.newPage();await m.goto(app.url+'/login');await login(m,manager);await m.goto(app.url+'/app/my-pay');await m.getByRole('heading',{name:'My pay',exact:true}).waitFor();const managerScreen=m.locator('.c-pay[data-pay-state="ready"] > .b-screen:visible');await managerScreen.waitFor();
     expect(await managerScreen.locator('#b-pay-last a').getAttribute('href')).toBe('/app/my-pay?paycheck='+peer.id);
     expect(await managerScreen.innerHTML()).not.toContain(correction.id);
     const shotFile=engine+'-manager-390.png';await m.screenshot({path:evidence+'/'+shotFile,style:'nextjs-portal {visibility:hidden;}'});captures.push(shotFile);}
    finally{await managerContext.close();}
    record('Manager at phone width sees My pay and only their own published PDF');
   }
   await context.close();await browser!.close();browser=undefined;failed=undefined;
  }
  expect(messages.filter(m=>m.type==='pageerror')).toEqual([]);expect(messages.filter(m=>m.type==='error'&&!m.expected)).toEqual([]);
 }catch(error){await failed?.();await writeFile(evidence+'/failure.txt',String(error));throw error;}
 finally{await writeFile(evidence+'/results.json',JSON.stringify({checks,captures,contrasts,media,messages,limits:['Controlled loopback browsers and fictional statements written in the publication shape; no payroll run, amount or provider was exercised. Native PDF viewers, Files/Downloads, physical devices, screen readers and hosted transport remain separate.']},null,2));await browser?.close();await app.close();}
},900000);
