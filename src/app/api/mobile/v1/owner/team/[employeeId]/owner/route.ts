import { admitLoginAttempt, clientAddress } from '@/lib/auth/login-limits.server';
import { passwordLoginAllowed } from '@/lib/auth/login-limits';
import { saveEmployeeCoreAccessProfile } from '@/lib/company-access/employee-profile.server';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { teamWriteReply } from '@/lib/native-api/team';
import { checkOwnerTransfer } from '@/lib/workspace-closure/service.server';
import { parseOwnerTransfer } from '@/lib/workspace-closure/model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (status: number, body: Record<string, unknown>) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);

/**
 * POST /owner/team/{id}/owner {operationId, expectedVersion, password}: make this person an Owner, so the Owner who
 * asks can then delete their own account (Apple 5.1.1(v); docs/native/company-closure-contract.md). Uses the web's own
 * profile command with only the role changed, so every role trigger, receipt and version check is the web's. The
 * Owner's password is asked again and counted like sign-in.
 */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof => {
  const { employeeId } = await params;
  const command = parseOwnerTransfer(await readNativeJson(request, 2048));
  if (!command) return nativeFailure('invalid', 400);
  if (employeeId === proof.employee.id) return send(400, { state: 'invalid', reason: 'self' });
  const id = proof.employee.id;
  if (!(await admitLoginAttempt(id, clientAddress(request.headers.get('x-forwarded-for'))))) return send(429, { state: 'busy' });
  if (!(await passwordLoginAllowed(id))) return send(429, { state: 'busy' });
  const check = await checkOwnerTransfer({ ownerId: id, employeeId, password: command.password }).catch(() => null);
  if (check === null) return nativeFailure('unavailable', 503);
  if (check === 'wrong_password') return send(422, { state: 'wrong_password' });
  if (check === 'not_eligible') return send(400, { state: 'invalid', reason: 'not_eligible' });
  const read = await readOperationalEmployeeProfile(proof, employeeId);
  if (read.state !== 'ready') return nativeFailure(read.reason === 'access_denied' ? 'not_found' : 'unavailable', read.reason === 'access_denied' ? 404 : 503);
  const person = read.data.profile;
  if (!person.primaryLocationId) return send(400, { state: 'invalid', reason: 'location_needed' });
  const result = await saveEmployeeCoreAccessProfile(proof, {
    operationId: command.operationId, employeeId, expectedEmployeeUpdatedAt: command.expectedVersion,
    profile: { firstName: person.firstName, lastName: person.lastName, phone: person.phone, email: person.email ?? null,
      role: 'OWNER', active: person.active, primaryLocationId: person.primaryLocationId },
  });
  const { status, body } = teamWriteReply(result);
  return send(status, body);
});
