import { rotateClockerDevice } from '@/lib/clocker/devices.server';
import { nativeClockerSetupReply } from '@/lib/native-api/clocker-devices.server';
import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (request: Request, { params }: { params: Promise<{ deviceId: string }> }) =>
  withNativeOwner(request, true, async proof => {
    const value = await readNativeJson(request, 2048);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return nativeFailure('invalid', 400);
    const { operationId, expectedVersion, ...other } = value as Record<string, unknown>;
    if (typeof operationId !== 'string' || typeof expectedVersion !== 'number' ||
      !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion >= 2147483647 || Object.keys(other).length) {
      return nativeFailure('invalid', 400);
    }
    const { deviceId } = await params;
    return nativeClockerSetupReply(() => rotateClockerDevice(
      { employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash },
      { deviceId, expectedVersion, operationId: operationId.toLowerCase() },
    ));
  });
