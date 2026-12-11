import {expect, it} from '@rstest/core';
import {
  afterPublish, parseCheck, parseCopy, parseCreate, parseDelete, parseEdit, parsePublish, parseShiftDraft, projectCopy, projectIssues,
  projectPublishPeople, projectReadiness, projectWeek, publishVersion, sameShift, shiftState,
} from './owner-schedule';

const op = '3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c';
const v = 'a'.repeat(64);
const shift = {employeeId: ' luis ', locationId: 'loc-1', date: '2026-12-08', startTime: '07:00', endTime: '15:00', positionId: 'pos-1', notes: '  ', isLead: false};

it('reads the shift editor values as the web form does, and refuses anything else', () => {
  expect(parseShiftDraft(shift)).toEqual({employeeId: 'LUIS', locationId: 'loc-1', date: '2026-12-08', startTime: '07:00', endTime: '15:00', positionId: 'pos-1', notes: null, isLead: false});
  expect(parseShiftDraft({...shift, positionId: null, notes: ' Abrir caja '})).toMatchObject({positionId: null, notes: 'Abrir caja'});
  for (const bad of [{...shift, startTime: '7:00'}, {...shift, endTime: '24:00'}, {...shift, date: '12/08/2026'}, {...shift, isLead: 'no'}, {...shift, extra: 1}, {...shift, employeeId: ''}, null, []]) {
    expect(parseShiftDraft(bad)).toBeNull();
  }
});

it('keeps a new shift inside the week it was added to, with an operationId the app can retry', () => {
  expect(parseCreate({operationId: op.toUpperCase(), shift}, '2026-12-07')?.operationId).toBe(op);
  expect(parseCreate({operationId: op, shift: {...shift, date: '2026-12-14'}}, '2026-12-07')).toBeNull();
  expect(parseCreate({operationId: 'nope', shift}, '2026-12-07')).toBeNull();
  expect(parseCheck({shift, shiftId: 'sh-1'}, '2026-12-07')?.shiftId).toBe('sh-1');
  expect(parseCheck({shift}, '2026-12-07')?.shiftId).toBeNull();
  expect(parseCheck({shift, shiftId: '../x'}, '2026-12-07')).toBeNull();
});

it('needs the version the Owner edited for edits, deletes and publishing', () => {
  expect(parseEdit({expectedVersion: v, shift})?.expectedVersion).toBe(v);
  expect(parseEdit({expectedVersion: 'stale', shift})).toBeNull();
  expect(parseDelete({expectedVersion: v})).toEqual({expectedVersion: v});
  expect(parseDelete({})).toBeNull();
  expect(parsePublish({operationId: op, expectedVersion: v})).toEqual({operationId: op, expectedVersion: v});
  expect(parsePublish({operationId: op})).toBeNull();
  expect(parseCopy({operationId: op})).toEqual({operationId: op});
  expect(parseCopy({operationId: '3f1c2b9a-1d2e-1f5a-8b6c-7d8e9f0a1b2c'})).toBeNull();
});

it('treats a lost edit reply as saved only when the shift already holds the same values', () => {
  const current = {employeeId: 'LUIS', locationId: 'loc-1', date: '2026-12-08', startTime: '07:00:00', endTime: '15:00:00', positionId: 'pos-1', notes: undefined, isDesignatedLead: false};
  expect(sameShift(current, parseShiftDraft(shift)!)).toBe(true);
  expect(sameShift({...current, endTime: '16:00'}, parseShiftDraft(shift)!)).toBe(false);
});

it('lists the validator issues once each, blocking ones first', () => {
  expect(projectIssues([
    {code: 'PROJECTED_OVERTIME_REVIEW', severity: 'warning'}, {code: 'SHIFT_OVERLAP', severity: 'error'}, {code: 'SHIFT_OVERLAP', severity: 'error'},
  ])).toEqual([{code: 'SHIFT_OVERLAP', blocking: true}, {code: 'PROJECTED_OVERTIME_REVIEW', blocking: false}]);
});

it('marks drafts and held changes so the app can draw them differently', () => {
  expect(shiftState('DRAFT', false)).toBe('draft');
  expect(shiftState('PUBLISHED', true)).toBe('changed');
  expect(shiftState('PUBLISHED', false)).toBe('published');
});

it('projects the week with versions, statuses, editor choices and what publishing would include', () => {
  const week = projectWeek({
    schedule: {
      weekStart: '2026-12-07', selectedLocationId: null,
      locations: [{id: 'loc-1', name: 'Calle Loíza', shortName: 'Loíza', active: true}, {id: 'loc-3', name: 'Viejo San Juan', shortName: 'VSJ', active: false}],
      shifts: [
        {id: 'sh-1', scheduleId: 's1', employeeId: 'LUIS', employeeName: 'Luis Ortiz', locationId: 'loc-1', date: '2026-12-08', startTime: '07:00', endTime: '15:00', positionId: 'pos-1', positionName: 'Barista', isDesignatedLead: false, isCalloutApproved: false, scheduleStatus: 'PUBLISHED'},
        {id: 'sh-2', scheduleId: 's1', employeeId: 'PEDRO', employeeName: 'Pedro Santiago', locationId: 'loc-1', date: '2026-12-09', startTime: '09:00', endTime: '13:00', positionName: null, isDesignatedLead: true, isCalloutApproved: false, scheduleStatus: 'PUBLISHED'},
      ],
      roster: [{id: 'LUIS', firstName: 'Luis', lastName: 'Ortiz', role: 'EMPLOYEE', locationIds: ['loc-1'], scheduledMinutesInScope: 480}],
      companyControls: {state: 'available'},
    },
    pending: {changedShiftIds: ['sh-2'], pendingCount: 2, hasPendingChanges: true, truncated: false, changes: [
      {shiftId: 'sh-9', locationId: 'loc-1', employeeId: 'LUIS', employeeName: 'Luis Ortiz', date: '2026-12-10', kind: 'REMOVED', fields: [], editCount: 1, lastEditedAt: null, lastEditedBy: null,
        before: {employeeId: 'LUIS', employeeName: 'Luis Ortiz', locationId: 'loc-1', date: '2026-12-10', startTime: '07:00', endTime: '11:00', positionId: null, positionName: null, isDesignatedLead: false, notes: null}, after: null},
    ]},
    versions: new Map([['sh-1', v], ['sh-2', 'b'.repeat(64)]]),
    statuses: [{locationId: 'loc-1', status: 'PUBLISHED'}],
    editors: [{locationId: 'loc-1', employeeOptions: [{id: 'LUIS', name: 'Luis Ortiz', positionIds: ['pos-1']}], positionOptions: [{id: 'pos-1', name: 'Barista'}]}],
    today: '2026-12-08', timeZone: 'America/Puerto_Rico',
  });
  expect(week.locations).toEqual([{id: 'loc-1', name: 'Calle Loíza', shortName: 'Loíza', status: 'published'}]);
  expect(week.shifts.map(s => [s.id, s.state, s.version.slice(0, 1), s.isLead])).toEqual([['sh-1', 'published', 'a', false], ['sh-2', 'changed', 'b', true]]);
  expect(week.people).toEqual([{id: 'LUIS', name: 'Luis Ortiz', minutes: 480, locationIds: ['loc-1'], positionIds: ['pos-1']}]);
  expect(week.removed).toEqual([{shiftId: 'sh-9', employeeId: 'LUIS', employeeName: 'Luis Ortiz', locationId: 'loc-1', date: '2026-12-10', startTime: '07:00', endTime: '11:00'}]);
  expect(week.publish).toEqual({draftLocations: 0, heldChanges: 2, needed: true});
});

const snap = (id: string, employeeId: string, date: string, startTime = '07:00') => ({sourceShiftId: id, scheduleId: 's1', locationId: 'loc-1', employeeId, date, startTime, endTime: '15:00', isDesignatedLead: false, isCalloutApproved: false});

it('changes the publish version when anything the review showed changes', () => {
  const state = {schedules: [{id: 's1', locationId: 'loc-1', weekStart: '2026-12-07', status: 'DRAFT'}], shifts: [snap('a', 'LUIS', '2026-12-08')], revisions: []};
  const base = publishVersion(state, '2026-12-07');
  expect(publishVersion(structuredClone(state), '2026-12-07')).toBe(base);
  expect(publishVersion({...state, shifts: [snap('a', 'LUIS', '2026-12-08', '08:00')]}, '2026-12-07')).not.toBe(base);
  expect(publishVersion({...state, schedules: [{...state.schedules[0], status: 'PUBLISHED'}]}, '2026-12-07')).not.toBe(base);
  expect(publishVersion({...state, revisions: [{id: 'r1', weekStart: '2026-12-07'}]}, '2026-12-07')).not.toBe(base);
  expect(publishVersion({...state, revisions: [{id: 'r1', weekStart: '2026-11-30'}]}, '2026-12-07')).toBe(base);
  expect(afterPublish(state, '2026-12-07').schedules[0].status).toBe('PUBLISHED');
});

it('says what changes for each person, with a reassigned shift removed for one and added for the other', () => {
  const people = projectPublishPeople([
    {before: null, after: snap('a', 'LUIS', '2026-12-09')},
    {before: snap('b', 'LUIS', '2026-12-08'), after: snap('b', 'LUIS', '2026-12-08', '09:00')},
    {before: snap('c', 'LUIS', '2026-12-10'), after: snap('c', 'PEDRO', '2026-12-10')},
  ], new Map([['LUIS', 'Luis Ortiz'], ['PEDRO', 'Pedro Santiago']]));
  expect(people.map(p => [p.name, p.added.length, p.removed.length, p.changed.length])).toEqual([['Luis Ortiz', 1, 1, 1], ['Pedro Santiago', 1, 0, 0]]);
  expect(people[0].changed[0].after.startTime).toBe('09:00');
});

it('passes the readiness warnings through only when the web would ask for a review', () => {
  const r = {coverageGaps: 2, missingLeadBlocks: 0, underTargetCount: 1, overTargetCount: 0, positionNeedsSetup: false, staffingNeedsSetup: false, hasWarnings: true};
  expect(projectReadiness('loc-1', r)).toEqual([{locationId: 'loc-1', coverageGaps: 2, missingLeads: 0, underTarget: 1, overTarget: 0, needsSetup: false}]);
  expect(projectReadiness('loc-1', {...r, hasWarnings: false})).toEqual([]);
});

it('sums a copy into shifts, hours and people, and lists what cannot copy and why', () => {
  const row = (employeeName: string, status: 'COMMITTED' | 'SKIPPED', reason: string | null, warnings: string[] = []) =>
    ({employeeName, status, reason, warnings: warnings.map(code => ({code})), locationId: 'loc-1', locationName: 'Loíza', date: '2026-12-08', startTime: '07:00', endTime: '15:00'});
  const copy = projectCopy([row('Luis Ortiz', 'COMMITTED', null), row('Luis Ortiz', 'COMMITTED', null, ['PROJECTED_OVERTIME_REVIEW']), row('Pedro Santiago', 'COMMITTED', null),
    row('Ana Rivera', 'SKIPPED', 'APPROVED_TIME_OFF'), row('Pedro Santiago', 'SKIPPED', 'ALREADY_SCHEDULED')]);
  expect([copy.shifts, copy.minutes, copy.people, copy.already]).toEqual([3, 1440, 2, 1]);
  expect(copy.skipped.map(s => [s.employeeName, s.reason])).toEqual([['Ana Rivera', 'APPROVED_TIME_OFF']]);
  expect(copy.warnings.map(w => w.codes)).toEqual([['PROJECTED_OVERTIME_REVIEW']]);
});
