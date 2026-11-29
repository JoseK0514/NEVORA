import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, rs } from '@rstest/core';
import { CoverageAssistant, type CoverageAssistantProps } from "./coverage-assistant";

const linkState = rs.hoisted(() => ({ pending: false }));
rs.mock("next/link", () => ({ useLinkStatus: () => linkState, default: ({ href, children, prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => { void prefetch; return createElement("a", { href, ...props }, children); } }));

const props: CoverageAssistantProps = {
  date: "2026-10-12", startTime: "08:00", endTime: "16:00", locationName: "Main Office",
  designatedLead: false, backHref: "/app/schedule?week=2026-10-12&location=loc-1", status: "READY",
  candidates: [
    { employeeId: "E1", employeeName: "Avery Cruz", role: "EMPLOYEE", scheduledHours: 12, targetHours: 32, hoursNeeded: 20, priorUnderTargetWeeks: 2, href: "/app/schedule/new?employeeId=E1&start=08:00" },
    { employeeId: "E2", employeeName: "Blair Rivera", role: "LEAD", scheduledHours: 18, hoursNeeded: 0, priorUnderTargetWeeks: 0, href: "/app/schedule/new?employeeId=E2&start=08:00" },
  ],
};
const render = (patch: Partial<CoverageAssistantProps> = {}) => renderToStaticMarkup(createElement(CoverageAssistant, { ...props, ...patch }));

it("keeps the suggested order, picks the best fit first and opens the selected person's hours", () => {
  const html = render();
  expect(html.indexOf("Avery Cruz")).toBeLessThan(html.indexOf("Blair Rivera"));
  // Board O-FindCover: "Who can cover" as radios, the first chosen and marked Best fit; Assign is the one action.
  expect(html).toContain(">Who can cover<"); expect(html).toContain("2\u00a0people free");
  expect(html).toContain('name="coverPerson" checked="" value="E1"'); expect(html).toContain('name="coverPerson" value="E2"/>');
  expect(html.indexOf(">Best fit<")).toBeLessThan(html.indexOf("Blair Rivera"));
  expect(html).toContain('href="/app/schedule/new?employeeId=E1&amp;start=08:00" class="c-btn c-btn--full" aria-label="Set shift hours for Avery Cruz"');
  expect(html).toContain(">Set shift hours<");
  expect(html).not.toContain("<form");
});

it("shows the three best fits first and the rest on request", () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ ...props.candidates[0], employeeId: `P${i}`, employeeName: `Person ${i}`, href: `/app/schedule/new?employeeId=P${i}` }));
  const html = render({ candidates: many });
  expect(html).toContain("Person 2"); expect(html).not.toContain("Person 3"); expect(html).toContain(">Show 2 more</button>");
  expect(html).toContain("5\u00a0people free");
});

it("keeps missing targets distinct from zero targets", () => {
  const html = render();
  expect(html).toContain("12 h of 32 h this week"); expect(html).toContain("18 h this week · No target set");
  const zero = render({ candidates: [{ ...props.candidates[1], targetHours: 0 }] });
  expect(zero).not.toContain("No target set"); expect(zero).toContain("18 h this week");
});

it.each(["STALE", "RESOLVED", "CHOOSE"] as const)("%s never exposes retained candidate review links", status => {
  const html = render({ status, repair: true, refreshHref: "/app/schedule/coverage?repair=retained&refresh=1", requirements: [{ label: "Lead missing", href: "/app/schedule/coverage?repair=lead", selected: false }] });
  expect(html).not.toContain("employeeId=E1"); expect(html).not.toContain("employeeId=E2");
  expect(html.includes("refresh=1")).toBe(status === "STALE");
  expect(html.includes("repair=lead")).toBe(status === "CHOOSE");
});

it("keeps signed replacement review links and selected requirements intact", () => {
  const html = render({ repair: true, positionName: "Operations", designatedLead: true,
    candidates: [{ ...props.candidates[0], href: "/app/schedule/new?review=signed-review-token" }],
    requirements: [{ label: "Operations: 1 missing", href: "/app/schedule/coverage?repair=current-position", selected: true },
      { label: "Shift lead needed", href: "/app/schedule/coverage?repair=lead", selected: false }],
  });
  expect(html).toContain('href="/app/schedule/new?review=signed-review-token"');
  expect(html).toContain('href="/app/schedule/coverage?repair=current-position" class="c-row c-row--one" aria-current="true"');
  expect(html).toContain(">Open shift<"); expect(html).not.toContain("Not filled"); expect(html).toContain("Operations · Mon, Oct 12 · Main Office · Shift lead needed");
  expect(html).toContain("Review replacement for Avery Cruz"); expect(html).not.toContain("Set shift hours for");
  // One need only: no chooser.
  expect(render({ repair: true, requirements: [{ label: "1 more person needed", href: "/app/schedule/coverage?repair=one", selected: true }] })).not.toContain("repair=one");
});

it("labels overnight context and empty results without an assignment action", () => {
  // Dates and times are kept whole with no-break spaces; compare the words.
  // R2: the time is the kit's CorpTime (thin and narrow spaces, AM/PM in spans), so compare the words without tags.
  const html = render({ startTime: "22:00", endTime: "06:00", candidates: [] }).replace(/\u2060/g, "").replace(/[\u00a0\u2009\u202f]/g, " ").replace(/<span class="c-ampm">([^<]*)<\/span>/g, "$1");
  expect(html).toContain("Ends Tue, Oct 13"); expect(html).toContain("10:00 PM – 6:00 AM");
  // Owner premium R14 / copy table 29–31: words for zero, and no "lead" (the role is on hold).
  // Nov 1 upscale: the empty body says it once ("No one is free"); the header no longer repeats "No one free".
  expect(html).not.toContain("No one free"); expect(html).toContain("No one is free"); expect(html).not.toContain("lead, location"); expect(html).not.toContain("/app/schedule/new?");
  expect(html).toContain(props.backHref.replaceAll("&", "&amp;"));
});

it("names the pending review without changing its destination", () => {
  linkState.pending = true;
  try {
    const html = render();
    expect(html).toContain('role="status" aria-live="polite"');
    expect(html).toContain("Opening review…");
    expect(html).toContain('href="/app/schedule/new?employeeId=E1&amp;start=08:00"');
  } finally { linkState.pending = false; }
});

// G63 (Nov 23, 2026): each fact once. Visible words only (tags stripped).
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
it("G63: after a save, the shift being covered is said once", () => {
  const text = words(render({ status: "RESOLVED", repair: true, saved: true }));
  expect(text).toContain("Replacement saved.");
  expect(text).not.toContain("What’s below");
  // "Find cover" (the title) is the only "cover": no Covered state, no "This shift is covered".
  expect(text.match(/cover/gi)?.length).toBe(2); expect(text.match(/Find cover/g)?.length).toBe(2); // phone band + wide title
  expect(text).not.toContain("Open shift"); expect(text).not.toContain("No replacement is needed"); expect(text).not.toContain("Back to schedule");
});
it("G63: opened without a save, a covered shift says Covered once", () => {
  const text = words(render({ status: "RESOLVED", repair: true }));
  expect(text.match(/\bCovered\b/g)?.length).toBe(1);
  expect(text).not.toContain("This shift is covered"); expect(text).not.toContain("Replacement saved");
});
it("G63: a stale gap says it changed once, and a choice of needs is asked once", () => {
  const stale = words(render({ status: "STALE", repair: true, refreshHref: "/app/schedule/coverage?repair=r&refresh=1" }));
  expect(stale.match(/changed/gi)?.length).toBe(1); expect(stale).toContain("Coverage changed"); expect(stale).toContain("Refresh");
  const choose = words(render({ status: "CHOOSE", repair: true, requirements: [{ label: "Shift lead needed", href: "/app/schedule/coverage?repair=lead", selected: false }] }));
  expect(choose.match(/Choose what to fill/g)?.length).toBe(1); expect(choose).not.toContain("Pick a need above");
});
it("G63: no one free names neither the place nor the button again", () => {
  const text = words(render({ candidates: [], addShiftHref: "/app/schedule/new?x=1" }));
  expect(text.match(/Main Office/g)?.length).toBe(1);
  expect(text.match(/give/gi)?.length).toBe(1);
});

it('describes a whole-day coverage window without showing midnight twice or an extra end date', () => {
  const html = render({ startTime: '00:00', endTime: '24:00' });
  expect(html).toContain('All day');
  expect(html).not.toContain('Ends Tue');
});

it('offers a shorter shift when no employee covers the entire day', () => {
  const html = render({startTime:'00:00', endTime:'24:00', candidates:[], addShiftHref:'/app/schedule/new?date=2026-12-06'});
  expect(html).toContain('No one is free for the whole day');
  expect(html).toMatch(/href="\/app\/schedule\/new\?date=2026-12-06"[^>]*>Set shift hours</);
  expect(html).not.toContain('Everyone is busy');
});
