import {notificationCompanySql,notificationOperationalGuard,isNotificationOperationalAuthorizationError} from '../data/notification-operational-sql';
import {workspaceReadGuard} from '../data/workspaces';
import {notificationIntentStatements} from '../data/notifications';
import {MISSED_CLOCK_IN_ALERT_MINUTES,missedClockInEventKey,missedClockInKey,planMissedClockInIntents,type MissedClockInKey} from './missed-clock-in';
import type {ReminderDeps} from './reminders';
import type {RecipientAccess,SqlStatement} from './types';

const LIMIT = 100;
/** Shifts running for at least `minutes` right now, from the latest publication of each week. The full rule (punches,
 * early clock-in, excused shifts) is re-read per shift by the canonical source reader. Shifts that already hold a stored
 * alert in this environment are left out, and the newest starts come first, so a busy day can't starve later shifts
 * behind the limit (review, Dec 2, 2026). The source id matches `missedClockInKey`. */
export const missedClockInCandidatesSql = () => `WITH observed AS MATERIALIZED (SELECT clock_timestamp() AS at),
day AS (SELECT (o.at AT TIME ZONE $1)::date AS today FROM observed o),
latest AS (
 SELECT DISTINCT ON (r.week_start) r.id FROM schedule_publication_revisions r CROSS JOIN day d
 WHERE r.week_start IN (date_trunc('week',d.today::timestamp)::date,date_trunc('week',(d.today-1)::timestamp)::date)
 ORDER BY r.week_start,r.revision_number DESC,r.id
),
running AS (
 SELECT sh.employee_id,sh.location_id,sh.date,left(sh.start_time::text,5) AS start_time,
  ((sh.date+sh.start_time) AT TIME ZONE $1) AS start_at,
  ((sh.date+sh.end_time+CASE WHEN sh.end_time<=sh.start_time THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE $1) AS end_at
 FROM schedule_publication_revision_shifts sh JOIN latest r ON r.id=sh.revision_id JOIN locations l ON l.id=sh.location_id AND l.active=true
 CROSS JOIN day d WHERE sh.date BETWEEN d.today-1 AND d.today AND sh.employee_id IS NOT NULL AND NOT sh.is_callout_approved
)
SELECT DISTINCT r.employee_id AS "employeeId",r.location_id AS "locationId",r.date::text AS date,r.start_time AS "startTime"
FROM running r CROSS JOIN observed o
WHERE r.start_at+make_interval(mins=>$2::integer)<=o.at AND r.end_at>o.at
 AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.environment=$3 AND n.source_kind='MISSED_CLOCK_IN'
  AND n.source_id=concat_ws('|',r.employee_id,r.location_id,r.date::text,r.start_time))
ORDER BY 3 DESC,4 DESC,1,2 LIMIT ${LIMIT}`;

const recipientsSql = () => `SELECT id FROM employees e WHERE e.active AND e.role IN ('OWNER','MANAGER') AND ${notificationCompanySql()} ORDER BY id LIMIT 50`;

/** Finding 50: queue "Someone hasn't clocked in" for Owners and Company-wide Managers. Runs with the reminders worker;
 * one stored alert per recipient per shift (stable event key, insert-or-keep), due now and never held for quiet hours.
 * The 0033 preference trigger also cancels an opted-out row at insert; dispatch and the inbox re-check the shift.
 * Returns how many new alerts were stored. Sends nothing itself. */
export async function runMissedClockInAlerts(deps:ReminderDeps,shouldContinue:()=>boolean=()=>true):Promise<number> {
  const {executor,config,state,clock} = deps;
  if (!config.featureEnabled || !shouldContinue()) return 0;
  const candidates = await executor.query<MissedClockInKey>({text:missedClockInCandidatesSql(),values:[config.policy.timeZone,MISSED_CLOCK_IN_ALERT_MINUTES,config.environment]});
  if (!candidates.length || !shouldContinue()) return 0;
  const observations = [];
  for (const key of candidates) {
    if (!shouldContinue()) return 0;
    const source = await state.readSource({kind:'MISSED_CLOCK_IN',id:missedClockInKey(key),version:''});
    if (source?.kind === 'MISSED_CLOCK_IN') observations.push({key,observation:source.observation});
  }
  if (!observations.length) return 0;
  const recipients:RecipientAccess[] = [];
  for (const {id} of await executor.query<{id:string}>({text:recipientsSql(),values:[]})) {
    if (!shouldContinue()) return 0;
    const access = await state.recipientAccess(id,'operational');
    if (access?.active && access.operationalCompany === true && access.operationalAuthority) recipients.push(access);
  }
  const intents = planMissedClockInIntents({observations,recipients,now:clock(),environment:config.environment});
  if (!intents.length) return 0;
  const existing = new Set((await executor.query<{event_key:string}>({text:'SELECT event_key FROM notifications WHERE environment=$1 AND event_key=ANY($2::text[])',values:[config.environment,intents.map(intent=>intent.eventKey)]})).map(row=>row.event_key));
  let stored = 0;
  for (const intent of intents) {
    if (!shouldContinue()) break;
    if (existing.has(intent.eventKey) || intent.eventKey !== missedClockInEventKey(config.environment,intent.employeeId,intent.source.id)) continue;
    const recipient = recipients.find(candidate => candidate.employeeId === intent.employeeId)!;
    const guard = notificationOperationalGuard(recipient.employeeId,recipient.role,recipient.operationalAuthority ?? '');
    const statements:SqlStatement[] = [
      ...(config.workspace ? workspaceReadGuard(config.workspace) : []),
      {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[recipient.employeeId]},
      guard,...notificationIntentStatements([intent]),guard,
    ];
    try { await executor.transaction(statements); stored++; }
    catch (error) { if (!isNotificationOperationalAuthorizationError(error)) throw error; }
  }
  return stored;
}
