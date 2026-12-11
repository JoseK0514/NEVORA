import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isShiftId, parseEdit } from '@/lib/native-api/owner-schedule';
import { editOwnerShift, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ shiftId: string }> };

/** POST /owner/schedule/shifts/{id}: {expectedVersion, shift}. Saves an edit made to that version of the shift. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { shiftId } = await params;
  const command = isShiftId(shiftId) ? parseEdit(await readNativeJson(request, 4096)) : null;
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await editOwnerShift(proof, shiftId, command.expectedVersion, command.shift));
});
