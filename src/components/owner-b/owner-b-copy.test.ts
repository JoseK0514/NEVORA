import { expect, it } from "@rstest/core";
import { OWNER_B_COPY } from "./owner-b-copy";

function copyEntries(value: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(value).flatMap(([key, entry]) => {
    const path = prefix + key;
    if (entry && typeof entry === "object" && !(entry instanceof RegExp)) {
      return copyEntries(entry as Record<string, unknown>, path + ".");
    }
    return [`${path}:${typeof entry === "function" ? entry.length : typeof entry}`];
  });
}

it("provides the same keys and formatter arguments in both languages", () => {
  expect(copyEntries(OWNER_B_COPY.es).sort()).toEqual(copyEntries(OWNER_B_COPY.en).sort());
});

it("names every Home shortcut by what it does, starting with a verb, in both languages (Dec 2 UX review, finding 7)", () => {
  expect(OWNER_B_COPY.en.home.shortcut).toEqual({ shift: "Add shift", employee: "Add employee", update: "Send update", timeOff: "Review time off" });
  expect(OWNER_B_COPY.es.home.shortcut).toEqual({ shift: "Añadir turno", employee: "Añadir empleado", update: "Enviar aviso", timeOff: "Revisar días libres" });
});

it("says the band's figure out of the people on shift now, and the foot of a cut Things to do card", () => {
  expect(OWNER_B_COPY.en.home.ofOnShiftNow(3)).toBe("of 3 on shift now");
  expect(OWNER_B_COPY.es.home.ofOnShiftNow(3)).toBe("de 3 con turno ahora");
  expect([OWNER_B_COPY.en.home.seeMoreToDo(3), OWNER_B_COPY.en.home.seeMoreToDoAria(3)]).toEqual(["See 3 more", "See 3 more things to do"]);
  expect([OWNER_B_COPY.es.home.seeMoreToDo(3), OWNER_B_COPY.es.home.seeMoreToDoAria(3)]).toEqual(["Ver 3 más", "Ver 3 más en Pendientes"]);
});

it("keeps the compact Spanish Home and Pendientes action in its accessible name", () => {
  const shift = "5:30 p. m. – 12:00 a. m.";
  for (const { findCover, findCoverFor } of [OWNER_B_COPY.es.home, OWNER_B_COPY.es.inbox]) {
    expect(findCover).toBe("Cubrir");
    expect(findCoverFor(shift)).toBe(`${findCover} turno: ${shift}`);
  }
});

it("keeps Home coverage actions short and preserves the shift count", () => {
  expect(OWNER_B_COPY.en.home.openShiftCount(3)).toMatch(/3\sopen shifts/);
  expect(OWNER_B_COPY.es.home.openShiftCount(3)).toMatch(/3\sturnos disponibles/);
  expect([OWNER_B_COPY.es.home.coverOne, OWNER_B_COPY.es.home.chooseShift]).toEqual(["Cubrir turno", "Elige un turno para cubrir"]);
  expect([OWNER_B_COPY.en.home.coverOne, OWNER_B_COPY.en.home.chooseShift]).toEqual(["Cover an open shift", "Choose a shift to cover"]);
});

it("uses Jose’s short wording only for the Spanish attendance figure on Home", () => {
  expect(OWNER_B_COPY.es.home.notClockedInShort).toBe("Sin ponchar");
  expect(OWNER_B_COPY.en.home.notClockedInShort).toBe("Not clocked in");
});

it("keeps both Spanish labels for the open-shift count on Home", () => {
  expect(OWNER_B_COPY.es.home.openShiftsShort).toBe("Sin cubrir");
  expect(OWNER_B_COPY.es.home.openShifts).toBe("Turnos disponibles");
});



it("keeps the compact review actions and the complete link names for Manager Home", () => {
  const { home } = OWNER_B_COPY.es;
  expect([home.reviewTimecardsShort, home.reviewTimecards]).toEqual(["Revisar", "Revisar tarjetas de tiempo"]);
  expect([home.seeWeekHoursShort, home.seeWeekHours]).toEqual(["Ver horas", "Ver las horas de la semana"]);
  expect(OWNER_B_COPY.en.home.reviewTimecardsShort).toBe(OWNER_B_COPY.en.home.reviewTimecards);
  expect(OWNER_B_COPY.en.home.seeWeekHoursShort).toBe(OWNER_B_COPY.en.home.seeWeekHours);
});

it("describes the listed employee’s active shift on management Home", () => {
  expect(OWNER_B_COPY.es.home.stillClockedInSince("9:02 a. m.")).toBe("Turno activo desde las 9:02 a. m.");
  expect(OWNER_B_COPY.en.home.stillClockedInSince("9:02 AM")).toBe("Still clocked in since 9:02 AM");
});

it.each([
  ["1:00 a. m.", "la"],
  ["1:05\u00a0p.\u00a0m.", "la"],
  ["11:05 p. m.", "las"],
  ["12:00 a. m.", "las"],
])("uses the Spanish article for the clock-in hour in %s", (time, article) => {
  expect(OWNER_B_COPY.es.home.stillClockedInSince(time)).toBe(`Turno activo desde ${article} ${time}`);
  expect(OWNER_B_COPY.es.home.inSince(time)).toBe(`En turno desde ${article} ${time}`);
});
