import { parsePeriod, projectTimecard, type Period, type Timecard, type TimecardSource } from './project';
import {completeReadManifest,type CompleteReadManifest} from '../complete-read-pages';
export const TIMECARD_READ_PAGE_SIZE = 300;
export const TIMECARD_HISTORY_PAGE_SIZE = 100;
export type TimecardHistoryPaging = {total: number; nextBeforeRevision: number | null};

export type TimecardHistory = { operationId: string; revision: number; action:'APPROVE'|'FINALIZE'|'REOPEN';
  occurredAt:string; actorName:string; note:string|null; sourceHash:string; snapshot:TimecardSource };
export type TimecardItem = { source:TimecardSource; card:Timecard; sourceHash:string; revision:number;
  state:'DRAFT'|'APPROVED'|'FINALIZED'|'REOPENED'|'NEEDS_REVIEW'; history:TimecardHistory[]; historyPaging?: TimecardHistoryPaging;
  /** A summary read (readTimecardSummaries): `history` is empty because it was not read, not because there is none. */
  historyOmitted?: true };
export type TimecardProjection = {weeklyHoursLimit?:number|null;paging?:CompleteReadManifest;state:'ready';observedAt:string;period:Period;cards:TimecardItem[]};
export type TimecardsResult = (TimecardProjection & {validForMs:number})|{
  state:'unavailable';reviewedPeriod?:Period;affectedDate?:string;reason:'calendar_date_reconciliation'|'calendar_reconciliation'|'access_denied'|'source_limit'|'read_failed'|'schema_missing'};
const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v:unknown):v is string => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const sourceHash = (v:unknown):v is string => typeof v==='string' && /^[a-f0-9]{32}$/.test(v);
const safeText=(v:unknown,max=300):v is string=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);

/**
 * Rebuild every card and historical snapshot from validated source, requiring a
 * complete descending chain or an explicitly bounded first page for this period.
 * Missing continuation metadata and mixed identities fail closed.
 */
export function parseTimecardsResponse(v:unknown,period:Period,options:{history?:'omitted'}={}):TimecardProjection {
  if(!object(v)||!safeText(v.observedAt,100)||!Array.isArray(v.cards))throw new Error('Invalid timecards');
  const paging=completeReadManifest(v.paging,v.cards.length,TIMECARD_READ_PAGE_SIZE);
  let entries=0,corrections=0,shiftOutcomes=0;
  const cards=v.cards.map((raw):TimecardItem=>{
    if(!object(raw)||!sourceHash(raw.sourceHash)||!Number.isSafeInteger(raw.revision)||Number(raw.revision)<0||
      !['DRAFT','APPROVED','FINALIZED','REOPENED','NEEDS_REVIEW'].includes(String(raw.state))||!Array.isArray(raw.history)||raw.history.length>TIMECARD_HISTORY_PAGE_SIZE)throw new Error('Invalid card');
    const card=projectTimecard(raw.source,v.observedAt as string);
    if(card.startDate!==period.startDate||card.endDate!==period.endDate)throw new Error('Incorrect period');
    entries+=card.entries.length;corrections+=card.corrections.length;
    shiftOutcomes+=card.shiftOutcomes?.length??0;
    if(entries>10000||corrections>10000||shiftOutcomes>10000)throw new Error('Timecard source limit');
    // A summary read carries no history page at all: an empty list and no paging, or it fails closed.
    if(options.history==='omitted'){
      if(raw.history.length||raw.historyPaging!==undefined)throw new Error('Unexpected history in summary');
      return {source:raw.source as TimecardSource,card,sourceHash:raw.sourceHash,revision:Number(raw.revision),state:raw.state as TimecardItem['state'],history:[],historyOmitted:true};
    }
    const history=parseTimecardHistory(raw.history,card.employeeId,period,Number(raw.revision)+1);
    const historyPaging=raw.historyPaging===undefined?undefined:parseHistoryPaging(raw.historyPaging,Number(raw.revision),history);
    if(!historyPaging && history.length!==Number(raw.revision))throw new Error('Incomplete revision history');
    return {source:raw.source as TimecardSource,card,sourceHash:raw.sourceHash,revision:Number(raw.revision),state:raw.state as TimecardItem['state'],history,...(historyPaging?{historyPaging}:{})};
  });
  if(new Set(cards.map(c=>c.card.employeeId)).size!==cards.length)throw new Error('Duplicate timecards');
  // No persisted company weekly-hours ceiling exists. Scheduling personal maxima and
  // overtime-risk thresholds are different contracts; neither defines this limit.
  return {state:'ready',observedAt:v.observedAt,period,cards,weeklyHoursLimit:null,...(paging?{paging}:{})};
}


/** Every page is contiguous and identity-bound. Legacy complete histories remain accepted. */
export function parseTimecardHistory(value:unknown,employeeId:string,period:Period,beforeRevision:number):TimecardHistory[] {
  if(!Array.isArray(value)||value.length>TIMECARD_HISTORY_PAGE_SIZE)throw Error('Invalid history page');
  return value.map((h,i)=>{
    if(!object(h)||!uuid(h.operationId)||h.revision!==beforeRevision-i-1||Number(h.revision)<1||
      !['APPROVE','FINALIZE','REOPEN'].includes(String(h.action))||!safeText(h.occurredAt,100)||!safeText(h.actorName)||
      !sourceHash(h.sourceHash)||!(h.note===null||safeText(h.note,500)))throw Error('Invalid history');
    const snapshot=projectTimecard(h.snapshot,h.occurredAt);
    if(snapshot.employeeId!==employeeId||snapshot.startDate!==period.startDate||snapshot.endDate!==period.endDate)throw Error('Incorrect history identity');
    return {operationId:h.operationId,revision:Number(h.revision),action:h.action as TimecardHistory['action'],
      occurredAt:h.occurredAt,actorName:h.actorName,note:h.note,sourceHash:h.sourceHash,snapshot:h.snapshot as TimecardSource};
  });
}
function parseHistoryPaging(value:unknown,revision:number,history:TimecardHistory[]):TimecardHistoryPaging {
  if(!object(value)||value.total!==revision||history.length!==Math.min(revision,TIMECARD_HISTORY_PAGE_SIZE)||
    value.nextBeforeRevision!==(revision>history.length?history.at(-1)!.revision:null))throw Error('Incomplete revision history');
  return {total:revision,nextBeforeRevision:value.nextBeforeRevision as number|null};
}
export type TimecardHistoryRequest = Period & {employeeId:string; revision:number; beforeRevision:number};
export function parseTimecardHistoryRequest(value:unknown):TimecardHistoryRequest {
  if(!object(value)||!safeText(value.employeeId,200)||!Number.isSafeInteger(value.revision)||Number(value.revision)<1||Number(value.revision)>2147483647||
    !Number.isSafeInteger(value.beforeRevision)||Number(value.beforeRevision)<2||Number(value.beforeRevision)>Number(value.revision)+1||
    Object.keys(value).some(k=>!['employeeId','startDate','endDate','revision','beforeRevision'].includes(k)))throw Error('Invalid history request');
  const period=parsePeriod(String(value.startDate),String(value.endDate));
  return {...period,employeeId:value.employeeId,revision:Number(value.revision),beforeRevision:Number(value.beforeRevision)};
}
export function parseTimecardHistoryPage(value:unknown,request:TimecardHistoryRequest) {
  if(!object(value)||value.employeeId!==request.employeeId||value.revision!==request.revision||value.startDate!==request.startDate||
    value.endDate!==request.endDate||value.beforeRevision!==request.beforeRevision)throw Error('Incorrect history page');
  const history=parseTimecardHistory(value.history,request.employeeId,request,request.beforeRevision);
  if(history.length!==Math.min(request.beforeRevision-1,TIMECARD_HISTORY_PAGE_SIZE))throw Error('Incomplete history page');
  const nextBeforeRevision=history.at(-1)!.revision===1?null:history.at(-1)!.revision;
  if(value.nextBeforeRevision!==nextBeforeRevision)throw Error('Incorrect history cursor');
  return {...request,history,nextBeforeRevision};
}
