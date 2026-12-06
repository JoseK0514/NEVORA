import {expect, it} from '@rstest/core';
import {postedShiftsFromSchedule, postedShiftsReturn} from './employee-posted-shifts-navigation';

it('returns a direct posting visit to the selected day while preserving existing offers and exchange links', () => {
  const week = '2026-11-09';
  expect(postedShiftsFromSchedule(week, '2026-11-13')).toBe('/app/exchange/open-shifts?week=2026-11-09&from=schedule&day=2026-11-13');
  expect(postedShiftsReturn({week, from:'schedule', day:'2026-11-13'})).toEqual({href:'/app/schedule?week=2026-11-09&day=2026-11-13', toSchedule:true});
  expect(postedShiftsReturn({week, from:'schedule', day:'2026-11-16'}).href).toBe('/app/schedule?week=2026-11-09');
  expect(postedShiftsReturn({week, from:'schedule', day:'https://elsewhere.invalid/'}).href).toBe('/app/schedule?week=2026-11-09');
  expect(postedShiftsReturn({week})).toEqual({href:'/app/schedule?week=2026-11-09&view=open', toSchedule:false});
  expect(postedShiftsReturn({week:'invalid'})).toEqual({href:'/app/exchange?tab=available', toSchedule:false});
});

it('returns a posting opened through coworker offers to the selected day in that list', () => {
  const week = '2026-11-09';
  expect(postedShiftsReturn({week, day:'2026-11-13'}).href).toBe('/app/schedule?week=2026-11-09&view=open&day=2026-11-13');
  expect(postedShiftsReturn({week, day:'2026-11-23'}).href).toBe('/app/schedule?week=2026-11-09&view=open');
});
