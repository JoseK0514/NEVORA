import * as originalReact from 'react' with { rstest: 'importActual' };
import { Children, isValidElement, type JSXElementConstructor, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import { nativeCapabilities, nativeRun } from '../payroll/native-ui-fixture.test-support';
import { PayrollImportFlow } from './import-flow';
import { AddFileStep, ConfirmStep, MatchStep, ReviewStep } from './import-views';
import { StepActions } from './flow-kit';
import { CSV, CSV_HEAD, ROSTER, RUN, SOURCE } from './test-support';

// Exercise the page callbacks in the unit runner without a browser or a payroll service.
const hooks = rs.hoisted(() => ({
  slots: [] as unknown[], index: 0, effects: [] as (() => void | (() => void))[],
}));
rs.mock('react', () => ({
  ...originalReact,
  useState(initial: unknown) {
    const i = hooks.index++;
    if (!(i in hooks.slots)) hooks.slots[i] = typeof initial === 'function' ? initial() : initial;
    return [hooks.slots[i], (next: unknown) => {
      hooks.slots[i] = typeof next === 'function' ? next(hooks.slots[i]) : next;
    }];
  },
  useRef(initial: unknown) {
    const i = hooks.index++;
    return hooks.slots[i] ??= { current: initial };
  },
  useEffect(effect: () => void | (() => void)) { hooks.effects.push(effect); },
  useMemo: (compute: () => unknown) => compute(),
  useCallback: (callback: unknown) => callback,
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}));

function render() {
  hooks.index = 0;
  hooks.effects = [];
  return PayrollImportFlow({ runId: RUN.id, recoveryScope: 'fictional-owner', actorId: 'owner' });
}

function component<P extends object>(type: JSXElementConstructor<P>): P {
  function find(node: ReactNode): P | undefined {
    if (!isValidElement<{ children?: ReactNode }>(node)) return;
    if (node.type === type) return node.props as P;
    for (const child of Children.toArray(node.props.children)) {
      const found = find(child);
      if (found) return found;
    }
  }
  const props = find(render());
  if (!props) throw new Error('Expected step or action is unavailable');
  return props;
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const file = (name: string, content = CSV) => new File([content], name);
function pendingFile(name: string) {
  const pending = file(name);
  const read = Promise.withResolvers<ArrayBuffer>();
  rs.spyOn(pending, 'arrayBuffer').mockReturnValue(read.promise);
  return { file: pending, finish: () => read.resolve(new TextEncoder().encode(CSV).buffer), fail: () => read.reject(new Error('unreadable')) };
}

let cleanup: (() => void)[] = [];
beforeEach(async () => {
  hooks.slots = [];
  rs.stubGlobal('window', new EventTarget());
  rs.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: () => null }));
  rs.stubGlobal('navigator', { onLine: true });
  rs.stubGlobal('requestAnimationFrame', () => 0);
  const envelope = { version: 'PAYROLL_API_V1', capabilities: nativeCapabilities };
  const responses: Record<string, unknown> = {
    '/api/payroll/runs': { ...envelope, jobs: [], runs: [nativeRun({ ...RUN, nativeCalculation: undefined })] },
    '/api/payroll/settings': { ...envelope, revisions: [], exceptions: [], grants: [], futureDraftImpact: [], employees: ROSTER },
    '/api/company-access/operational-authority': { state: 'ready', role: 'OWNER', employeeId: 'owner', source: 'OWNER_ROLE',
      scope: { mode: 'COMPANY', locationIds: [] }, scopeRevision: 1, authority: 'fictional', locations: [], observedAt: new Date().toISOString(), validForMs: 15000 },
  };
  rs.stubGlobal('fetch', async (url: string) => Response.json(responses[url]));
  render();
  cleanup = hooks.effects.map(effect => effect()).filter((fn): fn is () => void => typeof fn === 'function');
  await settle();
});
afterEach(() => { cleanup.forEach(fn => fn()); rs.restoreAllMocks(); rs.unstubAllGlobals(); });

it('removes the previous preview when replacement fails and accepts a later valid file', async () => {
  component(AddFileStep).onFile(file('A.csv'));
  await settle();
  component(AddFileStep).onSource(SOURCE);
  expect(component(StepActions).primary?.why).toBeNull();

  component(AddFileStep).onFile(file('B.csv', 'bad header'));
  await settle();
  expect(component(AddFileStep).problem).toBeTruthy();
  expect(component(AddFileStep).draft).toBeNull();
  expect(component(StepActions).primary?.why).toBeTruthy();

  component(AddFileStep).onFile(file('C.csv'));
  await settle();
  expect(component(AddFileStep).draft?.fileName).toBe('C.csv');
  expect(component(AddFileStep).problem).toBeNull();
  expect(component(AddFileStep).source).toEqual({ sourceName: '', sourceReference: '' });
  component(AddFileStep).onSource(SOURCE);
  expect(component(StepActions).primary?.why).toBeNull();
});

it.each(['finish', 'fail'] as const)('ignores an older file read that completes late (%s)', async outcome => {
  const slow = pendingFile('A.csv');
  component(AddFileStep).onFile(slow.file);
  component(AddFileStep).onFile(file('B.csv'));
  await settle();
  slow[outcome]();
  await settle();
  expect(component(AddFileStep).draft?.fileName).toBe('B.csv');
  expect(component(AddFileStep).problem).toBeNull();
});

it('clears the prior matches and missing-person decisions before reading the replacement', async () => {
  const sameRosterRows = file('A.csv', [CSV_HEAD, 'ana-r,20,0,0,20'].join('\n'));
  component(AddFileStep).onFile(sameRosterRows);
  await settle();
  component(AddFileStep).onSource(SOURCE);
  component(StepActions).primary?.onClick?.();
  for (const person of component(MatchStep).review.missing) component(MatchStep).onDisposition(person.id, 'LEFT_OUT');
  component(StepActions).primary?.onClick?.();
  expect(component(ReviewStep).review.zero).toHaveLength(3);
  const firstReview = component(ReviewStep);
  firstReview.onCorrect(firstReview.rows[0], 'net', '1900');
  expect(component(ReviewStep).review.corrected).toBe(1);
  component(StepActions).secondary?.onClick?.();
  component(StepActions).secondary?.onClick?.();

  const replacement = pendingFile('B.csv');
  component(AddFileStep).onFile(replacement.file);
  expect(component(AddFileStep).reading).toBe(true);
  expect(component(AddFileStep).draft).toBeNull();
  expect(component(StepActions).primary?.why).toBeTruthy();
  replacement.finish();
  await settle();
  component(AddFileStep).onSource(SOURCE);
  component(StepActions).primary?.onClick?.();
  const secondMatch = component(MatchStep);
  expect(secondMatch.review.undecided).toBe(2);
  secondMatch.onMatch(secondMatch.review.rows.find(row => row.fileId === 'M-77')!, 'mara-c');
  component(MatchStep).onDisposition('tomas-v', 'INACTIVE');
  component(StepActions).primary?.onClick?.();
  expect(component(ReviewStep).review).toMatchObject({ ready: true, corrected: 0 });
  component(StepActions).primary?.onClick?.();
  expect(component(ConfirmStep).draft.fileName).toBe('B.csv');
  expect(component(ConfirmStep).plan.amounts).toMatchObject({
    rows: expect.arrayContaining([expect.objectContaining({ employeeId: 'ana-r', netMinor: '87661' })]),
  });
});

it('ignores a file read completed after the page lost authority', async () => {
  const slow = pendingFile('A.csv');
  component(AddFileStep).onFile(slow.file);
  window.dispatchEvent(new Event('pagehide'));
  slow.finish();
  await settle();
  window.dispatchEvent(new Event('pageshow'));
  await settle();
  expect(component(AddFileStep).draft).toBeNull();
});
