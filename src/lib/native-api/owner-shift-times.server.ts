import 'server-only';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listLocations } from '@/lib/data/locations';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { listCoverageWindows, listLocationStaffingSettings, saveShiftTime, shiftTimesVersionSql } from '@/lib/data/schedule-health';
import { getWorkspace } from '@/lib/data/workspaces';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { alreadySaved, parseShiftTimeSave, projectShiftTimes } from './owner-shift-times';
import type { Reply } from './owner-schedule.server';

const denied = (): Reply => ({ status: 403, body: { state: 'denied' } });
const unavailable = (): Reply => ({ status: 503, body: { state: 'unavailable' } });
const invalid = (): Reply => ({ status: 400, body: { state: 'invalid' } });
const isDenied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);
const owner = (proof: SessionMutationProof) => proof.employee.role === 'OWNER';

async function readSource(proof: SessionMutationProof, ex: SqlExecutor) {
  return withOperationalCompany(proof, async () => {
    const workspace = await getWorkspace(ex);
    const [locations, windows, staffing, versions] = await Promise.all([
      listLocations({}, ex), listCoverageWindows(), listLocationStaffingSettings(),
      ex.query<{ id: string; version: string }>({ text: `SELECT l.id, ${shiftTimesVersionSql('l.id')} AS version FROM locations l WHERE l.workspace_id=$1 AND l.active`, values: [workspace.id] }),
    ]);
    return projectShiftTimes(locations, windows, staffing, new Map(versions.map(v => [v.id, v.version])));
  }, ex);
}

/** GET /owner/shift-times: the web's Shift times page (src/app/app/schedule/shift-times/page.tsx) for every active
 * location, each with the version a save must name. */
export async function readOwnerShiftTimes(proof: SessionMutationProof, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!owner(proof)) return denied();
  try {
    const source = await readSource(proof, ex);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? denied() : unavailable();
    return { status: 200, body: { state: 'ready', observedAt: now.toISOString(), locations: source.data } };
  } catch (error) { return isDenied(error) ? denied() : unavailable(); }
}

/** POST /owner/shift-times/{locationId}: the web's saveShiftTimeAction (add, edit or remove one shift time across its
 * days, one transaction), checked against the version the phone saw. Replies: done 200; changed 409 (the location's
 * shift times moved: reload); refused 422 `duplicate` (those hours already exist on one of the days) or
 * `LOCATION_INACTIVE`; invalid 400; denied 403; unknown 202 (send the same save again). */
export async function saveOwnerShiftTime(proof: SessionMutationProof, locationId: string, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const save = parseShiftTimeSave(body);
  if (!save) return invalid();
  try {
    await saveShiftTime({
      locationId, previous: save.previous, startTime: save.startTime, endTime: save.endTime, minimumStaff: save.people, days: save.days,
      expectedVersion: save.expectedVersion, actorEmployeeId: proof.employee.id, proof,
    }, ex);
    return { status: 200, body: { state: 'done' } };
  } catch (error) {
    if (isDenied(error)) return denied();
    const message = error instanceof Error ? error.message : '';
    const code = (error as { code?: string } | null)?.code;
    if (message === 'Enter a valid coverage period and staffing minimum.') return invalid();
    if (message.includes('coverage_location_invalid')) return { status: 422, body: { state: 'refused', reason: 'LOCATION_INACTIVE' } };
    if (code === '23505' || /duplicate key|unique/i.test(message)) return { status: 422, body: { state: 'refused', reason: 'duplicate' } };
    if (message.includes('shift_times_changed')) {
      try {
        const source = await readSource(proof, ex);
        const location = source.state === 'ready' ? source.data.find(l => l.id === locationId) : undefined;
        if (location && alreadySaved(location.shiftTimes, save)) return { status: 200, body: { state: 'done' } };
      } catch { /* the conflict stands */ }
      return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    }
    return { status: 202, body: { state: 'unknown' } };
  }
}
