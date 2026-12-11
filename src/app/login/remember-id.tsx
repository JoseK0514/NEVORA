"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/* Web catch-up, gap 4 (Dec 9, 2026): Remember me, as the iPhone's. It keeps the Employee ID (or email) in this browser
 * and fills it in next time; it never changes the server session (14 days whatever it says) and never keeps the
 * password, which is the browser's password manager's job. On by default. Turning it off deletes what was kept, and
 * signing out keeps the ID only while it is on (nothing else writes it). Private browsing that blocks storage: the
 * switch still works, nothing is kept, and nothing is said. */

export const REMEMBER_KEY = "nv-remember-id";
type Kept = { on: boolean; id: string | null };
const DEFAULT: Kept = { on: true, id: null };

export function readKept(storage: Pick<Storage, "getItem"> | null): Kept {
  try {
    const raw = storage?.getItem(REMEMBER_KEY);
    if (!raw) return DEFAULT;
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return DEFAULT;
    const { on, id } = value as Record<string, unknown>;
    const kept = typeof id === "string" && id.trim() && id.length <= 200 ? id.trim() : null;
    return on === false ? { on: false, id: null } : { on: true, id: kept };
  } catch { return DEFAULT; }
}

/** What the switch and a sign-in leave in storage: on keeps the ID typed (or keeps the old one when none was typed);
 * off keeps only the choice. */
export function writeKept(storage: Pick<Storage, "setItem"> | null, on: boolean, id: string | null) {
  try { storage?.setItem(REMEMBER_KEY, JSON.stringify(on ? { on: true, id: id?.trim() || null } : { on: false })); } catch { /* Storage blocked: nothing kept. */ }
}

const local = () => { try { return window.localStorage; } catch { return null; } };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
};
const changed = () => { for (const listener of listeners) listener(); };
// The snapshot is the raw string, so it is stable between renders; the server and the first paint say "on".
const snapshot = () => { try { return local()?.getItem(REMEMBER_KEY) ?? null; } catch { return null; } };
const serverSnapshot = () => null;

export function RememberId({ label, line, idInput, passwordInput }: { label: string; line: string; idInput: string; passwordInput: string }) {
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const on = readKept(raw === null ? null : { getItem: () => raw }).on;
  const row = useRef<HTMLLabelElement>(null);
  // A blocked storage still lets the switch move: the page holds the choice when nothing could be written.
  const [override, setOverride] = useState<boolean | null>(null);
  const choice = useRef<boolean | null>(null);

  useEffect(() => {
    const form = row.current?.closest("form");
    if (!form) return;
    const id = form.querySelector<HTMLInputElement>(`#${CSS.escape(idInput)}`);
    const password = form.querySelector<HTMLInputElement>(`#${CSS.escape(passwordInput)}`);
    // Fill the kept ID once, only into an empty field (the after-error ID the server filled in wins), then the password
    // is the next thing to type.
    const kept = readKept(local());
    if (id && !id.value && kept.on && kept.id) {
      id.value = kept.id;
      // The field's own listeners (the access journey's draft ID, for recovery and "find my ID") hear the fill as typing.
      id.dispatchEvent(new Event("input", { bubbles: true }));
      if (password && (document.activeElement === document.body || document.activeElement === id)) password.focus({ preventScroll: true });
    }
    const send = () => { const keep = choice.current ?? readKept(local()).on; writeKept(local(), keep, keep ? id?.value ?? null : null); };
    form.addEventListener("submit", send);
    return () => form.removeEventListener("submit", send);
  }, [idInput, passwordInput]);

  const toggle = (next: boolean) => {
    choice.current = next; setOverride(next);
    // Off deletes the kept ID at once; on keeps nothing until a sign-in is sent.
    writeKept(local(), next, next ? readKept(local()).id : null);
    changed();
  };
  const checked = override ?? on;
  return <label className="q-row q-auth__remember" htmlFor="login-remember" ref={row}>
    <span className="q-rt"><b id="login-remember-label">{label}</b><i id="login-remember-line">{line}</i></span>
    <input id="login-remember" type="checkbox" role="switch" className="q-tog" checked={checked}
      onChange={event => toggle(event.target.checked)} aria-labelledby="login-remember-label" aria-describedby="login-remember-line" />
  </label>;
}
