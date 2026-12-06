import {Temporal} from '@js-temporal/polyfill';
import {overlapNanoseconds,timecardDayBoundaries} from '../timecards/project';
import type {PeriodReports} from './project';
const MINUTE_NS=BigInt(60_000_000_000);

/** Each person's recorded time per day of the period, in nanoseconds, from each card's captured calendar. Throws when the
 * days can't be read or don't add up to the report's total. */
function recordedNanosecondsByEmployeeDay(report:PeriodReports):Map<string,Map<string,bigint>>{
 const days:string[]=[];
 for(let day=Temporal.PlainDate.from(report.period.startDate);Temporal.PlainDate.compare(day,Temporal.PlainDate.from(report.period.endDate))<=0;day=day.add({days:1}))days.push(day.toString());
 const observed=Temporal.Instant.from(report.observedAt).epochNanoseconds;
 const people=new Map<string,Map<string,bigint>>();
 let sum=BigInt(0);
 for(const {card} of report.cards){
  if(card.startDate!==report.period.startDate||card.endDate!==report.period.endDate)throw Error('Incorrect daily period');
  const totals=people.get(card.employeeId)??new Map(days.map(day=>[day,BigInt(0)]));
  const boundaries=timecardDayBoundaries(report.period,card.timeZone,card.periodBoundaries);
  const entries=card.entries.map(entry=>({start:Temporal.Instant.from(entry.startAt).epochNanoseconds,
   end:entry.endAt?Temporal.Instant.from(entry.endAt).epochNanoseconds:observed}));
  for(let i=0;i<boundaries.length-1;i++){
   const first=Temporal.Instant.from(boundaries[i].at).epochNanoseconds,after=Temporal.Instant.from(boundaries[i+1].at).epochNanoseconds;
   let total=totals.get(boundaries[i].date)!;
   for(const {start,end} of entries){const part=overlapNanoseconds(start,end,first,after);total+=part;sum+=part;}
   totals.set(boundaries[i].date,total);
  }
  people.set(card.employeeId,totals);
 }
 if(sum.toString()!==report.summary.recordedNanoseconds)throw Error('Incomplete daily recorded time');
 return people;
}

/** Use each card’s captured calendar, including finalized snapshots and rollover
 * boundaries. Slice canonical effective entries without reinterpreting their dates.
 * Null is a projection failure; it must never be rendered as a verified zero. */
export function recordedByDay(report:PeriodReports):{date:string;minutes:number}[]|null{
 try{
  const totals=new Map<string,bigint>();
  for(let day=Temporal.PlainDate.from(report.period.startDate);Temporal.PlainDate.compare(day,Temporal.PlainDate.from(report.period.endDate))<=0;day=day.add({days:1}))totals.set(day.toString(),BigInt(0));
  for(const person of recordedNanosecondsByEmployeeDay(report).values())for(const [date,total] of person)totals.set(date,totals.get(date)!+total);
  return [...totals].map(([date,total])=>({date,minutes:Number(total/MINUTE_NS)}));
 }catch{return null;}
}

/** Wave 2 (finding 54): the same daily slices, kept per person (employee id → date → nanoseconds), so a day-by-day
 * comparison with the published plan can leave out days that aren't over. Null is a projection failure. */
export function recordedByEmployeeDay(report:PeriodReports):Map<string,Map<string,bigint>>|null{
 try{return recordedNanosecondsByEmployeeDay(report);}catch{return null;}
}
