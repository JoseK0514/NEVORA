import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isShiftId, parseDelete } from '@/lib/native-api/owner-schedule';
import { deleteOwnerShift, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ shiftId: string }> };

/** POST /owner/schedule/shifts/{id}/delete: {expectedVersion}. Deletes that version of the shift. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { shiftId } = await params;
  const command = isShiftId(shiftId) ? parseDelete(await readNativeJson(request, 1024)) : null;
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await deleteOwnerShift(proof, shiftId, command.expectedVersion));
});
