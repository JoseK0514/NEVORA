import { assertOperationalAccess, assertOriginalOperationalAccess, operationalScopeStatements } from '../company-access/operational-scope.server';
import type { SessionMutationProof } from '../shift-changes/types';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import { neonNotificationExecutor } from './notification-transactions';
import { assertManagementProof } from './management-session';
import { generationSourceSql, readGenerationSource, generationMutationGuards, GenerationScopeError, type GenerationSourceRow, withGenerationRetry } from './generation-guards';

export const generationOpeningStateSql = `(SELECT to_jsonb(encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.workspace_id,r.id),'[]'::jsonb)::text,'UTF8')),'hex')) FROM schedule_plan_receipts r)`;

type Receipt = { opening_state: unknown; after_hash: string; added_ids: string[]; removed_rows: GenerationSourceRow[]; created_schedule_ids: string[]; undone: boolean };
/** An opaque receipt is scoped to the original actor, workspace and week. Retry
 * returns its durable undo receipt, never applies an inverse command twice. */
export async function undoWeekGeneration(input: {proof:SessionMutationProof;weekStart:string;undoToken:string}, executor:SqlExecutor=neonNotificationExecutor()):Promise<void> {
  assertManagementProof(input.proof,input.proof.employee.id);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.undoToken)) throw new GenerationScopeError();
  const admission=await assertOperationalAccess(input.proof,{kind:'COMPANY'},executor);
  try { await withGenerationRetry(async()=>{
    const [receipt]=await executor.query<Receipt>({text:`SELECT r.*,EXISTS(SELECT 1 FROM schedule_generation_undos u WHERE u.run_id=r.id) AS undone FROM schedule_generation_runs r WHERE r.id=$1 AND r.workspace_id=$2 AND r.actor_employee_id=$3 AND r.week_start=$4`,values:[input.undoToken,admission.workspace.id,input.proof.employee.id,input.weekStart]});
    if(!receipt) throw new GenerationScopeError();
    if(receipt.undone)return;
    const {source}=await readGenerationSource(executor);
    const writes:SqlStatement[]=[{text:'DELETE FROM shifts WHERE id=ANY($1::text[])',values:[receipt.added_ids]}];
    // Restored assignments receive fresh database-minted episodes. Reusing a
    // deleted episode would revive stale approvals/claims against old terms.
    for(const row of receipt.removed_rows)writes.push({text:`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,notes,created_at,updated_at,is_designated_lead,position_id,assignment_origin,generated_claims) VALUES($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp(),$9,$10,$11,$12::jsonb)`,values:[row.id,row.schedule_id,row.employee_id,row.date,row.start_time,row.end_time,row.notes,row.created_at,row.is_designated_lead,row.position_id,row.assignment_origin,JSON.stringify(row.generated_claims)]});
    writes.push({text:'DELETE FROM schedules WHERE id=ANY($1::text[]) AND status=\'DRAFT\'',values:[receipt.created_schedule_ids]});
    const changedParents=[...new Set([...receipt.added_ids.map(id=>source.shifts.find(s=>s.id===id)?.schedule_id),...receipt.removed_rows.map(s=>s.schedule_id)])].filter(id=>id&&!receipt.created_schedule_ids.includes(String(id)));
    writes.push({text:'UPDATE schedules SET updated_at=clock_timestamp() WHERE id=ANY($1::text[]) AND status=\'DRAFT\'',values:[changedParents]});
    writes.push({text:'INSERT INTO schedule_generation_undos(run_id) VALUES($1)',values:[input.undoToken]});
    await executor.transaction([...generationMutationGuards(source,[input.weekStart]),...operationalScopeStatements(input.proof,admission.workspace,{kind:'COMPANY'},admission.authority),
      {text:`SELECT (CASE WHEN encode(sha256(convert_to((${generationSourceSql})::text,'UTF8')),'hex')=$1 THEN '1' ELSE 'generation_source_conflict' END)::integer`,values:[receipt.after_hash]},
      // Opening writers take a shared workspace lock before their week lock.
      // The generation workspace lock above already excludes those writes.
      {text:`SELECT (CASE WHEN ${generationOpeningStateSql}=$1::jsonb THEN '1' ELSE 'generation_source_conflict' END)::integer`,values:[JSON.stringify(receipt.opening_state)]},...writes,...operationalScopeStatements(input.proof,admission.workspace,{kind:'COMPANY'},admission.authority)]);
  }); } finally {await assertOriginalOperationalAccess(input.proof,admission,executor);}
}
