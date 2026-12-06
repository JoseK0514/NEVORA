import { getSession, requireSessionMutationProof } from '@/lib/auth/session';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (value: object, status = 200) => Response.json(value, {status, headers: {
  'Cache-Control': 'no-store, private', Vary: 'Cookie', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
}});

/** Same company-wide profile authorization as the person page; location-scoped managers receive no contact data. */
export async function GET(request: Request, context: {params: Promise<{employeeId: string}>}) {
  if (request.headers.get('sec-fetch-site') === 'cross-site' || request.headers.get('x-nevora-staff-contact') !== '1') return json({state: 'unavailable'}, 403);
  const {employeeId} = await context.params;
  if (new URL(request.url).search || !employeeId || employeeId.length > 200) return json({state: 'unavailable'}, 400);
  try {
    const session = await getSession();
    if (!session) return json({state: 'unavailable'}, 401);
    if (session.role !== 'OWNER' && session.role !== 'MANAGER') return json({state: 'unavailable'}, 403);
    const proof = await requireSessionMutationProof();
    const source = await withOperationalCompany(proof, () => readOperationalEmployeeProfile(proof, employeeId));
    if (source.state !== 'ready') return json({state: 'unavailable'}, source.reason === 'access_denied' ? 403 : 503);
    const profile = source.data;
    if (profile.state !== 'ready') return json({state: 'unavailable'}, profile.reason === 'access_denied' ? 403 : 503);
    return json({state: 'ready', phone: profile.data.profile.phone || null});
  } catch (error) {
    return json({state: 'unavailable'}, isOperationalAuthorizationError(error) ? 403 : 503);
  }
}
