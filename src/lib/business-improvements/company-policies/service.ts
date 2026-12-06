import { hasPaySettings, mergePolicyAlerts } from "./alerts";
import type { SessionMutationProof } from "../../shift-changes/types";
import type { SqlExecutor } from "../../notifications/types";
import {
  assertManagementProof,
  managementSessionStatements,
} from "../../data/management-session";
import { getWorkspace, workspaceReadGuard } from "../../data/workspaces";
import { neonNotificationExecutor } from "../../data/notification-transactions";
import {
  parseCompanyPolicyCommand,
  parseCompanyPolicySettings,
  privatePolicyInputs,
  companyPolicyCommandHash,
  effectiveCompanyPolicies,
  type CompanyPolicySettings,
} from "./model";
import {
  projectCompanyPolicyHistory,
  type CompanyPolicyHistory,
  type StoredPolicyRevision,
} from "./history";
export type PolicyRevision = {
  operationId: string;
  revision: number;
  locationId: string | null;
  changedAt: string;
  changedKeys: string[];
  settings: CompanyPolicySettings;
};
async function readPolicyRows(
  proof: SessionMutationProof,
  executor: SqlExecutor,
  atRevision?: { locationId: string | null; expectedRevision: number },
): Promise<StoredPolicyRevision[]> {
  assertManagementProof(proof, proof.employee.id);
  const workspace = await getWorkspace(executor);
  const guards = [
    ...workspaceReadGuard(workspace),
    {
      text: "SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE",
      values: [proof.employee.id],
    },
    ...managementSessionStatements(proof, proof.employee.id, ["OWNER"]),
  ];
  const scope = atRevision
    ? "AND location_id IS NOT DISTINCT FROM $2 AND revision = $3"
    : "ORDER BY changed_at DESC";
  const result = await executor.transaction([
    ...guards,
    {
      text: `SELECT operation_id::text AS "operationId", revision, location_id AS "locationId",
              changed_at::text AS "changedAt", changed_keys AS "changedKeys", settings
             FROM nevora_company_policy_revisions WHERE workspace_id=$1 ${scope}`,
      values: atRevision ? [workspace.id, atRevision.locationId, atRevision.expectedRevision] : [workspace.id],
    },
    ...managementSessionStatements(proof, proof.employee.id, ["OWNER"]),
  ]);
  return result[guards.length] as StoredPolicyRevision[];
}
/** Strict consumers retain rejection of any malformed saved settings. */
export async function readCompanyPolicies(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<PolicyRevision[]> {
  return (await readPolicyRows(proof, executor)).map((row) => ({
    ...row,
    changedKeys: row.changedKeys as string[],
    settings: parseCompanyPolicySettings(row.settings),
  }));
}
/** Explicit recovery display for a currently authorized Owner. Invalid history
 * is unavailable evidence; only validated revisions carry trusted settings. */
export async function readCompanyPolicyHistory(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
  includePay = true,
): Promise<CompanyPolicyHistory> {
  return projectCompanyPolicyHistory(await readPolicyRows(proof, executor), includePay);
}
/** Owner-only immutable policy revision through the canonical database command.
 * expectedRevision and the normalized operation hash protect concurrency/replay;
 * referenced employees/locations/break types are locked for workspace validation.
 * An uncertain reply must recover/retry the same operation, not invent a replacement. */
export async function saveCompanyPolicy(
  proof: SessionMutationProof,
  input: unknown,
  executor: SqlExecutor = neonNotificationExecutor(),
  alertsOnly = false,
): Promise<Omit<PolicyRevision, "settings">> {
  assertManagementProof(proof, proof.employee.id);
  const command = parseCompanyPolicyCommand(input);
  if (alertsOnly && hasPaySettings(command.settings)) throw Error("Private policy input unavailable");
  if (alertsOnly && command.expectedRevision > 0) {
    // Resolve against the immutable revision the user opened. A retry must hash the same
    // merged command even after another save. A newer private input survives repair
    // of a malformed attendance rule. An unrecognizable private input blocks that repair.
    const rows = await readPolicyRows(proof, executor, command);
    const original = rows[0]?.revision === command.expectedRevision && privatePolicyInputs(rows[0].settings);
    if (!original) throw Error("Policy revision conflict");
    command.settings = mergePolicyAlerts(original, command.settings);
  }
  const workspace = await getWorkspace(executor);
  const settings = command.settings;
  const employees = [
    ...new Set([
      proof.employee.id,
      ...(settings.labor?.rates ?? []).map((r) => r.employeeId),
    ]),
  ].sort();
  const locations = [
    ...new Set([
      ...(command.locationId ? [command.locationId] : []),
      ...(settings.labor?.rates ?? []).flatMap((r) =>
        r.locationId ? [r.locationId] : [],
      ),
      ...(settings.labor?.budgets ?? []).flatMap((r) =>
        r.locationId ? [r.locationId] : [],
      ),
    ]),
  ].sort();
  const guards = [
    {
      text: "SELECT id FROM workspaces WHERE singleton=true ORDER BY id FOR NO KEY UPDATE",
      values: [],
    },
    ...workspaceReadGuard(workspace),
    {
      text: "SELECT id FROM employees WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE",
      values: [employees],
    },
    {
      text: "SELECT id FROM locations WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE",
      values: [locations],
    },
    {
      text: "SELECT id FROM clocker_break_types WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE",
      values: [settings.labor?.compensation?.excludedBreakTypeIds ?? []],
    },
    ...managementSessionStatements(proof, proof.employee.id, ["OWNER"]),
  ];
  const result = await executor.transaction([
    ...guards,
    {
      text: "SELECT nevora_set_company_policy($1::uuid,$2,$3,$4,$5::integer,$6::jsonb,$7) AS result",
      values: [
        command.operationId,
        workspace.id,
        command.locationId,
        proof.employee.id,
        command.expectedRevision,
        JSON.stringify(settings),
        companyPolicyCommandHash(command),
      ],
    },
    ...managementSessionStatements(proof, proof.employee.id, ["OWNER"]),
  ]);
  const saved = (
    result[guards.length]?.[0] as { result: Omit<PolicyRevision, "settings"> }
  )?.result;
  if (!saved) throw Error("Policy outcome unknown; retry original command.");
  return saved;
}
/** Project only attendance thresholds for management. Never return compensation,
 * rates, budgets, Owner history or method references to a Manager. */
export function attendancePolicyProjection(
  rows: PolicyRevision[],
  locationId: string,
) {
  const company = rows
      .filter((r) => r.locationId === null)
      .sort((a, b) => b.revision - a.revision)[0],
    location = rows
      .filter((r) => r.locationId === locationId)
      .sort((a, b) => b.revision - a.revision)[0];
  const effective = effectiveCompanyPolicies(
    company?.settings ?? null,
    location?.settings ?? null,
  );
  return {
    locationId,
    companyRevision: company?.revision ?? 0,
    locationRevision: location?.revision ?? 0,
    effective: {
      version: 1 as const,
      attendance: effective.attendance,
      labor: {
        overtimeRisk: effective.labor.overtimeRisk,
        compensation: null,
        rates: null,
        budgets: null,
        calculationMethod: null,
      },
    },
  };
}
