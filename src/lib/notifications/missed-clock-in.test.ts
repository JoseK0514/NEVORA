import { describe, expect, it } from '@rstest/core';
import { MISSED_CLOCK_IN_ALERT_MINUTES, isMissedClockIn, missedClockInKey, parseMissedClockInKey, planMissedClockInIntents, type MissedClockInObservation, type MissedClockInShift } from './missed-clock-in';
import { evaluateNotificationSource } from '../data/notification-state';
import { DEFAULT_NOTIFICATION_POLICY as policy } from './policy';
import { buildPushEnvelope } from './payloads';
import { destinationForSource, withRequestFragment } from './destinations';
import { alertTopic, recipientAlertOn } from './alert-choices';
import { parseManagementAlertChoice, managementAlertTopics } from '../management-profile';
import type { RawEntry } from '../today/project';
import type { RecipientAccess, SourceSnapshot } from './types';

// Fictional café, Puerto Rico time (UTC-4). Ana works 6:00 AM–2:00 PM on Wed, Dec 2, 2026 at Condado.
const shift = (over: Partial<MissedClockInShift> = {}): MissedClockInShift => ({
  id: 'pub-ana', employeeId: 'ana', employeeName: 'Ana Rivera', locationId: 'condado', locationName: 'Condado', positionName: null,
  date: '2026-12-02', startTime: '06:00', startAt: '2026-12-02T10:00:00.000Z', endAt: '2026-12-02T18:00:00.000Z', excused: false, ...over,
});
const entry = (over: Partial<RawEntry> = {}): RawEntry => ({ id: 'e1', employeeId: 'ana', locationId: 'condado', clockInAt: '2026-12-02T09:58:00.000Z', clockOutAt: null, onBreak: false, capturedMatch: null, ...over });
const at = (iso: string) => new Date(iso);
const key = { employeeId: 'ana', locationId: 'condado', date: '2026-12-02', startTime: '06:00' };
const owner: RecipientAccess = { employeeId: 'owner', role: 'OWNER', active: true, allowedLocationIds: ['condado'], operationalCompany: true, operationalAuthority: 'a'.repeat(64) };
const manager: RecipientAccess = { employeeId: 'mgr', role: 'MANAGER', active: true, allowedLocationIds: [], operationalCompany: true, operationalAuthority: 'b'.repeat(64) };
const plan = (observation: MissedClockInObservation, now: Date, recipients: RecipientAccess[] = [owner, manager], scopes?: Record<string, readonly string[] | null>) =>
  planMissedClockInIntents({ observations: [{ key, observation }], recipients, scopes, now, environment: 'test' });
const tenPast = at('2026-12-02T10:10:00.000Z');

describe('missed clock-in alert (finding 50)', () => {
  it('uses a 10-minute constant', () => expect(MISSED_CLOCK_IN_ALERT_MINUTES).toBe(10));

  it('alerts Owners and Company-wide Managers once, urgently, with generic copy and the Things to do link', () => {
    const intents = plan({ shifts: [shift()], entries: [] }, tenPast);
    expect(intents.map(i => i.employeeId)).toEqual(['owner', 'mgr']);
    for (const intent of intents) {
      expect(intent).toMatchObject({ type: 'MISSED_CLOCK_IN', title: 'Someone hasn’t clocked in', body: 'Open NEVORA to see who.', urgency: 'high', purpose: 'EVENT',
        dueAt: tenPast.toISOString(), expiresAt: '2026-12-02T18:00:00.000Z', source: { kind: 'MISSED_CLOCK_IN', id: 'ana|condado|2026-12-02|06:00', version: 'v1' }, actionHref: '/app/inbox' });
      expect(`${intent.title} ${intent.body}`).not.toContain('Ana');
    }
    // Stable identity: a second scan (new UUIDs) keeps the same event keys, so the outbox stores one row per person per shift.
    expect(plan({ shifts: [shift()], entries: [] }, at('2026-12-02T11:00:00.000Z')).map(i => i.eventKey)).toEqual(intents.map(i => i.eventKey));
    expect(new Set(intents.map(i => i.eventKey)).size).toBe(2);
  });

  it.each([
    ['before the shift starts', '2026-12-02T09:30:00.000Z'],
    ['in the first 10 minutes', '2026-12-02T10:09:59.000Z'],
    ['after the shift ends', '2026-12-02T18:00:00.000Z'],
  ])('never alerts %s', (_name, now) => expect(plan({ shifts: [shift()], entries: [] }, at(now))).toEqual([]));

  it('never alerts for someone clocked in on time or late but before the scan', () => {
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T10:00:00.000Z' })] }, tenPast)).toEqual([]);
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T10:07:00.000Z' })] }, tenPast)).toEqual([]);
  });

  it('counts an early clock-in at this location as clocked in (Wave 1 rule)', () => {
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T09:58:00.000Z' })] }, tenPast)).toEqual([]);
    // A punch the tablet matched to this shift counts even if it was much earlier.
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T08:00:00.000Z', capturedMatch: { shiftId: 'pub-ana' } })] }, tenPast)).toEqual([]);
    // Even after an early punch is closed, a closed overlapping punch finishes the shift (status "done"), never "not clocked in".
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T09:55:00.000Z', clockOutAt: '2026-12-02T10:05:00.000Z' })] }, tenPast)).toEqual([]);
  });

  it('still alerts when the punch is at another location, matched to another shift, or a forgotten one from long before', () => {
    expect(plan({ shifts: [shift()], entries: [entry({ locationId: 'santurce' })] }, tenPast)).toHaveLength(2);
    expect(plan({ shifts: [shift()], entries: [entry({ capturedMatch: { shiftId: 'other-shift' } })] }, tenPast)).toHaveLength(2);
    expect(plan({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-01T20:00:00.000Z' })] }, tenPast)).toHaveLength(2);
  });

  it('never alerts for excused shifts (approved time off or a recorded absence)', () => {
    expect(plan({ shifts: [shift({ excused: true })], entries: [] }, tenPast)).toEqual([]);
  });

  it('never alerts when the shift is no longer published to them (approved can’t-work, cover approved, removed)', () => {
    // The canonical read leaves approved can't-work shifts out and follows the latest publication, so the key finds nothing.
    expect(plan({ shifts: [shift({ employeeId: 'luis', employeeName: 'Luis Ortiz' })], entries: [] }, tenPast)).toEqual([]);
    expect(plan({ shifts: [], entries: [] }, tenPast)).toEqual([]);
  });

  it('handles overnight shifts across midnight', () => {
    const night = shift({ id: 'pub-night', date: '2026-12-01', startTime: '22:00', startAt: '2026-12-02T02:00:00.000Z', endAt: '2026-12-02T10:00:00.000Z' });
    const nightKey = { employeeId: 'ana', locationId: 'condado', date: '2026-12-01', startTime: '22:00' };
    const run = (entries: RawEntry[], now: string) => planMissedClockInIntents({ observations: [{ key: nightKey, observation: { shifts: [night], entries } }], recipients: [owner], now: at(now), environment: 'test' });
    expect(run([], '2026-12-02T02:15:00.000Z')).toHaveLength(1); // 10:15 PM
    expect(run([], '2026-12-02T05:00:00.000Z')[0]?.expiresAt).toBe('2026-12-02T10:00:00.000Z'); // 1:00 AM next day, still running
    expect(run([], '2026-12-02T10:00:00.000Z')).toEqual([]); // ended at 6:00 AM
    expect(run([entry({ clockInAt: '2026-12-02T01:55:00.000Z' })], '2026-12-02T05:00:00.000Z')).toEqual([]);
  });

  it('a split shift chained to an open punch is clocked in', () => {
    const morning = shift({ id: 'pub-am', startTime: '06:00', startAt: '2026-12-02T10:00:00.000Z', endAt: '2026-12-02T12:00:00.000Z' });
    const noon = shift({ id: 'pub-pm', startTime: '08:30', startAt: '2026-12-02T12:30:00.000Z', endAt: '2026-12-02T16:00:00.000Z' });
    const pmKey = { ...key, startTime: '08:30' };
    const observation = { shifts: [morning, noon], entries: [entry({ clockInAt: '2026-12-02T09:59:00.000Z' })] };
    expect(isMissedClockIn(observation, pmKey, Date.parse('2026-12-02T12:45:00.000Z'))).toBe(false);
  });

  it('scopes Managers: none without Company authority, and only their locations when scoped', () => {
    const scoped: RecipientAccess = { ...manager, employeeId: 'scoped', operationalCompany: false };
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [scoped])).toEqual([]);
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [manager], { mgr: ['santurce'] })).toEqual([]);
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [manager], { mgr: ['condado'] }).map(i => i.employeeId)).toEqual(['mgr']);
    // Owners always see every location; inactive people and staff never get it.
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [owner], { owner: ['santurce'] })).toHaveLength(1);
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [{ ...owner, active: false }, { ...owner, employeeId: 'lead', role: 'LEAD' }])).toEqual([]);
  });

  it('respects the "Hasn’t clocked in" topic switch, default on', () => {
    expect(alertTopic('MISSED_CLOCK_IN', 'MISSED_CLOCK_IN')).toBe('missed-clock-in');
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [{ ...owner, alertChoices: { 'missed-clock-in': false } }])).toEqual([]);
    expect(plan({ shifts: [shift()], entries: [] }, tenPast, [{ ...owner, alertChoices: { 'time-off': false } }])).toHaveLength(1);
    expect(recipientAlertOn({ ...owner, alertChoices: {} }, 'MISSED_CLOCK_IN', 'MISSED_CLOCK_IN')).toBe(true);
  });

  it('never tells a manager about their own shift', () => {
    const own = shift({ employeeId: 'mgr', employeeName: 'Mia Gómez' });
    expect(planMissedClockInIntents({ observations: [{ key: { ...key, employeeId: 'mgr' }, observation: { shifts: [own], entries: [] } }], recipients: [owner, manager], now: tenPast, environment: 'test' }).map(i => i.employeeId)).toEqual(['owner']);
  });

  it('keys round-trip and reject malformed ids', () => {
    expect(parseMissedClockInKey(missedClockInKey(key))).toEqual(key);
    for (const bad of ['ana|condado|2026-12-02', 'ana|condado|12/02/2026|06:00', 'ana|condado|2026-12-02|6am', 'a|b|c|d|e', '|condado|2026-12-02|06:00']) expect(parseMissedClockInKey(bad)).toBeNull();
  });

  it('re-checks at send and open: resolved once they clock in, excused or the shift ends', () => {
    const [intent] = plan({ shifts: [shift()], entries: [] }, tenPast, [owner]);
    const source = (observation: MissedClockInObservation): SourceSnapshot => ({ kind: 'MISSED_CLOCK_IN', source: { ...intent.source, kind: 'MISSED_CLOCK_IN' }, updatedAt: '', shift: observation.shifts[0] ?? shift(), observation });
    const check = (observation: MissedClockInObservation, now: Date, recipient: RecipientAccess = owner) => evaluateNotificationSource(intent, recipient, source(observation), now, policy);
    // 6:10 AM in Puerto Rico is inside quiet hours for routine alerts; urgent ignores them.
    expect(check({ shifts: [shift()], entries: [] }, tenPast)).toMatchObject({ deliverable: true, destination: '/app/inbox', expiresAt: '2026-12-02T18:00:00.000Z' });
    expect(check({ shifts: [shift()], entries: [entry({ clockInAt: '2026-12-02T10:12:00.000Z' })] }, at('2026-12-02T10:13:00.000Z'))).toMatchObject({ deliverable: false, reason: 'attendance_resolved' });
    expect(check({ shifts: [shift({ excused: true })], entries: [] }, tenPast)).toMatchObject({ deliverable: false, reason: 'attendance_resolved' });
    expect(check({ shifts: [shift()], entries: [] }, at('2026-12-02T18:00:00.000Z')).deliverable).toBe(false);
    expect(check({ shifts: [shift()], entries: [] }, tenPast, { ...owner, operationalCompany: false }).deliverable).toBe(false);
    expect(check({ shifts: [shift()], entries: [] }, tenPast, { ...owner, role: 'EMPLOYEE' }).deliverable).toBe(false);
  });

  it('opens Things to do on the "Not clocked in" card', () => {
    const source: SourceSnapshot = { kind: 'MISSED_CLOCK_IN', source: { kind: 'MISSED_CLOCK_IN', id: missedClockInKey(key), version: 'v1' }, updatedAt: '', shift: shift(), observation: { shifts: [shift()], entries: [] } };
    expect(destinationForSource(source, owner)).toBe('/app/inbox');
    expect(destinationForSource(source, { ...owner, role: 'EMPLOYEE' })).toBeNull();
    expect(withRequestFragment('/app/inbox')).toBe('/app/inbox#todo-not-clocked-in');
  });

  it('builds a generic push envelope with no name in it', () => {
    const [intent] = plan({ shifts: [shift()], entries: [] }, tenPast, [owner]);
    const envelope = buildPushEnvelope({ ...intent, id: '00000000-0000-4000-8000-000000000001' }, 'gen-1');
    expect(envelope).toMatchObject({ kind: 'MISSED_CLOCK_IN', title: 'Someone hasn’t clocked in', body: 'Open NEVORA to see who.' });
    expect(JSON.stringify(envelope)).not.toMatch(/Ana|Rivera|condado/i);
  });

  it('adds the sixth Owner and Manager topic', () => {
    expect(managementAlertTopics.map(t => t.id)).toEqual(['time-off', 'shift-changes', 'unable-to-work', 'missed-clock-in', 'clock-review', 'payroll-ready']);
    expect(parseManagementAlertChoice({ topicId: 'missed-clock-in', on: false }, 'MANAGER')).toEqual({ topicId: 'missed-clock-in', on: false });
    expect(() => parseManagementAlertChoice({ topicId: 'missed-clock-in', on: false }, 'EMPLOYEE')).toThrow();
  });
});
