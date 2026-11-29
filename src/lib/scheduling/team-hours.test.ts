import { describe, expect, it } from "@rstest/core";
import { hoursReturnHref, teamHourRows, teamHoursHref } from "./team-hours";

const week = "2026-11-23";
describe("Team week review", () => {
  it("includes only the part of an overnight assignment in this week, even without a target", () => {
    const person = { employeeId: "A", employeeName: "Ana" };
    const shift = { id: "1", employeeId: "A", locationId: "L", date: "2026-11-22", startTime: "22:00", endTime: "02:00" };
    const rows = teamHourRows(week, [person, { employeeId: "B", employeeName: "Bea", targetWeeklyHours: 8 }], [
      shift, { ...shift, id: "2", date: "2026-11-29" }, { ...shift, id: "3", isCalloutApproved: true },
      { ...shift, id: "4", endTime: "00:00" },
    ]);
    expect(rows[0]).toMatchObject({ scheduledHours: 4, status: "TARGET_MISSING" });
    expect(rows[0].shifts.map(row => row.id)).toEqual(["1", "2"]);
    expect(rows[1]).toMatchObject({ scheduledHours: 0, status: "UNDER", shifts: [] });
  });
  it("only accepts the exact internal employee and week return destination", () => {
    const href = teamHoursHref(week, "QA + 1");
    expect(hoursReturnHref(href)).toBe(href);
    const profile = teamHoursHref(week, "QA + 1", "profile");
    expect(profile).toBe(href + "&from=profile");
    expect(hoursReturnHref(profile)).toBe(profile);
    expect(hoursReturnHref(href + "&from=other")).toBeUndefined();
    for (const value of [null, "/app", "https://example.com" + href, href + "&next=other", href.replace("11-23", "11-24"), teamHoursHref(week)]) {
      expect(hoursReturnHref(value)).toBeUndefined();
    }
  });
});
