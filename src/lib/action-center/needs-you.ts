import type {ActionItem} from './project';
import {inboxSections} from './inbox';
import type {Today, TodayShift} from '../today/project';

/** F1: one "needs you" count for Home, the Inbox and every summary line.
 * It counts what a manager must act on today: shifts with no clock-in, the
 * action center's urgent items, people's requests and (Phase 3, MG-005) the
 * time corrections this person can decide today. Planning and setup work
 * (hour targets, deadlines, earlier coverage gaps) are listed, never counted. */
export type NeedsYou = {
  /** Published shifts today with no clock-in (started, or finished with no punches). */
  noClockIn: TodayShift[];
  /** Urgent, current action center items, requests included. */
  now: ActionItem[];
  /** Requests that are not already urgent. */
  requests: ActionItem[];
  /** Phase 3 (MG-005): time corrections that wait on this person and can be decided today. Counted. */
  corrections: ActionItem[];
  /** Current planning and setup items: listed, not counted. */
  planning: ActionItem[];
  /** Earlier this week: kept for the record, not counted. */
  past: ActionItem[];
  count: number;
};

/** Dec 2 decisions (Jose): before there is a team, nobody can fill an open shift, so a staffing need isn't counted.
 * "No team yet" is an Owner whose company has nobody active but them (Today's setup facts: the team counts the Owner).
 * Only an Owner can be signed in to such a company, and an Owner's Today is company-wide, so a Manager never matches. */
export function noTeamYet(today: Today | null | undefined, role: string | undefined) {
  return role === 'OWNER' && today?.state === 'ready' && !!today.setupProgress && today.setupProgress.teamSize <= 1;
}

export function needsYou(items: readonly ActionItem[], today: string | undefined, noClockIn: readonly TodayShift[] = [], localNow?: string,
  options: {noTeam?: boolean} = {}): NeedsYou {
  const sections = inboxSections([...items], today, localNow);
  const pick = (id: string) => sections.find(section => section.id === id)?.items ?? [];
  const urgent = pick('urgent'), requests = pick('requests'), rest = pick('exceptions');
  // Before there is a team, today's open shifts move to planning: still listed (Older items), never counted.
  const held = options.noTeam ? urgent.filter(item => item.type === 'COVERAGE_GAP') : [];
  const now = held.length ? urgent.filter(item => item.type !== 'COVERAGE_GAP') : urgent;
  const corrections = rest.filter(isOpenCorrection);
  return {
    noClockIn: [...noClockIn], now, requests, corrections, planning: [...held, ...rest.filter(item => !isOpenCorrection(item))], past: pick('past'),
    count: noClockIn.length + now.reduce((total, item) => total + itemWeight(item), 0) + requests.length + corrections.length,
  };
}

/** One meaning of open shift (Jose, Dec 2, 2026): an open shift is one place on a shift time nobody fills, so a shift time
 * that needs 2 more people is 2 open shifts, as the Schedule's week counts them. A shift time missing only its Lead or a
 * position is one thing to do. */
export function openShiftCount(items: readonly Pick<ActionItem, 'type' | 'openPlaces'>[]) {
  return items.reduce((total, item) => total + (item.type === 'COVERAGE_GAP' ? openPlacesOf(item) : 0), 0);
}
/** Places nobody fills on one coverage item: 0 for a shift time missing only its Lead or a position (a to-do, not an open
 * shift, matching the Schedule's week). Items without the figure (setup, older reads) count as one. */
export const openPlacesOf = (item: Pick<ActionItem, 'openPlaces'>) =>
  Number.isInteger(item.openPlaces) && item.openPlaces! >= 0 ? item.openPlaces! : 1;
const itemWeight = (item: Pick<ActionItem, 'type' | 'openPlaces'>) =>
  item.type === 'COVERAGE_GAP' && Number.isInteger(item.openPlaces) && item.openPlaces! > 1 ? item.openPlaces! : 1;

/** Independent-review identity is server data, never localized presentation. */
export const isOwnReview = (item: Pick<ActionItem, 'type' | 'review'>) => (item.type === 'TIMECARD' || item.type === 'TIME_CORRECTION') && item.review?.independentReviewRequired===true;

/** A correction that waits on this person: it can be approved or declined today, whatever its pay period. */
const isOpenCorrection = (item: ActionItem) => item.type === 'TIME_CORRECTION' && item.review?.actorMayReview===true;

/** The band's one summary line. Never blames: "no clock-in", not "missed". */
export function needsYouSentence(count: number) {
  if (count === 0) return 'Nothing needs you right now.';
  return `${count}\u00a0${count === 1 ? 'thing needs' : 'things need'} you today.`;
}

/** A count stays with its noun across line breaks. */
const plural = (n: number, one: string, many: string) => `${n}\u00a0${n === 1 ? one : many}`;

/** The Inbox line, naming each kind once: "3 shifts with no clock-in and 1 request need you." */
export function needsYouDetail(value: Pick<NeedsYou, 'noClockIn' | 'now' | 'requests' | 'count'>) {
  if (value.count === 0) return 'Nothing needs you right now.';
  const urgentRequests = value.now.filter(item => item.category === 'requests').length;
  const parts = [
    value.noClockIn.length ? plural(value.noClockIn.length, 'shift with no clock\u2011in', 'shifts with no clock\u2011in') : '',
    // F8: name the kind when every urgent item is the same kind.
    value.now.length - urgentRequests
      ? value.now.every(item => item.type === 'COVERAGE_GAP' && openPlacesOf(item) > 0) ? plural(openShiftCount(value.now), 'open shift', 'open shifts') : plural(value.now.length - urgentRequests, 'urgent item', 'urgent items')
      : '',
    value.requests.length + urgentRequests ? plural(value.requests.length + urgentRequests, 'request', 'requests') : '',
  ].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${list} ${value.count === 1 ? 'needs' : 'need'} you.`;
}
