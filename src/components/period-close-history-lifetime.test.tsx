rs.mock('@/lib/i18n/portal-lang', () => ({ usePortalLang: () => 'en' }));
import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
const host = rs.hoisted(() => ({ cursor: 0, mounted: false, slots: [] as { value: unknown }[], effects: [] as (() => void | (() => void))[] }));
rs.mock('react',  () => ({ ...rstestOriginal0,
  useState: (initial: unknown) => { const i = host.cursor++; const slot = host.slots[i] ?? (host.slots[i] = { value: initial }); return [slot.value, (next: unknown) => { slot.value = next; }]; },
  useRef: (initial: unknown) => { const i = host.cursor++; return (host.slots[i] ?? (host.slots[i] = { value: { current: initial } })).value; },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => { if (!host.mounted) host.effects.push(effect); },
}));
import { PeriodCloseHistory } from './period-close-history';
const period = { startDate: '2026-09-21', endDate: '2026-09-27' };
const body = () => ({ state: 'ready', result: { period, events: [{ id: 'event-1', manifestId: 'manifest-1', kind: 'ARTIFACT_SERVED', payload: { filename: 'PRIVATE-file.csv' }, actorId: 'PRIVATE-actor', createdAt: '2026-09-28' }], nextCursor: null as string | null, coverage: { kind: 'PAGE', order: 'createdAt DESC, id DESC', totalEvents: 1, returnedEvents: 1, hasMore: false, complete: true, through: { at: '2026-09-28', id: 'event-1' } } } });
let cleanup: void | (() => void);
function render() { host.cursor = 0; return PeriodCloseHistory({ period, actorId: 'OWNER' }); }
function nodes(v: ReactNode): ReactElement<Record<string, unknown>>[] { if (Array.isArray(v)) return v.flatMap(nodes); if (!v || typeof v !== 'object' || !('props' in v)) return []; const n = v as ReactElement<Record<string, unknown>>; return [n, ...nodes(n.props.children as ReactNode)]; }
const html = () => renderToStaticMarkup(render());
function load(label = 'Load history') { const button = nodes(render()).find(n => n.type === 'button' && n.props.children === label); return (button!.props.onClick as () => unknown)(); }
async function mount() { render(); host.mounted = true; cleanup = host.effects[0](); }
const flush = () => rs.advanceTimersByTimeAsync(0);
beforeEach(() => { host.cursor = 0; host.mounted = false; host.slots = []; host.effects = []; rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); rs.stubGlobal('window', new EventTarget()); rs.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' })); rs.stubGlobal('navigator', { onLine: true }); });
afterEach(() => { cleanup?.(); cleanup = undefined; rs.unstubAllGlobals(); rs.useRealTimers(); });

it.each(['offline-blur', 'offline', 'pagehide', 'hidden'])('%s withdraws history and fences a pending response', async event => {
  let resolve!: (value: Response) => void;
  rs.stubGlobal('fetch', () => new Promise<Response>(r => { resolve = r; }));
  await mount(); load(); await flush();
  if (event === 'hidden') { Object.assign(document, { visibilityState: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); } else if (event === 'offline-blur') { Object.assign(navigator,{onLine:false}); window.dispatchEvent(new Event('blur')); } else window.dispatchEvent(new Event(event));
  resolve(Response.json(body())); await flush();
  expect(html()).not.toContain('PRIVATE'); expect(html()).toContain('History paused');
});
it('counts transit against the request-start deadline and never restores an expired response', async () => {
  let resolve!: (value: Response) => void;
  rs.stubGlobal('fetch', () => new Promise<Response>(r => { resolve = r; }));
  await mount(); load(); await rs.advanceTimersByTimeAsync(15001); resolve(Response.json(body())); await flush();
  expect(html()).not.toContain('PRIVATE'); expect(html()).toContain('History expired');
});
it('withdraws accepted history at its request-start lifetime', async () => {
  rs.stubGlobal('fetch', async () => Response.json(body())); await mount(); load(); await flush();
  expect(html()).toContain('PRIVATE'); await rs.advanceTimersByTimeAsync(15001);
  expect(html()).not.toContain('PRIVATE'); expect(html()).toContain('History expired');
});

it('hides expired rows but keeps an in-flight older page that renews the same history', async () => {
  const first = body();
  first.result.nextCursor = 'older';
  first.result.coverage = { ...first.result.coverage, totalEvents: 2, hasMore: true, complete: false };
  const older = body();
  older.result.events[0] = { ...older.result.events[0], id: 'event-2', payload: { filename: 'PRIVATE-older.csv' } };
  older.result.coverage.totalEvents = 2;
  let resolveOlder!: (value: Response) => void;
  rs.stubGlobal('fetch', rs.fn()
    .mockResolvedValueOnce(Response.json(first))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { resolveOlder = resolve; })));
  await mount(); load(); await flush();
  expect(html()).toContain('PRIVATE-file.csv');
  await rs.advanceTimersByTimeAsync(14000);
  load('Load older events'); await flush();
  await rs.advanceTimersByTimeAsync(1001);
  expect(html()).not.toContain('PRIVATE');
  expect(html()).toContain('aria-busy="true"');
  resolveOlder(Response.json(older)); await flush();
  expect(html()).toContain('PRIVATE-file.csv');
  expect(html()).toContain('PRIVATE-older.csv');
  await rs.advanceTimersByTimeAsync(14000);
  expect(html()).not.toContain('PRIVATE');
});
