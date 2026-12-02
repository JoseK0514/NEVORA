'use client';

import {useEffect, useRef} from 'react';
import {onRouterTransition} from '@/lib/navigation-coordinator';

/* Phase 7 (Nov 17, 2026): a press from the keyboard shows the same feedback as a tap. `:active` covers a pointer and
 * Space on a button; Enter on a link, a row or a tab gets nothing from the browser. For 150ms after the key goes down the
 * pressed control carries `data-b-pressed`, and b-motion.css styles it exactly like `:active`.
 *
 * Tap response (Dec 2, 2026, Jose: "the control should visibly respond as soon as you touch it and show which page is
 * opening"). Measured on a production build at 390 with a 4x slower CPU: a tab or a row drew nothing while the finger was
 * down (`:active` on a phone waits until the browser knows the touch is a tap, not a scroll), and the first change came
 * 120 to 190ms after the touch, once the finger had lifted. Two marks now come from here, outside React, so a busy page
 * can't hold them back behind its own rendering:
 * - `data-nv-touch` from the moment a finger or pen touches a control, held at least PRESS_MIN_MS so a quick tap still
 *   draws, and dropped at once when the touch turns into a scroll or moves off the control.
 * - `data-nv-opening` on the link whose page is opening, from the tap until the address changes (or OPENING_MAX_MS):
 *   the tab takes the current look and a row keeps its tint (b-motion.css), the tab bar carries it so the tab you leave
 *   greys, and the progress bar gets `data-run`. A link that opens a page keeps its touch mark until then too.
 * The marks go on the elements their styles name (a .b-row with its covering link, the tab bar, the progress bar), never
 * read through :has(), and nothing animates: a same-build A/B (Dec 2, 2026) showed that :has() rules matching marks like
 * these, or a mark changing while the new page rendered, delayed that page by 100 to 200ms. */
const PRESSABLE = 'a[href], button, summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';
const HOLD_MS = 150;
const PRESS_MIN_MS = 120;
const MOVE_SLOP_PX = 10;
const OPENING_MAX_MS = 10_000;
const OPENS = 'a[href]:is(.mobile-nav-link, .c-row, .q-row, .b-row--link, .b-row__hit)';

/** The in-app page a click on this link opens, or null when it opens nothing new here (another site, a new tab, a
 * download, this same page, or a click something else already handled). */
export function openingTarget(event: Pick<MouseEvent, 'defaultPrevented' | 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>, link: HTMLAnchorElement, here: string): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download') || link.getAttribute('aria-disabled') === 'true' || link.getAttribute('aria-haspopup') === 'dialog') return null;
  const current = new URL(here), target = new URL(link.href, here);
  if (target.origin !== current.origin || (target.pathname !== '/app' && !target.pathname.startsWith('/app/'))) return null;
  if (target.pathname === current.pathname && target.search === current.search) return null;
  return target.pathname + target.search;
}

export function PressFeedback({address}: {address: string}) {
  const clearOpening = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Keyboard (Phase 7): `data-b-pressed` for HOLD_MS.
    let pressed: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Touch and pen: `data-nv-touch` on the control (and its .b-row).
    let touched: HTMLElement[] = [];
    let touchTimer: ReturnType<typeof setTimeout> | undefined;
    let down: {id: number; x: number; y: number; at: number} | null = null;
    let candidate: {link: HTMLAnchorElement; destination: string; at: number} | null = null;
    let opening: {marked: Element[]; kept: HTMLElement[]} | null = null;
    let openingTimer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
      pressed?.removeAttribute('data-b-pressed');
      pressed = null;
    };
    const untouch = () => {
      if (touchTimer !== undefined) { clearTimeout(touchTimer); touchTimer = undefined; }
      for (const element of touched) element.removeAttribute('data-nv-touch');
      touched = [];
      down = null;
    };
    const pressable = (node: EventTarget | null) => {
      const target = node instanceof Element ? node.closest<HTMLElement>(PRESSABLE) : null;
      return target && target.closest('.app-shell') && !target.matches(':disabled, [aria-disabled="true"]') ? target : null;
    };
    // A .b-row is drawn by its row, not by the link laid over it.
    const withRow = (target: HTMLElement) => {
      const row = target.matches('.b-row__hit') ? target.parentElement?.closest<HTMLElement>('.b-row') : null;
      return row ? [target, row] : [target];
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = pressable(event.target);
      if (!target || target !== event.target || target.isContentEditable) return;
      // Space activates a link nowhere; a text field inside a label is not a press.
      if (event.key === ' ' && target.matches('a[href]')) return;
      release();
      pressed = target;
      target.setAttribute('data-b-pressed', '');
      timer = setTimeout(release, HOLD_MS);
    };
    // A mouse already gets `:active` at once; a finger and a pen don't.
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      const target = pressable(event.target);
      if (!target || target.matches('input, select, textarea')) return;
      untouch();
      touched = withRow(target);
      for (const element of touched) element.setAttribute('data-nv-touch', '');
      down = {id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now()};
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!down || event.pointerId !== down.id) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > MOVE_SLOP_PX) untouch();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!down || event.pointerId !== down.id || !touched.length) return;
      const left = PRESS_MIN_MS - (performance.now() - down.at);
      down = null;
      if (left > 0) touchTimer = setTimeout(untouch, left); else untouch();
    };
    const onPointerCancel = (event: PointerEvent) => { if (down && event.pointerId === down.id) untouch(); };
    const stopOpening = () => {
      candidate = null;
      if (openingTimer !== undefined) { clearTimeout(openingTimer); openingTimer = undefined; }
      if (!opening) return;
      for (const element of opening.marked) element.removeAttribute(element.matches('.c-progress') ? 'data-run' : 'data-nv-opening');
      for (const element of opening.kept) element.removeAttribute('data-nv-touch');
      opening = null;
    };
    clearOpening.current = stopOpening;
    // Remember the control before React sees the click. Wait for Next's actual transition before showing page progress:
    // a row can cancel the click to open a sheet, and a notification can fail before it begins navigating.
    const onClick = (event: MouseEvent) => {
      candidate = null;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(OPENS) : null;
      if (!link?.closest('.app-shell')) return;
      const destination = openingTarget(event, link, window.location.href);
      if (destination) candidate = {link, destination, at: performance.now()};
    };
    const stopTransitions = onRouterTransition(href => {
      if (!candidate) return;
      const {link, destination, at} = candidate;
      candidate = null;
      const target = new URL(href, window.location.href), expected = new URL(destination, window.location.href);
      if (target.origin !== expected.origin || target.pathname !== expected.pathname ||
          target.searchParams.toString() !== expected.searchParams.toString() || performance.now() - at > OPENING_MAX_MS) return;
      const shell = link.closest('.app-shell');
      if (!shell) return;
      stopOpening();
      // The touch mark stays until the page shows and leaves with the opening mark, so nothing changes mid-render.
      let kept: HTMLElement[] = [];
      if (touched.includes(link)) { kept = touched; touched = []; if (touchTimer !== undefined) clearTimeout(touchTimer); touchTimer = undefined; down = null; }
      const nav = link.closest('.mobile-nav'), progress = shell.querySelector('.c-progress');
      const marked: Element[] = [...withRow(link), ...(nav ? [nav] : [])];
      for (const element of marked) element.setAttribute('data-nv-opening', '');
      if (progress) { progress.setAttribute('data-run', ''); marked.push(progress); }
      opening = {marked, kept};
      openingTimer = setTimeout(stopOpening, OPENING_MAX_MS);
    });
    const leave = () => { release(); untouch(); };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, {capture: true, passive: true});
    document.addEventListener('pointermove', onPointerMove, {capture: true, passive: true});
    document.addEventListener('pointerup', onPointerUp, {capture: true, passive: true});
    document.addEventListener('pointercancel', onPointerCancel, {capture: true, passive: true});
    document.addEventListener('click', onClick, true);
    window.addEventListener('blur', leave);
    window.addEventListener('offline', stopOpening);
    window.addEventListener('pagehide', stopOpening);
    window.addEventListener('pageshow', stopOpening);
    window.addEventListener('popstate', stopOpening);
    return () => {
      leave();
      stopTransitions();
      stopOpening();
      clearOpening.current = null;
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('blur', leave);
      window.removeEventListener('offline', stopOpening);
      window.removeEventListener('pagehide', stopOpening);
      window.removeEventListener('pageshow', stopOpening);
      window.removeEventListener('popstate', stopOpening);
    };
  }, []);

  // The shell receives the rendered address from Next, including query-only changes.
  useEffect(() => { clearOpening.current?.(); }, [address]);

  return null;
}
