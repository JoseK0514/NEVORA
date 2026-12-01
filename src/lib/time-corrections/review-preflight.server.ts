import 'server-only';
import type {SqlStatement} from '../notifications/types';

/** Advisory capability only, never admission for a multi-site correction.
 * Registered reviewers need not be online. The enclosing reader guards the
 * caller's live Company authority; this read exposes no reviewer identities. */
export function delegatedReviewPreflightSql(workspaceId:string,employeeId:string,proposerId:string,assignmentId?:string):SqlStatement {
 return {text:`WITH historical_site AS MATERIALIZED (
    SELECT l.id FROM locations l CROSS JOIN LATERAL nevora_shift_absence_target($1,$2,$4,l.id) target
    WHERE $4::text IS NOT NULL AND l.workspace_id=$1 AND NOT l.active AND target.end_at<=clock_timestamp()
  ), candidates AS MATERIALIZED (
    SELECT e.id,e.role,v.generation,g.role_generation,g.action,g.mode,g.location_ids
    FROM employees e JOIN locations home ON home.id=e.primary_location_id
    JOIN operational_subject_versions v ON v.workspace_id=home.workspace_id AND v.employee_id=e.id
    LEFT JOIN operational_scopes_current g ON g.workspace_id=v.workspace_id AND g.employee_id=e.id
    WHERE home.workspace_id=$1 AND e.active AND e.id<>$2 AND e.id<>$3
      AND e.role IN ('OWNER','MANAGER')
      AND EXISTS(SELECT 1 FROM employee_credentials c WHERE c.employee_id=e.id AND NOT c.must_change_password)
  ), reviewable_sites AS MATERIALIZED (
    SELECT l.id FROM locations l WHERE l.workspace_id=$1 AND (l.active OR l.id IN (SELECT id FROM historical_site)) AND EXISTS (
      SELECT 1 FROM candidates e WHERE e.role='OWNER' OR (
        e.role='MANAGER' AND e.role_generation=e.generation AND e.action='ASSIGN'
        AND ((e.mode='COMPANY' AND cardinality(e.location_ids)=0)
          OR (e.mode='LOCATIONS' AND cardinality(e.location_ids) BETWEEN 1 AND 100
            AND l.id=ANY(e.location_ids)
            AND e.location_ids=ARRAY(SELECT valid.id FROM locations valid
              WHERE valid.workspace_id=$1 AND valid.active AND valid.id=ANY(e.location_ids) ORDER BY valid.id)))
        AND EXISTS(SELECT 1 FROM workforce_permissions_current p
          WHERE p.workspace_id=$1 AND p.employee_id=e.id AND p.location_id=l.id
            AND p.role_generation=e.generation AND p.permission='REVIEW_TIME_EXCEPTION' AND p.granted)))
  ) SELECT
  (EXISTS(SELECT 1 FROM candidates WHERE role='OWNER') OR EXISTS(SELECT 1 FROM reviewable_sites)) AS "hasOtherReviewerInWorkspace",
  ARRAY(SELECT l.id FROM reviewable_sites l WHERE EXISTS(SELECT 1 FROM employee_location_eligibility elig WHERE elig.employee_id=$2 AND elig.location_id=l.id) OR l.id IN (SELECT id FROM historical_site) ORDER BY l.id) AS "independentlyReviewableLocationIds",
  EXISTS(SELECT 1 FROM employees target JOIN locations home ON home.id=target.primary_location_id
    WHERE target.id=$2 AND home.workspace_id=$1 AND target.active AND target.role IN ('EMPLOYEE','LEAD')
      AND EXISTS(SELECT 1 FROM employee_credentials c WHERE c.employee_id=target.id AND NOT c.must_change_password)) AS "targetCanSelfRequest"`,
 values:[workspaceId,employeeId,proposerId,assignmentId??null]};
}
