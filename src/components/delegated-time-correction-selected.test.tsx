import * as actualReact from 'react' with {rstest:'importActual'};
import {beforeEach,expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
const host=rs.hoisted(()=>({cursor:0,lang:'en' as 'en'|'es',selected:true,blocked:null as null|'pending'|'finalized'}));
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=>host.lang}));
rs.mock('react',()=>({...actualReact,useEffect:()=>{},useState:(initial:unknown)=>{
 const i=host.cursor++;
 const snapshot={state:'ready',employeeName:'Fictional Employee',timeZone:'America/Puerto_Rico',targets:[],requests:[],locations:[{id:'L',name:'Main Office'}],...(host.selected?{shiftContext:{assignmentId:'A',date:'2026-11-26',locationId:'L',blocked:host.blocked,requestId:null}}:{})};
 const values=[null,snapshot,'missing','L',host.selected?'2026-11-26T':'',host.selected?'2026-11-26T':''];
 return [i<values.length?values[i]:typeof initial==='function'?(initial as ()=>unknown)():initial,()=>{}];
}}));
import {DelegatedTimeCorrectionForm} from './delegated-time-correction-form';
const render=()=>renderToStaticMarkup(<DelegatedTimeCorrectionForm employeeId="E" actorId="OWNER" authority={'a'.repeat(64)} recoveryScope={'b'.repeat(64)} assignmentId={host.selected?'A':undefined}/>);
beforeEach(()=>{host.cursor=0;host.lang='en';host.selected=true;host.blocked=null;});
it.each(['en','es'] as const)('selected shift %s has date/site summary, blank clock times, and optional end date rather than redundant pickers',lang=>{
 host.lang=lang;const html=render();expect(html).toContain('Main Office');expect(html).toContain(lang==='en'?'November 26, 2026':'26 de noviembre de 2026');
 expect(html).not.toContain('<select');expect(html).not.toContain('type="datetime-local"');expect(html.match(/type="time"/g)).toHaveLength(2);
 expect(html).toContain('<details');expect(html).toContain(lang==='en'?'Ends on another date':'Termina en otra fecha');expect(html.match(/type="date"/g)).toHaveLength(1);
 expect(html).not.toContain('value="08:00"');expect(html).toContain('type="checkbox"');
});
it('generic flow retains independent time target and full date/time capabilities',()=>{host.selected=false;const html=render();expect(html.match(/<select/g)).toHaveLength(2);expect(html).toContain('Main Office');expect(html.match(/type="datetime-local"/g)).toHaveLength(2);expect(html).not.toContain('<details');});
it.each(['pending','finalized'] as const)('selected %s context remains disabled with an explanation',blocked=>{host.blocked=blocked;const html=render();expect(html).toContain('disabled=""');expect(html).toContain(blocked==='pending'?'already waiting for review':'Reopen the finalized timecard');});
