import { ClockerDeviceError, listClockerDevices, registerClockerDevice } from '@/lib/clocker/devices.server';
import { clockerDeviceView } from '@/lib/clocker/views';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { nativeClockerSetupReply } from '@/lib/native-api/clocker-devices.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  try {
    const devices = await listClockerDevices({ employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash });
    return nativeJson({
      apiVersion: NATIVE_API_VERSION, state: 'ready',
      devices: devices.map(device => ({ ...clockerDeviceView(device), locationName: device.locationName })),
    });
  } catch (error) {
    if (error instanceof ClockerDeviceError && error.code === 'OWNER_REQUIRED') return nativeFailure('denied', 403);
    throw error;
  }
});

export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const value = await readNativeJson(request, 2048);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return nativeFailure('invalid', 400);
  const { operationId, name, locationId, ...other } = value as Record<string, unknown>;
  if (typeof operationId !== 'string' || typeof name !== 'string' || typeof locationId !== 'string' || Object.keys(other).length) {
    return nativeFailure('invalid', 400);
  }
  return nativeClockerSetupReply(() => registerClockerDevice(
    { employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash },
    { operationId: operationId.toLowerCase(), name, locationId },
  ));
});
