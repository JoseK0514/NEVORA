import { describe, expect, it } from '@rstest/core';
import { parseWeeklyShiftPlan, previewWeeklyShiftPlan, savedShiftRows, type ShiftPlanRow } from './weekly-shift-plan';

const weekStart = '2026-11-30';
const row = (days: number[], startTime: string, endTime: string, people = 1, positionId: string | null = null): ShiftPlanRow =>
  ({ days, startTime, endTime, people, positionId });
const weekday = [1, 2, 3, 4, 5];
const weekend = [6, 0];
const base = [row(weekday, '08:00', '14:00'), row(weekday, '14:00', '20:00'), row(weekend, '09:00', '13:00'), row(weekend, '13:00', '17:00')];

describe('dated shift plans', () => {
  it('previews 14 openings for each location and lets one site change Saturday independently', () => {
    const west = [...base.slice(0, 2), row([6], '10:00', '14:00'), row([0], '09:00', '13:00'), base[3]];
    const mainPreview = previewWeeklyShiftPlan(weekStart, base, []);
    const westPreview = previewWeeklyShiftPlan(weekStart, west, []);
    expect(mainPreview.open + westPreview.open).toBe(28);
    expect(mainPreview.days.find(day => day.date === '2026-12-05')?.slots[0].startTime).toBe('09:00');
    expect(westPreview.days.find(day => day.date === '2026-12-05')?.slots[0].startTime).toBe('10:00');
  });

  it('uses exact weekday staffing when starting from saved hours', () => {
    expect(savedShiftRows([
      { dayOfWeek: 1, startTime: '08:00', endTime: '16:00', people: 2 },
      { dayOfWeek: 2, startTime: '08:00', endTime: '16:00', people: 3 },
      { dayOfWeek: 3, startTime: '08:00', endTime: '16:00', people: 2 },
    ])).toEqual([row([1, 3], '08:00', '16:00', 2), row([2], '08:00', '16:00', 3)]);
  });

  it('counts a matching person once, respects position, and separates an unmatched assignment', () => {
    const preview = previewWeeklyShiftPlan(weekStart, [row([1], '08:00', '12:00'), row([1], '08:00', '12:00', 1, 'cashier')], [
      { date: weekStart, startTime: '08:00', endTime: '12:00', employeeId: 'one', positionId: 'cashier' },
      { date: weekStart, startTime: '08:00', endTime: '12:00', employeeId: 'one', positionId: null },
      { date: weekStart, startTime: '09:00', endTime: '11:00', employeeId: 'two', positionId: null },
    ]);
    expect(preview).toMatchObject({ open: 1, assigned: 1, otherShifts: 1 });
    expect(preview.days[0].slots.find(slot => slot.positionId === 'cashier')?.assigned).toBe(1);
  });

  it('supports overnight shifts and rejects duplicate days, locations, times and targets', () => {
    const target = { locationId: 'loc-1', expectedRevision: 0, rows: [row([6], '22:00', '06:00')] };
    const plan = { weekStart, locations: [target] };
    expect(parseWeeklyShiftPlan(plan)?.locations[0].rows).toEqual(target.rows);
    for (const raw of [
      { ...plan, weekStart: '2026-12-01' }, { ...plan, locations: [target, target] },
      ...[[row([6, 6], '08:00', '12:00')], [row([6], '24:00', '06:00')], [row([6], '08:00', '08:00')],
        [row([6], '08:00', '12:00', 101)], [row([6, 0], '22:00', '06:00'), row([6], '22:00', '06:00')]]
        .map(rows => ({ ...plan, locations: [{ ...target, rows }] })),
    ]) expect(parseWeeklyShiftPlan(raw)).toBeNull();
  });
});
