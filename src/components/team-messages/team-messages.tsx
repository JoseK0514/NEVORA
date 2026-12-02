'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CaretRightIcon, ChatTextIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { BAvatar, BButton, BCallout, BCard, BState } from '@/components/owner-b/b-kit';
import { CorpButton } from '@/components/corp/corp';
import { ManagerMessagesPage } from '@/components/messages-manager-b';
import { recoverConversation, submitConversation } from '@/lib/conversations/client';
import { parseCommand } from '@/lib/conversations/model';
import type { Conversation, ConversationCommand, Message, Receipt } from '@/lib/conversations/types';
import { teamMessagesCopy, type MessagesCopy, type MessagesLang, type MessagesRole } from './copy';
import { useMessagesPanel, type MessagesView } from './use-messages-panel';
import './team-messages.css';

/* Team messages (Fuel review fixes, Dec 2, 2026). The page uses the Updates frame (ManagerMessagesPage): the band's hero
 * with its back circle on a phone, the full-width band from 768px, and the cards under it. The inbox, a thread and New
 * conversation are views of one page; their back links point at this page, and a click on one switches the view here
 * instead of reloading. Drafts survive a pause (the tab hidden, the window left); only a lost session or lost access
 * clears them. */

const PAGE = '/app/team-messages';
const TITLE_ID = 'team-messages-title';
const inboxView = (): MessagesView => ({ kind: 'inbox', pages: [] });
const newView = (): MessagesView => ({ kind: 'compose', peoplePages: [], locationPages: [], place: null, search: '' });

type Action = {
  command: ConversationCommand;
  phase: 'sending' | 'checking' | 'unknown' | 'retry';
};

function conversationTitle(conversation: Conversation, viewer: string, t: MessagesCopy) {
  return conversation.title || conversation.members.find(person => person.employeeId !== viewer)?.name || t.unavailableName;
}

/** The visible page title (the phone hero's or the desktop band's): it takes focus when the view changes. */
function focusTitle() {
  for (const id of [`b-${TITLE_ID}`, TITLE_ID]) {
    const heading = document.getElementById(id);
    if (heading && heading.offsetParent !== null) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: false });
      return;
    }
  }
}

export function TeamMessages({ authority, viewer, role, lang, timeZone }: {
  authority: string; viewer: string; role: MessagesRole; lang: MessagesLang; timeZone: string;
}) {
  const t = teamMessagesCopy[lang];
  const [view, setView] = useState<MessagesView>(inboxView);
  const [reply, setReply] = useState('');
  const [group, setGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState<Action | null>(null);
  const [notice, setNotice] = useState('');
  const [follow, setFollow] = useState(0);
  const action = useRef<Action | null>(null);
  const lastView = useRef(view.kind);
  const focusPeople = useRef(false);
  const reading = useRef('');
  const clearDrafts = useCallback(() => {
    setReply(''); setGroup(false); setGroupName(''); setPeople([]); setNames({}); setSearch('');
  }, []);
  const panel = useMessagesPanel(view, authority, reason => {
    // A pause (tab hidden, window left, offline while away) keeps what the person typed and picked; only server data
    // goes. Losing the session or access clears everything.
    if (reason === 'paused') return;
    clearDrafts();
    action.current = null; setPending(null); setNotice('');
  });
  const data = panel.snapshot?.state === 'ready' ? panel.snapshot : null;
  const requestFailed = panel.snapshot?.state === 'unavailable' ? panel.snapshot : null;
  const disabled = requestFailed?.reason === 'module_off';
  const denied = disabled || requestFailed?.reason === 'access_denied';
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  const online = !panel.paused && !offline;
  const canWrite = !!data && online && !pending;

  useEffect(() => {
    if (lastView.current !== view.kind) {
      lastView.current = view.kind;
      focusTitle();
    }
  }, [view]);

  const changeView = useCallback((next: MessagesView) => {
    if (action.current) return;
    if (next.kind !== 'thread') setReply('');
    if (next.kind !== 'compose') { setGroup(false); setGroupName(''); setPeople([]); setNames({}); setSearch(''); }
    setNotice('');
    setView(next);
  }, []);

  // The hero's and the band's back links point at this page. A plain click returns to the inbox here; a modified click
  // (new tab) still opens the page fresh.
  useEffect(() => {
    if (view.kind === 'inbox') return;
    const back = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a.b-back, a.c-nav__back');
      if (!(link instanceof HTMLAnchorElement) || new URL(link.href, window.location.href).pathname !== PAGE) return;
      event.preventDefault();
      changeView(inboxView());
    };
    document.addEventListener('click', back, true);
    return () => document.removeEventListener('click', back, true);
  }, [view.kind, changeView]);

  // An expired or foreign page cursor can't be read again: start the list over rather than failing on every retry.
  useEffect(() => {
    if (requestFailed?.reason !== 'invalid_cursor') return;
    setView(current => current.kind === 'compose'
      ? { ...current, peoplePages: [], locationPages: [], place: null }
      : current.pages.length ? { ...current, pages: [] } : current);
  }, [requestFailed]);

  // The name filter applies after a short pause in typing.
  useEffect(() => {
    if (view.kind !== 'compose') return;
    const query = search.trim();
    if (query === view.search) return;
    const timer = window.setTimeout(() => setView(current => current.kind === 'compose' ? { ...current, search: query, peoplePages: [] } : current), 300);
    return () => window.clearTimeout(timer);
  }, [search, view]);

  const finish = (receipt: Receipt) => {
    if (receipt.kind === 'SEND') {
      setReply('');
      setNotice(t.sent);
      setFollow(value => value + 1);
      if (view.kind === 'thread' && view.pages.length) setView({ ...view, pages: [] });
      else panel.refresh();
    } else {
      clearDrafts();
      setNotice(t.started);
      setView({ kind: 'thread', thread: { id: receipt.conversationId, epoch: receipt.membershipEpoch }, pages: [] });
    }
  };

  async function resolveCommand(phase: Action['phase'], command: ConversationCommand) {
    const current: Action = { command, phase };
    action.current = current;
    setPending(current);
    setNotice('');
    const result = phase === 'checking' ? await recoverConversation(command) : await submitConversation(command);
    if (action.current !== current) return;
    if (result.status === 'outcome_unknown' || phase === 'checking' && result.status === 'unavailable' && result.reason !== 'module_off') {
      const waiting: Action = {
        command, phase: phase === 'checking' && result.status === 'outcome_unknown' ? 'retry' : 'unknown',
      };
      action.current = waiting;
      setPending(waiting);
      return;
    }
    action.current = null;
    setPending(null);
    if (result.status === 'committed') finish(result);
    else if (result.status === 'unavailable' && result.reason === 'module_off') panel.refresh();
    else {
      setNotice(result.status === 'blocked' ? t.denied : result.status === 'conflict' ? t.changed : t.writeFailed);
      panel.refresh();
    }
  }

  function send(command: ConversationCommand) {
    if (action.current || !online) return;
    const parsed = parseCommand(command);
    if (!parsed) { setNotice(t.writeFailed); return; }
    void resolveCommand('sending', parsed);
  }

  function sendReply(evt: FormEvent, conversation: Conversation) {
    evt.preventDefault();
    if (!canWrite || !reply.trim()) return;
    if ([...reply.trim()].length > 2000) { setNotice(t.tooLong); return; }
    send({
      kind: 'SEND', operationId: crypto.randomUUID(), authority, conversationId: conversation.id,
      membershipEpoch: conversation.membershipEpoch, expectedRevision: conversation.revision,
      messageId: crypto.randomUUID(), body: reply.trim(),
    });
  }

  const context = data?.kind === 'CONTEXT' ? data : null;
  const thread = data?.kind === 'THREAD' ? data : null;
  const currentPages = view.kind === 'compose' ? view.peoplePages : view.pages;

  // Opening a thread at its newest messages marks it read, in the background: no status, no not-confirmed card.
  useEffect(() => {
    if (!thread || currentPages.length || !online || thread.conversation.unread === 0) return;
    const through = thread.messages[0]?.sequence;
    const key = `${thread.conversation.id}:${through}`;
    if (!through || reading.current === key) return;
    reading.current = key;
    void submitConversation({
      kind: 'MARK_READ', operationId: crypto.randomUUID(), authority, conversationId: thread.conversation.id,
      membershipEpoch: thread.conversation.membershipEpoch, expectedRevision: thread.conversation.revision, throughSequence: through,
    }).then(result => { if (result.status === 'committed') panel.refresh(); });
  }, [thread, currentPages.length, online, authority, panel]);

  const compose = view.kind === 'compose' ? view : null;
  const location = context ? context.locations.find(item => item.id === compose?.place)?.id ?? context.locations[0]?.id ?? '' : '';
  const placeName = context?.locations.find(item => item.id === location)?.name ?? '';
  const eligible = context?.employees.filter(person => person.id !== viewer && person.eligibleLocationIds.includes(location)) ?? [];
  const selected = new Set(people);
  const wantsGroup = !!context?.management && group;
  const title = view.kind === 'compose' ? t.new : thread ? conversationTitle(thread.conversation, viewer, t) : t.title;
  const wait = pending?.phase === 'sending' || pending?.phase === 'checking';
  const peopleKey = context ? context.employees.map(person => person.id).join('|') : '';

  // After "More people" or "Previous page", focus moves to the first person of the new page.
  useEffect(() => {
    if (!focusPeople.current || !context) return;
    focusPeople.current = false;
    document.querySelector<HTMLInputElement>('.tm-people input:not(:disabled)')?.focus();
  }, [peopleKey, context]);

  const pageBack = () => setView(current => current.kind === 'compose'
    ? { ...current, peoplePages: current.peoplePages.slice(0, -1) }
    : { ...current, pages: current.pages.slice(0, -1) });
  const pageForward = (next: string) => setView(current => current.kind === 'compose'
    ? { ...current, peoplePages: [...current.peoplePages, next] }
    : { ...current, pages: [...current.pages, next] });

  function pick(person: { id: string; name: string }, checked: boolean) {
    setNames(current => ({ ...current, [person.id]: person.name }));
    setPeople(current => !wantsGroup ? [person.id] : checked ? [...current.filter(id => id !== person.id), person.id] : current.filter(id => id !== person.id));
  }

  function startConversation(evt: FormEvent) {
    evt.preventDefault();
    if (!canWrite) return;
    // The button stays available so a missing choice is named here, and focus goes to it.
    if (wantsGroup && !groupName.trim()) { setNotice(t.needGroupName); document.getElementById('team-group-name')?.focus(); return; }
    if (!location || !people.length) {
      setNotice(t.needPerson);
      document.querySelector<HTMLElement>(location ? '.tm-people input:not(:disabled), #team-people-search' : '#team-message-location')?.focus();
      return;
    }
    const base = { operationId: crypto.randomUUID(), conversationId: crypto.randomUUID(), authority, locationId: location, context: null };
    send(wantsGroup
      ? { ...base, kind: 'CREATE_GROUP', title: groupName.trim(), memberIds: people }
      : { ...base, kind: 'CREATE_DIRECT', peerId: people[0] });
  }

  const creating = !!pending?.command.kind.startsWith('CREATE');
  const notConfirmed = pending && !wait ? <BCallout tone="amber" title={t.unknownTitle} role="alert"
    action={<div className="tm-actions">
      <BButton kind="ghost" disabled={!online} onClick={() => { void resolveCommand('checking', pending.command); }}>{creating ? t.checkCreate : t.check}</BButton>
      {pending.phase === 'retry' && <BButton kind="quiet" disabled={!online} onClick={() => { void resolveCommand('sending', pending.command); }}>{creating ? t.resubmitCreate : t.resubmit}</BButton>}
    </div>}>{creating ? t.unknownCreateLine : t.unknownLine}</BCallout> : null;
  const checkingNow = pending?.phase === 'checking';
  const status = <p className="tm-status" role="status" aria-live="polite">{checkingNow ? t.checking : notice}</p>;

  const back = view.kind === 'inbox' ? { href: '/app/more', label: t.more } : { href: PAGE, label: t.title };
  const newButton = view.kind === 'inbox' && data;

  let cards: ReactNode;
  if (!data) {
    const offLine = disabled ? t.offLine(role) : denied ? t.deniedLine(role) : undefined;
    cards = <BCard>
      {requestFailed || panel.paused
        ? <BState kind={panel.paused ? offline ? 'offline' : 'paused' : denied ? 'locked' : 'failed'}
            title={panel.paused ? offline ? t.offline : t.paused : disabled ? t.disabled : denied ? t.denied : t.failed}
            line={panel.paused ? undefined : offLine}
            action={panel.paused ? undefined : disabled && role === 'OWNER' ? { label: t.openFeatures, href: '/app/settings/features' }
              : denied ? { label: t.home, href: '/app' } : { label: t.retry, onClick: panel.refresh, retry: true }} />
        : <BState kind="loading" title={t.loading} />}
    </BCard>;
  } else if (data.kind === 'INBOX') {
    cards = <BCard label={t.title}>
      {data.conversations.length > 0
        ? <ul className="tm-list">{data.conversations.map(conversation => {
            const name = conversationTitle(conversation, viewer, t);
            return <li key={conversation.id}>
              <button className="tm-row" type="button" disabled={!online} onClick={() => {
                changeView({ kind: 'thread', thread: { id: conversation.id, epoch: conversation.membershipEpoch }, pages: [] });
              }}>
                <BAvatar name={name} />
                <span className="tm-row-copy"><strong>{name}</strong>
                  {conversation.unread > 0 && <span className="tm-unread">{t.unread(conversation.unread)}</span>}
                </span>
                <CaretRightIcon className="tm-chevron" weight="bold" aria-hidden="true" />
              </button>
            </li>;
          })}</ul>
        : <BState kind="empty" title={t.empty} line={t.emptyLine} icon={<ChatTextIcon weight="bold" />} />}
      {(currentPages.length > 0 || data.nextCursor) && <div className="tm-actions tm-pager">
        {currentPages.length > 0 && <BButton kind="quiet" disabled={!online} onClick={pageBack}>{t.previous}</BButton>}
        {data.nextCursor && <BButton kind="quiet" disabled={!online} onClick={() => pageForward(data.nextCursor!)}>{t.moreThreads}</BButton>}
      </div>}
    </BCard>;
  } else if (thread) {
    const peerGone = thread.conversation.kind === 'DIRECT' && !thread.conversation.members.some(person => person.employeeId !== viewer);
    cards = <BCard label={title}>
      {(currentPages.length > 0 || thread.nextCursor) && <div className="tm-actions tm-pager tm-pager--top">
        {thread.nextCursor && <BButton kind="quiet" disabled={!online} onClick={() => pageForward(thread.nextCursor!)}>{t.older}</BButton>}
        {currentPages.length > 0 && <BButton kind="quiet" disabled={!online} onClick={pageBack}>{t.newer}</BButton>}
      </div>}
      <MessageList key={thread.conversation.id} messages={thread.messages} conversation={thread.conversation} viewer={viewer} t={t}
        timeZone={timeZone} latest={currentPages.length === 0} follow={follow} />
      {peerGone && <div className="tm-padded"><BCallout tone="grey">{t.peerGone}</BCallout></div>}
      {!thread.conversation.archived && !peerGone && <form className="tm-reply" onSubmit={event => sendReply(event, thread.conversation)}>
        <label htmlFor="team-reply">{t.reply}</label>
        <ShortcutField t={t}>{describedBy => <textarea id="team-reply" rows={3} autoComplete="off" inputMode="text" aria-describedby={describedBy}
          value={reply} onChange={event => setReply(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }} readOnly={!!pending} disabled={!online} maxLength={4000} />}</ShortcutField>
        {notConfirmed}
        <div className="tm-actions">
          <BButton type="submit" disabled={!canWrite || !reply.trim()} busy={pending?.phase === 'sending'} busyLabel={t.sending} keepFocus>{t.send}</BButton>
          {status}
        </div>
      </form>}
    </BCard>;
  } else if (context && compose) {
    const query = compose.search;
    cards = <BCard label={t.new}>
      <form className="tm-padded tm-form" onSubmit={startConversation}>
        <div className="tm-field">
          <label htmlFor="team-message-location">{t.location}</label>
          <select id="team-message-location" value={location} disabled={!!pending || !online} onChange={event => {
            setPeople([]); setNames({});
            setView({ ...compose, place: event.target.value, peoplePages: [] });
          }}>
            {!location && <option value="">{t.chooseLocation}</option>}
            {context.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {(context.nextLocationCursor || compose.locationPages.length > 0) && <div className="tm-actions">
            {compose.locationPages.length > 0 && <BButton kind="quiet" disabled={!!pending} onClick={() => {
              setPeople([]); setNames({}); setView({ ...compose, place: null, peoplePages: [], locationPages: compose.locationPages.slice(0, -1) });
            }}>{t.previous}</BButton>}
            {context.nextLocationCursor && <BButton kind="quiet" disabled={!!pending} onClick={() => {
              setPeople([]); setNames({}); setView({ ...compose, place: null, peoplePages: [], locationPages: [...compose.locationPages, context.nextLocationCursor!] });
            }}>{t.moreLocations}</BButton>}
          </div>}
        </div>
        {context.management && <fieldset>
          <legend>{t.kind}</legend>
          <div className="tm-choice-row">
            <label className="tm-option"><input type="radio" checked={!group} name="conversation-kind" disabled={!!pending || !online}
              onChange={() => { setGroup(false); setPeople([]); }} />{t.direct}</label>
            <label className="tm-option"><input type="radio" checked={group} name="conversation-kind" disabled={!!pending || !online}
              onChange={() => { setGroup(true); setPeople([]); }} />{t.group}</label>
          </div>
        </fieldset>}
        {wantsGroup && <div className="tm-field">
          <label htmlFor="team-group-name">{t.groupName}</label>
          <input id="team-group-name" autoComplete="off" inputMode="text" value={groupName} disabled={!!pending || !online} maxLength={120} aria-required="true"
            onChange={event => setGroupName(event.target.value)} />
        </div>}
        {people.length > 0 && <div className="tm-picked">
          <p className="tm-label" id="team-picked-label">{t.picked}</p>
          <ul className="tm-picked-list" aria-labelledby="team-picked-label">{people.map(id => <li key={id}>
            <BAvatar name={names[id]} size={32} /><span className="tm-picked-name">{names[id] ?? id}</span>
            <button type="button" className="tm-remove" aria-label={t.remove(names[id] ?? id)} disabled={!!pending}
              onClick={() => setPeople(current => current.filter(person => person !== id))}><XIcon weight="bold" aria-hidden="true" /></button>
          </li>)}</ul>
        </div>}
        <fieldset>
          <legend>{placeName ? t.peopleAt(placeName) : t.people}</legend>
          <div className="tm-field">
            <label htmlFor="team-people-search">{t.find}</label>
            <input id="team-people-search" type="search" autoComplete="off" inputMode="search" enterKeyHint="search" maxLength={60}
              value={search} disabled={!!pending || !online} onChange={event => setSearch(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
          </div>
          <p className="tm-meta" role="status" aria-live="polite" hidden={eligible.length > 0}>{eligible.length === 0 ? query ? t.noMatch(query) : t.nobodyHere : ''}</p>
          <div className="tm-people">{eligible.map(person => <label className="tm-option" key={person.id}>
            <input name="conversation-person" type={wantsGroup ? 'checkbox' : 'radio'} aria-label={person.name} checked={selected.has(person.id)}
              disabled={!!pending || !online || wantsGroup && selected.size >= 19 && !selected.has(person.id)}
              onChange={event => pick(person, event.target.checked)} />
            <BAvatar name={person.name} />{person.name}
          </label>)}</div>
          {(compose.peoplePages.length > 0 || context.nextEmployeeCursor) && <div className="tm-actions tm-pager">
            {compose.peoplePages.length > 0 && <BButton kind="quiet" disabled={!online || !!pending} onClick={() => { focusPeople.current = true; pageBack(); }}>{t.previous}</BButton>}
            {context.nextEmployeeCursor && <BButton kind="quiet" disabled={!online || !!pending} onClick={() => { focusPeople.current = true; pageForward(context.nextEmployeeCursor!); }}>{t.morePeople}</BButton>}
          </div>}
        </fieldset>
        {people.length > 0 && <p className="tm-meta">{t.selected(people.length)}</p>}
        {notConfirmed}
        <div className="tm-actions">
          <BButton type="submit" disabled={!canWrite}
            busy={pending?.phase === 'sending'} busyLabel={t.starting} keepFocus>{t.start}</BButton>
          {status}
        </div>
      </form>
    </BCard>;
  }

  return <ManagerMessagesPage className="tm-page" lang={lang} titleId={TITLE_ID} title={title} back={back} deskBack={view.kind !== 'inbox'}
    phoneRight={newButton ? <BButton kind="white" disabled={!!pending} onClick={() => changeView(newView())}><PlusIcon size={17} weight="bold" aria-hidden="true" />{t.new}</BButton> : undefined}
    action={newButton ? <CorpButton type="button" size="md" disabled={!!pending} onClick={() => changeView(newView())}><PlusIcon className="c-ic c-ic--s" weight="bold" aria-hidden="true" />{t.new}</CorpButton> : undefined}
    busy={!data && !requestFailed && !panel.paused} cards={cards} />;
}

/** The keyboard hint shows (and describes the field) only where there is a keyboard: a fine pointer. */
function ShortcutField({ t, children }: { t: MessagesCopy; children: (describedBy: string | undefined) => ReactNode }) {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setFine(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return <>
    {children(fine ? 'team-reply-shortcut' : undefined)}
    {fine && <p id="team-reply-shortcut" className="tm-meta tm-shortcut">{t.sendShortcut}</p>}
  </>;
}

const dayKey = (date: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

function MessageList({ messages, conversation, viewer, t, timeZone, latest, follow }: {
  messages: Message[]; conversation: Conversation; viewer: string; t: MessagesCopy; timeZone: string; latest: boolean; follow: number;
}) {
  const list = useRef<HTMLOListElement>(null);
  const nearLatest = useRef(true);
  // While the reader is up in the history, the loaded window stays put; newer messages wait behind a pill.
  const [shown, setShown] = useState(messages);
  const newest = messages[0]?.sequence ?? '0';
  const shownNewest = shown[0]?.sequence ?? '0';
  const waiting = latest && BigInt(newest) > BigInt(shownNewest);
  useEffect(() => {
    if (!latest || nearLatest.current || shown.length === 0) setShown(messages);
  }, [messages, latest, shown.length]);
  useEffect(() => { nearLatest.current = true; setShown(messages); }, [follow]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownKey = shown[0]?.sequence;
  useEffect(() => {
    if (latest && nearLatest.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [latest, shownKey]);
  const format = useMemo(() => ({
    time: new Intl.DateTimeFormat(t.timeLocale, { hour: 'numeric', minute: '2-digit', timeZone }),
    day: new Intl.DateTimeFormat(t.timeLocale, { weekday: 'short', month: 'short', day: 'numeric', timeZone }),
  }), [t.timeLocale, timeZone]);
  if (shown.length === 0) return <p className="tm-padded">{t.noMessages}</p>;
  const names = new Map(conversation.members.map(person => [person.employeeId, person.name]));
  const now = new Date();
  const today = dayKey(now, timeZone), yesterday = dayKey(new Date(now.getTime() - 86_400_000), timeZone);
  const items: ReactNode[] = [];
  let previous = '';
  for (const message of [...shown].reverse()) {
    const at = new Date(message.persistedAt), key = dayKey(at, timeZone);
    if (key !== previous) {
      previous = key;
      items.push(<li className="tm-day" key={`day-${key}`}><h3>{key === today ? t.today : key === yesterday ? t.yesterday : format.day.format(at)}</h3></li>);
    }
    const own = message.authorId === viewer;
    items.push(<li className={own ? 'tm-own' : undefined} key={message.id}>
      <div className="tm-bubble">
        <p className="tm-message-meta"><strong>{own ? t.you : names.get(message.authorId) ?? t.unknownAuthor}</strong>
          <time dateTime={message.persistedAt}>{format.time.format(at)}</time></p>
        <p className="tm-body">{message.body}</p>
      </div>
    </li>);
  }
  return <div className="tm-history">
    <ol className="tm-messages" aria-label={t.history} tabIndex={0} ref={list} onScroll={event => {
      const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
      nearLatest.current = scrollHeight - clientHeight - scrollTop <= 48;
      if (nearLatest.current && waiting) setShown(messages);
    }}>{items}</ol>
    {waiting && <button type="button" className="tm-pill" onClick={() => {
      nearLatest.current = true;
      setShown(messages);
      window.requestAnimationFrame(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; list.current?.focus(); });
    }}>{t.newMessages}</button>}
  </div>;
}
