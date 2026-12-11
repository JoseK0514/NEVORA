import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart, parseCopy } from '@/lib/native-api/owner-schedule';
import { applyOwnerCopy, previewOwnerCopy, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** GET /owner/schedule/weeks/{monday}/copy: what copying the week before would add, skip and warn about. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { weekStart } = await params;
  if (!isWeekStart(weekStart)) return nativeFailure('invalid', 400);
  return sendReply(await previewOwnerCopy(proof, weekStart));
});

/** POST /owner/schedule/weeks/{monday}/copy: {operationId}. Copies the week before; a retry replays the same receipt. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { weekStart } = await params;
  const command = isWeekStart(weekStart) ? parseCopy(await readNativeJson(request, 1024)) : null;
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await applyOwnerCopy(proof, weekStart, command.operationId));
});
