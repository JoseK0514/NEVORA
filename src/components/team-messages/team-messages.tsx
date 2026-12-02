'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CaretLeftIcon, CaretRightIcon, ChatTextIcon, PaperPlaneTiltIcon, PlusIcon } from '@phosphor-icons/react';
import { BAvatar, BButton, BCard, BHero, BState } from '@/components/owner-b/b-kit';
import { recoverConversation, submitConversation } from '@/lib/conversations/client';
import { parseCommand } from '@/lib/conversations/model';
import type { Conversation, ConversationCommand, Message, Receipt } from '@/lib/conversations/types';
import { teamMessagesCopy, type MessagesCopy, type MessagesLang } from './copy';
import { useMessagesPanel, type MessagesView } from './use-messages-panel';
import './team-messages.css';

const inboxView = (): MessagesView => ({ kind: 'inbox', pages: [] });
const newView = (): MessagesView => ({ kind: 'compose', peoplePages: [], locationPages: [] });

type Action = {
  command: ConversationCommand;
  phase: 'sending' | 'checking' | 'unknown' | 'retry';
};

function conversationTitle(conversation: Conversation, viewer: string, t: MessagesCopy) {
  return conversation.title || conversation.members.find(person => person.employeeId !== viewer)?.name || t.unavailableName;
}

export function TeamMessages({ authority, viewer, lang, timeZone }: {
  authority: string; viewer: string; lang: MessagesLang; timeZone: string;
}) {
  const t = teamMessagesCopy[lang];
  const [view, setView] = useState<MessagesView>(inboxView);
  const [reply, setReply] = useState('');
  const [place, setPlace] = useState('');
  const [group, setGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [pending, setPending] = useState<Action | null>(null);
  const [notice, setNotice] = useState('');
  const action = useRef<Action | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const lastView = useRef(view.kind);
  const clearDrafts = () => { setReply(''); setPlace(''); setGroup(false); setGroupName(''); setPeople([]); };
  const panel = useMessagesPanel(view, authority, reason => {
    clearDrafts();
    if (reason !== 'paused') { action.current = null; setPending(null); setNotice(''); }
  });
  const data = panel.snapshot?.state === 'ready' ? panel.snapshot : null;
  const requestFailed = panel.snapshot?.state === 'unavailable' ? panel.snapshot : null;
  const disabled = requestFailed?.reason === 'module_off';
  const denied = disabled || requestFailed?.reason === 'access_denied';
  const online = !panel.paused && typeof navigator !== 'undefined' && navigator.onLine;
  const canWrite = !!data && online && !pending;

  useEffect(() => {
    if (lastView.current !== view.kind) {
      lastView.current = view.kind;
      heading.current?.querySelector('h1')?.focus();
    }
  }, [view]);

  const changeView = (next: MessagesView) => {
    if (action.current) return;
    clearDrafts();
    setNotice('');
    setView(next);
  };

  const finish = (receipt: Receipt) => {
    if (receipt.kind === 'SEND') {
      setReply('');
      setNotice(t.sent);
      if (view.kind === 'thread' && view.pages.length) setView({ ...view, pages: [] });
      else panel.refresh();
    } else if (receipt.kind === 'MARK_READ') {
      setNotice(t.read);
      panel.refresh();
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
    if (result.status === 'outcome_unknown' || phase === 'checking' && result.status === 'unavailable') {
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
  const location = context?.locations.find(item => item.id === place)?.id ?? context?.locations[0]?.id ?? '';
  const eligible = context?.employees.filter(person => person.id !== viewer && person.eligibleLocationIds.includes(location)) ?? [];
  const selected = new Set(people);
  const wantsGroup = !!context?.management && group;
  const thread = data?.kind === 'THREAD' ? data : null;
  const title = view.kind === 'compose' ? t.new : thread ? conversationTitle(thread.conversation, viewer, t) : t.title;
  const wait = pending?.phase === 'sending' || pending?.phase === 'checking';
  const currentPages = view.kind === 'compose' ? view.peoplePages : view.pages;
  const pageBack = () => setView(current => current.kind === 'compose'
    ? { ...current, peoplePages: current.peoplePages.slice(0, -1) }
    : { ...current, pages: current.pages.slice(0, -1) });
  const pageForward = (next: string) => setView(current => current.kind === 'compose'
    ? { ...current, peoplePages: [...current.peoplePages, next] }
    : { ...current, pages: [...current.pages, next] });

  function startConversation(evt: FormEvent) {
    evt.preventDefault();
    if (!canWrite || !location || !people.length || (wantsGroup && !groupName.trim())) return;
    const base = { operationId: crypto.randomUUID(), conversationId: crypto.randomUUID(), authority, locationId: location, context: null };
    send(wantsGroup
      ? { ...base, kind: 'CREATE_GROUP', title: groupName.trim(), memberIds: people }
      : { ...base, kind: 'CREATE_DIRECT', peerId: people[0] });
  }

  return <div className="tm-page" lang={lang} ref={heading}>
    <BHero title={title} titleId="team-messages-title" right={view.kind === 'inbox' && data
      ? <BButton kind="glass" disabled={!!pending} onClick={() => changeView(newView())}><PlusIcon weight="bold" aria-hidden="true" />{t.new}</BButton>
      : undefined}>
      {view.kind !== 'inbox' && <BButton kind="glass" disabled={!!pending} onClick={() => changeView(inboxView())}>
        <CaretLeftIcon weight="bold" aria-hidden="true" />{t.back}
      </BButton>}
    </BHero>
    <div className="tm-content">
      <div className="tm-status" role="status" aria-live="polite">
        {notice || (wait ? pending?.phase === 'checking' ? t.checking : pending?.command.kind.startsWith('CREATE') ? t.starting : t.sending : '')}
      </div>
      {pending && !wait && <BCard label={t.check}>
        <div className="tm-padded tm-note">
          <p role="alert">{t.unknown}</p>
          <div className="tm-actions">
            <BButton kind="quiet" disabled={!online || !data} onClick={() => { void resolveCommand('checking', pending.command); }}>{t.check}</BButton>
            {pending.phase === 'retry' && <BButton kind="quiet" disabled={!online || !data} onClick={() => { void resolveCommand('sending', pending.command); }}>{t.resubmit}</BButton>}
          </div>
        </div>
      </BCard>}
      {!data && <BCard>
        {requestFailed || panel.paused
          ? <BState kind={panel.paused ? 'offline' : denied ? 'locked' : 'failed'}
              title={panel.paused ? t.offline : disabled ? t.disabled : denied ? t.denied : t.failed}
              line={denied ? t.deniedLine : undefined}
              action={panel.paused ? undefined : denied ? { label: t.home, href: '/app' } :
                { label: t.retry, onClick: panel.refresh }} />
          : <div className="tm-loading" role="status"><span aria-hidden="true" /><span aria-hidden="true" />{t.loading}</div>}
      </BCard>}
      {data?.kind === 'INBOX' && <BCard label={t.title}>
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
      </BCard>}
      {thread && <BCard label={title}>
        <MessageList messages={thread.messages} conversation={thread.conversation} viewer={viewer} t={t}
          timeZone={timeZone} latest={currentPages.length === 0} />
        {!thread.conversation.archived && <form className="tm-reply" onSubmit={event => sendReply(event, thread.conversation)}>
          <label htmlFor="team-reply">{t.reply}</label>
          <textarea id="team-reply" rows={3} autoComplete="off" inputMode="text" aria-describedby="team-reply-shortcut"
            value={reply} onChange={event => setReply(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }} readOnly={!!pending} disabled={!online} maxLength={4000} />
          <div className="tm-actions">
            <BButton type="submit" disabled={!canWrite || !reply.trim()}><PaperPlaneTiltIcon weight="bold" aria-hidden="true" />{t.send}</BButton>
            {thread.conversation.unread > 0 && currentPages.length === 0 && <BButton kind="quiet" disabled={!canWrite}
              onClick={() => send({
                kind: 'MARK_READ', operationId: crypto.randomUUID(), authority, conversationId: thread.conversation.id,
                membershipEpoch: thread.conversation.membershipEpoch, expectedRevision: thread.conversation.revision,
                throughSequence: thread.messages[0]?.sequence ?? '0',
              })}>{t.markRead}</BButton>}
          </div>
          <p id="team-reply-shortcut" className="tm-meta tm-shortcut">{t.sendShortcut}</p>
        </form>}
      </BCard>}
      {context && view.kind === 'compose' && <BCard label={t.new}>
        <form className="tm-padded tm-form" onSubmit={startConversation}>
          <label htmlFor="team-message-location">{t.location}</label>
          <select id="team-message-location" value={location} disabled={!!pending || !online} onChange={event => {
            setPlace(event.target.value); setPeople([]);
            if (view.peoplePages.length) setView({ ...view, peoplePages: [] });
          }}>
            {!location && <option value="">{t.chooseLocation}</option>}
            {context.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {(context.nextLocationCursor || view.locationPages.length > 0) && <div className="tm-actions">
            {view.locationPages.length > 0 && <BButton kind="quiet" disabled={!!pending} onClick={() => {
              setPeople([]); setPlace(''); setView({ ...view, peoplePages: [], locationPages: view.locationPages.slice(0, -1) });
            }}>{t.previous}</BButton>}
            {context.nextLocationCursor && <BButton kind="quiet" disabled={!!pending} onClick={() => {
              setPeople([]); setPlace(''); setView({ ...view, peoplePages: [], locationPages: [...view.locationPages, context.nextLocationCursor!] });
            }}>{t.moreLocations}</BButton>}
          </div>}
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
            <input id="team-group-name" autoComplete="off" inputMode="text" value={groupName} disabled={!!pending || !online} maxLength={120} required
              onChange={event => setGroupName(event.target.value)} />
          </div>}
          <fieldset>
            <legend>{t.people}</legend>
            {eligible.length === 0 && <p>{context.nextEmployeeCursor || currentPages.length ? t.nobody : t.nobodyHere}</p>}
            <div className="tm-people">{eligible.map(person => <label className="tm-option" key={person.id}>
              <input name="conversation-person" type={wantsGroup ? 'checkbox' : 'radio'} aria-label={person.name} checked={selected.has(person.id)}
                disabled={!!pending || !online || wantsGroup && selected.size >= 19 && !selected.has(person.id)} onChange={event => {
                  setPeople(!wantsGroup ? [person.id] : event.target.checked ? [...people, person.id] : people.filter(id => id !== person.id));
                }} />
              <BAvatar name={person.name} />{person.name}
            </label>)}</div>
          </fieldset>
          {people.length > 0 && <p className="tm-meta" role="status">{t.selected(people.length)}</p>}
          <div className="tm-actions">
            <BButton type="submit" disabled={!canWrite || !location || !people.length || wantsGroup && !groupName.trim()}>{t.start}</BButton>
          </div>
        </form>
      </BCard>}
      {data && !pending && (currentPages.length > 0 || (context ? context.nextEmployeeCursor : data.kind !== 'CONTEXT' && data.nextCursor)) && <div className="tm-actions">
        {currentPages.length > 0 && <BButton kind="quiet" disabled={!online} onClick={pageBack}>{view.kind === 'thread' ? t.newer : t.previous}</BButton>}
        {context?.nextEmployeeCursor && <BButton kind="quiet" disabled={!online} onClick={() => pageForward(context.nextEmployeeCursor!)}>{t.morePeople}</BButton>}
        {data.kind !== 'CONTEXT' && data.nextCursor && <BButton kind="quiet" disabled={!online} onClick={() => pageForward(data.nextCursor!)}>{view.kind === 'thread' ? t.older : t.moreThreads}</BButton>}
      </div>}
    </div>
  </div>;
}

function MessageList({ messages, conversation, viewer, t, timeZone, latest }: {
  messages: Message[]; conversation: Conversation; viewer: string; t: MessagesCopy; timeZone: string; latest: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  const nearLatest = useRef(true);
  const sequence = messages[0]?.sequence;
  useEffect(() => {
    if (latest && nearLatest.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [latest, sequence]);
  if (messages.length === 0) return <p className="tm-padded">{t.noMessages}</p>;
  const names = new Map(conversation.members.map(person => [person.employeeId, person.name]));
  const format = new Intl.DateTimeFormat(t.timeLocale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });
  return <ol className="tm-messages" aria-label={t.history} tabIndex={0} ref={list} onScroll={event => {
    const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
    nearLatest.current = scrollHeight - clientHeight - scrollTop <= 48;
  }}>{[...messages].reverse().map(message => <li className={message.authorId === viewer ? 'tm-own' : undefined} key={message.id}>
    <div className="tm-bubble">
      <div className="tm-message-meta"><strong>{message.authorId === viewer ? t.you : names.get(message.authorId) ?? t.unknownAuthor}</strong>
        <time dateTime={message.persistedAt}>{format.format(new Date(message.persistedAt))}</time></div>
      <p>{message.body}</p>
    </div>
  </li>)}</ol>;
}
