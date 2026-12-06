const language = rs.hoisted(() => ({ current: 'en' as 'en' | 'es' }));
rs.mock('@/lib/i18n/portal-lang', () => ({ usePortalLang: () => language.current }));
import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import type {ReactElement,ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {createHash} from 'node:crypto';
import {neutralProfile,mappedPayrollCsv} from '../lib/payroll-export/model';
import {stableExportJson} from '../lib/payroll-export/json';
import type {ExportCommand} from '../lib/payroll-export/service';

// The component's real effect, parsers, command handlers and rendered output are
// exercised without a new DOM dependency. Browser/session evidence is separate.
const host=rs.hoisted(()=>({cursor:0,mounted:false,slots:[] as {value:unknown}[],effects:[] as (()=>void|(()=>void))[]}));
rs.mock('react',()=>({...rstestOriginal0,
 useCallback:(callback:unknown)=>callback,
 useState:(initial:unknown)=>{const i=host.cursor++;const slot=host.slots[i]??(host.slots[i]={value:typeof initial==='function'?(initial as ()=>unknown)():initial});return [slot.value,(next:unknown)=>{slot.value=typeof next==='function'?(next as (old:unknown)=>unknown)(slot.value):next;}];},
 useRef:(initial:unknown)=>{const i=host.cursor++;return (host.slots[i]??(host.slots[i]={value:{current:initial}})).value;},
 useEffect:(effect:()=>void|(()=>void))=>{if(!host.mounted)host.effects.push(effect);},
}));
// Keep the parent lifetime hook host isolated from presentational child layout hooks.
rs.mock('./compact-action-label',()=>({CompactActionLabel:({full,fullName}:{full:string;fullName?:string})=>rstestOriginal0.createElement('span',null,fullName??full)}));
import {PayrollExport} from './payroll-export';
import {PayrollExportMapping} from './payroll-export-mapping';

const period={startDate:'2026-09-21',endDate:'2026-09-27'};
const source={employeeId:'PRIVATE-E1',employeeName:'PRIVATE Payroll Employee',timeZone:'America/Puerto_Rico',...period,pendingCorrections:0,entries:[],corrections:[]};
const operationId='22222222-2222-4222-8222-222222222222';
const card={source,sourceHash:'a'.repeat(32),revision:1,state:'FINALIZED',history:[{operationId,revision:1,action:'FINALIZE',occurredAt:'2026-09-28T12:00:00Z',actorName:'Fictional Reviewer',note:null,sourceHash:'a'.repeat(32),snapshot:source}]};
const ready=(validForMs:unknown=45000)=>({state:'ready',observedAt:'2026-09-29T12:00:00Z',period,validForMs,cards:[card]});
const profile={...neutralProfile(),name:'PRIVATE Mapping',employeeMappings:[{employeeId:'PRIVATE-E1',providerEmployeeId:'PRIVATE-PROVIDER'}]};
const mappings=()=>({state:'ready',profiles:[{id:'33333333-3333-4333-8333-333333333333',revision:1,profile}]});
let cleanup:void|(()=>void),actorId:string, disabled=false;
function render(){host.cursor=0;return PayrollExport({initialPeriod:period,actorId,exportsDisabled:disabled,timeZone:source.timeZone});}
const html=()=>renderToStaticMarkup(render());
function nodes(value:ReactNode):ReactElement<Record<string,unknown>>[]{if(Array.isArray(value))return value.flatMap(nodes);if(!value||typeof value!=='object'||!('props'in value))return [];const node=value as ReactElement<Record<string,unknown>>;if(node.type===PayrollExportMapping){const mapping=node as ReactElement<Parameters<typeof PayrollExportMapping>[0]>;return [node,...nodes(PayrollExportMapping(mapping.props))];}return [node,...nodes(node.props.children as ReactNode)];}
function labelText(value:ReactNode):string{if(typeof value==='string'||typeof value==='number')return String(value);if(Array.isArray(value))return value.map(labelText).join('');if(value&&typeof value==='object'&&'props'in value)return labelText((value as ReactElement<{children?:ReactNode}>).props.children);return '';}
const controlName=(node:ReactElement<Record<string,unknown>>)=>typeof node.props['aria-label']==='string'?node.props['aria-label']:labelText(node.props.children as ReactNode);
function control(test:(node:ReactElement<Record<string,unknown>>)=>boolean){const node=nodes(render()).find(test);if(!node)throw Error('Missing rendered control');return node.props;}
const click=(label:string)=>(control(n=>n.type==='button'&&controlName(n)===label).onClick as ()=>unknown)();
const flush=()=>rs.advanceTimersByTimeAsync(0);
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
function reads(...args:unknown[]){const validForMs=args.length?args[0]:45000;rs.stubGlobal('fetch',rs.fn(async(path:string)=>path==='/api/timecards'?Response.json({...ready(),validForMs}):Response.json(mappings())));}
function generatedReads(validForMs:number){rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready(validForMs));if(path==='/api/payroll-export/profiles')return Response.json(mappings());const command=JSON.parse(String(init?.body)) as ExportCommand;const model={version:1 as const,workspaceId:'W',timeZone:source.timeZone,period,timeBasis:'RECORDED_ELAPSED_INCLUDING_BREAKS' as const,rows:[{...command.cards[0],employeeName:source.employeeName,recordedNanoseconds:'0',breakNanoseconds:'0',entries:[]}]};const p=neutralProfile(),csv=mappedPayrollCsv(model,p),sha=(v:string)=>createHash('sha256').update(v).digest('hex');return Response.json({state:'generated',export:{operationId:command.operationId,model,profile:p,profileId:null,profileRevision:0,csv,csvSha256:sha(csv),canonicalSha256:sha(stableExportJson(model))}});});}
async function mount(){render();host.mounted=true;cleanup=host.effects[0]();await flush();}
// Keep the original source deadline under test while the proactive replacement
// remains pending. A successful fresh projection legitimately has its own lease.
function stallReadReplacements(){const original=fetch;rs.stubGlobal('fetch',(path:string,init?:RequestInit)=>path==='/api/timecards'||(path==='/api/payroll-export/profiles'&&init?.method!=='POST')?new Promise<Response>(()=>{}):original(path,init));}
function windowEvent(type:string,target:unknown=window){const event=new Event(type);if(target!==window)Object.defineProperty(event,'target',{value:target});window.dispatchEvent(event);}
const employeeCheckboxName=(name:string)=>`${language.current==='es'?'Exportar las horas de':'Export'} ${name}`;
function employeeCheckboxes(){return nodes(render()).filter(n=>n.type==='input'&&n.props.type==='checkbox'&&typeof n.props['aria-label']==='string'&&n.props['aria-label'].startsWith(language.current==='es'?'Exportar las horas de ':'Export '));}
function expectEmployeeSelection(names:string[]){expect(employeeCheckboxes().filter(n=>n.props.checked===true).map(controlName)).toEqual(names.map(employeeCheckboxName));}
function selectEmployee(){
 // Defaults already include finalized people. Clear first so this helper makes
 // a genuine private selection instead of checking the unrelated mapping review.
 const checkbox=()=>control(n=>n.type==='input'&&n.props.type==='checkbox'&&controlName(n)===employeeCheckboxName(source.employeeName));
 if(checkbox().checked)click('Clear employee selection');
 expect(checkbox().checked).toBe(false);expect(checkbox().disabled).toBe(false);
 (checkbox().onChange as (e:unknown)=>void)({target:{checked:true}});
 expectEmployeeSelection([source.employeeName]);expect(labelText(render())).toContain(language.current==='es'?'Selección: 1':'1 selected');
}
beforeEach(()=>{language.current='en';actorId='OWNER';disabled=false;host.cursor=0;host.mounted=false;host.slots=[];host.effects=[];rs.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','Date','performance']});rs.stubGlobal('window',new EventTarget());rs.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));rs.stubGlobal('navigator',{onLine:true});});
afterEach(()=>{cleanup?.();cleanup=undefined;rs.unstubAllGlobals();rs.useRealTimers();});

it('explains a fresh duplicate export without retaining old files or offering an uncertain-operation retry',async()=>{
 generatedReads(45000);const success=fetch,commands:ExportCommand[]=[];
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  if(path==='/api/payroll-export'){
   commands.push(JSON.parse(String(init?.body)));
   if(commands.length>1)return Response.json({state:'already_generated'},{status:409});
  }
  return success(path,init);
 });
 await mount();selectEmployee();click('Create export');
 await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});
 click('Clear employee selection');selectEmployee();click('Create export');await flush();
 expect(commands).toHaveLength(2);expect(commands[1].operationId).not.toBe(commands[0].operationId);
 expect({...commands[1],operationId:commands[0].operationId}).toEqual(commands[0]);
 expect(html()).toContain('This time record and CSV have already been exported. Use your original downloaded files. No new export was created.');
 expect(html()).not.toContain('The timecards or the file format changed.');
 expect(html()).not.toContain('Download CSV');expect(html()).not.toContain('Download canonical time record');
 expect(html()).not.toContain('Retry same export');expect(control(n=>n.type==='button'&&controlName(n)==='Create export').disabled).toBe(false);
});
it.each(['conflict','unknown','malformed'])('keeps a %s 409 distinct from a confirmed duplicate and an unknown transport outcome',async kind=>{
 reads();await mount();rs.stubGlobal('fetch',async()=>kind==='malformed'?new Response('not json',{status:409}):Response.json({state:kind},{status:409}));
 selectEmployee();click('Create export');await flush();
 expect(html()).toContain('The timecards or the file format changed. Refresh and check again.');
 expect(html()).not.toContain('already been exported');expect(html()).not.toContain('Retry same export');expect(html()).not.toContain('Download CSV');
});
it.each(['pagehide','account','source'])('fences a delayed duplicate response body after %s invalidation',async kind=>{
 reads();await mount();const body=deferred<unknown>();let parsed=false;
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/payroll-export'?{ok:false,status:409,json:()=>{parsed=true;return body.promise;}}
  :kind==='account'?new Response(null,{status:403}):Response.json(path==='/api/timecards'?{...ready(),cards:[]}:mappings()));
 selectEmployee();click('Create export');await flush();expect(parsed).toBe(true);
 windowEvent(kind==='account'?'storage':kind==='source'?'pageshow':'pagehide');await flush();
 body.resolve({state:'already_generated'});await flush();
 expect(html()).not.toContain('PRIVATE Payroll Employee');expect(html()).not.toContain('already been exported');expect(html()).not.toContain('Download CSV');expect(html()).not.toContain('Retry same export');
 if(kind==='account')expect(html()).toContain('Export access ended');
 if(kind==='source')expect(html()).toContain('Nothing ready to export yet');
});
it('checks the original server deadline after duplicate JSON even when the expiry timer has not fired',async()=>{
 reads(1000);await mount();const body=deferred<unknown>();let parsed=false;
 rs.stubGlobal('fetch',async()=>({ok:false,status:409,json:()=>{parsed=true;return body.promise;}}));
 selectEmployee();click('Create export');await flush();expect(parsed).toBe(true);
 const lateNow=rs.spyOn(performance,'now').mockReturnValue(performance.now()+1001);
 try{body.resolve({state:'already_generated'});await flush();expect(html()).toContain('This export is out of date.');expect(html()).not.toContain('already been exported');expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Retry same export');}finally{lateNow.mockRestore();}
});

it('expires the rendered payroll snapshot on its original server deadline',async()=>{reads(1000);await mount();expect(html()).toContain('PRIVATE Payroll Employee');expect(html()).toContain('PRIVATE Mapping');stallReadReplacements();await rs.advanceTimersByTimeAsync(1001);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Create export');});
it.each([undefined,0,-1,45001,Infinity,'1000'])('fails closed for unconfirmed payroll lifetime %s',async validForMs=>{reads(validForMs);await mount();expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Create export');});
it('subtracts JSON and paired-profile latency instead of restarting the snapshot lifetime',async()=>{const mappingBody=deferred<unknown>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json(ready(1000)):{ok:true,status:200,json:()=>mappingBody.promise});await mount();await rs.advanceTimersByTimeAsync(800);mappingBody.resolve(mappings());await flush();expect(html()).toContain('PRIVATE Payroll Employee');stallReadReplacements();await rs.advanceTimersByTimeAsync(201);expect(html()).not.toContain('PRIVATE');});
it('never displays a reply whose original deadline elapsed before body parsing',async()=>{const body=deferred<unknown>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?{ok:true,status:200,json:()=>body.promise}:Response.json(mappings()));await mount();await rs.advanceTimersByTimeAsync(1001);body.resolve(ready(1000));await flush();expect(html()).not.toContain('PRIVATE');});
it('pagehide removes protected payroll state and return focus requires a new read',async()=>{reads();await mount();windowEvent('pagehide');expect(html()).not.toContain('PRIVATE');windowEvent('focus');await flush();expect(html()).toContain('PRIVATE Payroll Employee');expect(rs.mocked(fetch)).toHaveBeenCalledTimes(4);});
it('native element focus and blur leave the current authorized snapshot intact',async()=>{reads();await mount();const element=new EventTarget();windowEvent('focus',element);windowEvent('blur',element);await flush();expect(html()).toContain('PRIVATE Payroll Employee');expect(rs.mocked(fetch)).toHaveBeenCalledTimes(2);});
it.each(['offline','pagehide'])('%s removes protected payroll data and discards an obsolete read',async event=>{const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?late.promise:Response.json(mappings()));await mount();windowEvent(event);late.resolve(Response.json(ready()));await flush();expect(html()).not.toContain('PRIVATE');});
it.each([401,403])('fresh HTTP %s retires old export recovery and all protected state',async status=>{reads();await mount();rs.stubGlobal('fetch',async()=>new Response(null,{status}));window.dispatchEvent(new Event('pageshow'));await flush();expect(html()).toContain('Export access ended');expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Retry same export');});
it('unknown export retry retains the identical operation and reviewed source through pagehide',async()=>{const commands:ExportCommand[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(path==='/api/payroll-export/profiles')return Response.json(mappings());commands.push(JSON.parse(String(init?.body)));throw Error('Fictional interrupted export');});await mount();selectEmployee();click('Create export');await flush();expect(html()).toContain('Retry same export');windowEvent('pagehide');expect(html()).not.toContain('PRIVATE');windowEvent('focus');await flush();click('Retry same export');await flush();expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);});
it('a saved mapping body arriving after pagehide cannot restore protected data',async()=>{const body=deferred<unknown>();rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(init?.method==='POST')return {status:200,ok:true,json:()=>body.promise};return Response.json(mappings());});await mount();const review=control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.checked===false&&n.props.onChange!==undefined&&n.props.disabled===undefined);(review.onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();windowEvent('pagehide');body.resolve({state:'saved',profile:{id:'33333333-3333-4333-8333-333333333333',revision:2,profile}});await flush();expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Mapping saved');});
it('generated downloads and identifiers disappear when the same snapshot expires',async()=>{generatedReads(1000);await mount();selectEmployee();click('Create export');await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});stallReadReplacements();await rs.advanceTimersByTimeAsync(1001);expect(html()).not.toContain('Download CSV');expect(html()).not.toContain('PRIVATE');});
// B7 wording (NV-020): the JSON download is named "Download time record (JSON)".
it.each(['Download CSV','Download time record (JSON)'])('%s enforces the deadline before an overdue expiry timer runs',async label=>{generatedReads(45000);await mount();selectEmployee();click('Create export');await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});const createUrl=rs.spyOn(URL,'createObjectURL').mockReturnValue('blob:fictional');Object.assign(document,{createElement:()=>({click:()=>{}})});const now=rs.spyOn(performance,'now').mockReturnValue(50000);try{click(label);expect(createUrl).not.toHaveBeenCalled();expect(html()).not.toContain('PRIVATE');}finally{now.mockRestore();createUrl.mockRestore();}});

it('actor replacement hides old private data and retires an unknown export before fresh authority can reuse it',async()=>{const commands:ExportCommand[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(path==='/api/payroll-export/profiles')return Response.json(mappings());commands.push(JSON.parse(String(init?.body)));throw Error('Fictional interrupted export');});await mount();selectEmployee();click('Create export');await flush();expect(html()).toContain('Retry same export');actorId='OTHER';host.mounted=false;render();host.mounted=true;expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Retry same export');rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),cards:[]}):Response.json({state:'ready',profiles:[]}));cleanup?.();cleanup=host.effects.at(-1)!();await flush();expect(html()).not.toContain('Retry same export');expect(html()).not.toContain('PRIVATE');expect(commands).toHaveLength(1);});
it('actor replacement removes generated download controls before its effect clears the old snapshot',async()=>{generatedReads(45000);await mount();selectEmployee();click('Create export');await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});actorId='OTHER';host.mounted=false;render();host.mounted=true;expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Download CSV');expect(html()).not.toContain('Download canonical time record');cleanup?.();cleanup=host.effects.at(-1)!();await flush();});

function editMapping(){(control(n=>n.type==='input'&&n.props.maxLength===120).onChange as (e:unknown)=>void)({target:{value:'Work in progress mapping'}});selectEmployee();}
it('preserves draft and explicit selection across same-source authorized background refresh',async()=>{reads();await mount();editMapping();await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('Work in progress mapping');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);});
it('keeps original expiry active during delayed background refresh and rejects its late reply',async()=>{reads();await mount();editMapping();const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?late.promise:Response.json(mappings()));await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('Work in progress mapping');await rs.advanceTimersByTimeAsync(15000);expect(html()).not.toContain('PRIVATE');late.resolve(Response.json(ready()));await flush();expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');});
it.each(['source','mapping'])('clears a draft and selection after actual %s change',async kind=>{reads();await mount();editMapping();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),cards:kind==='source'?[]:[card]}):Response.json(kind==='mapping'?{state:'ready',profiles:[]}:mappings()));await rs.advanceTimersByTimeAsync(30001);expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('0 selected');expectEmployeeSelection([]);});
it.each([401,403,500])('background HTTP %s clears private draft and selection',async status=>{reads();await mount();editMapping();rs.stubGlobal('fetch',async()=>new Response(null,{status}));await rs.advanceTimersByTimeAsync(30001);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');});
it('explicit refresh clears draft and selection even with unchanged source',async()=>{reads();await mount();editMapping();window.dispatchEvent(new Event('pageshow'));await flush();expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('0 selected');expectEmployeeSelection([]);});

it('a newer explicit read fences a late background result',async()=>{reads();await mount();editMapping();const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?late.promise:Response.json(mappings()));await rs.advanceTimersByTimeAsync(30001);reads();window.dispatchEvent(new Event('pageshow'));await flush();editMapping();late.resolve(Response.json({...ready(),cards:[]}));await flush();expect(html()).toContain('Work in progress mapping');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);});
it('background polls never invalidate an in-flight save or duplicate its operation',async()=>{const late=deferred<Response>();const commands:unknown[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(init?.method==='POST'){commands.push(JSON.parse(String(init.body)));return late.promise;}return Response.json(mappings());});await mount();(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});const review=control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined);(review.onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('PRIVATE Payroll Employee');expect(commands).toHaveLength(1);late.resolve(Response.json({state:'saved',profile:{id:'33333333-3333-4333-8333-333333333333',revision:2,profile}}));await flush();expect(html()).toContain('Mapping saved as revision 2.');});
it('unknown export operation survives unchanged background refresh for exact retry',async()=>{const commands:ExportCommand[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(path==='/api/payroll-export/profiles')return Response.json(mappings());commands.push(JSON.parse(String(init?.body)));throw Error('Interrupted');});await mount();selectEmployee();click('Create export');await flush();await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('Retry same export');click('Retry same export');await flush();expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);});
it('a save begun during background parsing fences that older read',async()=>{reads();await mount();(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});const body=deferred<unknown>();rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return {status:200,ok:true,json:()=>body.promise};if(init?.method==='POST')return Response.json({state:'saved',profile:{id:'33333333-3333-4333-8333-333333333333',revision:2,profile}});return Response.json(mappings());});await rs.advanceTimersByTimeAsync(30001);const review=control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined);(review.onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();body.resolve(ready());await flush();expect(html()).toContain('Mapping saved as revision 2.');expect(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').checked).toBe(true);});

it.each(['/api/timecards','/api/payroll-export/profiles'])('a denied %s immediately clears a retained draft while its pair is unresolved',async denied=>{reads();await mount();editMapping();const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path===denied?new Response(null,{status:403}):late.promise);await rs.advanceTimersByTimeAsync(30001);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('Export access ended');late.resolve(Response.json(denied==='/api/timecards'?mappings():ready()));await flush();expect(html()).not.toContain('PRIVATE');});
it.each(['pagehide','offline','hidden'])('%s fences a retained draft and late background reply',async event=>{reads();await mount();editMapping();const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?late.promise:Response.json(mappings()));await rs.advanceTimersByTimeAsync(30001);if(event==='hidden'){Object.assign(document,{visibilityState:'hidden'});document.dispatchEvent(new Event('visibilitychange'));}else windowEvent(event);expect(html()).not.toContain('PRIVATE');late.resolve(Response.json(ready()));await flush();expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');});

it('a refreshed lifetime is measured from its request start, including delayed paired JSON',async()=>{reads();await mount();editMapping();const body=deferred<unknown>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json(ready(1000)):{status:200,ok:true,json:()=>body.promise});await rs.advanceTimersByTimeAsync(30000);expect(html()).toContain('Work in progress mapping');body.resolve(mappings());await flush();expect(html()).toContain('Work in progress mapping');stallReadReplacements();await rs.advanceTimersByTimeAsync(251);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');});
it('same-source refresh keeps the chosen profile original revision and uncertain save identity',async()=>{const commands:Record<string,unknown>[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(init?.method==='POST'){commands.push(JSON.parse(String(init.body)));throw Error('Interrupted mapping save');}return Response.json(mappings());});await mount();(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});editMapping();const review=control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined);(review.onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('Work in progress mapping');click('Save mapping profile');await flush();expect(commands).toHaveLength(2);expect(commands[0]).toMatchObject({id:'33333333-3333-4333-8333-333333333333',expectedRevision:1});expect(commands[1]).toEqual(commands[0]);});


it('preserves a mapping draft when the real timecard projection advances only its observation timestamp',async()=>{
 let observedAt='2026-09-29T12:00:00Z';
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),observedAt}):Response.json(mappings()));
 await mount();editMapping();
 observedAt='2026-09-29T12:00:30Z';
 await rs.advanceTimersByTimeAsync(30001);
 expect(html()).toContain('Work in progress mapping');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);
});
const closedEntry={id:'ENTRY-1',locationId:'LOCATION-1',locationName:'Fictional location',positionId:null,positionName:null,sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,startAt:'2026-09-22T12:00:00Z',endAt:'2026-09-22T13:00:00Z',rawStartAt:'2026-09-22T12:00:00Z',rawEndAt:'2026-09-22T13:00:00Z',breaks:[]};
it.each([
 ['entries',{...card,source:{...source,entries:[closedEntry]}}],
 ['corrections',{...card,source:{...source,corrections:[{id:'CORRECTION-1',kind:'ENTRY_BOUNDARY',status:'APPROVED',reason:'Fictional corrected time',revision:1,startAt:'2026-09-22T12:00:00Z',endAt:'2026-09-22T13:00:00Z'}]}}],
 ['pending correction',{...card,source:{...source,pendingCorrections:1}}],
 ['employee name',{...card,source:{...source,employeeName:'PRIVATE changed employee'}}],
 ['status',{...card,state:'REOPENED'}],
 ['revision',{...card,revision:2,history:[{...card.history[0],revision:2,operationId:'44444444-4444-4444-8444-444444444444',occurredAt:'2026-09-28T12:00:01Z'},...card.history]}],
 ['source hash',{...card,sourceHash:'b'.repeat(32)}],
 ['history',{...card,history:[{...card.history[0],note:'Fictional changed history'}]}],
 ['history snapshot',{...card,history:[{...card.history[0],snapshot:{...source,employeeName:'PRIVATE historical name'}}]}],
] as const)('still clears private editing state for changed %s while observation time advances',async(_kind,changedCard)=>{
 reads();await mount();editMapping();
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),observedAt:'2026-09-29T12:00:30Z',cards:[changedCard]}):Response.json(mappings()));
 await rs.advanceTimersByTimeAsync(30001);
 expect(html()).toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('0 selected');expectEmployeeSelection([]);
 expect(employeeCheckboxes().map(controlName)).toEqual([employeeCheckboxName(changedCard.source.employeeName)]);
 if(changedCard.source.employeeName!==source.employeeName)expect(html()).not.toContain(source.employeeName);
});
it.each(['revision','fields'] as const)('still clears for changed profile %s while observation time advances',async kind=>{
 reads();await mount();editMapping();const updated=mappings();if(kind==='revision')updated.profiles[0].revision=2;else updated.profiles[0].profile={...profile,name:'PRIVATE changed mapping'};
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),observedAt:'2026-09-29T12:00:30Z'}):Response.json(updated));
 await rs.advanceTimersByTimeAsync(30001);
 expect(html()).toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('0 selected');expectEmployeeSelection([]);
});

it('keeps edits made after a confirmed save when the next current read returns that same saved revision',async()=>{
 let currentMappings={state:'ready',profiles:[...mappings().profiles,{id:'55555555-5555-4555-8555-555555555555',revision:1,profile:{...profile,name:'PRIVATE second mapping'}}]},observedAt='2026-09-29T12:00:00Z';
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json({...ready(),observedAt});if(init?.method==='POST'){const command=JSON.parse(String(init.body));const saved={id:command.id,revision:command.expectedRevision+1,profile:command.profile};currentMappings={state:'ready',profiles:currentMappings.profiles.map(p=>p.id===saved.id?saved:p)};return Response.json({state:'saved',profile:saved});}return Response.json(currentMappings);});
 await mount();(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});editMapping();
 (control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();expect(html()).toContain('Mapping saved as revision 2.');
 (control(n=>n.type==='input'&&n.props.maxLength===120).onChange as (e:unknown)=>void)({target:{value:'Next mapping draft'}});
 observedAt='2026-09-29T12:00:30Z';await rs.advanceTimersByTimeAsync(30001);
 expect(html()).toContain('Next mapping draft');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);expect(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').checked).toBe(true);
 currentMappings={state:'ready',profiles:currentMappings.profiles.map((p,i)=>i===0?{...p,revision:3}:p)};observedAt='2026-09-29T12:01:00Z';await rs.advanceTimersByTimeAsync(30000);
 expect(html()).not.toContain('Next mapping draft');expect(html()).toContain('0 selected');expectEmployeeSelection([]);
});

it.each(['id','revision','profile'] as const)('refuses an unverified saved %s and retains the exact retry command',async field=>{
 const commands:Record<string,unknown>[]=[];
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready());if(init?.method==='POST'){const command=JSON.parse(String(init.body));commands.push(command);const returned={id:command.id,revision:command.expectedRevision+1,profile:command.profile};if(field==='id')returned.id='55555555-5555-4555-8555-555555555555';if(field==='revision')returned.revision++;if(field==='profile')returned.profile={...command.profile,name:'Different saved profile'};return Response.json({state:'saved',profile:returned});}return Response.json(mappings());});
 await mount();editMapping();(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();/* B7 wording (NV-020) */expect(html()).toContain('We couldn’t confirm the file format was saved');expect(html()).not.toContain('Mapping saved as revision');
 await rs.advanceTimersByTimeAsync(30001);expect(html()).toContain('Work in progress mapping');click('Save mapping profile');await flush();expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);
});
it('a confirmed save does not extend the original authority deadline',async()=>{
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards')return Response.json(ready(1000));if(init?.method==='POST'){const command=JSON.parse(String(init.body));return Response.json({state:'saved',profile:{id:command.id,revision:command.expectedRevision+1,profile:command.profile}});}return Response.json(mappings());});
 await mount();stallReadReplacements();await rs.advanceTimersByTimeAsync(800);(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();expect(html()).toContain('Mapping saved as revision 1.');await rs.advanceTimersByTimeAsync(201);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Mapping saved as revision');
});

const nextPeriod={startDate:'2026-09-28',endDate:'2026-10-04'};
function typeNextPeriod(){for(const [index,value]of Object.values(nextPeriod).entries()){const input=nodes(render()).filter(n=>n.type==='input'&&n.props.type==='date')[index];(input.props.onChange as (e:unknown)=>void)({target:{value}});}}
function submitActualPeriod(){const form=control(n=>n.type==='form');(form.onSubmit as (e:unknown)=>void)({preventDefault(){}});expect(host.slots[0].value).toEqual(nextPeriod);}
const actionNode=(label:string)=>nodes(render()).find(n=>n.type==='button'&&controlName(n)===label);
async function proof(label:string,data:unknown){const {writeFile,mkdir}=await import('node:fs/promises');const out=process.env.PERIOD_PROBE_OUT;if(!out)return;await mkdir(out,{recursive:true});await writeFile(out+'/'+label+'.json',JSON.stringify({evidenceClassification:'Actual production PayrollExport with existing mocked lifetime hook host; effects deferred for pre-effect render; NOT native browser/SQL/hosted evidence',activePeriod:host.slots[0].value,draftPeriod:host.slots[1].value,actualRenderedHtml:html(),...data as object},null,2));}
it('period authority typing-only preserves the old committed period',async()=>{const commands:ExportCommand[]=[];generatedReads(45000);const original=fetch;rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/payroll-export')commands.push(JSON.parse(String(init?.body)));return original(path,init);});await mount();selectEmployee();typeNextPeriod();expect(host.slots[0].value).toEqual(period);expect(html()).toContain('PRIVATE Payroll Employee');click('Create export');await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});await proof('typing-positive',{commands});expect(commands[0]).toMatchObject(period);});
it('period authority actual submit hides protected state before effects',async()=>{reads();await mount();editMapping();typeNextPeriod();submitActualPeriod();await proof('render-pre-effect',{privateCardsVisible:html().includes('PRIVATE'),privateDraftVisible:html().includes('Work in progress mapping'),generateEnabled:actionNode('Create export')?.props.disabled===false,savePresent:!!actionNode('Save mapping profile')});expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');expect(html()).not.toContain('Create export');});
it('period authority actual submit fences new-render generation before effects',async()=>{const commands:unknown[]=[];reads();await mount();editMapping();typeNextPeriod();submitActualPeriod();rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{commands.push({path,body:JSON.parse(String(init?.body))});throw Error('Probe transport prevents external operation');});const node=actionNode('Create export');if(node)(node.props.onClick as ()=>void)();await flush();await proof('generate-pre-effect',{commands,actionPresent:!!node});expect(commands).toHaveLength(0);});
it('period authority actual submit fences new-render mapping save before effects',async()=>{reads();await mount();editMapping();(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});typeNextPeriod();submitActualPeriod();const commands:unknown[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{commands.push({path,body:JSON.parse(String(init?.body))});throw Error('Probe transport prevents external operation');});const node=actionNode('Save mapping profile');if(node)(node.props.onClick as ()=>void)();await flush();await proof('save-pre-effect',{commands,actionPresent:!!node});expect(commands).toHaveLength(0);});
it('period authority actual submit fences new-render download before effects',async()=>{generatedReads(45000);await mount();selectEmployee();click('Create export');await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});typeNextPeriod();submitActualPeriod();const downloads:unknown[]=[];const createUrl=rs.spyOn(URL,'createObjectURL').mockImplementation(blob=>{downloads.push({blob});return 'blob:fictional';});Object.assign(document,{createElement:()=>({href:'',download:'',click(){downloads.push({filename:this.download});}})});try{const node=actionNode('Download CSV');if(node)(node.props.onClick as ()=>void)();await proof('download-pre-effect',{downloads:await Promise.all(downloads.map(async value=>{const d=value as {blob?:Blob;filename?:string};return d.blob?{content:await d.blob.text(),type:d.blob.type}:{filename:d.filename};})),actionPresent:!!node});expect(createUrl).not.toHaveBeenCalled();expect(html()).not.toContain('Download CSV');}finally{createUrl.mockRestore();}});
async function submitSamePeriodAndAdmitFreshPair(){const previous=host.slots[0].value;(control(n=>n.type==='form').onSubmit as (e:unknown)=>void)({preventDefault(){}});const changed=host.slots[0].value!==previous;if(changed){host.mounted=false;render();host.mounted=true;cleanup?.();cleanup=host.effects.at(-1)!();}await flush();return {activePeriodObjectChanged:changed};}
it('period recovery same-period submit preserves an unknown export through the fresh pair',async()=>{const commands:ExportCommand[]=[],readsSeen:string[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards'){readsSeen.push(path);return Response.json(ready());}if(path==='/api/payroll-export/profiles'){readsSeen.push(path);return Response.json(mappings());}commands.push(JSON.parse(String(init?.body)));throw Error('Fictional unknown export');});await mount();selectEmployee();click('Create export');await flush();const submission=await submitSamePeriodAndAdmitFreshPair();const retry=actionNode('Retry same export');await proof('same-period-export',{submission,commands,readsSeen,retryPresent:!!retry});expect(readsSeen).toHaveLength(4);expect(retry).toBeDefined();(retry!.props.onClick as ()=>void)();await flush();expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);});
it('period recovery same-period submit preserves unknown mapping identity and expected revision through the fresh pair',async()=>{const commands:Record<string,unknown>[]=[],readsSeen:string[]=[];rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{if(path==='/api/timecards'){readsSeen.push(path);return Response.json(ready());}if(init?.method==='POST'){commands.push(JSON.parse(String(init.body)));throw Error('Fictional unknown mapping');}readsSeen.push(path);return Response.json(mappings());});await mount();(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});editMapping();(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();const submission=await submitSamePeriodAndAdmitFreshPair();(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');await flush();await proof('same-period-save',{submission,commands,readsSeen});expect(readsSeen).toHaveLength(4);expect(commands).toHaveLength(2);expect(commands[0]).toMatchObject({id:'33333333-3333-4333-8333-333333333333',expectedRevision:1});expect(commands[1]).toEqual(commands[0]);});
it('period recovery invalid submit leaves the committed snapshot draft and selection intact',async()=>{reads();await mount();editMapping();const previous=host.slots[0].value;const input=nodes(render()).find(n=>n.type==='input'&&n.props.type==='date')!;(input.props.onChange as (e:unknown)=>void)({target:{value:''}});(control(n=>n.type==='form').onSubmit as (e:unknown)=>void)({preventDefault(){}});await proof('invalid-period',{sameActivePeriodObject:host.slots[0].value===previous});expect(host.slots[0].value).toBe(previous);expect(html()).toContain('PRIVATE Payroll Employee');expect(html()).toContain('Work in progress mapping');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);expect(html()).toContain('Choose a period of 1 to 31 days.');});
function typePeriod(value:typeof period){for(const [index,date]of Object.values(value).entries()){const input=nodes(render()).filter(n=>n.type==='input'&&n.props.type==='date')[index];(input.props.onChange as (e:unknown)=>void)({target:{value:date}});}}
function submitPeriodForm(){(control(n=>n.type==='form').onSubmit as (e:unknown)=>void)({preventDefault(){}});}
it.each([['export','pending'],['save','pending'],['export','unknown'],['save','unknown']] as const)('period contract %s %s defers new active period until the exact uncertain command resolves',async(kind,initialState)=>{
 const commands:Record<string,unknown>[]=[],readsSeen:unknown[]=[];let rejectFirst!:(e:Error)=>void,committedReply:unknown,fixtureCommits=0;
 const firstResponse=new Promise<Response>((_resolve,reject)=>{rejectFirst=reject;});
 // This is a deterministic transport fixture, not a database or native browser.
 generatedReads(45000);const exportTransport=fetch;let currentMappings=mappings();
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  if(path==='/api/timecards'){const requested=JSON.parse(String(init?.body));readsSeen.push(requested);return Response.json(requested.startDate===period.startDate?ready():{...ready(),period:requested,cards:[]});}
  if(path==='/api/payroll-export/profiles'&&init?.method!=='POST')return Response.json(currentMappings);
  const command=JSON.parse(String(init?.body));commands.push(command);
  if(commands.length===1){fixtureCommits++;if(kind==='export')committedReply=await(await exportTransport(path,init)).json();else{const saved={id:command.id,revision:command.expectedRevision+1,profile:command.profile};currentMappings={state:'ready',profiles:[saved]};committedReply={state:'saved',profile:saved};}if(initialState==='unknown')throw Error('Fictional response lost after fixture commit');return firstResponse;}
  expect(command).toEqual(commands[0]);return Response.json(committedReply);
 });
 await mount();if(kind==='save')(control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value==='33333333-3333-4333-8333-333333333333').onChange as (e:unknown)=>void)({target:{value:'33333333-3333-4333-8333-333333333333'}});
 editMapping();if(kind==='save')(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});
 click(kind==='export'?'Create export':'Save mapping profile');await flush();expect(commands).toHaveLength(1);
 const oldActive=host.slots[0].value;typeNextPeriod();submitPeriodForm();
 await proof('contract-'+kind+'-'+initialState+'-deferral',{commands,readsSeen,fixtureCommits,firstResponseUnresolved:initialState==='pending'});
 expect(host.slots[0].value).toBe(oldActive);expect(host.slots[0].value).toEqual(period);expect(html()).toContain('PRIVATE Payroll Employee');expect(html()).toContain('Work in progress mapping');expect(html()).toContain('Finish or retry the current export or mapping save before changing the period.');expect(readsSeen).toEqual([period]);
 if(initialState==='pending'){rejectFirst(Error('Fictional response lost after fixture commit'));await flush();submitPeriodForm();expect(host.slots[0].value).toBe(oldActive);expect(html()).toContain('Finish or retry the current export or mapping save before changing the period.');}
 typePeriod(period);await submitSamePeriodAndAdmitFreshPair();expect(host.slots[0].value).toBe(oldActive);expect(readsSeen).toEqual([period,period]);
 if(kind==='export')click('Retry same export');else{(control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined).onChange as (e:unknown)=>void)({target:{checked:true}});click('Save mapping profile');}
 await rs.waitFor(()=>expect(html()).toContain(kind==='export'?/* B7 wording (NV-020); Phase 7: the verified export is the done state, same words *//* Final polish (Nov 21): the result replaces the form */'>Export ready</h2>':'Mapping saved as revision 2.'),{interval:1});expect(commands).toHaveLength(2);expect(commands[1]).toEqual(commands[0]);expect(fixtureCommits).toBe(1);
 typeNextPeriod();submitActualPeriod();await proof('contract-'+kind+'-'+initialState+'-resolved-fence',{commands,readsSeen,fixtureCommits});expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');expect(html()).not.toContain('Download CSV');expect(html()).not.toContain('Retry same export');
 host.mounted=false;render();host.mounted=true;cleanup?.();cleanup=host.effects.at(-1)!();await flush();expect(readsSeen).toEqual([period,period,nextPeriod]);expect(html()).toContain('0 selected');expectEmployeeSelection([]);expect(html()).not.toContain('PRIVATE Payroll Employee');expect(control(n=>n.type==='input'&&n.props.maxLength===120).value).toBe(neutralProfile().name);expect(commands).toHaveLength(2);
 await proof('contract-'+kind+'-'+initialState+'-admitted',{commands,readsSeen,fixtureCommits});
});

it('refreshes the actual 15-second budget early and preserves mapping drafts and selection',async()=>{
 let reads=0;rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(15000),observedAt:++reads===1?'2026-09-29T12:00:00Z':'2026-09-29T12:00:01Z'}):Response.json(mappings()));await mount();editMapping();await rs.advanceTimersByTimeAsync(14000);expect(reads).toBe(2);expect(html()).toContain('Work in progress mapping');expect(html()).toContain('1 selected');expectEmployeeSelection([source.employeeName]);await rs.advanceTimersByTimeAsync(2000);expect(html()).toContain('Work in progress mapping');expect(html()).toContain('PRIVATE Payroll Employee');
});
it('keeps the old 15-second deadline armed during one pending paired replacement',async()=>{
 let reads=0;const late=deferred<Response>();rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?(++reads===1?Response.json(ready(15000)):late.promise):Response.json(mappings()));await mount();editMapping();await rs.advanceTimersByTimeAsync(14999);expect(reads).toBe(2);expect(html()).toContain('Work in progress mapping');await rs.advanceTimersByTimeAsync(2);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Work in progress mapping');late.resolve(Response.json(ready(15000)));await flush();expect(html()).not.toContain('PRIVATE');expect(reads).toBe(2);
});
it('a changed source in an early 15-second replacement clears draft and selected employees',async()=>{
 let reads=0;rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(15000),cards:++reads===1?[card]:[]}):Response.json(mappings()));await mount();editMapping();await rs.advanceTimersByTimeAsync(10000);expect(reads).toBe(2);expect(html()).not.toContain('Work in progress mapping');expect(html()).toContain('0 selected');expectEmployeeSelection([]);expect(html()).not.toContain('PRIVATE Payroll Employee');
});
// DEC5 (Jose approved option B, Nov 23, 2026): while the week is still open, the waiting line says when its timecards can
// be approved without naming the week again (the Week field above it already shows it).
it('DEC5: an open week says when timecards can be approved, without repeating the week', async () => {
 const recorded = { ...source, entries: [{ id: 'entry-E1', locationId: 'fixture-office', locationName: 'Fixture office', positionId: null, positionName: null, sourceKind: 'RECORDED', adjustmentId: null, recordedVersion: 1, startAt: '2026-09-22T08:00:00Z', endAt: '2026-09-22T09:00:00Z', rawStartAt: '2026-09-22T08:00:00Z', rawEndAt: '2026-09-22T09:00:00Z', breaks: [] }] };
 const draft = { source: recorded, sourceHash: 'a'.repeat(32), revision: 0, state: 'DRAFT', history: [] };
 rs.stubGlobal('fetch', rs.fn(async (path: string) => path === '/api/timecards' ? Response.json({ ...ready(), cards: [draft] }) : Response.json(mappings())));
 const open = () => { host.cursor = 0; return PayrollExport({ initialPeriod: period, actorId, today: '2026-09-24' }); };
 open(); host.mounted = true; cleanup = host.effects[0](); await flush();
 const text = renderToStaticMarkup(open()).replace(/ /g, ' ');
 expect(text).toContain('Timecards can be approved from Mon, Sep 28.');
 expect(text).not.toContain('Its timecards');
 expect(text).not.toMatch(/Timecards for Sep 21/);
});


it('shows the Spanish receipt action after creating an export', async () => {
  language.current = 'es';
  generatedReads(45000);
  await mount();
  await click('Crear exportación');
  await rs.waitFor(() => expect(html()).toContain('Crear otra exportación'));
});

it('explains a period with no finalized timecards in Spanish', async () => {
  language.current = 'es';
  rs.stubGlobal('fetch', async (path: string) => Response.json(
    path === '/api/timecards' ? { ...ready(), cards: [] } : mappings(),
  ));
  await mount();
  expect(html()).toContain('Nadie ha finalizado su tarjeta de tiempo para estas fechas.');
});

it.each(['en','es'] as const)('launch-off in %s retains the selected period and makes no export projection request',async lang=>{
 language.current=lang;disabled=true;const fetcher=rs.fn();rs.stubGlobal('fetch',fetcher);await mount();
 expect(html()).toContain(lang==='en'?'Time exports are unavailable':'Las exportaciones de tiempo no están disponibles');
 expect(html()).toContain('/app/timecards?start=2026-09-21&amp;end=2026-09-27');
 expect(fetcher).not.toHaveBeenCalled();expect(html()).not.toContain('id="time-export-options"');
});
it.each(['profile','generate'] as const)('a private launch refusal on %s preserves period review',async action=>{
 reads();await mount();
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json(ready()):Response.json({state:'unavailable',reason:'PAYROLL_EXPORTS_DISABLED'},{status:403}));
 if(action==='generate'){selectEmployee();click('Create export');}else windowEvent('pageshow');
 await flush();expect(html()).toContain('Time exports are unavailable');expect(html()).toContain('/app/timecards?start=2026-09-21&amp;end=2026-09-27');
 expect(html()).not.toContain('Retry same export');expect(html()).not.toContain('PRIVATE');
});
it.each(['en','es'] as const)('a period-boundary refusal in %s preserves receipts and identifies the dates and zone',async lang=>{
 language.current=lang;reads();await mount();
 rs.stubGlobal('fetch',async()=>Response.json({state:'invalid',reason:'PERIOD_BOUNDARY_MISMATCH'},{status:400}));
 const create=nodes(render()).find(n=>n.type==='button'&&n.props.className==='c-btn c-btn--full')!;
 (create.props.onClick as ()=>void)();await flush();
 expect(html()).toContain(source.timeZone);expect(html()).toContain(lang==='en'?'Previous export receipts':'recibos de exportaciones anteriores');
 expect(html()).toContain('21');expect(html()).toContain('27');
 expect(nodes(render()).some(n=>typeof n.type==='function'&&n.type.name==='PayrollExportReceipts')).toBe(true);
});

it('a generated result checks launch policy before saving the verified CSV',async()=>{
 generatedReads(45000);await mount();selectEmployee();click('Create export');
 await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});
 const transport=rs.fn(async()=>Response.json({state:'unavailable',reason:'PAYROLL_EXPORTS_DISABLED'},{status:403}));
 rs.stubGlobal('fetch',transport);
 const file=rs.spyOn(URL,'createObjectURL');
 try{
  click('Download CSV');await flush();expect(transport).toHaveBeenCalledWith('/api/payroll-export/receipts',expect.objectContaining({method:'POST'}));
  expect(file).not.toHaveBeenCalled();
  const visible=nodes(render());
  expect(visible.some(n=>n.props.title==='Time exports are unavailable')).toBe(true);
  expect(visible.some(n=>n.type==='button'&&controlName(n)==='Download CSV')).toBe(false);
 }finally{file.mockRestore();}
});

it('keeps the loaded payroll view through an online window focus change',async()=>{reads();await mount();windowEvent('blur');windowEvent('focus');await flush();expect(html()).toContain('PRIVATE Payroll Employee');expect(rs.mocked(fetch)).toHaveBeenCalledTimes(2);});

it('returns a completed historical export to the same applied timecard period', async () => {
 generatedReads(45000);
 await mount();
 selectEmployee();
 click('Create export');
 await rs.waitFor(()=>expect(html()).toContain('Download CSV'),{interval:1});
 const back=html().match(/<a\b(?=[^>]*class="c-nav__back")[^>]*>/)?.[0];
 expect(back).toContain('href="/app/timecards?start=2026-09-21&amp;end=2026-09-27"');
});


it.each(['same','replacement','ineligible','empty'] as const)('untouched default membership follows an authorized %s source without retaining retired names',async kind=>{
 reads();await mount();
 expect(html()).toContain('Includes all finalized people (1) · 0 not finalized.');
 expectEmployeeSelection([source.employeeName]);
 const replacementSource={...source,employeeId:'PRIVATE-E2',employeeName:'PRIVATE Current Employee'};
 const replacementCard={...card,source:replacementSource,history:[{...card.history[0],snapshot:replacementSource}]};
 const currentCards=kind==='same'?[card]:kind==='replacement'?[replacementCard]:kind==='ineligible'?[{...replacementCard,state:'REOPENED'}]:[];
 rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({...ready(),observedAt:'2026-09-29T12:00:30Z',cards:currentCards}):Response.json(mappings()));
 await rs.advanceTimersByTimeAsync(30001);
 const eligible=kind==='same'?[source.employeeName]:kind==='replacement'?[replacementSource.employeeName]:[];
 expectEmployeeSelection(eligible);
 expect(employeeCheckboxes().map(controlName)).toEqual(currentCards.map(item=>employeeCheckboxName(item.source.employeeName)));
 expect(html()).toContain(eligible.length?'Includes all finalized people (1) · 0 not finalized.':`No finalized people to include · ${kind==='ineligible'?1:0} not finalized.`);
 expect(html()).not.toContain('0 selected');expect(html()).not.toContain('1 selected');
 if(kind==='ineligible')expect(employeeCheckboxes()[0].props.disabled).toBe(true);
 if(kind!=='same')expect(html()).not.toContain(source.employeeName);
});
