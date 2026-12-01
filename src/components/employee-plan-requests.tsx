'use client';

import {useEffect, useId, useRef, useState, useTransition} from 'react';
import {CalendarBlankIcon, MapPinIcon} from '@phosphor-icons/react';
import {useRouter} from 'next/navigation';
import {changePlanRequestAction} from '@/app/app/schedule/build-week/actions';
import type {readOwnPlanRequests} from '@/lib/data/schedule-plan-requests.server';
import {formatTime, isAllDayRange} from '@/lib/date-utils';
import {BButton, BCallout, BCard, BState, BStatusText, BWhen, type BTone} from './owner-b/b-kit';
import styles from './employee-plan-requests.module.css';

type Request = Awaited<ReturnType<typeof readOwnPlanRequests>>[number];

const text = {
  en: {
    available: 'Available to request',
    history: 'My requests',
    none: 'There are no shifts available to request right now.',
    allDay: 'All day',
    pending: 'Requested',
    pendingTimeOff: 'Requested · overlaps approved time off',
    selected: 'Selected · waiting for publication',
    published: 'Scheduled',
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
    history: 'Mis solicitudes',
    none: 'Ahora mismo no hay turnos disponibles para solicitar.',
    allDay: 'Todo el día',
    pending: 'Solicitado',
    pendingTimeOff: 'Solicitado · coincide con días libres aprobados',
    selected: 'Seleccionado · pendiente de publicación',
    published: 'En el horario',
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
  const shift = row.publishedAssignment ?? row;
  const day = new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(new Date(shift.date + 'T12:00:00Z'));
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
          <time className={styles.date} dateTime={shift.date}>{day}</time>
          <span className={styles.hours}>
            {isAllDayRange(shift.startTime, shift.endTime) ? w.allDay : (
              <>
                <span className={styles.clockTime}><BWhen text={formatTime(shift.startTime)} lang={lang}/>{' –'}</span>{' '}
                <span className={styles.clockTime}><BWhen text={formatTime(shift.endTime)} lang={lang}/></span>
              </>
            )}
          </span>
          <span className={styles.place}>
            <MapPinIcon aria-hidden="true" weight="bold"/>
            <span>{[shift.place, shift.position].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
        {status ? <div className={styles.status}><BStatusText dot={status.tone}><span>{status.label}</span></BStatusText></div> : null}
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

export function EmployeePlanRequests({requests, intakeOpen, lang}: {
  requests: Request[];
  intakeOpen: boolean;
  lang: Language;
}) {
  const w = text[lang];
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTitle = useRef<HTMLElement>(null);
  const available = requests.filter(row => !row.requestState);
  const history = requests.filter(row => row.requestState);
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
      <BCard title={w.available} id="available-shifts">
        {available.length ? (
          <ul className={styles.list}>
            {available.map(row => <RequestRow key={row.id} row={row} intakeOpen={intakeOpen} lang={lang}
              onStart={() => setNotice(null)} onSaved={setNotice}/>)}
          </ul>
        ) : <BState kind="empty" title={w.none} icon={<CalendarBlankIcon weight="bold"/>} silent/>}
      </BCard>
      {history.length ? (
        <BCard title={w.history} id="my-shift-requests">
          <ul className={styles.list}>
            {history.map(row => <RequestRow key={row.id} row={row} intakeOpen={intakeOpen} lang={lang}
              onStart={() => setNotice(null)} onSaved={setNotice}/>)}
          </ul>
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
