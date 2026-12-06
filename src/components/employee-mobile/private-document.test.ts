import {expect,it} from '@rstest/core';
import {PRIVATE_DOCUMENT_TOLERATED_FAILURES,nextPrivateAccess} from './private-document';

const shown = {access: 'ready', opened: true, failures: 0} as const;

it('keeps a shown page through two failed checks in a row and hides it on the third', () => {
  expect(PRIVATE_DOCUMENT_TOLERATED_FAILURES).toBe(2);
  const first = nextPrivateAccess(shown, 'failed');
  expect(first).toEqual({access: 'ready', opened: true, failures: 1});
  const second = nextPrivateAccess(first, 'failed');
  expect(second).toEqual({access: 'ready', opened: true, failures: 2});
  expect(nextPrivateAccess(second, 'failed')).toEqual({access: 'unavailable', opened: true, failures: 3});
});

it('starts counting again after a good check and hides at once on a refusal', () => {
  const failed = nextPrivateAccess(nextPrivateAccess(shown, 'failed'), 'failed');
  expect(nextPrivateAccess(failed, 'ready')).toEqual(shown);
  expect(nextPrivateAccess(failed, 'denied')).toEqual({access: 'denied', opened: false, failures: 0});
});

it('shows nothing private until the first check passes', () => {
  expect(nextPrivateAccess({access: 'checking', opened: false, failures: 0}, 'failed')).toEqual({access: 'unavailable', opened: false, failures: 1});
});
