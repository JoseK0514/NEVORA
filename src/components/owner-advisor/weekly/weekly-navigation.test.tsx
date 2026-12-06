import * as React from 'react' with { rstest: 'importActual' };
import { afterEach, beforeAll, beforeEach, expect, it, rs } from '@rstest/core';
import { automaticWeek } from '@/test/fixtures/automatic-week';
import { compareWeeklyPlans } from '@/lib/owner-advisor/weekly-plan.server';
import type { WeeklyCommand, WeeklyPlanReview, WeeklyResult } from '@/lib/owner-advisor/weekly-contracts';
import type { WeeklyOutcome } from '@/lib/owner-advisor/weekly-client';
import { WeeklyPage } from './weekly-page';

type Effect = () => void | (() => void);
// Replay changes to this page's search parameters without a router, network or clock tick.
const host = rs.hoisted(() => ({
  cursor: 0, slots: [] as { value: unknown }[], effects: [] as Effect[],
  cleanups: [] as (() => void)[], router: { push: rs.fn() },
}));
rs.mock('react', () => ({
  ...React,
  useRef(initial: unknown) {
    const index = host.cursor++;
    return (host.slots[index] ??= { value: { current: initial } }).value;
  },
  useState(initial: unknown) {
    const index = host.cursor++;
    const slot = host.slots[index] ??= { value: typeof initial === 'function' ? initial() : initial };
    return [slot.value, (next: unknown) => { slot.value = typeof next === 'function' ? next(slot.value) : next; }];
  },
  useMemo: (factory: () => unknown) => factory(),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: Effect) => { host.effects.push(effect); },
  useLayoutEffect: (effect: Effect) => { host.effects.push(effect); },
}));
rs.mock('next/navigation', () => ({ useRouter: () => host.router }));
rs.mock('../lang', () => ({ useAdvisorLang: () => 'en' }));

const requests: { command: WeeklyCommand; finish: (outcome: WeeklyOutcome) => void }[] = [];
const send = (command: WeeklyCommand) => new Promise<WeeklyOutcome>(finish => requests.push({ command, finish }));
let fixture: Awaited<ReturnType<typeof compareWeeklyPlans>>;
beforeAll(async () => {
  const input = automaticWeek();
  fixture = await compareWeeklyPlans(input, {
    weekStart: input.weekStart, observedAt: new Date().toISOString(), sourceVersion: 'a'.repeat(64),
    contextDigest: 'b'.repeat(64), validUntil: null,
  }, new AbortController().signal);
  expect(fixture.reviews[0].review.applyEligible).toBe(true);
});
beforeEach(() => {
  host.slots = []; requests.length = 0;
  rs.useFakeTimers();
  rs.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
  rs.stubGlobal('document', Object.assign(new EventTarget(), {
    visibilityState: 'visible', hasFocus: () => true, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null,
  }));
  rs.stubGlobal('navigator', { onLine: true });
});
afterEach(() => { host.cleanups.splice(0).forEach(cleanup => cleanup()); rs.useRealTimers(); rs.unstubAllGlobals(); });

function render(id: string | null) {
  host.cleanups.splice(0).forEach(cleanup => cleanup());
  host.cursor = 0;
  const page = WeeklyPage({ reviewId: id, send, locations: [], currentWeek: fixture.comparison.weekStart,
    timeZone: 'America/Puerto_Rico', weeklyEnabled: true });
  for (const effect of host.effects.splice(0)) {
    const cleanup = effect();
    if (cleanup) host.cleanups.push(cleanup);
  }
  return page;
}
function propsWith<T>(tree: React.ReactNode, property: string): T | undefined {
  for (const node of React.Children.toArray(tree)) {
    if (!React.isValidElement<Record<string, unknown>>(node)) continue;
    if (property in node.props) return node.props as T;
    const found = propsWith<T>(node.props.children as React.ReactNode, property);
    if (found) return found;
  }
}
const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const receipt = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const flush = async () => { rs.runAllTicks(); await Promise.resolve(); await Promise.resolve(); };
const plan = (id: string) => ({ ...fixture.reviews[0].review, id });
function result(fields: Partial<WeeklyResult>): WeeklyOutcome {
  return { kind: 'result', receivedAt: Date.now(), result: {
    state: 'ready', review: null, comparison: null, receipt: null, progress: null, readReceiptId: null,
    observedAt: new Date().toISOString(), authority: 'fictional-owner', validForMs: 15000, ...fields,
  } };
}
type ReviewProps = {
  review: { result: WeeklyResult } | null; outcome: { result: WeeklyResult } | null; acknowledged: boolean;
  setAcknowledged: (value: boolean) => void; onApprove: (plan: WeeklyPlanReview, receipt: string) => void; onDecline: (id: string) => void;
};
const reviewAt = (id: string) => propsWith<ReviewProps>(render(id), 'onApprove')!;
type FormProps = { busy: boolean; onCompare: () => void; setWeek: (week: string) => void };
const form = () => propsWith<FormProps>(render(null), 'onCompare')!;

it.each(['apply', 'decline'])('keeps only B visible and sends %s for B after the late read for A', async action => {
  render(a); await flush();
  render(b); await flush();
  expect(requests.map(r => r.command)).toMatchObject([{ op: 'read_week_plan', reviewId: a }, { op: 'read_week_plan', reviewId: b }]);
  requests[1].finish(result({ review: plan(b), readReceiptId: receipt })); await flush();
  reviewAt(b).setAcknowledged(true);
  requests[0].finish(result({ review: plan(a), readReceiptId: receipt })); await flush();
  const view = reviewAt(b), displayed = view.review?.result.review;
  expect(displayed?.id).toBe(b);
  expect(view.acknowledged).toBe(true);
  if (action === 'apply') view.onApprove(displayed!, receipt); else view.onDecline(displayed!.id);
  expect(requests[2].command).toMatchObject({ op: action === 'apply' ? 'apply_week_plan' : 'decline_week_plan', reviewId: b });
});

it('does not render or act on A during the first render of the new B address', async () => {
  render(a); await flush(); requests[0].finish(result({ review: plan(a), readReceiptId: receipt })); await flush();
  reviewAt(a).setAcknowledged(true);
  const old = reviewAt(a);
  const arriving = reviewAt(b);
  expect(arriving.review).toBeNull();
  old.onApprove(old.review!.result.review!, receipt); old.onDecline(a);
  await flush();
  expect(requests.map(r => r.command.op)).toEqual(['read_week_plan', 'read_week_plan']);
});

it('ignores the late fallback check of a review after moving to the next option', async () => {
  render(a); await flush(); requests[0].finish({ kind: 'conflict' }); await flush();
  expect(requests[1].command).toMatchObject({ op: 'check_week_plan', reviewId: a });
  render(b); await flush(); requests[2].finish(result({ review: plan(b), readReceiptId: receipt })); await flush();
  requests[1].finish(result({ state: 'declined' })); await flush();
  const current = reviewAt(b);
  expect(current.outcome).toBeNull();
  expect(current.review?.result.review?.id).toBe(b);
});

it('withholds the previous comparison and ignores its delayed lease renewal during a new comparison', async () => {
  form().onCompare();
  const first = fixture.comparison, newer = { ...first, weekStart: '2026-10-12' };
  requests[0].finish(result({ comparison: first })); await flush();
  expect(propsWith<{ data: typeof first }>(render(null), 'data')?.data).toEqual(first);
  await rs.advanceTimersByTimeAsync(10500);
  expect(requests[1].command.requestId).toBe(requests[0].command.requestId);
  form().setWeek(newer.weekStart); form().onCompare();
  expect(requests[2].command).toMatchObject({ op: 'compare_week', weekStart: newer.weekStart });
  expect(form().busy).toBe(true);
  expect(propsWith(render(null), 'data')).toBeUndefined();
  requests[2].finish(result({ comparison: newer })); await flush();
  requests[1].finish(result({ comparison: first })); await flush();
  expect(propsWith<{ data: typeof first }>(render(null), 'data')?.data).toEqual(newer);
});
