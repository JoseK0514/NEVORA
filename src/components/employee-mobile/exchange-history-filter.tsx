'use client';
import {shiftHistoryHref} from '@/lib/employee-exchange-navigation';
import Form from 'next/form';
import Link from 'next/link';
import { useId } from 'react';
import type { MobileLang } from './mobile-format';

export function ExchangeHistoryFilter({ month, lang, fromRequests = false }: { month: string | null; lang: MobileLang; fromRequests?: boolean }) {
  const id = useId(), es = lang === 'es';
  return <div className="eb-history-filter">
    <label className="c-field__label" htmlFor={id}>{es ? 'Mes de envío' : 'Month submitted'}</label>
    <Form action="/app/exchange" className="eb-history-filters">
      <input type="hidden" name="tab" value="requests"/>
      {fromRequests ? <input type="hidden" name="from" value="requests"/> : null}
      <input className="c-in" id={id} type="month" name="month" required
        defaultValue={month ?? ''} pattern="[1-9][0-9]{3}-(0[1-9]|1[0-2])" placeholder={es ? "AAAA-MM" : "YYYY-MM"}/>
      <button className="b-btn b-btn--ghost" type="submit">{es ? 'Ver solicitudes' : 'View requests'}</button>
      {month ? <Link className="b-btn b-btn--quiet" href={shiftHistoryHref(fromRequests)}>{es ? 'Ver recientes' : 'View recent'}</Link> : null}
    </Form>
  </div>;
}
