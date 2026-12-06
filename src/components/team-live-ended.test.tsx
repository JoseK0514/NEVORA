import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, rs } from "@rstest/core";
import { PortalLangProvider } from "@/lib/i18n/portal-lang";

// Dec 2, 2026 review (W1-E), fictional reads at 6:00 PM Puerto Rico: Carmen worked her shift and it has ended; Diego's shift
// ended with no punches; Lucía worked a morning shift and has another later today; Ivan worked one shift and the other
// ended with no punches; Rosa is off today.
const shift = (employeeId: string, status: string, startAt: string) => ({ employeeId, locationId: "east", status, startAt, late: false });
rs.mock("./manager-today", () => ({ useToday: () => ({ snapshot: { state: "ready", observedAt: "2026-11-22T22:00:00Z", timeZone: "America/Puerto_Rico",
  shifts: [shift("carmen", "done", "2026-11-22T12:00:00Z"), shift("diego", "no_punches", "2026-11-22T13:00:00Z"),
    shift("lucia", "done", "2026-11-22T11:00:00Z"), shift("lucia", "upcoming", "2026-11-22T23:30:00Z"),
    shift("ivan", "done", "2026-11-22T11:00:00Z"), shift("ivan", "no_punches", "2026-11-22T16:00:00Z")] } }) }));
rs.mock("next/navigation", () => ({ useRouter: () => ({ push: rs.fn() }) }));
rs.mock("./clean/use-clock-monitor", () => ({ useClockMonitor: () => ({ monitor: { state: "ready", employees: [] } }) }));

import { TeamLiveProvider } from "./team-live";
import { TeamDeskPeople } from "./team-desk-people";
import { TeamB } from "./owner-b/team-b";
import { STATUS_TEXT } from "@/lib/today/project";
import { TEAM_COPY } from "./team-copy";

const names = ["carmen", "diego", "lucia", "ivan", "rosa"];
const rows = names.map(id => ({ id, name: `Name ${id}`, initials: "NN", detail: "Employee" }));
const people = rows.map(row => ({ id: row.id, name: row.name, detail: row.detail, active: true }));
const desk = (lang: "en" | "es") => renderToStaticMarkup(<PortalLangProvider lang={lang}><TeamLiveProvider><TeamDeskPeople rows={rows} peopleLabel="people" /></TeamLiveProvider></PortalLangProvider>);
const phone = (lang: "en" | "es") => renderToStaticMarkup(<PortalLangProvider lang={lang}><TeamLiveProvider><TeamB people={people} inactive={[]} total={5} query="" filtered={false}
  people_word="People" person_word="person" tools={[]} status="all" lang={lang} /></TeamLiveProvider></PortalLangProvider>);
// Each row's state, in list order: the text of the row's status span.
const states = (html: string) => [...html.matchAll(/<span class="b-status"[^>]*>(.*?)<\/span>/g)].map(match => match[1]);

it("reuses the approved words: Finished and No punches recorded, Turno terminado and Sin ponches registrados", () => {
  expect(TEAM_COPY.en.finished).toBe(STATUS_TEXT.done);
  expect(TEAM_COPY.en.finished).toBe("Finished");
  expect(TEAM_COPY.en.noPunches).toBe(STATUS_TEXT.no_punches);
  expect(TEAM_COPY.en.noPunches).toBe("No punches recorded");
  expect(TEAM_COPY.es.finished).toBe("Turno terminado");
  expect(TEAM_COPY.es.noPunches).toBe("Sin ponches registrados");
});

it("says Finished for a worked shift that has ended and No punches recorded for one that ended with none (English)", () => {
  for (const html of [desk("en"), phone("en")]) {
    // Carmen, Diego, Lucía (another shift later today), Ivan (one worked, one with no punches), Rosa.
    expect(states(html)).toEqual(["Finished", "No punches recorded", "Starts 7:30 PM", "No punches recorded", "Off today"]);
    // Grey words, never an amber chip: the shift is over.
    expect(html).not.toContain("b-chip--amber");
    // Neither is "Off today": the filter still counts only Rosa.
    expect(html).toMatch(/Off today<b>1<\/b>/);
  }
});

it("says Turno terminado and Sin ponches registrados in Spanish", () => {
  for (const html of [desk("es"), phone("es")]) {
    expect(states(html)).toEqual(["Turno terminado", "Sin ponches registrados", "Empieza 7:30 p. m.", "Sin ponches registrados", "Libre hoy"]);
    expect(html).not.toContain("Finished");
    expect(html).not.toContain("No punches recorded");
  }
});
