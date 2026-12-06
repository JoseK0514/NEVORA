import type {GuardedWeekState,WeekMutationBatch} from './notification-transactions';
import {restrictionRules,firstRestrictionConflict} from '../scheduling/restrictions';
import {ManualAssignmentConflictError} from './manual-assignment-validation';
import type {PublishedShiftSnapshot} from '../assistance/publication-diff';
import type {SqlStatement} from '../notifications/types';
/** First publication changes retained Draft rows into employee assignments.
 * Check the new firm-rule facts captured in the existing publication snapshot;
 * legacy availability/preferences and historical published rows are untouched. */
export function validatePublicationRestrictions(state:GuardedWeekState,batch:WeekMutationBatch,newCommitments:ReadonlySet<string>=new Set()){
 const published=new Set(batch.afterSchedules.filter(s=>s.status==='PUBLISHED'&&state.schedules.some(old=>old.id===s.id&&old.status==='DRAFT')).map(s=>s.id));
 if(!published.size&&!newCommitments.size)return;
 const documents=new Map((state.assignmentFacts.schedulingRestrictionDocuments??[]).map(r=>[r.employeeId,r.document]));
 for(const assignment of batch.afterShifts){
  if((!published.has(assignment.scheduleId)&&!newCommitments.has(assignment.sourceShiftId))||assignment.isCalloutApproved)continue;
  const rules=restrictionRules(documents.get(assignment.employeeId));
  if(firstRestrictionConflict(assignment,rules))throw new ManualAssignmentConflictError('AGREED_RESTRICTION','This draft contains an assignment that conflicts with an effective management-approved restriction. Repair it before publishing.');
 }
}

/** Check the exact employee-visible projection after the week and leave locks
 * have been acquired. Only new commitments are checked; existing conflicts can
 * still be removed without publishing unrelated held edits. */
export function publicationCommitmentGuard(
  visible: readonly PublishedShiftSnapshot[],
  newCommitments: ReadonlySet<string>,
  adjacentWeeks: readonly string[],
): SqlStatement {
  const rows = visible.filter(shift => !shift.isCalloutApproved).map(shift => ({
    employee_id: shift.employeeId,
    day: shift.date,
    start_time: shift.startTime,
    end_time: shift.endTime,
    is_new: !!shift.sourceShiftId && newCommitments.has(shift.sourceShiftId),
  }));
  return {
    text: `WITH proposed AS MATERIALIZED (
      SELECT row_number() OVER () AS row_id, employee_id, day, day+start_time AS starts_at,
        day+(end_time<start_time)::integer+end_time AS ends_at, is_new
      FROM jsonb_to_recordset($1::jsonb) x(employee_id text,day date,start_time time,end_time time,is_new boolean)
    ), neighbors AS (
      SELECT DISTINCT ON (week_start) id FROM schedule_publication_revisions
      WHERE week_start=ANY($2::date[]) ORDER BY week_start,revision_number DESC
    ), visible AS (
      SELECT row_id,employee_id,starts_at,ends_at FROM proposed
      UNION ALL
      SELECT NULL,s.employee_id,s.date+s.start_time,s.date+(s.end_time<s.start_time)::integer+s.end_time
      FROM neighbors r JOIN schedule_publication_revision_shifts s ON s.revision_id=r.id
      WHERE NOT s.is_callout_approved
    )
    SELECT (CASE WHEN EXISTS (
      SELECT 1 FROM proposed p JOIN visible v ON v.employee_id=p.employee_id AND v.row_id IS DISTINCT FROM p.row_id
      WHERE p.is_new AND p.starts_at<v.ends_at AND v.starts_at<p.ends_at
    ) THEN 'schedule_publication_overlap' WHEN EXISTS (
      SELECT 1 FROM proposed p JOIN time_off_requests t ON t.employee_id=p.employee_id AND t.status='APPROVED'
      CROSS JOIN LATERAL (VALUES (p.day),(p.day+1)) d(day)
      WHERE p.is_new AND d.day BETWEEN t.start_date AND t.end_date
        AND p.starts_at<d.day+COALESCE(t.end_time,time '24:00')
        AND d.day+COALESCE(t.start_time,time '00:00')<p.ends_at
    ) THEN 'schedule_publication_approved_leave' ELSE '1' END)::integer`,
    values: [JSON.stringify(rows), adjacentWeeks],
  };
}
