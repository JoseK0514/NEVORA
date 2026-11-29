import { hoursText } from './copy';
import { requestPolicyCopy } from './request-policy-model';

export type PaidRequest = { ptoPolicyId?: string; ptoPolicyLabel?: string; ptoMinutes?: number; ptoFullDayMinutes?: number; startTime?: string | null; status?: string; cancelledAt?: string | null; ownerReviewRequired?: boolean };

/** Always use the request's recorded charge and historical policy revision, never today's policy calculation. */
export function RequestPaidDetails({ request, lang, compact = false }: { request: PaidRequest; lang: 'en' | 'es'; compact?: boolean }) {
  const t = requestPolicyCopy[lang];
  const charged = request.status === 'APPROVED' ? t.deducted
    : request.status === 'CANCELLED' && request.cancelledAt ? t.restored : t.charge;
  return <span className="c-line2" lang={lang}>
    {request.ptoPolicyId ? <>
      <span>{request.ptoPolicyLabel ?? t.paid} · {charged}: {Number.isInteger(request.ptoMinutes) ? hoursText(request.ptoMinutes!) : '—'}</span>
      {!compact && !request.startTime && request.ptoFullDayMinutes ? <span className="c-line3">{t.calendar} {hoursText(request.ptoFullDayMinutes)} / {lang === 'es' ? 'día' : 'day'}.</span> : null}
    </> : <span>{t.noCharge}</span>}
    {request.ownerReviewRequired && request.status === 'PENDING' ? <span className="c-line3">{t.owner}</span> : null}
  </span>;
}
