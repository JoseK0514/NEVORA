import {describe,expect,it} from '@rstest/core';
import {projectReports} from './project';
import {recordedByDay} from './recorded-days';

const period={startDate:'2026-11-02',endDate:'2026-11-03'};
const boundary=(date:string,timeZone:string,at:string)=>({date,timeZone,at});
const boundaries=[boundary('2026-11-02','America/Puerto_Rico','2026-11-02T04:00:00Z'),boundary('2026-11-03','America/New_York','2026-11-03T05:00:00Z'),boundary('2026-11-04','America/New_York','2026-11-04T05:00:00Z')];
const entry={id:'T1',locationId:'L1',locationName:'Office',positionId:null,positionName:null,sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,startAt:'2026-11-03T04:15:00Z',endAt:'2026-11-03T06:00:00Z',rawStartAt:'2026-11-03T04:15:00Z',rawEndAt:'2026-11-03T06:00:00Z',breaks:[]};
function report(){return projectReports({workspaceId:'W1',timeZone:'America/Puerto_Rico',observedAt:'2026-11-05T12:00:00Z',period,
 cards:[{source:{...period,employeeId:'E1',employeeName:'Avery',timeZone:'America/Puerto_Rico',periodEndTimeZone:'America/New_York',periodBoundaries:boundaries,pendingCorrections:0,corrections:[],entries:[entry]},sourceHash:'a'.repeat(32),revision:0,state:'DRAFT',history:[]}],schedules:[],requests:[],changes:[],publications:[],attendanceSources:[],publishedWeeks:[]});}
describe('Insights captured daily recorded time',()=>{
 it('preserves 105 minutes across the Puerto Rico to New York calendar transition',()=>{
  const result=report();expect(result.summary.recordedNanoseconds).toBe('6300000000000');
  expect(recordedByDay(result)).toEqual([{date:'2026-11-02',minutes:45},{date:'2026-11-03',minutes:60}]);
 });
 it('uses each finalized card’s captured boundaries rather than the current workspace zone',()=>{
  const result=report();result.cards[0].state='FINALIZED';result.timeZone='America/Los_Angeles';
  expect(recordedByDay(result)).toEqual([{date:'2026-11-02',minutes:45},{date:'2026-11-03',minutes:60}]);
 });
 it('uses an applied rollover instant instead of reconstructing midnight',()=>{
  const result=report();const card=result.cards[0].card;
  card.timeZone='America/Los_Angeles';card.periodEndTimeZone='America/Puerto_Rico';
  card.periodBoundaries=[boundary('2026-11-02','America/Los_Angeles','2026-11-02T08:00:00Z'),{...boundary('2026-11-03','America/Puerto_Rico','2026-11-03T04:30:00Z'),transition:{fromTimeZone:'America/Los_Angeles',effectiveAt:'2026-11-03T04:30:00Z'}},boundary('2026-11-04','America/Puerto_Rico','2026-11-04T04:00:00Z')];
  card.entries=[{...card.entries[0],startAt:'2026-11-03T03:45:00Z',endAt:'2026-11-03T05:30:00Z'}];
  expect(recordedByDay(result)).toEqual([{date:'2026-11-02',minutes:45},{date:'2026-11-03',minutes:60}]);
 });
 it('clips an open entry at the captured observation',()=>{
  const result=report();result.cards[0].card.entries[0].endAt=null;result.observedAt='2026-11-03T06:00:00Z';
  expect(recordedByDay(result)).toEqual([{date:'2026-11-02',minutes:45},{date:'2026-11-03',minutes:60}]);
 });
 it('keeps true zero distinct from projection failure',()=>{
  const result=report();result.cards[0].card.entries=[];result.summary.recordedNanoseconds='0';
  expect(recordedByDay(result)).toEqual([{date:'2026-11-02',minutes:0},{date:'2026-11-03',minutes:0}]);
 });
 it('fails visibly when daily recorded totals cannot reconcile with the report',()=>{
  const result=report();result.summary.recordedNanoseconds='1';expect(recordedByDay(result)).toBeNull();
 });
});
