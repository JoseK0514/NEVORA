import {expect,it} from '@rstest/core';
import type {TimecardItem} from '@/lib/timecards/read-model';
import {timecardsFirstRun} from './timecards';
import {TIMECARDS_COPY} from './timecards-copy';

// First-run guidance requires one empty Owner card and verified setup evidence.
const item=(employeeId:string,recorded=false):TimecardItem=>({state:'DRAFT',revision:0,history:[],sourceHash:'a'.repeat(32),source:{} as TimecardItem['source'],
  card:{employeeId,employeeName:'Fictional Person',timeZone:'America/Puerto_Rico',startDate:'2026-11-30',endDate:'2026-12-06',pendingCorrections:0,corrections:[],
    entries:recorded?[{} as TimecardItem['card']['entries'][number]]:[],observedAt:'2026-12-02T12:00:00Z',startAt:'2026-11-30T04:00:00Z',endAt:'2026-12-07T04:00:00Z',
    recordedNanoseconds:recorded?'3600000000000':'0',breakNanoseconds:'0',issues:['period_open']}});

it('shows first run only for an Owner alone with no time and confirmed setup',()=>{
  expect(timecardsFirstRun([item('owner')],'owner',true,true)).toBe(true);
  // A Manager, someone else's card, a second person or recorded time keep the everyday page.
  expect(timecardsFirstRun([item('owner')],'owner',false,true)).toBe(false);
  expect(timecardsFirstRun([item('other')],'owner',true,true)).toBe(false);
  expect(timecardsFirstRun([item('owner'),item('other')],'owner',true,true)).toBe(false);
  expect(timecardsFirstRun([item('owner',true)],'owner',true,true)).toBe(false);
  expect(timecardsFirstRun([],'owner',true,true)).toBe(false);
});

it('keeps the ordinary Timecards view when a solo Owner opens an empty week after setup',()=>{
  expect(timecardsFirstRun([item('owner')],'owner',true,false)).toBe(false);
  expect(timecardsFirstRun([item('owner')],'owner',true,undefined)).toBe(false);
});

it('says the first-run card in English and Spanish',()=>{
  expect([TIMECARDS_COPY.en.firstRunTitle,TIMECARDS_COPY.en.firstRunLine,TIMECARDS_COPY.en.firstRunAction]).toEqual(
    ['No hours yet','Hours show up here once people clock in on a time clock tablet.','Set up the time clock']);
  expect([TIMECARDS_COPY.es.firstRunTitle,TIMECARDS_COPY.es.firstRunLine,TIMECARDS_COPY.es.firstRunAction]).toEqual(
    ['Aún no hay horas','Las horas aparecen aquí cuando alguien poncha entrada en una tableta de registro de tiempo.','Configurar el registro de tiempo']);
});
