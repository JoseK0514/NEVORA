import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createNavigationTouchObserver,waitForEmployeeNavigationRead} from './employee-navigation-readiness.mjs';
const runtime=createRequire(resolve(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE)),pw=runtime('playwright');
const evidence=resolve(process.env.NAVIGATION_READINESS_EVIDENCE);await mkdir(evidence,{recursive:true});
const meta='<meta name="viewport" content="width=device-width,initial-scale=1">';
let releaseBody,readStarted;
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://fixture');
 if(url.pathname==='/read'){res.writeHead(200,{'content-type':'application/json'});res.write('{"state":');releaseBody=()=>res.end('"ready"}');readStarted?.();return;}
 res.writeHead(200,{'content-type':'text/html'});
 if(url.pathname.startsWith('/app/')){
  const attr=url.pathname==='/app/exchange'&&!url.searchParams.has('open')?'data-exchange-state':'data-requests-state';
  res.end(meta+`<section ${attr}="${url.searchParams.get('state')??'loading'}"></section><button id="start">Start delayed reader</button><script>document.querySelector('button').onclick=()=>fetch('/read').then(r=>r.json()).then(r=>document.querySelector('section').setAttribute('${attr}',r.state));</script>`);return;
 }
 res.end(meta+(url.pathname==='/next'||url.pathname==='/wrong'?'<h1>New document</h1>':'<a id="next" href="/next" style="display:block;width:160px;height:60px">Schedule</a><a id="wrong" href="/wrong" style="display:block;width:160px;height:60px">Other</a>'));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin=`http://127.0.0.1:${server.address().port}`,results=[];
try{for(const engine of ['webkit','chromium']){
 const browser=await pw[engine].launch();
 try{
  for(const mode of ['document','client','synthetic','wrong-target']){
   const page=await browser.newPage({viewport:{width:430,height:1000},isMobile:true,hasTouch:true});await page.goto(origin);
   const observe=await createNavigationTouchObserver(page),link=page.locator('#next');
   await link.evaluate(element=>element.addEventListener('touchstart',()=>{window.legacyTouch=true;}));
   if(mode==='client')await link.evaluate(element=>element.addEventListener('click',event=>{event.preventDefault();history.pushState({},'',element.href);}));
   let proof,error;
   try{proof=await observe(link,async()=>{
    if(mode==='synthetic')await link.dispatchEvent('touchstart');
    else if(mode==='wrong-target'){await page.locator('#wrong').tap();await page.waitForURL('**/wrong');}
    else{await link.tap();await page.waitForURL('**/next');}
   },{timeout:300});}catch(e){error=String(e);}
   const legacy=await page.evaluate(()=>window.legacyTouch===true);
   if(mode==='document'||mode==='client'){assert.equal(proof?.trusted,true);assert.equal(proof.href,'/next');assert.equal(error,undefined);if(mode==='document')assert.equal(legacy,false,'The old window flag is gone despite a real trusted touch');}
   else{assert.match(error,/Native mobile navigation dispatched touchstart/);assert.equal(proof,undefined);}
   results.push({engine,control:'touch',mode,proof,error,legacyWindowEvidence:legacy});await page.close();
  }
  for(const kind of ['exchange','openShifts','hub']){
   const path=kind==='hub'?'/app/requests/hub':kind==='openShifts'?'/app/exchange?open=1':'/app/exchange';
   const page=await browser.newPage();await page.goto(origin+path);let settled=false;
   const ready=waitForEmployeeNavigationRead(page,kind).finally(()=>{settled=true;});await page.waitForLoadState('networkidle');assert.equal(settled,false,'Idle network before the reader starts is not ready');
   const started=new Promise(done=>{readStarted=done;});await page.locator('#start').click();await started;assert.equal(settled,false,'Held real response body is not ready');releaseBody();const result=await ready;assert.equal(result.state,'ready');results.push({engine,control:'read',kind,mode:'delayed-start-held-body',oldNetworkIdleAccepted:true,result});await page.close();
   for(const state of ['paused','unavailable','denied']){
    const denied=await browser.newPage();await denied.goto(origin+path+(path.includes('?')?'&':'?')+'state='+state);await assert.rejects(waitForEmployeeNavigationRead(denied,kind,{timeout:200}));results.push({engine,control:'read',kind,mode:state,rejected:true});await denied.close();
   }
  }
 }finally{await browser.close();}
}}finally{server.close();await writeFile(join(evidence,'controls.json'),JSON.stringify(results,null,2));}
console.log(JSON.stringify({passed:true,cells:results.length}));
