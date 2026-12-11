BEGIN;

-- Preserve the old ledgers and every existing receipt. Only new, authorized
-- Owner actions may record a subject and actor with the same identity.
CREATE FUNCTION public.nevora_active_workspace_owner(actor text, workspace text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employees e JOIN public.locations l ON l.id=e.primary_location_id
    JOIN public.workspaces w ON w.id=l.workspace_id
    WHERE e.id=actor AND e.active AND e.role='OWNER' AND w.id=workspace AND w.active AND w.singleton
  )
$$;

ALTER TABLE public.timecard_revisions
  DROP CONSTRAINT timecard_revisions_check1,
  ADD COLUMN own_change boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT timecard_revision_own_change
    CHECK (own_change = (employee_id=actor_employee_id) AND (NOT own_change OR action='APPROVE'));

ALTER TABLE public.management_time_closes
  DROP CONSTRAINT management_time_closes_check,
  ADD COLUMN own_change boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT management_time_close_own_change CHECK (own_change = (employee_id=actor_employee_id));

CREATE FUNCTION public.nevora_guard_own_time_event() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF NEW.own_change AND NOT public.nevora_active_workspace_owner(NEW.actor_employee_id,NEW.workspace_id) THEN
    RAISE EXCEPTION 'nevora_own_time_AUTH_REQUIRED';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER timecard_revision_own_actor BEFORE INSERT ON public.timecard_revisions
  FOR EACH ROW WHEN (NEW.own_change) EXECUTE FUNCTION public.nevora_guard_own_time_event();
CREATE TRIGGER management_time_close_own_actor BEFORE INSERT ON public.management_time_closes
  FOR EACH ROW WHEN (NEW.own_change) EXECUTE FUNCTION public.nevora_guard_own_time_event();

CREATE OR REPLACE FUNCTION nevora_timecard_command(p_operation uuid,p_workspace text,p_employee text,p_actor text,
  p_start date,p_end date,p_expected integer,p_source_hash text,p_action text,p_note text,p_command_hash text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE prior timecard_revisions%ROWTYPE; latest timecard_revisions%ROWTYPE; source_data jsonb; actual_hash text; after_at timestamptz; next_revision integer;
BEGIN
  PERFORM id FROM employees WHERE id IN(p_employee,p_actor) ORDER BY id FOR UPDATE;
  SELECT * INTO prior FROM timecard_revisions WHERE operation_id=p_operation;
  IF FOUND THEN
    IF prior.workspace_id<>p_workspace OR prior.actor_employee_id<>p_actor OR prior.command_hash<>p_command_hash THEN RAISE EXCEPTION 'nevora_timecard_CONFLICT'; END IF;
    RETURN jsonb_build_object('status',CASE prior.action WHEN 'APPROVE' THEN 'approved' WHEN 'FINALIZE' THEN 'finalized' ELSE 'reopened' END,
      'operationId',p_operation,'revision',prior.revision)
      || CASE WHEN prior.own_change THEN jsonb_build_object('ownChange',true) ELSE '{}'::jsonb END;
  END IF;
  IF p_actor=p_employee AND (p_action IS DISTINCT FROM 'APPROVE'
    OR NOT public.nevora_active_workspace_owner(p_actor,p_workspace)) THEN
    RAISE EXCEPTION 'nevora_timecard_SELF_REVIEW';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM employees WHERE id=p_actor AND active AND role IN('OWNER','MANAGER')) THEN RAISE EXCEPTION 'nevora_timecard_AUTH_REQUIRED'; END IF;
  IF p_action NOT IN('APPROVE','FINALIZE','REOPEN') OR p_expected<0 OR p_expected IS NULL OR p_source_hash !~ '^[a-f0-9]{32}$' OR p_command_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'nevora_timecard_INVALID'; END IF;
  source_data=nevora_timecard_source(p_workspace,p_employee,p_start,p_end);
  actual_hash=md5(source_data::text);
  SELECT * INTO latest FROM timecard_revisions WHERE workspace_id=p_workspace AND employee_id=p_employee
    AND start_date=p_start AND end_date=p_end ORDER BY revision DESC LIMIT 1;
  IF COALESCE(latest.revision,0)<>p_expected THEN RAISE EXCEPTION 'nevora_timecard_CONFLICT'; END IF;
  IF EXISTS(SELECT 1 FROM nevora_timecard_latest WHERE workspace_id=p_workspace AND employee_id=p_employee AND action='FINALIZE'
    AND start_date<=p_end AND end_date>=p_start AND (start_date<>p_start OR end_date<>p_end)) THEN RAISE EXCEPTION 'nevora_timecard_OVERLAPPING_PERIOD'; END IF;
  -- Reopen acknowledges the immutable finalized revision displayed by readers.
  -- Approve/finalize still validate the live canonical source.
  IF p_action='REOPEN' THEN
    IF latest.source_hash IS DISTINCT FROM p_source_hash THEN RAISE EXCEPTION 'nevora_timecard_CONFLICT'; END IF;
  ELSIF actual_hash<>p_source_hash THEN RAISE EXCEPTION 'nevora_timecard_CONFLICT'; END IF;
  after_at=COALESCE((source_data->'periodBoundaries'->-1->>'at')::timestamptz,
    (p_end+1)::timestamp AT TIME ZONE COALESCE(source_data->>'periodEndTimeZone',source_data->>'timeZone'));
  IF p_action='REOPEN' THEN
    IF latest.action IS DISTINCT FROM 'FINALIZE' OR p_note IS NULL OR btrim(p_note)='' THEN RAISE EXCEPTION 'nevora_timecard_STATE'; END IF;
  ELSE
    IF latest.action='FINALIZE' THEN RAISE EXCEPTION 'nevora_timecard_STATE'; END IF;
    IF after_at>clock_timestamp() OR (source_data->>'pendingCorrections')::integer>0 OR EXISTS(
      SELECT 1 FROM jsonb_array_elements(source_data->'entries') e WHERE e->>'endAt' IS NULL
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(e->'breaks') b WHERE b->>'endAt' IS NULL)) THEN RAISE EXCEPTION 'nevora_timecard_UNRESOLVED'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(source_data->'entries') a JOIN jsonb_array_elements(source_data->'entries') b
      ON a->>'id'<b->>'id' WHERE (a->>'startAt')::timestamptz<(b->>'endAt')::timestamptz AND (b->>'startAt')::timestamptz<(a->>'endAt')::timestamptz)
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(source_data->'entries') e CROSS JOIN LATERAL jsonb_array_elements(e->'breaks') b
      WHERE (b->>'startAt')::timestamptz<(e->>'startAt')::timestamptz OR (b->>'endAt')::timestamptz>(e->>'endAt')::timestamptz
      OR (b->>'endAt')::timestamptz<=(b->>'startAt')::timestamptz) THEN RAISE EXCEPTION 'nevora_timecard_UNRESOLVED'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(source_data->'shiftOutcomes') sh WHERE sh->>'status'='UNRESOLVED') THEN
      RAISE EXCEPTION 'nevora_timecard_MISSING_SHIFT_DISPOSITION';
    END IF;
    IF p_action='FINALIZE' AND (latest.action IS DISTINCT FROM 'APPROVE' OR latest.source_hash<>actual_hash) THEN RAISE EXCEPTION 'nevora_timecard_APPROVAL_REQUIRED'; END IF;
  END IF;
  next_revision=COALESCE(latest.revision,0)+1;
  INSERT INTO timecard_revisions(operation_id,workspace_id,employee_id,start_date,end_date,revision,action,actor_employee_id,
    source_hash,snapshot,command_hash,note,own_change)
    VALUES(p_operation,p_workspace,p_employee,p_start,p_end,next_revision,p_action,p_actor,actual_hash,source_data,p_command_hash,p_note,p_actor=p_employee);
  RETURN jsonb_build_object('status',CASE p_action WHEN 'APPROVE' THEN 'approved' WHEN 'FINALIZE' THEN 'finalized' ELSE 'reopened' END,
    'operationId',p_operation,'revision',next_revision)
    || CASE WHEN p_actor=p_employee THEN jsonb_build_object('ownChange',true) ELSE '{}'::jsonb END;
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
 IF p_actor=p_employee AND NOT public.nevora_active_workspace_owner(p_actor,p_workspace) THEN
  RAISE EXCEPTION 'management_close_SELF_REVIEW';
 END IF;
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
  'clockRevision',(after_state->>'clockRevision')::integer,'endedBreakId',ended_break)
  || CASE WHEN p_actor=p_employee THEN jsonb_build_object('ownChange',true) ELSE '{}'::jsonb END;
 INSERT INTO public.management_time_closes(operation_id,workspace_id,employee_id,actor_employee_id,time_entry_id,location_id,
  command_hash,source_hash,closed_at,recorded_at,reason,before_snapshot,after_snapshot,receipt,own_change)
 VALUES(p_operation,p_workspace,p_employee,p_actor,p_entry,p_location,p_command_hash,p_source_hash,p_closed_at,performed,p_reason,before_state,after_state,result,p_actor=p_employee);
 RETURN result;
END;
$close$;


-- An Owner may approve their own new request within its submission
-- transaction. Older pending requests and delegated proposals remain independent.
CREATE FUNCTION public.nevora_own_correction_is_current(request uuid, actor text, workspace text) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT public.nevora_active_workspace_owner(actor,workspace) AND EXISTS (
    SELECT 1 FROM public.time_correction_requests r WHERE r.id=request AND r.workspace_id=workspace
      AND r.employee_id=actor AND r.requested_by_employee_id=actor
      AND r.xmin=pg_current_xact_id()::xid
  )
$$;

CREATE OR REPLACE FUNCTION public.nevora_correction_separate_reviewer() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r public.time_correction_requests%ROWTYPE;
BEGIN
 IF NEW.event_kind IN ('APPROVED','REJECTED') THEN
  SELECT * INTO r FROM public.time_correction_requests WHERE id=NEW.request_id FOR SHARE;
  IF NEW.actor_employee_id=r.employee_id OR NEW.actor_employee_id=r.requested_by_employee_id THEN
   IF NEW.event_kind<>'APPROVED' OR NEW.actor_employee_id<>r.employee_id
    OR NEW.result->'ownChange' IS DISTINCT FROM 'true'::jsonb
    OR NOT public.nevora_own_correction_is_current(r.id,NEW.actor_employee_id,r.workspace_id) THEN
    RAISE EXCEPTION 'nevora_correction_SELF_REVIEW';
   END IF;
  ELSIF NEW.result ? 'ownChange' THEN
   RAISE EXCEPTION 'nevora_correction_INVALID';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION nevora_review_time_correction(
  p_operation uuid,
  p_request uuid,
  p_actor text,
  p_expected_revision integer,
  p_decision text,
  p_note text,
  p_operation_hash text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  saved time_correction_events%ROWTYPE;
  request_row time_correction_requests%ROWTYPE;
  entry_row time_entries%ROWTYPE;
  break_row break_entries%ROWTYPE;
  current_revision integer;
  current_kind text;
  current_base uuid;
  target time_correction_adjustments%ROWTYPE;
  target_event time_correction_events%ROWTYPE;
  adjustment_id uuid;
  proposed_start timestamptz;
  proposed_end timestamptz;
  parent_start timestamptz;
  parent_end timestamptz;
  result_data jsonb;
BEGIN
  SELECT * INTO saved FROM time_correction_events WHERE id=p_operation;
  IF FOUND THEN
    IF saved.actor_employee_id<>p_actor OR saved.operation_hash<>p_operation_hash THEN
      RAISE EXCEPTION 'nevora_correction_COMMAND_REUSED';
    END IF;
    RETURN saved.result;
  END IF;

  SELECT * INTO request_row
  FROM time_correction_requests WHERE id=p_request
  FOR UPDATE;
  IF request_row.id IS NULL THEN RAISE EXCEPTION 'nevora_correction_NOT_FOUND'; END IF;

  PERFORM id FROM employees
  WHERE id=ANY(ARRAY[p_actor,request_row.employee_id])
  ORDER BY id FOR UPDATE;

  IF p_actor=request_row.employee_id AND (p_decision IS DISTINCT FROM 'APPROVE'
    OR NOT public.nevora_own_correction_is_current(p_request,p_actor,request_row.workspace_id)) THEN
    RAISE EXCEPTION 'nevora_correction_SELF_REVIEW';
  END IF;
  PERFORM e.id
  FROM employees e JOIN locations home ON home.id=e.primary_location_id
  WHERE e.id=p_actor AND e.active AND e.role IN ('OWNER','MANAGER')
    AND home.workspace_id=request_row.workspace_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'nevora_correction_AUTH_REQUIRED'; END IF;

  SELECT revision,event_kind INTO current_revision,current_kind
  FROM time_correction_events WHERE request_id=p_request
  ORDER BY revision DESC LIMIT 1;
  IF current_revision IS NULL OR current_revision<>p_expected_revision
     OR current_kind IS DISTINCT FROM 'REQUESTED' THEN
    RAISE EXCEPTION 'nevora_correction_STALE_STATE';
  END IF;
  IF p_decision NOT IN ('APPROVE','REJECT')
     OR p_expected_revision<1
     OR p_operation_hash !~ '^[a-f0-9]{64}$'
     OR (p_note IS NOT NULL AND (
       p_note<>btrim(p_note) OR char_length(p_note) NOT BETWEEN 1 AND 500 OR p_note ~ '[[:cntrl:]]'
     )) THEN RAISE EXCEPTION 'nevora_correction_INVALID'; END IF;

  IF p_decision='REJECT' THEN
    result_data=jsonb_build_object(
      'status','rejected','operationId',p_operation,'requestId',p_request,
      'revision',current_revision+1
    );
    INSERT INTO time_correction_events(
      id,request_id,revision,event_kind,actor_employee_id,operation_hash,decision_note,result
    ) VALUES (
      p_operation,p_request,current_revision+1,'REJECTED',p_actor,p_operation_hash,p_note,result_data
    );
    RETURN result_data;
  END IF;

  INSERT INTO clocker_employee_clock_state(employee_id) VALUES(request_row.employee_id)
    ON CONFLICT DO NOTHING;
  PERFORM employee_id FROM clocker_employee_clock_state
  WHERE employee_id=request_row.employee_id FOR UPDATE;

  proposed_start=(request_row.proposal->>'startAt')::timestamptz;
  proposed_end=(request_row.proposal->>'endAt')::timestamptz;
  IF proposed_start>=proposed_end OR proposed_end>clock_timestamp() THEN
    RAISE EXCEPTION 'nevora_correction_INVALID_INTERVAL';
  END IF;

  IF request_row.kind='ENTRY_BOUNDARY' THEN
    SELECT t.* INTO entry_row
    FROM time_entries t WHERE t.id=request_row.time_entry_id
      AND t.employee_id=request_row.employee_id
    FOR UPDATE;
    IF entry_row.id IS NULL OR entry_row.clock_out_at IS NULL OR entry_row.status<>'CLOCKED_OUT' THEN
      RAISE EXCEPTION 'nevora_correction_LIVE_STATE';
    END IF;
    IF entry_row.version<>(request_row.source_snapshot->>'sourceVersion')::integer THEN
      RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
    END IF;
    SELECT a.id INTO current_base FROM nevora_time_correction_leaf_adjustments a
      WHERE a.kind='ENTRY_BOUNDARY' AND a.time_entry_id=entry_row.id;
    IF current_base IS DISTINCT FROM request_row.base_adjustment_id THEN
      RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
    END IF;
    IF EXISTS (
      SELECT 1 FROM nevora_effective_break_entries child
      WHERE child.time_entry_id=entry_row.id
        AND (child.end_at IS NULL OR child.start_at>=child.end_at
          OR child.start_at<proposed_start OR child.end_at>proposed_end)
    ) THEN RAISE EXCEPTION 'nevora_correction_INVALID_INTERVAL'; END IF;
    IF EXISTS (
      SELECT 1 FROM nevora_effective_time_entries other
      WHERE other.employee_id=request_row.employee_id
        AND other.time_entry_id IS DISTINCT FROM request_row.time_entry_id
        AND proposed_start<COALESCE(other.end_at,'infinity'::timestamptz)
        AND other.start_at<proposed_end
    ) THEN RAISE EXCEPTION 'nevora_correction_OVERLAP'; END IF;
  ELSIF request_row.kind='BREAK_BOUNDARY' THEN
    SELECT t.* INTO entry_row
    FROM time_entries t WHERE t.id=request_row.time_entry_id
      AND t.employee_id=request_row.employee_id
    FOR UPDATE;
    SELECT b.* INTO break_row
    FROM break_entries b WHERE b.id=request_row.break_entry_id
      AND b.time_entry_id=request_row.time_entry_id
    FOR UPDATE;
    IF entry_row.id IS NULL OR entry_row.clock_out_at IS NULL
       OR break_row.id IS NULL OR break_row.break_end_at IS NULL THEN
      RAISE EXCEPTION 'nevora_correction_LIVE_STATE';
    END IF;
    IF entry_row.version<>(request_row.source_snapshot->>'entryVersion')::integer
       OR break_row.version<>(request_row.source_snapshot->>'sourceVersion')::integer THEN
      RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
    END IF;
    SELECT a.id INTO current_base FROM nevora_time_correction_leaf_adjustments a
      WHERE a.kind='BREAK_BOUNDARY' AND a.break_entry_id=break_row.id;
    IF current_base IS DISTINCT FROM request_row.base_adjustment_id THEN
      RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
    END IF;
    SELECT start_at,end_at INTO parent_start,parent_end
    FROM nevora_effective_time_entries
    WHERE employee_id=request_row.employee_id AND time_entry_id=request_row.time_entry_id;
    IF parent_start IS NULL OR parent_end IS NULL
       OR proposed_start<parent_start OR proposed_end>parent_end THEN
      RAISE EXCEPTION 'nevora_correction_INVALID_INTERVAL';
    END IF;
    IF EXISTS (
      SELECT 1 FROM nevora_effective_break_entries other
      WHERE other.time_entry_id=request_row.time_entry_id
        AND other.break_entry_id<>request_row.break_entry_id
        AND proposed_start<COALESCE(other.end_at,'infinity'::timestamptz)
        AND other.start_at<proposed_end
    ) THEN RAISE EXCEPTION 'nevora_correction_OVERLAP'; END IF;
  ELSE
    IF request_row.base_adjustment_id IS NOT NULL THEN
      SELECT * INTO target FROM nevora_time_correction_leaf_adjustments
        WHERE id=request_row.base_adjustment_id AND kind='MISSING_ENTRY'
          AND workspace_id=request_row.workspace_id AND employee_id=request_row.employee_id
          AND location_id=request_row.location_id;
      IF target.id IS NULL THEN RAISE EXCEPTION 'nevora_correction_STALE_SOURCE'; END IF;
      SELECT * INTO target_event FROM time_correction_events
        WHERE request_id=target.request_id ORDER BY revision DESC LIMIT 1;
      IF target_event.event_kind IS DISTINCT FROM 'APPROVED'
         OR target_event.adjustment_id IS DISTINCT FROM target.id
         OR target_event.revision IS DISTINCT FROM (request_row.source_snapshot->>'targetRevision')::integer
         OR target.id IS DISTINCT FROM (request_row.source_snapshot->>'targetAdjustmentId')::uuid
         OR target.request_id IS DISTINCT FROM (request_row.source_snapshot->>'targetRequestId')::uuid THEN
        RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
      END IF;
    END IF;
    IF EXISTS (
      SELECT 1 FROM nevora_effective_time_entries other
      WHERE other.employee_id=request_row.employee_id
        -- Exclude only the independently revalidated explicit target; NULL excludes nothing.
        AND (request_row.base_adjustment_id IS NULL OR other.adjustment_id IS DISTINCT FROM request_row.base_adjustment_id)
        AND proposed_start<COALESCE(other.end_at,'infinity'::timestamptz)
        AND other.start_at<proposed_end
    ) THEN RAISE EXCEPTION 'nevora_correction_OVERLAP'; END IF;
  END IF;

  adjustment_id=p_operation;
  INSERT INTO time_correction_adjustments(
    id,request_id,workspace_id,employee_id,kind,time_entry_id,break_entry_id,location_id,
    effective_start_at,effective_end_at,source_revision,source_snapshot,
    supersedes_adjustment_id,created_by
  ) VALUES (
    adjustment_id,request_row.id,request_row.workspace_id,request_row.employee_id,request_row.kind,
    request_row.time_entry_id,request_row.break_entry_id,request_row.location_id,
    proposed_start,proposed_end,request_row.source_revision,request_row.source_snapshot,
    request_row.base_adjustment_id,p_actor
  );

  result_data=jsonb_build_object(
    'status','approved','operationId',p_operation,'requestId',p_request,
    'revision',current_revision+1,'adjustmentId',adjustment_id
  ) || CASE WHEN p_actor=request_row.employee_id THEN jsonb_build_object('ownChange',true) ELSE '{}'::jsonb END;
  INSERT INTO time_correction_events(
    id,request_id,revision,event_kind,actor_employee_id,operation_hash,decision_note,adjustment_id,result
  ) VALUES (
    p_operation,p_request,current_revision+1,'APPROVED',p_actor,p_operation_hash,
    p_note,adjustment_id,result_data
  );
  RETURN result_data;
END;
$$;

ALTER TABLE public.time_off_requests ADD COLUMN own_change boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT time_off_own_change_actor CHECK (
    NOT own_change OR (reviewed_by IS NOT DISTINCT FROM employee_id AND reviewed_at IS NOT NULL
      AND status IN ('APPROVED','CANCELLED'))
  );

CREATE FUNCTION public.nevora_guard_own_leave() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE workspace text;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.own_change OR (NEW.status='APPROVED' AND NEW.reviewed_by=NEW.employee_id) THEN
      RAISE EXCEPTION 'workforce_leave_own_approval_invalid';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.own_change THEN
    IF NOT NEW.own_change OR ROW(NEW.employee_id,NEW.reviewed_by,NEW.reviewed_at)
      IS DISTINCT FROM ROW(OLD.employee_id,OLD.reviewed_by,OLD.reviewed_at) THEN
      RAISE EXCEPTION 'workforce_leave_own_approval_invalid';
    END IF;
  ELSIF NEW.own_change OR (NEW.status='APPROVED' AND NEW.reviewed_by=NEW.employee_id) THEN
    SELECT l.workspace_id INTO workspace FROM public.employees e
      JOIN public.locations l ON l.id=e.primary_location_id WHERE e.id=NEW.employee_id;
    IF NOT NEW.own_change OR OLD.status<>'PENDING' OR NEW.status<>'APPROVED'
      OR NEW.reviewed_by IS DISTINCT FROM NEW.employee_id
      OR OLD.requested_by_employee_id IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM public.time_off_requests r WHERE r.id=OLD.id AND r.xmin=pg_current_xact_id()::xid
      )
      OR NOT public.nevora_active_workspace_owner(NEW.employee_id,workspace) THEN
      RAISE EXCEPTION 'workforce_leave_own_approval_invalid';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER workforce_leave_own_approval BEFORE INSERT OR UPDATE ON public.time_off_requests
  FOR EACH ROW EXECUTE FUNCTION public.nevora_guard_own_leave();

CREATE OR REPLACE FUNCTION workforce_pto_leave_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE policy pto_policy_revisions%ROWTYPE;
DECLARE prior pto_ledger%ROWTYPE;
DECLARE available bigint;
DECLARE local_day date;
BEGIN
  IF NEW.pto_policy_id IS NULL OR OLD.status=NEW.status THEN RETURN NEW; END IF;
  SELECT * INTO STRICT policy FROM pto_policy_revisions WHERE id=NEW.pto_policy_id;
  SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO STRICT local_day FROM workspaces WHERE id=policy.workspace_id;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array('pto', policy.workspace_id, NEW.employee_id, policy.code)::text, 0));

  IF NEW.status='APPROVED' THEN
    IF OLD.status<>'PENDING' OR NEW.reviewed_by IS NULL OR (NEW.reviewed_by=NEW.employee_id AND NOT NEW.own_change) THEN
      RAISE EXCEPTION 'pto_invalid_approval';
    END IF;
    -- Policy revisions share one balance. Check current approvals after the account
    -- lock, in the same READ COMMITTED transaction as the deduction.
    IF EXISTS (
      SELECT 1 FROM time_off_requests other
      JOIN pto_policy_revisions other_policy ON other_policy.id=other.pto_policy_id
      WHERE other.employee_id=NEW.employee_id AND other.status='APPROVED' AND other.id<>NEW.id
        AND other_policy.workspace_id=policy.workspace_id AND other_policy.code=policy.code
        AND other.start_date<=NEW.end_date AND NEW.start_date<=other.end_date
        -- Partial-day requests have one date. Adjacent end/start times do not overlap.
        AND (other.start_time IS NULL OR NEW.start_time IS NULL
          OR (other.start_time<NEW.end_time AND NEW.start_time<other.end_time))
    ) THEN RAISE EXCEPTION 'pto_overlapping_approval'; END IF;
    SELECT COALESCE(sum(minutes),0) INTO available FROM pto_ledger
      WHERE workspace_id=policy.workspace_id AND employee_id=NEW.employee_id AND policy_code=policy.code;
    IF available < NEW.pto_minutes THEN RAISE EXCEPTION 'pto_insufficient_balance'; END IF;
    INSERT INTO pto_ledger(workspace_id,employee_id,policy_id,policy_code,kind,minutes,effective_date,request_id,actor_employee_id)
      VALUES(policy.workspace_id,NEW.employee_id,policy.id,policy.code,'USAGE',-NEW.pto_minutes,local_day,NEW.id,NEW.reviewed_by);
  ELSIF OLD.status='APPROVED' THEN
    IF NEW.status<>'CANCELLED' OR NEW.cancelled_by IS NULL OR NEW.cancelled_at IS NULL OR NEW.cancelled_by=NEW.employee_id THEN
      RAISE EXCEPTION 'pto_invalid_cancellation';
    END IF;
    SELECT * INTO STRICT prior FROM pto_ledger WHERE workspace_id=policy.workspace_id AND request_id=NEW.id AND kind='USAGE';
    INSERT INTO pto_ledger(workspace_id,employee_id,policy_id,policy_code,kind,minutes,effective_date,request_id,actor_employee_id)
      VALUES(policy.workspace_id,NEW.employee_id,prior.policy_id,prior.policy_code,'REVERSAL',-prior.minutes,local_day,NEW.id,NEW.cancelled_by);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION workforce_pto_leave_transition() FROM PUBLIC;

COMMIT;
