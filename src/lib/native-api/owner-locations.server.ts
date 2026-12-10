import 'server-only';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listEmployees } from '@/lib/data/employees';
import { LocationRetirementBlockedError } from '@/lib/data/location-retirement';
import { createLocation, listLocations, LocationConcurrencyError, LocationPermissionError, updateLocation } from '@/lib/data/locations';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { listPositions } from '@/lib/data/positions';
import { listCoverageWindows, listLocationStaffingSettings } from '@/lib/data/schedule-health';
import { getWorkspace } from '@/lib/data/workspaces';
import type { SqlExecutor } from '@/lib/notifications/types';
import { evaluateLocationReadiness } from '@/lib/scheduling/location-readiness';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { alreadyEdited, parseLocationCreate, parseLocationEdit, projectLocations } from './owner-locations';
import type { Reply } from './owner-schedule.server';

const denied = (): Reply => ({ status: 403, body: { state: 'denied' } });
const unavailable = (): Reply => ({ status: 503, body: { state: 'unavailable' } });
const invalid = (): Reply => ({ status: 400, body: { state: 'invalid' } });
const changed = (): Reply => ({ status: 409, body: { state: 'changed', reason: 'conflict' } });
const isDenied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error) || error instanceof LocationPermissionError;
const owner = (proof: SessionMutationProof) => proof.employee.role === 'OWNER';
/** The validation messages createLocation and updateLocation throw for a body the phone should never send. */
const INVALID = /^(?:Location name|Short name|Location address|A valid location request|Choose an active state)/;

async function readSource(proof: SessionMutationProof, ex: SqlExecutor) {
  return withOperationalCompany(proof, async () => {
    const [workspace, locations, employees, positions, staffing, windows] = await Promise.all([
      getWorkspace(ex), listLocations({ includeInactive: true }, ex), listEmployees(ex), listPositions({ includeInactive: true }, ex),
      listLocationStaffingSettings(), listCoverageWindows(),
    ]);
    const readiness = new Map(locations.map(location => [location.id, evaluateLocationReadiness({
      workspace, location, staffing: staffing.find(s => s.locationId === location.id) ?? null, coverageWindows: windows, positions, eligibleEmployees: employees,
    })]));
    const people = new Map(locations.map(l => [l.id, employees.filter(e => e.active && e.eligibleLocationIds.includes(l.id)).length]));
    return projectLocations(locations, readiness, people);
  }, ex);
}

/** GET /owner/locations: the web's Settings > Locations list, open ones first, each with what it still needs before
 * Fill the week can staff it, how many active people can work there, and the version an edit must name. */
export async function readOwnerLocations(proof: SessionMutationProof, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!owner(proof)) return denied();
  try {
    const source = await readSource(proof, ex);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? denied() : unavailable();
    return { status: 200, body: { state: 'ready', observedAt: now.toISOString(), locations: source.data } };
  } catch (error) { return isDenied(error) ? denied() : unavailable(); }
}

/** POST /owner/locations: the web's createLocationAction. The operation ID names the new location, so sending the
 * same add again returns the same one. done 200 {id}; changed 409 (that operation ID was used for another add);
 * invalid 400; denied 403; unknown 202. */
export async function addOwnerLocation(proof: SessionMutationProof, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const add = parseLocationCreate(body);
  if (!add) return invalid();
  try {
    const location = await createLocation({ operationId: add.operationId, name: add.name, shortName: add.shortName, address: add.address, actorEmployeeId: proof.employee.id, proof }, ex);
    return { status: 200, body: { state: 'done', id: location.id } };
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof LocationConcurrencyError) return changed();
    if (error instanceof Error && INVALID.test(error.message)) return invalid();
    return { status: 202, body: { state: 'unknown' } };
  }
}

/** POST /owner/locations/{id}: the web's updateLocationAction, checked against the version the phone saw. Closing
 * (`active: false`) stops the location's Clocker tablets at once. done 200; changed 409; refused 422
 * `LOCATION_RETIREMENT_BLOCKED` with `blockers` (what must be finished first, in the web's order); not_found 404;
 * invalid 400; denied 403; unknown 202. */
export async function editOwnerLocation(proof: SessionMutationProof, locationId: string, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const edit = parseLocationEdit(body);
  if (!edit) return invalid();
  try {
    await updateLocation({ id: locationId, name: edit.name, shortName: edit.shortName, address: edit.address, active: edit.active,
      expectedUpdatedAt: edit.expectedVersion, actorEmployeeId: proof.employee.id, proof }, ex);
    return { status: 200, body: { state: 'done' } };
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof LocationRetirementBlockedError) return { status: 422, body: { state: 'refused', reason: 'LOCATION_RETIREMENT_BLOCKED', blockers: error.blockers } };
    if (error instanceof LocationConcurrencyError) {
      // updateLocation can't tell a stale version from a missing location: read again to say which, or that it landed.
      try {
        const latest = (await listLocations({ includeInactive: true }, ex)).find(l => l.id === locationId);
        if (!latest) return { status: 404, body: { state: 'not_found' } };
        if (alreadyEdited(latest, edit)) return { status: 200, body: { state: 'done' } };
      } catch { /* the conflict stands */ }
      return changed();
    }
    if (error instanceof Error && error.message === 'Location not found.') return { status: 404, body: { state: 'not_found' } };
    if (error instanceof Error && INVALID.test(error.message)) return invalid();
    return { status: 202, body: { state: 'unknown' } };
  }
}
