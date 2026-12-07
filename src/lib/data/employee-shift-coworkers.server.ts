import 'server-only';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {marketplaceDisplayName} from '../exchange-marketplace';
import {assertManagementProof, managementSessionStatements} from './management-session';
import {neonNotificationExecutor} from './notification-transactions';
import {getWorkspace, workspaceReadGuard} from './workspaces';
import {currentCalloutReleaseSql} from './shift-change-release';
import {pendingOpenShiftConfirmationSql} from './held-edits-sql';
import {employeeAllowedLocationsSql} from './employee-schedule';

/** Someone else working at the same place while the person's own shift runs. Names in the swap list's short form
 * ("Ana C."), never an ID, contact detail or note. */
export type ShiftCoworker = {name: string; startTime: string; endTime: string; positionName: string | null};
export type ShiftCoworkersRead = {state: 'ready'; coworkers: ShiftCoworker[]; more: boolean} | {state: 'not_found' | 'unavailable'};

const LIMIT = 30;

/**
 * Coworkers for one of the person's own published shifts (Phase 1 Employee Home, Dec 6, 2026). The shift must be the
 * person's, at a location they're eligible for, published, and not waiting on the Owner's confirmation; anything else
 * reads as not_found, so another person's shift ID tells nothing. Coworkers are the other people with published shifts at
 * the same location whose times overlap it (overnight shifts included), minus anyone with an approved can't-work.
 */
export async function readShiftCoworkers(proof: SessionMutationProof, shiftId: string, executor: SqlExecutor = neonNotificationExecutor()): Promise<ShiftCoworkersRead> {
  try {
    assertManagementProof(proof, proof?.employee?.id);
    if (!['EMPLOYEE', 'LEAD'].includes(proof.employee.role) || typeof shiftId !== 'string' || !shiftId || shiftId.length > 200) return {state: 'not_found'};
    const workspace = await getWorkspace(executor);
    const session = () => managementSessionStatements(proof, proof.employee.id, ['EMPLOYEE', 'LEAD']);
    const guards = [...workspaceReadGuard(workspace), {text: 'SELECT id FROM employees WHERE id=$1 FOR SHARE', values: [proof.employee.id]}, ...session()];
    const span = (sh: string) => `tsrange((${sh}.date+${sh}.start_time)::timestamp,
      (${sh}.date+${sh}.end_time+CASE WHEN ${sh}.end_time<=${sh}.start_time THEN interval '1 day' ELSE interval '0' END)::timestamp,'[)')`;
    const results = await executor.transaction([...guards, {text: `/* shift_coworkers */ WITH allowed AS (${employeeAllowedLocationsSql()}),
      mine AS (
       SELECT sh.id,sh.date,s.location_id,${span('sh')} AS span
       FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id JOIN allowed l ON l.id=s.location_id
       WHERE sh.id=$3 AND sh.employee_id=$2 AND s.status='PUBLISHED' AND NOT ${pendingOpenShiftConfirmationSql('sh')}
      ), others AS (
       SELECT trim(e.first_name||' '||e.last_name) AS name,left(sh.start_time::text,5) AS "startTime",left(sh.end_time::text,5) AS "endTime",
        p.name AS "positionName",sh.date,sh.start_time
       FROM mine JOIN schedules s ON s.location_id=mine.location_id AND s.status='PUBLISHED'
       JOIN shifts sh ON sh.schedule_id=s.id AND sh.date BETWEEN mine.date-1 AND mine.date+1
       JOIN employees e ON e.id=sh.employee_id AND e.active
       LEFT JOIN positions p ON p.id=sh.position_id
       WHERE sh.employee_id<>$2 AND ${span('sh')} && mine.span AND NOT ${pendingOpenShiftConfirmationSql('sh')}
        AND NOT EXISTS(SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql('c', 'sh', 's')})
       ORDER BY sh.date,sh.start_time,name LIMIT ${LIMIT + 1}
      ) SELECT (SELECT count(*) FROM mine)::int AS found,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('name',name,'startTime',"startTime",'endTime',"endTime",'positionName',"positionName") ORDER BY date,start_time,name) FROM others),'[]') AS coworkers`,
      values: [workspace.id, proof.employee.id, shiftId]}, ...session()]);
    const row = results[guards.length]?.[0] as {found: number; coworkers: unknown} | undefined;
    if (!row || !Array.isArray(row.coworkers)) return {state: 'unavailable'};
    if (row.found !== 1) return {state: 'not_found'};
    // Sign-out or role loss after the observation must not return names.
    await executor.transaction(session());
    const coworkers = (row.coworkers as ShiftCoworker[]).slice(0, LIMIT).map(c => ({
      name: marketplaceDisplayName(String(c.name ?? '')), startTime: String(c.startTime), endTime: String(c.endTime),
      positionName: typeof c.positionName === 'string' && c.positionName ? c.positionName : null,
    })).filter(c => c.name);
    return {state: 'ready', coworkers, more: row.coworkers.length > LIMIT};
  } catch {
    return {state: 'unavailable'};
  }
}
