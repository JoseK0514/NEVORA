import { readPayrollCalculationMode } from '@/lib/payroll/calculation-mode';

/** Preparation reminders belong to native payroll; issued PDF access keeps its own alerts. */
export function showPayrollPreparationAlerts(payrollEnabled: boolean, env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return payrollEnabled && readPayrollCalculationMode(env) === 'native_provisional';
}
