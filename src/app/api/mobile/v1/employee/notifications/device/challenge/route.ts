import {nativeRegistrationHandlers} from '@/lib/native-push/enrollment';
import {withNativeEmployee} from '@/lib/native-api/http.server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Push sign-up from the iPhone app with its own session (docs/native/native-enrollment-protocol.md). Registration
 * only: nothing is sent from here. */
export const POST = (request: Request) => withNativeEmployee(request, true, async proof => (await nativeRegistrationHandlers()).deviceChallenge(request, proof));
