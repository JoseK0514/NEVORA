import { saveEmployeeCoreAccessProfile } from '@/lib/company-access/employee-profile.server';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseTeamStatus, teamWriteReply } from '@/lib/native-api/team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /owner/team/{id}/status: deactivate or reactivate with the web's own command (the core profile command with
 * only the status changed, as the web's Deactivate and Reactivate buttons send it). Not for the Owner's own account, as
 * on the web. Reactivating a Manager needs their management access chosen, which the app doesn't offer.
 */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof => {
  const { employeeId } = await params;
  const command = parseTeamStatus(await readNativeJson(request, 2048));
  if (!command) return nativeFailure('invalid', 400);
  if (employeeId === proof.employee.id) return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'invalid', reason: 'self' }, 400);
  const read = await readOperationalEmployeeProfile(proof, employeeId);
  if (read.state !== 'ready') return nativeFailure(read.reason === 'access_denied' ? 'not_found' : 'unavailable', read.reason === 'access_denied' ? 404 : 503);
  const person = read.data.profile;
  if (command.active && person.role === 'MANAGER' && !person.active) return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'invalid', reason: 'manager_access' }, 400);
  const primaryActive = read.data.locations.some(l => l.id === person.primaryLocationId && l.active);
  const primaryLocationId = command.active && !primaryActive ? command.locationId : person.primaryLocationId;
  if (!primaryLocationId) return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'invalid', reason: 'location_needed' }, 400);
  const result = await saveEmployeeCoreAccessProfile(proof, {
    operationId: command.operationId, employeeId, expectedEmployeeUpdatedAt: command.expectedVersion,
    profile: { firstName: person.firstName, lastName: person.lastName, phone: person.phone, email: person.email ?? null,
      role: person.role, active: command.active, primaryLocationId },
  });
  const { status, body } = teamWriteReply(result);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
});
