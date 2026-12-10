import { expect, it } from '@rstest/core';
import { parseBreakTypeWrite, parsePolicyWrite, policyCommand, policyReply, projectPolicy } from './owner-policies';

const op = '0f8fad5b-d9cb-469f-a165-70867728950e';
const write = { operationId: op.toUpperCase(), id: null, expectedVersion: 0, name: '  Lunch ', category: 'MEAL', targetMinutes: 30, active: true };

it('reads a break type write exactly, adding with version 0 and editing at a version', () => {
  expect(parseBreakTypeWrite(write)).toEqual({ operationId: op, id: null, expectedVersion: 0,
    settings: { name: 'Lunch', category: 'MEAL', targetMinutes: 30, active: true } });
  expect(parseBreakTypeWrite({ ...write, id: 'bt-1', expectedVersion: 3, targetMinutes: null })?.settings.targetMinutes).toBeNull();
  expect(parseBreakTypeWrite({ ...write, expectedVersion: 1 })).toBeNull(); // a new type starts at 0
  expect(parseBreakTypeWrite({ ...write, id: 'bt-1', expectedVersion: 0 })).toBeNull();
  expect(parseBreakTypeWrite({ ...write, category: 'PAID' })).toBeNull();
  expect(parseBreakTypeWrite({ ...write, targetMinutes: 0 })).toBeNull();
  expect(parseBreakTypeWrite({ ...write, extra: 1 })).toBeNull();
  expect(parseBreakTypeWrite({ ...write, operationId: 'nope' })).toBeNull();
  const { operationId: _, ...missing } = write;
  expect(parseBreakTypeWrite(missing)).toBeNull();
});

const policy = { id: 'p-1', code: 'VACATION', revision: 4, label: 'Vacation', enabled: true, fullDayMinutes: 480, earnedMinutesPer100Hours: 500, carryoverCapMinutes: 2400 };
const edit = { operationId: op, code: 'VACATION', expectedRevision: 4, label: ' Vacaciones ', enabled: false, fullDayMinutes: 420 };

it('reads a policy edit with only what the phone may change', () => {
  expect(parsePolicyWrite(edit)).toEqual({ ...edit, label: 'Vacaciones' });
  expect(parsePolicyWrite({ ...edit, earnedMinutesPer100Hours: 999 })).toBeNull();
  expect(parsePolicyWrite({ ...edit, carryoverCapMinutes: 0 })).toBeNull();
  expect(parsePolicyWrite({ ...edit, fullDayMinutes: 0 })).toBeNull();
  expect(parsePolicyWrite({ ...edit, fullDayMinutes: 1441 })).toBeNull();
  expect(parsePolicyWrite({ ...edit, expectedRevision: 0 })).toBeNull();
  expect(parsePolicyWrite({ ...edit, code: 'vacation' })).toBeNull();
  expect(parsePolicyWrite({ ...edit, label: '' })).toBeNull();
  expect(parsePolicyWrite({ ...edit, label: 'x'.repeat(81) })).toBeNull();
});

it('copies the earn rate and carryover cap from the policy as it stands', () => {
  const command = policyCommand(parsePolicyWrite(edit)!, policy);
  expect(command).toEqual({ kind: 'PTO_POLICY', operationId: op, code: 'VACATION', label: 'Vacaciones', enabled: false, fullDayMinutes: 420,
    earnedMinutesPer100Hours: 500, carryoverCapMinutes: 2400, expectedRevision: 4 });
  expect(projectPolicy(policy)).not.toHaveProperty('id');
});

it('answers in the native vocabulary', () => {
  expect(policyReply({ state: 'saved', receipt: { revision: 5 } })).toEqual({ status: 200, body: { state: 'done', revision: 5 } });
  expect(policyReply({ state: 'conflict' })).toEqual({ status: 409, body: { state: 'changed', reason: 'conflict' } });
  expect(policyReply({ state: 'invalid' }).status).toBe(400);
  expect(policyReply({ state: 'unknown' })).toEqual({ status: 202, body: { state: 'unknown' } });
  expect(policyReply({ state: 'review_required', reasons: ['X'] })).toEqual({ status: 422, body: { state: 'refused', reason: 'review_required' } });
});
