import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { measureRenderedContrast } from '../../../scripts/browser-contrast.mjs';
import { AUTH_COPY, AUTH_LANG_COOKIE } from '../../lib/auth-copy';
import { seedOwnedApp, TEST_PASSWORD } from './owned-app-fixture';
import { createOwnedNextApp } from './owned-next-app';

it('sends and acknowledges a private memo across desktop and mobile', async () => {
  const evidence = process.env.NEVORA_MEMOS_BROWSER_EVIDENCE;
  if (!evidence) throw Error('Select an external evidence directory');
  await mkdir(evidence,{recursive:true});
  const requireBrowser = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE ?? resolve('tools/ci-browser-runtime/package.json'));
  const runtime = requireBrowser('playwright');
  const engine = process.env.NEVORA_MEMOS_BROWSER_ENGINE ?? 'chromium';
  if (engine!=='chromium' && engine!=='webkit') throw Error('Choose chromium or webkit for memo tests');
  const axeSource = await readFile(requireBrowser.resolve('axe-core/axe.min.js'),'utf8');
  const app = await createOwnedNextApp(evidence,{employeeMemosEnabled:true, pinDevTypeReferences:true});
  let browser: Awaited<ReturnType<typeof runtime.chromium.launch>> | undefined;
  const issues:string[]=[];
  const steps:string[]=[];
  let screenshotOnFailure: (()=>Promise<void>) | undefined;
  try {
    const q = (text:string,values:unknown[]=[])=>app.database.executor.query({text,values});
    await seedOwnedApp(app.database.executor);
    await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES ('QAMEMO','Álex','Rivera','555-0111','EMPLOYEE','loc-1'),('QAPEER','Álex','Rivera','555-0112','EMPLOYEE','loc-2'),('QATWIN','Álex','Rivera','555-0113','EMPLOYEE','loc-1')");
    await q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) SELECT e.id,c.password_hash,false FROM employees e CROSS JOIN employee_credentials c WHERE e.id IN ('QAMEMO','QAPEER') AND c.employee_id='QAOWNER'");
    await q("INSERT INTO employee_location_eligibility VALUES ('QAMEMO','loc-1'),('QAPEER','loc-2')");
    await q('INSERT INTO user_language_preferences(employee_id,language) VALUES ($1,$2)', ['QAMEMO','es']);

    const activeBrowser = await runtime[engine].launch({headless:true});
    browser = activeBrowser;
    const open = async (id:string,width:number,height:number) => {
      const context = await activeBrowser.newContext({viewport:{width,height}, serviceWorkers:'block',reducedMotion:'reduce'});
      await context.route('**/*',async (route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{
        const url = new URL(route.request().url());
        if (['http:','https:'].includes(url.protocol) && url.origin!==new URL(app.url).origin) await route.abort();
        else await route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.setDefaultNavigationTimeout(45000);
      page.on('pageerror',(error:Error)=>issues.push(new URL(page.url()).pathname+': '+error.message));
      screenshotOnFailure=async()=>{ await page.screenshot({path:join(evidence,'failure.png'),fullPage:true}); };
      await page.goto(app.url+'/login');
      await page.getByLabel(AUTH_COPY.en.employeeId,{exact:true}).fill(id);
      await page.getByLabel(AUTH_COPY.en.password,{exact:true}).fill(TEST_PASSWORD);
      await page.getByRole('button',{name:AUTH_COPY.en.signIn,exact:true}).click();
      await page.waitForURL(app.url+'/app');
      return page;
    };
    const shot = (page:Awaited<ReturnType<typeof open>>,name:string)=>page.screenshot({
      path:join(evidence,name+'.png'), fullPage:!name.endsWith('-mobile'), caret:'initial',
      style:'nextjs-portal{display:none!important}',
    });
    async function visit(page:Awaited<ReturnType<typeof open>>, path:string) {
      // Test-driven hard navigations should let the preceding screen finish its background reads.
      await page.waitForLoadState('networkidle');
      await page.goto(app.url+path);
    }
    const audit = async(page:Awaited<ReturnType<typeof open>>, surface:string) => {
      await page.addScriptTag({content:axeSource});
      const violations = await page.evaluate(async()=>{
        const axe = (window as Window & { axe?: { run(selector:string,options:{runOnly:{type:string;values:string[]}}):Promise<{violations:{id:string;nodes:{target:string[]}[]}[]}> } }).axe;
        if (!axe) throw Error('axe runtime unavailable');
        const {violations} = await axe.run('.memo-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});
        return violations.map(violation=>({id:violation.id,nodes:violation.nodes.map(node=>node.target)}));
      });
      expect(violations,surface).toEqual([]);
    };
    const owner = await open('QAOWNER',1440,950);
    type MemoLocator = ReturnType<typeof owner.locator>;
    const checkWaiting = async (form: MemoLocator, idle: string, waiting: string, capture: string) => {
      let requests = 0;
      let release = () => {};
      const held = new Promise<void>(resolve => { release = resolve; });
      let forwarded = () => {};
      const requestForwarded = new Promise<void>(resolve => { forwarded = resolve; });
      const memoPath = new URL(owner.url()).pathname;
      const matches = (url: URL) => url.pathname === memoPath;
      const intercept = async (route: { request(): { method(): string; headers(): Record<string,string> }; continue(): Promise<void> }) => {
        if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
          requests++;
          await held;
          try { await route.continue(); }
          finally { forwarded(); }
        } else {
          await route.continue();
        }
      };
      await owner.route(matches, intercept);
      try {
        const original = form.getByRole('button',{name:idle,exact:true});
        const before = await original.boundingBox();
        await original.press('Enter');
        await expect.poll(() => requests).toBe(1);
        await expect.poll(() => form.locator('button[aria-disabled="true"]').count()).toBeGreaterThan(0);
        expect(await form.getByRole('status').textContent()).toBe(waiting);
        const busy = form.getByRole('button',{name:waiting,exact:true});
        await busy.waitFor();
        expect(await busy.getAttribute('aria-busy')).toBe('true');
        expect(await busy.getAttribute('aria-disabled')).toBe('true');
        expect(await busy.evaluate((button: HTMLElement) => document.activeElement === button)).toBe(true);
        expect((await busy.boundingBox())?.width).toBe(before?.width);
        await busy.press('Enter');
        expect(requests).toBe(1);
        await busy.screenshot({path:join(evidence,capture+'.png'), animations:'disabled'});
        if (capture.endsWith('-mobile')) {
          await owner.evaluate(()=>{document.documentElement.style.fontSize='200%';});
          expect(await busy.evaluate((button: HTMLElement) => {
            const bounds = button.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= innerWidth && button.scrollWidth <= button.clientWidth;
          })).toBe(true);
          await owner.evaluate(()=>{document.documentElement.style.fontSize='';});
        }
      } finally {
        release();
        if (requests) await requestForwarded;
        await owner.unroute(matches, intercept);
      }
    };
    await visit(owner,'/app/employees');
    await owner.getByRole('link',{name:/^Memos/}).filter({visible:true}).first().click();
    await owner.waitForURL('**/employees/memos');
    const segments = owner.getByRole('navigation',{name:'Memo sections'});
    await segments.locator('[aria-current="page"]').waitFor();
    expect(await segments.getAttribute('data-slide')).toBe('');
    const motion = ()=>segments.evaluate((element:HTMLElement)=>({
      index:element.style.getPropertyValue('--i'),
      transition:getComputedStyle(element,'::before').transitionDuration,
      transform:getComputedStyle(element,'::before').transform,
    }));
    expect((await motion()).transition).toMatch(/^0s/);
    await owner.emulateMedia({reducedMotion:'no-preference'});
    const before = await motion();
    await segments.getByRole('link',{name:'Drafts',exact:true}).click();
    await segments.getByRole('link',{name:'Drafts',exact:true}).and(segments.locator('[aria-current="page"]')).waitFor();
    await expect.poll(async()=>(await motion()).transform).not.toBe(before.transform);
    expect((await motion()).index).toBe('2');
    expect((await motion()).transition).not.toMatch(/^0s/);
    steps.push('The existing segmented control moves its selected tile and removes travel in reduced motion.');
    await segments.getByRole('link',{name:'People',exact:true}).click();
    const directorySearch = owner.getByRole('searchbox',{name:'Search by name or employee ID'});
    expect(await directorySearch.getAttribute('placeholder')).toBe('Name or ID');
    expect(await directorySearch.getAttribute('aria-label')).toBe('Search by name or employee ID');
    await directorySearch.fill('QAPEER');
    await directorySearch.press('Enter');
    await owner.getByRole('link',{name:/Álex Rivera.*Northside West Office.*QAPEER/}).waitFor();
    expect(new URL(owner.url()).searchParams.get('q')).toBe('QAPEER');
    await owner.getByRole('link',{name:'New memo',exact:true}).click();
    const pickerCard = owner.locator('#memo-pick');
    await pickerCard.getByRole('heading',{name:'Choose an employee'}).waitFor();
    const picker = pickerCard.getByRole('searchbox',{name:'Search by name or employee ID'});
    await picker.fill('no such employee test');
    await owner.getByText('No employees match your search.').waitFor();
    await picker.fill('al');
    await picker.fill('alex rivera');
    await expect.poll(()=>new URL(owner.url()).searchParams.get('q'),{timeout:10000}).toBe('alex rivera');
    await owner.getByRole('link',{name:/Álex Rivera.*Northside West Office/}).waitFor();
    await owner.getByRole('link',{name:/Álex Rivera.*Northside Main Office.*QATWIN/}).waitFor();
    expect(await picker.inputValue()).toBe('alex rivera');
    const recipient=owner.getByRole('link',{name:/Álex Rivera.*Northside Main Office.*QAMEMO/});
    await recipient.focus();
    await owner.keyboard.press('Enter');
    const template = owner.getByLabel('Template (optional)');
    const subject = owner.getByLabel('Subject',{exact:true});
    const facts = owner.getByLabel('What happened?');
    const nextStep = owner.getByLabel('Next step (optional)');
    await template.selectOption('starter-late');
    await expect.poll(()=>subject.inputValue(),{timeout:10000}).toBe('Late arrival');
    const factsPrompt = owner.getByText('Enter the scheduled start and the actual arrival time you verified.',{exact:true});
    const stepPrompt = owner.getByText('Record what you agreed to do next and when you’ll check in.',{exact:true});
    await factsPrompt.waitFor();
    await stepPrompt.waitFor();
    expect(await facts.getAttribute('aria-describedby')).toBe(await factsPrompt.getAttribute('id'));
    expect(await nextStep.getAttribute('aria-describedby')).toBe(await stepPrompt.getAttribute('id'));
    expect(await facts.inputValue()).toBe('');
    expect(await nextStep.inputValue()).toBe('');
    expect(await owner.getByRole('button',{name:'Replace text with template'}).count()).toBe(0);
    await facts.fill('Scheduled at 8:00. Arrived at 8:12.');
    await nextStep.fill('Check in on next Monday.');
    await factsPrompt.waitFor();
    await owner.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await expect.poll(()=>owner.evaluate(()=>window.scrollY)).toBe(0);
    await shot(owner,'owner-template-guide-desktop');
    await template.selectOption('starter-coaching');
    await owner.getByRole('button',{name:'Keep my text'}).click();
    expect(await facts.inputValue()).toBe('Scheduled at 8:00. Arrived at 8:12.');
    expect(await nextStep.inputValue()).toBe('Check in on next Monday.');
    await template.selectOption('');
    await owner.getByRole('button',{name:'Replace text with template'}).click();
    expect(await subject.inputValue()).toBe('');
    expect(await facts.inputValue()).toBe('');
    steps.push('Starter guides are persistent and linked to their fields. Switching a filled template offers to keep or replace both inputs.');
    await owner.getByRole('button',{name:'Save draft'}).click();
    await owner.waitForURL(/\/employees\/memos\/[a-f0-9-]+$/);
    await owner.getByRole('heading',{name:'Edit draft'}).waitFor();
    const id = new URL(owner.url()).pathname.split('/').pop();
    expect(id).toMatch(/^[a-f0-9-]+$/);
    steps.push('Owner can find same-name recipients by location and employee ID, use the keyboard and save an incomplete draft.');
    await owner.getByLabel('Incident date').fill('2025-11-24');
    await owner.getByLabel('Subject',{exact:true}).fill('Fictional coaching follow-up');
    await owner.getByLabel('What happened?').fill('We reviewed the closing checklist during the team meeting.');
    await owner.getByLabel('Next step (optional)').fill('Review the checklist together next week.');
    await owner.getByLabel('What happened?').fill('');
    const composer = owner.locator('.memo-form').filter({has:owner.locator('button[name=next][value=preview]')});
    await checkWaiting(composer,'Preview memo','Preparing preview…','owner-preview-waiting-desktop');
    const factsError = owner.getByText('Describe what happened in up to 4,000 characters.',{exact:true}).filter({visible:true}).first();
    await factsError.waitFor();
    await composer.getByRole('button',{name:'Preview memo',exact:true}).waitFor();
    expect(await composer.getByRole('status').textContent()).toBe('');
    expect(await facts.getAttribute('aria-invalid')).toBe('true');
    expect((await facts.getAttribute('aria-describedby'))?.split(' ')).toContain(await factsError.getAttribute('id'));
    expect(await owner.getByLabel('Subject',{exact:true}).inputValue()).toBe('Fictional coaching follow-up');
    await owner.getByLabel('What happened?').fill('We reviewed the closing checklist during the team meeting.');
    await owner.getByRole('button',{name:'Preview memo'}).click();
    await owner.waitForURL('**?view=preview');
    await owner.getByText('QAMEMO',{exact:false}).waitFor();
    await shot(owner,'owner-preview-desktop');
    const previewPath = new URL(owner.url()).pathname + '?view=preview';
    await owner.setViewportSize({width:390,height:844});
    await owner.context().addCookies([{name:AUTH_LANG_COOKIE,value:'es',url:app.url}]);
    await visit(owner,previewPath);
    await owner.getByLabel('Confirmé que esta es la persona correcta.').check();
    const send = owner.locator('.memo-form').filter({has:owner.locator('input[name=action][value=send]')});
    await checkWaiting(send,'Enviar memorando','Enviando memorando…','owner-send-waiting-mobile');
    await owner.getByText('Enviado',{exact:true}).first().waitFor();
    const originalMemo = new URL(owner.url()).pathname;
    await owner.setViewportSize({width:1440,height:950});
    await owner.context().addCookies([{name:AUTH_LANG_COOKIE,value:'en',url:app.url}]);
    await visit(owner,originalMemo);
    await owner.getByText('Sent',{exact:true}).first().waitFor();
    steps.push('Preview and send show action-specific waiting text through the live region and focused button, reject repeat submits, and clear on validation or success.');
    await owner.getByText('Create a corrected copy',{exact:true}).click();
    await owner.getByRole('button',{name:'Start replacement draft'}).click();
    await owner.waitForURL((url:URL)=>url.pathname!==originalMemo && /^\/app\/employees\/memos\/[a-f0-9-]+$/.test(url.pathname));
    const draftPath = new URL(owner.url()).pathname;
    await owner.getByRole('heading',{name:'Edit draft'}).waitFor();
    await visit(owner,originalMemo);
    const continueDraft = owner.getByRole('link',{name:'Continue replacement draft'});
    expect(await continueDraft.getAttribute('href')).toBe(draftPath);
    await continueDraft.click();
    await owner.waitForURL(app.url+draftPath);
    await owner.getByRole('heading',{name:'Edit draft'}).waitFor();
    await visit(owner,originalMemo);
    steps.push('Owner reopens the existing replacement draft from the sent original and its recipient still sees the original.');
    await owner.getByRole('link',{name:'Employee history'}).click();
    await owner.getByRole('heading',{name:'With memo history'}).waitFor();
    const historyLink = owner.locator('#memos-history').getByRole('link',{name:/^Fictional coaching follow-up, .+, Sent$/});
    await historyLink.waitFor();
    expect(await historyLink.locator('[aria-hidden="true"]').first().textContent()).toBe('Fictional coaching follow-up');
    const newMemo = owner.locator('#memos-history').getByRole('link',{name:'New memo'});
    expect((await newMemo.evaluate(measureRenderedContrast)).ratio).toBeGreaterThanOrEqual(4.5);
    const aligned = await owner.locator('#memo-employee-workspace').evaluate((surface:HTMLElement)=>{
      const x=(selector:string)=>surface.querySelector(selector)?.getBoundingClientRect().left;
      return [x('.memo-search-field'),x('.memo-person__identity'),x('.memo-section-label'),
        x('.memo-history-identity'),x('.memo-history-title'),x('.memo-history .c-row__main')];
    });
    expect(Math.abs(aligned[0]-aligned[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(aligned[3]-aligned[5])).toBeLessThanOrEqual(1);
    await audit(owner,'Owner desktop employee history');
    await shot(owner,'owner-history-desktop');
    await segments.getByRole('link',{name:'All',exact:true}).click();
    await owner.getByRole('link',{name:'Fictional coaching follow-up'}).waitFor();
    await shot(owner,'owner-all-desktop');
    await segments.getByRole('link',{name:'Presets',exact:true}).click();
    await owner.getByRole('link',{name:'Edit Coaching follow-up',exact:true}).click();
    await owner.getByLabel('Template name').fill('Coaching check-in');
    await owner.getByRole('button',{name:'Save template'}).click();
    await owner.getByRole('link',{name:'Edit Coaching check-in',exact:true}).waitFor();
    await shot(owner,'owner-templates-desktop');
    await owner.getByRole('link',{name:'Add template',exact:true}).click();
    await owner.getByLabel('Template name').fill('Fictional checklist');
    await owner.getByLabel('Default subject').fill('Checklist follow-up');
    await owner.getByLabel('Suggested next step (optional)').fill('Check the opening checklist together.');
    await owner.getByRole('button',{name:'Save template'}).click();
    await owner.getByRole('link',{name:'Use template · Fictional checklist'}).click();
    // A slow recipient response must not be replaced by a queued search.
    const opensRecipient = (url:URL)=>url.pathname.endsWith('/employees/memos') &&
      url.searchParams.get('view')==='new' && url.searchParams.get('employee')==='QAMEMO';
    await owner.route(opensRecipient,async (route:{continue():Promise<void>})=>{
      await new Promise(resolve=>setTimeout(resolve,450));
      await route.continue();
    },{times:1});
    await picker.fill('QAMEMO');
    await owner.getByRole('link',{name:/Álex Rivera.*Northside Main Office.*QAMEMO/}).click();
    await expect.poll(()=>subject.inputValue(),{timeout:10000}).toBe('Checklist follow-up');
    expect(await nextStep.inputValue()).toBe('Check the opening checklist together.');
    await visit(owner,'/app/employees/memos?tab=templates');
    await owner.getByRole('link',{name:'Edit Fictional checklist',exact:true}).click();
    const removeTemplate = owner.locator('summary').filter({hasText:'Remove template'});
    const removeConfirmation = owner.getByLabel('I want to remove this template.');
    expect(await removeConfirmation.isVisible()).toBe(false);
    await removeTemplate.press('Enter');
    await removeConfirmation.waitFor();
    expect(await removeTemplate.evaluate((summary:HTMLElement)=>summary.closest('details')?.open)).toBe(true);
    await owner.getByRole('button',{name:'Remove this template',exact:true}).click();
    await owner.getByText('Select the confirmation to continue.').waitFor();
    await removeConfirmation.press('Space');
    expect(await removeConfirmation.isChecked()).toBe(true);
    await owner.getByRole('button',{name:'Remove this template',exact:true}).click();
    await owner.getByRole('link',{name:'Add template',exact:true}).waitFor();
    expect(await owner.getByRole('link',{name:'Edit Fictional checklist',exact:true}).count()).toBe(0);
    steps.push('Owner previews the exact recipient, sends a memo, opens employee history, and edits, applies and removes templates.');

    const employee = await open('QAMEMO',390,844);
    await employee.getByRole('link',{name:'Revisar tus memorandos',exact:true}).filter({visible:true}).waitFor();
    await employee.getByRole('link',{name:'Revisar tus memorandos',exact:true}).filter({visible:true}).click();
    await expect.poll(()=>employee.title(),{timeout:20000}).toMatch(/^Revisar tus memorandos/);
    await employee.getByRole('link',{name:'Fictional coaching follow-up'}).click();
    await expect.poll(()=>employee.title(),{timeout:20000}).toMatch(/^Revisar memorando · Mis memorandos/);
    const queueBack = employee.getByRole('link',{name:'Revisar tus memorandos',exact:true}).filter({visible:true});
    await queueBack.click();
    await employee.waitForURL((url:URL)=>url.pathname==='/app/profile/memos'&&url.searchParams.get('view')==='todo');
    await employee.getByRole('link',{name:'Fictional coaching follow-up'}).click();
    await employee.getByRole('button',{name:'Confirmar recibo'}).waitFor();
    // Profile E2E (Dec 1, 2026): an Employee's memo uses the Direction B sub-page frame (band, back link, shell actions).
    const phoneTitle = employee.locator('.memo-page--employee > .b-screen .b-title h1');
    await phoneTitle.waitFor();
    expect(await employee.locator('.memo-page--employee > .b-screen .b-hero').evaluate((element: HTMLElement)=>getComputedStyle(element).backgroundImage)).toContain('linear-gradient');
    await audit(employee,'Employee Spanish memo on a phone');
    await shot(employee,'employee-memo-mobile');
    await employee.setViewportSize({width:320,height:844});
    await employee.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await employee.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await employee.setViewportSize({width:390,height:844});
    await employee.evaluate(()=>{document.documentElement.style.fontSize='';});
    const downloaded = await employee.request.get(app.url+'/api/employee-memos/'+id);
    expect(downloaded.status()).toBe(200);
    expect(downloaded.headers()['cache-control']).toBe('private, no-store');
    expect(await downloaded.text()).toContain('We reviewed the closing checklist');
    const acknowledge = employee.getByRole('button',{name:'Confirmar recibo'});
    const memoPath = new URL(employee.url()).pathname;
    let acknowledgementRequests = 0;
    let releaseAcknowledgement = () => {};
    const holdAcknowledgement = new Promise<void>(resolve => { releaseAcknowledgement = resolve; });
    await employee.route((url:URL) => url.pathname === memoPath,async (route: {
      request(): { method():string; postData():string|null }; continue():Promise<void>;
    }) => {
      if (route.request().method() === 'POST' && route.request().postData()?.includes('acknowledge')) {
        acknowledgementRequests++;
        await holdAcknowledgement;
      }
      await route.continue();
    });
    try {
      await acknowledge.focus();
      await acknowledge.press('Enter');
      await expect.poll(() => acknowledgementRequests).toBe(1);
      const progress = employee.locator('.memo-form').filter({has:acknowledge}).getByRole('status');
      await progress.filter({hasText:'Guardando…'}).waitFor();
      expect(await acknowledge.getAttribute('aria-disabled')).toBe('true');
      expect(await acknowledge.evaluate((button:HTMLElement) => document.activeElement === button)).toBe(true);
      await acknowledge.press('Enter');
      expect(await acknowledgementRequests).toBe(1);
      expect(await acknowledge.evaluate((button:HTMLElement) => document.activeElement === button)).toBe(true);
    } finally {
      releaseAcknowledgement();
    }
    await employee.getByText('Recibo confirmado',{exact:true}).first().waitFor();
    expect(acknowledgementRequests).toBe(1);
    expect(new URL(employee.url()).searchParams.get('view')).toBe('todo');
    await employee.getByText('Enviar una respuesta',{exact:true}).click();
    await employee.getByLabel('Respuesta al dueño').fill('Gracias, lo revisaremos juntos.');
    await employee.getByRole('button',{name:'Enviar respuesta'}).click();
    const activity = employee.locator('#memo-activity');
    await activity.getByText('Respuesta enviada',{exact:true}).waitFor();
    await activity.getByText('Gracias, lo revisaremos juntos.',{exact:true}).waitFor();
    await visit(employee,'/app');
    await employee.locator('[data-home-state]:is([data-home-state=ready],[data-home-state=partial])').waitFor({state:'attached'});
    expect(await employee.getByRole('link',{name:'Revisar tus memorandos',exact:true}).filter({visible:true}).count()).toBe(0);
    await visit(employee,'/app/profile');
    await employee.locator('a[href="/app/profile/memos"]:visible').click();
    await employee.getByRole('link',{name:'Fictional coaching follow-up'}).waitFor();
    await expect.poll(()=>employee.title(),{timeout:20000}).toMatch(/^Mis memorandos/);
    steps.push('Spanish mobile To do opens the memo. The employee downloads it, acknowledges receipt, responds and finds the memo in Profile.');
    await visit(owner,'/app/employees/memos?tab=attention');
    const responseBadge = owner.locator('#main-content').getByText('New response',{exact:true}).filter({visible:true});
    await responseBadge.waitFor();
    expect((await responseBadge.evaluate(measureRenderedContrast)).ratio).toBeGreaterThanOrEqual(4.5);
    await owner.getByRole('link',{name:'Fictional coaching follow-up'}).click();
    await owner.getByRole('button',{name:'Mark reviewed'}).click();
    await owner.getByText('Owner reviewed',{exact:true}).waitFor();
    screenshotOnFailure=async()=>{ await owner.screenshot({path:join(evidence,'failure.png'),fullPage:true}); };
    await visit(owner,'/app/employees/memos?tab=employees&employee=QAMEMO');
    const desktopSearch = owner.getByRole('searchbox',{name:'Search by name or employee ID'});
    await desktopSearch.focus();
    await owner.setViewportSize({width:390,height:844});
    await expect.poll(()=>owner.evaluate(()=>document.activeElement?.id),{timeout:6000}).toBe('memo-phone-title');
    await visit(owner,'/app/employees/memos?tab=employees&q=alex+rivera');
    const phoneSearch = owner.getByRole('searchbox',{name:'Search by name or employee ID'});
    await phoneSearch.waitFor();
    await shot(owner,'owner-directory-mobile');
    const phonePerson = owner.getByRole('link',{name:/Álex Rivera.*Northside Main Office.*QAMEMO/});
    await phonePerson.click();
    await owner.getByRole('heading',{name:'Álex Rivera',exact:true}).waitFor();
    await expect.poll(()=>owner.evaluate(()=>document.activeElement?.id),{timeout:6000}).toBe('memo-phone-title');
    expect(await phoneSearch.isVisible()).toBe(false);
    expect(await segments.isVisible()).toBe(false);
    expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await owner.locator('.memo-mobile-header .b-hero').evaluate((element: HTMLElement)=>getComputedStyle(element).backgroundImage)).toContain('linear-gradient');
    await shot(owner,'owner-history-mobile');
    const phoneNew = owner.locator('.memo-mobile-header').getByRole('link',{name:'New memo'});
    expect((await phoneNew.evaluate(measureRenderedContrast)).ratio).toBeGreaterThanOrEqual(4.5);
    await audit(owner,'Owner phone employee history');
    await owner.locator('#memos-history').getByRole('link',{name:/Fictional coaching follow-up/}).click();
    await owner.locator('.memo-mobile-header').getByRole('link',{name:'Memo history'}).click();
    await owner.getByRole('heading',{name:'Álex Rivera',exact:true}).waitFor();
    expect(new URL(owner.url()).searchParams.get('q')).toBe('alex rivera');
    await phoneNew.click();
    await owner.locator('.memo-mobile-header').getByRole('link',{name:'Memo history'}).click();
    await owner.getByRole('heading',{name:'Álex Rivera',exact:true}).waitFor();
    await owner.setViewportSize({width:320,height:844});
    await owner.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await owner.evaluate(()=>{document.documentElement.style.fontSize='';});
    await shot(owner,'owner-history-320-mobile');
    await owner.locator('.memo-mobile-header').getByRole('link',{name:'Employees'}).click();
    await phoneSearch.waitFor();
    expect(await phoneSearch.inputValue()).toBe('alex rivera');
    await owner.getByRole('link',{name:/Álex Rivera.*Northside West Office/}).click();
    await owner.getByText('This employee has no issued memos.').waitFor();
    await owner.locator('.memo-mobile-header').getByRole('link',{name:'Employees'}).click();
    await phoneSearch.waitFor();
    steps.push('Phone history opens directly, preserves the search on return, handles empty records and returns from both details and composing.');
    const overflowingTabs = (navigation = segments)=>navigation.getByRole('link').evaluateAll((links:HTMLElement[]) => links.flatMap(link=>{
      const text = [...link.querySelectorAll('span')].find(span=>span.getClientRects().length);
      if (!text) return [link.innerText];
      const range = document.createRange();
      range.selectNodeContents(text);
      const bounds = link.getBoundingClientRect();
      return [...range.getClientRects()].some(rect=>rect.left<bounds.left-1||rect.right>bounds.right+1||
        rect.top<bounds.top-1||rect.bottom>bounds.bottom+1) ? [link.innerText] : [];
    }));
    for (const width of [320,390,768,1440]) {
      await owner.setViewportSize({width,height:900});
      expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(await overflowingTabs(),'Memo labels at '+width+' pixels').toEqual([]);
      const review = segments.getByRole('link',{name:'Review',exact:true});
      expect(await review.count()).toBe(1);
      expect(await review.getAttribute('aria-label')).toBe('Review');
      expect(await review.locator('span[aria-hidden="true"]').allTextContents()).toEqual(['Review']);
      if (width===320) {
        const presets = segments.getByRole('link',{name:'Presets',exact:true});
        expect(await presets.locator('span').evaluate((label:HTMLElement)=>{
          const range=document.createRange();
          range.selectNodeContents(label);
          return range.getClientRects().length;
        })).toBe(1);
        await shot(owner,'owner-directory-320-mobile');
      }
    }
    await owner.setViewportSize({width:320,height:844});
    await owner.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await overflowingTabs(),'Memo labels at 200% root text').toEqual([]);
    await owner.context().addCookies([{name:AUTH_LANG_COOKIE,value:'es',url:app.url}]);
    await visit(owner,'/app/employees/memos?tab=employees');
    const spanishSegments = owner.getByRole('navigation',{name:'Secciones de memorandos'});
    const spanishReview = spanishSegments.getByRole('link',{name:'Revisar',exact:true});
    await spanishReview.waitFor();
    expect(await spanishReview.locator('span[aria-hidden="true"]').allTextContents()).toEqual(['Revisar']);
    await owner.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await overflowingTabs(spanishSegments),'Spanish memo labels at 200% root text').toEqual([]);
    steps.push('Owner tabs have one spoken label and fit 320, 390, 768 and 1440 px. Both languages fit 320 px at 200% root text.');

    const peer = await open('QAPEER',390,844);
    const foreign = await peer.request.get(app.url+'/api/employee-memos/'+id);
    expect(foreign.status()).toBe(404);
    expect(await foreign.text()).toBe('');
    await visit(peer,'/app/profile/memos/'+id);
    await peer.getByRole('heading',{name:'Memo unavailable'}).waitFor();
    expect(await peer.locator('body').innerText()).not.toContain('Fictional coaching follow-up');
    steps.push('Owner receives and clears the response. A different employee cannot load the document or download it.');

    // This saved replacement already contains the original subject and facts.
    screenshotOnFailure=async()=>{ await owner.screenshot({path:join(evidence,'failure.png'),fullPage:true}); };
    await q("UPDATE employees SET active=false WHERE id='QAMEMO'");
    await owner.setViewportSize({width:390,height:844});
    await visit(owner,draftPath+'?view=preview');
    const savedDraft=owner.locator('#memo-draft');
    await savedDraft.getByText('Esta persona ya no puede recibir memorandos. Puedes revisar o descartar este borrador.',{exact:true}).waitFor();
    await savedDraft.getByText('We reviewed the closing checklist during the team meeting.',{exact:true}).waitFor();
    expect(await owner.getByRole('button',{name:/Guardar borrador|Revisar memorando|Enviar memorando/}).count()).toBe(0);
    await owner.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await shot(owner,'owner-saved-draft-es-mobile');
    await owner.context().addCookies([{name:AUTH_LANG_COOKIE,value:'en',url:app.url}]);
    await owner.setViewportSize({width:1440,height:950});
    await q("UPDATE employees SET active=true WHERE id='QAMEMO'");
    await visit(owner,draftPath);
    expect(await owner.getByLabel('Subject',{exact:true}).inputValue()).toBe('Fictional coaching follow-up');
    await owner.getByRole('button',{name:'Save draft',exact:true}).waitFor();
    await q("UPDATE employees SET active=false WHERE id='QAMEMO'");
    await visit(owner,draftPath);
    await savedDraft.getByText('This employee can no longer receive memos. You can review or discard this draft.',{exact:true}).waitFor();
    expect(await owner.getByRole('button',{name:/Save draft|Preview memo|Send memo/}).count()).toBe(0);
    await audit(owner,'Owner read-only draft');
    await shot(owner,'owner-saved-draft-desktop');
    await savedDraft.getByText('Discard draft',{exact:true}).click();
    const confirmDiscard=savedDraft.getByLabel('I want to discard this draft.');
    const discard=savedDraft.getByRole('button',{name:'Discard this draft',exact:true});
    await discard.click();
    expect(await confirmDiscard.evaluate((input:HTMLInputElement)=>input.validity.valueMissing)).toBe(true);
    expect(new URL(owner.url()).pathname).toBe(draftPath);
    await confirmDiscard.check();
    await discard.click();
    await owner.waitForURL('**?tab=drafts');
    const replacementId=draftPath.split('/').at(-1);
    const state=await q('SELECT state FROM employee_memos WHERE id=$1',[replacementId]);
    expect(state).toEqual([{state:'discarded'}]);
    steps.push('An inactive recipient’s saved draft is readable in both languages, editable after reactivation and discardable while inactive.');
    expect(issues).toEqual([]);
  } catch (error) {
    await screenshotOnFailure?.().catch(()=>{});
    await writeFile(join(evidence,'next.failure.log'),await readFile(join(app.root,'next.log'),'utf8').catch(()=>''),{mode:0o600});
    throw error;
  } finally {
    await writeFile(join(evidence,'results.json'),JSON.stringify({ engine, steps, issues },null,2)+'\n',{mode:0o600});
    try { await browser?.close(); } finally { await app.close(); }
  }
});
