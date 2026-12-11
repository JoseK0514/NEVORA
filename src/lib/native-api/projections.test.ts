import {expect, it} from '@rstest/core';
import {isoInstant, projectChanges, projectHome, projectProfile, projectSchedule, wallTime} from './projections';

const assignment = {shiftId: 's1', assignmentEpisodeId: 'ep', termsRevision: 3, weekStart: '2026-12-07', date: '2026-12-08',
  startAt: '2026-12-08T13:00:00.000Z', endAt: '2026-12-08T21:30:00.000Z', locationId: 'loc-1', locationLabel: 'Main Office',
  locationAddress: null, positionLabel: 'Barista', designatedLead: false, publicationRevisionId: 'rev-secret'};

it('normalizes database and Date instants to ISO 8601', () => {
  expect(isoInstant('2026-12-05 02:03:24.199+00')).toBe('2026-12-05T02:03:24.199Z');
  expect(isoInstant('2026-12-05 02:03:24.363318+00')).toBe('2026-12-05T02:03:24.363Z');
  expect(isoInstant('2026-12-05T02:45:14.994083+00:00')).toBe('2026-12-05T02:45:14.994Z');
  expect(isoInstant('2026-12-05 08:00:00-04')).toBe('2026-12-05T12:00:00.000Z');
  expect(isoInstant(new Date('2026-12-05T12:00:00Z'))).toBe('2026-12-05T12:00:00.000Z');
  expect(isoInstant(null)).toBeNull();
  expect(() => isoInstant('not a time')).toThrow('native_api_unreadable_instant');
  expect(wallTime('2026-12-05 12:00:00+00', 'America/Puerto_Rico')).toBe('08:00');
});

it('converts shift instants to the company wall clock', () => {
  expect(wallTime('2026-12-08T13:00:00.000Z', 'America/Puerto_Rico')).toBe('09:00');
  expect(wallTime('2026-12-08T03:30:00.000Z', 'America/Puerto_Rico')).toBe('23:30');
});

it('projects Home without authorities, revisions or Company Updates', () => {
  const home = projectHome({state: 'ready', allSet: false, snapshot: {observedAt: '2026-12-08T12:00:00Z', authority: 'secret-authority', timeZone: 'America/Puerto_Rico', validForMs: 30000,
    sources: {} as never, publicationState: 'complete', currentShift: null, nextShift: assignment, unpublishedLocations: undefined,
    attention: [
      {ref: {kind: 'TIME_OFF', id: 'r1', version: 'v'}, label: 'Time off approved', href: '/app/requests/r1', required: false, actionable: false, deadlineAt: null, changedAt: '2026-12-07T10:00:00Z'},
      {ref: {kind: 'COMMUNICATION', id: 'u1', version: 'v'}, label: 'Update', href: '/app/updates/u1', required: true, actionable: true, deadlineAt: null, changedAt: '2026-12-07T10:00:00Z'},
    ]}});
  expect(JSON.stringify(home)).not.toMatch(/secret|rev-secret|\/app\//);
  if (home.state === 'unavailable') throw Error('expected ready');
  expect(home.nextShift).toMatchObject({id: 's1', startTime: '09:00', endTime: '17:30', locationName: 'Main Office', positionName: 'Barista'});
  expect(home.attention).toEqual([{kind: 'time_off', id: 'r1', label: 'Time off approved', required: false, actionable: false, deadlineAt: null, changedAt: '2026-12-07T10:00:00.000Z'}]);
  expect(projectHome({state: 'unavailable', reason: 'x'})).toEqual({state: 'unavailable'});
});

it('names the places a schedule alert is about, and only for schedule alerts', () => {
  const at = {deadlineAt: null, changedAt: '2026-12-07T10:00:00Z', required: true, actionable: true};
  const home = projectHome({state: 'ready', allSet: false, snapshot: {observedAt: '2026-12-08T12:00:00Z', authority: 'a', timeZone: 'America/Puerto_Rico', validForMs: 30000,
    sources: {} as never, publicationState: 'complete', currentShift: null, nextShift: null,
    attention: [
      {ref: {kind: 'SCHEDULE', id: '2026-12-07', version: 'v'}, label: 'Schedule updated — review required', href: '/app/schedule', locations: ['Loíza', 'Plaza'], ...at},
      {ref: {kind: 'SCHEDULE', id: '2026-12-14', version: 'v'}, label: 'Review schedule', href: '/app/schedule', locations: [], ...at},
      {ref: {kind: 'TIME_OFF', id: 'r1', version: 'v'}, label: 'Time off approved', href: '/app/requests/r1', locations: ['Loíza'], ...at},
    ]}});
  if (home.state === 'unavailable') throw Error('expected ready');
  expect(home.attention.map(a => a.locations)).toEqual([['Loíza', 'Plaza'], undefined, undefined]);
});

it('projects the published week in time order and keeps approved can\'t-work shifts flagged', () => {
  const row = (id: string, date: string, start: string, callout = false) => ({id, scheduleId: 'sch', employeeId: 'E', employeeName: '', locationId: 'loc-1', date, startTime: start + ':00', endTime: '17:00:00',
    positionId: 'p', positionName: 'Barista', isDesignatedLead: false, isCalloutApproved: callout, scheduleStatus: 'PUBLISHED'});
  const week = projectSchedule({state: 'published', shifts: [row('b', '2026-12-09', '08:00', true), row('a', '2026-12-08', '09:00')] as never, locations: [{id: 'loc-1', shortName: 'Main'}],
    unpublishedLocationIds: ['loc-1'], displayedRevisionId: 'rev', acknowledgement: {acknowledged: false, needsAcknowledgement: true}, intent: {secret: 1} as never, readIntent: null, read: false, publicationChanges: [{}, {}] as never},
    '2026-12-07', '2026-12-07', 'America/Puerto_Rico');
  expect(week.shifts.map(s => [s.id, s.startTime, s.calloutApproved])).toEqual([['a', '09:00', false], ['b', '08:00', true]]);
  expect(week).toMatchObject({unpublishedLocations: ['Main'], acknowledgement: {acknowledged: false, needed: true}, changedShiftCount: 2, revision: 'rev', changes: [], removed: []});
  expect(JSON.stringify(week)).not.toContain('secret');
});

it('marks the shown shifts that were added or changed, and lists the ones taken away', () => {
  const snap = (id: string | undefined, date: string, start: string, location = 'loc-1') => ({sourceShiftId: id, locationId: location, employeeId: 'E', date, startTime: start + ':00', endTime: '17:00:00', positionName: 'Barista', notes: 'private note'});
  const names = new Map([['loc-1', 'Loíza'], ['loc-2', 'Plaza']]);
  const result = projectChanges([
    {type: 'TIME_CHANGED', before: snap('a', '2026-12-08', '08:00'), after: snap('a', '2026-12-08', '09:00')},
    {type: 'LOCATION_CHANGED', before: snap('a', '2026-12-08', '08:00', 'loc-2'), after: snap('a', '2026-12-08', '09:00')},
    {type: 'ADDED', after: snap('b', '2026-12-10', '12:00')},
    {type: 'REMOVED', before: snap('gone', '2026-12-11', '10:00', 'loc-2')},
    {type: 'ADDED', after: snap('not-shown', '2026-12-12', '10:00')},
    {type: 'TIME_CHANGED'},
  ], new Set(['a', 'b']), names);
  expect(result).toEqual({
    changes: [
      {shiftId: 'a', kind: 'changed', before: {date: '2026-12-08', startTime: '08:00', endTime: '17:00', locationName: 'Plaza', positionName: 'Barista'}},
      {shiftId: 'b', kind: 'added', before: null},
    ],
    removed: [{date: '2026-12-11', startTime: '10:00', endTime: '17:00', locationName: 'Plaza', positionName: 'Barista'}],
  });
  expect(JSON.stringify(result)).not.toMatch(/private note|employeeId/);
});

it('projects the profile only from a ready profile view', () => {
  expect(projectProfile({state: 'ready', kind: 'profile', observedAt: 'x', validForMs: 1, profile: {name: 'Ana Rivera', role: 'Employee', workspace: 'Northside', timeZone: 'America/Puerto_Rico', locations: ['Main']}}))
    .toEqual({name: 'Ana Rivera', role: 'Employee', workspace: 'Northside', timeZone: 'America/Puerto_Rico', locations: ['Main'], email: null, phone: null});
  expect(projectProfile({state: 'unavailable', reason: 'read_failed'})).toBeNull();
});
