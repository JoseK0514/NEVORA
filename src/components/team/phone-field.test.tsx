// Dev integration B2/B3 (Nov 23, 2026): Edit person keeps an untouched old-format phone. The stored value saves unchanged
// (no pattern), a number someone types must match (787) 555-0123, and an empty field is still required.
// ("787.555.0101" parses, so it shows as (787) 555-0101; a legacy value is one that no longer parses.)
import { describe, expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { phoneInput } from './phone';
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
