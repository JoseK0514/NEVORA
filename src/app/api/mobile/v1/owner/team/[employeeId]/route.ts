import { readInvitationStatus } from '@/lib/auth/invitations/service.server';
import { saveEmployeeCoreAccessProfile } from '@/lib/company-access/employee-profile.server';
import { readOffboardingWork } from '@/lib/company-access/offboarding.server';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { saveEmployeeSchedulingProfile } from '@/lib/data/employees';
import { listPositions } from '@/lib/data/positions';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { nextPositions, parseTeamEdit, positionsFailure, projectPerson, teamWriteReply } from '@/lib/native-api/team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ employeeId: string }> };

/** GET /owner/team/{id}: the web person page's read (readOperationalEmployeeProfile), its invitation status and, for a
 * deactivated person, the web's offboarding read. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { employeeId } = await params;
  const profile = await readOperationalEmployeeProfile(proof, employeeId);
  if (profile.state !== 'ready') return nativeFailure(profile.reason === 'access_denied' ? 'not_found' : 'unavailable', profile.reason === 'access_denied' ? 404 : 503);
  const inactive = !profile.data.profile.active;
  const [positions, invitation, followUp] = await Promise.all([
    withOperationalCompany(proof, () => listPositions({ includeInactive: true })).catch(() => null),
    readInvitationStatus(proof, employeeId).catch(() => ({ state: 'unavailable', reason: 'read_failed' }) as const),
    inactive ? readOffboardingWork(proof, employeeId).catch(() => null) : Promise.resolve(null),
  ]);
  const projected = projectPerson(profile.data.profile, profile.data.locations, positions?.state === 'ready' ? positions.data : [], invitation, {
    self: employeeId === proof.employee.id,
    followUp: followUp && followUp.state === 'ready' ? followUp.data.items : null,
  });
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', ...projected });
});

/**
 * POST /owner/team/{id}: edit the person's details and positions. The details go through the web's core profile
 * command with role and status unchanged, so a retry with the same operationId replays its receipt. The positions then
 * go through the web's scheduling profile command against the version the details save left; the positions are a set,
 * so retrying the same operation after "positions_failed" finishes the edit without doing anything twice.
 */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { employeeId } = await params;
  const edit = parseTeamEdit(await readNativeJson(request, 8192));
  if (!edit) return nativeFailure('invalid', 400);
  const before = await readOperationalEmployeeProfile(proof, employeeId);
  if (before.state !== 'ready') return nativeFailure(before.reason === 'access_denied' ? 'not_found' : 'unavailable', before.reason === 'access_denied' ? 404 : 503);
  const current = before.data.profile;
  if (current.id === proof.employee.id && edit.person.email !== (current.email?.trim() ?? null)) {
    return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'invalid', reason: 'use_account_email' }, 400);
  }
  const details = await saveEmployeeCoreAccessProfile(proof, {
    operationId: edit.operationId, employeeId, expectedEmployeeUpdatedAt: edit.expectedVersion,
    profile: { firstName: edit.person.firstName, lastName: edit.person.lastName, phone: edit.person.phone, email: edit.person.email,
      role: current.role, active: current.active, primaryLocationId: edit.person.locationId },
  });
  if (details.state !== 'saved') {
    const { status, body } = teamWriteReply(details);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
  }
  try {
    const [after, positions] = await Promise.all([
      readOperationalEmployeeProfile(proof, employeeId),
      withOperationalCompany(proof, () => listPositions({ includeInactive: true })),
    ]);
    if (after.state !== 'ready' || positions.state !== 'ready') return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'positions_failed' }, 503);
    const active = new Set(positions.data.filter(p => p.active).map(p => p.id));
    const next = nextPositions(edit.person.positionIds, after.data.profile.positionIds, active);
    if (next) {
      await saveEmployeeSchedulingProfile({
        employeeId, positionIds: next, eligibleLocationIds: after.data.profile.eligibleLocationIds,
        actorEmployeeId: proof.employee.id, proof, expectedUpdatedAt: after.data.profile.updatedAt,
      });
    }
  } catch (error) {
    const { status, body } = positionsFailure(error);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
  }
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'done', employeeId });
});
