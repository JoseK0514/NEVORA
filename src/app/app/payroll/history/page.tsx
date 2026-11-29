import { PayrollRoute } from '../payroll-route';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { runsCopy } from '@/components/payroll/copy/runs';

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export async function generateMetadata() { return { title: runsCopy[await readPageLang()].generatedHistory }; }

export default async function PayrollHistoryPage() {
  return <PayrollRoute view="history" />;
}
