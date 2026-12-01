'use client';

import {useLayoutEffect, useRef, type RefObject} from 'react';
import {ArrowsClockwiseIcon} from '@phosphor-icons/react/dist/ssr/ArrowsClockwise';
import {LinkBreakIcon} from '@phosphor-icons/react/dist/ssr/LinkBreak';
import {BCard, BIcon} from '../owner-b/b-kit';

/* Pieces of the calendar link page (board E-Calendar, account-b-client.tsx): the one-time link field and the Manage link
 * card. The page's client owner, commands and reviews are unchanged. */

/** The private link as a read-only field that grows to show the whole address (no inner scroll, no clipped line). Focus
 * selects it, for copying by hand when Copy isn't available. Browsers with `field-sizing` size it in CSS (account.css);
 * the others get its height from the content here, again whenever its width changes. */
export function CalendarLinkField({id, label, hint, url}: {id: string; label: string; hint: string; url: string}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || typeof CSS === 'undefined' || CSS.supports('field-sizing', 'content')) return;
    const fit = () => { element.style.height = 'auto'; element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`; };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    return () => watch.disconnect();
  }, [url]);
  return <div className="eb-in">
    <label className="eb-label" htmlFor={id}>{label}</label>
    <textarea ref={field} className="eb-input eb-input--area eb-cal-link" id={id} readOnly spellCheck={false} autoComplete="off" value={url} rows={2}
      aria-describedby={`${id}-hint`} onFocus={event => {
        const element = event.currentTarget; element.select();
        // WebKit places the caret after a keyboard focus lands, which undoes select(); select again once it has settled.
        requestAnimationFrame(() => { if (document.activeElement === element) element.select(); });
      }} />
    <p className="eb-hint" id={`${id}-hint`}>{hint}</p>
  </div>;
}

/** Manage link: two rows, each reviewed before anything changes. Get a new link is a neutral row with one sub-line;
 * only Turn off link is red. While a command runs the rows stay focusable and ignore presses (aria-disabled). */
export function CalendarManageCard({title, newLink, newLinkSub, turnOff, canIssue, busy, onAsk, resetRef, revokeRef}: {
  title: string; newLink: string; newLinkSub: string; turnOff: string; canIssue: boolean; busy: boolean;
  onAsk: (kind: 'ROTATE' | 'REVOKE', button: HTMLButtonElement) => void;
  resetRef?: RefObject<HTMLButtonElement | null>; revokeRef?: RefObject<HTMLButtonElement | null>;
}) {
  const held = busy || undefined;
  return <BCard title={title} id="b-calendar-manage">
    <ul className="b-list">
      {canIssue ? <li className="b-li"><button ref={resetRef} type="button" className="b-row b-row--link eb-manage-row" aria-disabled={held}
        aria-labelledby="b-calendar-new-link" aria-describedby="b-calendar-new-link-s" onClick={event => { if (!busy) onAsk('ROTATE', event.currentTarget); }}>
        <BIcon tone="grey"><ArrowsClockwiseIcon weight="bold" /></BIcon>
        <span className="b-row__tx"><span className="b-row__t"><span className="b-row__tt" id="b-calendar-new-link">{newLink}</span></span><span className="b-row__s" id="b-calendar-new-link-s">{newLinkSub}</span></span>
      </button></li> : null}
      <li className="b-li"><button ref={revokeRef} type="button" className="b-row b-row--link eb-manage-row eb-manage-row--danger" aria-disabled={held}
        onClick={event => { if (!busy) onAsk('REVOKE', event.currentTarget); }}>
        <BIcon tone="red"><LinkBreakIcon weight="bold" /></BIcon>
        <span className="b-row__tx"><span className="b-row__t"><span className="b-row__tt">{turnOff}</span></span></span>
      </button></li>
    </ul>
  </BCard>;
}
