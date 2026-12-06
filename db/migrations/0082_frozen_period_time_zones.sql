BEGIN;

-- Capture the company's zone before Owners can change it. The STABLE default
-- also supplies the pre-migration zone to existing rows without rewriting the
-- immutable ledgers. The workspace schema enforces one company per database.
CREATE FUNCTION public.nevora_workspace_period_zone() RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT time_zone FROM public.workspaces WHERE singleton
$$;

ALTER TABLE public.timecard_revisions ADD COLUMN period_time_zone text
  NOT NULL DEFAULT public.nevora_workspace_period_zone();
ALTER TABLE public.payroll_run_revisions
  ADD COLUMN period_time_zone text NOT NULL DEFAULT public.nevora_workspace_period_zone(),
  ADD COLUMN captured_start_at timestamptz,
  ADD COLUMN captured_end_at timestamptz,
  ADD CONSTRAINT payroll_captured_interval CHECK (
    (captured_start_at IS NULL AND captured_end_at IS NULL) OR
    (captured_start_at IS NOT NULL AND captured_end_at IS NOT NULL AND captured_start_at < captured_end_at)
  );

CREATE OR REPLACE VIEW public.nevora_timecard_latest AS
  SELECT DISTINCT ON (workspace_id, employee_id, start_date, end_date)
    operation_id, workspace_id, employee_id, start_date, end_date, revision,
    action, actor_employee_id, source_hash, snapshot, command_hash, note, occurred_at,
    COALESCE(NULLIF(snapshot->>'timeZone', ''), period_time_zone) AS period_time_zone,
    COALESCE((snapshot->'periodBoundaries'->0->>'at')::timestamptz,
      start_date::timestamp AT TIME ZONE COALESCE(NULLIF(snapshot->>'timeZone', ''), period_time_zone)) AS period_start_at,
    COALESCE((snapshot->'periodBoundaries'->-1->>'at')::timestamptz,
      (end_date+1)::timestamp AT TIME ZONE COALESCE(snapshot->>'periodEndTimeZone', NULLIF(snapshot->>'timeZone', ''), period_time_zone)) AS period_end_at
  FROM public.timecard_revisions
  ORDER BY workspace_id, employee_id, start_date, end_date, revision DESC;

CREATE OR REPLACE VIEW public.payroll_runs_current AS
  SELECT DISTINCT ON (v.workspace_id, v.run_id)
    v.workspace_id, v.run_id, v.revision, v.payload, v.snapshot, v.period_time_zone,
    COALESCE(v.captured_start_at, r.start_date::timestamp AT TIME ZONE v.period_time_zone) AS period_start_at,
    COALESCE(v.captured_end_at, (r.end_date+1)::timestamp AT TIME ZONE v.period_time_zone) AS period_end_at
  FROM public.payroll_run_revisions v JOIN public.payroll_runs r ON r.workspace_id=v.workspace_id AND r.id=v.run_id
  ORDER BY v.workspace_id, v.run_id, v.revision DESC;

-- Keep the existing correction, raw-entry and manager-close interlocks. Compare
-- punches to the original frozen period even if the current zone later changes.

CREATE OR REPLACE FUNCTION nevora_timecard_correction_interlock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original_start timestamptz; original_end timestamptz; proposed_start timestamptz; proposed_end timestamptz;
BEGIN
  PERFORM id FROM employees WHERE id=NEW.employee_id FOR UPDATE;
  IF TG_TABLE_NAME='time_correction_requests' THEN
    proposed_start=(NEW.proposal->>'startAt')::timestamptz; proposed_end=(NEW.proposal->>'endAt')::timestamptz;
  ELSE proposed_start=NEW.effective_start_at; proposed_end=NEW.effective_end_at; END IF;
  IF NEW.time_entry_id IS NOT NULL THEN
    SELECT clock_in_at,clock_out_at INTO original_start,original_end FROM time_entries WHERE id=NEW.time_entry_id;
  ELSIF TG_TABLE_NAME='time_correction_requests' THEN
    SELECT effective_start_at,effective_end_at INTO original_start,original_end FROM time_correction_adjustments WHERE id=NEW.base_adjustment_id;
  ELSE
    SELECT effective_start_at,effective_end_at INTO original_start,original_end FROM time_correction_adjustments WHERE id=NEW.supersedes_adjustment_id;
  END IF;
  IF EXISTS(SELECT 1 FROM nevora_timecard_latest c
    WHERE c.employee_id=NEW.employee_id AND c.workspace_id=NEW.workspace_id AND c.action='FINALIZE' AND (
      (proposed_start<c.period_end_at AND proposed_end>c.period_start_at)
      OR (original_start<c.period_end_at AND COALESCE(original_end,'infinity'::timestamptz)>c.period_start_at))) THEN
    RAISE EXCEPTION 'nevora_correction_FINALIZED_PERIOD';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION nevora_timecard_raw_interlock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE employee text; location text; first_at timestamptz; after_at timestamptz;
 old_employee text; old_location text; old_first timestamptz; old_after timestamptz;
BEGIN
 IF TG_TABLE_NAME='time_entries' THEN
  IF TG_OP='DELETE' THEN
   employee=OLD.employee_id;location=OLD.location_id;first_at=OLD.clock_in_at;after_at=OLD.clock_out_at;
  ELSE
   employee=NEW.employee_id;location=NEW.location_id;first_at=NEW.clock_in_at;after_at=NEW.clock_out_at;
  END IF;
  IF TG_OP='UPDATE' THEN
   old_employee=OLD.employee_id;old_location=OLD.location_id;old_first=OLD.clock_in_at;old_after=OLD.clock_out_at;
  END IF;
 ELSE
  IF TG_OP='DELETE' THEN
   SELECT employee_id,location_id,clock_in_at,clock_out_at INTO employee,location,first_at,after_at FROM time_entries WHERE id=OLD.time_entry_id;
  ELSE
   SELECT employee_id,location_id,clock_in_at,clock_out_at INTO employee,location,first_at,after_at FROM time_entries WHERE id=NEW.time_entry_id;
  END IF;
  IF TG_OP='UPDATE' THEN
   SELECT employee_id,location_id,clock_in_at,clock_out_at INTO old_employee,old_location,old_first,old_after FROM time_entries WHERE id=OLD.time_entry_id;
  END IF;
 END IF;
 PERFORM id FROM employees WHERE id=ANY(ARRAY[employee,old_employee]) ORDER BY id FOR UPDATE;
 IF EXISTS(
  SELECT 1 FROM (VALUES (employee,location,first_at,after_at),(old_employee,old_location,old_first,old_after)) AS p(employee_id,location_id,first_at,after_at)
  JOIN locations l ON l.id=p.location_id
  JOIN nevora_timecard_latest c ON c.workspace_id=l.workspace_id AND c.employee_id=p.employee_id
  WHERE c.action='FINALIZE' AND p.first_at<c.period_end_at
   AND COALESCE(p.after_at,'infinity'::timestamptz)>c.period_start_at
 ) THEN RAISE EXCEPTION 'nevora_timecard_FINALIZED_PERIOD'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.nevora_management_close(p_workspace text,p_actor text,p_employee text,p_location text,p_primary_location text,
 p_entry text,p_operation uuid,p_source_hash text,p_closed_at timestamptz,p_reason text,p_command_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $close$
DECLARE e public.time_entries%ROWTYPE; saved public.management_time_closes%ROWTYPE;
 before_state jsonb; after_state jsonb; result jsonb; performed timestamptz; ended_break text;
BEGIN
 IF p_operation IS NULL OR p_source_hash IS NULL OR p_source_hash !~ '^[a-f0-9]{32}$'
  OR p_command_hash IS NULL OR p_command_hash !~ '^[a-f0-9]{64}$' OR p_closed_at IS NULL OR NOT isfinite(p_closed_at)
  OR p_reason IS NULL OR char_length(p_reason) NOT BETWEEN 1 AND 500 OR p_reason<>btrim(p_reason) OR p_reason ~ '[[:cntrl:]]'
 THEN RAISE EXCEPTION 'management_close_INVALID'; END IF;
 -- Caller uses this same employee order before its session/scope guards.
 PERFORM id FROM public.employees WHERE id=ANY(ARRAY[p_actor,p_employee]) ORDER BY id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.employees a JOIN public.locations l ON l.id=a.primary_location_id
   JOIN public.workspaces w ON w.id=l.workspace_id WHERE a.id=p_actor AND a.active AND a.role IN('OWNER','MANAGER')
   AND w.id=p_workspace AND w.singleton AND w.active) THEN RAISE EXCEPTION 'management_close_AUTH_REQUIRED'; END IF;
 -- Replay must validate the same current target footprint after waiting for the
 -- employee lock. A moved worker cannot disclose an old receipt under old scope.
 SELECT * INTO e FROM public.time_entries WHERE id=p_entry FOR UPDATE;
 IF e.id IS NULL OR e.employee_id<>p_employee OR e.location_id<>p_location
  OR NOT EXISTS(SELECT 1 FROM public.employees x JOIN public.locations l ON l.id=x.primary_location_id
   WHERE x.id=p_employee AND x.primary_location_id=p_primary_location AND l.workspace_id=p_workspace)
 THEN RAISE EXCEPTION 'management_close_STALE_SOURCE'; END IF;
 SELECT * INTO saved FROM public.management_time_closes WHERE operation_id=p_operation;
 IF FOUND THEN
  IF saved.workspace_id<>p_workspace OR saved.actor_employee_id<>p_actor OR saved.employee_id<>p_employee
   OR saved.time_entry_id<>p_entry OR saved.command_hash<>p_command_hash THEN RAISE EXCEPTION 'management_close_COMMAND_REUSED'; END IF;
  RETURN saved.receipt;
 END IF;
 IF p_actor=p_employee THEN RAISE EXCEPTION 'management_close_SELF_REVIEW'; END IF;
 INSERT INTO public.clocker_employee_clock_state(employee_id) VALUES(p_employee) ON CONFLICT DO NOTHING;
 PERFORM employee_id FROM public.clocker_employee_clock_state WHERE employee_id=p_employee FOR UPDATE;
 PERFORM id FROM public.break_entries WHERE time_entry_id=e.id ORDER BY id FOR UPDATE;
 before_state=public.nevora_management_close_source(p_workspace,p_entry);
 IF before_state IS NULL OR md5(before_state::text)<>p_source_hash OR e.clock_out_at IS NOT NULL
 THEN RAISE EXCEPTION 'management_close_STALE_SOURCE'; END IF;
 -- Keep existing raw-state integrity; never manufacture a missing break or fix
 -- historical data as a side effect of closing this one open entry.
 PERFORM public.clocker_punch_snapshot(p_employee);
 SELECT id INTO ended_break FROM public.break_entries WHERE time_entry_id=e.id AND break_end_at IS NULL;
 IF (e.status='ON_BREAK') IS DISTINCT FROM (ended_break IS NOT NULL) THEN RAISE EXCEPTION 'management_close_INTEGRITY'; END IF;
 performed=clock_timestamp();
 IF p_closed_at<=e.clock_in_at OR p_closed_at>performed OR EXISTS(
  SELECT 1 FROM public.break_entries b WHERE b.time_entry_id=e.id
   AND(b.break_start_at<e.clock_in_at OR b.break_start_at>p_closed_at OR b.break_end_at>p_closed_at))
 THEN RAISE EXCEPTION 'management_close_INVALID_INTERVAL'; END IF;
 IF EXISTS(SELECT 1 FROM public.nevora_effective_time_entries v WHERE v.employee_id=p_employee
   AND v.time_entry_id IS DISTINCT FROM e.id AND v.start_at<p_closed_at AND COALESCE(v.end_at,'infinity'::timestamptz)>e.clock_in_at)
 THEN RAISE EXCEPTION 'management_close_OVERLAP'; END IF;
 -- Finalization is also enforced by the unchanged raw-entry/break interlocks.
 IF EXISTS(SELECT 1 FROM public.nevora_timecard_latest c
   WHERE c.workspace_id=p_workspace AND c.employee_id=p_employee AND c.action='FINALIZE'
    AND e.clock_in_at<c.period_end_at
    AND p_closed_at>c.period_start_at)
 THEN RAISE EXCEPTION 'management_close_FINALIZED_PERIOD'; END IF;
 IF EXISTS(SELECT 1 FROM public.payroll_runs r JOIN public.payroll_runs_current c ON c.run_id=r.id AND c.workspace_id=r.workspace_id
    WHERE r.workspace_id=p_workspace AND c.payload->>'status'='APPROVED'
    AND e.clock_in_at<c.period_end_at
    AND p_closed_at>c.period_start_at
    AND NOT EXISTS(SELECT 1 FROM public.payroll_runs child WHERE child.workspace_id=r.workspace_id AND child.correction_of=r.id)
    AND(EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.payload->'rows')='array' THEN c.payload->'rows' ELSE '[]'::jsonb END) x WHERE x->>'employeeId'=p_employee)
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.payload->'nativeCalculation'->'employees')='array' THEN c.payload->'nativeCalculation'->'employees' ELSE '[]'::jsonb END) x WHERE x->>'employeeId'=p_employee)))
 THEN RAISE EXCEPTION 'management_close_PAYROLL_APPROVED'; END IF;
 IF ended_break IS NOT NULL THEN
  UPDATE public.break_entries SET break_end_at=p_closed_at,version=version+1 WHERE id=ended_break;
  IF NOT FOUND THEN RAISE EXCEPTION 'management_close_INTEGRITY'; END IF;
 END IF;
 UPDATE public.time_entries SET status='CLOCKED_OUT',clock_out_at=p_closed_at,version=version+1,updated_at=performed WHERE id=e.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'management_close_INTEGRITY'; END IF;
 UPDATE public.clocker_employee_clock_state SET revision=revision+1 WHERE employee_id=p_employee;
 IF NOT FOUND THEN RAISE EXCEPTION 'management_close_INTEGRITY'; END IF;
 after_state=public.nevora_management_close_source(p_workspace,p_entry);
 result=jsonb_build_object('status','closed','operationId',p_operation,'timeEntryId',p_entry,'closedAt',p_closed_at,
  'recordedAt',performed,'entryVersion',(after_state->'entry'->>'version')::integer,
  'clockRevision',(after_state->>'clockRevision')::integer,'endedBreakId',ended_break);
 INSERT INTO public.management_time_closes(operation_id,workspace_id,employee_id,actor_employee_id,time_entry_id,location_id,
  command_hash,source_hash,closed_at,recorded_at,reason,before_snapshot,after_snapshot,receipt)
 VALUES(p_operation,p_workspace,p_employee,p_actor,p_entry,p_location,p_command_hash,p_source_hash,p_closed_at,performed,p_reason,before_state,after_state,result);
 RETURN result;
END;
$close$;

COMMIT;
