import {addDays} from '../date-utils';
import {resolveRestrictionDay} from './restrictions';
import {businessDateStart,periodsOverlap,shiftPeriod} from './periods';
import type {GenerationEmployee} from './generation/types';
import type {WeekendHistory} from './generation/weekend-rotation';

type Shift=Parameters<typeof shiftPeriod>[0];
type Assigned=Shift&{employeeId:string};
type Requested=Assigned&{state:'PENDING'|'APPROVED'|'FILLED'|'CLOSED'|'WITHDRAWN'};
type Candidate=Pick<GenerationEmployee,'id'|'firstName'|'lastName'|'eligibleLocationIds'|'approvedTimeOff'|'managementRestrictions'>;
export type SaturdayOpening=Shift&{id:string;locationId:string;state:string;remaining:number;canOpen:boolean};
export type SaturdayCoverageNote={openingId:string;people:{id:string;name:string}[]};
export type SaturdayCoverageInput<Opening extends SaturdayOpening=SaturdayOpening>={
  week:string;
  openings:readonly Opening[];
  employees:readonly Candidate[];
  requests:readonly Requested[];
  prior:Pick<WeekendHistory,'knownWeeks'|'employeeSince'>&{assignments:readonly Assigned[]};
  assignments:readonly Assigned[];
  canRequest:(opening:Opening,employeeId:string)=>boolean;
};

export function overlapsSaturday(shift:Shift, saturday:string) {
  return periodsOverlap(shiftPeriod(shift),{start:businessDateStart(saturday),end:businessDateStart(addDays(saturday,1))});
}

export function openSaturdayShifts<T extends SaturdayOpening>(week:string, openings:readonly T[]):T[] {
  const saturday=addDays(week,5);
  return openings.filter(opening=>opening.state==='REQUESTS'&&opening.remaining>0&&opening.canOpen&&
    overlapsSaturday(opening,saturday));
}

/** Use affirmative request and publication evidence. Saturday is a business
 * day, so a Friday shift can count and a Sunday-only shift cannot. */
export function saturdayCoverageNotes<T extends SaturdayOpening>(input:SaturdayCoverageInput<T>):SaturdayCoverageNote[] {
  const {week,openings,requests,employees,prior,assignments,canRequest}=input;
  const saturday=addDays(week,5), previousWeek=addDays(week,-7), previousSaturday=addDays(saturday,-7);
  const published=new Set(prior.knownWeeks.find(row=>row.weekStart===previousWeek)?.locationIds);
  if(!published.size)return [];
  const submitted=new Set<string>(), requestedSaturday=new Set<string>();
  for(const row of requests){
    if(overlapsSaturday(row,saturday))requestedSaturday.add(row.employeeId);
    else if(row.state!=='WITHDRAWN')submitted.add(row.employeeId);
  }
  const assignedSaturday=new Set([
    ...assignments.filter(row=>overlapsSaturday(row,saturday)),
    ...prior.assignments.filter(row=>overlapsSaturday(row,previousSaturday)),
  ].map(row=>row.employeeId));
  const candidates=employees.filter(employee=>{
    const since=prior.employeeSince[employee.id];
    const previousRestriction=resolveRestrictionDay(previousSaturday,employee.managementRestrictions??[]);
    return Boolean(since&&since<=previousWeek)&&submitted.has(employee.id)&&!requestedSaturday.has(employee.id)&&
      !assignedSaturday.has(employee.id)&&employee.eligibleLocationIds.length>0&&
      employee.eligibleLocationIds.every(location=>published.has(location))&&previousRestriction?.windows.length!==0&&
      !employee.approvedTimeOff.some(leave=>(!leave.status||leave.status==='APPROVED')&&
        [saturday,previousSaturday].some(date=>leave.startDate<=date&&leave.endDate>=date));
  });
  return openSaturdayShifts(week,openings).flatMap(opening=>{
    const people=candidates.filter(employee=>employee.eligibleLocationIds.includes(opening.locationId)&&canRequest(opening,employee.id))
      .map(employee=>({id:employee.id,name:[employee.firstName,employee.lastName].join(' ').trim()}));
    return people.length?[{openingId:opening.id,people}]:[];
  });
}
