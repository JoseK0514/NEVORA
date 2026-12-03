'use client';

import { useEffect, useRef, useState } from 'react';
import { queryConversations } from '@/lib/conversations/client';
import type { Conversation, ConversationQuery, Message, Resource } from '@/lib/conversations/types';
import { offlineListener, visibleWindowBlur } from '@/lib/offline-hold';
import { createPrivateSnapshotController, PORTAL_SIGNOUT_SIGNAL, PRIVATE_SESSION_ENDED, type PrivatePanelState } from '@/lib/private-snapshot-client';

export type ThreadSelection = { id: string; epoch: string };
export type MessagesView =
  | { kind: 'inbox'; pages: string[] }
  | { kind: 'thread'; thread: ThreadSelection; pages: string[] }
  /* The people picker reads one location at a time (`place`, null: the first on the page) and an optional name filter. */
  | { kind: 'compose'; peoplePages: string[]; locationPages: string[]; place: string | null; search: string };

type Ready = Extract<Resource, { state: 'ready' }>;
type Thread = Pick<Ready, 'state' | 'authority' | 'observedAt' | 'validForMs'> & {
  kind: 'THREAD';
  conversation: Conversation;
  messages: Message[];
  nextCursor: string | null;
};
type Panel = Extract<Ready, { kind: 'INBOX' | 'CONTEXT' }> | Thread | { state: 'unavailable'; reason: string };

const failure = (reason: string): Panel => ({ state: 'unavailable', reason });
const emptyPanel: PrivatePanelState<Panel> = { snapshot: null, paused: false, refreshing: true };
const cursor = (pages: string[]) => pages.at(-1) ?? null;

async function loadPanel(view: MessagesView, authority: string, signal: AbortSignal): Promise<Panel> {
  const read = (query: ConversationQuery) => queryConversations(query, authority, fetch, signal);
  if (view.kind === 'inbox') {
    const inbox = await read({ kind: 'INBOX', cursor: cursor(view.pages), archived: false });
    return inbox.state === 'ready' && inbox.kind === 'INBOX' ? inbox : unavailable(inbox);
  }
  if (view.kind === 'compose') {
    const context = await read({
      kind: 'CONTEXT', employeeCursor: cursor(view.peoplePages), locationCursor: cursor(view.locationPages),
      locationId: view.place, search: view.search,
    });
    return context.state === 'ready' && context.kind === 'CONTEXT' ? context : unavailable(context);
  }
  const identity = { conversationId: view.thread.id, membershipEpoch: view.thread.epoch };
  const [detail, history] = await Promise.all([
    read({ kind: 'DETAIL', ...identity }),
    read({ kind: 'HISTORY', ...identity, cursor: cursor(view.pages) }),
  ]);
  if (detail.state !== 'ready' || detail.kind !== 'DETAIL') return unavailable(detail);
  if (history.state !== 'ready' || history.kind !== 'HISTORY') return unavailable(history);
  return {
    state: 'ready', kind: 'THREAD', authority, conversation: detail.conversation, messages: history.messages,
    nextCursor: history.nextCursor, observedAt: detail.observedAt,
    validForMs: Math.min(detail.validForMs, history.validForMs),
  };
}

function unavailable(resource: Resource): Panel {
  if (resource.state === 'blocked') return failure('access_denied');
  if (resource.state === 'ready' || resource.reason === 'conversations_unavailable') return failure('read_failed');
  return failure(resource.reason);
}

export function useMessagesPanel(view: MessagesView, authority: string, onClear: (reason: 'paused' | 'access' | 'session' | 'invalid_cursor') => void) {
  const [current, setCurrent] = useState<{ view: MessagesView; authority: string; state: PrivatePanelState<Panel> } | null>(null);
  const control = useRef<ReturnType<typeof createPrivateSnapshotController<Panel>> | null>(null);
  const clear = useRef(onClear);
  useEffect(() => { clear.current = onClear; }, [onClear]);

  useEffect(() => {
    const controller = createPrivateSnapshotController<Panel>(
      state => {
        if (state.paused) clear.current('paused');
        else if (state.snapshot?.state === 'unavailable') {
          const { reason } = state.snapshot;
          if (reason === 'invalid_cursor') clear.current(reason);
          else if (reason === 'access_denied' || reason === 'module_off') clear.current('access');
        }
        setCurrent({ view, authority, state });
      },
      signal => loadPanel(view, authority, signal),
      value => value as Panel,
      failure,
      () => 'read_failed',
      { safetyMarginMs: 2500, retainOnReadFailure: true },
    );
    let ended = false;
    const sync = () => {
      if (ended || document.visibilityState === 'hidden' || !navigator.onLine) controller.pause();
      else controller.start();
    };
    const pause = (event: Event) => { if (!visibleWindowBlur(event)) controller.pause(); };
    const offline = offlineListener(controller);
    const end = () => { ended = true; clear.current('session'); controller.pause(); };
    const storage = (event: StorageEvent) => { if (event.key === PORTAL_SIGNOUT_SIGNAL) end(); };
    control.current = controller;
    document.addEventListener('visibilitychange', sync);
    for (const event of ['focus', 'pageshow', 'online']) window.addEventListener(event, sync);
    for (const event of ['blur', 'pagehide']) window.addEventListener(event, pause);
    for (const event of [PRIVATE_SESSION_ENDED, PORTAL_SIGNOUT_SIGNAL]) window.addEventListener(event, end);
    window.addEventListener('offline', offline);
    window.addEventListener('storage', storage);
    sync();
    return () => {
      controller.stop();
      if (control.current === controller) control.current = null;
      document.removeEventListener('visibilitychange', sync);
      for (const event of ['focus', 'pageshow', 'online']) window.removeEventListener(event, sync);
      for (const event of ['blur', 'pagehide']) window.removeEventListener(event, pause);
      for (const event of [PRIVATE_SESSION_ENDED, PORTAL_SIGNOUT_SIGNAL]) window.removeEventListener(event, end);
      window.removeEventListener('offline', offline);
      window.removeEventListener('storage', storage);
    };
  }, [authority, view]);

  const state = current?.view === view && current.authority === authority ? current.state : emptyPanel;
  return { ...state, refresh: () => control.current?.refresh() };
}
