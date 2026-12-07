import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerAvailability } from '@/lib/native-api/owner-availability.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/availability: team availability for the next week with a deadline (else this week), who still owes it,
 * and the deadline. Another week: /owner/availability/weeks/{monday}. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerAvailability(proof, null)));
