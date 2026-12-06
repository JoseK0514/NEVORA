const language=rs.hoisted(()=>({value:'en' as 'en'|'es'}));
rs.mock('@/lib/i18n/portal-lang', () => ({ usePortalLang: () => language.value }));
import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import type {ReactElement,ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createHash} from 'node:crypto';
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
const host=rs.hoisted(()=>({cursor:0,mounted:false,slots:[] as {value:unknown}[],effects:[] as (()=>void|(()=>void))[]}));
rs.mock('react',()=>({...rstestOriginal0,
 useCallback:(callback:unknown)=>callback,
 useState:(initial:unknown)=>{const i=host.cursor++;const slot=host.slots[i]??(host.slots[i]={value:typeof initial==='function'?(initial as ()=>unknown)():initial});return [slot.value,(next:unknown)=>{slot.value=typeof next==='function'?(next as (old:unknown)=>unknown)(slot.value):next;}];},
 useRef:(initial:unknown)=>{const i=host.cursor++;return (host.slots[i]??(host.slots[i]={value:{current:initial}})).value;},
 useEffect:(effect:()=>void|(()=>void))=>{if(!host.mounted)host.effects.push(effect);},
}));
// This selection-state harness owns the parent hook slots; presentational layout hooks are browser-tested.
rs.mock('./compact-action-label',()=>({CompactActionLabel:({full,fullName}:{full:string;fullName?:string})=>rstestOriginal0.createElement('span',null,fullName??full)}));
import {PayrollExport} from './payroll-export';
import {CompactActionLabel} from './compact-action-label';
import {PayrollExportMapping} from './payroll-export-mapping';
import {POST as createExportRoute} from '@/app/api/payroll-export/route';
import {canonicalPayrollExport, mappedPayrollCsv, neutralProfile} from '@/lib/payroll-export/model';
import {parseExportCommand, type ExportCommand} from '@/lib/payroll-export/command';
import {stableExportJson} from '@/lib/payroll-export/json';
const createFromFixture = rs.hoisted(() => rs.fn());
rs.mock('@/lib/auth/session', () => ({
 getSession: async () => ({id:'OWNER', role:'OWNER'}),
 requireSessionMutationProof: async () => ({employee:{id:'OWNER', role:'OWNER'}}),
}));
rs.mock('@/lib/payroll-export/service', () => ({
 parseExportCommand:(value:unknown)=>parseExportCommand(value),
 createPayrollExport:createFromFixture,
}));
const period={startDate:'2026-09-21',endDate:'2026-09-27'};
function card(id:string,finalized=true,recorded=false){const source={...period,employeeId:id,employeeName:`PRIVATE ${id}`,timeZone:'America/Puerto_Rico',pendingCorrections:0,entries:recorded?[{id:'entry-'+id,locationId:'fixture-office',locationName:'Fixture office',positionId:null,positionName:null,sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,startAt:'2026-09-22T08:00:00Z',endAt:'2026-09-22T09:00:00Z',rawStartAt:'2026-09-22T08:00:00Z',rawEndAt:'2026-09-22T09:00:00Z',breaks:[]}]:[],corrections:[]};return {source,state:finalized?'FINALIZED':'DRAFT',revision:finalized?1:0,sourceHash:'a'.repeat(32),history:finalized?[{operationId:'22222222-2222-4222-8222-222222222222',revision:1,action:'FINALIZE',occurredAt:'2026-09-28T12:00:00Z',actorName:'Fictional Reviewer',note:null,sourceHash:'a'.repeat(32),snapshot:source}]:[]};}
let cleanup:void|(()=>void);
function render(){host.cursor=0;return PayrollExport({initialPeriod:period,actorId:'OWNER'});}
const html=()=>renderToStaticMarkup(render());
function nodes(v:ReactNode):ReactElement<Record<string,unknown>>[]{if(Array.isArray(v))return v.flatMap(nodes);if(!v||typeof v!=='object'||!('props'in v))return [];const n=v as ReactElement<Record<string,unknown>>;if(n.type===PayrollExportMapping){const mapping=n as ReactElement<Parameters<typeof PayrollExportMapping>[0]>;return [n,...nodes(PayrollExportMapping(mapping.props))];}return [n,...nodes(n.props.children as ReactNode)];}
function labelText(value:ReactNode):string{if(value&&typeof value==='object'&&'type'in value&&value.type===CompactActionLabel){const props=(value as ReactElement<{full:string;fullName?:string}>).props;return props.fullName??props.full;}if(typeof value==='string'||typeof value==='number')return String(value);if(Array.isArray(value))return value.map(labelText).join('');if(value&&typeof value==='object'&&'props'in value)return labelText((value as ReactElement<{children?:ReactNode}>).props.children);return '';}
const controlName=(node:ReactElement<Record<string,unknown>>)=>typeof node.props['aria-label']==='string'?node.props['aria-label']:labelText(node.props.children as ReactNode);
function control(test:(n:ReactElement<Record<string,unknown>>)=>boolean){const n=nodes(render()).find(test);if(!n)throw Error('Missing rendered control');return n.props;}
const click=(label:string)=>(control(n=>n.type==='button'&&controlName(n)===label).onClick as ()=>unknown)();
const flush=()=>rs.advanceTimersByTimeAsync(0);
async function mount(cards=[card('E1'),card('DRAFT',false)],validForMs=45000){rs.stubGlobal('fetch',async(path:string)=>path==='/api/timecards'?Response.json({state:'ready',observedAt:'2026-09-29T12:00:00Z',validForMs,cards}):Response.json({state:'ready',profiles:[]}));render();host.mounted=true;cleanup=host.effects[0]();await flush();}
beforeEach(()=>{language.value='en';host.cursor=0;host.mounted=false;host.slots=[];host.effects=[];rs.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','Date','performance']});rs.stubGlobal('window',new EventTarget());rs.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));rs.stubGlobal('navigator',{onLine:true});});
afterEach(()=>{cleanup?.();cleanup=undefined;rs.unstubAllGlobals();rs.useRealTimers();});
it('deliberately selects only visible finalized cards and exposes the exclusion count',async()=>{
 await mount();expect(html()).toContain('Includes all finalized people (1)');click('Select all finalized timecards');expect(html()).toContain('1 selected');expect(html()).toContain('1 not finalized');
 expect(control(n=>n.type==='input'&&n.props['aria-label']==='Export PRIVATE E1').checked).toBe(true);expect(control(n=>n.type==='input'&&n.props['aria-label']==='Export PRIVATE DRAFT').checked).toBe(false);
 click('Clear employee selection');expect(html()).toContain('0 selected');
});
it('selects at most 100 visible finalized cards and explicitly reports overflow',async()=>{
 await mount(Array.from({length:101},(_,i)=>card(`E${i}`)));expect(html()).toContain('Includes the first 100 finalized people');click('Select all finalized timecards');expect(html()).toContain('100 selected');expect(html()).toContain('Select up to 100 people at a time.');
 expect(control(n=>n.type==='input'&&n.props['aria-label']==='Export PRIVATE E100').disabled).toBe(true);
});

function chooseEmployee(id:string, checked:boolean) {
 const box=control(n=>n.type==='input'&&n.props['aria-label']===`${language.value==='es'?'Exportar las horas de':'Export'} PRIVATE ${id}`);
 (box.onChange as (event:unknown)=>void)({target:{checked}});
}

it('uses up to 100 finalized people only when the Owner leaves selection untouched',async()=>{
 const ids=Array.from({length:101},(_,i)=>`E${i}`);
 await mount([card('draft',false),...ids.map(id=>card(id))]);
 const commands:ExportCommand[]=[];
 rs.stubGlobal('fetch',async(_path:string,init:RequestInit)=>{
  commands.push(JSON.parse(String(init.body)));
  return Response.json({state:'already_generated'},{status:409});
 });
 click('Create export');await flush();
 expect(commands.map(command=>command.cards.map(row=>row.employeeId))).toEqual([ids.slice(0,100)]);
});

it.each(['Clear','uncheck'])('keeps an explicit empty selection empty after %s with over 100 eligible people',async how=>{
 await mount(Array.from({length:101},(_,i)=>card(`E${i}`)));
 click('Clear employee selection');
 chooseEmployee('E100',true);
 if(how==='Clear')click('Clear employee selection');
 else chooseEmployee('E100',false);
 const commands:ExportCommand[]=[];
 rs.stubGlobal('fetch',async(_path:string,init:RequestInit)=>{
  commands.push(JSON.parse(String(init.body)));
  return Response.json({state:'already_generated'},{status:409});
 });
 const create=control(n=>n.type==='button'&&controlName(n)==='Create export');
 expect(create.disabled).toBe(true);
 expect(html()).toContain('Choose 1 to 100 finalized employees');
 (create.onClick as ()=>void)();await flush();
 expect(commands).toHaveLength(0);
 chooseEmployee('E100',true);
 click('Create export');await flush();
 expect(commands.map(command=>command.cards.map(row=>row.employeeId))).toEqual([['E100']]);
});

it.each([
 {lang:'en',createLabel:'Create export',retryLabel:'Retry same export',saveLabel:'Save mapping profile',reason:'no ID for your payroll system'},
 {lang:'es',createLabel:'Crear exportación',retryLabel:'Reintentar la misma exportación',saveLabel:'Guardar perfil de columnas',reason:'no tiene ID para tu sistema de nómina'},
] as const)('releases a confirmed missing-provider-ID refusal for correction in $lang',async({lang,createLabel,retryLabel,saveLabel,reason})=>{
 language.value=lang;
 const layout={...neutralProfile(),columns:[{header:'External ID',source:'providerEmployeeId' as const}],employeeMappings:[]};
 let saved={id:'33333333-3333-4333-8333-333333333333',revision:1,profile:layout};
 const employee=card('E1');
 const observedAt='2026-09-29T12:00:00Z';
 const commands:ExportCommand[]=[];
 const answers:{status:number;body:unknown}[]=[];
 createFromFixture.mockImplementation(async(_proof:unknown,command:ExportCommand)=>{
  const model=canonicalPayrollExport('W',observedAt,period,[employee],command.cards.map(row=>row.employeeId));
  const csv=mappedPayrollCsv(model,saved.profile);
  const sha=(text:string)=>createHash('sha256').update(text).digest('hex');
  return {model,profile:saved.profile,profileId:saved.id,profileRevision:saved.revision,operationId:command.operationId,csv,csvSha256:sha(csv),canonicalSha256:sha(stableExportJson(model))};
 });
 rs.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  if(path==='/api/timecards')return Response.json({state:'ready',observedAt,validForMs:45000,cards:[employee]});
  if(path==='/api/payroll-export/profiles'){
   if(init?.method==='POST'){
    const change=JSON.parse(String(init.body));
    saved={id:change.id,revision:change.expectedRevision+1,profile:change.profile};
    return Response.json({state:'saved',profile:saved});
   }
   return Response.json({state:'ready',profiles:[saved]});
  }
  commands.push(JSON.parse(String(init?.body)));
  const headers=new Headers(init?.headers);headers.set('origin','https://fixture.test');
  const response=await createExportRoute(new Request('https://fixture.test'+path,{...init,headers}));
  answers.push({status:response.status,body:await response.clone().json()});
  return response;
 });
 render();host.mounted=true;cleanup=host.effects[0]();await flush();
 const chooseLayout=(id:string)=>{
  const radio=control(n=>n.type==='input'&&n.props.type==='radio'&&n.props.value===id);
  expect(radio.disabled).toBe(false);
  (radio.onChange as (event:unknown)=>void)({target:{value:id}});
 };
 chooseLayout(saved.id);
 click(createLabel);await flush();
 await rs.waitFor(()=>expect(answers).toEqual([{status:400,body:{state:'invalid',reason:'PROVIDER_EMPLOYEE_MAPPING_REQUIRED'}}]),{interval:1});
 expect(html()).toContain(reason);
 expect(html()).not.toContain(retryLabel);
 const create=control(n=>n.type==='button'&&controlName(n)===createLabel);
 expect(create.disabled).toBe(true);
 (create.onClick as ()=>void)();await flush();
 expect(commands).toHaveLength(1);
 expect(control(n=>n.type==='fieldset').disabled).toBe(false);
 const personLabel=nodes(render()).find(n=>n.type==='label'&&labelText(n.props.children as ReactNode)==='PRIVATE E1')!;
 const providerId=nodes(personLabel.props.children as ReactNode).find(n=>n.type==='input')!;
 (providerId.props.onChange as (event:unknown)=>void)({target:{value:'FICT-001'}});
 const review=control(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.disabled===undefined);
 (review.onChange as (event:unknown)=>void)({target:{checked:true}});
 click(saveLabel);await flush();
 expect(html()).not.toContain(reason);
 expect(control(n=>n.type==='button'&&controlName(n)===createLabel).disabled).toBe(false);
 click(createLabel);await flush();
 await rs.waitFor(()=>expect(html()).toContain(lang==='es'?'Descargar CSV':'Download CSV'),{interval:1});
 expect(answers[1]).toMatchObject({status:200,body:{state:'generated',export:{csv:expect.stringContaining('FICT-001')}}});
 expect(commands.map(({profileId,profileRevision})=>[profileId,profileRevision])).toEqual([[saved.id,1],[saved.id,2]]);
 expect(commands[1].operationId).not.toBe(commands[0].operationId);
});
it('refresh and expiry remove the convenience selection with protected private data',async()=>{
 await mount(undefined,1000);click('Select all finalized timecards');window.dispatchEvent(new Event('pageshow'));await flush();expect(html()).toContain('0 selected');
 click('Select all finalized timecards');rs.stubGlobal('fetch',()=>new Promise<Response>(()=>{}));await rs.advanceTimersByTimeAsync(1001);expect(html()).not.toContain('PRIVATE');expect(html()).not.toContain('Select visible finalized timecards');
});

it('guides recorded approval and reviewed zero-time finalization separately while preserving finalized-only selection',async()=>{
 const approved=card('APPROVED');
 await mount([card('FINALIZED'),card('DRAFT',false,true),{...approved,state:'APPROVED',history:approved.history.map(h=>({...h,action:'APPROVE'}))},card('BLANK',false)]);
 const rendered=html();
 // BR-2 (Nov 14): the step export is missing, finalizing, is named for every timecard that isn't finalized.
 expect(rendered).toContain('Approve 1 timecard, then finalize 2 first');
 expect(rendered).toContain('start=2026-09-21&amp;end=2026-09-27');
 click('Select all finalized timecards');expect(html()).toContain('1 selected');
 expect(control(n=>n.type==='input'&&n.props['aria-label']==='Export PRIVATE APPROVED').disabled).toBe(true);
 expect(control(n=>n.type==='input'&&n.props['aria-label']==='Export PRIVATE BLANK').checked).toBe(false);
});

it('keeps the Spanish visible selection label in its name and the full explanation in its description',async()=>{
 language.value='es';await mount();
 const visible='Seleccionar todas las finalizadas';
 const button=control(n=>n.type==='button'&&labelText(n.props.children as ReactNode)===visible);
 expect(button['aria-label']).toBeUndefined();
 const label=nodes(render()).find(n=>n.type===CompactActionLabel)!;
 expect(label.props).toMatchObject({full:visible,short:'Elegir todas',fullName:visible});
 expect(button['aria-describedby']).toBe('time-export-select-all-description');
 const description=control(n=>n.props.id===button['aria-describedby']);
 expect(labelText(description.children as ReactNode)).toBe('Seleccionar todas las tarjetas de tiempo finalizadas');
 click(visible);
 expect(nodes(render()).filter(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.checked)).toHaveLength(1);
 click('Borrar selección de empleados');
 expect(nodes(render()).filter(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.checked)).toHaveLength(0);
});

it.each(['en','es'] as const)('names default-all, explicit membership and cleared selection truthfully in %s',async lang=>{
 language.value=lang;
 await mount([card('E1',true,true),card('D1',false),card('D2',false),card('D3',false)]);
 expect(html()).toContain(lang==='en'?'Includes all finalized people (1) · 3 not finalized.':'Incluye a todas las personas con horas finalizadas (1) · 3 sin finalizar.');
 expect(control(n=>n.type==='button'&&controlName(n)===(lang==='en'?'Create export':'Crear exportación')).disabled).toBe(false);
 chooseEmployee('E1',true);
 expect(html()).toContain(lang==='en'?'1 selected · 3 not finalized.':'Selección: 1 · Sin finalizar: 3.');
 chooseEmployee('E1',false);
 expect(html()).toContain(lang==='en'?'0 selected · 3 not finalized.':'Selección: 0 · Sin finalizar: 3.');
 expect(control(n=>n.type==='button'&&controlName(n)===(lang==='en'?'Create export':'Crear exportación')).disabled).toBe(true);
});

it.each(['en','es'] as const)('names an untouched export with no eligible people in %s',async lang=>{language.value=lang;await mount([card('D1',false),card('D2',false),card('D3',false)]);expect(html()).toContain(lang==='en'?'No finalized people to include · 3 not finalized.':'No hay personas con horas finalizadas para incluir · 3 sin finalizar.');});

it('shows exactly the default file members and subtracts only the person unchecked', async () => {
 const first=card('E1',true,true);
 const second=card('E2',true,true);
 const longerEntry=second.source.entries[0];
 longerEntry.endAt=longerEntry.rawEndAt='2026-09-22T11:00:00Z';
 await mount([first,second,card('DRAFT',false)]);
 const headline=()=>labelText(control(n=>n.props.className==='c-pay__strong').children as ReactNode);
 expect(headline()).toBe('2 people · 4 h');
 const box=(id:string)=>control(n=>n.type==='input' && n.props['aria-label']==='Export PRIVATE '+id);
 expect(box('E1').checked).toBe(true);
 expect(box('E2').checked).toBe(true);
 expect(box('DRAFT').checked).toBe(false);
 expect(box('DRAFT').disabled).toBe(true);
 expect(control(n=>n.type==='button' && controlName(n)==='Clear employee selection').disabled).toBe(false);
 chooseEmployee('E1',false);
 expect(box('E2').checked).toBe(true);
 expect(headline()).toBe('1 person · 3 h');
 const commands:ExportCommand[]=[];
 rs.stubGlobal('fetch',async(_path:string,init:RequestInit)=>{
   commands.push(JSON.parse(String(init.body)));
   return Response.json({state:'already_generated'},{status:409});
 });
 click('Create export');await flush();
 expect(commands.map(command=>command.cards.map(row=>row.employeeId))).toEqual([['E2']]);
});

it('counts only the first hundred in the default file and clears that default in one step', async () => {
 await mount(Array.from({length:101},(_,i)=>card('E'+i)));
 expect(html()).toContain('100 people · ');
 expect(html()).not.toContain('101 people · ');
 expect(control(n=>n.type==='input' && n.props['aria-label']==='Export PRIVATE E100').checked).toBe(false);
 click('Clear employee selection');
 expect(labelText(control(n=>n.props.className==='c-pay__strong').children as ReactNode)).toBe('0 people · 0 h');
 expect(control(n=>n.type==='button' && controlName(n)==='Create export').disabled).toBe(true);
});
