import {expect,it} from '@rstest/core';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,assignOwnedManagerCompanyAccess,TEST_PASSWORD} from './owned-app-fixture';
import {hashPassword} from '../../lib/auth/password';

it('external payroll settings preserve periods, history and scoped access without native setup',async()=>{
 const evidence=process.env.NEVORA_EXTERNAL_SETTINGS_EVIDENCE;if(!evidence)throw Error('Choose external settings evidence');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json')),pw=runtime('playwright'),app=await createOwnedNextApp(evidence,{payrollEnabled:true});
 const checks:string[]=[],errors:string[]=[],captures:string[]=[],geometry:unknown[]=[];let complete=false;
 const q=(text:string,values:unknown[]=[])=>app.database.executor.query({text,values});
 try{
  await seedOwnedApp(app.database.executor,{payToolsEnabled:true});
  await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('EXT-M','Fictional','Manager','555-0711','MANAGER','loc-1')");
  await q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('EXT-M',$1,false)",[await hashPassword(TEST_PASSWORD)]);await assignOwnedManagerCompanyAccess(app.database.executor,'EXT-M');
  for(const engine of ['chromium','webkit'] as const){
   const browser=await pw[engine].launch({headless:true});
   try{
    const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',reducedMotion:'reduce'});
    await context.route('**/*',async(route:any)=>{if(new URL(route.request().url()).origin!==app.url){errors.push('external request');await route.abort();}else await route.continue();});
    const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',(e:Error)=>errors.push(engine+': '+e.message));
    const login=async(actor:string)=>{await page.goto(app.url+'/login');await page.getByLabel('Employee ID',{exact:true}).fill(actor);await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(app.url+'/app');};
    const ready=()=>page.getByRole('heading',{name:'Pay periods',exact:true}).waitFor();
    const api=async()=>{const response=await context.request.get(app.url+'/api/payroll/settings',{headers:{'x-nevora-payroll':'1'}});expect(response.status()).toBe(200);return response.json();};
    const openPeriod=async()=>{for(const id of ['payroll-periods']){const group=page.locator('#'+id);for(const summary of await group.locator('summary').all()){if(await summary.evaluate((el:HTMLElement)=>!el.parentElement?.hasAttribute('open'))){await summary.focus();await summary.press('Enter');}}}};
    const savePeriod=async(reason:string)=>{await openPeriod();await page.getByLabel('Frequency',{exact:true}).selectOption('WEEKLY');await page.getByLabel('Schedule anchor date',{exact:true}).fill('2020-01-06');await page.getByLabel('Effective date',{exact:true}).fill('2020-01-01');await page.getByLabel('Reason for change',{exact:true}).fill(reason);const response=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/payroll/settings'&&r.request().method()==='POST');await page.getByRole('button',{name:'Save pay periods',exact:true}).focus();await page.keyboard.press('Enter');expect((await response).status()).toBe(200);await ready();};
    await login('QAOWNER');await page.getByRole('link',{name:'Settings',exact:true}).first().click();await page.waitForURL(app.url+'/app/settings');const link=page.getByRole('link',{name:/Pay periods and access/});await link.focus();await page.keyboard.press('Enter');await page.waitForURL(app.url+'/app/settings/payroll');await ready();
    for(const name of ['paydayOffset','prepare','publish','reminders','bankProfile','sourceProvider','exceptionLanguage'])expect(await page.locator(`[name="${name}"]`).count()).toBe(0);
    if(engine==='chromium'){
     expect((await api()).revisions).toHaveLength(0);await savePeriod('Fictional external period setup');const saved=await api();expect(saved.revisions[0].preferences.schedule.frequency).toBe('WEEKLY');expect(saved.revisions[0].preferences.automation).toEqual({prepare:false,publish:false,reminders:false,reminderLeadDays:[]});checks.push('New external workspace saves real pay period revision without enabling automation');
     const original=saved.revisions[0],legacy={...original,revision:2,reason:'Retained fictional legacy settings',preferences:{...original.preferences,language:'es',sourceProvider:'OTHER',bankProfile:'NEUTRAL_UNVERIFIED',bankChannel:'OTHER',schedule:{...original.preferences.schedule,paydayOffsetDays:5},automation:{prepare:true,publish:true,reminders:true,reminderLeadDays:[2]}}};
     await q("INSERT INTO payroll_setting_revisions(workspace_id,revision,effective_from,payload) VALUES('workspace-fuel',2,'2020-01-01',$1::jsonb)",[JSON.stringify(legacy)]);
    }
    await page.goto(app.url+'/app/settings/payroll?open=setup');await ready();expect(await page.locator('#payroll-setup').count()).toBe(0);
    const legacy=page.locator('details').filter({has:page.getByText('Earlier payroll settings',{exact:true})});await legacy.locator('summary').focus();await legacy.locator('summary').press('Enter');await page.getByText('Previously queued payroll work is not canceled and may still finish. Review outstanding jobs before changing how you use payroll.',{exact:true}).waitFor();
    const before=await api();await savePeriod('Fictional external period edit '+engine);const after=await api();expect(after.revisions[0].preferences).toEqual({...before.revisions[0].preferences,schedule:{...before.revisions[0].preferences.schedule,frequency:'WEEKLY',anchorDate:'2020-01-06'}});expect(after.revisions.slice(1)).toEqual(before.revisions);checks.push(engine+': direct setup link stays external; real save preserves every legacy preference and old revision');
    const history=page.locator('details').filter({has:page.getByText('Change history',{exact:true})});await history.locator('summary').click();await page.getByText('Retained fictional legacy settings',{exact:true}).waitFor();
    const access=page.locator('details').filter({has:page.getByText('Payroll access',{exact:true})});await access.locator('summary').click();await page.getByLabel('Grant recipient',{exact:true}).selectOption('EXT-M');
    await page.getByRole('checkbox',{name:'Review payroll amounts and documents',exact:true}).check();await page.locator('input[name="scopeLocations"][value="loc-1"]').check();await page.getByLabel('Access change reason',{exact:true}).fill('Fictional finite external payroll review scope');
    const grantResponse=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/payroll/settings'&&r.request().method()==='POST');await page.getByRole('button',{name:'Save payroll access',exact:true}).click();expect((await grantResponse).status()).toBe(200);
    const granted=(await api()).grants.find((g:any)=>g.employeeId==='EXT-M');expect(granted.review).toBe(true);expect(granted.approve).toBe(false);expect(granted.locationIds).toEqual(['loc-1']);checks.push(engine+': real finite Manager payroll review grant saved without approval authority');
    await ready();
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:1000});const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));expect(size.scroll).toBeLessThanOrEqual(width+2);geometry.push({engine,...size});const path=resolve(evidence,engine+'-'+width+'.png');await page.screenshot({path,fullPage:true});captures.push(path);}
    await page.setViewportSize({width:390,height:1000});await page.evaluate(()=>document.documentElement.style.fontSize='200%');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);const zoom=resolve(evidence,engine+'-390-200text.png');await page.screenshot({path:zoom,fullPage:true});captures.push(zoom);
    await page.addScriptTag({content:runtime('axe-core').source});const axe=await page.evaluate(async()=>{const result=await (window as any).axe.run(document.querySelector('.c-pset'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return result.violations.map((v:any)=>({id:v.id,nodes:v.nodes.map((n:any)=>n.target)}));});expect(axe).toEqual([]);checks.push(engine+': Settings hub, four widths,200%text, keyboard period save, access picker and scoped axe');
    await context.close();
    const manager=await browser.newContext({serviceWorkers:'block'}),mp=await manager.newPage();await mp.goto(app.url+'/login');await mp.getByLabel('Employee ID',{exact:true}).fill('EXT-M');await mp.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);await mp.getByRole('button',{name:'Sign in',exact:true}).click();await mp.waitForURL(app.url+'/app');await mp.goto(app.url+'/app/settings/payroll');await mp.getByText('Settings are for Owners',{exact:true}).waitFor();expect((await manager.request.get(app.url+'/api/payroll/settings',{headers:{'x-nevora-payroll':'1'}})).status()).toBe(403);checks.push(engine+': Manager deep link/read denied; Owner configuration authority unchanged');await manager.close();
   }finally{await browser.close();}
  }
  expect(errors).toEqual([]);complete=true;
 }finally{await app.close();await writeFile(resolve(evidence,'results.json'),JSON.stringify({complete,checks,errors,captures,geometry},null,2));}
},360000);
