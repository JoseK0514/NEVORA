import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart, parsePublish } from '@/lib/native-api/owner-schedule';
import { publishOwnerWeek, readOwnerPublishReview, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** GET /owner/schedule/weeks/{monday}/publish: what changes for each person, readiness warnings, and the version to publish. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { weekStart } = await params;
  if (!isWeekStart(weekStart)) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerPublishReview(proof, weekStart));
});

/** POST /owner/schedule/weeks/{monday}/publish: {operationId, expectedVersion}. Publishes drafts and held changes together. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { weekStart } = await params;
  const command = isWeekStart(weekStart) ? parsePublish(await readNativeJson(request, 1024)) : null;
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await publishOwnerWeek(proof, weekStart, command.operationId, command.expectedVersion));
});
