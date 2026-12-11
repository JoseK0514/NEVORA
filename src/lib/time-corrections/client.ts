import {announceFailure,nevoraFailure,privateReadBody} from '../http/nevora-failure';
import {
  parseEmployeeTimeCorrections,
  parseManagerTimeCorrections,
  type EmployeeTimeCorrections,
  type ManagerTimeCorrections,
} from './read-model';
import type { CorrectionRequestCommand, CorrectionReviewCommand } from './validation';
import type {Period} from '../timecards/project';
import {parseDelegatedTimeCorrections} from './delegated';

export type CorrectionActionResponse =
  | {state:'pending';operationId:string;requestId:string;revision:number}
  | {state:'approved';operationId:string;requestId:string;revision:number;adjustmentId:string;ownChange?:true}
  | {state:'rejected';operationId:string;requestId:string;revision:number}
  | {state:'blocked';reason:'self_review'|'stale_source'|'overlap'|'live_state'|'invalid_interval'|'finalized_period'}
  | {state:'conflict'}
  | {state:'outcome_unknown';operationId:string}
  | {state:'invalid'}
  | {state:'unavailable';httpStatus?:401|403;reason?:'permission_required'};

const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=1;

function action(value:unknown):CorrectionActionResponse{
  if(!object(value)||typeof value.state!=='string')throw new Error('Invalid correction response');
  if(value.state==='conflict'||value.state==='invalid'||value.state==='unavailable')return {state:value.state};
  if(value.state==='blocked'&&['self_review','stale_source','overlap','live_state','invalid_interval','finalized_period'].includes(String(value.reason))){
    return {state:'blocked',reason:value.reason as Extract<CorrectionActionResponse,{state:'blocked'}>['reason']};
  }
  if(value.state==='outcome_unknown'&&uuid(value.operationId))return {state:'outcome_unknown',operationId:value.operationId};
  if(['pending','approved','rejected'].includes(value.state)&&uuid(value.operationId)&&uuid(value.requestId)&&revision(value.revision)){
    if(value.state==='approved'){
      if(!uuid(value.adjustmentId))throw new Error('Invalid correction response');
      return {state:'approved',operationId:value.operationId,requestId:value.requestId,revision:value.revision,adjustmentId:value.adjustmentId,...(value.ownChange===true?{ownChange:true as const}:{})};
    }
    return {state:value.state as 'pending'|'rejected',operationId:value.operationId,requestId:value.requestId,revision:value.revision};
  }
  throw new Error('Invalid correction response');
}

const managerReviewPath = '/api/manager/time-corrections';
async function permissionRefusal(response: Response, path: string) {
  if(path!==managerReviewPath || response.status!==403 || nevoraFailure(response)!=='access_denied') return false;
  const body: unknown = await response.json().catch(()=>null);
  return object(body) && body.state==='unavailable' && body.reason==='permission_required';
}

async function get(path:string,signal:AbortSignal,actorId?:string,authority?:string,period?:Period,assignmentId?:string){
  const response=await fetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{
    Accept:'application/json',...(assignmentId?{'X-Nevora-Published-Assignment':encodeURIComponent(assignmentId)}:{}),...(period?{'X-Nevora-Timecard-Period':period.startDate+'/'+period.endDate}:{}),'X-Nevora-Time-Correction':'1',...(actorId?{'X-Nevora-Actor':actorId}:{}),...(authority?{'X-Nevora-Correction-Authority':authority}:{}),
  }});
  // X-Nevora-Failure (Nov 9, 2026): the shared mapping (data-clearing failures read as access ended, the rest unavailable).
  // The missing-grant state has its own page card. Announce the other transport failures as before.
  if (await permissionRefusal(response,path)) return {state:'unavailable',reason:'permission_required'} as const;
  const read=await privateReadBody(response);
  if (!read.ok) {
    if (read.reason==='access_denied') return {state:'unavailable',reason:'access_denied'} as const;
    throw new Error('Correction data is unavailable');
  }
  return read.body;
}

async function post(path:string,body:CorrectionRequestCommand|CorrectionReviewCommand,actorId?:string,authority?:string,signal?:AbortSignal):Promise<CorrectionActionResponse>{
  const serialized=JSON.stringify(body);
  const unknown={state:'outcome_unknown' as const,operationId:body.operationId};
  try{
    const response=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{
      Accept:'application/json','Content-Type':'application/json','X-Nevora-Time-Correction':'1',...(actorId?{'X-Nevora-Actor':actorId}:{}),...(authority?{'X-Nevora-Correction-Authority':authority}:{}),
    },body:serialized});
    // The page-level notice hears about an ended session, changed access, an unconfirmed connection or a malformed
    // request; the business body below still decides the outcome, and the operation ID is never remade.
    if(!response.ok)announceFailure(nevoraFailure(response));
    if(response.status===401||response.status===403) {
      return {state:'unavailable',httpStatus:response.status,...(await permissionRefusal(response,path)?{reason:'permission_required' as const}:{})};
    }
    const result=action(await response.json());
    if('operationId' in result&&result.operationId!==body.operationId)return unknown;
    return result;
  }catch{
    // Delivery failure cannot prove whether the command committed. Reconcile the same operation.
    return unknown;
  }
}

export async function fetchEmployeeTimeCorrections(signal:AbortSignal,authority?:string):Promise<EmployeeTimeCorrections>{
  return parseEmployeeTimeCorrections(await get('/api/employee/time-corrections',signal,undefined,authority));
}
export async function submitEmployeeTimeCorrection(command:CorrectionRequestCommand,authority?:string):Promise<CorrectionActionResponse>{
  return post('/api/employee/time-corrections',command,undefined,authority);
}
export async function fetchManagerTimeCorrections(signal:AbortSignal,actorId?:string,authority?:string):Promise<ManagerTimeCorrections>{
  return parseManagerTimeCorrections(await get(managerReviewPath,signal,actorId,authority));
}
export async function reviewManagerTimeCorrection(command:CorrectionReviewCommand,actorId?:string,authority?:string):Promise<CorrectionActionResponse>{
  return post(managerReviewPath,command,actorId,authority);
}
export async function fetchDelegatedTimeCorrections(employeeId:string,actorId:string,authority:string,recoveryScope:string,signal:AbortSignal,period?:Period,assignmentId?:string){
 return parseDelegatedTimeCorrections(await get('/api/manager/time-corrections/delegated/'+encodeURIComponent(employeeId),signal,actorId,authority,period,assignmentId),employeeId,recoveryScope);
}
export async function submitDelegatedTimeCorrection(employeeId:string,command:CorrectionRequestCommand,actorId:string,authority:string,signal:AbortSignal):Promise<CorrectionActionResponse>{
 const result=await post('/api/manager/time-corrections/delegated/'+encodeURIComponent(employeeId),command,actorId,authority,signal);
 // An Owner fixing their own hours is the recorded decision maker (Codex contract, Dec 8, 2026): the server approves it in
 // the same step, so an approved receipt for this exact request, marked as their own change, is the outcome.
 if(result.state==='approved'&&result.ownChange===true&&employeeId===actorId&&result.requestId===command.operationId)return result;
 if(result.state==='approved'||result.state==='rejected'||(result.state==='pending'&&(result.requestId!==command.operationId||result.revision!==1)))return {state:'outcome_unknown',operationId:command.operationId};
 return result;
}
