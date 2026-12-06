"use client";
import { useState } from "react";
import { CorpAvatar, CorpCard, CorpRow, CorpRows } from "./corp/corp";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { TEAM_COPY } from "./team-copy";
import { BFilters } from "./owner-b/b-kit";
import { TeamLivePill, teamStateOf, useTeamLive, type TeamState } from "./team-live";
import { useTeamReturn } from "./owner-b/team-return";

/** One active person's row, as the server page lays it out (name, "Position · Location"). The row's visible content is its
 * spoken name, so the live status is read too and nothing off screen is added (QA A4-03, Nov 21, 2026). */
export type TeamDeskRow = { id: string; name: string; initials: string; detail: string;
  /** The person's page. A location Manager's rows have none (that page needs company-wide access), so they aren't links. */
  href?: string };
type Filter = "all" | "working" | "late" | "off";
const inFilter = (filter: Filter, state: TeamState | null) => filter === "all" || (filter === "working" ? state === "working" || state === "break" : state === filter);

/** Closing F1 (NV-091, NV-104): desktop and tablet Team get the phone's filters (All · Clocked in · Not clocked in · Off today, from the
 * same Team live read) at the top of the People card, each row's live chip and a trailing chevron (the row opens the person's
 * page). Under All the card keeps its first `limit` people ("See all N" stays on the section); a filter lists everyone it
 * matches. The filters wait for the live read, so nothing is ever counted as "Off" before it is known. */
/** Jose (Nov 23, 2026: each count once), for every role (gaps G24): the title already says the total, so All carries no
 * count; the clocked-in count is the filter's alone. */
export function TeamDeskPeople({ rows, limit, peopleLabel, filters = true }: { rows: TeamDeskRow[]; limit?: number; peopleLabel: string;
  /** Dec 2, 2026 review (#29): no status filters while the Owner is the only person (the Team first-run card). */
  filters?: boolean }) {
  const live = useTeamLive();
  const t = TEAM_COPY[usePortalLang()];
  const [selectedFilter, setFilter] = useState<Filter>("all");
  const filter = live.ready ? selectedFilter : "all";
  // English flag A1 (Nov 26, 2026): Back from a profile restores this list's filter, row and keyboard focus too (the phone
  // list already did); the shared Team visit remembers the row.
  const rememberRow = useTeamReturn(live.ready, selectedFilter, setFilter);
  const count = (key: Filter) => rows.filter(row => inFilter(key, teamStateOf(live, row.id))).length;
  const shown = rows.filter(row => inFilter(filter, teamStateOf(live, row.id)));
  const listed = filter === "all" && limit ? shown.slice(0, limit) : shown;
  return <CorpCard as="div">
    {live.unavailable ? <p className="c-note" role="status">{t.attendanceUnavailable}</p> : null}
    {filters && live.ready && rows.length ? <BFilters label={t.show} items={[
      { key: "all", label: t.all, current: filter === "all", onSelect: () => setFilter("all") },
      { key: "working", label: t.onTheClock, count: count("working"), current: filter === "working", onSelect: () => setFilter("working") },
      { key: "late", label: t.notClockedInFilter, count: count("late"), current: filter === "late", onSelect: () => setFilter("late") },
      ...(live.partial ? [] : [{ key: "off" as const, label: t.offToday, count: count("off"), current: filter === "off", onSelect: () => setFilter("off") }]),
    ]} /> : null}
    {listed.length ? <CorpRows label={peopleLabel}>{listed.map(row => <li key={row.id}>
      <CorpRow href={row.href} onLinkClick={rememberRow} bold title={row.name} detail={row.detail} avatar={<CorpAvatar name={row.name} initials={row.initials} />}
        trail={<TeamLivePill employeeId={row.id} />} chevron={!!row.href} />
    </li>)}</CorpRows>
      : <p className="c-team__empty c-team__empty--filter" role="status">{filter === "working" ? t.noOneClockedIn : filter === "late" ? t.everyoneClockedIn : t.noOneOff}</p>}
  </CorpCard>;
}
