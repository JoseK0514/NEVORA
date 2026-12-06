import {expect,it} from '@rstest/core';
import {parseEmployeeTime,projectEmployeeTime} from '../../lib/employee-time';
import {entryInTimecardPeriod,projectTimecard,timecardDayBoundaries} from '../../lib/timecards/project';
import {workedMinutes} from './home-b';
import {workedByDay} from './home-week';
import {timeWeek} from '../employee-mobile/hours-model';
import {entry as payrollEntry,input as payrollFixture} from '../../lib/payroll/native/fixtures.test-support';
import {classifyRecordedTime} from '../../lib/payroll/native/time';

const breakStart='2026-11-16T03:45:00Z', breakEnd='2026-11-16T04:15:00Z';
const punchStart='2026-11-16T02:00:00Z', punchEnd='2026-11-16T06:00:00Z';
const rawBreak={id:'meal',break_start_at:breakStart,break_end_at:breakEnd,break_type_id:null,break_type_snapshot:null};
function read(start:string,end:string|null,at:string,zone='America/Puerto_Rico',breaks:Record<string,unknown>[]=[]) {
  return projectEmployeeTime({timeZone:zone,observedAt:at,expiresAt:'2027-01-01T00:00:00Z',recentCount:0,
    entries:[{id:'tablet-punch',employee_id:'employee-a',location_name:'Condado',clock_in_at:start,clock_out_at:end,
      status:end?'CLOCKED_OUT':breaks.length?'ON_BREAK':'CLOCKED_IN',history_valid:true,breaks}]},'employee-a');
}

it('reconciles the same Sunday night punch and break in Monday’s Home, Time and timecard, retaining the full source entry',()=>{
  const data=read(punchStart,punchEnd,'2026-11-16T16:00:00Z',undefined,[rawBreak]);
  const card=projectTimecard({employeeId:'employee-a',employeeName:'Alex',startDate:'2026-11-16',endDate:'2026-11-22',timeZone:data.timeZone,
    pendingCorrections:0,corrections:[],entries:[{id:'tablet-punch',locationId:'site',locationName:'Condado',positionId:null,positionName:null,
      sourceKind:'RECORDED',recordedVersion:1,adjustmentId:null,startAt:punchStart,endAt:punchEnd,rawStartAt:punchStart,rawEndAt:punchEnd,
      breaks:[{id:'meal',name:'Meal',startAt:breakStart,endAt:breakEnd,rawStartAt:breakStart,rawEndAt:breakEnd,adjustmentId:null}]}]},data.observedAt);
  expect(card.recordedNanoseconds).toBe('7200000000000');
  expect(card.breakNanoseconds).toBe('900000000000');
  expect(entryInTimecardPeriod(card,card.entries[0])).toEqual({startAt:'2026-11-16T04:00:00Z',endAt:punchEnd,seconds:7200});
  expect(timeWeek(data)).toMatchObject({worked:7200,breaks:900,partial:false,week:[{id:'tablet-punch',elapsedSeconds:7200,breakSeconds:900}]});
  expect(workedMinutes(data)).toBe(120);
  expect([...workedByDay(data)!]).toEqual([['2026-11-16',120]]);
  expect(data.today.entries[0]).toMatchObject({clockInAt:punchStart,clockOutAt:punchEnd,elapsedSeconds:14400,breakSeconds:1800});
});

it('reconciles original Monday hours to the same finalized payroll inputs under the fictional meal policy',()=>{
  const hours=timeWeek(read(punchStart,punchEnd,'2026-11-16T16:00:00Z',undefined,[rawBreak]));
  const input=payrollFixture(), native=payrollEntry('tablet-punch',punchStart,punchEnd);
  input.period={startDate:'2026-11-16',endDate:'2026-11-22'};
  input.timecards[0].period={startDate:'2026-11-01',endDate:'2026-11-30'};
  native.breaks=[{id:rawBreak.id,startAt:breakStart,endAt:breakEnd,typeId:'MEAL'}];
  input.timecards[0].entries=[native];
  const paidSeconds=()=>{
    const result=classifyRecordedTime(input);
    const inPeriod=result.pieces.filter(part=>part.start>=result.payLeft&&part.end<=result.payRight);
    const total=inPeriod.reduce((sum,part)=>sum+(part.end-part.start),BigInt(0));
    return {payable:Number(total/BigInt(1000000000)),unpaid:Number(result.unpaidBreakNanoseconds/BigInt(1000000000))};
  };
  expect(hours).toMatchObject({worked:7200,breaks:900});
  expect(paidSeconds()).toEqual({payable:6300,unpaid:900});
  native.endAt='2026-11-16T06:15:00Z';
  native.sourceKind='ADJUSTMENT';native.adjustmentId='approved-end-change';native.recordedVersion=null;
  expect(paidSeconds()).toEqual({payable:7200,unpaid:900});
  native.breaks[0].typeId=null;
  expect(paidSeconds).toThrow('BREAK_PAY_BASIS_REQUIRED');
});

it('splits an in-week overnight punch at local midnight and includes an open break only through observation',()=>{
  const data=read('2026-11-17T03:30:00Z',null,'2026-11-17T04:30:00Z',undefined,[{...rawBreak,break_start_at:'2026-11-17T03:50:00Z',break_end_at:null}]);
  expect(timeWeek(data)).toMatchObject({worked:3600,breaks:2400,onBreak:true});
  expect([...workedByDay(data)!]).toEqual([['2026-11-16',30],['2026-11-17',30]]);
});

it.each([
  ['2026-03-08T04:30:00Z','2026-03-08T08:00:00Z','2026-03-07','2026-03-08',180],
  ['2026-11-01T03:30:00Z','2026-11-01T09:00:00Z','2026-10-31','2026-11-01',300],
])('uses the actual spring/fall elapsed interval in New York from %s', (start,end,saturday,sunday,minutes)=>{
  const data=read(start,end,end,'America/New_York');
  expect([...workedByDay(data)!]).toEqual([[saturday,30],[sunday,minutes]]);
  expect(workedMinutes(data)).toBe(30+minutes);
});

it('includes a new punch at the observation instant, and hides totals only when older unreturned entries could overlap the week',()=>{
  const data=read('2026-11-16T04:00:00Z',null,'2026-11-16T04:00:00Z');
  expect(timeWeek(data)).toMatchObject({worked:0,partial:false,week:[{id:'tablet-punch'}]});
  const later=read('2026-11-16T12:00:00Z',null,'2026-11-17T16:00:00Z');
  const bounded=(clockInAt:string)=>({...later,recent:{...later.recent,total:25,entries:[{...later.today.entries[0],id:'bounded',clockInAt,clockOutAt:'2026-11-16T05:00:00Z'}]}});
  expect(timeWeek(bounded('2026-11-16T03:50:00Z')).partial).toBe(false);
  expect(timeWeek(bounded('2026-11-16T04:00:00Z')).partial).toBe(false);
  expect(timeWeek(bounded('2026-11-16T04:01:00Z')).partial).toBe(true);
});

it('uses the company calendar that applied at the start of the week before a timezone change',()=>{
  const period={startDate:'2026-11-16',endDate:'2026-11-22'};
  const before=timecardDayBoundaries(period,'America/Puerto_Rico'),after=timecardDayBoundaries(period,'America/New_York');
  const data=projectEmployeeTime({observedAt:'2026-11-18T17:00:00Z',expiresAt:'2026-11-19T17:00:00Z',timeZone:'America/New_York',
    weekBoundaries:[...before.slice(0,2),...after.slice(2)],recentCount:1,entries:[{id:'overnight',employee_id:'employee-a',location_name:'Condado',
      clock_in_at:punchStart,clock_out_at:punchEnd,status:'CLOCKED_OUT',history_valid:true,breaks:[rawBreak]}]},'employee-a');
  const parsed=parseEmployeeTime(data);
  if(parsed.state!=='ready')throw Error('Expected ready');
  expect(timeWeek(parsed)).toMatchObject({worked:7200,breaks:900});
  expect([...workedByDay(parsed)!]).toEqual([['2026-11-16',120]]);
  expect(()=>parseEmployeeTime({...data,weekBoundaries:[...after.slice(0,2),...before.slice(2)].reverse()})).toThrow();
});

it('adds subsecond punches before displaying minutes on Home and seconds on Time',()=>{
  const make=(id:string,minute:string)=>({id,employee_id:'employee-a',location_name:'Condado',clock_in_at:'2026-11-16T12:'+minute+':00.1Z',
    clock_out_at:'2026-11-16T12:'+minute+':30.7Z',status:'CLOCKED_OUT',history_valid:true,breaks:[]});
  const data=projectEmployeeTime({observedAt:'2026-11-16T16:00:00Z',expiresAt:'2026-11-17T16:00:00Z',timeZone:'America/Puerto_Rico',
    recentCount:0,entries:[make('first','01'),make('second','02')]},'employee-a');
  expect(timeWeek(data).worked).toBe(61);
  expect(workedMinutes(data)).toBe(1);
  expect([...workedByDay(data)!]).toEqual([['2026-11-16',1]]);
});
