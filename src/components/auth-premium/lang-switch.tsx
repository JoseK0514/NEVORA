"use client";

import { englishOnlyRelease } from '@/lib/i18n/release-language';
import { AUTH_COPY, AUTH_LANG_COOKIE, type AuthLang } from "@/lib/auth-copy";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useContext, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { fadeWordsIn, fadeWordsOut } from "./lang-motion";
import { createLangSwitch } from "./lang-switch-logic";

const subscribe = () => () => {};
const hydrated = () => true;
const server = () => false;

function storeLang(next: AuthLang) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${AUTH_LANG_COOKIE}=${next}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
}

/** Store the choice for a year and reload so the server renders the page in it. A recovery code already filled in
 * on Set a new password is kept: the page reads it from #proof on load. Billing recovery still uses this; the
 * signed-out pages use the smooth switch below. */
export function switchTo(next: AuthLang) {
  storeLang(next);
  const proof = document.getElementById("reset-proof");
  if (proof instanceof HTMLInputElement && proof.value.trim()) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#proof=${encodeURIComponent(proof.value.trim())}`);
  }
  window.location.reload();
}

/** The smooth switch (Jose, Dec 1, 2026): store the choice and have the server render the page in the new language in
 * place (router.refresh, as the Mobile Access switch does) while the words dip out, so typed fields, scroll and focus
 * stay. The rules live in lang-switch-logic.ts. The button isn't disabled while it works (that would drop focus); a
 * second press is ignored. The router comes from its context (as finder-back-link does), so a page outside the app
 * router falls back to the reload. When the new language arrives, a polite status says so in that language (focus
 * stays on the switch, whose new name alone isn't reliably announced). */
function useSmoothSwitch(lang: AuthLang) {
  const router = useContext(AppRouterContext);
  const [pending, startTransition] = useTransition();
  // The status region React renders empty and never touches; the arrival writes its one line into it.
  const status = useRef<HTMLSpanElement>(null);
  // The router can change between renders; the switch reads the latest one when pressed (set after render, never during).
  const refresh = useRef<(() => void) | null>(null);
  useEffect(() => { refresh.current = router ? () => startTransition(() => router.refresh()) : null; }, [router]);
  const [machine] = useState(() => createLangSwitch({
    store: storeLang, fadeOut: () => { void fadeWordsOut(); }, fadeIn: fadeWordsIn, reload: switchTo,
    get refresh() { return refresh.current; },
    online: () => typeof navigator === "undefined" || navigator.onLine !== false,
    setTimer: (run, ms) => { const id = window.setTimeout(run, ms); return () => window.clearTimeout(id); },
  }));
  useEffect(() => { if (machine.shown(lang) && status.current) status.current.textContent = AUTH_COPY[lang].langNow; }, [machine, lang]);
  useEffect(() => { if (!pending) machine.refreshEnded(lang); }, [machine, pending, lang]);
  useEffect(() => () => machine.dispose(), [machine]);
  return { change: (next: AuthLang) => { machine.press(next, lang); }, status };
}

/** English / Español for the sign-in pages (on for development, per Jose). Each option names itself in its own language;
 * the pressed one is the language shown. */
export function LangSwitch({ lang, label, quiet = false }: { lang: AuthLang; label: string; /** Quiet (v4): one link naming the other language. */ quiet?: boolean }) {
  const ready = useSyncExternalStore(subscribe, hydrated, server);
  const { change, status: statusRef } = useSmoothSwitch(lang);
  if (englishOnlyRelease()) return null;
  const status = <span ref={statusRef} className="q-sr" role="status" aria-live="polite" lang={lang} />;
  if (quiet) {
    const next: AuthLang = lang === "es" ? "en" : "es";
    return <><button type="button" className="q-auth__lang" lang={next} disabled={!ready} aria-label={`${label}: ${next === "es" ? "Español" : "English"}`} onClick={() => change(next)}>{next === "es" ? "Español" : "English"}</button>{status}</>;
  }
  return (
    <div className="ap-lang" role="group" aria-label={label}>
      {([["en", "English", "EN"], ["es", "Español", "ES"]] as const).map(([value, long, short]) => (
        <button key={value} type="button" lang={value} disabled={!ready} aria-pressed={lang === value} aria-label={long} onClick={() => change(value)}>
          <span className="ap-lang__long" aria-hidden="true">{long}</span>
          <span className="ap-lang__short" aria-hidden="true">{short}</span>
        </button>
      ))}
      {status}
    </div>
  );
}
