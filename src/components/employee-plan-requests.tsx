'use client';

import {useEffect, useId, useRef, useState, useTransition} from 'react';
import {CalendarBlankIcon, MapPinIcon} from '@phosphor-icons/react';
import {useRouter} from 'next/navigation';
import {changePlanRequestAction} from '@/app/app/schedule/build-week/actions';
import type {readOwnPlanRequests} from '@/lib/data/schedule-plan-requests.server';
import {addDays, formatTime, isAllDayRange} from '@/lib/date-utils';
import {BButton, BCallout, BCard, BState, BStatusText, BWhen, type BTone} from './owner-b/b-kit';
import styles from './employee-plan-requests.module.css';

type Request = Awaited<ReturnType<typeof readOwnPlanRequests>>[number];

const text = {
  en: {
    available: 'Available to request',
    waiting: 'Awaiting a decision',
    history: 'Request history',
    showMore: 'Show more',
    showFewer: 'Show fewer',
    ends: 'Ends',
    none: 'There are no shifts available to request right now.',
    allDay: 'All day',
    pending: 'Requested',
    pendingTimeOff: 'Requested · overlaps approved time off',
    selected: 'Selected · waiting for publication',
    published: 'Scheduled',
    originalRequest: 'Originally requested',
    filled: 'Shift filled',
    closed: 'Shift no longer available',
    withdrawn: 'Withdrawn',
    request: 'Request shift',
    withdraw: 'Withdraw request',
    busy: 'Saving…',
    requested: 'Request sent.',
    requestedHelp: 'You can withdraw it while it’s waiting for review.',
    withdrew: 'Request withdrawn.',
    changed: 'This opening changed. Check its current status.',
    failed: 'Couldn’t confirm the change. Check its status before trying again.',
    blocked: 'This shift conflicts with your schedule or availability.',
    unavailable: 'Couldn’t load shift requests',
    retryHelp: 'Try again to load your open shifts and request history.',
    stillUnavailable: 'Shift requests are still unavailable. Try again in a moment.',
    retry: 'Try again',
    retrying: 'Trying again…',
  },
  es: {
    available: 'Turnos disponibles',
    waiting: 'Pendientes de decisión',
    history: 'Historial de solicitudes',
    showMore: 'Mostrar más',
    showFewer: 'Mostrar menos',
    ends: 'Termina el',
    none: 'Ahora mismo no hay turnos disponibles para solicitar.',
    allDay: 'Todo el día',
    pending: 'Solicitado',
    pendingTimeOff: 'Solicitado · coincide con días libres aprobados',
    selected: 'Seleccionado · pendiente de publicación',
    published: 'En el horario',
    originalRequest: 'Solicitud original',
    filled: 'Turno cubierto',
    closed: 'El turno ya no está disponible',
    withdrawn: 'Retirada',
    request: 'Solicitar turno',
    withdraw: 'Retirar solicitud',
    busy: 'Guardando…',
    requested: 'Se envió la solicitud.',
    requestedHelp: 'Puedes retirarla mientras esté pendiente de revisión.',
    withdrew: 'Se retiró la solicitud.',
    changed: 'Este turno cambió. Revisa su estado.',
    failed: 'No se pudo confirmar el cambio. Revisa su estado antes de volver a intentar.',
    blocked: 'Este turno coincide con otro turno o se sale de tu disponibilidad.',
    unavailable: 'No se pudieron cargar las solicitudes',
    retryHelp: 'Vuelve a intentar cargar los turnos disponibles y tus solicitudes.',
    stillUnavailable: 'Las solicitudes siguen sin estar disponibles. Vuelve a intentar en un momento.',
    retry: 'Volver a intentar',
    retrying: 'Intentando de nuevo…',
  },
} as const;

type Language = keyof typeof text;
type Operation = 'REQUEST' | 'WITHDRAW';
type Notice = {operation: Operation; moveFocus: boolean};

function requestStatus(row: Request, w: (typeof text)[Language]): {label: string; tone: BTone} | null {
  switch (row.requestState) {
    case 'APPROVED':
      if (row.published) return {label: w.published, tone: 'green'};
      return row.assignmentExists ? {label: w.selected, tone: 'teal'} : {label: w.closed, tone: 'grey'};
    case 'PENDING': return {label: row.conflictsWithTimeOff ? w.pendingTimeOff : w.pending, tone: 'amber'};
    case 'FILLED': return {label: w.filled, tone: 'grey'};
    case 'CLOSED': return {label: w.closed, tone: 'grey'};
    case 'WITHDRAWN': return {label: w.withdrawn, tone: 'grey'};
    default: return null;
  }
}

function RequestRow({row, lang, intakeOpen, onStart, onSaved}: {
  row: Request;
  lang: Language;
  intakeOpen: boolean;
  onStart: () => void;
  onSaved: (notice: Notice) => void;
}) {
  const router = useRouter();
  const w = text[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const actions = useRef<HTMLDivElement>(null);
  const shiftId = useId();
  const errorId = useId();
  const dateFormat = new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  const shown = row.scheduledAssignment ?? row;
  const dateLabel = (date: string) => dateFormat.format(new Date(date + 'T12:00:00Z'));
  const changedTerms = shown.date!==row.date || shown.startTime!==row.startTime ||
    shown.endTime!==row.endTime || shown.place!==row.place || shown.position!==row.position;
  const allDay = isAllDayRange(shown.startTime, shown.endTime);
  const endTime = shown.endTime.slice(0, 5);
  const endDate = !allDay && (endTime < shown.startTime.slice(0, 5) || endTime === '24:00')
    ? addDays(shown.date, 1) : null;
  const status = requestStatus(row, w);
  const canRequest = row.state === 'REQUESTS' && row.requestable && intakeOpen
    && (!row.requestState || row.requestState === 'WITHDRAWN');
  const operation = row.requestState === 'PENDING' ? 'WITHDRAW' : canRequest ? 'REQUEST' : null;

  async function update() {
    if (!operation || inFlight.current) return;
    inFlight.current = true;
    const button = actions.current?.querySelector('button');
    const hadFocus = button != null && button === document.activeElement;
    setBusy(true);
    setError('');
    onStart();
    try {
      const result = await changePlanRequestAction(row.id, operation);
      if (result.status === 'saved') {
        const moveFocus = hadFocus && (document.activeElement === button || document.activeElement === document.body);
        onSaved({operation, moveFocus});
      } else {
        setError(result.code === 'changed' ? w.changed : result.code === 'invalid' ? w.blocked : w.failed);
        if (result.code === 'changed') router.refresh();
      }
    } catch {
      setError(w.failed);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const actionLabel = operation === 'WITHDRAW' ? w.withdraw : w.request;

  return (
    <li className={styles.row}>
      <div className={styles.detail}>
        <div id={shiftId} className={styles.shift}>
          <time className={styles.date} dateTime={shown.date}>{dateLabel(shown.date)}</time>
          <span className={styles.hours}>
            {allDay ? w.allDay : (
              <>
                <span className={styles.clockTime}><BWhen text={formatTime(shown.startTime)} lang={lang}/>{' –'}</span>{' '}
                <span className={styles.clockTime}><BWhen text={formatTime(shown.endTime)} lang={lang}/></span>
              </>
            )}
          </span>
          {endDate && <span className={styles.place}>{w.ends} <time dateTime={endDate}>{dateLabel(endDate)}</time></span>}
          <span className={styles.place}>
            <MapPinIcon aria-hidden="true" weight="bold"/>
            <span>{[shown.place, shown.position].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
        {status ? <div className={styles.status}><BStatusText dot={status.tone}><span>{status.label}</span></BStatusText></div> : null}
        {changedTerms && <p className={styles.original}>{w.originalRequest}{' · '}
          <time dateTime={row.date}>{dateLabel(row.date)}</time>{' · '}
          {isAllDayRange(row.startTime,row.endTime) ? w.allDay :
            <><BWhen text={formatTime(row.startTime)} lang={lang}/>{' – '}<BWhen text={formatTime(row.endTime)} lang={lang}/></>}
          {' · '}{[row.place,row.position].filter(Boolean).join(' · ')}
        </p>}
      </div>
      {operation ? (
        <div className={styles.actions} ref={actions}>
          <BButton type="button" kind="ghost" busy={busy} busyLabel={w.busy} keepFocus
            describedBy={error ? shiftId + " " + errorId : shiftId}
            onClick={() => void update()}>
            {actionLabel}
          </BButton>
        </div>
      ) : null}
      {error ? <div className={styles.rowError}><BCallout tone="red" title={error} id={errorId} role="alert"/></div> : null}
    </li>
  );
}

const requestPageSize = 25;

function RequestList({requests, lang, intakeOpen, onStart, onSaved}: {
  requests: Request[];
  lang: Language;
  intakeOpen: boolean;
  onStart: () => void;
  onSaved: (notice: Notice) => void;
}) {
  const [limit, setLimit] = useState(requestPageSize);
  const w = text[lang], expanded = limit >= requests.length;
  return <>
    <ul className={styles.list}>
      {requests.slice(0, limit).map(row => <RequestRow key={row.id} row={row} intakeOpen={intakeOpen} lang={lang}
        onStart={onStart} onSaved={onSaved}/>)}
    </ul>
    {requests.length > requestPageSize && <div className={styles.pages}>
      <BButton type="button" kind="ghost" onClick={() => setLimit(expanded ? requestPageSize : limit + requestPageSize)}>
        {expanded ? w.showFewer : w.showMore}
      </BButton>
    </div>}
  </>;
}

export function EmployeePlanRequests({requests, intakeOpen, lang}: {
  requests: Request[];
  intakeOpen: boolean;
  lang: Language;
}) {
  const w = text[lang];
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTitle = useRef<HTMLElement>(null);
  const available = requests.filter(row => !row.requestState);
  const waiting = requests.filter(row => row.requestState === 'PENDING');
  const history = requests.filter(row => row.requestState && row.requestState !== 'PENDING');
  const listProps = {lang, intakeOpen, onStart: () => setNotice(null), onSaved: setNotice};
  const noticeLabel = notice?.operation === 'REQUEST' ? w.requested : notice ? w.withdrew : '';

  useEffect(() => {
    if (notice?.moveFocus) noticeTitle.current?.focus();
  }, [notice]);

  return (
    <div className={styles.board}>
      <div role="status" aria-live={notice?.moveFocus ? 'off' : undefined} className={notice ? styles.notice : "b-sr"}>
        {notice ? (
          <BState kind="done" title={noticeLabel} line={notice.operation === 'REQUEST' ? w.requestedHelp : undefined}
            titleRef={notice.moveFocus ? noticeTitle : undefined} silent/>
        ) : null}
      </div>
      {waiting.length ? <BCard title={w.waiting} id="pending-shift-requests">
        <RequestList requests={waiting} {...listProps}/>
      </BCard> : null}
      <BCard title={w.available} id="available-shifts">
        {available.length ? <RequestList requests={available} {...listProps}/>
          : <BState kind="empty" title={w.none} icon={<CalendarBlankIcon weight="bold"/>} silent/>}
      </BCard>
      {history.length ? (
        <BCard title={w.history} id="my-shift-requests">
          <RequestList requests={history} {...listProps}/>
        </BCard>
      ) : null}
    </div>
  );
}

export function EmployeePlanRequestsUnavailable({lang}: {lang: Language}) {
  const router = useRouter();
  const w = text[lang];
  const [retried, setRetried] = useState(false);
  const [retrying, startRetry] = useTransition();

  function retry() {
    setRetried(true);
    startRetry(() => router.refresh());
  }

  return (
    <BCard label={w.unavailable}>
      <BState kind="failed" title={w.unavailable} line={retried && !retrying ? w.stillUnavailable : w.retryHelp}
        action={{onClick: retry, label: w.retry, busy: retrying, busyLabel: w.retrying}} heading alert/>
    </BCard>
  );
}
