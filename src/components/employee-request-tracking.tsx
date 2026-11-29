import { shiftHistoryHref } from '@/lib/employee-exchange-navigation';
import { BCard, BList, BRow } from './owner-b/b-kit';
import { CorpCard, CorpRow, CorpRows } from './corp/corp';
import type { PortalLang } from '@/lib/i18n/portal-lang';

const copy = {
  en: {
    title: 'Track a request', leave: 'Time-off requests', shifts: 'Shift changes and callouts',
    corrections: 'Time corrections', agreements: 'Agreed hours changes',
  },
  es: {
    title: 'Consultar una solicitud', leave: 'Solicitudes de días libres', shifts: 'Cambios de turno y reportes de ausencia',
    corrections: 'Correcciones de tiempo', agreements: 'Cambios al horario acordado',
  },
};

export function EmployeeRequestTracking({ lang, corporate = false }: { lang: PortalLang; corporate?: boolean }) {
  const t = copy[lang];
  const links = [
    { href: '/app/requests?filter=decided', title: t.leave },
    { href: shiftHistoryHref(true), title: t.shifts },
    { href: '/app/my-time?view=corrections', title: t.corrections },
    { href: '/app/availability/agreement', title: t.agreements },
  ];
  return corporate ? <CorpCard label={t.title}><CorpRows>{links.map(link =>
    <li key={link.href}><CorpRow {...link} chevron /></li>)}</CorpRows></CorpCard>
    : <BCard title={t.title}><BList>{links.map(link => <BRow key={link.href} {...link} />)}</BList></BCard>;
}
