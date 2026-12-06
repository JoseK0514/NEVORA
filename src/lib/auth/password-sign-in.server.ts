import 'server-only';
import { findEmployeeCredential } from "@/lib/data/employees";
import { dummyPasswordHash, verifyPassword } from "@/lib/auth/password";
import { admitLogin, clientAddress, releaseLoginAddress } from "@/lib/auth/login-limits.server";
import { activeDeletionRequest } from "@/lib/account-deletion/requests.server";
import { passwordLoginAllowed } from "@/lib/auth/login-limits";
import { workspaceClosed } from "@/lib/workspace-closure/state.server";

export type VerifiedCredential = NonNullable<Awaited<ReturnType<typeof findEmployeeCredential>>>;

/** Result of one password sign-in attempt, before any session exists.
 * `invalid` covers unknown, inactive and wrong-password IDs alike, so callers can't tell them apart. */
export type PasswordSignInCheck =
  | { state: "invalid" }
  | { state: "busy" }
  | { state: "deleting" }
  | { state: "closed" }
  | { state: "replace"; employee: VerifiedCredential }
  | { state: "verified"; employee: VerifiedCredential };

/**
 * The one password check for every sign-in surface (web form and native app). It normalizes the Employee ID, admits
 * the attempt before verification, compares unknown and inactive IDs against a dummy hash so every failure takes the
 * same time, and reports an open deletion request only after the password matched. Passwords are not trimmed.
 * Issuing the session (cookie or native bearer) stays with the caller.
 */
export async function checkPasswordSignIn(typedId: string, password: string, forwardedFor: string | null): Promise<PasswordSignInCheck> {
  const employeeId = typedId.trim().toUpperCase();
  if (!employeeId || !password) return { state: "invalid" };

  // Counted before the password is checked, so parallel guesses can't slip past the limit.
  const address = clientAddress(forwardedFor);
  const admission = await admitLogin(employeeId, address);
  if (!admission.admitted) return { state: "busy" };

  if (!(await passwordLoginAllowed(employeeId))) return { state: "invalid" };

  const employee = await findEmployeeCredential(employeeId);
  const passwordMatches = await verifyPassword(password, employee?.active ? employee.password_hash : await dummyPasswordHash());
  if (!employee || !employee.active || !passwordMatches) return { state: "invalid" };

  // The password is proven, so this attempt no longer counts against the shared network address (best effort).
  try { await releaseLoginAddress(address, admission); } catch { /* the attempt stays counted */ }

  // Checked only after the password matches, so the answer never reveals anything to someone who doesn't control it.
  // A closed company comes first: its Owner also has a deletion request, and "closed" tells everyone more.
  if (await workspaceClosed()) return { state: "closed" };
  if (await activeDeletionRequest(employee.id)) return { state: "deleting" };
  if (employee.must_change_password) return { state: "replace", employee };
  return { state: "verified", employee };
}
