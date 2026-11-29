/** Isolated component fixture: no session, API, database or customer records. */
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
// Reuse the tested fictional source so the browser and focused projection assertions agree.
const test=await readFile(root+'src/components/reports-copy.test.tsx','utf8');
const fixture=test.slice(test.indexOf('const period ='),test.indexOf('const spanish ='));
const styles=[];
for(const entry of ['src/app/layout.tsx','src/app/app/layout.tsx']) {
 const body=await readFile(root+entry,'utf8');
 for(const m of body.matchAll(/import\s+["']([^"']+\.css)["']/g)) styles.push(m[1].startsWith('@/')?resolve(root,'src',m[1].slice(2)):resolve(root,dirname(entry),m[1]));
}
const bundle=await build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {CorpReportsView} from './src/components/reports';
import {projectReports} from './src/lib/reports/project';
import {PortalLangProvider} from './src/lib/i18n/portal-lang';
${styles.map(p=>`import ${JSON.stringify(p)};`).join('\n')}
${fixture}
const source={...report,attendance:{...report.attendance,state:'limited',groups:[{entryId:'T1',employeeId:'E1',locationId:'L1',sourceVersion:1,observations:[{kind:'CLOCK_IN_AFTER_SCHEDULE_START'}]}],limitations:[{entryId:'T2'}],unavailableEmployeeIds:['E2']},timeOff:[{id:'off1',kind:'TIME_OFF',employeeId:'E1',employeeName:'Ana Rivera',status:'APPROVED',date:day,endDate:day,createdAt:report.observedAt,locationId:null}]};
const lang=new URLSearchParams(location.search).get('lang')||'en';
createRoot(document.getElementById('app')).render(<PortalLangProvider lang={lang}><div className="app-shell nevora-portal" data-nv-b="" data-role="OWNER"><aside className="sidebar" aria-hidden="true"/><div className="app-main"><main className="page-frame"><div className="c-page c-ins"><CorpReportsView report={source} state="ready"/></div></main></div></div></PortalLangProvider>);
`,resolveDir:root,loader:'tsx'},bundle:true,write:false,outdir:'/tmp/nevora-insights-facts',format:'iife',jsx:'automatic',define:{'process.env':'{}'},loader:{'.ttf':'dataurl','.woff2':'dataurl','.woff':'dataurl','.png':'dataurl','.svg':'dataurl'},plugins:[{name:'fixture-next',setup(b){
 b.onResolve({filter:/^\/fonts\//},a=>({path:resolve(root,'public',a.path.slice(1))}));
 b.onResolve({filter:/^next\/(link|navigation|image)$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='next/image'?"import React from 'react';export default function Image({fill,priority,...props}){return <img {...props}/>}":a.path==='next/link'?"import React from 'react';export const useLinkStatus=()=>({pending:false});export default function Link({prefetch,...props}){return <a {...props}/>}":"export const usePathname=()=>'/app/reports';export const useRouter=()=>({});export const useSearchParams=()=>new URLSearchParams();",loader:'jsx',resolveDir:root}));
}}]});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).text;
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/app.css'?'text/css':'text/html');res.end(req.url==='/app.js'?js:req.url==='/app.css'?css:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="app"></div><script src="/app.js"></script></body></html>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const results=[];
try {for(const [engine,type] of Object.entries({chromium,webkit})){const browser=await type.launch();try{for(const lang of ['en','es'])for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
 await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}`);
 await page.locator('#ins-labor').waitFor();
 await page.getByRole('heading',{name:lang==='en'?'Recorded time, including breaks':'Tiempo registrado, incluidos los descansos',exact:true}).waitFor();
 assert.match(await page.locator('.c-ins__labor b').innerText(),/^8\s*h$/);
 assert.equal(await page.locator('#ins-attendance dd').first().innerText(),'1');
 for(const fact of lang==='en'?['Approved time-off dates','Each date counts once per request, including partial days.','Only clock-ins that could be compared are counted.']:['Fechas de días libres','Cada fecha aprobada cuenta una vez por solicitud, aunque sea parte del día.','Solo se cuentan las entradas que se pudieron comparar.']) assert(await page.getByText(fact,{exact:true}).isVisible());
 const notice=await page.locator('.c-ins__check').innerText();assert.match(notice,lang==='en'?/1 clock.in couldn’t be compared/:/1 entrada no se pudo comparar/);assert.match(notice,lang==='en'?/1 person’s clock.ins couldn’t be read/:/entradas de 1 persona/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
 const geometry=await page.locator('#ins-labor h2,#ins-attendance .c-stat:last-child dt,.c-ins__reason,.c-ins__check').evaluateAll(nodes=>nodes.map(el=>({text:el.textContent,width:el.getBoundingClientRect().width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth})));
 await writeFile(resolve(out,`${engine}-${lang}-${width}-geometry.json`),JSON.stringify(geometry,null,2));
 await page.screenshot({path:resolve(out,`${engine}-${lang}-${width}.png`),fullPage:true});
 assert(geometry.every(item=>item.scrollWidth<=item.clientWidth+1),'All changed text fits its box');
 assert.deepEqual(errors,[]);results.push({engine,lang,width,status:'pass',notice,geometry,errors});await page.close();
 }}finally{await browser.close();}}}finally{server.close();await writeFile(resolve(out,'browser.json'),JSON.stringify({scope:'Actual CorpReportsView + application styles, fictional projected report; component render, not authenticated route acceptance',results},null,2)+'\n');}
console.log(JSON.stringify({status:'pass',cells:results.length,out}));
