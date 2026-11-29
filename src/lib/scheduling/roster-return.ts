import { isDateInWeek, isValidWeekStart } from "../date-utils";

export function rosterHref(week: string, location?: string, day?: string, byPerson = false) {
  const query = new URLSearchParams({ week });
  if (location) query.set("location", location);
  if (day) query.set("day", day);
  if (byPerson) query.set("by", "person");
  return `/app/schedule?${query}`;
}

/** Only carry a canonical Schedule view through an editor or coverage review. */
export function rosterReturnHref(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/app/schedule?") || value.length > 1200) return undefined;
  const query = new URLSearchParams(value.slice("/app/schedule?".length));
  const week = query.get("week"), location = query.get("location"), day = query.get("day");
  if (!week || !isValidWeekStart(week) || (location && location.length > 200) || (day && !isDateInWeek(day, week))) return undefined;
  return rosterHref(week, location ?? undefined, day ?? undefined, query.get("by") === "person") === value ? value : undefined;
}

export function withRosterReturn(href: string, context?: string) {
  if (!context) return href;
  const [path, hash] = href.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}rosterReturn=${encodeURIComponent(context)}${hash ? "#" + hash : ""}`;
}

export function publicationStatusHref(week: string, returnTo?: string) {
  return withRosterReturn(`/app/schedule/publish?week=${encodeURIComponent(week)}&check=1`, returnTo);
}
