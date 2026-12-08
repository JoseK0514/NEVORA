import { ClockerDeviceError, registerClockerDevice } from '@/lib/clocker/devices.server';
import { clockerDeviceView } from '@/lib/clocker/views';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { publicWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const value = await readNativeJson(request, 2048);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return nativeFailure('invalid', 400);
  const { operationId, name, locationId, ...other } = value as Record<string, unknown>;
  if (typeof operationId !== 'string' || typeof name !== 'string' || typeof locationId !== 'string' || Object.keys(other).length) {
    return nativeFailure('invalid', 400);
  }
  try {
    const result = await registerClockerDevice({ employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash },
      { operationId: operationId.toLowerCase(), name, locationId });
    const { clockerKey } = result.device;
    const device = clockerDeviceView(result.device);
    if (!clockerKey || !device.enrollmentExpiresAt) return nativeFailure('unavailable', 503);
    const expiresAt = device.enrollmentExpiresAt;
    const code = await publicWorkspaceToken('CLOCKER_ENROLLMENT', result.enrollmentToken, Date.parse(expiresAt));
    return nativeJson({ apiVersion: NATIVE_API_VERSION, state:'done', device, setup:{code,clockerKey,expiresAt} });
  } catch (error) {
    if (!(error instanceof ClockerDeviceError)) throw error;
    switch (error.code) {
      case 'OWNER_REQUIRED': return nativeFailure('denied', 403);
      case 'INPUT_INVALID': case 'LOCATION_INVALID': return nativeFailure('invalid', 400);
      case 'STALE': return nativeJson({ apiVersion: NATIVE_API_VERSION, state:'changed', reason:'conflict' }, 409);
      default: return nativeJson({ apiVersion: NATIVE_API_VERSION, state:'unknown' }, 202);
    }
  }
});
