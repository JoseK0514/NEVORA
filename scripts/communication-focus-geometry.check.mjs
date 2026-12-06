import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {waitForCommunicationFocus} from './communication-focus-geometry.mjs';
const runtime=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??new URL('../tools/ci-browser-runtime/package.json',import.meta.url));
const playwright=runtime('playwright');
for(const engine of ['chromium','webkit'])test(`${engine}: acknowledgement geometry waits for visibility without moving focus or waiving clipping`,async()=>{
 const browser=await playwright[engine].launch();
 try{
  const page=await browser.newPage({viewport:{width:1024,height:1000}});
  await page.setContent('<style>body{margin:0}.mobile-header{position:fixed;top:0;height:64px;width:100%}button{position:fixed;height:52px;top:949.546875px}#other{top:100px}</style><header class="mobile-header"></header><button id="ack">Confirm I read it</button><button id="other">Other action</button>');
  const action=page.locator('#ack');await action.focus();
  assert((await action.boundingBox()).y+52>1000,'Regression starts with the actual CI clipping geometry');
  await assert.rejects(waitForCommunicationFocus(page,action,{timeout:120}),/Timeout/,'Persistently clipped action must fail');
  await page.evaluate(()=>setTimeout(()=>document.querySelector('#ack').style.top='931.546875px',80));
  const observed=await waitForCommunicationFocus(page,action,{timeout:1000});
  assert(observed.active&&observed.top>=observed.minimum&&observed.bottom<=observed.maximum);
  assert.equal(observed.bottom,983.546875);
  await page.locator('#other').focus();
  await assert.rejects(waitForCommunicationFocus(page,action,{timeout:120}),/Timeout/,'Visible but unfocused action must fail');
  assert.equal(await page.locator('#other').evaluate(e=>e===document.activeElement),true,'Observer does not steal focus');
  await action.focus();await action.evaluate(e=>e.style.top='20px');
  await assert.rejects(waitForCommunicationFocus(page,action,{timeout:120}),/Timeout/,'Fixed header occlusion must fail');
 }finally{await browser.close();}
});
