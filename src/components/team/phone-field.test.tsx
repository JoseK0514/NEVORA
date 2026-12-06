// Dev integration B2/B3 (Nov 23, 2026): Edit person keeps an untouched old-format phone. The stored value saves unchanged
// (no pattern), a number someone types must match (787) 555-0123, and an empty field is still required.
// ("787.555.0101" parses, so it shows as (787) 555-0101; a legacy value is one that no longer parses.)
import { describe, expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { phoneCaret, phoneEdit, phoneInput } from './phone';
import { PhoneField } from './team-forms';

const field = (defaultValue: string) => renderToStaticMarkup(<PhoneField id="p" name="phone" defaultValue={defaultValue} required preserveLegacy />);

describe('PhoneField with preserveLegacy', () => {
  it('an untouched legacy phone that no longer parses ("555-0101") keeps its value, with no pattern', () => {
    const html = field('555-0101');
    expect(html).toContain('value="555-0101"');
    expect(html).not.toContain('pattern=');
  });
  it('an old dotted 10-digit phone ("787.555.0101") is shown in the current format and keeps the pattern', () => {
    const html = field('787.555.0101');
    expect(html).toContain('value="(787) 555-0101"');
    expect(html).toContain('pattern=');
  });
  it('a current-format phone keeps the (787) 555-0123 pattern', () => {
    const html = field('(787) 555-0123');
    expect(html).toContain('pattern="\\(\\d{3}\\) \\d{3}-\\d{4}"');
    expect(html).toContain('required');
  });
  it('an empty field is still required and keeps the pattern', () => {
    const html = field('');
    expect(html).toContain('required');
    expect(html).toContain('pattern=');
  });
});

describe('PhoneField edits', () => {
  it('preserves all ten digits when pasting the same unformatted phone', () => {
    expect(phoneInput('7875550198', '(787) 555-0198', 'insertFromPaste')).toBe('(787) 555-0198');
  });
  it('preserves autofill and replacement input without a deletion event', () => {
    for (const type of ['insertReplacementText', 'insertText', '']) {
      expect(phoneInput('7875550198', '(787) 555-0198', type)).toBe('(787) 555-0198');
    }
  });
  it('keeps Backspace over a formatting separator moving through the digits', () => {
    expect(phoneInput('(787) 555', '(787) 555-', 'deleteContentBackward')).toBe('(787) 55');
  });
  it('keeps normal digit typing and clearing', () => {
    expect(phoneInput('(787) 555-0198', '(787) 555-019', 'insertText')).toBe('(787) 555-0198');
    expect(phoneInput('', '(787) 555-0198', 'deleteContentBackward')).toBe('');
  });
});

// Owner Profile inspection (Dec 1, 2026): typing over digits in the middle edited at the end ("(787) 001-9900"), and
// Backspace over a separator removed the last digit wherever the caret was.
describe('PhoneField caret', () => {
  it('replacing digits in the middle keeps the caret after the new digit', () => {
    // "(787) |555|-0199" selected and "0" typed: the browser gives "(787) 0-0199" with the caret after the 0.
    const edit = phoneEdit('(787) 0-0199', '(787) 555-0199', 'insertText', 7);
    expect(edit).toEqual({ value: '(787) 001-99', digitsBefore: 4 });
    expect(phoneCaret(edit.value, edit.digitsBefore)).toBe(7);
    const next = phoneEdit('(787) 0001-99', edit.value, 'insertText', 8);
    expect(next.value).toBe('(787) 000-199');
    expect(phoneCaret(next.value, next.digitsBefore)).toBe(8);
  });
  it('Backspace over a separator removes the digit before the caret', () => {
    // "(787)| 555-0199": Backspace deletes ")" and should remove the 7 before it.
    const edit = phoneEdit('(787 555-0199', '(787) 555-0199', 'deleteContentBackward', 4);
    expect(edit).toEqual({ value: '(785) 550-199', digitsBefore: 2 });
    expect(phoneCaret(edit.value, edit.digitsBefore)).toBe(3);
  });
  it('Delete over a separator removes the digit after the caret', () => {
    const edit = phoneEdit('(787) 5550199', '(787) 555-0199', 'deleteContentForward', 9);
    expect(edit.value).toBe('(787) 555-199');
    expect(edit.digitsBefore).toBe(6);
  });
  it('typing at the end still lands at the end', () => {
    const edit = phoneEdit('(787) 555-019', '(787) 555-01', 'insertText', 13);
    expect(phoneCaret(edit.value, edit.digitsBefore)).toBe(edit.value.length);
  });
  it('an empty field puts the caret at the start', () => {
    expect(phoneCaret('', 0)).toBe(0);
    expect(phoneCaret('(7', 0)).toBe(1);
  });
});
