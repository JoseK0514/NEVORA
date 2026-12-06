import {expect,it} from '@rstest/core';
import {saturdayCoverageNotes,overlapsSaturday,type SaturdayCoverageInput} from './saturday-coverage';

const week='2026-12-07', saturday='2026-12-12', prior='2026-12-05';
const shift={date:saturday,startTime:'10:00',endTime:'15:00'};
const weekdayChoice={employeeId:'employee',date:week,startTime:'08:00',endTime:'12:00',state:'PENDING'} as const;
const fixture=():SaturdayCoverageInput=>({
  week,
  openings:[{...shift,id:'sat',locationId:'main',state:'REQUESTS',remaining:1,canOpen:true}],
  employees:[{id:'employee',firstName:'Ana',lastName:'Rivera',eligibleLocationIds:['main','west'],approvedTimeOff:[]}],
  requests:[weekdayChoice],
  prior:{knownWeeks:[{weekStart:'2026-11-30',locationIds:['main','west']}],employeeSince:{employee:'2026-11-01'},assignments:[]},
  assignments:[],
  canRequest:()=>true,
});
const notes=(override:Partial<SaturdayCoverageInput>={})=>saturdayCoverageNotes({...fixture(),...override});

it('shows only the eligible open shift for a worker who requested other days',()=>{
  const f=fixture();
  expect(notes()).toEqual([{openingId:'sat',people:[{id:'employee',name:'Ana Rivera'}]}]);
  expect(notes({canRequest:()=>false})).toEqual([]);
  expect(notes({openings:[{...f.openings[0],locationId:'unknown'}]})).toEqual([]);
});

it('requires an actual choice and recognizes any Saturday request, including Friday overnight',()=>{
  expect(notes({requests:[]})).toEqual([]);
  expect(notes({requests:[{...weekdayChoice,state:'WITHDRAWN'}]})).toEqual([]);
  expect(notes({requests:[weekdayChoice,{...weekdayChoice,...shift,state:'WITHDRAWN'}]})).toEqual([]);
  expect(notes({requests:[weekdayChoice,{...weekdayChoice,date:'2026-12-11',startTime:'22:00',endTime:'02:00'}]})).toEqual([]);
});

it('does not infer a gap for a new person or with incomplete publication across locations',()=>{
  const f=fixture();
  expect(notes({prior:{...f.prior,knownWeeks:[]}})).toEqual([]);
  expect(notes({prior:{...f.prior,knownWeeks:[{weekStart:'2026-11-30',locationIds:['main']}]}})).toEqual([]);
  expect(notes({prior:{...f.prior,employeeSince:{employee:'2026-12-01'}}})).toEqual([]);
});

it('counts a Saturday assignment or Friday overnight from either week and skips Sunday-only work',()=>{
  const f=fixture();
  const make=(date:string,startTime='10:00',endTime='15:00')=>({employeeId:'employee',date,startTime,endTime});
  expect(notes({assignments:[make(saturday)]})).toEqual([]);
  expect(notes({assignments:[make('2026-12-11','22:00','03:00')]})).toEqual([]);
  expect(notes({prior:{...f.prior,assignments:[make(prior)]}})).toEqual([]);
  expect(notes({prior:{...f.prior,assignments:[make('2026-12-04','20:00','02:00')]}})).toEqual([]);
  expect(notes({prior:{...f.prior,assignments:[make('2026-12-06')]}})).toEqual(notes());
  expect(overlapsSaturday(make('2026-12-11','20:00','00:00'),saturday)).toBe(false);
});

it('suppresses leave and clears the note when the opening closes or is filled',()=>{
  const f=fixture();
  for(const date of [saturday,prior]) {
    expect(notes({employees:[{...f.employees[0],approvedTimeOff:[{startDate:date,endDate:date,status:'APPROVED'}]}]})).toEqual([]);
  }
  expect(notes({openings:[{...f.openings[0],remaining:0,state:'FILLED'}]})).toEqual([]);
  expect(notes({openings:[{...f.openings[0],state:'CLOSED'}]})).toEqual([]);
  expect(notes({openings:[{...f.openings[0],canOpen:false}]})).toEqual([]);
  expect(notes({openings:f.openings})).toHaveLength(1);
});

it('skips someone who agreed they could not work the previous Saturday',()=>{
  const f=fixture();
  expect(notes({employees:[{...f.employees[0],managementRestrictions:[{
    id:'confirmed',effectiveWeek:'2026-11-30',unavailable:[{dayOfWeek:6,startTime:'00:00',endTime:'24:00'}],
  }]}]})).toEqual([]);
});
