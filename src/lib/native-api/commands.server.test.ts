import {expect, it} from '@rstest/core';
import {nativeCommandResult, readCommand} from './commands.server';

const post = (body: string) => new Request('https://nevora.example/x', {method: 'POST', headers: {'content-type': 'application/json'}, body});
const op = '0b5a3c1e-8d2f-4a6b-9c7d-1e2f3a4b5c6d';

it('requires a UUID operationId on every native write', async () => {
  expect(await readCommand(post(JSON.stringify({operationId: op.toUpperCase(), revision: 'r'})))).toEqual({operationId: op, revision: 'r'});
  for (const body of ['{}', '[]', 'nope', JSON.stringify({operationId: 'x'}), JSON.stringify({operationId: op, pad: 'a'.repeat(5000)})])
    expect(await readCommand(post(body))).toBeNull();
});

it('maps service outcomes to the app vocabulary without leaking service fields', async () => {
  const done = nativeCommandResult({status: 'committed', operationId: op, id: 'w', version: 'secret-version'});
  expect([done.status, await done.json()]).toEqual([200, {apiVersion: 1, state: 'done', id: 'w'}]);
  const changed = nativeCommandResult({status: 'conflict', reason: 'source_changed'});
  expect([changed.status, await changed.json()]).toEqual([409, {apiVersion: 1, state: 'changed', reason: 'source_changed'}]);
  expect(nativeCommandResult({status: 'blocked', reason: 'review_authority'}).status).toBe(422);
  expect(nativeCommandResult({status: 'outcome_unknown', operationId: op}).status).toBe(202);
  expect(nativeCommandResult({status: 'unavailable', reason: 'x'}).status).toBe(503);
});
