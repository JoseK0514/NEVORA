import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { payrollFeatureEnabled, readPayrollCapabilities } from '@/lib/payroll/service';
import {readPayrollCalculationMode} from '@/lib/payroll/calculation-mode';
import { PayrollSettings } from '@/components/payroll/payroll-settings';
import { listEmployees, listLocations } from '@/lib/data/employees';
import { listBreakTypes } from '@/lib/clocker/break-types.server';
import type { NativeConfigurationSources } from '@/components/payroll/native-payroll-config';
import { currentBrand, moduleGate } from '@/lib/workspace-presentation/current.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { payrollRecoveryScope } from '@/components/payroll/recovery-scope';
import { payrollTabs } from '@/components/payroll/payroll-tabs';
import { OwnerOnlyNotice } from '@/components/owner-only-notice';
import '../../payroll-export/payroll-page.css';
import '../../payroll/payroll-workflow.css';
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { externalSettingsCopy } from '@/components/payroll/external-settings-copy';
import { SETTINGS_COPY } from "../settings-copy";

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export async function generateMetadata() {
  const lang = await readPageLang();
  return {title: readPayrollCalculationMode() === 'external' ? externalSettingsCopy[lang].title : SETTINGS_COPY[lang].payrollSettings};
}

/** Review F3 (NV-136): someone without payroll setup access is told why (and offered Payroll), never moved to Home. */
async function NoPayrollSetup() {
  const lang = await readPageLang(), t = SETTINGS_COPY[lang];
  const external = readPayrollCalculationMode() === 'external' ? externalSettingsCopy[lang] : null;
  return <OwnerOnlyNotice state lang={lang} title={external?.title ?? t.payrollSettings} reason={external?.permission ?? t.payrollSetupNeeded} help={external?.askOwner ?? t.payrollSetupHelp} next={{ href: '/app/payroll', label: external?.back ?? t.openPayroll }} />;
}

export default async function PayrollSettingsPage({ searchParams }: { searchParams: Promise<{ open?: string | string[] }> }) {
  if (!payrollFeatureEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  const closed = await moduleGate('payStatements');
  if (closed) return closed;
  const capabilities = await readPayrollCapabilities(proof);
  if (!capabilities.canConfigure) return <NoPayrollSetup />;
  const workspace = await getWorkspace();
  const recoveryScope = payrollRecoveryScope(workspace.id, proof.employee.id);
  let nativeSources: NativeConfigurationSources|null = null;
  if (capabilities.internalCalculatorAvailable) {
    try {
      const [employees,locations,breakTypes] = await Promise.all([listEmployees(),listLocations({includeInactive:true}),listBreakTypes({employeeId:proof.employee.id,sessionTokenHash:proof.sessionTokenHash})]);
      nativeSources = {employees:employees.map(e=>({id:e.id,name:`${e.firstName} ${e.lastName}`,role:e.role,active:e.active})),locations:locations.map(l=>({id:l.id,name:l.name,active:l.active})),breakTypes:breakTypes.map(b=>({id:b.id,name:b.name,active:b.active}))};
    } catch { nativeSources = null; }
  }
  if (nativeSources && !(await readPayrollCapabilities(proof)).canConfigure) return <NoPayrollSetup />;
  const openSetup = (await searchParams).open === 'setup';
  return <PayrollSettings externalMode={readPayrollCalculationMode()==='external'} companyName={workspace.name} nativeSources={nativeSources} key={recoveryScope} recoveryScope={recoveryScope} timeZone={workspace.timeZone} openSetup={openSetup} tabs={payrollTabs(proof.employee.role, capabilities, (await currentBrand()).modules)} />;
}
