"use server";
import {assertOperationalAccess,assertOriginalOperationalAccess,isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';

import { projectGenerationSetup, type GenerationSetupException } from '../../../lib/scheduling/generation/setup';
import { revalidatePath } from 'next/cache';
import { MANAGER_ROLES, requireRoles } from '@/lib/auth/permissions';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { getWorkspace } from '@/lib/data/workspaces';
import { listLocations } from '@/lib/data/employees';
import { listPositions } from '@/lib/data/positions';
import { undoWeekGeneration } from '@/lib/data/schedule-generation-undo';
import { generateWeekDraft, type GenerationResult } from '@/lib/data/schedule-generation';
import { clearGenerationExclusion } from '@/lib/data/generation-exclusions';
import { GenerationConflictError, GenerationPermissionError, GenerationScopeError, GenerationTargetNotDraftError } from '@/lib/data/generation-guards';
import { weekStartFor } from '@/lib/date-utils';
import { schedulingIssueMessage } from '@/lib/scheduling/validate-shift';
import { scheduleWords, type ScheduleLang } from './schedule-copy';
import { RECEIPT_WORDS } from '@/components/copy-receipt-copy';

export type GenerationActionState = {
  status:'idle'|'success'|'error'; message:string;
  undoToken?:string;
  result?: {
    status:GenerationResult['status']; changed:boolean;
    summary:Pick<GenerationResult['summary'],'added'|'removed'|'preserved'|'coverage'> & {attempted:number;needsSetup:number};
    gaps:{locationName:string;date:string;startTime:string;endTime:string;missingStaff:number;missingLead:boolean;positions:{name:string;missing:number}[]}[];
    notices:string[]; setupExceptions?:GenerationSetupException[];
  };
};
function validMonday(value:string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value && weekStartFor(value)===value;
}
function fields(form:FormData,allowed:readonly string[]) {
  for(const [key,value] of form) {
    // Next preserves reserved SSR action metadata in hydrated fetch FormData.
    // It is transport only: never read it as identity, scope or solver input.
    if(key.startsWith('$ACTION_')) continue;
    if(!allowed.includes(key) || typeof value!=='string' || form.getAll(key).length!==1) throw new GenerationScopeError();
  }
}
function value(form:FormData,key:string) {const v=form.get(key);return typeof v==='string'?v:'';}
/** The portal's language, sent by the form beside the command. Words only: it never changes scope or the solver. */
function language(form:FormData):ScheduleLang {return form.get('language')==='es'?'es':'en';}
function failure(error:unknown,lang:ScheduleLang='en'):GenerationActionState {
  const t=scheduleWords(lang).generation;
  const message=error instanceof GenerationTargetNotDraftError?t.notDraft(error.locationNames.join(', ')):error instanceof GenerationConflictError?t.conflict:error instanceof GenerationPermissionError||isOperationalAuthorizationError(error)?t.permission:error instanceof GenerationScopeError?t.scope:t.failed;
  return {status:'error',message};
}
/** A validation code's line in the portal's language: the English rule text, or the Spanish line the Copy receipt keeps. */
function issueLine(code:string,lang:ScheduleLang) {return lang==='es'?RECEIPT_WORDS.es.warnings[code]:schedulingIssueMessage(code);}
function projection(result:GenerationResult,locations:{id:string;shortName:string}[],positions:{id:string;name:string}[],lang:ScheduleLang='en'):NonNullable<GenerationActionState['result']> {
  const t=scheduleWords(lang).generation;
  const locationName=(id:string)=>locations.find(l=>l.id===id)?.shortName || t.locationUnavailable;
  const positionName=(id:string)=>positions.find(p=>p.id===id)?.name || t.positionUnavailable;
  const notices=[...result.explanations.filter(e=>e.code!=='LOCATION_NOT_READY'||!result.excludedLocations.some(l=>l.locationId===e.locationId)).map(e=>`${e.locationId?`${locationName(e.locationId)} · `:''}${e.distinctEmployeeCount?t.unavailableEmployees(e.distinctEmployeeCount):''}${t.explanations[e.code] || issueLine(e.code,lang) || t.constraintFallback}`),...result.warnings.map(w=>issueLine(w.code,lang) || t.warningFallback)];
  return {status:result.status,changed:result.changed,setupExceptions:projectGenerationSetup(result.excludedLocations,locations,lang),summary:{added:result.summary.added,removed:result.summary.removed,preserved:result.summary.preserved,coverage:{requiredMinutes:result.summary.coverage.requiredMinutes,coveredMinutes:result.summary.coverage.coveredMinutes,percentage:result.summary.coverage.percentage,unavailable:result.summary.coverage.unavailable},attempted:result.locationIds.length,needsSetup:result.excludedLocations.length},gaps:result.gaps.map(g=>({locationName:locationName(g.locationId),date:g.date,startTime:g.startTime,endTime:g.endTime,missingStaff:g.missingStaff,missingLead:g.missingLead,positions:g.positions.map(p=>({name:positionName(p.positionId),missing:p.missing}))})),notices:[...new Set(notices)]};
}
/**
 * Admits a company-scoped draft-generation command and projects solver results
 * into form state. Success can mean a partial/budget-limited draft; it does not
 * imply publication or full coverage. The data layer owns locks and source
 * checks; this adapter rechecks original access around asynchronous work.
 */
export async function generateWeekAction(_previous:GenerationActionState,form:FormData):Promise<GenerationActionState> {
  // Redirecting authentication remains outside error handling.
  const session=await requireRoles(MANAGER_ROLES);
  const proof=await requireSessionMutationProof();
  let original:Awaited<ReturnType<typeof assertOperationalAccess>>|undefined;
  try {
    original=await assertOperationalAccess(proof,{kind:'COMPANY'});
    fields(form,['weekStart','mode','scope','locationId','language']);
    const weekStart=value(form,'weekStart'),mode=value(form,'mode'),scope=value(form,'scope'),locationId=value(form,'locationId');
    if(!validMonday(weekStart) || !['BUILD_WEEK','FILL_GAPS_ONLY'].includes(mode) || !['ALL','SELECTED'].includes(scope) || (scope==='ALL'?form.has('locationId'):!locationId.trim())) throw new GenerationScopeError();
    const [workspace,locations,positions]=await Promise.all([getWorkspace(),listLocations({includeInactive:true}),listPositions({includeInactive:true})]);
    await assertOriginalOperationalAccess(proof,original);
    if(scope==='SELECTED'&&!locations.some(l=>l.id===locationId)) throw new GenerationScopeError();
    const result=await generateWeekDraft({proof,workspaceId:workspace.id,actorEmployeeId:session.id,weekStart,mode:mode as 'BUILD_WEEK'|'FILL_GAPS_ONLY',locationScope:scope==='ALL'?{kind:'ALL'}:{kind:'SELECTED',locationIds:[locationId]}});
    await assertOriginalOperationalAccess(proof,original);
    if(result.changed) revalidatePath('/app/schedule');
    const t=scheduleWords(language(form)).generation;
    const message=result.status==='INVALID'?t.invalid:result.status==='BUDGET_EXHAUSTED'?t.budget:result.status==='PARTIAL'?result.summary.added===0?t.partialNone:t.partial:result.changed?t.complete:t.noChanges;
    return {status:'success',message,undoToken:result.undoToken,result:projection(result,locations,positions,language(form))};
  } catch(error) {if(original){try{await assertOriginalOperationalAccess(proof,original);}catch(lost){return failure(lost,language(form));}}return failure(error,language(form));}
}
/** Removes one explicit automatic-fill exclusion; generation still requires a separate command. */
export async function clearGenerationExclusionAction(_previous:GenerationActionState,form:FormData):Promise<GenerationActionState> {
  const session=await requireRoles(MANAGER_ROLES);
  const proof=await requireSessionMutationProof();
  let original:Awaited<ReturnType<typeof assertOperationalAccess>>|undefined;
  try {
    original=await assertOperationalAccess(proof,{kind:'COMPANY'});
    fields(form,['weekStart','locationId','exclusionId','language']);
    const weekStart=value(form,'weekStart'),locationId=value(form,'locationId'),exclusionId=value(form,'exclusionId');
    if(!validMonday(weekStart)||!locationId.trim()||!exclusionId.trim()) throw new GenerationScopeError();
    const workspace=await getWorkspace();
    await assertOriginalOperationalAccess(proof,original);
    await clearGenerationExclusion({proof,workspaceId:workspace.id,actorEmployeeId:session.id,weekStart,locationId,exclusionId});
    await assertOriginalOperationalAccess(proof,original);
    revalidatePath('/app/schedule');
    return {status:'success',message:scheduleWords(language(form)).generation.exclusionCleared};
  } catch(error) {if(original){try{await assertOriginalOperationalAccess(proof,original);}catch(lost){return failure(lost,language(form));}}return failure(error,language(form));}
}

/** Undo is bound to the server receipt and original actor. Retrying this same
 * receipt is safe even when the first response was lost. */
export async function undoGenerationAction(_previous:GenerationActionState,form:FormData):Promise<GenerationActionState>{
 await requireRoles(MANAGER_ROLES);
 const proof=await requireSessionMutationProof();
 const copy=scheduleWords(language(form)).generation;
 try{
  fields(form,['weekStart','undoToken','language']);
  const weekStart=value(form,'weekStart'),undoToken=value(form,'undoToken');
  if(!validMonday(weekStart))throw new GenerationScopeError();
  await undoWeekGeneration({proof,weekStart,undoToken});
  revalidatePath('/app/schedule');
  return {status:'success',message:copy.undoDone};
 }catch(error){
  if(error instanceof GenerationConflictError)return {status:'error',message:copy.undoChanged};
  return {status:'error',message:copy.undoUnknown};
 }
}
