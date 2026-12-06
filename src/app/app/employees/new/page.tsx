import {moduleEnabled} from "@/lib/workspace-presentation/current.server";
import {scopedObservation} from '@/lib/company-access/observation';
import Link from "next/link";
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {withOperationalCompany} from '@/lib/company-access/operational-scope.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {requireSessionMutationProof} from '@/lib/auth/session';
import { CorpPage } from "@/components/corp/corp";
import { SheetMarker } from "@/components/team/team-forms";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { listEmployees, listLocations } from "@/lib/data/employees";
import { suggestNextEmployeeId } from "@/components/company-access/next-employee-id";
import { listPositions } from "@/lib/data/positions";
import { getWorkspace } from "@/lib/data/workspaces";
import { christmasBonusApplies } from "@/lib/reports/christmas-bonus";
import { createEmployeeFormAction } from "@/app/app/employees/actions";

import {rosterImportAvailable} from '@/lib/onboarding/roster-import-available.server';
import {NewEmployeeForm} from "@/components/company-access/new-employee-form";
import {readPageLang} from "@/lib/i18n/page-lang.server";
import {EMPLOYEES_COPY} from "../employees-copy";

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export async function generateMetadata() { return { title: EMPLOYEES_COPY[await readPageLang()].addEmployee }; }

export default async function NewEmployeePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireRoles(MANAGER_ROLES);
  const params=await searchParams;
  const t=EMPLOYEES_COPY[await readPageLang()];
  const source=await withOperationalCompany(await requireSessionMutationProof(),()=>Promise.all([listLocations(),listPositions(),moduleEnabled("payStatements").then(on=>on && getWorkspace().then(workspace=>christmasBonusApplies(workspace.timeZone)).catch(()=>false)),
    // Wave 2 (Jose, Dec 2, 2026): the next Employee ID, from everyone but Owners (their sign-in IDs, such as "OWNER-1", aren't
    // part of the numbering). A failed read leaves the field blank, as before.
    listEmployees().then(employees=>suggestNextEmployeeId(employees.filter(employee=>employee.role!=="OWNER").map(employee=>employee.id))).catch(()=>undefined)]));
  if(source.state==='unavailable')return <OperationalUnavailable lang={await readPageLang()} title={t.addUnavailable} reason={source.reason}/>;
  const [locations,positions,bonusApplies,suggestedId]=source.data;
  const activeLocations = locations.filter((location) => location.active);

  // Release 1 (boards O-AddEmployee, O-AddEmployeePay): a sheet in two steps; the form carries its own header.
  return (
    <ScopedReadFrame observation={scopedObservation(source)}><CorpPage className="c-addemp c-sheetpage" labelledBy="new-employee-title">
      <SheetMarker />
      <NewEmployeeForm canImport={session.role === "OWNER" && rosterImportAvailable()} actorRole={session.role} locations={activeLocations} positions={positions} action={createEmployeeFormAction} bonusApplies={bonusApplies} suggestedId={suggestedId} notice={<>
        {params.error ? <p className="c-error" role="alert">{t.addErrors[params.error] ?? t.addIncomplete}</p> : null}
        {!activeLocations.length ? <p className="c-note" role="status">{session.role === "OWNER" ? <span>{t.addLocationFirst}{" "}<Link className="c-link c-link--l" href="/app/settings/locations">{t.locations}</Link></span> : t.askOwnerLocation}</p> : null}
      </>}/>
    </CorpPage></ScopedReadFrame>
  );
}
