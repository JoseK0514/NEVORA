import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {archiveBreak,breakLists,breakTypeRow} from './clocker-break-editor.mjs';
import {schedulerControl} from './attention-intent-readiness.check.mjs';
import {captureSource,assertSourceUnchanged,externalEvidence} from './phase-e-owned.mjs';

const source=resolve(process.cwd()),custody=captureSource(source,process.env.PHASE_C_EXPECTED_SHA);
const evidence=externalEvidence(source,process.env.PHASE_C_EVIDENCE_DIR);
const project=createRequire(join(source,'package.json')),runtime=createRequire(join(source,'tools/ci-browser-runtime/package.json'));
const pw=runtime('playwright'),component=await readFile('src/components/clocker-break-types.tsx');
const formStyles=(await Promise.all([
 'src/app/b-tokens.css','src/components/corp/corp.css','src/app/app/premium-wave-c.css','src/app/app/settings/settings-b.css',
].map(path=>readFile(path,'utf8')))).join('\n');
assert.equal(runtime('playwright/package.json').version,'1.62.1');
const bundle=await project('esbuild').build({
 stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{ClockerBreakTypes}from'./src/components/clocker-break-types';
 const active=new URLSearchParams(location.search).get('active')==='1';
 const type={id:'ui-rest',name:'Fixture rest',category:'REST',targetMinutes:15,active,version:1};
 const other={...type,id:'other-break',name:'Other fictional break'};
 async function action(data){
  window.fixtureInput=Object.fromEntries(data);window.fixtureCalls=(window.fixtureCalls??0)+1;
  const result=await new Promise(resolve=>{window.resolveFictionalAction=resolve;});window.fictionalActionSettled=true;return result;
 }
 createRoot(document.getElementById('root')).render(<ClockerBreakTypes initialTypes={[type,other]} action={action}/>);`,resolveDir:source,loader:'tsx'},
 bundle:true,write:false,outdir:join(source,'.break-filter-fixture'),platform:'browser',format:'iife',jsx:'automatic',loader:{'.css':'empty','.module.css':'local-css'},
 define:{'process.env.NODE_ENV':'"development"','process.env':'{}'},
 plugins:[{name:'fictional-framework-boundaries',setup(build){
  build.onResolve({filter:/^next\/(link|image|navigation)$/},args=>({path:args.path,namespace:'fixture'}));
  build.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='next/navigation'
   ?'export const usePathname=()=>"/fixture";export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({refresh(){},push(){},replace(){},back(){},prefetch(){}});'
   :args.path==='next/link'
    ?'import React from "react";export const useLinkStatus=()=>({pending:false});export default function Link({children,...props}){return React.createElement("a",props,children);}'
    :'import React from "react";export default function Image(props){return React.createElement("img",props);}',loader:'js',resolveDir:source}));
 }}],
});
// The Settings frame owns the break editor styles. Serve the real styles beside the mounted fixture.
assert.equal(bundle.outputFiles.length,2,'Expected the mounted fixture script and its CSS modules');
const javascript=bundle.outputFiles.find(file=>file.path.endsWith('.js'));
const moduleStyles=bundle.outputFiles.find(file=>file.path.endsWith('.css'));
assert(javascript?.contents.length,'Mounted fixture JavaScript must be present');
assert(moduleStyles?.contents.length,'Real CSS module styles must be present');
const server=createServer((request,response)=>{
 response.setHeader('Cache-Control','no-store');
 if(request.url==='/bundle.js'){response.setHeader('Content-Type','text/javascript');response.end(javascript.contents);return;}
 if(request.url==='/form.css'){response.setHeader('Content-Type','text/css; charset=utf-8');response.end(formStyles+'\n'+moduleStyles.text);return;}
 response.setHeader('Content-Type','text/html; charset=utf-8');response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fictional break filter rendering control</title><link rel="stylesheet" href="/form.css"><script>'+schedulerControl+'</script></head><body><div class="app-shell nevora-portal" data-nv-b><main class="c-page c-setb" id="root"></main></div><script src="/bundle.js"></script></body></html>');
});
await new Promise(ready=>server.listen(0,'127.0.0.1',ready));
const origin=`http://127.0.0.1:${server.address().port}`,results=[];
try{for(const engine of ['chromium','webkit']){
 const browser=await pw[engine].launch({headless:true});
 try{for(const {operation,holdUntilTimeout} of [{operation:'Archive'},{operation:'Reactivate'},{operation:'Reactivate',holdUntilTimeout:true}]){
  const result={engine,operation,holdUntilTimeout:Boolean(holdUntilTimeout),status:'failed',observations:[]};results.push(result);
  let context,page,change,settled=false,outcome;const errors=[];
  try{
   context=await browser.newContext();let externalRequests=0;
   await context.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){externalRequests++;return route.abort();}return route.continue();});
   page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
   await page.goto(origin+'/?active='+(operation==='Archive'?'1':'0'));
   await breakTypeRow(page).waitFor();
   const frames=()=>page.evaluate(()=>new Promise(ready=>requestAnimationFrame(()=>requestAnimationFrame(ready))));
   result.phase='start actual driver';
   const started=performance.now();
   change=archiveBreak(page,operation,holdUntilTimeout?200:15000).then(()=>{settled=true;outcome={ok:true};},error=>{settled=true;outcome={ok:false,name:error.name,message:error.message};});
   result.phase='await fictional action';
   await page.waitForFunction(()=>typeof window.resolveFictionalAction==='function');await frames();
   const nextActive=operation==='Reactivate';
   await page.evaluate(active=>{
    window.holdReactTasks=true;
    window.resolveFictionalAction({ok:true,breakType:{id:'ui-rest',name:'Fixture rest',category:'REST',targetMinutes:15,active,version:2}});
   },nextActive);
   result.phase='await held React commit after native dialog closure';
   await page.waitForFunction(()=>window.fictionalActionSettled&&window.heldReactTasks.length>0&&!document.querySelector('dialog').open);
   assert(await page.evaluate(()=>window.reactChannels>0));
   await frames();
   const [priorList,nextList]=breakLists(operation).map(name=>page.getByRole('list',{name,exact:true}));
   const rows=await breakTypeRow(priorList).count();
   assert.equal(rows,1,'The actual component closes its dialog before React commits the new filtered rows');
   result.observations.push({phase:'Action returned, native dialog closed, real React rendering held',rows,settled,outcome});
   assert.deepEqual(await page.evaluate(()=>window.fixtureInput),{id:'ui-rest',expectedVersion:'1',name:'Fixture rest',category:'REST',targetMinutes:'15',active:String(nextActive)});
   assert.equal(await page.evaluate(()=>window.fixtureCalls),1);
   if(holdUntilTimeout){
    await change;
    assert.equal(outcome?.ok,false);assert.equal(outcome?.name,'TimeoutError');assert.match(outcome.message,/detached/);
    assert.equal(await breakTypeRow(priorList).count(),1,'A permanently uncommitted row remains a fatal failure');
    const elapsedMs=Math.round(performance.now()-started);assert(elapsedMs>=200&&elapsedMs<5000);
    assert.equal(externalRequests,0);assert.deepEqual(errors,[]);
    result.observations.push({phase:'A closed dialog with no filtered-row commit fails within its deadline',rowRemovalTimeoutMs:200,elapsedMs,outcome});
    result.status='passed';continue;
   }
   assert.equal(settled,false,'The driver must wait for the real filtered-row commit after native dialog closure');
   await page.evaluate(()=>window.releaseReactTasks());await change;
   assert.deepEqual(outcome,{ok:true});assert.equal(await breakTypeRow(priorList).count(),0);
   assert.equal(await breakTypeRow(priorList,'other-break').count(),1,'Another row in the prior list stays present');
   assert.equal(await breakTypeRow(nextList).count(),1);
   assert.equal(await breakTypeRow(nextList,'other-break').count(),0,'Only the changed row moves');
   assert.equal(externalRequests,0);assert.deepEqual(errors,[]);
   result.observations.push({phase:'Actual React commit moves only the changed row to its new list',rowsInPriorList:0,rowsInNewList:1,actionCalls:1});
   result.status='passed';
  }catch(error){result.failure={name:error.name,message:error.message};result.diagnostic={settled,outcome,errors,state:page&&!page.isClosed()?await page.evaluate(()=>({actionCalls:window.fixtureCalls,actionSettled:window.fictionalActionSettled,channels:window.reactChannels,held:window.heldReactTasks?.length,dialogOpen:document.querySelector('dialog')?.open,text:document.body.innerText})).catch(()=>null):null};}
  finally{
   if(page&&!page.isClosed())await page.evaluate(()=>window.releaseReactTasks?.()).catch(()=>{});
   await change;await context?.close();
   console.log(JSON.stringify({engine,operation,status:result.status,failure:result.failure,diagnostic:result.diagnostic,observations:result.observations}));
  }
 }}finally{await browser.close();for(const result of results.filter(value=>value.engine===engine))result.browserClosed=!browser.isConnected();}
}}finally{await new Promise(ready=>server.close(ready));}
assertSourceUnchanged(source,custody);
const passed=results.length===6&&results.every(result=>result.status==='passed'&&result.browserClosed);
const report={checkpoint:custody.checkpoint,tree:custody.tree,sourceClean:true,sourceUnchanged:true,status:passed?'passed':'failed',componentSha256:createHash('sha256').update(component).digest('hex'),formStylesSha256:createHash('sha256').update(formStyles).digest('hex'),react:project('react/package.json').version,results,limitations:['Actual component, form stylesheet and React scheduler with fictional action/framework boundaries; not real Next/PostgreSQL acceptance or visual certification.','The full authenticated Clocker browser regression remains mandatory.']};
await writeFile(join(evidence,'clocker-break-filter-readiness-custody.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));if(!passed)process.exitCode=1;
