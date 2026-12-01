'use client';

import {NavigationLink as Link} from './navigation-link';
import {useEffect, useRef, useState, useSyncExternalStore, type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {XIcon} from '@phosphor-icons/react/dist/ssr/X';
import type {EmployeeNotifications} from '@/lib/employee-view';
import {rowText} from './notification-inbox';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {actionMenuGeometry} from './action-menu-geometry';
import {isPopoverOpen} from './kit/popover-open';
import {NOTIFICATION_COPY, relativeTimeFor} from './notification-copy';
import styles from './notification-preview.module.css';

export function latestNotifications(items: EmployeeNotifications['items']) {
  return [...items].sort((left, right) => Date.parse(right.at) - Date.parse(left.at)).slice(0, 4);
}

type PreviewIssue = 'offline' | 'paused' | 'ended' | 'denied' | 'failed';
type PreviewRead = {ready: EmployeeNotifications | null; refreshing: boolean; issue?: PreviewIssue; onRetry?: () => void; onMarkRead?: (id: string) => Promise<void>};
const subscribeToMount = () => () => {};

/** Opening the disclosure only shows the existing fenced snapshot. Each unread
 * management notice uses the normal read command when its own link is opened. */
export function NotificationPreview({id, trigger, ready, refreshing, issue, onRetry, onMarkRead, onOpenChange, pathname}: PreviewRead & {
  id: string; trigger: RefObject<HTMLButtonElement | null>; onOpenChange: (open: boolean) => void; pathname: string | null;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(subscribeToMount, () => true, () => false);
  const lang = usePortalLang(), t = NOTIFICATION_COPY[lang];
  useEffect(() => {
    const element = menu.current, button = trigger.current;
    if (!element || !button) return;
    const position = () => {
      if (!isPopoverOpen(element)) return;
      const viewport = {width: window.visualViewport?.width ?? document.documentElement.clientWidth,
        height: window.visualViewport?.height ?? window.innerHeight,
        offsetLeft: window.visualViewport?.offsetLeft ?? 0, offsetTop: window.visualViewport?.offsetTop ?? 0};
      const initial = actionMenuGeometry({trigger: button.getBoundingClientRect(), viewport, naturalHeight: 0, align: 'end', preferredWidth: 360});
      element.style.width = `${initial.width}px`;
      const geometry = actionMenuGeometry({trigger: button.getBoundingClientRect(), viewport, naturalHeight: element.scrollHeight + element.offsetHeight - element.clientHeight, align: 'end', preferredWidth: 360});
      Object.assign(element.style, {left: `${geometry.left}px`, top: `${geometry.top}px`, maxHeight: `${geometry.maxHeight}px`});
    };
    const toggle = () => {
      const open = isPopoverOpen(element);
      onOpenChange(open); position();
      if (open) element.querySelector<HTMLHeadingElement>('h2')?.focus({preventScroll: true});
    };
    // Sizing the observed popover inside delivery can queue another observation
    // in the same frame (WebKit reports an undelivered ResizeObserver loop).
    let resizeFrame = 0;
    const resized = () => {
      if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {resizeFrame = 0; position();});
    };
    const observer = new ResizeObserver(resized); observer.observe(element);
    const keydown = (event: KeyboardEvent) => {
      if (!isPopoverOpen(element) || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault(); element.hidePopover(); button.focus({preventScroll:true});
      } else if (event.key === 'Tab' && !event.altKey && !event.metaKey && !event.ctrlKey) {
        // WebKit may skip links on Tab. Move through the preview's actions and leave both ends open.
        const actions = Array.from(element.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]'));
        const current = actions.indexOf(document.activeElement as HTMLElement);
        const next = actions[current + (event.shiftKey ? -1 : 1)];
        if (next) {event.preventDefault(); next.focus();}
      }
    };
    const leave = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && !element.contains(event.relatedTarget) && event.relatedTarget !== button && isPopoverOpen(element)) element.hidePopover();
    };
    element.addEventListener('keydown', keydown); element.addEventListener('focusout', leave);
    element.addEventListener('toggle', toggle);
    window.addEventListener('resize', position); window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position); window.visualViewport?.addEventListener('scroll', position);
    return () => {
      observer.disconnect(); if (resizeFrame) cancelAnimationFrame(resizeFrame);
      element.removeEventListener('toggle', toggle);
      element.removeEventListener('keydown', keydown); element.removeEventListener('focusout', leave);
      window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position); window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [mounted, trigger, onOpenChange]);
  useEffect(() => {if (menu.current && isPopoverOpen(menu.current)) menu.current.hidePopover();}, [pathname]);
  const close = () => menu.current?.hidePopover();
  if (!mounted) return null;
  return createPortal(<div id={id} ref={menu} popover="auto" role="dialog" aria-labelledby={`${id}-title`} className={styles.preview} data-notification-preview="">
    <div className={styles.heading}><h2 tabIndex={-1} id={`${id}-title`}>{t.title}</h2><button type="button" onClick={() => {close(); trigger.current?.focus();}} aria-label={t.close}><XIcon size={20} weight="bold" aria-hidden="true" /></button></div>
    <NotificationPreviewItems ready={ready} refreshing={refreshing} issue={issue} onRetry={onRetry} onMarkRead={onMarkRead} close={close} />
  </div>, document.body);
}

export function NotificationPreviewItems({ready, refreshing, issue, onRetry, onMarkRead, close}: PreviewRead & {close: () => void}) {
  const lang = usePortalLang(), t = NOTIFICATION_COPY[lang];
  const [readFailed, setReadFailed] = useState(false);
  const status = issue === 'ended' ? t.sessionTitle : issue === 'denied' ? t.accessChanged :
    issue === 'offline' ? t.offline : issue === 'paused' ? t.pausedTitle : refreshing ? t.loading : t.failedTitle;
  return <>
    {!ready ? <>
      <p role="status" className={styles.status}>{status}</p>
      {issue === 'failed' && onRetry && <button type="button" className={styles.retry} disabled={refreshing} aria-disabled={refreshing} aria-busy={refreshing}
        onClick={event => {
          if (refreshing) return;
          // The retry control disappears on success. Keep focus on an element that survives the read.
          event.currentTarget.closest('[data-notification-preview]')?.querySelector('h2')?.focus({preventScroll:true});
          onRetry();
        }}>{refreshing ? t.retrying : t.tryAgain}</button>}
      {issue === 'ended' && <Link href="/login" className={styles.all} onClick={close}>{t.signIn}</Link>}
    </> : <>
      {ready.coverage === 'partial' ? <p role="status" className={styles.status}>{t.partial}</p> : null}
      {ready.items.length ? <ul className={styles.items}>{latestNotifications(ready.items).map(item => {
        const text = rowText(item, lang);
        return <li key={item.id}><Link href={item.href} prefetch={false} onClick={() => {
          close();
          if (item.reviewState === 'unread' && onMarkRead) {
            setReadFailed(false); void onMarkRead(item.id).catch(() => setReadFailed(true));
          }
        }} className={styles.item}>
          <span className={styles.title}>{text.title}</span>
          {text.detail ? <span className={styles.detail}>{text.detail}</span> : null}
          <span className={styles.meta}><time dateTime={item.at}>{relativeTimeFor(lang, item.at, ready.timeZone)}</time>{item.reviewState === 'unread' ? <span>{t.reviewUnread}</span> : null}</span>
        </Link></li>;
      })}</ul> : ready.coverage === 'complete' ? <p className={styles.status}>{t.nothingNew}</p> : null}
    </>}
    {readFailed ? <p role="status" className={styles.status}>{t.readFailed}</p> : null}
    <Link href="/app/notifications" prefetch={false} onClick={close} className={styles.all}>{t.seeAll}<CaretRightIcon size={16} weight="bold" aria-hidden="true" /></Link>
  </>;
}
