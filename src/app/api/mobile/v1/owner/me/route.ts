import { readPortalLanguage } from '@/lib/activation/language.server';
import { readManagementProfile } from '@/lib/data/management-profile.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { firstReleaseEnabled } from '@/lib/first-release';
import { readNativeAccess } from '@/lib/native-api/access.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { finalizeDueClosures } from '@/lib/workspace-closure/service.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The signed-in Owner, their company and the locations they oversee. Same shape as /employee/me where the two overlap,
 * so the app reads one profile. The web's management profile reader keeps the role, scope and session checks; a 401
 * means the session ended, and a 403 denied means the account is no longer an Owner here. */
const read = (request: Request) => withNativeOwner(request, false, async proof => {
  const [profile, workspace, language] = await Promise.all([
    readManagementProfile(proof), getWorkspace(), readPortalLanguage(proof).catch(() => null),
  ]);
  if (profile.state !== 'ready') {
    const denied = profile.reason === 'access_denied';
    return nativeFailure(denied ? 'denied' : 'unavailable', denied ? 403 : 503);
  }
  const name = `${proof.employee.firstName} ${proof.employee.lastName}`.trim();
  return nativeJson({
    apiVersion: NATIVE_API_VERSION, state: 'ready',
    employee: { id: proof.employee.id, firstName: proof.employee.firstName, lastName: proof.employee.lastName, role: proof.employee.role },
    profile: {
      name, role: 'Owner', workspace: workspace.name, timeZone: workspace.timeZone, locations: profile.locations.names,
      locationScope: profile.locations.scope, email: profile.contact.email, phone: profile.contact.phone,
    },
    savedLanguage: language?.savedLanguage ?? null,
    release: firstReleaseEnabled() ? 'first' : 'full',
    access: await readNativeAccess(),
  });
});

/** A scheduled company closure whose date has come closes here too, before the session is checked, so the app never
 * keeps working past the date when the worker is late (docs/native/company-closure-contract.md). Billing was already
 * set to stop at the period end, so this path doesn't wait on commerce. */
export async function GET(request: Request): Promise<Response> {
  await finalizeDueClosures({ changeBilling: async () => 'none' }).catch(() => 0);
  return read(request);
}
