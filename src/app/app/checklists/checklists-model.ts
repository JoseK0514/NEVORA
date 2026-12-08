import type {StaffTask, StaffTaskCommand, TaskCommandResult, TaskDraft, TaskSchedule} from '@/lib/staff-tasks/types';
import type {PortalLang} from '@/lib/i18n/portal-lang';
import type {ChecklistsCopy} from './checklists-copy';

/* Checklists on the web (Dec 8, 2026): the same rules the iPhone's ChecklistWords and ChecklistDraft keep, so a day reads
 * the same on both. Pure functions; the components hold state and talk to the server. */

export type Place = {id: string; name: string};
export type Person = {id: string; firstName: string; lastName: string; primaryLocationId: string; eligibleLocationIds: string[]};
export type ChecklistState = {kind: 'done'; time: string} | {kind: 'skipped'} | {kind: 'late'} | {kind: 'started'; checked: number; total: number} | {kind: 'notStarted'};
export type Tone = 'grey' | 'amber' | 'red' | 'green' | 'teal';
export type ChecklistProblem = 'offline' | 'changed' | 'unconfirmed' | 'denied' | 'invalid' | 'unavailable';

const locale = (lang: PortalLang) => lang === 'es' ? 'es-PR' : 'en-US';
export const personName = (p: Pick<Person, 'firstName' | 'lastName'>) => [p.firstName, p.lastName].filter(Boolean).join(' ');
export const worksAt = (p: Person, locationId: string) => p.primaryLocationId === locationId || p.eligibleLocationIds.includes(locationId);

/** "3:30 PM" / "3:30 p. m." for an instant, in the company's time zone. */
export function clockAt(iso: string, timeZone: string, lang: PortalLang) {
  return new Intl.DateTimeFormat(locale(lang), {hour: 'numeric', minute: '2-digit', timeZone}).format(new Date(iso));
}
/** "9:00 PM" for a wall time ("21:00"). */
export function clockOf(hhmm: string, lang: PortalLang) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(locale(lang), {hour: 'numeric', minute: '2-digit', timeZone: 'UTC'}).format(Date.UTC(2026, 0, 1, h, m));
}
/** "Tue, Dec 8" for a business date. */
export function dayLabel(date: string, lang: PortalLang) {
  return new Intl.DateTimeFormat(locale(lang), {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'}).format(new Date(date + 'T12:00:00Z'));
}
/** Short weekday for 0 (Sunday) to 6, as the schedule's own wire counts them. */
export function shortDay(day: number, lang: PortalLang) {
  return new Intl.DateTimeFormat(locale(lang), {weekday: 'short', timeZone: 'UTC'}).format(Date.UTC(2026, 0, 4 + day));
}
export function longDay(day: number, lang: PortalLang) {
  return new Intl.DateTimeFormat(locale(lang), {weekday: 'long', timeZone: 'UTC'}).format(Date.UTC(2026, 0, 4 + day));
}
export function today(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);
}
export function addDays(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}

export function isClosed(task: StaffTask) { return task.status === 'COMPLETED' || task.status === 'CANCELLED'; }
export function isOverdue(task: StaffTask, now = new Date()) { return !isClosed(task) && new Date(task.dueAt).getTime() < now.getTime(); }

export function checklistState(task: StaffTask, checked: number, timeZone: string, lang: PortalLang, now = new Date()): ChecklistState {
  if (task.status === 'COMPLETED') return {kind: 'done', time: task.completedAt ? clockAt(task.completedAt, timeZone, lang) : ''};
  if (task.status === 'CANCELLED') return {kind: 'skipped'};
  if (new Date(task.dueAt).getTime() < now.getTime()) return {kind: 'late'};
  if (checked > 0) return {kind: 'started', checked, total: task.checklist.length};
  return {kind: 'notStarted'};
}
/** Late is the one red; done is green; the rest are grey words beside the title. */
export function stateChip(state: ChecklistState, t: ChecklistsCopy): {text: string; tone: Tone} {
  switch (state.kind) {
    case 'done': return {text: state.time ? t.doneAt(state.time) : t.done, tone: 'green'};
    case 'skipped': return {text: t.skipped, tone: 'grey'};
    case 'late': return {text: t.lateChip, tone: 'red'};
    case 'started': return {text: t.ofTotal(state.checked, state.total), tone: 'teal'};
    case 'notStarted': return {text: t.notStarted, tone: 'grey'};
  }
}
/** "Every day", "Weekdays", "Mon, Wed, Fri" or "Once, Tue, Dec 9". */
export function repeats(schedule: TaskSchedule, t: ChecklistsCopy, lang: PortalLang) {
  if (schedule.frequency === 'DAILY') return t.everyDay;
  if (schedule.frequency === 'ONCE') return t.once(dayLabel(schedule.startDate, lang));
  const days = [...schedule.weekdays].sort((a, b) => a - b);
  if (days.join() === '1,2,3,4,5') return t.weekdays;
  if (days.join() === '0,6') return t.weekends;
  return [...days.filter(d => d !== 0), ...days.filter(d => d === 0)].map(d => shortDay(d, lang)).join(', ');
}
/** The server plans 30 days ahead; a repeating checklist whose next day is inside that window needs topping up. */
export function needsDays(template: {archived: boolean; nextDate: string | null}, todayDate: string) {
  return !template.archived && template.nextDate !== null && template.nextDate <= addDays(todayDate, 30);
}

/** Whitespace collapsed and control and format characters removed, as the server stores it. */
export function clean(text: string, multiline = false) {
  // eslint-disable-next-line no-control-regex
  const stripped = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁠-⁤﻿]/g, '');
  return multiline
    ? stripped.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    : stripped.replace(/\s+/g, ' ').trim();
}
export type DraftProblem = 'title' | 'place' | 'person' | 'items' | 'itemTooLong' | 'weekdays' | 'note';
export function draftProblems(d: TaskDraft): DraftProblem[] {
  const found: DraftProblem[] = [];
  if (!d.title || d.title.length > 120) found.push('title');
  if (!d.locationId) found.push('place');
  if (!d.assigneeId) found.push('person');
  if (d.checklist.length === 0 || d.checklist.length > 30) found.push('items');
  if (d.checklist.some(i => !i.label || i.label.length > 120)) found.push('itemTooLong');
  if (d.schedule.frequency === 'WEEKLY' && d.schedule.weekdays.length === 0) found.push('weekdays');
  if (d.description.length > 2000) found.push('note');
  return found;
}

export function problemText(problem: ChecklistProblem, t: ChecklistsCopy, owner: boolean) {
  const p = t.problems;
  return problem === 'denied' ? (owner ? p.deniedOwner : p.deniedEmployee) : p[problem];
}
/** Offline and unconfirmed are amber (try again); a refusal is red. */
export const problemTone = (problem: ChecklistProblem): 'amber' | 'red' => problem === 'offline' || problem === 'unconfirmed' || problem === 'unavailable' ? 'amber' : 'red';

/** Sends one command and settles it: an answer that never came is looked up once by its operation ID, never guessed. */
export async function settle(command: StaffTaskCommand,
  send: (c: StaffTaskCommand) => Promise<TaskCommandResult>,
  lookup: (authority: string, operationId: string, c: StaffTaskCommand) => Promise<TaskCommandResult>,
  online: () => boolean = () => typeof navigator === 'undefined' || navigator.onLine,
): Promise<{ok: true; revision: number; more: boolean} | {ok: false; problem: ChecklistProblem}> {
  if (!online()) return {ok: false, problem: 'offline'};
  let result = await send(command), looked = false;
  if (result.status === 'outcome_unknown') {
    looked = true;
    if (!online()) return {ok: false, problem: 'offline'};
    result = await lookup(command.authority, command.operationId, command);
  }
  switch (result.status) {
    case 'committed': return {ok: true, revision: result.revision, more: 'more' in result ? !!result.more : false};
    case 'conflict': return {ok: false, problem: 'changed'};
    case 'blocked': return {ok: false, problem: 'denied'};
    case 'invalid': return {ok: false, problem: 'invalid'};
    // A lookup that couldn't be read leaves the change unconfirmed; a refusal to save is "try again".
    case 'unavailable': return {ok: false, problem: looked ? 'unconfirmed' : 'unavailable'};
    case 'outcome_unknown': return {ok: false, problem: 'unconfirmed'};
    default: return {ok: false, problem: online() ? 'unconfirmed' : 'offline'};
  }
}
