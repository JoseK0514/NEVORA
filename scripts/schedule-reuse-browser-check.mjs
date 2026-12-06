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
const styles=[];
for(const entry of ['src/app/layout.tsx','src/app/app/layout.tsx']) {
 const body=await readFile(root+entry,'utf8');
 for(const m of body.matchAll(/import\s+["']([^"']+\.css)["']/g)) styles.push(m[1].startsWith('@/')?resolve(root,'src',m[1].slice(2)):resolve(root,dirname(entry),m[1]));
}
const bundle=await build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {ScheduleCopyForm} from './src/components/schedule-copy-form';
import {PortalLangProvider} from './src/lib/i18n/portal-lang';
import './src/app/app/schedule/schedule-tools.css';
${styles.map(p=>`import ${JSON.stringify(p)};`).join('\n')}
const lang=new URLSearchParams(location.search).get('lang')||'en';
window.sent=[];window.fetch=async(url,init)=>{window.sent.push(JSON.parse(init.body));throw Error('Fictional response unavailable');};
createRoot(document.getElementById('app')).render(<PortalLangProvider lang={lang}><div className="app-shell nevora-portal" data-nv-b="" data-role="OWNER"><aside className="sidebar" aria-hidden="true"/><div className="app-main"><main className="page-frame"><div className="c-page c-tpl c-page--narrow" data-nv-page="" data-corp=""><section className="c-card"><ScheduleCopyForm actorId="fictional" showContext className="c-btn" command={{operationId:'11111111-1111-4111-8111-111111111111',kind:'PREVIOUS_WEEK',weekStart:'2037-02-02'}} /></section></div></main></div></div></PortalLangProvider>);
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
 const open=page.getByRole('button',{name:lang==='en'?'Copy previous week':'Copiar semana anterior',exact:true});
 await open.click();
 const group=page.getByRole('group',{name:lang==='en'?'Copy these shifts?':'¿Copiar estos turnos?'});
 assert(await group.isVisible());assert.deepEqual(await page.evaluate(()=>window.sent),[]);
 assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('role')),'group');
 await page.keyboard.press(process.platform==='darwin'&&engine==='webkit'?'Alt+Tab':'Tab');assert.equal(await page.evaluate(()=>document.activeElement.textContent),lang==='en'?'Copy shifts':'Copiar turnos');
 const notice=await group.innerText();assert.match(notice,/2037/);assert.match(notice,lang==='en'?/All locations/:/Todas las localidades/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
 const geometry=await group.locator('p,button').evaluateAll(nodes=>nodes.map(el=>({text:el.textContent,width:el.getBoundingClientRect().width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth})));
 await writeFile(resolve(out,`${engine}-${lang}-${width}-geometry.json`),JSON.stringify(geometry,null,2));
 await page.screenshot({path:resolve(out,`${engine}-${lang}-${width}.png`),fullPage:true});
 assert(geometry.every(item=>item.scrollWidth<=item.clientWidth+1),'All changed text fits its box');
 assert.deepEqual(errors,[]);await page.getByRole('button',{name:lang==='en'?'Cancel':'Cancelar',exact:true}).click();assert(await open.evaluate(el=>el===document.activeElement));assert.deepEqual(await page.evaluate(()=>window.sent),[]);results.push({engine,lang,width,status:'pass',notice,geometry,errors});await page.close();
 }}finally{await browser.close();}}}finally{server.close();await writeFile(resolve(out,'browser.json'),JSON.stringify({scope:'Actual ScheduleCopyForm + application styles, fictional command and failed network; bilingual component render, not authenticated route acceptance',results},null,2)+'\n');}
console.log(JSON.stringify({status:'pass',cells:results.length,out}));
