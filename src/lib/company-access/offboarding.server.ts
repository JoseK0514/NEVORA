import 'server-only';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import type { SqlExecutor } from '@/lib/notifications/types';
import { neonNotificationExecutor } from '@/lib/data/sql-executor';
import { getWorkspace } from '@/lib/data/workspaces';
import { currentCalloutReleaseSql } from '@/lib/data/shift-change-release';
import { readOperationalAuthority, withOperationalCompany } from './operational-scope.server';
import { readOperationalEmployeeProfile } from './operational-read.server';

export type OffboardingItem = { kind: 'shift' | 'entry' | 'correction'; id: string; date: string; location: string | null };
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
      SELECT * FROM (
        SELECT 'shift'::text AS kind, sh.id::text AS id, sh.date::text AS date, l.short_name AS location
        FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id JOIN locations l ON l.id=s.location_id
        WHERE sh.employee_id=$1 AND l.workspace_id=$2 AND s.status<>'ARCHIVED'
          AND sh.date >= (clock_timestamp() AT TIME ZONE $3)::date
          AND NOT EXISTS(SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql()})
        UNION ALL
        SELECT 'entry', t.id::text, (t.clock_in_at AT TIME ZONE $3)::date::text, l.short_name
        FROM time_entries t JOIN locations l ON l.id=t.location_id
        WHERE t.employee_id=$1 AND l.workspace_id=$2 AND t.clock_out_at IS NULL
        UNION ALL
        SELECT 'correction', r.id::text, (r.created_at AT TIME ZONE $3)::date::text, NULL::text
        FROM nevora_pending_time_corrections r WHERE r.employee_id=$1 AND r.workspace_id=$2
      ) items ORDER BY kind,date,id LIMIT 501`, values: [employeeId, workspace.id, workspace.timeZone] });
    // Do not turn a partial list into a false "all clear".
    if (items.length > 500) throw new Error('Offboarding source limit');
    return { items, timeZone: workspace.timeZone };
  }, ex);
}
