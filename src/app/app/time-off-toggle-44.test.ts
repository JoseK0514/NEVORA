import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@rstest/core';

// Time off's All day / Part of day (Dec 9, 2026): each option's own box is 44px tall, as on the iPhone's DayKindToggle
// (a 44pt track, a 4pt inset, a 36pt white thumb). Before, the box was the 36px thumb and only its ::after reached 44px.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ids = (selector: string) => (selector.match(/#[\w-]+/g) ?? []).length;

describe('Time off All day / Part of day is a 44px target', () => {
  const css = read('./employee-b-work.css');
  const seg = ':is(#c-root, html) :is(#c-root, body) :is(#c-root, .app-shell)[data-nv-b] .c-page .tof-seg:not(#tof-a):not(#tof-b):not(#tof-c):not(#tof-d):not(#tof-e):not(#tof-f):not(#tof-g):not(#tof-h)';

  it('makes each option 44px tall inside a 44px track, with the thumb drawn 4px inside it', () => {
    const block = css.slice(css.indexOf(seg));
    expect(css).toContain(`${seg} { --b-seg-item-h: var(--b-target); }`);
    expect(css).toContain(`${seg} > button { margin: calc(-1 * var(--b-seg-pad)) 0 !important; }`);
    expect(css).toContain(`${seg} > button::before { inset: var(--b-seg-pad) 0 !important; }`);
    expect(css).toContain(`${seg} > button::after { inset: 0 !important; }`);
    // !important only inside nv-b (the B8 layering rule), where the id steps decide.
    expect(css.slice(0, css.indexOf(seg)).trimEnd().endsWith('@layer nv-b {')).toBe(true);
    expect(block).not.toMatch(/^[^}]*\bheight:/);
    const tokens = read('../b-tokens.css');
    expect(tokens).toContain('--b-target: 44px;');
    expect(tokens).toContain('--b-seg-pad: 4px;');
    // b-foundation's 200% text rule reads the item height, so a wrapped label still grows past 44px.
    expect(read('./b-foundation.css')).toMatch(/:is\(\.b-seg, \.q-seg, \.c-seg, nav\.c-pay-tabs\) > :is\(a, button\)(?::not\(#ks\d+\))+ \{\s*height: auto !important; min-height: var\(--b-seg-item-h\) !important;/);
  });

  it('outranks every rule that sets an option margin or inset, at any width or pointer', () => {
    // Every layered rule that sets an option's margin or its thumb and hit-area insets has fewer ids.
    const rivals = ['./employee-b-work.css', './b-foundation.css', './owner-b-desktop.css', '../../components/employee-b/requests.css']
      .flatMap(path => [...read(path).matchAll(/([^{}]+)\{([^{}]*)\}/g)])
      .filter(([, selector, body]) => /(?:tof-seg|c-seg)[^,]*> (?:button|:is\(a, button\))/.test(selector) && /(?:^|[\s;])(?:margin|inset):/.test(body))
      .map(([, selector]) => selector.trim())
      .filter(selector => !selector.startsWith(seg));
    expect(rivals.length).toBeGreaterThan(0);
    for (const selector of rivals) expect(ids(selector)).toBeLessThan(ids(`${seg} > button`));
  });
});
