import { expect, it } from "@rstest/core";
import { rosterHref, rosterReturnHref, withRosterReturn } from "./roster-return";

it("round-trips a location and day without letting a location alter the destination", () => {
  const original = rosterHref("2030-10-07", "West & East", "2030-10-09");
  expect(rosterReturnHref(original)).toBe(original);
  const edit = new URL(withRosterReturn("/app/schedule/edit?shiftId=s#details", original), "https://test.invalid");
  expect(edit.searchParams.get("rosterReturn")).toBe(original);
  expect(edit.searchParams.get("shiftId")).toBe("s");
  expect(edit.hash).toBe("#details");
});

it.each([
  "/app/schedule?week=2030-10-07&day=2030-10-14",
  "/app/schedule?week=2030-10-08",
  "/app/schedule?week=2030-10-07&week=2030-10-14",
  "/app/schedule?week=2030-10-07&action=publish",
  "https://test.invalid/app/schedule?week=2030-10-07",
  "/app/payroll?week=2030-10-07",
])("rejects an invalid or unrelated return destination %s", candidate => {
  expect(rosterReturnHref(candidate)).toBeUndefined();
});

it("preserves the By person view through a nested return", () => {
  const href = "/app/schedule?week=2030-10-07&location=west&day=2030-10-09&by=person";
  expect(rosterReturnHref(href)).toBe(href);
  expect(rosterReturnHref(href.replace("by=person", "by=unexpected"))).toBeUndefined();
});
