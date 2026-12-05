import { readInvitationStatus } from '@/lib/auth/invitations/service.server';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listPositions } from '@/lib/data/positions';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { projectPerson } from '@/lib/native-api/team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/team/{id}: the web person page's read (readOperationalEmployeeProfile) and its invitation status. */
export const GET = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, false, async proof => {
  const { employeeId } = await params;
  const profile = await readOperationalEmployeeProfile(proof, employeeId);
  if (profile.state !== 'ready') return nativeFailure(profile.reason === 'access_denied' ? 'not_found' : 'unavailable', profile.reason === 'access_denied' ? 404 : 503);
  const [positions, invitation] = await Promise.all([
    withOperationalCompany(proof, () => listPositions({ includeInactive: true })).catch(() => null),
    readInvitationStatus(proof, employeeId).catch(() => ({ state: 'unavailable', reason: 'read_failed' }) as const),
  ]);
  const projected = projectPerson(profile.data.profile, profile.data.locations, positions?.state === 'ready' ? positions.data : [], invitation);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', ...projected });
});
