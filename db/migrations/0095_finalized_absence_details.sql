BEGIN;

-- Frozen timecards retain the exact private absence event selected at finalization.
-- This read-only replacement preserves the existing Owner/session boundary and grants.
CREATE OR REPLACE FUNCTION nevora_shift_absence_detail(p_workspace text,p_employee text,p_assignment text,p_location text,
  p_start date,p_end date,p_actor text,p_session text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  WITH authorized AS MATERIALIZED (
    SELECT 1 FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
    JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=p_workspace
    WHERE s.token_hash=p_session AND e.id=p_actor AND e.id<>p_employee AND e.active
      AND e.role='OWNER' AND s.expires_at>statement_timestamp()
      AND EXISTS(SELECT 1 FROM employees t JOIN locations tl ON tl.id=t.primary_location_id
        WHERE t.id=p_employee AND tl.workspace_id=p_workspace)
  ), source AS MATERIALIZED (
    SELECT CASE WHEN f.action='FINALIZE' THEN f.snapshot
      ELSE nevora_timecard_source(p_workspace,p_employee,p_start,p_end) END AS value,
      COALESCE(f.action='FINALIZE',false) AS read_only
    FROM authorized LEFT JOIN nevora_timecard_latest f ON f.workspace_id=p_workspace
      AND f.employee_id=p_employee AND f.start_date=p_start AND f.end_date=p_end
  ), selected AS MATERIALIZED (
    SELECT o,read_only,source.value FROM source,
      jsonb_array_elements(COALESCE(source.value->'shiftOutcomes','[]'::jsonb)
        ||COALESCE(source.value->'resolvedShiftOutcomes','[]'::jsonb)) o
    WHERE o->>'assignmentId'=p_assignment AND o->>'locationId'=p_location AND o->>'status'<>'APPROVED_CALLOUT'

  )
  SELECT jsonb_build_object('readOnly',selected.read_only,
    'startAt',COALESCE(selected.o->'attendance'->>'startAt',t.start_at::text),
    'endAt',COALESCE(selected.o->'attendance'->>'endAt',t.end_at::text),
    'timeZone',CASE WHEN selected.read_only THEN selected.value->>'timeZone' ELSE t.time_zone END,'notice',e.notice,'noticeAt',e.notice_at::text,'reason',e.reason,
    'leave',CASE WHEN selected.read_only THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'kind',l.kind) ORDER BY l.kind,l.id)
      FROM nevora_shift_absence_leave(p_workspace,p_employee,t.start_at,t.end_at) l),'[]'::jsonb) END)
  FROM selected LEFT JOIN LATERAL nevora_shift_absence_target(p_workspace,p_employee,p_assignment,p_location) t ON NOT selected.read_only
  LEFT JOIN shift_absence_events e ON e.operation_id=(selected.o->'attendance'->>'operationId')::uuid
  WHERE (selected.read_only AND e.operation_id IS NOT NULL OR NOT selected.read_only AND t.end_at<=statement_timestamp())
    AND (e.operation_id IS NULL OR e.workspace_id=p_workspace AND e.employee_id=p_employee)
$$;


COMMIT;
