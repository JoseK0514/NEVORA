import 'server-only';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import type {Workspace} from '../domain';
import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import {assertWorkforcePermission,listWorkforcePermissions,workforcePermissionStatements} from '../workforce/authority.server';

// A retired site is reviewable only through an existing assignment-bound request,
// live Company authority and its retained, generation-bound review grant.
export const historicalCorrectionRequestSql=`EXISTS(SELECT 1 FROM time_correction_requests r
  CROSS JOIN LATERAL nevora_time_correction_assignment(r.workspace_id,r.employee_id,r.source_snapshot) target
  WHERE r.workspace_id=l.workspace_id AND r.location_id=l.id AND r.kind='MISSING_ENTRY'
    AND target.end_at<=clock_timestamp()
    AND target.start_at=(r.source_snapshot->>'scheduledStartAt')::timestamptz
    AND target.end_at=(r.source_snapshot->>'scheduledEndAt')::timestamptz)`;
const retainedGrant=`EXISTS(SELECT 1 FROM workforce_permissions_current g JOIN operational_subject_versions v USING(workspace_id,employee_id)
  WHERE g.workspace_id=l.workspace_id AND g.employee_id=$2 AND g.location_id=l.id
    AND g.permission='REVIEW_TIME_EXCEPTION' AND g.granted AND g.role_generation=v.generation)`;

export function historicalCorrectionReviewStatements(proof:SessionMutationProof,workspace:Workspace,locationIds:readonly string[],authority:string,requestId?:string):SqlStatement[]{
 return [...operationalScopeStatements(proof,workspace,{kind:'COMPANY'},authority),{text:`SELECT (CASE WHEN NOT EXISTS(
   SELECT 1 FROM unnest($3::text[]) requested(id) WHERE NOT EXISTS(SELECT 1 FROM locations l
     WHERE l.id=requested.id AND l.workspace_id=$1 AND ${retainedGrant}
       AND (l.active OR ${historicalCorrectionRequestSql.replace('WHERE r.workspace_id=', 'WHERE ($4::uuid IS NULL OR r.id=$4) AND r.workspace_id=')}))) THEN '1' ELSE 'operational_authorization' END)::integer`,
   values:[workspace.id,proof.employee.id,locationIds,requestId??null]}];
}
export async function listCorrectionReviewPermissions(proof:SessionMutationProof,executor:SqlExecutor){
 const result=await listWorkforcePermissions(proof,executor);
 if(proof.employee.role==='OWNER'||result.access.scope.mode!=='COMPANY')return {...result,historical:false};
 const guards=operationalScopeStatements(proof,result.access.workspace,{kind:'COMPANY'},result.access.authority);
 const rows=await executor.transaction([
  ...guards,
  {text:`SELECT l.id AS "locationId",'REVIEW_TIME_EXCEPTION' AS permission FROM locations l
    WHERE l.workspace_id=$1 AND NOT l.active AND ${retainedGrant} AND ${historicalCorrectionRequestSql} ORDER BY l.id`,values:[result.access.workspace.id,proof.employee.id]},
  ...operationalScopeStatements(proof,result.access.workspace,{kind:'COMPANY'},result.access.authority),
 ]);
 const extras=rows[guards.length] as typeof result.permissions;
 return {...result,permissions:[...result.permissions,...(extras??[])],historical:!!extras?.length};
}
export function correctionReviewStatements(proof:SessionMutationProof,workspace:Workspace,locations:readonly string[]|null,authority:string,historical:boolean,requestId?:string){
 return historical&&locations?historicalCorrectionReviewStatements(proof,workspace,locations,authority,requestId):workforcePermissionStatements(proof,workspace,'REVIEW_TIME_EXCEPTION',locations,authority);
}
export async function assertCorrectionReviewPermission(proof:SessionMutationProof,locations:readonly string[],executor:SqlExecutor,admission:Awaited<ReturnType<typeof listCorrectionReviewPermissions>>,requestId:string){
 if(!admission.historical)return {...await assertWorkforcePermission(proof,'REVIEW_TIME_EXCEPTION',locations,executor,admission.access),historical:false};
 const access=await assertOperationalAccess(proof,{kind:'COMPANY'},executor);
 await executor.transaction(correctionReviewStatements(proof,access.workspace,locations,access.authority,admission.historical,requestId));
 return {...access,historical:admission.historical};
}
