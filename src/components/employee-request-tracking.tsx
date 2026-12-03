import { firstReleasePathAvailable } from '@/lib/first-release';
import { shiftHistoryHref } from '@/lib/employee-exchange-navigation';
import { BCard, BList, BRow } from './owner-b/b-kit';
import { CorpCard, CorpRow, CorpRows } from './corp/corp';
import type { PortalLang } from '@/lib/i18n/portal-lang';

const copy = {
  en: {
    title: 'Track a request', leave: 'Time-off requests', shifts: 'Shift changes and can’t-work requests',
    corrections: 'Correction requests', agreements: 'Agreed hours changes',
  },
  es: {
    title: 'Consultar una solicitud', leave: 'Solicitudes de días libres', shifts: 'Cambios de turno y solicitudes de no puedo trabajar',
    corrections: 'Solicitudes de corrección', agreements: 'Cambios al horario acordado',
  },
};

export function EmployeeRequestTracking({ lang, corporate = false }: { lang: PortalLang; corporate?: boolean }) {
  const t = copy[lang];
  const links = [
    { href: '/app/requests?filter=all', title: t.leave },
    { href: shiftHistoryHref(true), title: t.shifts },
    { href: '/app/my-time?view=corrections', title: t.corrections },
    { href: '/app/availability/agreement', title: t.agreements },
  ].filter(link => firstReleasePathAvailable(link.href));
  return corporate ? <CorpCard label={t.title}><CorpRows>{links.map(link =>
    <li key={link.href}><CorpRow {...link} chevron /></li>)}</CorpRows></CorpCard>
    : <BCard title={t.title}><BList>{links.map(link => <BRow key={link.href} {...link} />)}</BList></BCard>;
}
