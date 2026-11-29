/** Isolated component fixture: no session, API, database or customer records. */
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(root+'package.json');
const {build}=require('esbuild');
const {chromium,webkit}=createRequire(root+'tools/ci-browser-runtime/package.json')('playwright');
const out=process.argv[2];assert(out,'Supply an evidence directory');await mkdir(out,{recursive:true});
const baseline=process.argv.includes('--before');
const styles=[resolve(root,'src/components/quiet/quiet.css')];
for(const entry of ['src/app/layout.tsx','src/app/app/layout.tsx']) {
 const body=await readFile(root+entry,'utf8');
 for(const m of body.matchAll(/import\s+["']([^"']+\.css)["']/g)) styles.push(m[1].startsWith('@/')?resolve(root,'src',m[1].slice(2)):resolve(root,dirname(entry),m[1]));
}
const bundle=await build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {Timecards} from './src/components/timecards';
import {PortalLangProvider} from './src/lib/i18n/portal-lang';
${styles.map(p=>`import ${JSON.stringify(p)};`).join('\n')}
const period={startDate:'2026-11-23',endDate:'2026-11-29'};
const query=new URLSearchParams(location.search),open=query.has('open');
const observedAt=open?'2026-11-29T12:00:00Z':'2026-11-30T12:00:00Z';
const card=(id)=>({source:{...period,employeeId:id,employeeName:'Fictional '+id,timeZone:'America/Puerto_Rico',pendingCorrections:0,entries:[],corrections:[]},state:'DRAFT',revision:0,sourceHash:'a'.repeat(32),history:[]});
const approved=card('Approved');approved.state='APPROVED';approved.revision=1;approved.history=[{operationId:'22222222-2222-4222-8222-222222222222',revision:1,action:'APPROVE',occurredAt:'2026-11-30T12:00:00Z',actorName:'Fictional reviewer',note:null,sourceHash:approved.sourceHash,snapshot:approved.source}];
const missing=card('Missing');missing.source.shiftOutcomes=[{assignmentId:'A1',locationId:'L1',date:'2026-11-24',status:'UNRESOLVED'}];
const cards=open?[missing,card('Zero1')]:[card('Zero1'),card('Zero2'),missing,approved];
window.commands=[];
window.fetch=async(url,init)=>{if(url==='/api/timecards')return Response.json({state:'ready',observedAt,validForMs:45000,cards});window.commands.push({url,body:init?.body});throw Error('No mutation authorized in component fixture');};
createRoot(document.getElementById('app')).render(<PortalLangProvider lang="en"><div className="app-shell nevora-portal" data-nv-b="" data-role="OWNER"><aside className="sidebar" aria-hidden="true"/><div className="app-main"><main className="page-frame"><Timecards manager actorId="OWNER" viewerIsOwner initialPeriod={period} today={open?'2026-11-29':'2026-11-30'} locations={[{id:'L1',name:'Fictional site'}]}/></main></div></div></PortalLangProvider>);
`,resolveDir:root,loader:'tsx'},bundle:true,write:false,outdir:'/tmp/nevora-timecards-zero',format:'iife',jsx:'automatic',define:{'process.env':'{}'},loader:{'.ttf':'dataurl','.woff2':'dataurl','.woff':'dataurl','.png':'dataurl','.svg':'dataurl'},plugins:[{name:'fixture-next',setup(b){
 if(baseline)b.onLoad({filter:/src\/components\/timecards(?:-copy)?\.tsx?$/},a=>({contents:execFileSync('git',['show','f6b7f0a4d:'+a.path.slice(root.length)],{cwd:root,encoding:'utf8'}),loader:a.path.endsWith('.tsx')?'tsx':'ts',resolveDir:dirname(a.path)}));
 b.onResolve({filter:/^\/fonts\//},a=>({path:resolve(root,'public',a.path.slice(1))}));
 b.onResolve({filter:/^next\/(link|navigation|image)$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='next/image'?"import React from 'react';export default function Image({fill,priority,...props}){return <img {...props}/>}":a.path==='next/link'?"import React from 'react';export const useLinkStatus=()=>({pending:false});export default function Link({prefetch,...props}){return <a {...props}/>}":"export const usePathname=()=>'/app/timecards';export const useRouter=()=>({});export const useSearchParams=()=>new URLSearchParams();",loader:'jsx',resolveDir:root}));
}}]});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).text;
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/app.css'?'text/css':'text/html');res.end(req.url==='/app.js'?js:req.url==='/app.css'?css:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="app"></div><script src="/app.js"></script></body></html>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const results=[];
const settle=page=>page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
try {for(const [engine,type] of Object.entries({chromium,webkit})){const browser=await type.launch();try{for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
 const url=`http://127.0.0.1:${server.address().port}/`;
 await page.goto(url);
 await page.getByRole('button',{name:/Fictional Missing/}).first().waitFor();
 if(width>=768&&await page.locator('.c-tc-idle__open').count())await page.locator('.c-tc-idle__open').click();
 await page.getByRole('button',{name:/Fictional Zero1/}).first().waitFor();
 const countText=await page.locator('main').innerText();
 if(!baseline){assert.equal(await page.getByRole('button',{name:/Approve \d+ ready/}).count(),0);await page.getByText('No recorded hours to approve',{exact:false}).first().waitFor();}
 await page.screenshot({path:resolve(out,`${engine}-${width}-summary.png`),fullPage:true});
 await page.getByRole('button',{name:/Fictional Zero1/}).first().click();
 const approval=page.getByRole('button',{name:'Approve with no hours',exact:true});await approval.waitFor();
 if(!baseline){assert(await approval.isDisabled());await page.getByRole('checkbox',{name:'I checked that no worked time is missing',exact:true}).check();assert(await approval.isEnabled());}
 else assert(await approval.isEnabled());
 await page.screenshot({path:resolve(out,`${engine}-${width}-zero-detail.png`),fullPage:true});
 await page.goto(url+'?open');await page.getByRole('button',{name:/Fictional Missing/}).first().click();await page.getByText('A published shift needs a time review.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Approve with no hours',exact:true}).count(),0);
 await page.screenshot({path:resolve(out,`${engine}-${width}-missing-open.png`),fullPage:true});
 assert.deepEqual(await page.evaluate(()=>window.commands),[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 results.push({engine,width,baseline,countText,status:'pass',commands:0,errors});await page.close();
 }}finally{await browser.close();}}}finally{server.close();await writeFile(resolve(out,'browser.json'),JSON.stringify({scope:'Actual Timecards + application styles, fictional API response; component interaction, not authenticated route acceptance',results},null,2)+'\n');}
console.log(JSON.stringify({status:'pass',cells:results.length,out,baseline}));
