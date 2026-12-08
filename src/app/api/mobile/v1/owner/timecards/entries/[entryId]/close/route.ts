import { closeManagedTimeEntry, readManagementCloseContext } from '@/lib/management-close/service.server';
import { parseManagementCloseCommand } from '@/lib/management-close/validation';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ entryId: string }> };

export const GET = (request: Request, { params }: Context) => withNativeOwner(request, false, async proof => {
  const result = await readManagementCloseContext(proof, (await params).entryId);
  if (result.state === 'unavailable') {
    return result.reason === 'access_denied' ? nativeFailure('denied', 403) : nativeFailure('unavailable', 503);
  }
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...result });
});

export const POST = (request: Request, { params }: Context) => withNativeOwner(request, true, async proof => {
  const authority = request.headers.get('x-nevora-management-close-authority');
  if (!authority || !/^[a-f0-9]{64}$/.test(authority)) return nativeFailure('denied', 403);
  let command;
  try { command = parseManagementCloseCommand(await readNativeJson(request, 4096)); }
  catch { return nativeFailure('invalid', 400); }
  if (command.timeEntryId !== (await params).entryId) return nativeFailure('invalid', 400);
  const result = await closeManagedTimeEntry(proof, command, authority);
  const respond = (body: object, status = 200) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
  switch (result.status) {
    case 'closed': return respond({ state: 'closed', receipt: result });
    case 'blocked': return respond({ state: 'refused', reason: result.reason }, 422);
    case 'conflict': return respond({ state: 'changed', reason: 'conflict' }, 409);
    case 'outcome-unknown': return respond({ state: 'unknown', operationId: result.operationId }, 202);
    default: return nativeFailure('unavailable', 503);
  }
});
