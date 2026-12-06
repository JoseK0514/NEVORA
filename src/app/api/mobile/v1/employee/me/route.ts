import { readPortalLanguage } from '@/lib/activation/language.server';
import { readEmployeeProfile } from '@/lib/data/employee-profile.server';
import { firstReleaseEnabled } from '@/lib/first-release';
import { readNativeAccess } from '@/lib/native-api/access.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectProfile } from '@/lib/native-api/projections';
import { nativePushAvailable } from '@/lib/native-push/enrollment';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import { finalizeDueClosures } from '@/lib/workspace-closure/service.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Who is signed in, their company, and which Employee features this company has on. The app calls this at launch and
 * on every return to the foreground; 401 means the session ended (signed out elsewhere, deactivated, password reset). */
const read = (request: Request) => withNativeEmployee(request, false, async proof => {
  const [view, language, timeOff, shiftChanges, pushNotifications] = await Promise.all([
    readEmployeeProfile(proof), readPortalLanguage(proof).catch(() => null), moduleEnabled('timeOff'), moduleEnabled('marketplace'), nativePushAvailable(),
  ]);
  const profile = projectProfile(view);
  if (!profile) return nativeFailure(view.state === 'unavailable' && view.reason === 'access_denied' ? 'denied' : 'unavailable', view.state === 'unavailable' && view.reason === 'access_denied' ? 403 : 503);
  return nativeJson({
    apiVersion: NATIVE_API_VERSION, state: 'ready',
    employee: { id: proof.employee.id, firstName: proof.employee.firstName, lastName: proof.employee.lastName, role: proof.employee.role },
    profile, savedLanguage: language?.savedLanguage ?? null,
    features: { timeOff, shiftChanges, availability: true, companyUpdates: false, pushNotifications },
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
