import {expect, it} from '@rstest/core';
import {projectOwnerToday, projectShiftChanges, projectTimeFixes, projectTimeOff} from './owner';

const shift = {date: '2026-12-07', startTime: '09:00', endTime: '17:00', locationName: 'San Juan', positionName: 'Barista', weekStart: '2026-12-07', id: 's', scheduleId: 'w', employeeId: 'e', locationId: 'l'};

it('shows only shift changes still waiting, with the web eligibility for their revision', () => {
  const exchanges = [
    {id: 'x1', kind: 'SWAP', status: 'MANAGER_PENDING', requestRevision: 2, requestedByName: 'Ana', targetEmployeeName: 'Luis', sourceShift: shift, targetShift: {...shift, date: '2026-12-08'}, createdAt: 't'},
    {id: 'x2', kind: 'COVERAGE', status: 'APPROVED', requestRevision: 3, requestedByName: 'Ana', sourceShift: shift, createdAt: 't'},
    {id: 'x3', kind: 'COVERAGE', status: 'MANAGER_PENDING', requestedByName: 'Ana', sourceShift: shift, createdAt: 't'},
  ] as never[];
  const callouts = [{id: 'c1', status: 'PENDING', requestRevision: 1, employeeName: 'Rosa', date: '2026-12-07', startTime: '09:00', endTime: '13:00', locationName: 'Ponce', reasonCode: 'ILLNESS', reasonNote: 'Fever', createdAt: 't'}] as never[];
  const items = projectShiftChanges(exchanges, callouts, new Map([['x1', {allowed: true}], ['c1', {allowed: false, notice: 'Publish the week first.'}]]));
  expect(items.map(i => [i.id, i.kind, i.revision, i.canApprove, i.notice])).toEqual([
    ['x1', 'swap', 2, true, null], ['c1', 'cantWork', 1, false, 'Publish the week first.'],
  ]);
  expect(items[0].otherShift?.date).toBe('2026-12-08');
  expect(items[1]).toMatchObject({reasonCode: 'ILLNESS', note: 'Fever', otherName: null});
});

it('lists pending time off and time fixes, and never offers a decision on a fix about the Owner', () => {
  expect(projectTimeOff([{id: 't1', status: 'PENDING', employeeName: 'Ana', startDate: '2026-12-10', endDate: '2026-12-11', createdAt: 't', ptoMinutes: 960}, {id: 't2', status: 'APPROVED'}] as never[]))
    .toEqual([{id: 't1', employeeName: 'Ana', startDate: '2026-12-10', endDate: '2026-12-11', startTime: null, endTime: null, reason: null, ptoMinutes: 960, ptoPolicyLabel: null, createdAt: 't'}]);
  const fixes = projectTimeFixes([
    {id: 'f1', status: 'PENDING', revision: 1, isSelf: false, baseChanged: false},
    {id: 'f2', status: 'PENDING', revision: 1, isSelf: true, baseChanged: false},
    {id: 'f3', status: 'APPROVED', revision: 2, isSelf: false, baseChanged: false},
    {id: 'f4', status: 'PENDING', revision: 1, isSelf: false, baseChanged: true},
    {id: 'f5', status: 'PENDING', revision: 1, isSelf: true, baseChanged: true},
  ] as never[]);
  // A changed time blocks approval only; the Owner's own fix is never theirs to decide either way.
  expect(fixes.map(f => [f.id, f.canDecide, f.canDecline])).toEqual([['f1', true, true], ['f2', false, false], ['f4', false, true], ['f5', false, false]]);
});

it('keeps Today to who is working and who missed a clock-in, without punch details', () => {
  const s = {id: 'a', employeeId: 'e', employeeName: 'Ana', locationId: 'l', locationName: 'San Juan', positionName: null, startAt: 'x', endAt: 'y', status: 'clocked_in', firstClockInAt: 'x', late: false};
  const today = projectOwnerToday({state: 'ready', observedAt: 'o', validForMs: 1, timeZone: 'America/Puerto_Rico', today: '2026-12-05', counts: {scheduled: 2, clockedIn: 1, late: 0, notClockedIn: 1}, shifts: [s], missed: [{...s, id: 'b', status: 'not_clocked_in', firstClockInAt: null}]} as never);
  expect(today.counts.notClockedIn).toBe(1);
  expect(today.shifts[0]).toEqual({id: 'a', employeeId: 'e', employeeName: 'Ana', locationName: 'San Juan', positionName: null, startAt: 'x', endAt: 'y', status: 'clocked_in', firstClockInAt: 'x', late: false, lateMinutes: null});
  expect(today.missed[0].status).toBe('not_clocked_in');
});

it('sends instants as ISO 8601, including the Postgres text some reads carry', () => {
  const s = {id: 'a', employeeId: 'e', employeeName: 'Ana', locationName: 'San Juan', startAt: '2026-12-05T13:00:00+00:00', endAt: '2026-12-05T21:00:00+00:00', status: 'clocked_in', firstClockInAt: '2026-12-05 11:55:47.354+00', late: false, lateMinutes: 0};
  const today = projectOwnerToday({state: 'ready', observedAt: '2026-12-05T14:05:05.571Z', validForMs: 1, timeZone: 'America/Puerto_Rico', today: '2026-12-05', counts: {scheduled: 1, clockedIn: 1, late: 0, notClockedIn: 0}, shifts: [s], missed: []} as never);
  expect(today.shifts[0]).toMatchObject({startAt: '2026-12-05T13:00:00.000Z', endAt: '2026-12-05T21:00:00.000Z', firstClockInAt: '2026-12-05T11:55:47.354Z'});
  const waiting = {...s, status: 'not_clocked_in' as const, firstClockInAt: null, lateMinutes: null, locationId: 'loc'};
  const late = projectOwnerToday({...today, validForMs: 1, shifts: [waiting], missed: [waiting]} as never);
  expect(late.shifts[0]).toMatchObject({minutesSinceStart: 65, lateMinutes: null});
  expect(late.missed[0]).toMatchObject({minutesSinceStart: 65, lateMinutes: null});
  const [fix] = projectTimeFixes([{id: 'f', status: 'PENDING', revision: 1, isSelf: false, baseChanged: false, originalStartAt: null, originalEndAt: '2026-12-04 21:00:00+00', proposedStartAt: '2026-12-04 13:00:00+00', proposedEndAt: '2026-12-04T21:30:00Z'}] as never[]);
  expect(fix).toMatchObject({originalStartAt: null, originalEndAt: '2026-12-04T21:00:00.000Z', proposedStartAt: '2026-12-04T13:00:00.000Z', proposedEndAt: '2026-12-04T21:30:00.000Z'});
});
