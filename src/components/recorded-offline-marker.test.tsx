import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,rs} from '@rstest/core';
rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{},push:()=>{},replace:()=>{}}),usePathname:()=>'/app/my-time',useSearchParams:()=>new URLSearchParams()}));
import {Details} from './timecards';
import {TIMECARDS_COPY} from './timecards-copy';
import {CorpTimecardDay} from './employee-mobile/hours-corp';
import {MobileLangProvider} from './employee-mobile/mobile-lang';
import type {Timecard,TimecardEntry} from '@/lib/timecards/project';

/* Clocker during outages (Dec 8, 2026; Codex contract §2): "The recorded-offline marker must survive in hours views". A
 * fictional punch saved offline, then the same punch after a correction. */
const entry=(over:Partial<TimecardEntry>={}):TimecardEntry=>({id:'entry-1',locationId:'loc-1',locationName:'Old San Juan',positionId:null,positionName:'Barista',sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,
 startAt:'2026-12-08T13:00:00Z',endAt:'2026-12-08T21:00:00Z',rawStartAt:'2026-12-08T13:00:00Z',rawEndAt:'2026-12-08T21:00:00Z',breaks:[],recordedOffline:true,...over});
const card=(entries:TimecardEntry[]):Timecard=>({startDate:'2026-12-07',endDate:'2026-12-13',employeeId:'emp-ana',employeeName:'Ana Costa',timeZone:'America/Puerto_Rico',pendingCorrections:0,entries,corrections:[],
 observedAt:'2026-12-08T22:00:00Z',startAt:'2026-12-07T04:00:00Z',endAt:'2026-12-14T04:00:00Z',recordedNanoseconds:'0',breakNanoseconds:'0',issues:[]});
const owner=(entries:TimecardEntry[],lang:'en'|'es'='en')=>renderToStaticMarkup(<Details card={card(entries)} T={TIMECARDS_COPY[lang]}/>);
const mine=(e:TimecardEntry,lang:'en'|'es'='en')=>renderToStaticMarkup(<MobileLangProvider value={lang}><CorpTimecardDay entry={e} zone="America/Puerto_Rico" status={{word:'Approved',tone:'teal' as never}} pill={null} period={{startDate:'2026-12-07',endDate:'2026-12-13'}}/></MobileLangProvider>);

it('labels an offline punch in Owner timecards and says how it was recorded',()=>{
 const page=owner([entry()]);
 expect(page).toContain('Recorded offline');expect(page).toContain('data-recorded-offline=""');
 expect(page).toContain('On a Clocker tablet during an outage, by the tablet’s clock');
 expect(owner([entry({recordedOffline:undefined})])).not.toContain('data-recorded-offline');
});
it('keeps the offline line after a correction, under the corrected label',()=>{
 const page=owner([entry({adjustmentId:'adj-1'})]);
 expect(page).toContain('Corrected entry');expect(page).toContain('data-recorded-offline=""');
});
it('says it in Spanish too',()=>{expect(owner([entry()],'es')).toContain('Registrado sin conexión');});
it('shows the Employee that their own punch was recorded offline',()=>{
 expect(mine(entry())).toContain('Recorded offline');expect(mine(entry())).toContain('A Clocker tablet saved this during an outage, by its own clock.');
 expect(mine(entry(),'es')).toContain('Una tableta Clocker lo guardó durante una interrupción');
 expect(mine(entry({recordedOffline:undefined}))).not.toContain('Recorded offline');
});

/* The Employee's other two views of their own time: My time on the web (EmployeeTimeView) and the phone web's Hours
 * records (HoursRecordsView). Same fictional punch, saved offline. */
import {EmployeeTimeView} from './employee-time-panel';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
import {HoursRecordsView} from './employee-mobile/hours-records';
import type {EmployeeTime,EmployeeTimeEntry} from '@/lib/employee-time';
const own=(over:Partial<EmployeeTimeEntry>={}):EmployeeTimeEntry=>({id:'own-1',locationName:'Old San Juan',clockInAt:'2026-12-08T13:00:00Z',clockOutAt:'2026-12-08T21:00:00Z',state:'CLOCKED_OUT',elapsedSeconds:28800,breakSeconds:0,breaks:[],recordedOffline:true,...over});
const time=(e:EmployeeTimeEntry):EmployeeTime=>({state:'ready',observedAt:'2026-12-08T22:00:00Z',validForMs:45000,timeZone:'America/Puerto_Rico',date:'2026-12-08',current:null,today:{entries:[e],recordedSeconds:28800,breakSeconds:0},recent:{entries:[],total:0,limit:20}});
it('marks an offline punch on My time, with the note in its details',()=>{
 const page=renderToStaticMarkup(<EmployeeTimeView state={{time:time(own()),paused:false,refreshing:false}} onRefresh={()=>{}}/>);
 expect(page).toContain('Recorded offline');expect(page).toContain('A Clocker tablet saved this during an outage, by its own clock.');
 expect(renderToStaticMarkup(<EmployeeTimeView state={{time:time(own({recordedOffline:undefined})),paused:false,refreshing:false}} onRefresh={()=>{}}/>)).not.toContain('Recorded offline');
 const es=renderToStaticMarkup(<PortalLangProvider lang="es"><EmployeeTimeView state={{time:time(own()),paused:false,refreshing:false}} onRefresh={()=>{}}/></PortalLangProvider>);
 expect(es).toContain('Registrado sin conexión');expect(es).toContain('Una tableta Clocker lo guardó durante una interrupción');
});
it('marks it on the phone web Hours list and in the open entry, in both languages',()=>{
 const list=(lang:'en'|'es',entryId:string|null)=>renderToStaticMarkup(<MobileLangProvider value={lang}><HoursRecordsView data={time(own())} entryId={entryId} onRefresh={()=>{}}/></MobileLangProvider>);
 expect(list('en',null)).toContain('Recorded offline');
 expect(list('en','own-1')).toContain('A Clocker tablet saved this during an outage, by its own clock.');
 expect(list('es',null)).toContain('Registrado sin conexión');
 expect(list('es','own-1')).toContain('Una tableta Clocker lo guardó durante una interrupción, según su propio reloj.');
});
