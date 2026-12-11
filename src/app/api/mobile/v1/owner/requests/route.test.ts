import {beforeEach, expect, it, rs} from '@rstest/core';

const m = rs.hoisted(() => ({
  bearer: rs.fn(), leave: rs.fn(), review: rs.fn(), readback: rs.fn(), execute: rs.fn(), fix: rs.fn(),
}));
rs.mock('@/lib/auth/session', () => ({readSessionForBearer: m.bearer}));
rs.mock('@/lib/data/requests', () => ({listWorkforceLeave: m.leave, reviewTimeOffRequest: m.review, readTimeOffDecision: m.readback}));
rs.mock('@/lib/data/shift-changes', () => ({executeShiftChange: m.execute, readShiftChangeAvailability: rs.fn()}));
rs.mock('@/lib/time-corrections/service', () => ({reviewTimeCorrection: m.fix}));
rs.mock('@/lib/data/time-corrections.server', () => ({readManagerTimeCorrections: rs.fn()}));
rs.mock('@/lib/data/callouts', () => ({listPendingCallouts: rs.fn()}));
rs.mock('@/lib/data/exchanges', () => ({listManagerPendingExchanges: rs.fn()}));
rs.mock('@/lib/data/workspaces', () => ({getWorkspace: rs.fn()}));
rs.mock('@/lib/company-access/operational-scope.server', () => ({withOperationalCompany: rs.fn(), isOperationalAuthorizationError: (e: unknown) => e instanceof Error && e.message === 'operational_authorization'}));
rs.mock('@/lib/data/management-session', () => ({isManagementAuthorizationError: () => false}));
rs.mock('@/lib/workforce/leave-authority.server', () => {
  class LeaveReviewRefusal extends Error { constructor(readonly reason: string) { super('operational_authorization'); } }
  return {LeaveReviewRefusal};
});
import {POST} from './route';
import {LeaveReviewRefusal} from '@/lib/workforce/leave-authority.server';

const token = 'A'.repeat(43);
const owner = {sessionTokenHash: 'a'.repeat(64), employee: {id: 'QAOWNER', firstName: 'Ana', lastName: 'Rivera', role: 'OWNER', primaryLocationId: 'loc-1'}};
const op = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b', req = '7a1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';
const post = (body: unknown) => POST(new Request('https://nevora.example/api/mobile/v1/owner/requests', {
  method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'}, body: JSON.stringify(body),
}));
const reply = async (response: Response) => [response.status, (await response.json()) as Record<string, unknown>] as const;
beforeEach(() => { for (const fn of Object.values(m)) fn.mockReset(); m.bearer.mockResolvedValue(owner); });

it('approves and declines time off through the web review, with the decline note', async () => {
  m.review.mockResolvedValue(true);
  expect(await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'}))).toEqual([200, {apiVersion: 1, state: 'done', id: 'TO-1', outcome: 'approved'}]);
  expect(m.review).toHaveBeenLastCalledWith({requestId: 'TO-1', managerId: 'QAOWNER', proof: owner, status: 'APPROVED'});
  expect((await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'decline', note: '  Short staffed  '})))[1].outcome).toBe('declined');
  expect(m.review).toHaveBeenLastCalledWith({requestId: 'TO-1', managerId: 'QAOWNER', proof: owner, status: 'DENIED', declineNote: 'Short staffed'});
});

it('recovers a lost time-off reply from the saved decision, and reports a change by someone else', async () => {
  m.review.mockResolvedValue(false);
  m.readback.mockResolvedValue('saved');
  expect((await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'})))[0]).toBe(200);
  m.readback.mockResolvedValue('changed');
  expect(await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'}))).toEqual([409, {apiVersion: 1, state: 'changed', reason: 'conflict'}]);
});

it('passes the service refusals through as reasons the app can explain', async () => {
  for (const [error, reason] of [[new Error('pto_insufficient_balance'), 'pto_balance'], [new Error('pto_overlapping_approval'), 'pto_overlap'], [new LeaveReviewRefusal('self_review'), 'self_review']] as const) {
    m.review.mockRejectedValueOnce(error);
    expect(await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'}))).toEqual([422, {apiVersion: 1, state: 'refused', reason}]);
  }
  m.review.mockRejectedValueOnce(new Error('operational_authorization'));
  expect((await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'})))[1].state).toBe('denied');
});

it('refuses malformed decisions before any service runs', async () => {
  for (const body of [
    {type: 'timeOff', requestId: 'TO-1', decision: 'cancel'}, {type: 'timeOff', requestId: 'TO-1', decision: 'approve', note: 'no'},
    {type: 'timeOff', requestId: 'TO-1', decision: 'decline', note: 'x'.repeat(501)}, {type: 'timeOff', requestId: 'a b', decision: 'approve'},
    {type: 'timeOff', requestId: 'TO-1', decision: 'approve', managerId: 'someone'},
    {type: 'shiftChange', command: {kind: 'ACCEPT', operationId: op, requestId: req, expectedRevision: 1}},
    {type: 'shiftChange', command: {kind: 'MANAGER_APPROVE', operationId: op, requestId: req, expectedRevision: 1}, extra: 1},
    {type: 'timeFix', command: {operationId: op, requestId: req, expectedRevision: 1, decision: 'MAYBE'}},
    {type: 'payroll'}, [],
  ]) expect((await post(body)).status).toBe(400);
  expect(m.review).not.toHaveBeenCalled();
  expect(m.execute).not.toHaveBeenCalled();
  expect(m.fix).not.toHaveBeenCalled();
});

it('decides swaps and can\'t-work reports with the web\'s command and outcome mapping', async () => {
  const command = {kind: 'APPROVE_CALLOUT', operationId: op, requestId: req, expectedRevision: 3};
  m.execute.mockResolvedValue({status: 'completed', operationId: op, requestId: req, revision: 4});
  expect(await reply(await post({type: 'shiftChange', command}))).toEqual([200, {apiVersion: 1, state: 'done', id: req, outcome: 'completed'}]);
  expect(m.execute).toHaveBeenCalledWith(owner, command);
  m.execute.mockResolvedValue({status: 'conflict'});
  expect((await post({type: 'shiftChange', command})).status).toBe(409);
  const swap = {kind: 'MANAGER_DECLINE', operationId: op, requestId: req, expectedRevision: 5};
  m.execute.mockResolvedValue({status: 'closed', operationId: op, requestId: req, revision: 6});
  expect((await reply(await post({type: 'shiftChange', command: swap})))[1]).toEqual({apiVersion: 1, state: 'done', id: req, outcome: 'closed'});
  expect(m.execute).toHaveBeenLastCalledWith(owner, swap);
  m.execute.mockResolvedValue({status: 'blocked', issues: [{code: 'overlap'}]});
  expect(await reply(await post({type: 'shiftChange', command}))).toEqual([422, {apiVersion: 1, state: 'refused', reason: 'overlap'}]);
});

it('decides time fixes and keeps their unknown outcome distinct', async () => {
  const command = {operationId: op, requestId: req, expectedRevision: 2, decision: 'REJECT', note: 'Clocker shows 9:02'};
  m.fix.mockResolvedValue({status: 'rejected', operationId: op, requestId: req, revision: 3});
  expect(await reply(await post({type: 'timeFix', command}))).toEqual([200, {apiVersion: 1, state: 'done', id: req, outcome: 'declined'}]);
  expect(m.fix).toHaveBeenCalledWith(owner, command);
  m.fix.mockResolvedValue({status: 'outcome-unknown', operationId: op});
  expect(await reply(await post({type: 'timeFix', command}))).toEqual([202, {apiVersion: 1, state: 'unknown'}]);
  m.fix.mockResolvedValue({status: 'blocked', reason: 'self_review'});
  expect((await reply(await post({type: 'timeFix', command})))[1].reason).toBe('self_review');
});

it('keeps decisions to Owners', async () => {
  m.bearer.mockResolvedValue({...owner, employee: {...owner.employee, role: 'EMPLOYEE'}});
  expect(await reply(await post({type: 'timeOff', requestId: 'TO-1', decision: 'approve'}))).toEqual([403, {apiVersion: 1, state: 'denied'}]);
  expect(m.review).not.toHaveBeenCalled();
});
