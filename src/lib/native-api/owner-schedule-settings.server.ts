import 'server-only';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listLocations } from '@/lib/data/locations';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { listLocationStaffingSettings, saveLocationStaffingSettings, staffingVersionSql } from '@/lib/data/schedule-health';
import { readShiftChangePolicy, saveShiftChangePolicy } from '@/lib/data/shift-change-policy';
import { getWorkspace } from '@/lib/data/workspaces';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { readWorkforceSettings } from '@/lib/workforce/settings.server';
import { parseRequestPolicySave, parseStaffingSave, policyAlreadySaved, projectScheduleSettings } from './owner-schedule-settings';
import type { Reply } from './owner-schedule.server';

const denied = (): Reply => ({ status: 403, body: { state: 'denied' } });
const unavailable = (): Reply => ({ status: 503, body: { state: 'unavailable' } });
const invalid = (): Reply => ({ status: 400, body: { state: 'invalid' } });
const changed = (): Reply => ({ status: 409, body: { state: 'changed', reason: 'conflict' } });
const isDenied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);
const owner = (proof: SessionMutationProof) => proof.employee.role === 'OWNER';

async function readSource(proof: SessionMutationProof, ex: SqlExecutor) {
  return withOperationalCompany(proof, async () => {
    const workspace = await getWorkspace(ex);
    const [locations, staffing, versions, policy, weekStartsOn] = await Promise.all([
      listLocations({}, ex), listLocationStaffingSettings(),
      ex.query<{ id: string; version: string }>({ text: `SELECT l.id, ${staffingVersionSql('l.id')} AS version FROM locations l WHERE l.workspace_id=$1 AND l.active`, values: [workspace.id] }),
      readShiftChangePolicy(ex).catch(() => 'unavailable' as const),
      readWorkforceSettings(proof, ex).then(s => s.calendar.startsOn).catch(() => null),
    ]);
    return projectScheduleSettings({ locations, staffing, versions: new Map(versions.map(v => [v.id, v.version])), policy, weekStartsOn });
  }, ex);
}

/** GET /owner/schedule-settings: each open location's staffing and version, the request policy for trades and
 * coverage with each one's revision (null when it can't be read), and the week start (0 Sunday to 6, read-only). */
export async function readOwnerScheduleSettings(proof: SessionMutationProof, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!owner(proof)) return denied();
  try {
    const source = await readSource(proof, ex);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? denied() : unavailable();
    return { status: 200, body: { state: 'ready', observedAt: now.toISOString(), ...source.data } };
  } catch (error) { return isDenied(error) ? denied() : unavailable(); }
}

/** POST /owner/schedule-settings/staffing/{locationId}: the web's staffing row for one location, checked against the
 * version the phone saw. done 200; changed 409; refused 422 LOCATION_INACTIVE; invalid 400; denied 403; unknown 202. */
export async function saveOwnerStaffing(proof: SessionMutationProof, locationId: string, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const save = parseStaffingSave(body);
  if (!save) return invalid();
  try {
    await saveLocationStaffingSettings([{ locationId, minimumStaffPerShift: save.people, requiresDesignatedLead: save.lead }], proof, ex,
      new Map([[locationId, save.expectedVersion]]));
    return { status: 200, body: { state: 'done' } };
  } catch (error) {
    if (isDenied(error)) return denied();
    const message = error instanceof Error ? error.message : '';
    if (message === 'invalid_staffing') return invalid();
    if (message.includes('settings_location_invalid')) return { status: 422, body: { state: 'refused', reason: 'LOCATION_INACTIVE' } };
    if (message.includes('staffing_changed')) {
      try {
        const current = (await listLocationStaffingSettings()).find(s => s.locationId === locationId);
        if (current?.minimumStaffPerShift === save.people && current.requiresDesignatedLead === save.lead) return { status: 200, body: { state: 'done' } };
      } catch { /* the conflict stands */ }
      return changed();
    }
    return { status: 202, body: { state: 'unknown' } };
  }
}

/** POST /owner/schedule-settings/requests/{swap|coverage}: the web's saveShiftChangePolicyAction, Owner only, checked
 * against that scope's revision. done 200 {revision}; changed 409; refused 422 NOTHING_CHOSEN (an empty policy saved
 * over an empty one); invalid 400; denied 403; unknown 202. */
export async function saveOwnerRequestPolicy(proof: SessionMutationProof, scope: 'swap' | 'coverage', body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const save = parseRequestPolicySave(body);
  if (!save) return invalid();
  try {
    const result = await saveShiftChangePolicy({ proof, scope, expectedRevision: save.expectedRevision,
      replacement: { mode: save.mode, submissionAdvanceMinutes: save.askMinutes, completionAdvanceMinutes: save.finishMinutes } }, ex);
    if (result.status === 'saved') return { status: 200, body: { state: 'done', revision: result.revision } };
    if (result.status === 'invalid') {
      const field = result.fieldErrors[0]?.field;
      if (field === 'authorization') return denied();
      if (field === 'mode' && save.mode === null && save.askMinutes === null && save.finishMinutes === null) return { status: 422, body: { state: 'refused', reason: 'NOTHING_CHOSEN' } };
      return invalid();
    }
    try {
      const current = await readShiftChangePolicy(ex);
      if (current && policyAlreadySaved(current[scope], save)) return { status: 200, body: { state: 'done', revision: current[scope].revision } };
    } catch { /* the conflict stands */ }
    return changed();
  } catch (error) {
    return isDenied(error) ? denied() : { status: 202, body: { state: 'unknown' } };
  }
}
