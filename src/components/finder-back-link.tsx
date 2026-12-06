'use client';

import {useContext, useSyncExternalStore, type ReactNode, type MouseEvent} from 'react';
import {CaretLeftIcon} from '@phosphor-icons/react/dist/ssr/CaretLeft';
import {AppRouterContext} from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {finderJourney} from '@/lib/finder-journey';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {NavigationLink} from './navigation-link';
import {leaveWithDiscardGuard} from './kit/use-discard-guard';
import styles from './finder-back-link.module.css';

export const useFinderReturn = () => useSyncExternalStore(finderJourney.subscribe, finderJourney.getReturn, () => null);
export const finderBackLabel = (lang: string) => lang === 'es' ? 'Volver a la búsqueda' : 'Back to search';
export function returnToFinder(event: MouseEvent<HTMLAnchorElement>, replace?: (href: string) => void) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!replace || !finderJourney.getReturn()) return;
  event.preventDefault();
  leaveWithDiscardGuard(() => {
    const action = finderJourney.prepareReturn(window.location.pathname + window.location.search + window.location.hash, window.history.state);
    if (action?.kind === 'back') window.history.back();
    else if (action?.kind === 'replace') replace(action.href);
  });
}

/** Preserve the page's ordinary parent; only a proven search visit overrides it. Also supplies Back on top-level pages. */
export function FinderBackLink({href, className, children, empty = null, title = false}: {href?: string; className?: string; children?: ReactNode; empty?: ReactNode; title?: boolean}) {
  const visit = useFinderReturn(), lang = usePortalLang(), router = useContext(AppRouterContext);
  if (!visit && !href) return empty;
  return <NavigationLink data-finder-return={visit ? "" : undefined} className={title ? styles.titleReturn : className} href={visit?.origin ?? href ?? '/app'} intent="auto" onClick={event => returnToFinder(event, router?.replace)}>
    {visit ? <><span className={className === "b-back" ? "b-back__ic b-glass" : undefined} aria-hidden="true"><CaretLeftIcon size={20} weight="bold" /></span>{finderBackLabel(lang)}</> : children}
  </NavigationLink>;
}
