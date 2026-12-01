import { addDays, isDateInWeek, isValidIsoDate, isValidWeekStart } from "../date-utils";

export function rosterHref(week: string, location?: string, day?: string, byPerson = false, planningDate?: string) {
  const query = new URLSearchParams({ week });
  if (location) query.set("location", location);
  if (day) query.set("day", day);
  if (byPerson) query.set("by", "person");
  if (planningDate) query.set("planningDate", planningDate);
  return `/app/schedule?${query}`;
}

/** Only carry a canonical Schedule view through an editor or coverage review. */
export function rosterReturnHref(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/app/schedule?") || value.length > 1200) return undefined;
  const query = new URLSearchParams(value.slice("/app/schedule?".length));
  const week = query.get("week"), location = query.get("location"), day = query.get("day");
  if (!week || !isValidWeekStart(week) || (location && location.length > 200) || (day && !isDateInWeek(day, week))) return undefined;
  const planningDate = query.get("planningDate");
  if (planningDate && !publishPlanningDate(week, planningDate)) return undefined;
  return rosterHref(week, location ?? undefined, day ?? undefined, query.get("by") === "person", planningDate ?? undefined) === value ? value : undefined;
}

export function withRosterReturn(href: string, context?: string) {
  if (!context) return href;
  const [path, hash] = href.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}rosterReturn=${encodeURIComponent(context)}${hash ? "#" + hash : ""}`;
}

export function publishPlanningDate(week: string, value: unknown) {
  return typeof value === "string" && isValidIsoDate(value) && value >= addDays(week, -6) && value <= addDays(week, 6) ? value : undefined;
}

export function publishReviewLocation(returnTo?: string) {
  return returnTo ? new URLSearchParams(returnTo.split("?")[1]).get("location") ?? undefined : undefined;
}

export function schedulePublishHref(week: string, options: {
  returnTo?: string;
  location?: string;
  planningDate?: string;
  review?: "1" | "changes";
  check?: "1" | "locations";
} = {}) {
  const query = new URLSearchParams({ week });
  if (options.review) query.set("review", options.review);
  if (options.check) query.set("check", options.check);
  if (options.location) query.set("location", options.location);
  if (options.planningDate) query.set("planningDate", options.planningDate);
  return withRosterReturn(`/app/schedule/publish?${query}${options.review ? "#publish-review" : ""}`, options.returnTo);
}
