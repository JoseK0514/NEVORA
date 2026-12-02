import {accessTargetHeights} from "./access-target-geometry";
import {it,expect} from '@rstest/core';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {createOwnedNextApp} from './owned-next-app';

function desktopBrandGeometry() {
 const panel = document.querySelector('.q-auth__brand');
 const proof = panel?.querySelector('.q-auth__proof');
 const title = panel?.querySelector('.q-auth__line');
 if (!panel || !proof || !title) throw Error('Expected desktop brand panel, title and proof');
 const bounds = panel.getBoundingClientRect();
 const proofBounds = proof.getBoundingClientRect();
 const range = document.createRange();
 range.selectNodeContents(title);
 return {
  proofInside: proofBounds.height > 0 && proofBounds.bottom <= bounds.bottom + 1,
  titleInside: [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1),
  documentFits: document.documentElement.scrollWidth <= innerWidth + 1,
 };
}

it('keeps one mobile Access presentation in short touch landscape and preserves unsent fields through rotation',async()=>{
 const root=process.env.NEVORA_MOBILE_ACCESS_EVIDENCE;if(!root)throw Error('Select external NEVORA_MOBILE_ACCESS_EVIDENCE');
 const evidence=join(root,'landscape');await mkdir(evidence,{recursive:true});
 const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const app=await createOwnedNextApp(evidence,{mobileAccessEnabled:true,mobileSupportEnabled:true,pinDevTypeReferences:true});
 const failures:unknown[]=[],measurements:unknown[]=[],rotations:unknown[]=[],desktopBrand:unknown[]=[];let complete=false;
 try{
  for(const engine of ['chromium','webkit','firefox']){
   const browser=await runtime[engine].launch({headless:true});
   try{
    const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,...(engine==='firefox'?{}:{isMobile:true}),reducedMotion:'reduce',serviceWorkers:'block'});
    await context.route('**/*',async(route:{request():{url():string};abort(reason?:string):Promise<void>;continue():Promise<void>})=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==app.url)await route.abort('blockedbyclient');else await route.continue();});
    const page=await context.newPage();page.setDefaultTimeout(15000);
    page.on('pageerror',(error:Error)=>failures.push({engine,error:error.message}));
    await context.addInitScript(()=>{addEventListener('error',()=>{document.documentElement.dataset.accessWindowError='true';});addEventListener('unhandledrejection',()=>{document.documentElement.dataset.accessWindowError='true';});});
    for(const theme of ['light','dark'])for(const scale of [100,200])for(const path of ['/welcome','/login','/forgot-access','/reset-access','/activate','/access-help','/access-help/email','/access-help/invitation','/access-help/support','/access-help/owner-contact']){
     expect((await page.goto(app.url+path))?.status()).toBe(200);await page.locator('#mobile-access-page').waitFor();await page.locator('.ma-header:visible').waitFor();if(['/login','/forgot-access','/reset-access','/activate'].includes(path))await page.locator('.ma-card:visible').waitFor();if(path==='/activate'){await page.locator('.ma-card .ma-actions a[href="/access-help/invitation"]:visible').waitFor();await page.locator('.ma-outside a[href="/login"]:visible').waitFor();}
     if(path==='/reset-access')await page.locator('.ma-card #reset-proof:not(:disabled)').waitFor();
     await page.evaluate(({theme,scale}:{theme:string;scale:number})=>{localStorage.setItem('nv-theme',theme);document.documentElement.dataset.theme=theme;(window as Window&{__nvApplyTheme?:()=>void}).__nvApplyTheme?.();document.documentElement.style.fontSize=scale+'%';scrollTo(0,0);},{theme,scale});
     // The public header/card may precede the page's hydrated heading. Require
     // the operative heading before taking the unchanged one-page geometry sample.
     await page.getByRole('heading',{level:1}).filter({visible:true}).waitFor();
     const sample=await page.evaluate(()=>{
      const visible=(selector:string)=>[...document.querySelectorAll<HTMLElement>(selector)].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
      const heading=visible('h1')[0]?.getBoundingClientRect(),primary=visible('.ma-actions > .q-btn')[0]?.getBoundingClientRect();
      return {coarse:matchMedia('(pointer:coarse)').matches,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),mobileHeaders:visible('.ma-header').length,desktopHeaders:visible('.ma-desktop').length,cards:visible('.ma-card').length,cardBorder:parseFloat(getComputedStyle(visible('.ma-card')[0]??document.body).borderTopWidth),cardShadow:getComputedStyle(visible('.ma-card')[0]??document.body).boxShadow,forms:visible('form').length,headings:visible('h1').length,headingTop:heading?.top,headingBottom:heading?.bottom,primaryBottom:primary?.bottom,targets:visible('.ma-language,.q-btn').map(el=>el.getBoundingClientRect().height),windowError:document.documentElement.dataset.accessWindowError==='true'};
     });
     // Phase5 keeps recovery/sign-in help as text links; they are still required interactive targets.
     const targets=page.locator('.ma-language:visible,.q-btn:visible,.q-auth__links a:visible');
     sample.targets=await targets.evaluateAll(accessTargetHeights);
     measurements.push({engine,theme,scale,path,...sample});
     const check=(ok:boolean,reason:string)=>{if(!ok)failures.push({engine,theme,scale,path,reason,sample});};
     check(sample.coarse,'Native pointer must be coarse');check(sample.overflow<=1,'No sideways document scroll');check(sample.mobileHeaders===1&&sample.desktopHeaders===0,'Exactly one mobile header');check(sample.headings===1&&sample.forms<=1,'One operative page and at most one form');check(!sample.windowError,'No window exceptions');
     check(sample.targets.every((height:number)=>height>=44),'44px interactive targets');
     if(path==='/reset-access'){check(sample.cards===1&&sample.forms===1,'Exactly one hydrated mobile reset form');check(sample.targets.length===3,'Reset keeps its language, reset and recovery-code controls');}
     if(path==='/activate'){check(sample.cards===1,'Exactly one hydrated activation card');check(sample.targets.length===3,'Activation keeps its language, invitation-help and sign-in controls');}
     if(['/login','/forgot-access'].includes(path))check(sample.cards===1&&(sample.cardBorder>=1||sample.cardShadow!=='none'),'Approved mobile form card must remain active');
     if(path==='/welcome'){check((sample.headingTop??Infinity)<390,'Welcome heading starts in viewport');if(scale===100)check((sample.primaryBottom??Infinity)<=390,'Welcome sign-in action fits the first viewport');}
     if(path==='/login'){await page.locator('#login-employee-id').focus();await page.keyboard.press('Tab');check(await page.locator('#login-password').evaluate((el:HTMLElement)=>el===document.activeElement),'Native keyboard reaches password');check(await page.locator('#login-password').evaluate((el:HTMLElement)=>parseFloat(getComputedStyle(el).outlineWidth)>=2),'Keyboard focus stays visible');await page.evaluate(()=>scrollTo(0,0));}
     if(['/welcome','/login','/forgot-access'].includes(path))await page.screenshot({path:join(evidence,engine+'-'+theme+'-'+scale+path.replaceAll('/','-')+'.png'),fullPage:false});
    }
    for(const path of ['/login','/forgot-access']){
     await page.setViewportSize({width:390,height:844});await page.goto(app.url+path);await page.locator('.ma-card').waitFor();
     const fields=path==='/login'?[['login-employee-id','FICTIONAL-ROTATION'],['login-password','Unsent fixture only 123!']]:[['recovery-employee-id','FICTIONAL-ROTATION'],['recovery-email','rotation@example.invalid']];
     for(const [id,value]of fields)await page.locator('#'+id).fill(value);
     for(const viewport of [{width:844,height:390},{width:1440,height:900},{width:320,height:844},{width:390,height:844}]){
      await page.setViewportSize(viewport);
      try {
       await expect.poll(()=>page.evaluate(()=>{
        const card=document.querySelector<HTMLElement>('.ma-card');if(!card)return false;
        const style=getComputedStyle(card);return parseFloat(style.borderTopWidth)>=1||style.boxShadow!=='none';
       }),{timeout:2000}).toBe(viewport.width<=767||viewport.height<=500);
      } catch {
       failures.push({engine,path,viewport,reason:'Form presentation did not follow rotation'});
      }
      for(const [id,value]of fields){expect(await page.locator('#'+id).count()).toBe(1);expect(await page.locator('#'+id).inputValue()).toBe(value);}
      expect(await page.locator('form:visible').count()).toBe(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);rotations.push({engine,path,viewport,fieldsPreserved:true});
     }
    }
    await context.close();
    if (engine === 'chromium') {
     const desktop = await browser.newContext({serviceWorkers: 'block'});
     try {
      const page = await desktop.newPage();
      for (const viewport of [{width: 1024, height: 640}, {width: 1280, height: 600}]) {
       await page.setViewportSize(viewport);
       for (const lang of ['en', 'es']) {
        await desktop.addCookies([{name: 'nv-lang', value: lang, url: app.url}]);
        for (const path of ['/login', '/forgot-access', '/reset-access', '/activate']) {
         expect((await page.goto(app.url + path))?.status()).toBe(200);
         await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%';
          await document.fonts.ready;
         });
         const geometry = await page.evaluate(desktopBrandGeometry);
         const sample = {viewport, lang, path, ...geometry};
         desktopBrand.push(sample);
         if (!geometry.proofInside || !geometry.titleInside || !geometry.documentFits) failures.push(sample);
        }
       }
      }
     } finally {
      await desktop.close();
     }
    }
   }finally{await browser.close();}
  }
  expect(failures).toEqual([]);complete=true;
 }finally{await writeFile(join(evidence,'results.json'),JSON.stringify({complete,scope:'Owned local public Access pages, native touch and desktop contexts, no submitted credentials/provider delivery',measurements,rotations,desktopBrand,failures},null,2));await app.close();}
},360000);
