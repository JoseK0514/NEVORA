import * as ReactActual from 'react' with {rstest: 'importActual'};
import type {ReactElement, ReactNode} from 'react';
import {afterEach, beforeEach, expect, it, rs} from '@rstest/core';
const host = rs.hoisted(() => ({
  cursor: 0,
  slots: [] as {value: unknown}[],
  effects: [] as (() => void | (() => void))[],
}));
const api = rs.hoisted(() => ({read: rs.fn(), policies: rs.fn(), send: rs.fn()}));
rs.mock('react', () => ({
  ...ReactActual,
  useState: (initial: unknown) => {
    const i = host.cursor++;
    const slot =
      host.slots[i] ??
      (host.slots[i] = {
        value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
      });
    return [
      slot.value,
      (v: unknown) => {
        slot.value = typeof v === 'function' ? (v as (old: unknown) => unknown)(slot.value) : v;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const i = host.cursor++;
    return (host.slots[i] ?? (host.slots[i] = {value: {current: initial}})).value;
  },
  useEffect: (effect: () => void | (() => void)) => host.effects.push(effect),
}));
rs.mock('@/lib/workforce/pto-accrual-client', () => ({
  readAccruals: api.read,
  sendAccrual: api.send,
}));
rs.mock('@/lib/workforce/pto-client', () => ({readPolicies: api.policies}));
import {AccrualScreen, AccrualNotice, AccrualAmounts} from './accrual-screen';
const id = '11111111-1111-4111-8111-111111111111',
  vacation = '22222222-2222-4222-8222-222222222222',
  sick = '33333333-3333-4333-8333-333333333333';
const entries = [
  {
    policyCode: 'SICK',
    policyId: sick,
    qualifyingMinutes: 7800,
    awardMinutes: 480,
    changeMinutes: 480,
    ledgerEntryId: null,
  },
  {
    policyCode: 'VACATION',
    policyId: vacation,
    qualifyingMinutes: 7800,
    awardMinutes: 360,
    changeMinutes: 360,
    ledgerEntryId: null,
  },
];
const operation = {
  operationId: id,
  employeeId: 'fictional',
  employeeName: 'Fictional Person',
  startDate: '2026-01-01',
  endDate: '2026-01-31',
  revision: 1,
  current: true,
  receipts: [] as unknown[],
};
const evidence = {
  reference: 'review',
  coverage: 'STANDARD',
  windowMethod: 'HIRE_ANNIVERSARY',
  vacationVestsOn: '2026-01-01',
  openingBalancesReconciled: true,
  unresolvedTime: false,
  regularMinutes: 7800,
  overtimeMinutes: 0,
  paidBreakMinutes: 0,
  vacationUsedMinutes: 0,
  sickUsedMinutes: 0,
  catastrophicLeaveMinutes: 0,
  day: {kind: 'FIXED', minutes: 480},
};
const ready = {kind: 'ready', entries, vacationDeferred: false};
function draw(operationId = id) {
  host.cursor = 0;
  host.effects = [];
  return AccrualScreen({operationId});
}
function nodes(v: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(v)) return v.flatMap(nodes);
  if (!v || typeof v !== 'object' || !('props' in v)) return [];
  const n = v as ReactElement<Record<string, unknown>>;
  return [n, ...nodes(n.props.children as ReactNode)];
}
const all = () => nodes(draw());
const result = () =>
  all().find(n => n.type === AccrualNotice)?.props.result as {kind: string} | undefined;
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const formData = globalThis.FormData;
beforeEach(() => {
  host.cursor = 0;
  host.slots = [];
  host.effects = [];
  rs.resetAllMocks();
  api.policies.mockResolvedValue({
    kind: 'ready',
    policies: [
      {code: 'SICK', id: sick, enabled: true, revision: 1, label: 'Sick'},
      {code: 'VACATION', id: vacation, enabled: true, revision: 1, label: 'Vacation'},
    ],
  });
  api.read.mockResolvedValue({kind: 'ready', operations: [operation]});
  api.send.mockResolvedValue(ready);
  rs.stubGlobal(
    'FormData',
    class extends formData {
      constructor() {
        super();
        for (const [k, v] of Object.entries({
          reference: 'review',
          coverage: 'STANDARD',
          windowMethod: 'HIRE_ANNIVERSARY',
          vacationVestsOn: '2026-01-01',
          opening: 'on',
          classified: 'on',
          regularMinutes: '7800',
          overtimeMinutes: '0',
          paidBreakMinutes: '0',
          vacationUsedMinutes: '0',
          sickUsedMinutes: '0',
          catastrophicLeaveMinutes: '0',
          dayKind: 'FIXED',
          dayMinutes: '480',
          vacation,
          sick,
        }))
          this.set(k, v);
      }
    },
  );
});
afterEach(() => {
  rs.unstubAllGlobals();
});
async function mount() {
  draw();
  host.effects.at(-1)!();
  await flush();
}
async function preview() {
  const form = all()
    .filter(n => n.type === 'form')
    .at(-1)!;
  await (form.props.onSubmit as (e: unknown) => Promise<void>)({
    preventDefault() {},
    currentTarget: {},
  });
}
async function post() {
  const button = all().find(n => n.type === 'button' && 'aria-busy' in n.props)!;
  await (button.props.onClick as () => Promise<void>)();
  await flush();
}
async function recover() {
  const button = all().find(
    n => n.type === 'button' && n.props.children === 'Check recorded result',
  )!;
  await (button.props.onClick as () => Promise<void>)();
  await flush();
}
it('places the find and preview submit buttons in actions available at phone widths', async () => {
  await mount();
  const actions = all().filter(node => node.props.className === 'pto-accrual-actions');
  const buttons = actions.flatMap(action => nodes(action.props.children as ReactNode))
    .filter(node => node.type === 'button' && node.props.type === 'submit');
  expect(buttons.map(button => button.props.children)).toEqual(['Find finalized timecards', 'Preview accrual']);
});
it('automatically reads the authoritative operation after posting instead of leaving not-posted data', async () => {
  await mount();
  await preview();
  api.send.mockResolvedValue({kind: 'saved', entries, vacationDeferred: false});
  api.read.mockResolvedValue({
    kind: 'ready',
    operations: [{...operation, receipts: entries.map(e => ({...e, evidence}))}],
  });
  await post();
  expect(api.read).toHaveBeenCalledTimes(2);
  expect(result()?.kind).toBe('saved');
  expect(
    all()
      .filter(n => n.type === AccrualAmounts)
      .some(n => (n.props.entries as unknown[]).length === 2),
  ).toBe(true);
});
it('does not treat a pre-existing partial receipt as confirmation of an unknown two-policy post', async () => {
  api.read.mockResolvedValue({
    kind: 'ready',
    operations: [{...operation, receipts: [{...entries[0], evidence}]}],
  });
  await mount();
  await preview();
  api.send.mockResolvedValue({kind: 'unknown'});
  await post();
  await recover();
  expect(result()?.kind).toBe('unknown');
  api.read.mockResolvedValue({
    kind: 'ready',
    operations: [{...operation, receipts: entries.map(e => ({...e, evidence}))}],
  });
  await recover();
  expect(result()).toBeUndefined();
});
it('clears sensitive receipts and preview on an access refusal', async () => {
  await mount();
  await preview();
  api.send.mockResolvedValue({kind: 'denied'});
  await post();
  expect(result()?.kind).toBe('denied');
  expect(all().filter(n => n.type === AccrualAmounts)).toHaveLength(0);
});
it('replacement deep-link reads survive StrictMode cleanup and ignore the earlier response', async () => {
  let firstResolve: (v: unknown) => void = () => {};
  api.read.mockReturnValueOnce(
    new Promise(resolve => {
      firstResolve = resolve;
    }),
  );
  draw();
  const cleanup = host.effects.at(-1)!();
  if (typeof cleanup === 'function') cleanup();
  draw(vacation);
  host.effects.at(-1)!();
  await flush();
  firstResolve({kind: 'ready', operations: [operation]});
  await flush();
  expect(api.read).toHaveBeenCalledTimes(2);
  // The selected identity belongs to the replacement route, not the discarded first request.
  const select = all().find(n => n.props.id === 'accrual-operation');
  expect(select?.props.value).toBe(vacation);
});

it('keeps the selected source operation in the address before preview or posting', async () => {
  await mount();
  const replaceState = rs.fn();
  rs.stubGlobal('window', {history: {state: null, replaceState}});
  const select = all().find(n => n.props.id === 'accrual-operation')!;
  (select.props.onChange as (event: unknown) => void)({target: {value: id}});
  expect(replaceState).toHaveBeenCalledWith(
    null,
    '',
    `/app/settings/time-off/accrual?operation=${id}`,
  );
  expect(api.send).not.toHaveBeenCalled();
});

it('removes the old employee’s posting action and receipt URL when a new search is invalid', async () => {
  await mount();
  await preview();
  expect(result()?.kind).toBe('ready');
  const replaceState=rs.fn();
  rs.stubGlobal('window',{history:{state:null,replaceState}});
  const find=all().find(node=>node.type==='form')!;
  await (find.props.onSubmit as (e:unknown)=>Promise<void>)({preventDefault(){},currentTarget:{}});
  expect(all().some(node=>node.type==='button'&&'aria-busy' in node.props)).toBe(false);
  expect(result()).toBeUndefined();
  expect(replaceState).toHaveBeenCalledWith(null,'','/app/settings/time-off/accrual');
});
