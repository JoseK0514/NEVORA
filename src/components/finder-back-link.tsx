'use client';

import {useSyncExternalStore, type ReactNode, type MouseEvent} from 'react';
import {CaretLeftIcon} from '@phosphor-icons/react/dist/ssr/CaretLeft';
import {finderJourney} from '@/lib/finder-journey';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {NavigationLink} from './navigation-link';
import {leaveWithDiscardGuard} from './kit/use-discard-guard';
import styles from './finder-back-link.module.css';

export const useFinderReturn = () => useSyncExternalStore(finderJourney.subscribe, finderJourney.getReturn, () => null);
export const finderBackLabel = (lang: string) => lang === 'es' ? 'Volver a la búsqueda' : 'Back to search';
export function returnToFinder(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !finderJourney.canGoBack(window.history.state)) return;
  event.preventDefault();
  leaveWithDiscardGuard(() => window.history.back());
}

/** Preserve the page's ordinary parent; only a proven search visit overrides it. Also supplies Back on top-level pages. */
export function FinderBackLink({href, className, children, empty = null, title = false}: {href?: string; className?: string; children?: ReactNode; empty?: ReactNode; title?: boolean}) {
  const visit = useFinderReturn(), lang = usePortalLang();
  if (!visit && !href) return empty;
  return <NavigationLink data-finder-return={visit ? "" : undefined} className={title ? styles.titleReturn : className} href={visit?.origin ?? href ?? '/app'} intent="auto" onClick={returnToFinder}>
    {visit ? <><span className={className === "b-back" ? "b-back__ic b-glass" : undefined} aria-hidden="true"><CaretLeftIcon size={20} weight="bold" /></span>{finderBackLabel(lang)}</> : children}
  </NavigationLink>;
}
