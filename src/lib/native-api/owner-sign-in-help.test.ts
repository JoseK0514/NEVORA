import { expect, it } from '@rstest/core';
import { parseClockerPin, parseRecoveryRequest } from './owner-sign-in-help';

const op = 'A1B2C3D4-E5F6-4789-8abc-def012345678';

it('takes a four-digit PIN with its version and operation, and refuses the ones anyone could guess', () => {
  expect(parseClockerPin({ pin: '8902', expectedVersion: 1, operationId: op })).toEqual({ pin: '8902', expectedVersion: 1, operationId: op.toLowerCase() });
  for (const pin of ['1111', '1234', '4321', '0123']) expect(parseClockerPin({ pin, expectedVersion: 0, operationId: op })).toBe('too_easy');
  expect(parseClockerPin({ pin: '890', expectedVersion: 0, operationId: op })).toBeNull();
  expect(parseClockerPin({ pin: 8902, expectedVersion: 0, operationId: op })).toBeNull();
  expect(parseClockerPin({ pin: '8902', expectedVersion: -1, operationId: op })).toBeNull();
  expect(parseClockerPin({ pin: '8902', expectedVersion: 0, operationId: op, confirmPin: '8902' })).toBeNull();
});

it('asks how the Owner knows it is the person, in 10 to 500 characters', () => {
  expect(parseRecoveryRequest({ attestation: '  Checked their badge in person.  ' })).toEqual({ attestation: 'Checked their badge in person.' });
  expect(parseRecoveryRequest({ attestation: 'Too short' })).toBeNull();
  expect(parseRecoveryRequest({ attestation: 'x'.repeat(501) })).toBeNull();
  expect(parseRecoveryRequest({ attestation: 'Checked in\nperson today' })).toBeNull();
  expect(parseRecoveryRequest({ attestation: 'Checked in person today', employeeId: 'c34-a' })).toBeNull();
});
