import 'server-only';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import type { SqlExecutor } from '@/lib/notifications/types';
import { neonNotificationExecutor } from '@/lib/data/sql-executor';
import { getWorkspace } from '@/lib/data/workspaces';
import { currentCalloutReleaseSql } from '@/lib/data/shift-change-release';
import { readOperationalAuthority, withOperationalCompany } from './operational-scope.server';
import { readOperationalEmployeeProfile } from './operational-read.server';

export type OffboardingItem = { kind: 'shift' | 'entry' | 'correction'; id: string; date: string; location: string | null; publishWeek?: string | null };
export type OffboardingWork = { items: OffboardingItem[]; timeZone: string };

/** A fresh read, never a saved checklist. Deactivation preserves these records.
 * Only Owners receive this projection; each destination still checks its own authority. */
export async function readOffboardingWork(proof: SessionMutationProof, employeeId: string, ex: SqlExecutor = neonNotificationExecutor()) {
  if (proof.employee.role !== 'OWNER') return { state: 'unavailable' as const, reason: 'access_denied' as const };
  return withOperationalCompany(proof, async (): Promise<OffboardingWork> => {
    const authority = await readOperationalAuthority(proof, ex);
    if (authority.state !== 'ready' || authority.role !== 'OWNER') throw new Error('operational_authorization');
    const profile = await readOperationalEmployeeProfile(proof, employeeId, ex);
    if (profile.state !== 'ready' || profile.data.profile.active) throw new Error('Offboarding profile unavailable');
    const workspace = await getWorkspace(ex);
    const items = await ex.query<OffboardingItem>({ text: `/* owner offboarding follow-up */
      WITH local_day AS MATERIALIZED (SELECT (statement_timestamp() AT TIME ZONE $3)::date AS day),
      candidate_weeks AS (
        SELECT r.week_start FROM schedule_publication_revision_shifts sh
        JOIN schedule_publication_revisions r ON r.id=sh.revision_id
        JOIN locations l ON l.id=sh.location_id AND l.workspace_id=$2
        WHERE sh.employee_id=$1 AND sh.date >= (SELECT day FROM local_day)
        UNION
        SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
        JOIN locations l ON l.id=s.location_id AND l.workspace_id=$2
        WHERE sh.employee_id=$1 AND sh.date >= (SELECT day FROM local_day)
        UNION
        SELECT e.week_start FROM schedule_pending_edits e WHERE e.workspace_id=$2 AND e.published_revision_id IS NULL
          AND e.before_snapshot->>'employeeId'=$1 AND (e.before_snapshot->>'date')::date >= (SELECT day FROM local_day)
      ), published AS MATERIALIZED (
        -- One MVCC observation: the latest revision (even empty) owns its week.
        -- Use owning weeks, not date-derived weeks, for older published records.
        SELECT p.* FROM candidate_weeks w
        CROSS JOIN LATERAL nevora_current_published_assignments($2,w.week_start,w.week_start) p
        WHERE p.employee_id=$1 AND p.date >= (SELECT day FROM local_day)
      ), assignments AS (
        SELECT p.source_shift_id AS id,p.date,l.short_name AS location,
          CASE WHEN EXISTS(SELECT 1 FROM schedule_pending_edits e WHERE e.workspace_id=$2
            AND e.shift_id=p.source_shift_id AND e.published_revision_id IS NULL)
            OR NOT EXISTS(SELECT 1 FROM shifts live WHERE live.id=p.source_shift_id AND live.employee_id=p.employee_id
              AND live.schedule_id=p.schedule_id AND live.date=p.date AND live.start_time=p.start_time AND live.end_time=p.end_time)
          THEN p.week_start::text END AS "publishWeek",0 AS priority
        FROM published p JOIN locations l ON l.id=p.location_id AND l.workspace_id=$2
        WHERE p.employee_id=$1 AND p.source_shift_id IS NOT NULL AND NOT p.is_callout_approved
          AND p.date >= (statement_timestamp() AT TIME ZONE $3)::date
          AND NOT (p.revision_id IS NULL AND EXISTS(
            SELECT 1 FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
            JOIN shift_callouts c ON c.shift_id=sh.id
            WHERE sh.id=p.source_shift_id AND sh.employee_id=p.employee_id AND s.id=p.schedule_id
              AND sh.date=p.date AND sh.start_time=p.start_time AND sh.end_time=p.end_time
              AND sh.position_id IS NOT DISTINCT FROM p.position_id AND sh.is_designated_lead=p.is_designated_lead
              AND ${currentCalloutReleaseSql()}))
        UNION ALL
        SELECT sh.id,sh.date,l.short_name,NULL::text,1
        FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id JOIN locations l ON l.id=s.location_id
        WHERE sh.employee_id=$1 AND l.workspace_id=$2 AND s.status<>'ARCHIVED'
          AND sh.date >= (statement_timestamp() AT TIME ZONE $3)::date
          AND NOT EXISTS(SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql()})
          -- A published release stays released unless the live assignment has new terms.
          AND NOT EXISTS(SELECT 1 FROM published p WHERE p.source_shift_id=sh.id AND p.employee_id=sh.employee_id
            AND p.is_callout_approved AND p.schedule_id=s.id AND p.date=sh.date AND p.start_time=sh.start_time
            AND p.end_time=sh.end_time AND p.position_id IS NOT DISTINCT FROM sh.position_id AND p.is_designated_lead=sh.is_designated_lead)
      )
      SELECT * FROM (
        SELECT 'shift'::text AS kind,id::text,date::text,location,"publishWeek"
        FROM (SELECT DISTINCT ON(id) * FROM assignments ORDER BY id,priority) a
        UNION ALL
        SELECT 'entry', t.id::text, (t.clock_in_at AT TIME ZONE $3)::date::text, l.short_name,NULL::text
        FROM time_entries t JOIN locations l ON l.id=t.location_id
        WHERE t.employee_id=$1 AND l.workspace_id=$2 AND t.clock_out_at IS NULL
        UNION ALL
        SELECT 'correction', r.id::text, (r.created_at AT TIME ZONE $3)::date::text, NULL::text,NULL::text
        FROM nevora_pending_time_corrections r WHERE r.employee_id=$1 AND r.workspace_id=$2
      ) items ORDER BY kind,date,id LIMIT 501`, values: [employeeId, workspace.id, workspace.timeZone] });
    // Do not turn a partial list into a false "all clear".
    if (items.length > 500) throw new Error('Offboarding source limit');
    return { items, timeZone: workspace.timeZone };
  }, ex);
}
