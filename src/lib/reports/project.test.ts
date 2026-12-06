import {describe,expect,it} from '@rstest/core';
import {projectReports} from './project';
import {projectTimecard} from '../timecards/project';
import {makeAttendanceSource,makeRecordedEntry} from '../../test/fixtures/attendance-exceptions';
import {projectAttendanceForPeriod} from '../attendance/project';
const source={employeeId:'E1',employeeName:'Avery',timeZone:'America/Puerto_Rico',startDate:'2026-09-21',endDate:'2026-09-27',pendingCorrections:0,
  corrections:[],entries:[{id:'T1',locationId:'L1',locationName:'Office',positionId:'P1',positionName:'Historical support',sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,
    startAt:'2026-09-22T12:00:00Z',endAt:'2026-09-22T20:00:00Z',rawStartAt:'2026-09-22T12:00:00Z',rawEndAt:'2026-09-22T20:00:00Z',breaks:[]}]};
const cards=[{source,card:projectTimecard(source,'2026-10-01T12:00:00Z'),sourceHash:'a'.repeat(32),revision:0,state:'DRAFT',history:[]}];
const data={workspaceId:'W1',timeZone:'America/Puerto_Rico',observedAt:'2026-10-01T12:00:00Z',period:{startDate:'2026-09-21',endDate:'2026-09-27'},cards,
  schedules:[{id:'S1',employeeId:'E1',locationId:'L1',locationName:'Office',positionId:'P1',positionName:'Support',date:'2026-09-22',startTime:'08:00',endTime:'16:00',revisionId:'R1',revisionNumber:1,isCalloutApproved:false}],
  requests:[],changes:[],publications:[],attendanceSources:[],publishedWeeks:['2026-09-14','2026-09-21']};
describe('D4 report definitions and provenance',()=>{
  it.each(['03:00','00:00','24:00','00:00:00','24:00:00'])('does not propagate an ambiguous shift ending %s into an unoccupied valid business day',endTime=>{
    const schedules=[{...data.schedules[0],date:'2026-11-01',startTime:'01:30',endTime},
      {...data.schedules[0],id:'S2',date:'2026-11-02',startTime:'08:00',endTime:'16:00'}];
    const report=projectReports({...data,timeZone:'America/New_York',cards:[],period:{startDate:'2026-11-01',endDate:'2026-11-02'},publishedWeeks:['2026-10-26','2026-11-02'],schedules});
    expect(report.scheduledByDay?.rows).toEqual([
      {employeeId:'E1',date:'2026-11-01',scheduledNanoseconds:null,unresolvedScheduleCount:1},
      {employeeId:'E1',date:'2026-11-02',scheduledNanoseconds:'28800000000000',unresolvedScheduleCount:0}]);
  });
  it('splits published overnight planned time by workplace day and keeps incomplete plans unknown',()=>{
    const schedules=[{...data.schedules[0],startTime:'22:00',endTime:'06:00'}];
    expect(projectReports({...data,schedules})).toMatchObject({scheduledByDay:{state:'complete',basis:'latest_published_elapsed_v1',rows:[
      {employeeId:'E1',date:'2026-09-22',scheduledNanoseconds:'7200000000000',unresolvedScheduleCount:0},
      {employeeId:'E1',date:'2026-09-23',scheduledNanoseconds:'21600000000000',unresolvedScheduleCount:0}]}});
    expect(projectReports({...data,schedules,publishedWeeks:[]})).toMatchObject({scheduledByDay:{state:'unpublished',rows:[{scheduledNanoseconds:null},{scheduledNanoseconds:null}]}});
  });
  it('aggregates canonical elapsed time by employee, location and captured historical position',()=>{
    const report=projectReports(data);
    expect(report.hoursByEmployee[0].recordedNanoseconds).toBe('28800000000000');
    expect(report.hoursByLocation[0].recordedNanoseconds).toBe('28800000000000');
    expect(report.hoursByPosition[0].name).toBe('Historical support');
  });
  it('compares the explicitly identified current published plan with effective actual time',()=>{
    const report=projectReports(data);
    expect(report.scheduleVsActual[0]).toMatchObject({scheduledNanoseconds:'28800000000000',recordedNanoseconds:'28800000000000',differenceNanoseconds:'0'});
  });
  it('keeps an unpublished plan unavailable instead of zero',()=>{const report=projectReports({...data,publishedWeeks:[]});expect(report.planCoverage.state).toBe('unpublished');expect(report.scheduleVsActual[0].scheduledNanoseconds).toBeNull();expect(report.scheduleVsActual[0].differenceNanoseconds).toBeNull();});
  it('accepts a published empty plan as zero assigned time',()=>{expect(projectReports({...data,schedules:[]}).scheduleVsActual[0].scheduledNanoseconds).toBe('0');});
  it('excludes released callout assignments from scheduled coverage',()=>{
    expect(projectReports({...data,schedules:[{...data.schedules[0],isCalloutApproved:true}]}).scheduleVsActual[0].scheduledNanoseconds).toBe('0');
  });
  it('does not fabricate overtime or policy-dependent reliability/stability scores',()=>{
    const report=projectReports(data);
    expect(report.overtime.state).toBe('unavailable');
    expect(report.coverageReliability.score).toBeNull();
    expect(report.scheduleStability.score).toBeNull();
  });
  it('distinguishes missing historical position from a current profile reassignment',()=>{
    const changed={...source,entries:[{...source.entries[0],positionId:null,positionName:null}]};
    const report=projectReports({...data,cards:[{...cards[0],source:changed,card:projectTimecard(changed,data.observedAt)}]});
    expect(report.hoursByPosition[0].name).toBe('Position not captured');
  });
  it('reports empty data as zero complete records',()=>{
    const report=projectReports({...data,cards:[],schedules:[]});
    expect(report.summary.recordedNanoseconds).toBe('0');expect(report.hoursByEmployee).toEqual([]);
  });
  it('separates time off submitted during the business week from time off taken in the week',()=>{
    const base={kind:'TIME_OFF',employeeId:'E1',employeeName:'Avery',status:'PENDING',locationId:null};
    const future={...base,id:'future',date:'2026-10-05',endDate:'2026-10-06',createdAt:'2026-09-21T04:00:00Z'};
    const overlap={...base,id:'overlap',date:'2026-09-23',endDate:'2026-09-23',createdAt:'2026-09-21T03:59:59Z'};
    const nextWeek={...future,id:'next',createdAt:'2026-09-28T04:00:00Z'};
    const report=projectReports({...data,requests:[future,overlap,nextWeek]});
    expect(report.timeOffSubmitted.map(request=>request.id)).toEqual(['future']);
    expect(report.timeOff.map(request=>request.id)).toEqual(['overlap']);
  });
  it('counts approved coverage outcomes using distinct historical request identity',()=>{
    const event={id:'C1',requestId:'X1',requestKind:'EXCHANGE',eventKind:'COMPLETED',requestRevision:2,createdAt:'2026-09-23T12:00:00Z',sourceDate:'2026-09-22',employeeId:'E1',outcomeMode:'AUTOMATIC',kind:'COVERAGE'};
    expect(projectReports({...data,changes:[event,{...event,id:'C2',requestRevision:3}]}).coverageReliability.completedCoverageRequests).toBe(1);
  });
  it('fails closed for duplicate plan identities and excessive source data',()=>{
    expect(()=>projectReports({...data,schedules:[data.schedules[0],data.schedules[0]]})).toThrow();
    expect(()=>projectReports({...data,schedules:Array(10001).fill(data.schedules[0])})).toThrow();
  });
  it('does not infer unresolved DST scheduled times as zero',()=>{
    const changed={...source,timeZone:'America/New_York',startDate:'2026-11-01',endDate:'2026-11-01',entries:[]};
    const report=projectReports({...data,timeZone:changed.timeZone,period:{startDate:changed.startDate,endDate:changed.endDate},
      cards:[{...cards[0],source:changed,card:projectTimecard(changed,'2026-11-03T12:00:00Z')}],
      schedules:[{...data.schedules[0],date:'2026-11-01',startTime:'01:30',endTime:'03:00'}]});
    expect(report.scheduleVsActual[0].scheduledNanoseconds).toBeNull();
  });
  it('includes raw historical period observations without changing D1 today/open scope',()=>{
    const entry=makeRecordedEntry({clockInAt:'2030-10-01T12:00:00Z',clockOutAt:'2030-10-01T20:00:00Z',status:'CLOCKED_OUT',
      scheduleContext:{version:1,status:'UNMATCHED',timeZone:'America/Puerto_Rico',capturedAt:'2030-10-01T12:00:00Z',candidateCount:0,reviewedRevisionIds:[],reason:'NO_MATCH',match:null}});
    const result=projectAttendanceForPeriod(makeAttendanceSource({observedAt:'2030-10-07T21:00:00Z',entries:[entry]}),'2030-10-01T04:00:00Z','2030-10-02T04:00:00Z');
    expect(result.state).toBe('ready');if(result.state==='ready')expect(result.groups[0].observations[0].kind).toBe('SCHEDULE_UNMATCHED');
  });
});

describe('W1-B: each day follows its own week publication', () => {
  // Dec 2 capture: this week (Nov 30 to Dec 6) published through the normal publish path; last week (Nov 23 to 29) has
  // time entries but no schedule at all.
  const shift = (id: string, date: string, startTime = '08:00', endTime = '16:00') => ({...data.schedules[0], id, date, startTime, endTime});
  const eight = '28800000000000';
  const range = (startDate: string, endDate: string, publishedWeeks: string[], schedules: unknown[]) =>
    projectReports({...data, cards: [], observedAt: '2026-12-31T12:00:00Z', period: {startDate, endDate}, publishedWeeks, schedules});
  it('a published current week alone shows its scheduled time, though the week before has no schedule', () => {
    const report = range('2026-11-30', '2026-12-06', ['2026-11-30'], [shift('S1', '2026-11-30'), shift('S2', '2026-12-01')]);
    expect(report.planCoverage).toEqual({state: 'complete', unpublishedWeeks: []});
    expect(report.scheduledByDay).toMatchObject({state: 'complete', rows: [
      {date: '2026-11-30', scheduledNanoseconds: eight}, {date: '2026-12-01', scheduledNanoseconds: eight}]});
    expect(report.scheduleVsActual[0].scheduledNanoseconds).toBe('57600000000000');
  });
  it('a published overnight Sunday shift still carries into Monday', () => {
    const report = range('2026-11-30', '2026-12-06', ['2026-11-23', '2026-11-30'], [shift('S0', '2026-11-29', '22:00', '06:00')]);
    expect(report.scheduledByDay?.rows).toEqual([{employeeId: 'E1', date: '2026-11-30', scheduledNanoseconds: '21600000000000', unresolvedScheduleCount: 0}]);
  });
  it('a range with one published week and one week with no schedule keeps the published days and names the missing week', () => {
    const report = range('2026-11-23', '2026-12-06', ['2026-11-30'], [shift('S1', '2026-11-30'), shift('S2', '2026-12-01')]);
    expect(report.planCoverage).toEqual({state: 'unpublished', unpublishedWeeks: ['2026-11-23']});
    expect(report.scheduledByDay?.rows.map(row => [row.date, row.scheduledNanoseconds])).toEqual([['2026-11-30', eight], ['2026-12-01', eight]]);
    // The period total still can't be given: part of it has no published plan.
    expect(report.scheduleVsActual[0].scheduledNanoseconds).toBeNull();
  });
  it('on 30 days one missing week blanks only its own days', () => {
    const schedules = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-25', '2026-12-01'].map((date, index) => shift(`S${index}`, date));
    const report = range('2026-11-02', '2026-12-01', ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-30'], schedules);
    expect(report.planCoverage.unpublishedWeeks).toEqual(['2026-11-23']);
    expect(report.scheduledByDay?.rows.map(row => [row.date, row.scheduledNanoseconds])).toEqual([
      ['2026-11-03', eight], ['2026-11-10', eight], ['2026-11-17', eight], ['2026-11-25', null], ['2026-12-01', eight]]);
  });
  it('a published week whose overnight shift runs into an unpublished week leaves that Monday unknown', () => {
    const report = range('2026-11-23', '2026-11-30', ['2026-11-23'], [shift('S1', '2026-11-29', '22:00', '06:00')]);
    expect(report.scheduledByDay?.rows.map(row => [row.date, row.scheduledNanoseconds])).toEqual([['2026-11-29', '7200000000000'], ['2026-11-30', null]]);
  });
});

it('splits an overnight shift at the recorded business midnight after a zone change', () => {
  const calendar = Array.from({length: 9}, (_, index) => {
    const date = '2026-09-' + String(20 + index);
    const west = date >= '2026-09-23';
    return {date, timeZone: west ? 'America/Los_Angeles' : 'America/Puerto_Rico',
      at: date + (west ? 'T07:00:00Z' : 'T04:00:00Z')};
  });
  const report = projectReports({...data, calendar, schedules: [{...data.schedules[0], startTime: '22:00', endTime: '06:00'}]});
  expect(report.scheduledByDay?.rows.map(row => [row.date, row.scheduledNanoseconds])).toEqual([
    ['2026-09-22', '18000000000000'], ['2026-09-23', '21600000000000'],
  ]);
  expect(report.scheduleVsActual[0].scheduledNanoseconds).toBe('39600000000000');
});

it('uses the zone at each end of a shift when the company changes it during that day', () => {
  const report = projectReports({...data, schedules: [{...data.schedules[0], startTime: '06:00', endTime: '14:00',
    startZone: 'America/Puerto_Rico', endZone: 'America/Los_Angeles'}]});
  expect(report.scheduleVsActual[0].scheduledNanoseconds).toBe('39600000000000');
});
