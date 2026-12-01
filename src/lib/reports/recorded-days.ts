import {Temporal} from '@js-temporal/polyfill';
import {overlapNanoseconds,timecardDayBoundaries} from '../timecards/project';
import type {PeriodReports} from './project';
const MINUTE_NS=BigInt(60_000_000_000);

/** Use each card’s captured calendar, including finalized snapshots and rollover
 * boundaries. Slice canonical effective entries without reinterpreting their dates.
 * Null is a projection failure; it must never be rendered as a verified zero. */
export function recordedByDay(report:PeriodReports):{date:string;minutes:number}[]|null{
 try{
  const totals=new Map<string,bigint>();
  for(let day=Temporal.PlainDate.from(report.period.startDate);Temporal.PlainDate.compare(day,Temporal.PlainDate.from(report.period.endDate))<=0;day=day.add({days:1}))totals.set(day.toString(),BigInt(0));
  const observed=Temporal.Instant.from(report.observedAt).epochNanoseconds;
  for(const {card} of report.cards){
   if(card.startDate!==report.period.startDate||card.endDate!==report.period.endDate)throw Error('Incorrect daily period');
   const boundaries=timecardDayBoundaries(report.period,card.timeZone,card.periodBoundaries);
   const entries=card.entries.map(entry=>({start:Temporal.Instant.from(entry.startAt).epochNanoseconds,
    end:entry.endAt?Temporal.Instant.from(entry.endAt).epochNanoseconds:observed}));
   for(let i=0;i<boundaries.length-1;i++){
    const first=Temporal.Instant.from(boundaries[i].at).epochNanoseconds,after=Temporal.Instant.from(boundaries[i+1].at).epochNanoseconds;
    let total=totals.get(boundaries[i].date)!;
    for(const {start,end} of entries)total+=overlapNanoseconds(start,end,first,after);
    totals.set(boundaries[i].date,total);
   }
  }
  if([...totals.values()].reduce((sum,total)=>sum+total,BigInt(0)).toString()!==report.summary.recordedNanoseconds)throw Error('Incomplete daily recorded time');
  return [...totals].map(([date,total])=>({date,minutes:Number(total/MINUTE_NS)}));
 }catch{return null;}
}
