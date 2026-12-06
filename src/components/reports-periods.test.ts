import { expect, it } from '@rstest/core';
import { presetPeriods, wholeWeek, persistReportPeriod } from "./reports";

it("offers this week so far first, then last week and the last 30 days (MK5, PD4)", () => {
  expect(presetPeriods("2026-10-20")).toEqual({
    now: { startDate: "2026-10-19", endDate: "2026-10-20" },
    week: { startDate: "2026-10-12", endDate: "2026-10-18" },
    month: { startDate: "2026-09-21", endDate: "2026-10-20" },
  });
  // On a Monday, this week so far is that one day; on a Sunday it is the whole week.
  expect(presetPeriods("2026-10-19")?.now).toEqual({ startDate: "2026-10-19", endDate: "2026-10-19" });
  expect(presetPeriods("2026-10-25")?.now).toEqual({ startDate: "2026-10-19", endDate: "2026-10-25" });
  expect(presetPeriods(undefined)).toBeNull();
});

 it('pads only This week so far and keeps a custom Monday/Tuesday range at two columns',()=>{
  const days=[{date:'2026-11-23',minutes:60},{date:'2026-11-24',minutes:60}];
  const period={startDate:days[0].date,endDate:days[1].date};
  expect(wholeWeek(days,period,false)).toHaveLength(2);
  expect(wholeWeek(days,period,true)).toHaveLength(7);
 });
 it('stores applied dates in the address while preserving unrelated navigation state',()=>{
  const replacements:unknown[][]=[];
  const browser={location:{href:'https://example.test/app/reports?extra=keep#details'},history:{state:{key:'keep'},replaceState:(...args:unknown[])=>replacements.push(args)}};
  persistReportPeriod({startDate:'2026-11-23',endDate:'2026-11-24'},browser);
  expect(String(replacements[0][2])).toBe('https://example.test/app/reports?extra=keep&start=2026-11-23&end=2026-11-24#details');
  expect(replacements[0][0]).toEqual({key:'keep'});
 });
