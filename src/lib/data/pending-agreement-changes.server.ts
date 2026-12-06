import "server-only";
import { withOperationalCompany } from "../company-access/operational-scope.server";
import type { OperationalRead } from "../company-access/model";
import type { SqlExecutor } from "../notifications/types";
import type { SessionMutationProof } from "../shift-changes/types";
import { managementSessionStatements } from "./management-session";
import { neonNotificationExecutor } from "./notification-transactions";
import { readTransaction } from "./transaction-composition";

export type PendingAgreementPerson = {
  employeeId: string;
  firstName: string;
  lastName: string;
  primaryLocation: string;
  pendingCount: number;
};

export async function readPendingAgreementChanges(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<OperationalRead<PendingAgreementPerson[]>> {
  if (proof.employee.role !== "OWNER") return { state: "unavailable", reason: "access_denied" };
  return withOperationalCompany(proof, async () => {
    // The Team review reads this same document. Only names and counts leave this projection.
    const guards = managementSessionStatements(proof, proof.employee.id, ["OWNER"]);
    const result = await readTransaction(executor, [...guards, {
      text: `SELECT e.id AS "employeeId", e.first_name AS "firstName", e.last_name AS "lastName",
          home.name AS "primaryLocation",
          count(*) FILTER (WHERE change->>'status' = 'PENDING')::int AS "pendingCount",
          bool_and(coalesce(change->>'status' IN ('PENDING','APPROVED','DENIED'),false)) AS "knownStatuses"
        FROM employee_scheduling_settings settings
        JOIN employees e ON e.id = settings.employee_id AND e.active
        JOIN locations home ON home.id = e.primary_location_id
        JOIN workspaces w ON w.id = home.workspace_id AND w.active AND w.singleton
        CROSS JOIN LATERAL jsonb_array_elements(settings.management_restrictions->'requests') AS change
        GROUP BY e.id, home.name
        HAVING bool_or(coalesce(change->>'status' NOT IN ('APPROVED','DENIED'),true))
        ORDER BY min((change->>'requestedAt')::timestamptz) FILTER (WHERE change->>'status' = 'PENDING'),
          e.last_name, e.first_name, e.id`,
      values: [],
    }]);
    const rows = result[guards.length] as (PendingAgreementPerson & { knownStatuses: boolean })[];
    return rows.map(({ employeeId, firstName, lastName, primaryLocation, pendingCount, knownStatuses }) => {
      if (!knownStatuses) throw new Error("Unrecognized agreement request status");
      return { employeeId, firstName, lastName, primaryLocation, pendingCount };
    });
  }, executor);
}
