"use client";
import { useState, useSyncExternalStore } from "react";
import { usePortalLang } from "@/lib/i18n/portal-lang";

/* Web catch-up, gap 5 (Dec 9, 2026): a request started while offline waits, and goes on one tap when the connection is
 * back. The web never sends on its own: a server action's address changes with each deploy, and on a shared computer a
 * queue would send under whoever's session is open then. So the form stays usable, keeps what is typed while it is
 * open (as it already did), and its button waits. Nothing typed goes to tab storage: the request forms keep notes and
 * dates out of it on purpose. A true background queue needs Codex's JSON endpoints with client operation IDs (the
 * iPhone's); see docs/handoffs/2026-12-09-web-offline-request-queue.md. */

export const OFFLINE_SEND_COPY = {
  en: {
    offlineLine: "You’re offline. We’ll keep this here until you’re back.",
    sendWhenBack: "Send when you’re back online",
    backOnline: "You’re back online. Your request is ready to send.",
    notSentOffline: "You’re offline, so we can’t tell if it sent. Send it again when you’re back; it won’t be filed twice.",
  },
  es: {
    offlineLine: "No tienes conexión. Lo guardamos aquí hasta que vuelvas.",
    sendWhenBack: "Enviar cuando vuelvas a tener conexión",
    backOnline: "Ya tienes conexión. Tu solicitud está lista para enviar.",
    notSentOffline: "No tienes conexión, así que no sabemos si se envió. Envíala de nuevo cuando vuelvas; no se registrará dos veces.",
  },
} as const;
export const offlineSendCopy = (lang: string) => OFFLINE_SEND_COPY[lang === "es" ? "es" : "en"];

const subscribe = (listener: () => void) => {
  window.addEventListener("online", listener); window.addEventListener("offline", listener);
  return () => { window.removeEventListener("online", listener); window.removeEventListener("offline", listener); };
};
/** True unless the browser says it is offline. The server and the first paint assume online. */
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine !== false, () => true);
}

/** True when a send failed with the browser offline: the connection dropped mid-send, so the form says the outcome is
 * unknown and that sending again is safe (the request ID makes it one filing), not "sign in again". */
export const failedOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The line over a request's send button while offline, and one polite announcement when the connection comes back. */
export function OfflineSendNote({ online, className, lang }: { online: boolean; className: string; lang?: string }) {
  const portal = usePortalLang(), o = offlineSendCopy(lang ?? portal);
  // Remember that this form has been offline, so coming back says so once (derived while rendering, not in an effect).
  const [wasOffline, setWasOffline] = useState(false);
  if (!online && !wasOffline) setWasOffline(true);
  return <>
    {online ? null : <p className={className} data-offline="">{o.offlineLine}</p>}
    <p className="sr-only" role="status">{online && wasOffline ? o.backOnline : ""}</p>
  </>;
}
