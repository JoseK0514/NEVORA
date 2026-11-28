import {expect, it} from '@rstest/core';
import {readAllManagerLocations} from './all-locations';
import type {ManagerRondoWeek, ManagerRondoAnswer, ManagerRondoRead} from './manager-client';
import type {ManagerRondoReader} from './manager-rondo';
const locations = [{id: 'east', name: 'East'}, {id: 'west', name: 'West'}];
const day = {date: '2026-11-23', draftShifts: 1, publishedShifts: 2, releasedShifts: 0, scheduledMinutes: 120};
const weekly = {view: 'weekly' as const, locationId: 'all', weekStart: '2026-11-23'};
const source = (id: string): ManagerRondoRead<ManagerRondoWeek> => ({kind: 'ok', receivedAt: id === 'east' ? 100 : 200,
 data: {location: locations.find(location => location.id === id)!, weekStart: weekly.weekStart, observedAt: '2026-11-23T12:00:00Z', validForMs: 1000, days: [day]}});
const reader = (get: (id: string) => ManagerRondoRead<ManagerRondoWeek | ManagerRondoAnswer>) => (async query => get('locationId' in query ? query.locationId : '')) as ManagerRondoReader;
it('reads every accessible location once, sums each day, and keeps the earliest expiration', async () => {
 const calls: string[] = [];
 const result = await readAllManagerLocations<ManagerRondoWeek>(reader(id => {calls.push(id); return source(id);}), weekly, [...locations, locations[0]], 'All your locations');
 expect(calls).toEqual(['east', 'west']);
 expect(result).toEqual({kind: 'ok', receivedAt: 200, data: {location: {id: 'all', name: 'All your locations'}, weekStart: weekly.weekStart, observedAt: '2026-11-23T12:00:00Z', validForMs: 900,
 days: [{...day, draftShifts: 2, publishedShifts: 4, scheduledMinutes: 240}]}});
});
it('sums guided answers and retains the localized scope label', async () => {
 const result = await readAllManagerLocations<ManagerRondoAnswer>(reader(id => ({kind: 'ok', receivedAt: 100, data: {location: locations.find(location => location.id === id)!, weekStart: weekly.weekStart, observedAt: '2026-11-23T12:00:00Z', validForMs: 1000, question: 'scheduled_minutes', value: id === 'east' ? 120 : 60}})), {...weekly, view: 'answer', question: 'scheduled_minutes'}, locations, 'Todas tus localidades');
 expect(result.kind).toBe('ok');
 if (result.kind === 'ok') {expect(result.data.value).toBe(180); expect(result.data.location.name).toBe('Todas tus localidades');}
});
it('does not present partial totals or replace access denial with a network error', async () => {
 for (const kind of ['unavailable', 'forbidden', 'session', 'disabled', 'invalid'] as const)
  expect(await readAllManagerLocations(reader(id => id === 'east' ? source(id) : {kind}), weekly, locations, 'All')).toEqual({kind});
 expect(await readAllManagerLocations(reader(id => ({kind: id === 'east' ? 'unavailable' : 'forbidden'})), weekly, locations, 'All')).toEqual({kind: 'forbidden'});
 expect(await readAllManagerLocations(reader(source), weekly, [], 'All')).toEqual({kind: 'forbidden'});
});
it('refuses mismatched dates, expired combined leases and aborted reads', async () => {
 const different = reader(id => {const result = source(id); if (result.kind === 'ok' && id === 'west') result.data.days = [{...day, date: '2026-11-24'}]; return result;});
 expect(await readAllManagerLocations(different, weekly, locations, 'All')).toEqual({kind: 'unavailable'});
 const expired = reader(id => {const result = source(id); if (result.kind === 'ok' && id === 'east') result.data.validForMs = 50; return result;});
 expect(await readAllManagerLocations(expired, weekly, locations, 'All')).toEqual({kind: 'unavailable'});
 const controller = new AbortController();controller.abort();
 expect(await readAllManagerLocations(reader(source), weekly, locations, 'All', controller.signal)).toEqual({kind: 'aborted'});
});
