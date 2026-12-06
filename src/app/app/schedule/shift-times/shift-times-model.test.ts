import { describe, expect, it } from "@rstest/core";
import { daysText, groupShiftTimes, partOfShift, timeChoices } from "./shift-times-model";

const names = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 0: "Sun" };

describe("shift times model", () => {
  it("groups per-day windows into shift times per location, Monday first, using the location default for blank people", () => {
    const windows = [
      ...[0, 1, 2, 3, 4, 5, 6].map(day => ({ locationId: "a", dayOfWeek: day, startTime: "14:30", endTime: "20:00", minimumStaff: 2 })),
      ...[1, 2, 3, 4, 5].map(day => ({ locationId: "a", dayOfWeek: day, startTime: "06:00", endTime: "14:30", minimumStaff: null })),
      { locationId: "b", dayOfWeek: 6, startTime: "07:00", endTime: "15:00", minimumStaff: 1 },
      { locationId: "b", dayOfWeek: 0, startTime: "07:00", endTime: "15:00", minimumStaff: 2 },
    ];
    const groups = groupShiftTimes(windows, new Map([["a", 3]]));
    expect(groups.get("a")).toEqual([
      { locationId: "a", startTime: "06:00", endTime: "14:30", people: 3, mixedPeople: false, days: [1, 2, 3, 4, 5] },
      { locationId: "a", startTime: "14:30", endTime: "20:00", people: 2, mixedPeople: false, days: [1, 2, 3, 4, 5, 6, 0] },
    ]);
    expect(groups.get("b")).toEqual([{ locationId: "b", startTime: "07:00", endTime: "15:00", people: 2, mixedPeople: true, days: [6, 0] }]);
  });

  it("writes days as ranges of three or more", () => {
    expect(daysText([0, 1, 2, 3, 4, 5, 6], names)).toBe("Mon–Sun");
    expect(daysText([1, 2, 3, 4, 5], names)).toBe("Mon–Fri");
    expect(daysText([1, 2, 3, 5, 0], names)).toBe("Mon–Wed, Fri, Sun");
    expect(daysText([6, 0], names)).toBe("Sat, Sun");
  });

  it("names a shift by when it starts and offers quarter hours, with midnight as an end", () => {
    expect([partOfShift("06:00"), partOfShift("14:30"), partOfShift("17:00")]).toEqual(["morning", "afternoon", "evening"]);
    expect(timeChoices()[0]).toBe("00:00");
    expect(timeChoices().at(-1)).toBe("23:45");
    expect(timeChoices(true).at(-1)).toBe("24:00");
    expect(timeChoices(true)).not.toContain("00:00");
  });
});
