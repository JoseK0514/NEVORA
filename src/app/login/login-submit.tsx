"use client";

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { SigPendingLabel, useKeepFocusWhileBusy } from "@/components/signature/sig-button";

export function LoginSubmit({ idle = "Sign in", busy = "Signing in…", className = "ap-primary", focusPassword = false, passwordUpdatedMessage }: { idle?: string; busy?: string; className?: string;
  /** After a failed attempt or straight from activation, the caret goes to the first empty field: the password when the
   * Employee ID came back filled in (inspection Nov 14, 2026, PB-006 and PB-003), otherwise the Employee ID, so nobody
   * arriving with an empty ID field is left with focus nowhere (Wave 3, finding 30: an Owner's first sign-in). */
  focusPassword?: boolean;
  passwordUpdatedMessage?: string }) {
  const { pending } = useFormStatus();
  const button = useRef<HTMLButtonElement>(null);
  const passwordUpdated = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const region = passwordUpdated.current;
    const message = passwordUpdatedMessage ?? "";
    if (region && region.textContent !== message) region.textContent = message;
  }, [passwordUpdatedMessage]);
  useKeepFocusWhileBusy(button, pending);
  useEffect(() => {
    if (pending || !focusPassword) return;
    const form = button.current?.form;
    const id = form?.elements.namedItem("employeeId"), password = form?.elements.namedItem("password");
    if (!(id instanceof HTMLInputElement) || !(password instanceof HTMLInputElement)) return;
    (id.value.trim() ? password : id).focus();
  }, [pending, focusPassword]);
  // Signature pending: the button keeps its fill and focus (aria-disabled, never native disabled) and refuses a
  // second press, so only one sign-in request leaves.
  return (
    <>
    <button ref={button} type="submit" className={className} aria-disabled={pending || undefined} aria-busy={pending}
      onClick={event => { if (pending) event.preventDefault(); }}>
      <SigPendingLabel pending={pending} pendingText={busy}>{idle}</SigPendingLabel>
    </button>
    <span id="login-password-updated-announcement" ref={passwordUpdated}
      className={className === "ap-primary" ? "ap-sr" : "q-sr"} role="status" aria-atomic="true" />
    <span className={className === "ap-primary" ? "ap-sr" : "q-sr"} role="status" aria-live="polite" aria-atomic="true">
      {pending ? busy : ""}
    </span>
    </>
  );
}
