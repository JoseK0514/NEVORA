import { bearerToken, nativeBoundary, nativeFailure } from '@/lib/native-api/http.server';
import { nativeSignOut } from '@/lib/native-api/session.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST with the bearer → that session row is deleted. 204 also when it had already ended; the app clears its
 * Keychain either way. 503 means the server could not confirm, and the app retries on next launch. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, false);
  if (refused) return refused;
  const token = bearerToken(request);
  if (!token) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    await nativeSignOut(token);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return nativeFailure('unavailable', 503);
  }
}
