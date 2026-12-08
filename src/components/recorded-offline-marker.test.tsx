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
