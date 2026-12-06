import {describe, expect, it} from '@rstest/core';
import {isOwnReview, needsYou, needsYouDetail, needsYouSentence, noTeamYet, openShiftCount} from './needs-you';
import type {ActionItem} from './project';
import type {Today, TodayShift} from '../today/project';
import {reviewFacts} from './review-facts';

const item = (id: string, type: ActionItem['type'], category: ActionItem['category'], priority: ActionItem['priority'] = 'REVIEW', dateTime?: string): ActionItem =>
  ({id, type, category, priority, title: id, detail: '', href: '/app', dateTime} as ActionItem);
const shift = (id: string): TodayShift => ({id, employeeId: id, employeeName: id, locationId: 'l', locationName: 'Main', positionName: null,
  startAt: '2026-10-18T12:00:00Z', endAt: '2026-10-18T20:00:00Z', status: 'no_punches', firstClockInAt: null, late: false});

describe('needs you (F1)', () => {
  const items = [
    item('gap-today', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-10-18T08:00:00'),
    item('gap-earlier', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-10-14T08:00:00'),
    item('TIME_OFF:a', 'TIME_OFF', 'requests'),
    item('target', 'TARGET_MISSING', 'scheduling', 'MISSING_INPUT'),
    item('deadline', 'DEADLINE_MISSING', 'scheduling', 'MISSING_INPUT'),
  ];

  it('counts shifts with no clock-in, urgent items today and requests only', () => {
    const value = needsYou(items, '2026-10-18', [shift('a'), shift('b'), shift('c')]);
    expect(value.count).toBe(5);
    expect(value.now.map(entry => entry.id)).toEqual(['gap-today']);
    expect(value.requests.map(entry => entry.id)).toEqual(['TIME_OFF:a']);
    expect(value.planning.map(entry => entry.id)).toEqual(['target', 'deadline']);
    expect(value.past.map(entry => entry.id)).toEqual(['gap-earlier']);
  });

  it('before there is a team, lists today\'s open shifts under planning and leaves them out of the count (Jose, Dec 2)', () => {
    const value = needsYou(items, '2026-10-18', [], undefined, {noTeam: true});
    expect(value.count).toBe(1);
    expect(value.now).toEqual([]);
    expect(value.planning.map(entry => entry.id)).toEqual(['gap-today', 'target', 'deadline']);
    expect(value.past.map(entry => entry.id)).toEqual(['gap-earlier']);
    expect(needsYou(items, '2026-10-18', [], undefined, {noTeam: false}).count).toBe(2);
  });

  it('has no team only for an Owner whose company has nobody else active', () => {
    const ready = (teamSize: number): Today => ({state: 'ready', observedAt: '2026-10-18T12:00:00Z', validForMs: 60_000, timeZone: 'America/Puerto_Rico', today: '2026-10-18',
      counts: {scheduled: 0, clockedIn: 0, late: 0, notClockedIn: 0}, shifts: [], missed: [],
      setupProgress: {teamSize, publishedSchedule: false, registeredClocks: 0, peopleWithPins: 0, paySchedule: false}});
    expect(noTeamYet(ready(1), 'OWNER')).toBe(true);
    expect(noTeamYet(ready(0), 'OWNER')).toBe(true);
    expect(noTeamYet(ready(2), 'OWNER')).toBe(false);
    expect(noTeamYet(ready(1), 'MANAGER')).toBe(false);
    expect(noTeamYet({...ready(1), setupProgress: undefined} as Today, 'OWNER')).toBe(false);
    expect(noTeamYet({state: 'unavailable', reason: 'read_failed'} as Today, 'OWNER')).toBe(false);
    expect(noTeamYet(null, 'OWNER')).toBe(false);
  });

  it('counts coverage gaps for today only; later gaps are planning (clean Manager v3)', () => {
    const later = item('gap-later', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-10-21T17:00:00');
    const value = needsYou([...items, later], '2026-10-18', [shift('a')]);
    expect(value.now.map(entry => entry.id)).toEqual(['gap-today']);
    expect(value.planning.map(entry => entry.id)).toContain('gap-later');
    expect(value.count).toBe(3);
    // Without a workspace day nothing can be called "later", so nothing moves.
    expect(needsYou([later], undefined).now.map(entry => entry.id)).toEqual(['gap-later']);
  });

  it('counts an open shift per place nobody fills (Jose, Dec 2, 2026)', () => {
    const two = {...item('gap-two', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-10-18T14:00:00'), openPlaces: 2};
    const value = needsYou([...items, two], '2026-10-18');
    expect(value.now.map(entry => entry.id)).toEqual(['gap-today', 'gap-two']);
    // One place on the first shift time, two on the second, and the time-off request.
    expect(value.count).toBe(4);
    expect(openShiftCount(value.now)).toBe(3);
    // A shift time missing only its Lead or a position fills every place: a to-do, not an open shift (review, Dec 2).
    const leadOnly = {...two, id: 'gap-lead', openPlaces: 0};
    expect(openShiftCount([item('TIME_OFF:a', 'TIME_OFF', 'requests'), leadOnly])).toBe(0);
    const onlyLead = needsYou([leadOnly], '2026-10-18');
    expect(onlyLead.count).toBe(1);
    expect(needsYouDetail(onlyLead)).toBe('1\u00a0urgent item needs you.');
    expect(openShiftCount([leadOnly, {...two, openPlaces: 1}])).toBe(1);
  });

  it('never counts planning or earlier work, and drops nothing', () => {
    const value = needsYou(items, '2026-10-18');
    expect(value.count).toBe(2);
    expect(value.now.length + value.requests.length + value.planning.length + value.past.length).toBe(items.length);
  });

  it('says the same number in the band and names each kind in the Inbox', () => {
    const value = needsYou(items, '2026-10-18', [shift('a'), shift('b'), shift('c')]);
    const plain = (text: string) => text.replace(/\u00a0/g, ' ').replace(/\u2011/g, '-');
    expect(plain(needsYouSentence(value.count))).toBe('5 things need you today.');
    expect(plain(needsYouSentence(1))).toBe('1 thing needs you today.');
    expect(needsYouSentence(0)).toBe('Nothing needs you right now.');
    expect(plain(needsYouDetail(value))).toBe('3 shifts with no clock-in, 1 open shift and 1 request need you.');
    expect(plain(needsYouDetail(needsYou([item('TIME_OFF:a', 'TIME_OFF', 'requests')], '2026-10-18')))).toBe('1 request needs you.');
    expect(plain(needsYouDetail(needsYou([item('x', 'TIME_CORRECTION', 'timekeeping', 'URGENT'), item('g', 'COVERAGE_GAP', 'scheduling', 'URGENT')], '2026-10-18')))).toBe('2 urgent items need you.');
  });

  it('counts an urgent request as a request in the detail line', () => {
    const value = needsYou([item('CALLOUT:x', 'CALLOUT', 'requests', 'URGENT')], '2026-10-18');
    expect(value.count).toBe(1);
    expect(needsYouDetail(value).replace(/\u00a0/g, ' ')).toBe('1 request needs you.');
  });

  it('never blames people in its wording', () => {
    const value = needsYou(items, '2026-10-18', [shift('a')]);
    expect(needsYouDetail(value) + needsYouSentence(value.count)).not.toMatch(/miss/i);
  });

  it('uses the optional source clock for expired gaps while preserving older callers', () => {
    const ended = {...item('ended', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-11-07T08:00'), endDateTime:'2026-11-07T12:00'};
    const running = {...item('running', 'COVERAGE_GAP', 'scheduling', 'URGENT', '2026-11-07T14:00'), endDateTime:'2026-11-07T22:00'};
    const current = needsYou([ended, running], '2026-11-07', [], '2026-11-07T15:30');
    expect(current.count).toBe(1);
    expect(current.now.map(row => row.id)).toEqual(['running']);
    expect(current.past.map(row => row.id)).toEqual(['ended']);
    expect(needsYou([ended, running], '2026-11-07').count).toBe(2);
  });
});

describe('needs you counts what can be decided today (Phase 3, MG-005, MG-004)', () => {
  const review = (id: string, type: ActionItem['type'], title: string): ActionItem => ({id, type, category: 'timekeeping', priority: 'REVIEW', title, detail: '', href: '/app',review:reviewFacts(id.endsWith(':mine'),id.endsWith(':mine'),type as 'TIMECARD'|'TIME_CORRECTION',type==='TIMECARD'?{startDate:'2026-10-12',endDate:'2026-10-18'}:null)} as ActionItem);
  const list = [
    review('TIME_CORRECTION:a', 'TIME_CORRECTION', 'Time correction waiting for review'),
    review('TIME_CORRECTION:mine', 'TIME_CORRECTION', 'Your correction needs another reviewer'),
    review('TIMECARD:a', 'TIMECARD', 'Period timecard needs review'),
    review('TIMECARD:mine', 'TIMECARD', 'Your timecard needs another reviewer'),
  ];
  it('counts a correction that waits on this person, never their own and never a timecard', () => {
    const value = needsYou(list, '2026-10-18');
    expect(value.corrections.map(entry => entry.id)).toEqual(['TIME_CORRECTION:a']);
    expect(value.count).toBe(1);
    expect(value.planning.map(entry => entry.id)).toEqual(['TIME_CORRECTION:mine', 'TIMECARD:a', 'TIMECARD:mine']);
  });
  it('knows own review from typed facts even after language or wording changes', () => {
    expect(list.filter(isOwnReview).map(entry => entry.id)).toEqual(['TIME_CORRECTION:mine', 'TIMECARD:mine']);
    const translated=list.map(item=>({...item,title:'Revisar ahora'}));
    expect(translated.filter(isOwnReview).map(entry=>entry.id)).toEqual(['TIME_CORRECTION:mine','TIMECARD:mine']);
    expect(needsYou(translated,'2026-10-18').count).toBe(1);
    expect(needsYou([{...list[0],review:undefined}],'2026-10-18').count).toBe(0);
  });
});
