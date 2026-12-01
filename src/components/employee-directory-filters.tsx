"use client";
import { useEffect, useRef, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import styles from "./employee-directory.module.css";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { employeeTeamCopy } from "./employee-team-copy";

const TYPE_DELAY = 300;

/** Filters apply as you type (after a short pause) and as soon as a select
 * changes. Enter submits from the search field. Typed queries replace the
 * history entry, so Back doesn't replay every keystroke. */
export function EmployeeDirectoryFilters({ children, className, pendingLabel, pendingClassName, linkNavigationScope, action = "/app/employees" }: {
  children: ReactNode; className?: string; action?: string; pendingClassName?: string; linkNavigationScope?: string;
  /** The status line while results update; a server parent passes it in the person's language. */
  pendingLabel?: string }) {
  const lang = usePortalLang();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | null>(null);
  const [pending, startTransition] = useTransition();

  function navigate(data: FormData, replace: boolean) {
    const params = new URLSearchParams();
    for (const [key, value] of data) if (typeof value === "string" && value) params.set(key, value);
    const href = params.size ? `${action}?${params.toString()}` : action;
    startTransition(() => (replace ? router.replace(href, { scroll: false }) : router.push(href, { scroll: false })));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timer.current) window.clearTimeout(timer.current);
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
    navigate(new FormData(event.currentTarget, submitter), false);
  }
  function typed(event: FormEvent<HTMLFormElement>) {
    const field = event.target;
    if (field instanceof HTMLSelectElement) { if (timer.current) window.clearTimeout(timer.current); navigate(new FormData(event.currentTarget, applyButton()), false); return; }
    if (!(field instanceof HTMLInputElement) || field.type !== "search") return;
    if (timer.current) window.clearTimeout(timer.current);
    if (event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing) return;
    timer.current = window.setTimeout(() => {
      if (form.current) navigate(new FormData(form.current, applyButton()), true);
    }, TYPE_DELAY);
  }
  // The Apply button carries the current status; status segments are submit buttons too.
  function applyButton() { return form.current?.querySelector<HTMLButtonElement>('button[data-apply]') ?? form.current?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null; }

  useEffect(() => {
    const scope = linkNavigationScope ? form.current?.closest<HTMLElement>(linkNavigationScope) : null;
    function cancelPendingSearch() {
      if (timer.current !== null) window.clearTimeout(timer.current);
    }
    function cancelForLink(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      // A deliberate navigation takes precedence while the old results are still on screen.
      if (event.target instanceof Element && event.target.closest("a[href]")) cancelPendingSearch();
    }
    scope?.addEventListener("click", cancelForLink, true);
    return () => {
      scope?.removeEventListener("click", cancelForLink, true);
      cancelPendingSearch();
    };
  }, [linkNavigationScope]);
  return <form ref={form} action={action} method="get" className={className ?? styles.toolbar} onSubmit={submit} onChange={typed} onCompositionEnd={typed} aria-busy={pending}>
    {children}
    {pending ? <p className={pendingClassName ?? (className ? "premium-note" : styles.pending)} role="status">{pendingLabel ?? employeeTeamCopy(lang).updatingEmployees}</p> : null}
  </form>;
}

/** Reliability R-03: the search field keeps what the person is typing. A results page that arrives for an earlier
 * query never replaces the draft (or moves the caret) while the field has focus; a query that changes from elsewhere
 * (Clear search, Back) fills it in once the field isn't being typed in. */
export function EmployeeSearchInput({ query, placeholder, label, id, autoComplete, maxLength = 128 }: {
  query: string; placeholder: string; label?: string; id?: string; autoComplete?: string; maxLength?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const field = input.current;
    if (field && document.activeElement !== field && field.value !== query) field.value = query;
  }, [query]);
  return <input ref={input} id={id} name="q" type="search" defaultValue={query} placeholder={placeholder} aria-label={label} autoComplete={autoComplete} maxLength={maxLength} />;
}
