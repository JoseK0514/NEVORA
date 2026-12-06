import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, rs } from "@rstest/core";
import type { Employee, Location } from "@/lib/domain";

// Fictional reads: nobody is working today, so Team's live parts stay quiet.
rs.mock("./manager-today", () => ({ useToday: () => ({ snapshot: { state: "ready", observedAt: "2026-11-22T15:00:00Z", timeZone: "America/Puerto_Rico", shifts: [] } }) }));
rs.mock("next/navigation", () => ({ useRouter: () => ({ push: rs.fn(), replace: rs.fn() }), usePathname: () => "/app/employees", useSearchParams: () => new URLSearchParams() }));
rs.mock("./clean/use-clock-monitor", () => ({ useClockMonitor: () => ({ monitor: { state: "ready", employees: [] } }) }));

import { EmployeeDirectory, TEAM_FITS, TEAM_SHOWN, isTeamFirstRun, teamListLimit } from "./employee-directory";

const place: Location = { id: "loc-1", workspaceId: "w", clockerKey: "k", name: "Fictional Place", shortName: "Place", active: true };
const person = (index: number): Employee => ({ id: `p${index}`, firstName: `Person`, lastName: String.fromCharCode(65 + index), phone: "", role: "EMPLOYEE",
  primaryLocationId: "loc-1", eligibleLocationIds: ["loc-1"], positionIds: [], active: true });
const team = (size: number) => Array.from({ length: size }, (_, index) => person(index));
const thirteen = team(13);
const render = (showAll = false, people = thirteen, locations = [place]) => renderToStaticMarkup(<EmployeeDirectory employees={people} visibleEmployees={people}
  locations={locations} showAll={showAll} filters={{ query: "", status: "all", role: "", location: "" }} />);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// Gaps G49 (Nov 23, 2026): the company Team says how many people once. "See all" (phones and desktop) carries no count,
// as a location Manager's Team says it, and no aria-label that says it differently.
it("says how many people once: the title counts them, See all doesn't", () => {
  expect(TEAM_FITS).toBeLessThan(thirteen.length);
  const html = render();
  const words = text(html);
  // The phone band and the desktop title, one per layout ("Off today 13" is the filter's own fact).
  expect(words.match(/\b13 employees\b/g)).toHaveLength(2);
  expect(html).toContain('<p class="b-sub">13 employees</p>');
  expect(html).toContain('<span class="c-title__sub">13 employees</span>');
  expect(words.match(/\b13\b/g)).toHaveLength(4);
  expect(words.match(/Off today 13\b/g)).toHaveLength(2);
  expect(words).not.toMatch(/See all \d/);
  expect(html.match(/>See all</g)).toHaveLength(2);
  expect(html).not.toMatch(/aria-label="See all/);
  // With everyone shown there is nothing more to see.
  expect(render(true)).not.toContain("See all");
});

// Jose (Dec 2, 2026 review, W1-E): a team that nearly fits (up to 12) is shown whole under All, with no "See all"; a larger
// team keeps the 8-row cap and "See all". The filters still count everyone either way.
const listed = (html: string) => new Set([...text(html).matchAll(/Person ([A-Z])\b/g)].map(match => match[1])).size;
it("shows the whole team up to 12 people and keeps the cap and See all above that", () => {
  expect([TEAM_SHOWN, TEAM_FITS]).toEqual([8, 12]);
  expect([teamListLimit(11), teamListLimit(12), teamListLimit(13), teamListLimit(13, true)]).toEqual([undefined, undefined, 8, undefined]);
  for (const size of [11, 12]) {
    const html = render(false, team(size));
    expect(html).not.toContain("See all");
    expect(listed(html)).toBe(size);
    // The last person by name is on both layouts (the phone list and the desktop card).
    expect(text(html).match(new RegExp(`Person ${String.fromCharCode(64 + size)}\\b`, "g"))).toHaveLength(2);
  }
  const big = render();
  expect(big.match(/>See all</g)).toHaveLength(2);
  expect(listed(big)).toBe(TEAM_SHOWN);
  expect(text(big)).toContain("Off today 13");
});

// Dec 2, 2026 review (W1-E): on phones the location control sits in the band's padded row, inset like the title and search,
// as Schedule's does (it was flush with the screen's left edge). No empty row without places.
it("puts the phone location control in the band's padded row", () => {
  expect(render(false, team(3))).toMatch(/<div class="b-hrow"><div class="nevora-action-menu"><button[^>]*popoverTarget="b-directory-location-menu"/);
  expect(render(false, team(3), [])).not.toContain('class="b-hrow"');
});

// Dec 2, 2026 review (#29, #31, W1-E): while the Owner is the only person, one state card stands in for the search, the
// status filters and the tools: Add employee is its one button and, for an Owner who can import, a quiet import link.
const owner: Employee = { ...person(0), id: "owner", firstName: "Fictional", lastName: "Owner", role: "OWNER" };
const renderWith = (people: Employee[], options: { canImport?: boolean; query?: string; lang?: "en" | "es" } = {}) => renderToStaticMarkup(<EmployeeDirectory
  employees={people} visibleEmployees={people} locations={[place]} canImport={options.canImport} lang={options.lang}
  filters={{ query: options.query ?? "", status: "all", role: "", location: "" }} />);
it("shows one first-run card instead of the filters and tools while the Owner is alone", () => {
  expect(isTeamFirstRun([owner], false)).toBe(true);
  expect(isTeamFirstRun([owner], true)).toBe(false);
  expect(isTeamFirstRun([owner, person(1)], false)).toBe(false);
  expect(isTeamFirstRun([{ ...owner, active: false }], false)).toBe(false);
  expect(isTeamFirstRun([{ ...owner, role: "MANAGER" }], false)).toBe(false);
  const html = renderWith([owner], { canImport: true });
  const words = text(html);
  // Phone and desktop each draw the card once.
  expect(words.match(/It’s just you so far/g)).toHaveLength(2);
  expect(words.match(/Add the people who work with you to schedule them and see their hours\./g)).toHaveLength(2);
  expect(html.match(/<a class="b-link" href="\/app\/employees\/import">Import a staff list<\/a>/g)).toHaveLength(2);
  // The Owner's own row stays; the search, the location control, the status filters and the tools go.
  expect(words).toContain("Fictional Owner");
  expect(html).not.toContain("Search people");
  expect(html).not.toContain("b-filters");
  expect(html).not.toContain("/app/availability");
  expect(html).not.toContain("/app/account-recovery");
  expect(html).not.toContain("Team tools");
  // Without import the card has its one button and no link.
  const plain = renderWith([owner]);
  expect(plain).not.toContain("/app/employees/import");
  expect(plain).toContain("It’s just you so far");
  // A second person, or a search, brings back the everyday page.
  const two = renderWith([owner, person(1)], { canImport: true });
  expect(two).not.toContain("It’s just you so far");
  expect(two).toContain("/app/availability");
  expect(renderWith([owner], { query: "zz" })).not.toContain("It’s just you so far");
});
it("says the first-run card in Spanish", () => {
  const words = text(renderWith([owner], { canImport: true, lang: "es" }));
  expect(words).toContain("Por ahora solo estás tú");
  expect(words).toContain("Añade a las personas que trabajan contigo para programarlas y ver sus horas.");
  expect(words).toContain("Importar una lista de personal");
});
