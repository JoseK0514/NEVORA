import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
const require=createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE??resolve('tools/ci-browser-runtime/package.json'));
const {chromium,webkit}=require('playwright');
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const evidence=resolve('.omo/evidence/checklists/browser');await mkdir(evidence,{recursive:true});
const css=['src/components/signature/tokens.css','src/app/globals.css','src/app/b-tokens.css','src/app/typeface-theme.css',...Array.from((await readFile('src/app/app/layout.tsx','utf8')).matchAll(/import "(.+\.css)"/g),m=>m[1].startsWith('@/')?resolve('src',m[1].slice(2)):resolve('src/app/app',m[1]))];
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import {OwnerChecklists} from './src/app/app/checklists/owner-checklists';import './src/app/app/checklists/checklists.css';${css.map(p=>`import ${JSON.stringify(p.startsWith('/')?p:'./'+p)};`).join('')}
const template={id:'22222222-2222-4222-8222-222222222222',revision:4,archived:false,nextDate:'2027-01-09',draft:{title:'Fictional closing',description:'Count supplies',locationId:'fictional-place',assigneeId:'fictional-person',checklist:[{id:'aaaaaaaa-0000-4000-8000-000000000001',label:'Lock up'}],schedule:{frequency:'DAILY',startDate:'2026-12-08',endDate:null,weekdays:[],dueTime:'21:00'},reminderMinutesBefore:60}};
const data={places:[{id:'fictional-place',name:'Fictional office'}],people:[{id:'fictional-person',firstName:'Fictional',lastName:'Person',primaryLocationId:'fictional-place',eligibleLocationIds:[]}],tasks:[],templates:[template]};
const params=new URLSearchParams(location.search);if(params.get('state')==='empty')data.templates=[];
createRoot(document.getElementById('root')).render(<main id="c-root" className="c-page c-page--narrow c-checklists" lang="en"><h1>Checklists</h1><OwnerChecklists data={params.get('state')==='failed'?null:data} authority={'a'.repeat(64)} timeZone="America/Puerto_Rico" date="2026-12-08" today="2026-12-08" lang="en" readAt="2026-12-08T16:00:00Z"/></main>);`;
const output=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},outfile:'app.js',external:['/fonts/*','/assets/*'],bundle:true,banner:{js:'var process={env:{NODE_ENV:"production"},browser:true};'},jsx:'automatic',write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl','.woff':'dataurl'},plugins:[{name:'router-adapter',setup(b){b.onResolve({filter:/^next\/(navigation|link)$/},a=>({path:a.path,namespace:'router'}));b.onLoad({filter:/.*/,namespace:'router'},a=>({loader:'tsx',resolveDir:process.cwd(),contents:a.path.endsWith('/link')?`import React from 'react';export const useLinkStatus=()=>({pending:false});export default function Link({href,scroll,prefetch,replace,...rest}){return <a href={href} {...rest}/>}`:`export const useRouter=()=>({refresh(){},push(){},replace(){},prefetch(){}});export const usePathname=()=>'/app/checklists';export const useSearchParams=()=>new URLSearchParams();export const useSelectedLayoutSegments=()=>[];export const useSelectedLayoutSegment=()=>null;export function redirect(){};export function notFound(){}` }));}}]});
const files=new Map(output.outputFiles.map(f=>[f.path.endsWith('.css')?'/app.css':'/app.js',f.contents]));const commands=[];
const server=createServer(async(req,res)=>{
 if(req.url?.startsWith('/fonts/')&&!req.url.includes('..')){try{res.setHeader('Content-Type',req.url.endsWith('.woff2')?'font/woff2':'font/ttf');res.end(await readFile(resolve('public','.'+req.url)));}catch{res.statusCode=404;res.end();}return;}

 if(files.has(req.url)){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(files.get(req.url));return;}
 if(req.url==='/api/staff-tasks/commands'){
  let body='';for await(const chunk of req)body+=chunk;const c=JSON.parse(body);commands.push(c);await new Promise(r=>setTimeout(r,350));
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.headers['referer']?.includes('conflict')?{status:'conflict',reason:'state_changed'}:{status:'committed',operationId:c.operationId,templateId:c.templateId,revision:5}));return;
 }
 res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Checklist owned browser fixture</title><link rel="stylesheet" href="/app.css"></head><body><div id="root" class="app-shell nevora-portal" data-nv-b="" style="display:block"></div><script src="/app.js"></script></body></html>');
});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;const results=[];
try{for(const [engine,browserType] of Object.entries({chromium,webkit})){
 const browser=await browserType.launch();try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
 for(const width of [320,390,768,1440]){
 await page.setViewportSize({width,height:1000});await page.goto(origin);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:resolve(evidence,'boot.png'),fullPage:true});await page.getByRole('button',{name:/Fictional closing/}).click();await page.getByRole('button',{name:'Edit checklist',exact:true}).click();
 const name=page.getByLabel('Name',{exact:true});await name.waitFor();assert.equal(await name.inputValue(),'Fictional closing');assert(await name.evaluate(e=>e===document.activeElement));
 await name.fill('Revised fictional closing');await page.getByRole('button',{name:'Save changes',exact:true}).click();assert(await page.locator('button[type=submit]').isDisabled());
 await page.getByText('Checklist updated.',{exact:true}).waitFor();const command=commands.at(-1);assert.equal(command.kind,'REVISE_TEMPLATE');assert.equal(command.expectedRevision,4);assert.equal(command.draft.title,'Revised fictional closing');assert.equal(command.draft.checklist[0].id,'aaaaaaaa-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Edit checklist',exact:true}).click();await page.screenshot({path:resolve(evidence,engine+'-'+width+'.png'),fullPage:true});
 const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
 results.push({engine,width,editCommand:command.kind,revision:command.expectedRevision,overflow:false});
 }
 await page.setViewportSize({width:390,height:1000});await page.goto(origin);await page.getByRole('button',{name:/Fictional closing/}).click();await page.getByRole('button',{name:'Edit checklist',exact:true}).click();
 await page.evaluate(()=>{document.documentElement.style.fontSize='32px';document.documentElement.style.setProperty('--nv-text-scale','2');document.documentElement.dataset.textStep='200';});
 await page.screenshot({path:resolve(evidence,engine+'-text200.png'),fullPage:true});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.addScriptTag({path:axePath});const accessibility=await page.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
 await writeFile(resolve(evidence,engine+'-axe.json'),JSON.stringify(accessibility.violations,null,2));assert.deepEqual(accessibility.violations,[]);
 await page.keyboard.press('Tab');assert(await page.evaluate(()=>document.activeElement!==document.body));
 results.push({engine,textScale:200,axeViolations:accessibility.violations.length,keyboardFocus:true});
 await page.goto(origin+'?conflict');await page.getByRole('button',{name:/Fictional closing/}).click();await page.getByRole('button',{name:'Edit checklist',exact:true}).click();await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.locator('.ck-result').filter({hasText:/changed/}).waitFor();
 await page.goto(origin+'?state=empty');await page.getByRole('button',{name:'New checklist',exact:true}).click();await page.getByRole('button',{name:'Create checklist',exact:true}).click();assert(await page.locator('[aria-invalid=true]').count()>0);await page.keyboard.press('Tab');
 await page.goto(origin+'?state=failed');await page.getByRole('button',{name:/Try again/}).waitFor();assert.deepEqual(errors,[]);results.push({engine,emptyValidation:true,conflict:true,readFailure:true,consoleErrors:errors});
 }finally{await browser.close();}}
 await writeFile(resolve(evidence,'result.json'),JSON.stringify({source:'actual React checklist components and styles; isolated fictional HTTP command replies, no full Next route or real DB',results},null,2));console.log(JSON.stringify(results));
}finally{await new Promise(r=>server.close(r));}
