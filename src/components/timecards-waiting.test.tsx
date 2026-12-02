import * as actual from "./timecards-waiting" with { rstest: "importActual" };
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, rs } from "@rstest/core";
import type { ActionItem } from "@/lib/action-center/project";
import { reviewFacts } from "@/lib/action-center/review-facts";
import type { WaitingTimecards } from "./timecards-waiting";

// Dec 2 UX review (Wave 1 F): Timecards says where approval waits. The read is the shared action center (Home's and Things
// to do's), so the hook is replaced here by what it would return; waitingTimecards is the real count.
const host = rs.hoisted(() => ({ waiting: null as WaitingTimecards | null, lang: "en" as "en" | "es" }));
rs.mock("next/navigation", () => ({ useSearchParams: () => null, useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/app/timecards" }));
rs.mock("next/link", () => ({ default: ({ href, children, prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => createElement("a", { href, ...props }, children) }));
rs.mock("@/lib/i18n/portal-lang", () => ({ usePortalLang: () => host.lang }));
rs.mock("./clean/top-bar-slot", () => ({ useTopBarSlot: () => null }));
rs.mock("./timecards-waiting", () => ({ ...actual, useWaitingTimecards: () => host.waiting }));
const { Timecards } = await import("./timecards");

const card = (id: string, start: string, end: string, mine = true) => ({ id, type: "TIMECARD", priority: "REVIEW", category: "timekeeping", title: "Timecard", detail: `Person ${id}`,
  href: `/app/timecards?start=${start}&end=${end}`, review: reviewFacts(false, !mine, "TIMECARD", { startDate: start, endDate: end }) }) as ActionItem;
const lastWeek = { startDate: "2026-11-23", endDate: "2026-11-29" };

it("counts the ended period's timecards this person may approve, the number Home and Things to do show", () => {
  const items = [...Array.from({ length: 8 }, (_, index) => card(`c${index}`, "2026-11-23", "2026-11-29")), card("other", "2026-11-23", "2026-11-29", false), card("open", "2026-11-30", "2026-12-06")];
  expect(actual.waitingTimecards(items, "2026-12-02", lastWeek)).toEqual({ period: { ...lastWeek, count: 8 }, exact: true, lastWeek: 8 });
  // A pay period that isn't exactly last week still gets This week's line, but no count on the Last week tab.
  expect(actual.waitingTimecards([card("a", "2026-11-16", "2026-11-29")], "2026-12-02", lastWeek)).toEqual({ period: { startDate: "2026-11-16", endDate: "2026-11-29", count: 1 }, exact: true, lastWeek: null });
  expect(actual.waitingTimecards([card("open", "2026-11-30", "2026-12-06")], "2026-12-02", lastWeek)).toBeNull();
});

const render = (initialPeriod = { startDate: "2026-11-30", endDate: "2026-12-06" }) =>
  renderToStaticMarkup(<Timecards initialPeriod={initialPeriod} manager actorId="OWNER" today="2026-12-02" viewerIsOwner />);
beforeEach(() => { host.waiting = { period: { ...lastWeek, count: 8 }, exact: true, lastWeek: 8 }; host.lang = "en"; });

it("puts the waiting count on the Last week tab, named by what it shows", () => {
  // (The week buttons wait while the period's own read is on its way, so they carry disabled here.)
  expect(render()).toMatch(/<button type="button" aria-pressed="false"[^>]*>Last week<span class="c-count c-num"><span class="sr-only">\u00a0<\/span>8<\/span><\/button>/);
  host.waiting = null;
  expect(render()).toMatch(/<button type="button" aria-pressed="false"[^>]*>Last week<\/button>/);
});

it("opens This week with one row to the timecards waiting, and leaves it off other weeks", () => {
  const html = render();
  const row = html.match(/<button type="button" class="c-row">[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(row).toContain('<span class="c-row__title c-row__title--b">8 timecards to approve</span>');
  expect(row).toMatch(/Nov\s23–29[\s\S]*Pay period ended/);
  // It sits above the period's own cards, right under the week control.
  expect(html.indexOf("8 timecards to approve")).toBeLessThan(html.indexOf("c-tc-hold"));
  expect(render(lastWeek)).not.toContain("timecards to approve");
  host.lang = "es";
  expect(render()).toContain("8 tarjetas de tiempo por aprobar");
});
