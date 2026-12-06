import {describe,expect,it} from '@rstest/core';
import {projectReports} from './project';
import {isCompared,planComparison} from './plan-gap';

/* Wave 2 (Dec 2, 2026; findings 18 and 54): "N recorded · M over/under plan" from the report Insights already reads.
 * A fictional café in Puerto Rico (UTC-4): Ana and Ben, the week of Mon, Sep 21, 2026. */
const HOUR=BigInt(3_600_000_000_000);
const entry=(id:string,day:string,startUtc:string,endUtc:string|null)=>({id,locationId:'L1',locationName:'Condado',positionId:null,positionName:null,sourceKind:'RECORDED',adjustmentId:null,recordedVersion:1,
  startAt:`${day}T${startUtc}:00Z`,endAt:endUtc===null?null:`${day}T${endUtc}:00Z`,rawStartAt:`${day}T${startUtc}:00Z`,rawEndAt:endUtc===null?null:`${day}T${endUtc}:00Z`,breaks:[]});
const shift=(id:string,employeeId:string,date:string,startTime:string,endTime:string)=>({id,employeeId,locationId:'L1',locationName:'Condado',positionId:null,positionName:null,
  date,startTime,endTime,revisionId:'R1',revisionNumber:1,isCalloutApproved:false});
type Entry=ReturnType<typeof entry>;
function build({startDate='2026-09-21',endDate='2026-09-27',observedAt='2026-10-05T12:00:00Z',ana=[entry('T1','2026-09-22','12:00','20:00')] as Entry[],ben=[] as Entry[],
  schedules=[shift('S1','E1','2026-09-22','08:00','17:00'),shift('S2','E2','2026-09-23','08:00','12:00')],publishedWeeks=['2026-09-14','2026-09-21']}={}){
  const card=(employeeId:string,employeeName:string,entries:Entry[])=>({source:{employeeId,employeeName,timeZone:'America/Puerto_Rico',startDate,endDate,pendingCorrections:0,corrections:[],entries},
    sourceHash:'a'.repeat(32),revision:0,state:'DRAFT',history:[]});
  return projectReports({workspaceId:'W1',timeZone:'America/Puerto_Rico',observedAt,period:{startDate,endDate},
    cards:[card('E1','Ana Rivera',ana),card('E2','Ben Ortiz',ben)],schedules,requests:[],changes:[],publications:[],attendanceSources:[],publishedWeeks});
}

describe('Insights: recorded time against the published plan',()=>{
  it('compares a finished week whole: 8 h recorded against 13 h planned is 5 h under plan, and agrees with the printed table',()=>{
    const report=build();
    const result=planComparison(report);
    expect(result.through).toBe('period');
    expect(result.total).toEqual({state:'under',minutes:300});
    const printed=report.scheduleVsActual.reduce((sum,row)=>sum+BigInt(row.differenceNanoseconds!),BigInt(0));
    expect(printed).toBe(BigInt(-5)*HOUR);
    expect(result.people.map(person=>[person.name,person.gap])).toEqual([
      ['Ana Rivera',{state:'under',minutes:60}],['Ben Ortiz',{state:'under',minutes:240}]]);
    expect(result.people[0].recordedNanoseconds).toBe((BigInt(8)*HOUR).toString());
  });
  it('says over plan, and on plan only when the minutes match',()=>{
    expect(planComparison(build({schedules:[shift('S1','E1','2026-09-22','08:00','14:00')]})).total).toEqual({state:'over',minutes:120});
    expect(planComparison(build({schedules:[shift('S1','E1','2026-09-22','08:00','16:00')]})).total).toEqual({state:'on',minutes:0});
  });
  it('counts a published week with nothing scheduled as all recorded time over plan, never as missing',()=>{
    expect(planComparison(build({schedules:[]})).total).toEqual({state:'over',minutes:480});
  });
  it('this week so far: compares through yesterday, so today’s later shifts are not time under plan',()=>{
    // Wednesday 11:00 AM: Ana worked 8 h on Tuesday (9 h planned) and is on her second hour today (9 h planned today).
    const report=build({endDate:'2026-09-23',observedAt:'2026-09-23T15:00:00Z',
      ana:[entry('T1','2026-09-22','12:00','20:00'),entry('T2','2026-09-23','12:00',null)],
      schedules:[shift('S1','E1','2026-09-22','08:00','17:00'),shift('S3','E1','2026-09-23','08:00','17:00')]});
    const result=planComparison(report);
    expect(result.through).toBe('yesterday');
    expect(result.total).toEqual({state:'under',minutes:60});
    // The headline still counts today: Ana's period total is 11 h.
    expect(result.people[0].recordedNanoseconds).toBe((BigInt(11)*HOUR).toString());
    expect(result.people.map(person=>person.name)).toEqual(['Ana Rivera']);
  });
  it('on the first day of the period nothing is over yet, so nothing is compared',()=>{
    const result=planComparison(build({startDate:'2026-09-21',endDate:'2026-09-21',observedAt:'2026-09-21T15:00:00Z',ana:[]}));
    expect(result.total).toEqual({state:'not_yet'});expect(result.people).toEqual([]);
  });
  it('an unpublished week is named as the reason, never a zero or a difference',()=>{
    const result=planComparison(build({publishedWeeks:[]}));
    expect(result.total).toEqual({state:'unpublished'});expect(result.people).toEqual([]);
    // Only the compared days count: the week before the period doesn't matter.
    expect(planComparison(build({publishedWeeks:['2026-09-21']})).total.state).toBe('under');
  });
  it('a shift whose time can’t be read stops the total and that person’s figure, not the others',()=>{
    const report=build();
    report.scheduledByDay!.rows=report.scheduledByDay!.rows.map(row=>row.employeeId==='E2'?{...row,scheduledNanoseconds:null,unresolvedScheduleCount:1}:row);
    const result=planComparison(report);
    expect(result.total).toEqual({state:'unconfirmed'});
    expect(result.people.map(person=>person.gap)).toEqual([{state:'under',minutes:60},{state:'unconfirmed'}]);
  });
  it('days that can’t be read, or an older payload with no daily plan, are unavailable',()=>{
    const broken=build();broken.summary={...broken.summary,recordedNanoseconds:'1'};
    expect(planComparison(broken).total).toEqual({state:'unavailable'});
    const older=build();delete older.scheduledByDay;
    expect(planComparison(older).total).toEqual({state:'unavailable'});
  });
  it('this week so far with nothing planned or recorded before today waits for today, never "Nothing scheduled"',()=>{
    // Tuesday 11:00 AM at a business closed Mondays: Ana has today's shift and is on the clock.
    const result=planComparison(build({endDate:'2026-09-27',observedAt:'2026-09-22T15:00:00Z',
      ana:[entry('T1','2026-09-22','12:00',null)],schedules:[shift('S1','E1','2026-09-22','08:00','17:00')]}));
    expect(result.through).toBe('yesterday');
    expect(result.total).toEqual({state:'not_yet'});
  });
  it('nothing scheduled and nothing recorded is empty, not "on plan"',()=>{
    const result=planComparison(build({ana:[],schedules:[]}));
    expect(result.total).toEqual({state:'empty'});expect(isCompared(result.total)).toBe(false);expect(result.people).toEqual([]);
  });
  it('names a scheduled person with no timecard as null, for the screen to call a former employee',()=>{
    const report=build({schedules:[shift('S9','E9','2026-09-22','08:00','10:00')]});
    expect(planComparison(report).people.find(person=>person.employeeId==='E9')).toMatchObject({name:null,gap:{state:'under',minutes:120}});
  });
});
