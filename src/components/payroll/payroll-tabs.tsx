import { NavigationLink as Link } from '@/components/navigation-link';
import type { EnabledModules } from '@/lib/workspace-presentation/modules';
import type { UserRole } from '@/lib/domain';
import type { PayrollCapabilities } from '@/lib/payroll/contracts';
import { payrollTabsFor } from '@/lib/navigation';
import { usePayrollLang } from './payroll-lang';
import { copy } from './payroll-tabs-copy';

export type PayrollTab = { href: string; label: string; mode?: 'external'|'native' };

/** Owner premium (structure P3, visual-craft D): Payroll's own pages as tabs under the title. Timecards is not one of
 * them (it belongs to Time, and its tab moved the reader out of Payroll with no way back). The list and its access
 * rules are the ones the shell's retired "Time and pay" row used (navigation.ts payrollTabsFor). */
export function payrollTabs(role: UserRole, payroll: PayrollCapabilities | undefined, modules: EnabledModules): PayrollTab[] | null {
  return payrollTabsFor(role, payroll, {modules});
}

/** 44px text tabs with a 2px teal line under the current one, on tablets and desktop (a phone reaches these pages from
 * Payroll's rows and title buttons). */
/** Gap closure (Nov 23, 2026): the tabs prefetch on intent (NavigationLink), so the open page's access renewals don't
 * fetch the other Payroll pages again every 10 s. */
const spanishTabs: Readonly<Record<string, string>> = {
  '/app/payroll': copy.es.payRuns,
  '/app/payroll-export': copy.es.timeExports,
  '/app/settings/payroll': copy.es.settings,
};

export function PayrollTabs({ items, current, exportsHref }: { items: PayrollTab[] | null | undefined; current: string; exportsHref?: string }) {
  const lang = usePayrollLang();
  if (!items?.length) return null;
  return <nav className="c-pay-tabs" aria-label={copy[lang].payrollPages}>
    {items.map(item => {
      const href = item.href === '/app/payroll-export' && exportsHref ? exportsHref : item.href;
      return <Link key={item.href} href={href} intent="auto" className="c-pay-tabs__tab" aria-current={item.href === current ? 'page' : undefined}>{lang === 'es' ? (item.href === '/app/payroll' && item.mode === 'external' ? 'Comprobantes de pago' : spanishTabs[item.href] ?? item.label) : item.label}</Link>;
    })}
  </nav>;
}
