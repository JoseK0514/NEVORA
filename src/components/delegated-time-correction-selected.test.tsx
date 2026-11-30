import * as actualReact from 'react' with {rstest:'importActual'};
import {beforeEach,expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
const host=rs.hoisted(()=>({cursor:0,lang:'en' as 'en'|'es',selected:true,selfService:true,hasReviewer:true,workspaceReviewer:true,hasPending:false,saved:false,blocked:null as null|'pending'|'finalized'}));
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=>host.lang}));
rs.mock('react',()=>({...actualReact,useEffect:()=>{},useState:(initial:unknown)=>{
 const i=host.cursor++;
 const snapshot={state:'ready',employeeName:'Fictional Employee',timeZone:'America/Puerto_Rico',targets:[],reviewPreflight:{status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:host.workspaceReviewer,independentlyReviewableLocationIds:host.hasReviewer?['L']:[],targetCanSelfRequest:host.selfService},requests:host.hasPending?[{id:'P',locationId:'L',status:'PENDING'}]:[],locations:[{id:'L',name:'Main Office'}],...(host.selected?{shiftContext:{assignmentId:'A',date:'2026-11-26',locationId:'L',blocked:host.blocked,requestId:null}}:{})};
 if(host.saved && i===8)return ['saved',()=>{}];
 const values=[null,snapshot,'missing','L',host.selected?'2026-11-26T':'',host.selected?'2026-11-26T':''];
 return [i<values.length?values[i]:typeof initial==='function'?(initial as ()=>unknown)():initial,()=>{}];
}}));
import {DelegatedTimeCorrectionForm} from './delegated-time-correction-form';
const render=(owner=true)=>renderToStaticMarkup(<DelegatedTimeCorrectionForm employeeId="E" actorId="OWNER" viewerIsOwner={owner} returnHref="/app/timecards?start=2026-11-23" authority={'a'.repeat(64)} recoveryScope={'b'.repeat(64)} assignmentId={host.selected?'A':undefined}/>);
beforeEach(()=>{host.cursor=0;host.lang='en';host.selected=true;host.blocked=null;host.selfService=true;host.hasReviewer=true;host.workspaceReviewer=true;host.hasPending=false;host.saved=false;});
it.each(['en','es'] as const)('selected shift %s has date/site summary, blank clock times, and optional end date rather than redundant pickers',lang=>{
 host.lang=lang;const html=render();expect(html).toContain('Main Office');expect(html).toContain(lang==='en'?'November 26, 2026':'26 de noviembre de 2026');
 expect(html).not.toContain('<select');expect(html).not.toContain('type="datetime-local"');expect(html.match(/type="time"/g)).toHaveLength(2);
 expect(html).toContain('<details');expect(html).toContain(lang==='en'?'Ends on another date':'Termina en otra fecha');expect(html.match(/type="date"/g)).toHaveLength(1);
 expect(html).not.toContain('value="08:00"');expect(html).toContain('type="checkbox"');
});
it('generic flow retains independent time target and full date/time capabilities',()=>{host.selected=false;const html=render();expect(html.match(/<select/g)).toHaveLength(2);expect(html).toContain('Main Office');expect(html.match(/type="datetime-local"/g)).toHaveLength(2);expect(html).not.toContain('<details');});
it.each(['pending','finalized'] as const)('selected %s context remains disabled with an explanation',blocked=>{host.blocked=blocked;const html=render();expect(html).toContain('disabled=""');expect(html).toContain(blocked==='pending'?'already waiting for review':'Reopen the finalized timecard');});

it.each([
 ['en', true], ['en', false], ['es', true], ['es', false],
] as const)('explains who can review in %s with selected shift %s', (lang, selected) => {
 host.lang = lang;
 host.selected = selected;
 const html = render();
 expect(html).toContain(lang === 'en' ? 'I checked the hours and the reason.' : 'Verifiqué las horas y el motivo.');
 expect(html).toContain(lang === 'en' ? 'An Owner or a manager with time-review access' : 'Un dueño o un gerente con permiso para revisar horas');
});

it.each([true, false])('prevents an unreviewable new missing-time request before entry, selected %s', selected => {
 host.selected = selected;
 host.hasReviewer = false;
 const html = render();
 expect(html).toContain('No other reviewer for this location');
 expect(html).toContain('Fix a missed punch');
 expect(html).toContain('Time corrections');
 expect(html).not.toContain('<textarea');
 expect(html).not.toContain('type="submit"');
 if (!selected) expect(html.match(/<select/g)).toHaveLength(2);
});
it('routes an Owner to Team when the employee cannot request the correction', () => {
 host.hasReviewer = false;
 host.selfService = false;
 const html = render();
 expect(html).toContain('href="/app/employees"');
 expect(html).not.toContain('Fix a missed punch');
});
it('directs an Owner to check existing pending requests before asking the employee to submit', () => {
 host.hasReviewer = false;
 host.hasPending = true;
 const html = render();
 expect(html).toContain('pending request');
 expect(html).toContain('href="/app/timecards/corrections"');
 expect(html).not.toContain('Fix a missed punch');
});

it('shows a sole Owner the employee route before asking for a time target', () => {
 host.workspaceReviewer = false;
 host.hasReviewer = false;
 host.selected = false;
 const html = render();
 expect(html).toContain('No one else can review this correction');
 expect(html).toContain('Fix a missed punch');
 expect(html).not.toContain('<select');
 expect(html).not.toContain('<textarea');
});

it('gives the Manager a way back after submitting even without queue permission', () => {
 host.saved = true;
 const html = render(false);
 expect(html).toContain('Correction request sent');
 expect(html).toContain('href="/app/timecards?start=2026-11-23"');
 expect(html).not.toContain('See correction requests');
 expect(html).toContain('Back to Time');
});
