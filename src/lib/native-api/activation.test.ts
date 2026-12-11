import {expect, it} from '@rstest/core';
import {activationReply, parseActivation} from './activation';

it('takes exactly a proof and a password', () => {
  expect(parseActivation({proof: ' abc ', password: 'a long password here'})).toEqual({proof: 'abc', password: 'a long password here'});
  expect(parseActivation({proof: 'abc'})).toBeNull();
  expect(parseActivation({proof: 'abc', password: 'x', employeeId: '7'})).toBeNull();
  expect(parseActivation({proof: 1, password: 'x'})).toBeNull();
});

it('returns the Employee ID only after the password is saved', () => {
  expect(activationReply({state: 'activated', employeeId: '7'})).toEqual({status: 200, body: {state: 'activated', employeeId: '7'}});
  expect(activationReply({state: 'invalid', passwordReason: 'too_short'})).toEqual({status: 400, body: {state: 'invalid', passwordReason: 'too_short'}});
  expect(activationReply({state: 'invalid'}).body).toEqual({state: 'invalid'});
  expect(activationReply({state: 'outcome_unknown'}).status).toBe(202);
  expect(activationReply({state: 'unavailable'}).status).toBe(503);
});
