import {expect, it} from '@rstest/core';
import {NATIVE_SHIFT_CHANGE_KINDS, projectCreation, projectShiftChanges, shiftChangeOutcome} from './shift-changes';

const terms = {sourceShiftId: 's1', sourceEpisodeId: '00000000-0000-4000-8000-000000000001', sourceTermsFingerprint: 'v1:' + 'a'.repeat(64)};
const base = {state: 'ready', kind: 'creation', authority: 'secret-authority', observedAt: '2026-12-05T00:00:00Z', validForMs: 1000, timeZone: 'America/Puerto_Rico', enabled: true, selection: 's1', partial: false};

it('projects the reviewed shift and swap targets with their terms, without the view authority', () => {
  const read = projectCreation({...base, mode: 'swap', check: {allowed: true, notice: null}, coverage: {allowed: false, notice: null},
    source: {id: 's1', weekStart: '2026-11-30', date: '2026-12-01', startTime: '08:00', endTime: '16:00', location: 'Main', position: 'Support', lead: null, fields: terms},
    targets: [{id: 't1', person: 'Sam R.', date: '2026-12-02', startTime: '09:00', endTime: '17:00', location: 'Main', position: null, lead: true,
      fields: {targetShiftId: 't1', targetEpisodeId: terms.sourceEpisodeId, targetTermsFingerprint: terms.sourceTermsFingerprint}}]} as never);
  expect(read).toMatchObject({state: 'ready', mode: 'swap', allowed: true, source: {id: 's1', terms, lead: false}, targets: [{id: 't1', person: 'Sam R.', lead: true}]});
  expect(JSON.stringify(read)).not.toContain('secret');
});

it('lists incoming swaps, own activity and offered shifts to pick up', () => {
  const row = {id: 'x1', kind: 'swap', viewer: 'recipient', status: 'EMPLOYEE_PENDING', date: '2026-12-03', createdAt: '2026-12-01 10:00:00+00', counterparty: 'Sam R.', revision: 2, releaseApplies: null};
  const read = projectShiftChanges({state: 'ready', kind: 'exchange', authority: 'secret', observedAt: 'x', validForMs: 1, timeZone: 'UTC', enabled: true, selection: null, incoming: [row], activity: [], detail: null} as never,
    {state: 'ready', kind: 'requests', authority: 'secret', observedAt: 'x', validForMs: 1, timeZone: 'UTC', modules: {timeOff: true, marketplace: true}, recent: null, incoming: 1,
      open: [{id: 'o1', revision: 3, date: '2026-12-04', startTime: '10:00', endTime: '14:00', location: 'Main', position: null, check: 'eligible', notice: null, outcome: 'pending'}]} as never);
  expect(read).toMatchObject({incoming: [{id: 'x1', role: 'recipient', with: 'Sam R.', revision: 2, createdAt: '2026-12-01T10:00:00.000Z'}], pickUp: [{id: 'o1', revision: 3, eligible: true}]});
  expect(JSON.stringify(read)).not.toContain('secret');
});

it('keeps manager decisions off the phone and maps outcomes', () => {
  expect(NATIVE_SHIFT_CHANGE_KINDS).not.toContain('MANAGER_APPROVE');
  expect(NATIVE_SHIFT_CHANGE_KINDS).not.toContain('APPROVE_CALLOUT');
  expect(NATIVE_SHIFT_CHANGE_KINDS).not.toContain('OFFER_COVERAGE');
  expect(shiftChangeOutcome({status: 'pending', operationId: 'o', requestId: 'r', revision: 1})).toEqual({status: 200, body: {state: 'done', id: 'r', outcome: 'pending'}});
  expect(shiftChangeOutcome({status: 'blocked', issues: [{code: 'DEADLINE'}] as never})).toEqual({status: 422, body: {state: 'refused', reason: 'DEADLINE'}});
  expect(shiftChangeOutcome({status: 'outcome-unknown', operationId: 'o'}).status).toBe(202);
  expect(shiftChangeOutcome({status: 'conflict'}).status).toBe(409);
});
