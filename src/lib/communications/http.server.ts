import 'server-only';
import {employeeUpdatesExecutor} from '../data/employee-message-module.server';
import {getSession,requireSessionMutationProof} from '../auth/session';
import {correctionBoundary,correctionJson,readCorrectionJson} from '../time-corrections/http.server';
import {COMMUNICATION_TRANSPORT_BYTES} from './validation';
import {communicationAuthority,listEmployeeCommunications,readCommunication,previewCommunicationAudience,executeCommunicationCommand,findCommunicationOperation,recordCommunicationRead,readCommunicationContext} from './service.server';
import type {CommunicationCommand,CommunicationDraft} from './types';
import type {AttentionCommand} from '../employee-attention/types';
import {moduleEnabled} from '../workspace-presentation/current.server';
import type {SessionMutationProof} from '../shift-changes/types';
export type CommunicationAction='list'|'read'|'preview'|'command'|'operation'|'context';
export async function communicationHttp(request:Request,mode:'EMPLOYEE'|'MANAGER',action:CommunicationAction,id?:string,nativeProof?:SessionMutationProof):Promise<Response>{
 const write=action==='preview'||action==='command',boundary=nativeProof?null:correctionBoundary(request,write,'x-nevora-communication',COMMUNICATION_TRANSPORT_BYTES);
 if(boundary)return correctionJson({state:'unauthorized',reason:'access_denied'},boundary);
 if(request.method!==(write?'POST':'GET'))return correctionJson({state:'unavailable',reason:'method_not_allowed'},405);
 try{
  const session=nativeProof?.employee??await getSession();if(!session)return correctionJson({state:'unauthorized',reason:'access_denied'},401);
  if(!(mode==='MANAGER'?['OWNER','MANAGER']:['EMPLOYEE','LEAD']).includes(session.role))return correctionJson({state:'unauthorized',reason:'access_denied'},403);
  if(!(await moduleEnabled('updates')))return correctionJson({state:'unavailable',reason:'module_off'},404); // turned off by the company (B2)
  const proof=nativeProof??await requireSessionMutationProof();if(proof.employee.id!==session.id||proof.employee.role!==session.role||!nativeProof&&request.headers.get('x-nevora-communication-authority')!==communicationAuthority(proof))return correctionJson({state:'unauthorized',reason:'access_denied'},403);
  const executor=mode==='EMPLOYEE'?await employeeUpdatesExecutor(proof):undefined;
  let value:unknown;if(write){try{value=await readCorrectionJson(request,COMMUNICATION_TRANSPORT_BYTES);}catch{return correctionJson({state:'invalid',reason:'invalid_command'},400);}}
  if(nativeProof&&write){
   if(!value||typeof value!=='object'||Array.isArray(value))return correctionJson({state:'invalid',reason:'invalid_command'},400);
   const command=value as Record<string,unknown>;
   if(mode==='EMPLOYEE'&&(action!=='command'||command.kind!=='ACKNOWLEDGE'))return correctionJson({state:'unauthorized',reason:'access_denied'},403);
   if(mode==='MANAGER'&&action==='command'&&command.kind!=='PUBLISH')return correctionJson({state:'unauthorized',reason:'access_denied'},403);
   if(mode==='MANAGER'){
    const draft=(action==='preview'?command:command.draft) as Partial<CommunicationDraft>|undefined;
    if(draft?.type!=='OPERATIONAL_UPDATE'||!['LOCATION','COMPANY'].includes(String(draft.scope?.kind)))return correctionJson({state:'invalid',reason:'invalid_draft'},400);
   }
  }

  const result=action==='context'?await readCommunicationContext(proof,executor):action==='list'?await listEmployeeCommunications(proof,executor):action==='read'?await readCommunication(proof,id??'',executor):
   action==='preview'?await previewCommunicationAudience(proof,value as CommunicationDraft,executor):action==='command'?(value&&typeof value==='object'&&'kind'in value&&value.kind==='MARK_READ'?await recordCommunicationRead(proof,value as AttentionCommand,executor):await executeCommunicationCommand(proof,value as CommunicationCommand,executor)):
   await findCommunicationOperation(proof,id??'',communicationAuthority(proof),executor);
  const status='status'in result?result.status==='committed'?200:result.status==='conflict'?409:result.status==='blocked'?403:503:
   result.state==='unauthorized'||result.state==='blocked'?403:result.state==='unavailable'?503:result.state==='withdrawn'?410:200;
  return correctionJson(result,status);
 }catch{return correctionJson({state:'unavailable',reason:'read_failed'},503);}
}
