import 'server-only';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';
import { reportCsv } from '@/lib/reports/csv';
import { parseReportPeriod } from '@/lib/reports/period';
import { readReports } from '@/lib/reports/service';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import type { Reply } from './owner-schedule.server';

export type HoursExport = { status: 200; csv: string; filename: string };

/**
 * The hours export for the Owner's iPhone: the same CSV the web's Reports page downloads (POST /api/reports/export),
 * for 1 to 31 days, in English or Spanish. Read only. Recorded hours, not payroll: payroll export stays on the web.
 */
export async function exportOwnerHours(proof: SessionMutationProof, startDate: string, endDate: string, language: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<HoursExport | Reply> {
  if (proof.employee.role !== 'OWNER') return { status: 403, body: { state: 'denied' } };
  if (language !== 'en' && language !== 'es') return { status: 400, body: { state: 'invalid' } };
  let period;
  try { period = parseReportPeriod({ startDate, endDate }); } catch { return { status: 400, body: { state: 'invalid' } }; }
  try {
    const result = await readReports(proof, period, ex);
    if (result.state !== 'ready') return { status: result.reason === 'access_denied' ? 403 : 503, body: { state: result.reason === 'access_denied' ? 'denied' : 'unavailable' } };
    return { status: 200, csv: reportCsv(result.report, language), filename: `nevora-reports-${period.startDate}-${period.endDate}.csv` };
  } catch { return { status: 503, body: { state: 'unavailable' } }; }
}
