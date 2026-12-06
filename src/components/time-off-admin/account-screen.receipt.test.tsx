import * as actualReact from 'react' with {rstest: 'importActual'};
import {isValidElement, type ReactNode} from 'react';
import {afterEach, expect, it, rs} from '@rstest/core';
import {AccountScreen, type AccountScreenProps} from './account-screen';
import {BState} from '@/components/owner-b/b-kit';
import {CorpRow} from '@/components/corp/corp';
import type {PostCommand, PtoAccount} from '@/lib/workforce/pto-client';

const react = rs.hoisted(() => ({
  cursor: 0,
  slots: [] as Array<{value: unknown}>,
}));
rs.mock('react', () => ({
  ...actualReact,
  useState(initial: unknown) {
    const i = react.cursor++;
    const slot = react.slots[i] ?? (react.slots[i] = {value: initial});
    return [slot.value, (next: unknown) => {
      slot.value = typeof next === 'function' ? next(slot.value) : next;
    }];
  },
  useRef: (current: unknown) => ({current}),
  useEffect: () => {},
  useMemo: (f: () => unknown) => f(),
  useCallback: (f: unknown) => f,
}));
rs.mock('@/components/owner-b/use-owner-lang', () => ({useViewLang: (lang: string) => lang ?? 'en'}));

const policy = {id: 'p1', code: 'VACATION', label: 'Vacation', enabled: true, revision: 1,
  fullDayMinutes: 480, earnedMinutesPer100Hours: 0, carryoverCapMinutes: 0};
function account(minutes: number): PtoAccount {
  return {employeeId: 'E1', balances: [{...policy, balanceMinutes: minutes}], entries: [], historyTruncated: false};
}
const initial: AccountScreenProps = {employeeId: 'E1', name: 'Ana Torres', firstName: 'Ana', actorId: 'owner-a',
  actors: {}, backHref: '/app/employees/E1', today: '2026-11-28', initial: {
    step: 'review', draft: {code: policy.code, mode: 'add', date: '2026-11-28', amount: '1', note: 'Hours reconciled'},
    load: {state: 'ready', data: {account: account(480), policies: [policy]}},
  }};

function flatten(node: ReactNode): Array<{type: unknown; props: Record<string, unknown>}> {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!isValidElement<{children?: ReactNode; footer?: ReactNode}>(node)) return [];
  return [node, ...flatten(node.props.children), ...flatten(node.props.footer)];
}
function draw(lang: 'en' | 'es' = 'en') {
  react.cursor = 0;
  return flatten(AccountScreen({...initial, lang}));
}
function save(lang: 'en' | 'es' = 'en') {
  const button = draw(lang).find(n => n.props.children === (lang === 'es' ? 'Guardar cambio' : 'Save change'));
  (button!.props.onClick as () => void)();
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const json = (body: unknown, status = 200) => Response.json(body, {status});
afterEach(() => { react.slots = []; rs.unstubAllGlobals(); });

it('uses the committed balance after an overlapping change and only retries the read if history fails to refresh', async () => {
  // Both Owners review an 8 h balance. The other Owner adds 2 h while this 1 h adjustment is in flight.
  let ledger = 480;
  let commit!: () => void;
  let finishRead!: (reply: Response) => void;
  const posted: PostCommand[] = [];
  let accountReads = 0;
  rs.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const command: PostCommand = JSON.parse(String(init.body));
      posted.push(command);
      await new Promise<void>(resolve => { commit = resolve; });
      ledger += command.quantity;
      return json({state: 'saved', receipt: {operationId: command.operationId, balanceMinutes: ledger}});
    }
    if (url.endsWith('/settings')) return json({state: 'ready', data: {policies: [policy]}});
    if (++accountReads === 1) return new Promise<Response>(resolve => { finishRead = resolve; });
    return json({state: 'ready', data: account(ledger)});
  });
  save();
  ledger += 120;
  commit();
  await settle();
  const receipt = () => draw().find(n => n.type === BState && n.props.kind === 'done')?.props.line;
  expect(receipt()).toContain('11 h');
  expect(draw().filter(n => n.type === CorpRow && n.props.value === '8 h')).toHaveLength(0);
  finishRead(json({state: 'unavailable'}, 503));
  await settle();
  expect(receipt()).toContain('11 h');
  const failure = draw().find(n => n.type === BState && n.props.kind === 'failed');
  expect(failure?.props.title).toBe('Balances and history didn’t load');
  const retry = failure!.props.action as {onClick: () => void};
  // Another committed change may precede the retry. The receipt still describes this transaction.
  ledger += 60;
  retry.onClick();
  await settle();
  expect(receipt()).toBe('This change brought the Vacation balance to 11 h.');
  expect(draw().filter(n => n.type === CorpRow && n.props.value === '12 h')).toHaveLength(1);
  expect(posted).toHaveLength(1);
  expect(posted[0]).toMatchObject({employeeId: 'E1', policyCode: 'VACATION', quantity: 60});
});

it('does not invent a balance for a matching receipt without minutes or retain it after authority is lost', async () => {
  let finishRead!: (reply: Response) => void;
  rs.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') return json({state: 'saved', receipt: {operationId: JSON.parse(String(init.body)).operationId}});
    if (url.endsWith('/settings')) return json({state: 'ready', data: {policies: [policy]}});
    return new Promise<Response>(resolve => { finishRead = resolve; });
  });
  save('es');
  await settle();
  const receipt = draw('es').find(n => n.type === BState && n.props.kind === 'done');
  expect(receipt?.props.title).toBe('Se actualizó el balance');
  expect(receipt?.props.line).toBeUndefined();
  finishRead(json({state: 'unavailable'}, 403));
  await settle();
  expect(draw('es').filter(n => n.type === BState && n.props.kind === 'done')).toHaveLength(0);
});
