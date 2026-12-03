"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { NavigationLink } from "./navigation-link";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { leaveWithDiscardGuard } from "./kit/use-discard-guard";

type AppHistory = {
  currentEntry: { index: number } | null;
  entries(): readonly { url: string | null }[];
};

export function isPortalHistoryEntry(value: string | null | undefined, origin: string) {
  if (!value) return false;
  try {
    const url = new URL(value, origin);
    return url.origin === origin && (url.pathname === "/app" || url.pathname.startsWith("/app/")) &&
      !url.pathname.startsWith("/app/account/delete") && url.pathname !== "/app/restricted";
  } catch {
    return false;
  }
}

/** A deep link still has a useful parent if there is no earlier app entry. */
export function portalBackParent(pathname: string) {
  const parts = pathname.split("/");
  if (parts[2] === "settings" && parts.length > 3) return "/app/settings";
  if (parts[2] === "schedule" && parts.length > 3) return "/app/schedule";
  if (parts[2] === "timecards" && parts.length > 3) return "/app/timecards";
  if (parts[2] === "employees" && parts.length > 3) return "/app/employees";
  if (pathname === "/app/team-messages") return "/app/more";
  return "/app";
}

export function PortalBackLink({ pathname }: { pathname: string }) {
  const label = usePortalLang() === "es" ? "Volver" : "Back";
  if (!pathname || pathname === "/app" || pathname === "/app/") return null;
  return <NavigationLink className="portal-back-link" href={portalBackParent(pathname)} aria-label={label} title={label}
    onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !navigator.onLine) return;
      const history = (window as Window & { navigation?: AppHistory }).navigation;
      const index = history?.currentEntry?.index;
      if (index === undefined || !history || !isPortalHistoryEntry(history.entries()[index - 1]?.url, window.location.origin)) return;
      event.preventDefault();
      leaveWithDiscardGuard(() => window.history.back());
    }}>
    <CaretLeftIcon size={20} weight="bold" aria-hidden="true" />
  </NavigationLink>;
}
