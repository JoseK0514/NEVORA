import { describe, expect, it } from '@rstest/core';
import { guessablePin } from './pin-strength';

describe('guessablePin', () => {
  it('refuses one digit four times', () => {
    for (const pin of ['0000', '1111', '9999']) expect(guessablePin(pin)).toBe(true);
  });
  it('refuses straight runs up or down', () => {
    for (const pin of ['0123', '1234', '6789', '3210', '9876']) expect(guessablePin(pin)).toBe(true);
  });
  it('accepts other PINs', () => {
    for (const pin of ['4826', '1121', '1357', '8901', '2468', '0912']) expect(guessablePin(pin)).toBe(false);
  });
  it('ignores input that is not four digits', () => {
    for (const pin of ['', '123', '12345', 'abcd']) expect(guessablePin(pin)).toBe(false);
  });
});
