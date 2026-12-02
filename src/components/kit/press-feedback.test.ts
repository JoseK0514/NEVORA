// Tap response (Dec 2, 2026): which link presses mark a page as opening, and the marks' styles.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from '@rstest/core';
import {openingTarget} from './press-feedback';

const HERE = 'https://nevora.test/app/requests/hub';
const click = (over: Partial<MouseEvent> = {}) => ({defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...over});
const link = (href: string, attrs: Record<string, string> = {}) =>
  ({href: new URL(href, HERE).href, target: attrs.target ?? '', hasAttribute: (name: string) => name in attrs}) as unknown as HTMLAnchorElement;

describe('openingTarget', () => {
  it('names the in-app page a plain tap opens', () => {
    expect(openingTarget(click(), link('/app/schedule'), HERE)).toBe('/app/schedule');
    expect(openingTarget(click(), link('/app/requests?tab=pending'), HERE)).toBe('/app/requests?tab=pending');
  });
  it('marks nothing when the tap opens nothing new here', () => {
    expect(openingTarget(click(), link('/app/requests/hub'), HERE)).toBeNull();
    expect(openingTarget(click(), link('/app/requests/hub#later'), HERE)).toBeNull();
    expect(openingTarget(click({defaultPrevented: true}), link('/app/schedule'), HERE)).toBeNull();
    expect(openingTarget(click({metaKey: true}), link('/app/schedule'), HERE)).toBeNull();
    expect(openingTarget(click({button: 1}), link('/app/schedule'), HERE)).toBeNull();
    expect(openingTarget(click(), link('/app/schedule', {target: '_blank'}), HERE)).toBeNull();
    expect(openingTarget(click(), link('/app/export.csv', {download: ''}), HERE)).toBeNull();
    expect(openingTarget(click(), link('https://example.com/app'), HERE)).toBeNull();
    expect(openingTarget(click(), link('/login'), HERE)).toBeNull();
  });
});

describe('tap response styles', () => {
  const motion = readFileSync(join(process.cwd(), 'src/app/app/b-motion.css'), 'utf8');
  const shell = readFileSync(join(process.cwd(), 'src/app/app/corp-shell.css'), 'utf8');
  it('lights a touched or opening tab, greys the tab it leaves, and keeps a row tinted while its page opens', () => {
    expect(motion).toContain('.mobile-nav .mobile-nav-link:is([data-b-pressed], [data-nv-opening])');
    expect(motion).toContain('.mobile-nav:has([data-nv-opening]) .mobile-nav-link.active:not([data-nv-opening])');
    expect(motion).toContain('a[href][data-nv-opening]:not(.mobile-nav-link');
  });
  it('keeps the glyph dip behind reduced motion', () => {
    const dip = motion.indexOf('.mobile-nav-link[data-b-pressed] svg { scale: .92');
    expect(dip).toBeGreaterThan(-1);
    expect(motion.lastIndexOf('@media (prefers-reduced-motion: no-preference)', dip)).toBeGreaterThan(motion.lastIndexOf('}\n  }', dip));
  });
  it('runs the progress bar for an opening link too', () => {
    expect(shell).toContain(':has(:is(.mobile-nav-pending, .c-nav-pending, [data-nv-opening])) .c-progress');
  });
});
