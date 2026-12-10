import { expect, it } from '@rstest/core';
import { alreadySaved, EMPTY_VERSION, parseShiftTimeSave, projectShiftTimes } from './owner-shift-times';

const op = 'F1E2D3C4-B5A6-4789-8ABC-DEF012345678';
const version = '0123456789abcdef0123456789abcdef';
const add = { operationId: op, expectedVersion: version, previous: null, startTime: '06:00', endTime: '14:30', people: 2, days: [0, 1, 2] };

it('reads a save exactly: quarter hours, no overnight, people 1 to 100, days Monday first', () => {
  expect(parseShiftTimeSave(add)).toEqual({ ...add, operationId: op.toLowerCase(), days: [1, 2, 0] });
  expect(parseShiftTimeSave({ ...add, endTime: '24:00' })?.endTime).toBe('24:00');
  expect(parseShiftTimeSave({ ...add, startTime: '24:00' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, startTime: '06:10' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, startTime: '22:00', endTime: '06:00' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, startTime: '14:30', endTime: '14:30' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, people: 0 })).toBeNull();
  expect(parseShiftTimeSave({ ...add, people: 101 })).toBeNull();
  expect(parseShiftTimeSave({ ...add, people: 1.5 })).toBeNull();
  expect(parseShiftTimeSave({ ...add, days: [7] })).toBeNull();
  expect(parseShiftTimeSave({ ...add, days: [1, 1] })).toBeNull();
  expect(parseShiftTimeSave({ ...add, days: [] })).toBeNull();
  expect(parseShiftTimeSave({ ...add, operationId: 'nope' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, expectedVersion: 'stale' })).toBeNull();
  expect(parseShiftTimeSave({ ...add, extra: true })).toBeNull();
  const { expectedVersion: _, ...unversioned } = add;
  expect(parseShiftTimeSave(unversioned)).toBeNull();
});

it('removes a shift time with its previous hours and no days', () => {
  const remove = { ...add, previous: { startTime: '06:00', endTime: '14:30' }, days: [] };
  expect(parseShiftTimeSave(remove)).toMatchObject({ previous: { startTime: '06:00', endTime: '14:30' }, days: [] });
  expect(parseShiftTimeSave({ ...remove, previous: { startTime: '06:00' } })).toBeNull();
  expect(parseShiftTimeSave({ ...remove, previous: { startTime: '15:00', endTime: '14:00' } })).toBeNull();
});

it('groups each active location\'s rows into shift times, with the default people and its version', () => {
  const view = projectShiftTimes(
    [{ id: 'loc-2', name: 'Plaza', active: true }, { id: 'loc-1', name: 'Loíza', active: true }, { id: 'loc-3', name: 'Old', active: false }],
    [
      { locationId: 'loc-1', dayOfWeek: 1, startTime: '14:00', endTime: '22:00', minimumStaff: 3 },
      { locationId: 'loc-1', dayOfWeek: 2, startTime: '14:00', endTime: '22:00', minimumStaff: 3 },
      { locationId: 'loc-1', dayOfWeek: 0, startTime: '06:00', endTime: '14:00', minimumStaff: null },
      { locationId: 'loc-1', dayOfWeek: 6, startTime: '06:00', endTime: '14:00', minimumStaff: 4 },
    ],
    [{ locationId: 'loc-1', minimumStaffPerShift: 2 }, { locationId: 'loc-2', minimumStaffPerShift: null }],
    new Map([['loc-1', version]]),
  );
  expect(view.map(l => l.id)).toEqual(['loc-2', 'loc-1']);
  expect(view[0]).toEqual({ id: 'loc-2', name: 'Plaza', defaultPeople: null, version: EMPTY_VERSION, shiftTimes: [] });
  expect(view[1].defaultPeople).toBe(2);
  expect(view[1].version).toBe(version);
  expect(view[1].shiftTimes).toEqual([
    { startTime: '06:00', endTime: '14:00', people: 4, mixedPeople: true, days: [6, 0] },
    { startTime: '14:00', endTime: '22:00', people: 3, mixedPeople: false, days: [1, 2] },
  ]);
});

it('treats a refused version as done only when the location already shows the save', () => {
  const save = parseShiftTimeSave({ ...add, previous: { startTime: '07:00', endTime: '15:00' } })!;
  const landed = [{ startTime: '06:00', endTime: '14:30', people: 2, mixedPeople: false, days: [1, 2, 0] }];
  expect(alreadySaved(landed, save)).toBe(true);
  expect(alreadySaved([...landed, { startTime: '07:00', endTime: '15:00', people: 2, mixedPeople: false, days: [3] }], save)).toBe(false);
  expect(alreadySaved([{ ...landed[0], people: 3 }], save)).toBe(false);
  expect(alreadySaved([{ ...landed[0], days: [1, 2] }], save)).toBe(false);
  const remove = parseShiftTimeSave({ ...add, previous: { startTime: '06:00', endTime: '14:30' }, days: [] })!;
  expect(alreadySaved([], remove)).toBe(true);
  expect(alreadySaved(landed, remove)).toBe(false);
});
