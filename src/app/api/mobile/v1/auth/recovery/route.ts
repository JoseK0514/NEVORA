import { after } from 'next/server';
import { requestPasswordRecovery } from '@/lib/auth/recovery.server';
import { recoveryDelivery } from '@/lib/auth/recovery-delivery.server';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { NATIVE_API_VERSION, nativeBoundary, nativeFailure, nativeJson, readNativeJson } from '@/lib/native-api/http.server';
import { recoveryBody } from '@/lib/native-api/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {employeeId, email}. Same work as /api/auth/recovery: the answer is identical whether or not the details
 * match, and the lookup and email run after the response, so timing says nothing about the account either. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, true);
  if (refused) return refused;
  const body = recoveryBody(await readNativeJson(request, 1024));
  if (!body) return nativeFailure('invalid', 400);
  const headers = request.headers;
  after(async () => requestPasswordRecovery(body.employeeId, body.email, recoveryDelivery(await workspaceRuntimeEnvironment(), headers)));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'accepted' }, 202);
}
