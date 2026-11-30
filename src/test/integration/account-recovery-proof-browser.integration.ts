import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createOwnedNextApp} from './owned-next-app';
import {seedOwnedApp,seedOwnedScenarioOwner,TEST_PASSWORD} from './owned-app-fixture';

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
     await expect.poll(()=>proof().inputValue()).toBe(a);
     await password().fill('Fictional original password 123!');await confirm().fill('Fictional original password 123!');
     await page.locator('form button[type="submit"]:visible').click();
     await page.waitForFunction(()=>((window as Window&{__resetWire?:{calls:unknown[]}}).__resetWire?.calls.length)===1);
     await page.evaluate((token:string)=>{location.hash='proof='+token;},b);
     await expect.poll(()=>proof().inputValue()).toBe(b);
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
 const cells:{engine:string;width:number}[]=[];
 try{
  await seedOwnedApp(app.database.executor);
  const original=TEST_PASSWORD, next='quiet Cafe\u0301  beneath summer stars';
  for(const [engine,width] of [['chromium',1440],['webkit',390]] as const){
   const id=await seedOwnedScenarioOwner(app.database.executor,'PW'+engine.toUpperCase());
   const browser=await runtime[engine].launch({headless:true});
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   try{
    const page=await context.newPage();page.setDefaultTimeout(25_000);
    let stage='sign in';
    const errors:string[]=[];page.on('pageerror',(error:Error)=>errors.push(stage+' '+error.message));
    const signIn=async(password:string)=>{
     await page.getByLabel('Employee ID',{exact:true}).fill(id);
     await page.getByLabel('Password',{exact:true}).fill(password);
     await page.getByRole('button',{name:'Sign in',exact:true}).click();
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
    await page.getByRole('link',{name:'Change password',exact:true}).click();
    await page.getByRole('heading',{name:'Change password',exact:true}).waitFor();
    await expect.poll(()=>page.getByLabel('Current password',{exact:true}).isEnabled()).toBe(true);
    const current=page.getByLabel('Current password',{exact:true}),fresh=page.getByLabel('New password',{exact:true});
    const confirm=page.getByLabel('Confirm new password',{exact:true});
    expect(await page.getByRole('link',{name:'Cancel',exact:true}).getAttribute('href')).toBe('/app/profile');
    expect(await current.getAttribute('autocomplete')).toBe('current-password');
    expect(await fresh.getAttribute('autocomplete')).toBe('new-password');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.screenshot({path:join(evidence,engine+'-'+width+'.png'),fullPage:true});
    stage='edit form';
    await page.getByRole('button',{name:'Show current password',exact:true}).click();
    expect(await current.getAttribute('type')).toBe('text');
    await page.getByRole('button',{name:'Show current password',exact:true}).press('Space');
    expect(await current.getAttribute('type')).toBe('password');
    await current.fill('Incorrect fictional password');
    await fresh.fill(next);await confirm.fill(next+' extra');
    const save=page.getByRole('button',{name:'Change password',exact:true});
    await save.click();
    await page.getByRole('alert').filter({hasText:'The new passwords don’t match.'}).waitFor();
    expect(await confirm.evaluate((node:HTMLElement)=>document.activeElement===node)).toBe(true);
    await confirm.fill(next);await save.click();
    await page.getByRole('alert').filter({hasText:'Your current password is incorrect.'}).waitFor();
    expect(await current.inputValue()).toBe('');
    stage='save change';
    await current.fill(original);
    await fresh.fill(original+' ');await confirm.fill(original+' ');await save.click();
    await page.getByRole('alert').filter({hasText:'Choose a password different from your current one.'}).waitFor();
    await fresh.fill(next);await confirm.fill(next.normalize('NFC'));await save.click();
    await page.getByRole('heading',{name:'Password changed',exact:true}).waitFor();
    stage='return to sign in';
    await page.getByRole('link',{name:'Sign in',exact:true}).click();
    stage='verify credentials';
    await page.waitForURL((url:URL)=>url.pathname==='/login');
    await page.getByRole('status').filter({hasText:'Password updated'}).waitFor();
    expect(await page.getByText('You were signed out to keep your account safe').count()).toBe(0);
    await page.screenshot({path:join(evidence,engine+'-'+width+'-sign-in.png'),fullPage:true});
    await signIn(original);
    await page.waitForURL((url:URL)=>url.pathname==='/login'&&url.searchParams.has('error'));
    await signIn(engine==='chromium'?next.normalize('NFC'):next);await page.waitForURL(app.url+'/app');
    expect(errors).toEqual([]);
    cells.push({engine,width});
   }finally{await context.close();await browser.close();}
  }
 }finally{
  await app.close();
  await writeFile(join(evidence,'results.json'),JSON.stringify({complete:cells.length===2,cells},null,2));
 }
},180_000);
