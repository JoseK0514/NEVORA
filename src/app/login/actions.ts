"use server";

import {issueInitialPasswordReplacement} from '@/lib/auth/recovery.server';
import {publicWorkspaceToken} from '@/lib/workspace-routing/token-envelope.server';
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkPasswordSignIn } from "@/lib/auth/password-sign-in.server";
import { createSession, destroySession } from "@/lib/auth/session";
import { safeReturnTo } from "@/lib/notifications/destinations";
import { prepareInstallationForLogin } from "@/lib/notifications/logout";
import { clearLoginId, keepLoginId } from "./kept-id";

/**
 * Password sign-in boundary: normalize the employee ID, admit the attempt before
 * verification, check account state and issue an opaque session. Passwords are
 * not trimmed. Successful authentication redirects only to a vetted return path;
 * Next's redirect throws to end the action and must not be swallowed.
 * Every return to the sign-in page keeps the Employee ID as typed for the form (kept-id.ts), the same way whatever
 * the reason, so it says nothing about the account; the password is never kept.
 */
export async function login(formData: FormData) {
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));
  const returnQuery = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : "";
  const typedId = String(formData.get("employeeId") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  // Shared with the native sign-in route: admission, timing-safe verification and account-state checks.
  const check = await checkPasswordSignIn(typedId, password, (await headers()).get("x-forwarded-for"));
  if (check.state === "invalid" || check.state === "busy" || check.state === "deleting" || check.state === "closed") {
    await keepLoginId(typedId);
    redirect(`/login?error=${check.state}${returnQuery}`);
  }
  const employee = check.employee;

  if(check.state === "replace"){
    const replacement=await issueInitialPasswordReplacement(employee.id,employee);
    // Codex (Nov 15 handoff): the kept Employee ID stays on every expected failure and is cleared on the transfer to
    // the replacement screen, as after a successful sign-in.
    // The password was right: say so honestly (not "incorrect") and keep the Employee ID for the retry.
    if(replacement.state!=='issued'){await keepLoginId(typedId);redirect(`/login?error=replace${returnQuery}`);}
    const proof=await publicWorkspaceToken('RECOVERY',replacement.proof,Date.parse(replacement.expiresAt));
    await clearLoginId();
    redirect(`/reset-access#proof=${encodeURIComponent(proof)}`);
  }
  await prepareInstallationForLogin(employee.id);
  try { await createSession(employee.id, employee); }
  catch (error) {
    if (error instanceof Error && error.message.includes('session_login_changed')) { await keepLoginId(typedId); redirect(`/login?error=invalid${returnQuery}`); }
    if (error instanceof Error && error.message.includes('session_workspace_closed')) { await keepLoginId(typedId); redirect(`/login?error=closed${returnQuery}`); }
    throw error;
  }
  await clearLoginId();
  redirect(returnTo ?? "/app");
}

/** Ends the session and always leaves the protected app, even if cleanup fails. */
export async function logout() {
  try { await destroySession(); } finally { redirect("/login"); }
}
