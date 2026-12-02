'use client';

import {useEffect} from 'react';

/* Phase 7 (Nov 17, 2026): a press from the keyboard shows the same feedback as a tap. `:active` covers a pointer and
 * Space on a button; Enter on a link, a row or a tab gets nothing from the browser. For 150ms after the key goes down the
 * pressed control carries `data-b-pressed`, and b-motion.css styles it exactly like `:active`.
 *
 * Tap response (Dec 2, 2026, Jose: "the control should visibly respond as soon as you touch it and show which page is
 * opening"). Measured on a production build at 390 with a 4x slower CPU: a tab or a row drew nothing while the finger was
 * down (`:active` on a phone waits until the browser knows the touch is a tap, not a scroll), and the first change came
 * 120 to 190ms after the touch, once the finger had lifted. Two marks now come from here, outside React, so a busy page
 * can't hold them back behind its own rendering:
 * - `data-b-pressed` from the moment a finger or pen touches a control, held at least PRESS_MIN_MS so a quick tap still
 *   draws, and dropped at once when the touch turns into a scroll or moves off the control.
 * - `data-nv-opening` on the link whose page is opening, from the tap until the address changes (or OPENING_MAX_MS):
 *   the tab takes the current look and a row keeps its tint (b-motion.css), and the shell's progress bar runs. A link
 *   that opens a page keeps its press mark until then too, so nothing changes while the new page renders. */
const PRESSABLE = 'a[href], button, summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';
const HOLD_MS = 150;
const PRESS_MIN_MS = 120;
const MOVE_SLOP_PX = 10;
const OPENING_MAX_MS = 10_000;

/** The in-app page a click on this link opens, or null when it opens nothing new here (another site, a new tab, a
 * download, this same page, or a click something else already handled). */
export function openingTarget(event: Pick<MouseEvent, 'defaultPrevented' | 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>, link: HTMLAnchorElement, here: string): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const current = new URL(here), target = new URL(link.href, here);
  if (target.origin !== current.origin || !target.pathname.startsWith('/app')) return null;
  if (target.pathname === current.pathname && target.search === current.search) return null;
  return target.pathname + target.search;
}

export function PressFeedback() {
  useEffect(() => {
    let pressed: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let down: {id: number; x: number; y: number; at: number} | null = null;
    let opening: {link: HTMLAnchorElement; from: string; at: number} | null = null;
    let watch: ReturnType<typeof setInterval> | undefined;
    const release = () => {
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
      pressed?.removeAttribute('data-b-pressed');
      pressed = null;
      down = null;
    };
    const press = (target: HTMLElement, hold: number | null) => {
      release();
      pressed = target;
      target.setAttribute('data-b-pressed', '');
      if (hold !== null) timer = setTimeout(release, hold);
    };
    const pressable = (node: EventTarget | null) => {
      const target = node instanceof Element ? node.closest<HTMLElement>(PRESSABLE) : null;
      return target && target.closest('.app-shell') && !target.matches(':disabled, [aria-disabled="true"]') ? target : null;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = pressable(event.target);
      if (!target || target !== event.target) return;
      // Space activates a link nowhere; a text field inside a label is not a press.
      if (event.key === ' ' && target.matches('a[href]')) return;
      press(target, HOLD_MS);
    };
    // A mouse already gets `:active` at once; a finger and a pen don't.
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      const target = pressable(event.target);
      if (!target || target.matches('input, select, textarea')) return;
      press(target, null);
      down = {id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now()};
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!down || event.pointerId !== down.id) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > MOVE_SLOP_PX) release();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!down || event.pointerId !== down.id || !pressed) return;
      const left = PRESS_MIN_MS - (performance.now() - down.at);
      down = null;
      if (left > 0) timer = setTimeout(release, left); else release();
    };
    const onPointerCancel = (event: PointerEvent) => { if (down && event.pointerId === down.id) release(); };
    const stopOpening = () => {
      if (watch !== undefined) { clearInterval(watch); watch = undefined; }
      opening?.link.removeAttribute('data-nv-opening');
      opening?.link.removeAttribute('data-b-pressed');
      opening = null;
    };
    // Bubble phase on the document: after React's own handlers, so a link whose click was handled (the tab you are on
    // scrolls to the top, an offline press stays) is left alone.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || !link.closest('.app-shell')) return;
      const target = openingTarget(event, link, window.location.href);
      if (!target) return;
      stopOpening();
      // The press mark stays on the link until the page shows and both marks go together: each mark that changes while the
      // new page renders costs the page a style pass (measured, Dec 2, 2026).
      if (pressed === link) { if (timer !== undefined) clearTimeout(timer); timer = undefined; pressed = null; down = null; }
      opening = {link, from: window.location.href, at: performance.now()};
      link.setAttribute('data-nv-opening', '');
      // The router moves the address when the new page is shown; the mark goes then (or after OPENING_MAX_MS).
      watch = setInterval(() => {
        if (!opening) return stopOpening();
        if (window.location.href !== opening.from || !opening.link.isConnected || performance.now() - opening.at > OPENING_MAX_MS) stopOpening();
      }, 50);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, {capture: true, passive: true});
    document.addEventListener('pointermove', onPointerMove, {capture: true, passive: true});
    document.addEventListener('pointerup', onPointerUp, {capture: true, passive: true});
    document.addEventListener('pointercancel', onPointerCancel, {capture: true, passive: true});
    document.addEventListener('click', onClick);
    window.addEventListener('blur', release);
    window.addEventListener('pageshow', stopOpening);
    window.addEventListener('popstate', stopOpening);
    return () => {
      release();
      stopOpening();
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('click', onClick);
      window.removeEventListener('blur', release);
      window.removeEventListener('pageshow', stopOpening);
      window.removeEventListener('popstate', stopOpening);
    };
  }, []);
  return null;
}
