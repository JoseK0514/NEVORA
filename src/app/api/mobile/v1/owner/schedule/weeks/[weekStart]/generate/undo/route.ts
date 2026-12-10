import { undoWeekGeneration } from '@/lib/data/schedule-generation-undo';
import { GenerationConflictError, GenerationScopeError } from '@/lib/data/generation-guards';
import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { isWeekStart } from '@/lib/native-api/owner-schedule';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=(request:Request,{params}:{params:Promise<{weekStart:string}>})=>withNativeOwner(request,true,async proof=>{
 const {weekStart}=await params;
 const raw=await readNativeJson(request,1024);
 if(!isWeekStart(weekStart)||!raw||typeof raw!=='object'||Array.isArray(raw))return nativeFailure('invalid',400);
 const {undoToken,...extra}=raw as Record<string,unknown>;
 if(typeof undoToken!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(undoToken)||Object.keys(extra).length)return nativeFailure('invalid',400);
 try{await undoWeekGeneration({proof,weekStart,undoToken});return nativeJson({apiVersion:NATIVE_API_VERSION,state:'done'});}
 catch(error){
  if(isOperationalAuthorizationError(error))return nativeFailure('denied',403);
  if(error instanceof GenerationScopeError)return nativeFailure('invalid',400);
  if(error instanceof GenerationConflictError)return nativeJson({apiVersion:NATIVE_API_VERSION,state:'changed'},409);
  return nativeJson({apiVersion:NATIVE_API_VERSION,state:'unknown'},202);
 }
});
