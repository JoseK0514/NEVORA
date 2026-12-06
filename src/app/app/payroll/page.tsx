import { PayrollRoute } from './payroll-route';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { readPayrollCalculationMode } from '@/lib/payroll/calculation-mode';
import { runsCopy } from '@/components/payroll/copy/runs';
import { ROUTE_COPY } from '../route-copy';

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export async function generateMetadata() {
  const lang = await readPageLang();
  return { title: readPayrollCalculationMode() === 'external' ? runsCopy[lang].payStatements : ROUTE_COPY[lang].payroll };
}

export default async function PayrollPage() {
  return <PayrollRoute view="home" />;
}
