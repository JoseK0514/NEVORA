import { CorpCard, CorpNote, CorpRow, CorpRows } from '@/components/corp/corp';
import { dateText } from '@/components/employee-mobile/mobile-format';
import { addDays, weekStartFor } from '@/lib/date-utils';
import type { OffboardingWork } from '@/lib/company-access/offboarding.server';
import type { PortalLang } from '@/lib/i18n/portal-lang';

export const offboardingCopy = {
  en: { title: 'Offboarding follow-up', shift: 'Assigned shift', entry: 'Open recorded entry', correction: 'Pending time correction',
    clear: 'No future assignments, open recorded entries or pending time corrections found.',
    unavailable: 'Couldn’t check remaining work. Reload this page to try again.',
    scope: 'Current schedule assignments and recorded time. Final pay still needs to be coordinated with whoever handles payroll.' },
  es: { title: 'Seguimiento de la salida', shift: 'Turno asignado', entry: 'Ponche registrado abierto', correction: 'Corrección de tiempo pendiente',
    clear: 'No hay asignaciones futuras, ponches registrados abiertos ni correcciones de tiempo pendientes.',
    unavailable: 'No pudimos verificar los pendientes. Vuelve a cargar esta página para intentarlo otra vez.',
    scope: 'Asignaciones actuales del horario y tiempo registrado. Coordina el pago final con quien procesa la nómina.' },
} as const;

export function OffboardingReview({ employeeId, work, lang }: { employeeId: string; work: OffboardingWork | null; lang: PortalLang }) {
  const t = offboardingCopy[lang];
  return <CorpCard id="person-offboarding" label={t.title}>
    {!work ? <CorpNote><span role="status">{t.unavailable}</span></CorpNote> : work.items.length ? <CorpRows>
      {work.items.map(item => {
        const start = weekStartFor(item.date);
        const href = item.kind === 'shift' ? `/app/schedule/edit?shiftId=${encodeURIComponent(item.id)}`
          : item.kind === 'correction' ? `/app/timecards/corrections#correction-${encodeURIComponent(item.id)}`
          : `/app/timecards?start=${start}&end=${addDays(start, 6)}#timecard-${encodeURIComponent(employeeId)}`;
        return <li key={`${item.kind}-${item.id}`}><CorpRow href={href} title={t[item.kind]}
          detail={[dateText(item.date, lang, { month: 'short', day: 'numeric', year: 'numeric' }), item.location].filter(Boolean).join(' · ')} chevron /></li>;
      })}
    </CorpRows> : <CorpNote>{t.clear}</CorpNote>}
    <CorpNote>{t.scope}</CorpNote>
  </CorpCard>;
}
