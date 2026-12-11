import type { UserRole } from '@/lib/domain';

/** Who the SwiftUI iPhone app serves: Owners and Employees (Jose's first-release checklist, Dec 5, 2026). Managers and
 * Leads stay on the web. This is separate from nativeRoleSupported, which decides who may use the web app inside the
 * older native shell; the services behind each endpoint still check the role and workspace on every request. */
export type NativeApiRole = 'EMPLOYEE' | 'OWNER';

export function nativeApiRole(role: UserRole): role is NativeApiRole {
  return role === 'EMPLOYEE' || role === 'OWNER';
}
