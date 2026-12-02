"use client";
import {useActionCenter} from './manager-action-center';
import {paydayReview,type PaydayPeriod} from '@/lib/action-center/review-routing';
import type {ActionItem} from '@/lib/action-center/project';

/* Dec 2 UX review (Wave 1 F): Timecards says where approval is waiting. The count is Things to do's and Home's
 * (paydayReview over the same action-center read: the cards of an ended pay period this person may approve), so the three
 * never disagree. Display only: approving still runs through the period's own protected read. */

type Week = {startDate: string; endDate: string};
export type WaitingTimecards = {
  /** The earliest ended pay period with cards this person may approve: This week's line links there. */
  period: PaydayPeriod;
  /** False when some cards' review facts are missing, so the number is a lower bound ("At least 8"). */
  exact: boolean;
  /** The Last week tab's count: the cards waiting in the pay period that is exactly last week, else null. */
  lastWeek: number | null;
};

export function waitingTimecards(items: readonly ActionItem[], today: string, lastWeek: Week): WaitingTimecards | null {
  const review = paydayReview(items, today);
  const period = review.periods[0];
  if (!period) return null;
  const last = review.periods.find(entry => entry.startDate === lastWeek.startDate && entry.endDate === lastWeek.endDate);
  return {period, exact: review.exact, lastWeek: last ? last.count : null};
}

/** The waiting count for a Manager's or Owner's Timecards (off for anyone else, and before the workspace date is known).
 * It reads the current scope, so a Manager assigned to some locations counts only theirs, as the timecards list shows.
 * A refused or failed read shows no count, never a zero, and says nothing on the page (the period's own read reports). */
export function useWaitingTimecards(enabled: boolean, weekStart: string, actorId: string, today: string | undefined, lastWeek: Week): WaitingTimecards | null {
  const {snapshot, connection} = useActionCenter(weekStart, actorId, true, true, enabled && !!today);
  if (!enabled || !today || connection !== 'ready' || snapshot?.state !== 'ready') return null;
  return waitingTimecards(snapshot.items.filter(item => item.type === 'TIMECARD'), today, lastWeek);
}
