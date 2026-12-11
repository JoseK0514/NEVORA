import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { setOwnerAvailabilityDeadline } from '@/lib/native-api/owner-availability.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/availability/deadline {weekStart, deadline: "YYYY-MM-DDTHH:mm" | null, timeZone}: sets or clears the
 * week's availability deadline. Replies: done 200 {deadline}; changed 409 (the time zone moved); invalid 400. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => sendReply(await setOwnerAvailabilityDeadline(proof, await readNativeJson(request, 1024))));
