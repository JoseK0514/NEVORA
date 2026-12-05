import 'server-only';
import { commerceEnabled, readCommerceAuthority } from '@/lib/commerce/access';
import { projectNativeAccess, type NativeAccess } from '@/lib/native-api/commerce-paths';

/** The company's access for the me routes: null where this deployment has no billing, `unknown` when the billing
 * service can't be read (the app keeps working and doesn't claim a state). */
export async function readNativeAccess(read: typeof readCommerceAuthority = readCommerceAuthority): Promise<NativeAccess | null> {
  if (!commerceEnabled()) return null;
  try {
    return projectNativeAccess(await read());
  } catch {
    return { state: 'unknown' };
  }
}
