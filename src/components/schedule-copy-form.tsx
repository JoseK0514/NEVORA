"use client";
import Link from "next/link";
import { withRosterReturn } from "@/lib/scheduling/roster-return";
import { newOperationId } from "@/lib/scheduling/restrictions-client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { parseCopyCommand, type CopyCommand } from "@/lib/scheduling/copy-command";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { scheduleCopy } from "./schedule-copy";
import { copyContext, reuseCopy } from "./schedule-reuse-copy";
// A malformed legacy entry cannot be submitted. Storage access errors still block a fresh copy.
function readPending(key: string): CopyCommand | null {
  const saved = localStorage.getItem(key);
  if (saved === null) return null;
  try {
    return parseCopyCommand(JSON.parse(saved));
  } catch {
    if (localStorage.getItem(key) === saved) localStorage.removeItem(key);
    return null;
  }
}

function releaseCopy(key: string, operationId: string) {
  if (readPending(key)?.operationId === operationId) {
    localStorage.removeItem(key);
    window.dispatchEvent(new Event("nevora-copy-pending"));
  }
}

/** Following the receipt link can confirm a copy even when the original response never arrived. */
export function ConfirmedCopy({actorId, operationId}: {actorId: string; operationId: string}) {
  useEffect(() => {
    try { releaseCopy(`nevora-copy-pending:${actorId}`, operationId); } catch { /* The receipt is still available. */ }
  }, [actorId, operationId]);
  return null;
}

export function ScheduleCopyForm({
  command,
  actorId,
  label,
  className = "button secondary",
  ariaLabel,
  children,
  retryReceipt = false,
  receiptOperationId,
  templateName,
  rosterReturn,
  showContext = false,
}: {
  actorId: string;
  templateName?: string;
  rosterReturn?: string;
  showContext?: boolean;
  label?: ReactNode;
  className?: string;
  ariaLabel?: string;
  children?: ReactNode;
} & (
  | { command: CopyCommand; retryReceipt?: boolean; receiptOperationId?: never }
  | { command?: never; retryReceipt?: never; receiptOperationId: string }
)) {
  const lang = usePortalLang();
  const t = scheduleCopy(lang).copy;
  const r = reuseCopy[lang];
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const focusAsked = useRef(false);
  useEffect(() => {
    if (!focusAsked.current) return;
    (asking ? confirmation.current : opener.current)?.focus();
  }, [asking]);
  const router = useRouter();
  const key = `nevora-copy-pending:${actorId}`;
  const [pending, setPending] = useState<CopyCommand | null>(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const sending = useRef(false);
  const [navigating, startNavigation] = useTransition();
  useEffect(() => {
    if (retryReceipt) return;
    const sync = () => {
      try {
        setPending(readPending(key));
        setReady(true);
      } catch {
        setNotice(t.storageUnavailable);
      }
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("nevora-copy-pending", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("nevora-copy-pending", sync);
    };
  }, [key, retryReceipt, t.storageUnavailable]);
  const onReceipt = retryReceipt || !!receiptOperationId;
  function openReceipt(operationId: string) {
    startNavigation(() => {
      if (onReceipt) router.refresh();
      else router.push(withRosterReturn(`/app/schedule/copy-receipt?operation=${operationId}`, rosterReturn));
    });
  }
  async function send() {
    if (sending.current || navigating || (!ready && !retryReceipt)) return;
    let original: CopyCommand;
    let retry: boolean;
    try {
      const saved = retryReceipt ? null : readPending(key);
      if (receiptOperationId && saved?.operationId !== receiptOperationId) {
        setPending(saved);
        return;
      }
      retry = retryReceipt || !!saved;
      if (saved) original = saved;
      else if (command) original = retryReceipt ? command : { ...command, operationId: newOperationId() };
      else return;
      // A receipt already identifies a durable command. Leave any other pending copy alone.
      if (!onReceipt) {
        localStorage.setItem(key, JSON.stringify(original));
        window.dispatchEvent(new Event("nevora-copy-pending"));
      }
    } catch {
      setNotice(t.notRetained);
      return;
    }
    sending.current = true;
    setBusy(true);
    setNotice(retry ? t.checking : t.copying);
    try {
      const response = await fetch("/api/schedule-copy", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-nevora-schedule-copy": "1",
          "x-nevora-actor": actorId,
        },
        body: JSON.stringify(retryReceipt ? { recover: original.operationId } : original),
      });
      const body = await response.json();
      if (
        response.ok &&
        body.state === "complete" &&
        body.operationId === original.operationId
      ) {
        // The receipt is authoritative even if browser storage became unavailable during the request.
        try { releaseCopy(key, original.operationId); } catch { /* Opening the receipt is still safe. */ }
        openReceipt(original.operationId);
        return;
      }
      if (body?.operationId === original.operationId && response.status === 409 && body.state === "conflict") {
        // The server already has a command under this ID. Its receipt can reconcile it.
        openReceipt(original.operationId);
        return;
      }
      if (body?.operationId === original.operationId && response.status === 400 && body.state === "invalid") {
        releaseCopy(key, original.operationId);
        setNotice(t.didntGoThrough);
        return;
      }
      setNotice(
        response.status === 401 || response.status === 403
          ? t.accessRequired
          : t.unconfirmed,
      );
    } catch {
      setNotice(t.noResponse);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  // A request lost before server capture has no server command. This browser can retry
  // only the retained command for the signed-in actor and the specific receipt being viewed.
  if (receiptOperationId && pending?.operationId !== receiptOperationId) return null;
  const offerRetry = !onReceipt && !!pending;
  const working = busy || navigating;
  const shownCommand = pending ?? command;
  const details = shownCommand ? copyContext(shownCommand, lang, pending ? undefined : templateName) : null;
  const confirming = asking && !offerRetry && !onReceipt && !!details;
  const action = <button
        ref={opener}
        className={className}
        aria-label={working || confirming ? undefined : offerRetry ? t.checkRetry : ariaLabel}
        aria-busy={working || undefined}
        type="button"
        disabled={(!ready && !retryReceipt) || working}
        onClick={() => {
          if (!onReceipt && !pending && !asking) { focusAsked.current = true; setAsking(true); return; }
          void send();
        }}
      >
        {/* Round 5 (Nov 8): a server-built label sits beside children; its own fragment keeps React's list check quiet. */}
        {working ? notice : offerRetry ? t.checkRetry : confirming ? r.copy : <>{label ?? t.copyPrevious}</>}
        {!working && !offerRetry && !confirming && children}
      </button>;
  return (
    <div>
      {!confirming && showContext && details && <p className="c-tpl__context">{r.source}: {details.source}<br />{r.target}: {details.target}<br />{details.locations}</p>}
      {!confirming && action}
      {confirming && <div className="c-rf-confirm" role="group" aria-label={r.confirm} ref={confirmation} tabIndex={-1}>
        <p className="c-rf-text"><strong>{r.confirm}</strong></p>
        <p>{r.source}: {details!.source}<br />{r.target}: {details!.target}<br />{details!.locations}</p>
        <p>{r.effect}</p>
        <div className="c-rf-actions">{action}
        <button type="button" className="c-btn c-btn--secondary" disabled={working} onClick={() => { focusAsked.current = true; setAsking(false); }}>{r.cancel}</button></div>
      </div>}
      {pending && !onReceipt && !working && (
        <p>
          <Link prefetch={false}
            href={withRosterReturn(`/app/schedule/copy-receipt?operation=${pending.operationId}`, rosterReturn)}
          >
            {t.viewOriginal(pending.operationId)}
          </Link>
        </p>
      )}
      {notice && <p role="status" className={working ? "b-sr" : undefined}>{notice}</p>}
    </div>
  );
}
