/**
 * Dec 2, 2026 (Jose): a new business starts with a 10-minute early clock-in allowance, which the Owner can change in
 * time clock setup (Settings, Clocker, shift matching). Existing businesses without a saved setting keep 0: nothing
 * here runs for them, and the "no row means 0" reading in schedule-grace.server.ts is unchanged.
 *
 * The allowance is written once, when the company's first Owner becomes active, as the policy's version 1. The table's
 * own triggers (migration 0069) require an active Owner as updated_by and record the audit revision (actor, time,
 * 0 -> 10), the same trail an Owner's save leaves. The Owner save function itself can't be used here because it needs
 * a signed-in Owner session, which doesn't exist yet at company setup or Owner activation. ON CONFLICT DO NOTHING keeps
 * any setting already saved, so a retried setup never overwrites the Owner's choice.
 */
export const NEW_COMPANY_EARLY_CLOCK_IN_GRACE_MINUTES = 10;

export function newCompanyEarlyGraceStatement(workspaceId: string, ownerId: string) {
  return {
    text: `INSERT INTO clocker_schedule_match_policy(workspace_id,version,early_clock_in_grace_minutes,updated_by)
 SELECT $1,1,$3::integer,e.id FROM employees e JOIN locations l ON l.id=e.primary_location_id
 WHERE e.id=$2 AND e.active AND e.role='OWNER' AND l.workspace_id=$1
 ON CONFLICT (workspace_id) DO NOTHING`,
    values: [workspaceId, ownerId, NEW_COMPANY_EARLY_CLOCK_IN_GRACE_MINUTES] as unknown[],
  };
}
