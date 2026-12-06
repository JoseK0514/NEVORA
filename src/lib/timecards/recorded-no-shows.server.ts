import 'server-only';

import {withOperationalCompany} from '../company-access/operational-scope.server';
import {isValidIsoDate} from '../date-utils';
import {managementSessionCheck} from '../data/management-session';
import {neonNotificationExecutor} from '../data/sql-executor';
import {getWorkspace} from '../data/workspaces';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';

const pageSize = 20;

type RecordedAbsence = {
  sequence: string;
  date: string;
  location: string;
  punchNeedsReview: boolean;
};

function parseCursor(value?: string) {
  const [date, sequence] = value?.split(':') ?? [];
  return date && isValidIsoDate(date) && sequence && /^\d{1,19}$/.test(sequence)
    && BigInt(sequence) > BigInt(0) && BigInt(sequence) <= BigInt('9223372036854775807') && value === date+':'+sequence
    ? {date, sequence} : null;
}

/** Read only the safe absence projection. Corrected decisions stay in the audit
 * log and private notes never leave the normal Timecards detail flow. */
export async function readRecordedNoShows(proof: SessionMutationProof, employeeId: string, before?: string,
  executor: SqlExecutor = neonNotificationExecutor()) {
  if (proof.employee.role !== 'OWNER' || proof.employee.id === employeeId) {
    return {state: 'unavailable', reason: 'access_denied'} as const;
  }
  const cursor = parseCursor(before);
  return withOperationalCompany(proof, async () => {
    const workspace = await getWorkspace(executor);
    const ownerCheck = managementSessionCheck(proof, proof.employee.id, ['OWNER']);
    const statements = [ownerCheck, {
      text: `SELECT CONCAT_WS(' ', e.first_name, e.last_name) AS name
        FROM employees e JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=$1
        WHERE e.id=$2`,
      values: [workspace.id, employeeId],
    }, {
      text: `SELECT a.sequence::text AS sequence, a.shift_date::text AS date,
        COALESCE(NULLIF(l.short_name,''), l.name) AS location,
        EXISTS (
          SELECT 1 FROM nevora_effective_time_entries v
          WHERE v.employee_id=a.employee_id AND v.location_id=a.location_id AND v.end_at IS NOT NULL
            AND v.start_at<v.end_at AND v.start_at<a.ends_at AND v.end_at>a.starts_at
        ) AS "punchNeedsReview"
        FROM nevora_shift_absence_projection a
        JOIN employees e ON e.id=a.employee_id
        JOIN locations home ON home.id=e.primary_location_id AND home.workspace_id=a.workspace_id
        JOIN locations l ON l.id=a.location_id AND l.workspace_id=a.workspace_id
        WHERE a.workspace_id=$1 AND a.employee_id=$2 AND a.action='RECORD' AND a.no_notice
          AND ($3::date IS NULL OR (a.shift_date,a.sequence)<($3::date,$4::bigint))
          AND NOT EXISTS (
            SELECT 1 FROM nevora_shift_absence_projection newer
            WHERE newer.workspace_id=a.workspace_id AND newer.employee_id=a.employee_id
              AND newer.location_id=a.location_id AND newer.shift_date=a.shift_date
              AND newer.starts_at=a.starts_at AND newer.ends_at=a.ends_at AND newer.sequence>a.sequence
              AND (newer.assignment_id=a.assignment_id OR newer.shift_key=a.shift_key)
          )
        ORDER BY a.shift_date DESC, a.sequence DESC
        LIMIT $5`,
      values: [workspace.id, employeeId, cursor?.date ?? null, cursor?.sequence ?? null, pageSize+1],
    }, ownerCheck];
    const [, people, result] = await (executor.readTransaction ?? executor.transaction).call(executor, statements, AbortSignal.timeout(8000));
    const person = (people as {name: string}[])[0];
    if (!person) return null;
    const rows = result as RecordedAbsence[];
    const records = rows.slice(0, pageSize);
    const last = records.at(-1);
    return {name: person.name, records,
      next: rows.length > pageSize && last ? last.date+':'+last.sequence : null,
      hasNewer: cursor !== null};
  }, executor);
}
