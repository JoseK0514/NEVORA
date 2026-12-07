import { describe, expect, it } from '@rstest/core';
import { calendarCommandBody, calendarResultReply, calendarStatusReply } from './calendar';

const authority = 'a'.repeat(64);
const op = '0b8f2c1e-4d5a-4f6b-8c7d-9e0f1a2b3c4d';
const gen = '1c9e3d2f-5e6b-4a7c-9d8e-0f1a2b3c4d5e';
const id = '2d0f4e3a-6f7c-4b8d-8e9f-1a2b3c4d5e6f';
const ready = { id, generation: gen, issuedAt: '2030-10-07T12:00:00.000Z', allowedLocationIds: ['loc-1'], authority, observedAt: '2030-10-07T12:00:01.000Z', validForMs: 45000, canIssue: true };

describe('native calendar link status', () => {
  it('says on, off or none, with the generation, and never passes on the scope, the id or the session binding', () => {
    expect(calendarStatusReply({ state: 'active', ...ready })).toEqual({
      status: 200, body: { state: 'ready', link: 'on', generation: gen, issuedAt: ready.issuedAt, canIssue: true },
    });
    expect(calendarStatusReply({ state: 'revoked', ...ready }).body.link).toBe('off');
    expect(calendarStatusReply({ state: 'none', ...ready, id: null, generation: null, issuedAt: null, allowedLocationIds: [], canIssue: false })).toEqual({
      status: 200, body: { state: 'ready', link: 'none', generation: null, issuedAt: null, canIssue: false },
    });
    const body = JSON.stringify(calendarStatusReply({ state: 'active', ...ready }).body);
    expect(body).not.toContain('loc-1');
    expect(body).not.toContain(id);
    expect(body).not.toContain(authority);
  });

  it('maps a refusal to 403 and a failed read to 503, never 401', () => {
    expect(calendarStatusReply({ state: 'unauthorized', reason: 'access_denied' })).toEqual({ status: 403, body: { state: 'denied' } });
    expect(calendarStatusReply({ state: 'unavailable', reason: 'read_failed' })).toEqual({ status: 503, body: { state: 'unavailable' } });
  });
});

describe('native calendar link commands', () => {
  it('takes exactly kind, operationId and expectedGeneration, and adds the bearer session binding itself', () => {
    expect(calendarCommandBody({ kind: 'issue', operationId: op, expectedGeneration: null }, authority)).toEqual({ kind: 'ISSUE', operationId: op, authority, expectedGeneration: null });
    expect(calendarCommandBody({ kind: 'rotate', operationId: op.toUpperCase(), expectedGeneration: gen }, authority)).toEqual({ kind: 'ROTATE', operationId: op, authority, expectedGeneration: gen });
    expect(calendarCommandBody({ kind: 'revoke', operationId: op, expectedGeneration: gen }, authority)?.kind).toBe('REVOKE');
  });

  it('refuses anything else, including an employee selector or an authority sent by the app', () => {
    for (const body of [
      null, [], 'issue', {},
      { kind: 'ISSUE', operationId: op, expectedGeneration: null },
      { kind: 'issue', operationId: 'not-a-uuid', expectedGeneration: null },
      { kind: 'issue', operationId: op, expectedGeneration: 'x' },
      { kind: 'issue', operationId: op },
      { kind: 'issue', operationId: op, expectedGeneration: null, employeeId: 'E-2' },
      { kind: 'issue', operationId: op, expectedGeneration: null, authority },
      { kind: 'toString', operationId: op, expectedGeneration: null },
    ]) expect(calendarCommandBody(body, authority)).toBeNull();
  });
});

describe('native calendar link results', () => {
  const path = `/api/calendar/${'A'.repeat(43)}/schedule.ics`;
  it('passes the one-time feed path on, and nothing that is not a feed path', () => {
    expect(calendarResultReply({ status: 'created', operationId: op, id, generation: gen, url: path })).toEqual({ status: 200, body: { state: 'created', path, generation: gen } });
    for (const url of ['https://evil.example/api/calendar/x/schedule.ics', `/api/calendar/${'A'.repeat(43)}/schedule.ics?x=1`, '/api/other', `/api/calendar/../schedule.ics`])
      expect(calendarResultReply({ status: 'created', operationId: op, id, generation: gen, url })).toEqual({ status: 503, body: { state: 'unavailable' } });
  });

  it('says a retried request already went through, that the link is off, or why nothing changed', () => {
    expect(calendarResultReply({ status: 'active_url_unavailable', operationId: op, id, generation: gen })).toEqual({ status: 200, body: { state: 'shown_before', generation: gen } });
    expect(calendarResultReply({ status: 'revoked', operationId: op, id, generation: gen })).toEqual({ status: 200, body: { state: 'off', generation: gen } });
    expect(calendarResultReply({ status: 'conflict', reason: 'generation_changed' })).toEqual({ status: 409, body: { state: 'changed' } });
    expect(calendarResultReply({ status: 'blocked', reason: 'no_link' })).toEqual({ status: 409, body: { state: 'changed' } });
    expect(calendarResultReply({ status: 'blocked', reason: 'no_locations' })).toEqual({ status: 422, body: { state: 'no_locations' } });
    expect(calendarResultReply({ status: 'blocked', reason: 'access_denied' })).toEqual({ status: 403, body: { state: 'denied' } });
    expect(calendarResultReply({ status: 'outcome_unknown', operationId: op })).toEqual({ status: 503, body: { state: 'unknown' } });
    expect(calendarResultReply({ status: 'unavailable', reason: 'read_failed' })).toEqual({ status: 503, body: { state: 'unavailable' } });
  });
});
