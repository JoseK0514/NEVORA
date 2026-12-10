import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, rs} from '@rstest/core';
rs.mock('next/navigation', () => ({useRouter: () => ({refresh: () => {}})}));
import type {StaffTask, StaffTaskCommand, TaskCommandResult, TaskTemplate} from '@/lib/staff-tasks/types';
import {keyPaths} from '@/components/copy-key-paths.test-support';
import {CHECKLISTS_COPY} from './checklists-copy';
import {checklistState, clean, draftProblems, needsDays, problemText, problemTone, repeats, settle, stateChip} from './checklists-model';
import {OwnerChecklists, type OwnerChecklistsData} from './owner-checklists';
import {MyChecklists} from './my-checklists';

const en = CHECKLISTS_COPY.en, es = CHECKLISTS_COPY.es, TZ = 'America/Puerto_Rico', DAY = '2026-12-08';
const A = 'c4'.repeat(32);
const items = (n: number, prefix: string) => Array.from({length: n}, (_, i) => ({id: `${prefix}${i + 1}`, label: `${prefix === 'o' ? 'Opening' : 'Restock'} step ${i + 1}`}));
const task = (over: Partial<StaffTask>): StaffTask => ({id: 't1', templateId: 'tpl1', businessDate: DAY, locationId: 'loc-1', assigneeId: '2', title: 'Opening',
  description: '', checklist: items(4, 'o'), checkedItemIds: [], dueAt: '2099-01-01T13:00:00.000Z', revision: 1, status: 'OPEN', completedBy: null,
  completedAt: null, assigneeActive: true, reminder: null, ...over});
const opening = task({checkedItemIds: ['o1'], status: 'IN_PROGRESS', description: 'Start the grinder before the machine warms up.'});
const restock = task({id: 't2', templateId: 'tpl2', title: 'Restock the cooler', checklist: items(3, 'r'), dueAt: '2026-01-01T13:00:00.000Z'});
const plaza = task({id: 't3', templateId: 'tpl3', title: 'Plaza opening', locationId: 'loc-2', assigneeId: '7', checkedItemIds: ['o1', 'o2', 'o3', 'o4'],
  status: 'COMPLETED', completedBy: '7', completedAt: '2026-12-08T11:31:00.000Z'});
const template = (id: string, title: string, schedule: Partial<TaskTemplate['draft']['schedule']>, nextDate: string | null = '2027-01-07'): TaskTemplate =>
  ({id, revision: 1, archived: false, nextDate, draft: {title, description: '', locationId: 'loc-1', assigneeId: '2', checklist: items(4, 'o'),
    schedule: {frequency: 'DAILY', startDate: DAY, endDate: null, weekdays: [], dueTime: '09:00', ...schedule}, reminderMinutesBefore: null}});
const data: OwnerChecklistsData = {
  places: [{id: 'loc-1', name: 'Calle Loíza'}, {id: 'loc-2', name: 'Plaza Las Américas'}],
  people: [{id: '2', firstName: 'Luis', lastName: 'Ortiz', primaryLocationId: 'loc-1', eligibleLocationIds: ['loc-2']},
    {id: '7', firstName: 'Rosa', lastName: 'Vega', primaryLocationId: 'loc-2', eligibleLocationIds: []}],
  tasks: [opening, restock, plaza],
  templates: [template('tpl1', 'Opening', {}, '2027-01-08'), template('tpl4', 'Closing', {frequency: 'WEEKLY', weekdays: [5, 1, 2, 3, 4], dueTime: '21:30'}, '2026-12-17')],
};
const owner = (d: OwnerChecklistsData | null, lang: 'en' | 'es' = 'en', date = DAY) =>
  renderToStaticMarkup(<OwnerChecklists data={d} authority={A} timeZone={TZ} date={date} today={DAY} lang={lang} readAt="2026-12-08T16:00:00.000Z"/>);
const mine = (tasks: StaffTask[] | null, lang: 'en' | 'es' = 'en') => renderToStaticMarkup(<MyChecklists tasks={tasks} authority={A} timeZone={TZ} lang={lang} readAt="2026-12-08T16:00:00.000Z"/>);

const cmd: StaffTaskCommand = {kind: 'COMPLETE', operationId: '11111111-1111-4111-8111-111111111111', authority: A, taskId: 't1', expectedRevision: 3};
const answer = (r: TaskCommandResult) => async () => r;
const never = async (): Promise<TaskCommandResult> => { throw Error('not asked'); };

describe('Checklists on the web (Dec 8, 2026)', () => {
  it('keeps English and Spanish in step, with no exclamation marks or em dashes', () => {
    expect(keyPaths(es)).toEqual(keyPaths(en));
    const words = JSON.stringify([en, es, en.late(2), es.late(2), en.needsDays(2), es.needsDays(2), es.reopenLine('Rosa'), es.createdFor('Marisol'), es.items(3)]);
    expect(words).not.toMatch(/[!¡—]/);
    expect(es.starters.opening).toHaveLength(4);
    expect(es.errors.person).toBe('Elige quién la hace.');
  });

  it('settles a command: committed, a change, a refusal, and an answer that never came', async () => {
    const on = () => true;
    expect(await settle(cmd, answer({status: 'committed', operationId: cmd.operationId, templateId: 'tpl1', revision: 4, more: true}), never, on)).toEqual({ok: true, revision: 4, more: true});
    expect(await settle(cmd, answer({status: 'conflict', reason: 'stale'}), never, on)).toEqual({ok: false, problem: 'changed'});
    expect(await settle(cmd, answer({status: 'blocked', reason: 'access_denied'}), never, on)).toEqual({ok: false, problem: 'denied'});
    expect(await settle(cmd, answer({status: 'invalid', reason: 'x'}), never, on)).toEqual({ok: false, problem: 'invalid'});
    expect(await settle(cmd, answer({status: 'unavailable', reason: 'x'}), never, on)).toEqual({ok: false, problem: 'unavailable'});
    // Lost answer: looked up once by its operation ID, with the original command.
    let asked: unknown[] = [];
    const lookup = async (...args: unknown[]): Promise<TaskCommandResult> => { asked = args; return {status: 'committed', operationId: cmd.operationId, templateId: 'tpl1', revision: 4}; };
    expect(await settle(cmd, answer({status: 'outcome_unknown', operationId: cmd.operationId}), lookup, on)).toEqual({ok: true, revision: 4, more: false});
    expect(asked).toEqual([A, cmd.operationId, cmd]);
    expect(await settle(cmd, answer({status: 'outcome_unknown', operationId: cmd.operationId}), answer({status: 'unavailable', reason: 'operation_unavailable'}), on))
      .toEqual({ok: false, problem: 'unconfirmed'});
    expect(await settle(cmd, answer({status: 'outcome_unknown', operationId: cmd.operationId}), answer({status: 'outcome_unknown', operationId: cmd.operationId}), on))
      .toEqual({ok: false, problem: 'unconfirmed'});
    expect(await settle(cmd, never, never, () => false)).toEqual({ok: false, problem: 'offline'});
  });

  it('says problems in words; trying again is amber, a refusal red', () => {
    expect(problemText('denied', en, true)).toBe(en.problems.deniedOwner);
    expect(problemText('denied', en, false)).toBe(en.problems.deniedEmployee);
    expect(problemText('changed', es, true)).toBe(es.problems.changed);
    expect(problemTone('offline')).toBe('amber');
    expect(problemTone('unconfirmed')).toBe('amber');
    expect(problemTone('changed')).toBe('red');
  });

  it('reads a day the way the iPhone does', () => {
    const now = new Date('2026-12-08T16:00:00Z');
    expect(checklistState(restock, 0, TZ, 'en', now)).toEqual({kind: 'late'});
    expect(checklistState(opening, 1, TZ, 'en', now)).toEqual({kind: 'started', checked: 1, total: 4});
    expect(checklistState(task({}), 0, TZ, 'en', now)).toEqual({kind: 'notStarted'});
    expect(checklistState(task({status: 'CANCELLED', dueAt: '2026-01-01T00:00:00Z'}), 0, TZ, 'en', now)).toEqual({kind: 'skipped'});
    const done = checklistState(plaza, 4, TZ, 'en', now);
    expect(done).toEqual({kind: 'done', time: '7:31 AM'});
    expect(stateChip(done, en)).toEqual({text: 'Done at 7:31 AM', tone: 'green'});
    expect(stateChip({kind: 'late'}, es)).toEqual({text: es.lateChip, tone: 'red'});
    expect(repeats(template('x', 'x', {}).draft.schedule, en, 'en')).toBe('Every day');
    expect(repeats(template('x', 'x', {frequency: 'WEEKLY', weekdays: [5, 1, 2, 3, 4]}).draft.schedule, en, 'en')).toBe('Weekdays');
    expect(repeats(template('x', 'x', {frequency: 'WEEKLY', weekdays: [0, 5, 6]}).draft.schedule, en, 'en')).toBe('Fri, Sat, Sun');
    expect(repeats(template('x', 'x', {frequency: 'ONCE', startDate: '2026-12-09'}).draft.schedule, en, 'en')).toBe('Once, Wed, Dec 9');
    expect(needsDays({archived: false, nextDate: '2027-01-07'}, DAY)).toBe(true);
    expect(needsDays({archived: false, nextDate: '2027-01-08'}, DAY)).toBe(false);
    expect(needsDays({archived: false, nextDate: null}, DAY)).toBe(false);
    expect(needsDays({archived: true, nextDate: DAY}, DAY)).toBe(false);
  });

  it('checks a new checklist before anything is sent', () => {
    const base = template('x', '', {}).draft;
    expect(draftProblems({...base, title: '', locationId: '', assigneeId: '', checklist: []})).toEqual(['title', 'place', 'person', 'items']);
    expect(draftProblems({...base, title: 'Closing', schedule: {...base.schedule, frequency: 'WEEKLY', weekdays: []}})).toEqual(['weekdays']);
    expect(draftProblems({...base, title: 'Closing', checklist: [{id: 'a', label: 'x'.repeat(121)}]})).toEqual(['itemTooLong']);
    expect(draftProblems({...base, title: 'Closing', description: 'x'.repeat(2001)})).toEqual(['note']);
    expect(clean('  Lock   the​ door \n')).toBe('Lock the door');
    expect(clean('Line one  \n\n\n\nLine two', true)).toBe('Line one\n\nLine two');
  });

  it('shows the Owner the day by place, the late count, the next-days note and the checklists', () => {
    const page = owner(data);
    expect(page).toContain(en.todays);
    expect(page).toContain('>1 late<');
    expect(page).toContain('Calle Loíza');
    expect(page).toContain('Plaza Las Américas');
    expect(page.indexOf('Calle Loíza')).toBeLessThan(page.indexOf('Plaza Las Américas'));
    expect(page).toContain('Restock the cooler');
    expect(page).toContain('>Late<');
    expect(page).toContain('>1 of 4<');
    expect(page).toContain('Done at');
    expect(page).toContain(en.needsDays(1));
    expect(page).toContain('>Add the next days<');
    expect(page).toContain(en.newChecklist);
    expect(page).toContain('Weekdays · by 9:30 PM · Luis Ortiz');
    expect(page).toContain('aria-expanded="false"');
    expect(page).toContain(`aria-label="${en.previousDay}"`);
  });

  it('pages to another day without the next-days note, and keeps 30 days either way', () => {
    const later = owner(data, 'en', '2026-12-09');
    expect(later).toContain(en.thisDay);
    expect(later).toContain(en.noneThisDay);
    expect(later).not.toContain(en.needsDays(1));
    expect(later).toContain('href="/app/checklists"');
    expect(owner(data, 'en', '2027-01-07')).not.toContain(`aria-label="${en.nextDay}"`);
  });

  it('says the read failed (never "none") and offers the first checklist when there are none', () => {
    const failed = owner(null);
    expect(failed).toContain(en.failedTitle);
    expect(failed).not.toContain(en.emptyTitle);
    const empty = owner({...data, tasks: [], templates: []});
    expect(empty).toContain(en.emptyTitle);
    expect(empty).toContain(en.newChecklist);
  });

  it('reads in Spanish', () => {
    const page = owner(data, 'es');
    expect(page).toContain(es.todays);
    expect(page).toContain(es.late(1));
    expect(page).toContain(es.lateChip);
    expect(page).toContain(es.newChecklist);
    expect(page).not.toMatch(/>(Late|Done|Today|Weekdays)</);
  });

  it('gives the Employee check boxes, and Mark as done only once every item is checked', () => {
    const page = mine([opening, restock]);
    expect(page.match(/role="checkbox"/g)).toHaveLength(7);
    expect(page).toContain('aria-checked="true"');
    expect(page).toContain(en.checkEvery);
    expect(page).toMatch(/<button type="button" class="c-btn ck-done" disabled=""/);
    expect(page).toContain('Start the grinder before the machine warms up.');
    const ready = mine([task({checkedItemIds: ['o1', 'o2', 'o3', 'o4'], status: 'IN_PROGRESS'})]);
    expect(ready).not.toContain(en.checkEvery);
    expect(ready).not.toMatch(/class="c-btn ck-done" disabled=""/);
  });

  it('locks a done or skipped checklist for the Employee and says why', () => {
    const page = mine([plaza, task({id: 't9', status: 'CANCELLED'})]);
    expect(page).toContain(en.ownerSkipped);
    expect(page).not.toContain(en.markDone);
    expect(page.match(/role="checkbox"[^>]*disabled=""/g)).toHaveLength(8);
  });

  it('says when the Employee has none today and when the read failed, in both languages', () => {
    expect(mine([])).toContain(en.noneToday);
    expect(mine(null)).toContain(en.myFailed);
    expect(mine(null)).not.toContain(en.noneToday);
    expect(mine([opening], 'es')).toContain(es.markDone);
    expect(mine([opening], 'es')).toContain(es.checkEvery);
  });
});
