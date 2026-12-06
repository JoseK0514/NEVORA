import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';

const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??new URL('../tools/ci-browser-runtime/package.json',import.meta.url));
const css=(await Promise.all(['portal-design-system.css','corp-shell.css'].map(file=>readFile(new URL('../src/app/app/'+file,import.meta.url),'utf8')))).join('\n');
test('viewport changes stay immediate while deliberate sidebar motion respects reduced motion',async()=>{
 const browser=await runtime('playwright').chromium.launch({headless:true});
 try{
  for(const reducedMotion of ['no-preference','reduce']){
   const page=await browser.newPage({viewport:{width:1024,height:900},reducedMotion});
   await page.setContent('<style>'+css+'</style><div class="app-shell nevora-portal" data-nv-corp><aside class="sidebar"></aside><main>Fictional queue</main></div>');
   const gridMotion=()=>page.locator('.app-shell').evaluate(element=>{const style=getComputedStyle(element),properties=style.transitionProperty.split(',').map(value=>value.trim()),durations=style.transitionDuration.split(',').map(value=>parseFloat(value));return properties.some((property,index)=>['all','grid-template-columns'].includes(property)&&durations[index%durations.length]>0);});
   assert.equal(await gridMotion(),false,'Viewport-only layout must not animate behind the sidebar');
   await page.setViewportSize({width:1440,height:900});
   assert.equal(await gridMotion(),false,'Crossing the desktop breakpoint must remain immediate');
   await page.locator('.app-shell').evaluate(element=>element.setAttribute('data-sidebar-motion','collapse'));
   assert.equal(await gridMotion(),reducedMotion==='no-preference','Explicit toggle keeps motion only when permitted');
   await page.locator('.app-shell').evaluate(element=>element.removeAttribute('data-sidebar-motion'));
   assert.equal(await gridMotion(),false,'Clearing the explicit toggle restores immediate resizing');
   await page.close();
  }
 }finally{await browser.close();}
});
