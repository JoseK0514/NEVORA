"use client";

import { leaveWithDiscardGuard } from "./kit/use-discard-guard";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { finderJourney } from "@/lib/finder-journey";
import { OFFLINE_LINK_EVENT } from "./navigation-link";
import { PRIVATE_SESSION_ENDED } from "@/lib/private-snapshot-client";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlassIcon, XCircleIcon } from "@phosphor-icons/react/ssr";
import type { UserRole } from "@/lib/domain";
import { B_WIDE } from "@/lib/b-viewport";
import type { PayrollCapabilities } from "@/lib/payroll/contracts";
import { finderItemHref, finderItems, finderOverflow, rankFinder, type FinderData, type FinderItem } from "@/lib/finder";
import { usePortalLang, type PortalLang } from "@/lib/i18n/portal-lang";
import { FINDER_KEYWORDS_ES, FINDER_WORDS, navLabel } from "./shell-copy";
import { navigationForRole, teamToolsForRole, type NavContext } from "@/lib/navigation";
import type { NavIconName } from "@/components/nav-icon";
import { finderGlyph } from "@/components/finder-glyph";

/** `offline` is client-only: the phone knew it had no connection, so no request was sent. */
type Remote = { state: "idle" | "loading" | "ready" | "unavailable" | "offline"; data: FinderData | null; at: number };
const FRESH_MS = 60_000;
const noSubscription = () => () => {};
/** The phone chrome query (portal-gusto.css). A phone turned sideways has the tablet layout since review B8 (NV-274). */
const PHONE_QUERY = "(max-width: 760px)";

/** A mouse or trackpad is the main way in (a keyboard is then at hand for the shortcut). */
const FINE_POINTER_QUERY = "(pointer: fine)";

/** Other entries (More › Search) open the one finder dialog through this event. */
export const OPEN_FINDER_EVENT = "nevora:open-finder";
export type OpenFinderDetail = { returnFocusTo?: HTMLElement | null };

/** Status line, checked in this order: a query that couldn't be checked against
 * people never reads "No matches.". */
/** Spanish names for pages and actions; their English names and keywords still match (the finder searches either). */
export function localizeFinder(items: FinderItem[], lang: PortalLang): FinderItem[] {
  if (lang === "en") return items;
  return items.map(item => item.group === "People" || item.group === "Locations" ? item : {
    ...item, label: navLabel(item.label, lang),
    keywords: [item.keywords, item.label.toLocaleLowerCase(), FINDER_KEYWORDS_ES[item.href.split(/[?#]/)[0]]].filter(Boolean).join(" "),
  });
}
const groupKey = (group: string) => group.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function finderStatus(state: Remote["state"], query: string, resultCount: number, lang: PortalLang = "en"): string {
  const F = FINDER_WORDS[lang];
  if (state === "offline") return F.offline;
  if (state === "unavailable") return F.unavailable;
  if (state === "loading") return F.loading;
  // Final polish (confirmations review A #26): the empty answer names what was typed.
  if (state === "ready" && query.trim() && !resultCount) return F.nothing(query.trim());
  return "";
}

/** Upscale S1: where the typed text appears in a result's label, as [start, end) ranges to set in 600. The finder ranks a
 * label that starts with the query, then a word that does, then the text anywhere (lib/finder), so the first word-start
 * match wins over an earlier mid-word one. Several typed words ("add sh") mark each word they start. */
export function finderMatches(label: string, rawQuery: string): Array<[number, number]> {
  const query = rawQuery.trim().toLocaleLowerCase();
  const lower = label.toLocaleLowerCase();
  // A lowercase form of a different length (rare letters) cannot be mapped back onto the label: no emphasis.
  if (!query || lower.length !== label.length) return [];
  const startsWord = (index: number) => index === 0 || !/[\p{L}\p{N}]/u.test(lower[index - 1]);
  const find = (part: string) => {
    let first = -1;
    for (let index = lower.indexOf(part); index >= 0; index = lower.indexOf(part, index + 1)) {
      if (startsWord(index)) return index;
      if (first < 0) first = index;
    }
    return first;
  };
  const whole = find(query);
  if (whole >= 0) return [[whole, whole + query.length]];
  const ranges: Array<[number, number]> = [];
  for (const part of query.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    for (let index = lower.indexOf(part); index >= 0; index = lower.indexOf(part, index + 1)) {
      if (startsWord(index) && !ranges.some(([start, end]) => index < end && index + part.length > start)) { ranges.push([index, index + part.length]); break; }
    }
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

function emphasise(label: string, query: string): ReactNode {
  const ranges = finderMatches(label, query);
  if (!ranges.length) return label;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push(label.slice(at, start));
    parts.push(<b key={start} className="command-finder-match">{label.slice(start, end)}</b>);
    at = end;
  }
  if (at < label.length) parts.push(label.slice(at));
  return parts;
}

/** ⌘K / Ctrl+K finder for managers: pages, common actions, people and
 * locations. Opens instantly (no animation: it's a keyboard tool used often),
 * traps focus in a native modal dialog and returns focus on close. On phones
 * the same dialog fills the screen and opens from the header or More. */
/** "Maria Rivera" → "MR", for a person's row. */
const finderInitials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();

export function CommandFinder({ role, payroll, context }: { role: UserRole; payroll?: PayrollCapabilities; context?: NavContext }) {
  const router = useRouter();
  // The header is intentionally hidden on some phone detail pages. The modal stays inside the styled shell,
  // outside that header, so keyboard and More-entry searches can never create an invisible modal.
  const dialogHost = useSyncExternalStore(noSubscription, () => document.querySelector(".app-shell"), () => null);
  const pathname = usePathname(), search = useSearchParams()?.toString();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFinder = useRef<(query: string | null) => void>(() => {});
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // On a phone the current result is tinted only once the arrow keys move it (upscale M10); a tap needs no highlight.
  const [keyboard, setKeyboard] = useState(false);
  const [placeholder, setPlaceholder] = useState<string | null>(null);
  const [remote, setRemote] = useState<Remote>({ state: "idle", data: null, at: 0 });
  const hint = useRef<HTMLElement>(null);
  const triggerNameId = useId();
  const pendingRead = useRef<AbortController | null>(null);
  const sessionEnded = useRef(false);
  function retireRead() { pendingRead.current?.abort(); pendingRead.current = null; }

  // Review B2 (NV-216): an Employee's or Lead's empty finder lists every one of their pages (they fit), not the first six.
  const perGroup = role === "EMPLOYEE" || role === "LEAD" ? 16 : 6;
  const lang = usePortalLang(), F = FINDER_WORDS[lang];
  // Signed-in Spanish: pages and actions show their Spanish names and match Spanish and English words; people and places
  // are the company's own names and stay as written.
  const all = useMemo(() => localizeFinder(finderItems(role, payroll, remote.data, context), lang), [role, payroll, remote.data, context, lang]);
  const results = useMemo(() => rankFinder(all, query, perGroup), [all, query, perGroup]);
  // Each destination's own glyph, as the sidebar and More draw it.
  const navIcons = useMemo(() => Object.fromEntries([...teamToolsForRole(role, context), ...navigationForRole(role, payroll, context)].map(entry => [entry.href, entry.icon])) as Record<string, NavIconName>, [role, payroll, context]);
  // Review B5 (NV-216): a typed query that matches more than a group shows says so ("6 of 11 people · keep typing").
  const overflow = useMemo(() => finderOverflow(all, query, perGroup), [all, query, perGroup]);

  // Employee desktop (Nov 8, 2026): an Employee's finder lists their own pages only, so it reads nothing and opens only
  // where its top-bar button shows (desktop and tablets, not a phone held sideways).
  const own = role === "EMPLOYEE" || role === "LEAD";
  function load() {
    if (sessionEnded.current) return;
    if (own) { setRemote({ state: "ready", data: null, at: Date.now() }); return; }
    if (remote.state === "loading" || (remote.state === "ready" && Date.now() - remote.at < FRESH_MS)) return;
    retireRead();
    const request = new AbortController(); pendingRead.current = request;
    const current = () => pendingRead.current === request && !request.signal.aborted && !sessionEnded.current;
    setRemote(previous => ({ ...previous, state: "loading" }));
    fetch("/api/manager/finder", { signal: request.signal, credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json", "X-Nevora-Finder": "1" } })
      .then(response => response.ok ? response.json() : Promise.reject(new Error("unavailable")))
      .then((body: { state: string } & Partial<FinderData>) => { if (current()) setRemote(body.state === "ready" ? { state: "ready", data: { people: body.people ?? [], locations: body.locations ?? [] }, at: Date.now() } : { state: "unavailable", data: null, at: 0 }); })
      .catch(() => { if (current()) setRemote({ state: "unavailable", data: null, at: 0 }); })
      .finally(() => { if (pendingRead.current === request) pendingRead.current = null; });
  }
  function open(from?: HTMLElement | null, restoredQuery = "") {
    const element = dialog.current;
    if (!element || element.open || sessionEnded.current) return;
    if (own && !window.matchMedia(B_WIDE).matches) return;
    returnTo.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setQuery(restoredQuery); setActive(0); setKeyboard(false);
    setPlaceholder(window.matchMedia(PHONE_QUERY).matches ? F.placeholderPhone : own ? F.placeholderOwn : F.placeholderDesktop);
    if (navigator.onLine === false && !own) setRemote({ state: "offline", data: null, at: 0 });
    else load();
    element.showModal();
    // Focus inside the same tap, so iOS raises the keyboard.
    input.current?.focus();
  }
  function close() { dialog.current?.close(); }
  function closed() {
    setQuery("");
    const target = returnTo.current;
    returnTo.current = null;
    // The opener can be gone (a More item hides with its menu); its own entry then names a fallback.
    if (target?.isConnected && target.getClientRects().length && document.activeElement !== target) target.focus({ preventScroll: true });
  }
  function go(index: number) {
    const item = results[index];
    if (!item) return;
    const href = finderItemHref(item, pathname ?? "", search ?? "");
    close();
    // Offline clicks (Dec 8, 2026): offline, the finder stays on this page like every other link, and the shell's offline
    // line asks to reconnect and open it again (app-shell.tsx, holdOfflineLinks). Focus returns to what opened the finder.
    if (navigator.onLine === false) { window.dispatchEvent(new CustomEvent(OFFLINE_LINK_EVENT)); return; }
    // A form with edits that are not saved asks "Discard changes?" first (kit/use-discard-guard.ts); otherwise at once.
    leaveWithDiscardGuard(() => {
      finderJourney.begin(window.location.pathname + window.location.search + window.location.hash, href, query, window.history);
      router.push(href);
    });
  }
  function clear() {
    setQuery(""); setActive(0);
    input.current?.focus();
  }

  useEffect(() => {
    // Review B2 (NV-323): the hint is filled once on mount for this device (it no longer swaps from ⌘K on Windows and Linux).
    // Review Nov 14 (TB-012): only a device whose main pointer is a mouse or trackpad gets it. A touch screen has no ⌘K or
    // Ctrl K to press, so there the hint stays empty, and an empty hint is not drawn.
    if (hint.current) hint.current.textContent = !window.matchMedia?.(FINE_POINTER_QUERY).matches ? "" : /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); if (dialog.current?.open) close(); else open(); }
    };
    const fromElsewhere = (event: Event) => open((event as CustomEvent<OpenFinderDetail>).detail?.returnFocusTo);
    const offline = () => { if (!own) { retireRead(); setRemote({ state: "offline", data: null, at: 0 }); } };
    const online = () => { if (dialog.current?.open) load(); };
    window.addEventListener("keydown", shortcut);
    window.addEventListener(OPEN_FINDER_EVENT, fromElsewhere);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener(OPEN_FINDER_EVENT, fromElsewhere);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  });

  // Bind returns to actual history entries, not the last two pages visited. A query never leaves this shell's memory.
  useEffect(() => {
    restoreFinder.current = (restoredQuery: string | null) => {
      if (restoredQuery !== null) open(trigger.current, restoredQuery);
      else close();
    };
  });
  useEffect(() => {
    // Keep one listener through router commits. Next can synchronously render inside its own popstate listener;
    // removing/readding ours on that render would skip the very event that must restore the query.
    const restore = (event: PopStateEvent) => restoreFinder.current(finderJourney.restore(window.location.pathname + window.location.search + window.location.hash, event.state));
    const end = () => { sessionEnded.current = true; retireRead(); finderJourney.reset(); setQuery(""); setRemote({state: "idle", data: null, at: 0}); close(); };
    window.addEventListener("popstate", restore);
    window.addEventListener(PRIVATE_SESSION_ENDED, end);
    return () => { window.removeEventListener("popstate", restore); window.removeEventListener(PRIVATE_SESSION_ENDED, end); };
  }, []);
  useEffect(() => {
    const restoredQuery = finderJourney.commit(window.location.pathname + window.location.search + window.location.hash, window.history);
    if (restoredQuery !== null) restoreFinder.current(restoredQuery);
  }, [pathname, search]);
  useEffect(() => () => { retireRead(); finderJourney.reset(); }, []);

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setKeyboard(true); setActive(index => Math.min(results.length - 1, index + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setKeyboard(true); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); go(active); }
  }
  const current = Math.min(active, Math.max(0, results.length - 1));
  // Review B2 (NV-062): the arrow keys keep the current option in view inside the scrolling list.
  useEffect(() => { if (keyboard) document.getElementById(`command-finder-${current}`)?.scrollIntoView?.({ block: "nearest" }); }, [current, keyboard]);

  return <>
    {/* WCAG 2.5.3: the visible text must read as the same words as the name ("Search Ctrl K"). Text checks such as axe's
      label-content-name-mismatch join an element's text with no separator, so without the space between the label and
      the hint the visible text reads "SearchCtrl K". The trigger is a flex or grid box, where that space is not drawn. */}
    <button ref={trigger} type="button" className="command-finder-trigger" aria-labelledby={`${triggerNameId}-label ${triggerNameId}-shortcut`} onClick={event => open(event.currentTarget)} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K">
      <MagnifyingGlassIcon size={18} weight="bold" aria-hidden="true" /><span id={`${triggerNameId}-label`}>{F.trigger}</span>{" "}<kbd id={`${triggerNameId}-shortcut`} ref={hint} suppressHydrationWarning />
    </button>
    {dialogHost ? createPortal(<dialog ref={dialog} className="command-finder" aria-label={own ? F.dialogOwn : F.dialog} onClose={closed}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="command-finder-panel">
        <div className="command-finder-search">
          <div className="command-finder-field">
            <MagnifyingGlassIcon size={20} weight="bold" aria-hidden="true" />
            <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls="command-finder-results" aria-autocomplete="list"
              aria-activedescendant={results[current] ? `command-finder-${current}` : undefined} aria-label={F.placeholderDesktop}
              placeholder={placeholder ?? F.placeholderDesktop} value={query} autoComplete="off" spellCheck={false} enterKeyHint="go" autoCapitalize="none" autoCorrect="off"
              onChange={event => { setQuery(event.target.value); setActive(0); setKeyboard(false); }} onKeyDown={keys} />
            {query ? <button type="button" className="command-finder-clear" aria-label={F.clear} onClick={clear}>
              <XCircleIcon size={20} weight="fill" aria-hidden="true" />
            </button> : null}
          </div>
          <button type="button" className="command-finder-close" aria-label={F.closeSearch} onClick={close}>{F.close}</button>
        </div>
        <p className="command-finder-status" role="status">{finderStatus(remote.state, query, results.length, lang)}</p>
        {/* Upscale S1: each group's heading is its own presentational row between the options, never inside the first
          option, so the selection tint covers one result only. The options keep their own names. */}
        <ul id="command-finder-results" role="listbox" aria-label={F.results} className="command-finder-results" data-keyboard={keyboard || undefined}>
          {results.map((item, index) => <Fragment key={item.id}>
            {index === 0 || results[index - 1].group !== item.group ? <li role="presentation" aria-hidden="true" className="command-finder-group" id={`command-finder-group-${groupKey(item.group)}`}>{navLabel(item.group, lang)}</li> : null}
            {/* Review B1 (NV-217): each option is described by its group ("Schedule, Actions" vs "Schedule, Pages"). */}
            <li id={`command-finder-${index}`} role="option" aria-selected={index === current} className="command-finder-option" aria-describedby={`command-finder-group-${groupKey(item.group)}`}
              data-group={item.group} onMouseMove={() => { setActive(index); setKeyboard(false); }} onClick={() => go(index)}>
              {/* Review B5 (NV-218), final polish (A #20): each row leads with its destination's own glyph, a person's initials, a pin. */}
              <span className="command-finder-ico" data-group={item.group} aria-hidden="true">{item.group === "People" ? finderInitials(item.label) : finderGlyph(item, navIcons)}</span>
              <span className="command-finder-label"><span className="command-finder-text">{emphasise(item.label, query)}</span></span>{item.detail ? <span className="command-finder-detail">{navLabel(item.detail, lang)}</span> : null}
            </li>
          </Fragment>)}
        </ul>
        {overflow.length ? <p className="command-finder-more">{overflow.map(entry => F.shownOf(entry.shown, entry.total, navLabel(entry.group, lang))).join(" · ")} · {F.keepTyping}</p> : null}
        {/* With nothing to move through or open, only the way out is offered. */}
        <p className="command-finder-hint" aria-hidden="true">{results.length ? <><kbd>↑</kbd><kbd>↓</kbd> {F.move} · <kbd>Enter</kbd> {F.open} · </> : null}<kbd>Esc</kbd> {F.toClose}</p>
      </div>
    </dialog>, dialogHost) : null}
  </>;
}
