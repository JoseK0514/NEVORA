import {addDays, isDateInWeek, isValidWeekStart} from '../date-utils';

export type ShiftTerms = {
  locationId: string; date: string; startTime: string; endTime: string; positionId: string | null;
};
export type BuildWeekRow = ShiftTerms & {people: number};
export type BuildWeekPattern = Omit<BuildWeekRow, 'locationId'|'date'> & {days: number[]};
export type PlannedSupply = ShiftTerms & {
  id: string; count: number; state: 'assigned'|'private'|'requests'|'inactive'; reducible?:boolean;
};
export type BuildWeekReviewRow = BuildWeekRow & {
  assigned: number; private: number; requests: number; inactive: number; add: number; reduce: number; excess: number;
};
export type BuildWeekReview = {
  rows: BuildWeekReviewRow[]; outsidePlan: PlannedSupply[]; total: number;
  reductions:{id:string;count:number;covered:boolean}[];
  retiredDrafts?: PlannedSupply[];
};

export const buildWeekLimit = 350;
export const shiftPeopleLimit = 40;
const keys = 'date,endTime,locationId,people,positionId,startTime';
const interval = ({locationId,date,startTime,endTime}:ShiftTerms) =>
  JSON.stringify([locationId,date,startTime,endTime==='24:00'&&startTime!=='00:00'?'00:00':endTime]);
export const buildWeekKey = (x: ShiftTerms) => JSON.stringify([interval(x),x.positionId]);
export const safeBuildId = (x: unknown): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= 200 && x.trim() === x && !/[\p{Cc}\p{Cf}]/u.test(x);
const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const hasNumbers = (row: Record<string, unknown>): row is BuildWeekRow & Record<string, unknown> =>
  safeBuildId(row.locationId) && (row.positionId === null || safeBuildId(row.positionId)) &&
  typeof row.date === 'string' && typeof row.startTime === 'string' && hhmm.test(row.startTime) &&
  typeof row.endTime === 'string' && (row.endTime === '24:00' || hhmm.test(row.endTime)) &&
  row.startTime !== row.endTime && Number.isInteger(row.people) && Number(row.people) > 0 && Number(row.people) <= shiftPeopleLimit;

export function parseBuildWeekRows(week: string, input: unknown): BuildWeekRow[] {
  if (!isValidWeekStart(week) || !Array.isArray(input) || !input.length || input.length > buildWeekLimit)
    throw new Error('INVALID_WEEK_PLAN');
  const seen = new Set<string>();
  return input.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('INVALID_WEEK_PLAN');
    const row = item as Record<string, unknown>;
    if (Object.keys(row).sort().join(',') !== keys || !hasNumbers(row) || !isDateInWeek(row.date, week))
      throw new Error('INVALID_WEEK_PLAN');
    const {locationId,date,startTime,endTime,positionId,people} = row;
    const normalized = {locationId,date,startTime,endTime,positionId,people};
    const key = buildWeekKey(normalized);
    if (seen.has(key)) throw new Error('DUPLICATE_WEEK_ROW');
    seen.add(key);
    return normalized;
  });
}

export function expandWeekPattern(week: string, locationId: string, patterns: readonly BuildWeekPattern[]): BuildWeekRow[] {
  return patterns.flatMap(({days,...pattern}) => [...new Set(days)].sort((a,b) => a-b).map(day => ({
    ...pattern, endTime:pattern.startTime==='00:00'&&pattern.endTime==='00:00'?'24:00':pattern.endTime,
    date: addDays(week,day), locationId,
  })));
}

/** Turn persisted private spots back into rows, keeping weekdays and weekends independently editable. */
export function privateDraftPatterns(week: string, openings: readonly (ShiftTerms & {remaining:number})[]): BuildWeekPattern[] {
  const dates = Array.from({length:7}, (_,index)=>addDays(week,index));
  const totals = new Map<string,BuildWeekRow>();
  for (const opening of openings) {
    const {locationId,date,startTime,positionId,remaining} = opening;
    const endTime = opening.endTime==='24:00' && startTime!=='00:00' ? '00:00' : opening.endTime;
    const row = {locationId,date,startTime,endTime,positionId,people:remaining};
    const key = buildWeekKey(row);
    const total = totals.get(key);
    if (total) total.people += remaining;
    else totals.set(key,row);
  }
  const patterns = new Map<string,BuildWeekPattern>();
  for (const {date,startTime,endTime,positionId,people} of totals.values()) {
    const day = dates.indexOf(date);
    const key = JSON.stringify([day<5,startTime,endTime,positionId,people]);
    const existing = patterns.get(key);
    if (existing) existing.days.push(day);
    else patterns.set(key,{days:[day],startTime,endTime,positionId,people});
  }
  return [...patterns.values()].map(pattern=>({...pattern,days:pattern.days.sort((a,b)=>a-b)}));
}

/** An edit replaces private spots at one location. Exact positions matter, even when no position is specified. */
export function reviewPrivateDraft(rows: readonly BuildWeekRow[], existing: readonly PlannedSupply[]): BuildWeekReview {
  const edits = rows.map(row=>({...row,assigned:0,private:0,requests:0,inactive:0,add:row.people,reduce:0,excess:0}));
  const byTerms = new Map(edits.map(row=>[buildWeekKey(row),row]));
  const reductions: BuildWeekReview['reductions'] = [];
  const retiredDrafts: PlannedSupply[] = [];
  for (const draft of existing) {
    if (draft.state!=='private' || !draft.reducible) continue;
    const match = byTerms.get(buildWeekKey(draft));
    const kept = Math.min(draft.count,match?.add??0);
    const removed = draft.count-kept;
    if (match) {
      match.private += draft.count;
      match.add -= kept;
      match.reduce += removed;
    } else retiredDrafts.push(draft);
    if (removed) reductions.push({id:draft.id,count:removed,covered:false});
  }
  return {rows:edits, outsidePlan:[], retiredDrafts, reductions,total:edits.reduce((sum,row)=>sum+row.add,0)};
}

/** Reconcile planned headcount with current supply. Position-specific demand gets
 * first use of a matching assignment or opening. Each source unit is used once. */
export function reviewBuildWeek(rows: readonly BuildWeekRow[], existing: readonly PlannedSupply[]): BuildWeekReview {
  const reviews: BuildWeekReviewRow[] = rows.map(row => ({...row, assigned:0, private:0, requests:0, inactive:0, add:0, reduce:0, excess:0}));
  const priority = {assigned:0, requests:1, private:2, inactive:3} as const;
  const supply = new Map<string,{row:PlannedSupply; remaining:number}[]>();
  const touched = new Set(rows.map(row => JSON.stringify([row.locationId,row.date])));
  for (const row of existing) {
    if (!touched.has(JSON.stringify([row.locationId,row.date]))) continue;
    const key = interval(row);
    const parts = supply.get(key) ?? [];
    parts.push({row,remaining:row.count});
    supply.set(key,parts);
  }
  const ordered = [...reviews].sort((a,b) => Number(a.positionId===null)-Number(b.positionId===null));
  for (const parts of supply.values()) parts.sort((a,b) => priority[a.row.state]-priority[b.row.state] || Number(!!a.row.reducible)-Number(!!b.row.reducible));
  for (const row of ordered) {
    let needed = row.people;
    for (const item of supply.get(interval(row)) ?? []) {
      if (!needed) break;
      if (item.row.state === 'inactive' || (row.positionId !== null && row.positionId !== item.row.positionId)) continue;
      const use = Math.min(needed,item.remaining);
      row[item.row.state] += use;
      item.remaining -= use;
      needed -= use;
    }
    row.add = needed;
  }
  const byInterval = new Map<string,BuildWeekReviewRow[]>();
  for (const row of ordered) {
    const key = interval(row);
    const group = byInterval.get(key) ?? [];
    group.push(row);
    byInterval.set(key,group);
  }
  const outsidePlan: PlannedSupply[] = [];
  const reductions:BuildWeekReview["reductions"]=[];
  for (const [key,parts] of supply) for (const {row,remaining} of parts) {
    if (!remaining) continue;
    const match = byInterval.get(key)?.find(review => review.positionId===null || review.positionId===row.positionId);
    if (!match) outsidePlan.push({...row,count:remaining});
    else {
      match[row.state] += remaining;
      if (row.reducible && (row.state==='private'||row.state==='requests')) {
        match.reduce+=remaining;
        reductions.push({id:row.id,count:remaining,covered:match.assigned>=match.people});
      } else if (row.state !== 'inactive') match.excess += remaining;
    }
  }
  return {rows:reviews,outsidePlan,reductions,total:reviews.reduce((sum,row) => sum+row.add,0)};
}
