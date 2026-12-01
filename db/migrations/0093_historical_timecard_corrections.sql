BEGIN;

-- This interactive read runs once per employee. The planner's estimate for the
-- nested attendance query can trigger LLVM compilation even for a small week.
CREATE OR REPLACE FUNCTION nevora_timecard_source(p_workspace text,p_employee text,p_start date,p_end date)
RETURNS jsonb LANGUAGE plpgsql SET jit = off AS $$
DECLARE conflicting_day text; conflict_start date; conflict_end date; zone text; closing_zone text; boundaries jsonb; reviewed jsonb; first_at timestamptz; after_at timestamptz; entry_data jsonb; correction_data jsonb; pending integer; employee_name text; shift_outcomes jsonb; resolved_shift_outcomes jsonb;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>30 THEN RAISE EXCEPTION 'nevora_timecard_INVALID'; END IF;
  SELECT trim(e.first_name||' '||e.last_name) INTO employee_name FROM employees e JOIN locations l ON l.id=e.primary_location_id
    JOIN workspaces w ON w.id=l.workspace_id AND w.active WHERE e.id=p_employee AND w.id=p_workspace;
  IF employee_name IS NULL THEN RAISE EXCEPTION 'nevora_timecard_AUTH_REQUIRED'; END IF;
  SELECT c.snapshot INTO reviewed FROM nevora_timecard_latest c WHERE
    c.workspace_id=p_workspace AND c.employee_id=p_employee AND c.start_date=p_start AND c.end_date=p_end;
  IF reviewed->>'timeZone' IS NOT NULL THEN
    zone=reviewed->>'timeZone'; closing_zone=COALESCE(reviewed->>'periodEndTimeZone',zone);
    boundaries=reviewed->'periodBoundaries';
  ELSE
    WITH days AS MATERIALIZED (
      SELECT p_start+n AS day,workspace_timecard_day_boundary(p_workspace,p_start+n) AS boundary
      FROM generate_series(0,p_end-p_start+1) n
    )
    SELECT jsonb_agg(boundary ORDER BY day) INTO boundaries FROM days;
    SELECT b->>'date' INTO conflicting_day FROM jsonb_array_elements(boundaries) b
      WHERE b->>'reconciliationRequired'='true' ORDER BY b->>'date' LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'nevora_timecard_CALENDAR_DATE_RECONCILIATION_REQUIRED:%',conflicting_day; END IF;
    zone=boundaries->0->>'timeZone';closing_zone=boundaries->-1->>'timeZone';
    -- A previously reviewed neighbor is immutable. A calendar conflict must be
    -- reconciled through its existing review rather than counting overlapping time.
    SELECT c.start_date,c.end_date INTO conflict_start,conflict_end FROM nevora_timecard_latest c
      CROSS JOIN LATERAL (VALUES
        (c.start_date,COALESCE(c.snapshot->'periodBoundaries'->0->>'at',
          (c.start_date::timestamp AT TIME ZONE (c.snapshot->>'timeZone'))::text)),
        (c.end_date+1,COALESCE(c.snapshot->'periodBoundaries'->-1->>'at',
          ((c.end_date+1)::timestamp AT TIME ZONE COALESCE(c.snapshot->>'periodEndTimeZone',c.snapshot->>'timeZone'))::text))
      ) pinned(day,at)
      JOIN jsonb_array_elements(boundaries) b ON (b->>'date')::date=pinned.day
      WHERE c.workspace_id=p_workspace AND c.employee_id=p_employee
        AND pinned.at::timestamptz<>(b->>'at')::timestamptz
      ORDER BY c.start_date,c.end_date LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'nevora_timecard_CALENDAR_RECONCILIATION_REQUIRED:%:%',conflict_start,conflict_end; END IF;
    -- Preserve ordinary single-zone source hashes and their older wire format.
    IF zone=closing_zone AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(boundaries) b
      WHERE b->>'timeZone'<>zone OR b ? 'transition') THEN boundaries=NULL; END IF;
  END IF;
  IF zone IS NULL OR closing_zone IS NULL THEN RAISE EXCEPTION 'nevora_timecard_INVALID'; END IF;
  first_at=COALESCE((boundaries->0->>'at')::timestamptz,p_start::timestamp AT TIME ZONE zone);
  after_at=COALESCE((boundaries->-1->>'at')::timestamptz,(p_end+1)::timestamp AT TIME ZONE closing_zone);
  IF (SELECT count(*) FROM nevora_effective_time_entries v JOIN locations l ON l.id=v.location_id
      WHERE v.employee_id=p_employee AND l.workspace_id=p_workspace AND v.start_at<after_at AND (v.end_at IS NULL OR v.end_at>first_at))>10000 THEN
    RAISE EXCEPTION 'nevora_timecard_SOURCE_LIMIT';
  END IF;
  SELECT COALESCE(jsonb_agg(value ORDER BY start_at,id),'[]'::jsonb) INTO entry_data FROM (
    SELECT v.start_at,COALESCE(v.time_entry_id,v.adjustment_id::text) AS id,
      jsonb_build_object('id',COALESCE(v.time_entry_id,v.adjustment_id::text),'locationId',v.location_id,
        -- A reviewed label belongs to that historical location identity. Reuse it
        -- without changing the legacy JSON/hash shape; all work fields stay live.
        'locationName',COALESCE((SELECT old->>'locationName' FROM jsonb_array_elements(reviewed->'entries') old
          WHERE old->>'locationId'=v.location_id ORDER BY (old->>'id'=COALESCE(v.time_entry_id,v.adjustment_id::text)) DESC,old->>'id' LIMIT 1),
          NULLIF(trim(l.short_name),''),trim(l.name)),
        'positionId',t.schedule_context->'match'->>'positionId','positionName',t.schedule_context->'match'->>'positionName',
        'sourceKind',v.source_kind,'adjustmentId',v.adjustment_id,'recordedVersion',v.recorded_version,
        'startAt',v.start_at::text,'endAt',v.end_at::text,'rawStartAt',t.clock_in_at::text,'rawEndAt',t.clock_out_at::text,
        'breaks',COALESCE(b.items,'[]'::jsonb)) AS value
    FROM nevora_effective_time_entries v JOIN locations l ON l.id=v.location_id
    LEFT JOIN time_entries t ON t.id=v.time_entry_id
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',eb.break_entry_id,'startAt',eb.start_at::text,'endAt',eb.end_at::text,
        'rawStartAt',rb.break_start_at::text,'rawEndAt',rb.break_end_at::text,'adjustmentId',eb.adjustment_id,
        'name',COALESCE(NULLIF(eb.break_type_snapshot->>'name',''),'Recorded break')) ORDER BY eb.start_at,eb.break_entry_id) AS items
      FROM nevora_effective_break_entries eb JOIN break_entries rb ON rb.id=eb.break_entry_id
      WHERE eb.time_entry_id=v.time_entry_id AND eb.employee_id=p_employee
    ) b ON true
    WHERE v.employee_id=p_employee AND l.workspace_id=p_workspace AND v.start_at<after_at AND (v.end_at IS NULL OR v.end_at>first_at)
  ) entries;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(entry_data) e WHERE jsonb_array_length(e->'breaks')>1000) THEN RAISE EXCEPTION 'nevora_timecard_SOURCE_LIMIT'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,
      'status',CASE e.event_kind WHEN 'APPROVED' THEN 'APPROVED' WHEN 'REJECTED' THEN 'REJECTED' ELSE 'PENDING' END,
      'reason',r.reason,'revision',e.revision,'startAt',r.proposal->>'startAt','endAt',r.proposal->>'endAt') ORDER BY r.created_at,r.id),'[]'::jsonb),
      count(*) FILTER(WHERE e.event_kind='REQUESTED')::integer INTO correction_data,pending
    FROM time_correction_requests r
    JOIN LATERAL(SELECT event_kind,revision FROM time_correction_events WHERE request_id=r.id ORDER BY revision DESC LIMIT 1) e ON true
    LEFT JOIN time_entries t ON t.id=r.time_entry_id
    WHERE r.workspace_id=p_workspace AND r.employee_id=p_employee AND (
      ((r.proposal->>'startAt')::timestamptz<after_at AND (r.proposal->>'endAt')::timestamptz>first_at)
      OR (t.clock_in_at<after_at AND (t.clock_out_at IS NULL OR t.clock_out_at>first_at))
      OR EXISTS(SELECT 1 FROM time_correction_adjustments a WHERE a.id=r.base_adjustment_id AND a.effective_start_at<after_at AND a.effective_end_at>first_at));
  IF jsonb_array_length(correction_data)>10000 THEN RAISE EXCEPTION 'nevora_timecard_SOURCE_LIMIT'; END IF;
  -- Choose the authoritative week revision before filtering assignments. Include
  -- a prior-day start when an overnight assignment crosses into this period.
  WITH candidate_weeks AS (
    SELECT date_trunc('week',day)::date AS week_start
    FROM generate_series((p_start-1)::timestamp,p_end::timestamp,interval '1 day') day
    UNION
    -- Older storage can place an assignment in a different owning week.
    -- Its latest revision, even when empty, still owns that assignment.
    SELECT r.week_start FROM schedule_publication_revision_shifts sh
    JOIN schedule_publication_revisions r ON r.id=sh.revision_id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    UNION
    SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
    WHERE sh.legacy_is_published AND sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
  ), published AS (
    SELECT sh.* FROM candidate_weeks w
    CROSS JOIN LATERAL nevora_current_published_assignments(p_workspace,w.week_start,w.week_start) sh
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
  ), assignments AS (
    SELECT sh.*,
      civil.starts AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.starts) AS start_at,
      civil.ends AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.ends) AS end_at
    FROM published sh
    JOIN locations l ON l.id=sh.location_id AND l.workspace_id=p_workspace
    CROSS JOIN LATERAL (SELECT sh.date+sh.start_time AS starts,
      sh.date+sh.end_time+CASE WHEN sh.end_time<sh.start_time THEN interval '1 day' ELSE interval '0' END AS ends) civil
  ), classified AS (
    SELECT a.*,
      EXISTS (
        SELECT 1 FROM nevora_effective_time_entries v
        WHERE v.employee_id=p_employee AND v.location_id=a.location_id
          AND v.end_at IS NOT NULL AND v.start_at<v.end_at
          AND v.start_at<a.end_at AND v.end_at>a.start_at
      ) AS has_work
    FROM assignments a
    WHERE a.start_at<after_at AND a.end_at>first_at
      -- A closed period can still overlap an ongoing overnight assignment.
      AND (a.end_at<=statement_timestamp() OR after_at<=statement_timestamp())
  ), outcomes AS (
    SELECT a.*, e.operation_id,e.no_notice,e.action,
      a.has_work OR (e.action='CONVERT' AND leave.kind IS NULL) AS attendance_conflict,
      leave.kind AS leave_kind
    FROM classified a
    LEFT JOIN LATERAL (
      SELECT t.operation_id,t.no_notice,t.action,t.leave_id
      FROM nevora_shift_absence_projection t
      WHERE t.workspace_id=p_workspace AND t.employee_id=p_employee
        AND t.location_id=a.location_id AND t.shift_date=a.date
        AND t.starts_at=a.start_at AND t.ends_at=a.end_at
        AND (t.assignment_id=a.id OR t.shift_key=nevora_shift_absence_key(a.id,a.source_shift_id,a.schedule_id,
          p_employee,a.date,a.start_time,a.end_time,a.position_id,a.is_designated_lead))
      ORDER BY t.sequence DESC LIMIT 1
    ) e ON e.action<>'UNDO'
    LEFT JOIN LATERAL (
      SELECT l.kind FROM nevora_shift_absence_leave(p_workspace,p_employee,a.start_at,a.end_at) l WHERE l.id=e.leave_id
    ) leave ON e.action='CONVERT'
    WHERE NOT a.has_work OR e.operation_id IS NOT NULL AND NOT a.is_callout_approved
    ORDER BY a.date,a.start_at,a.id
    LIMIT 10001
  ), encoded AS (
    SELECT a.date,a.start_at,a.id,jsonb_build_object('assignmentId',a.id,'locationId',a.location_id,'date',a.date::text,
      'status',CASE
        WHEN a.is_callout_approved THEN 'APPROVED_CALLOUT'
        WHEN a.operation_id IS NULL OR a.attendance_conflict THEN 'UNRESOLVED'
        WHEN a.action='CONVERT' THEN 'APPROVED_LEAVE'
        ELSE 'DID_NOT_WORK' END)
      || CASE WHEN NOT a.is_callout_approved AND (a.operation_id IS NULL OR a.attendance_conflict)
        THEN jsonb_build_object('scheduled',jsonb_build_object('startAt',a.start_at::text,'endAt',a.end_at::text,
          'timeZone',workspace_zone_for_local_time(p_workspace,a.date+a.start_time))) ELSE '{}'::jsonb END
      || CASE WHEN a.operation_id IS NOT NULL AND NOT a.is_callout_approved
        THEN jsonb_build_object('attendance',jsonb_build_object('operationId',a.operation_id,
          'startAt',a.start_at::text,'endAt',a.end_at::text,'noNotice',COALESCE(a.no_notice,false),
          'conflict',CASE WHEN a.has_work THEN 'WORKED' WHEN a.attendance_conflict THEN 'LEAVE_CHANGED' END,
          'leaveType',a.leave_kind)) ELSE '{}'::jsonb END AS value
    FROM outcomes a
  )
  -- Prior builds understand unresolved shifts and callouts. Resolved
  -- attendance lives beside that enum so rollback can read frozen revisions.
  SELECT COALESCE(jsonb_agg(value ORDER BY date,start_at,id)
           FILTER(WHERE value->>'status' IN ('UNRESOLVED','APPROVED_CALLOUT')),'[]'::jsonb),
         COALESCE(jsonb_agg(value ORDER BY date,start_at,id)
           FILTER(WHERE value->>'status' IN ('DID_NOT_WORK','APPROVED_LEAVE')),'[]'::jsonb)
    INTO shift_outcomes,resolved_shift_outcomes FROM encoded;
  IF jsonb_array_length(shift_outcomes)+jsonb_array_length(resolved_shift_outcomes)>10000 THEN RAISE EXCEPTION 'nevora_timecard_SOURCE_LIMIT'; END IF;

  RETURN jsonb_build_object('employeeId',p_employee,'employeeName',employee_name,'timeZone',zone,
    'startDate',p_start::text,'endDate',p_end::text,'pendingCorrections',pending,'entries',entry_data,'corrections',correction_data)
    || CASE WHEN closing_zone<>zone THEN jsonb_build_object('periodEndTimeZone',closing_zone) ELSE '{}'::jsonb END
    || CASE WHEN boundaries IS NOT NULL THEN jsonb_build_object('periodBoundaries',boundaries) ELSE '{}'::jsonb END
    || CASE WHEN shift_outcomes='[]'::jsonb THEN '{}'::jsonb
            ELSE jsonb_build_object('shiftOutcomes',shift_outcomes) END
    || CASE WHEN resolved_shift_outcomes='[]'::jsonb THEN '{}'::jsonb
            ELSE jsonb_build_object('resolvedShiftOutcomes',resolved_shift_outcomes) END;
END;
$$;


-- Resolve a saved assignment binding after an unchanged republication. The
-- episode/terms key and exact interval must still match; IDs alone never grant access.
CREATE FUNCTION nevora_time_correction_assignment(p_workspace text,p_employee text,p_snapshot jsonb)
RETURNS TABLE(assignment_id text,start_at timestamptz,end_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 WITH weeks AS (
   SELECT r.week_start FROM schedule_publication_revision_shifts sh JOIN schedule_publication_revisions r ON r.id=sh.revision_id
   WHERE sh.id=p_snapshot->>'assignmentId'
   UNION SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
   WHERE left(p_snapshot->>'assignmentId',7)='legacy:' AND sh.id=substr(p_snapshot->>'assignmentId',8)
   UNION SELECT e.week_start FROM schedule_pending_edits e
   WHERE left(p_snapshot->>'assignmentId',7)='legacy:' AND e.shift_id=substr(p_snapshot->>'assignmentId',8)
 )
 SELECT p.id,t.start_at,t.end_at FROM weeks w
 CROSS JOIN LATERAL nevora_current_published_assignments(p_workspace,w.week_start,w.week_start) p
 CROSS JOIN LATERAL nevora_shift_absence_target(p_workspace,p_employee,p.id,p.location_id) t
 WHERE p.employee_id=p_employee AND p.location_id=p_snapshot->>'locationId'
   AND p.source_shift_id=p_snapshot->>'sourceShiftId'
   AND t.shift_key=p_snapshot->>'assignmentKey'
   AND t.start_at=(p_snapshot->>'scheduledStartAt')::timestamptz
   AND t.end_at=(p_snapshot->>'scheduledEndAt')::timestamptz
$$;

-- This entry point is intentionally separate from generic missing-time writes.
-- Only a currently published, completed assignment can authorize retired-site work.
CREATE FUNCTION nevora_submit_assigned_time_correction(
  p_request uuid,p_workspace text,p_employee text,p_actor text,p_location text,p_assignment text,
  p_proposed_start timestamptz,p_proposed_end timestamptz,p_reason text,p_request_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE existing time_correction_requests%ROWTYPE; target record; source_rev integer; result_data jsonb; week date;
BEGIN
  IF p_request IS NULL OR p_request_hash IS NULL OR p_request_hash !~ '^[a-f0-9]{64}$'
    OR p_assignment IS NULL OR char_length(p_assignment) NOT BETWEEN 1 AND 300
    OR p_proposed_start IS NULL OR p_proposed_end IS NULL OR p_proposed_start>=p_proposed_end
    OR p_proposed_end>clock_timestamp() OR p_reason IS NULL OR p_reason<>btrim(p_reason)
    OR char_length(p_reason) NOT BETWEEN 1 AND 500 OR p_reason ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'nevora_correction_INVALID';
  END IF;
  -- Same order as publication and the application entry point: week, then employee.
  FOR week IN
    SELECT r.week_start FROM schedule_publication_revision_shifts sh JOIN schedule_publication_revisions r ON r.id=sh.revision_id WHERE sh.id=p_assignment
    UNION SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id WHERE left(p_assignment,7)='legacy:' AND sh.id=substr(p_assignment,8)
    UNION SELECT e.week_start FROM schedule_pending_edits e WHERE left(p_assignment,7)='legacy:' AND e.shift_id=substr(p_assignment,8)
    ORDER BY 1
  LOOP PERFORM pg_advisory_xact_lock_shared(hashtextextended('schedule-week:'||week::text,0)); END LOOP;
  PERFORM id FROM employees WHERE id=ANY(ARRAY[p_actor,p_employee]) ORDER BY id FOR UPDATE;
  IF p_actor IS NULL OR p_employee IS NULL OR p_actor=p_employee OR NOT EXISTS (
    SELECT 1 FROM employees a JOIN locations l ON l.id=a.primary_location_id JOIN workspaces w ON w.id=l.workspace_id
    WHERE a.id=p_actor AND a.active AND a.role IN ('OWNER','MANAGER') AND w.id=p_workspace AND w.singleton AND w.active
  ) OR NOT EXISTS (SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE e.id=p_employee AND l.workspace_id=p_workspace)
    THEN RAISE EXCEPTION 'nevora_correction_AUTH_REQUIRED'; END IF;
  SELECT * INTO existing FROM time_correction_requests WHERE id=p_request;
  IF FOUND THEN
    IF existing.workspace_id IS DISTINCT FROM p_workspace OR existing.employee_id<>p_employee
      OR existing.requested_by_employee_id<>p_actor OR existing.request_hash IS DISTINCT FROM p_request_hash
      OR existing.source_snapshot->>'assignmentId' IS DISTINCT FROM p_assignment THEN
      RAISE EXCEPTION 'nevora_correction_COMMAND_REUSED';
    END IF;
    SELECT result INTO result_data FROM time_correction_events WHERE id=p_request;
    IF result_data IS NULL THEN RAISE EXCEPTION 'nevora_correction_INTEGRITY'; END IF;
    RETURN result_data;
  END IF;
  PERFORM id FROM locations WHERE id=p_location AND workspace_id=p_workspace FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nevora_correction_AUTH_REQUIRED'; END IF;
  SELECT t.* INTO target FROM nevora_shift_absence_target(p_workspace,p_employee,p_assignment,p_location) t;
  IF NOT FOUND OR target.end_at>clock_timestamp()
    OR p_proposed_start>=target.end_at OR p_proposed_end<=target.start_at THEN
    RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(nevora_timecard_source(p_workspace,p_employee,target.day,target.day)->'shiftOutcomes') outcome
    WHERE outcome->>'assignmentId'=p_assignment AND outcome->>'status'='UNRESOLVED') THEN
    RAISE EXCEPTION 'nevora_correction_STALE_SOURCE';
  END IF;
  -- An active site still requires ordinary current eligibility.
  IF EXISTS(SELECT 1 FROM locations WHERE id=p_location AND active) AND NOT EXISTS(
    SELECT 1 FROM employee_location_eligibility WHERE employee_id=p_employee AND location_id=p_location
  ) THEN RAISE EXCEPTION 'nevora_correction_AUTH_REQUIRED'; END IF;
  INSERT INTO clocker_employee_clock_state(employee_id) VALUES(p_employee) ON CONFLICT DO NOTHING;
  SELECT revision INTO source_rev FROM clocker_employee_clock_state WHERE employee_id=p_employee FOR UPDATE;
  IF source_rev IS NULL THEN RAISE EXCEPTION 'nevora_correction_INTEGRITY'; END IF;
  IF EXISTS(SELECT 1 FROM nevora_effective_time_entries v WHERE v.employee_id=p_employee AND v.location_id=p_location
    AND v.start_at<target.end_at AND COALESCE(v.end_at,'infinity'::timestamptz)>target.start_at)
    THEN RAISE EXCEPTION 'nevora_correction_STALE_SOURCE'; END IF;
  IF EXISTS(SELECT 1 FROM nevora_pending_time_corrections pending WHERE pending.employee_id=p_employee AND pending.kind='MISSING_ENTRY'
    AND ((pending.proposal->>'startAt')::timestamptz<p_proposed_end AND p_proposed_start<(pending.proposal->>'endAt')::timestamptz
      OR pending.location_id=p_location AND (pending.source_snapshot->>'assignmentId'=p_assignment
        OR pending.source_snapshot->>'assignmentKey'=target.shift_key AND pending.source_snapshot->>'sourceShiftId'=target.source_shift_id
        OR pending.source_snapshot->>'assignmentId' IS NULL AND (pending.proposal->>'startAt')::timestamptz<target.end_at
          AND (pending.proposal->>'endAt')::timestamptz>target.start_at)))
    THEN RAISE EXCEPTION 'nevora_correction_PENDING_EXISTS'; END IF;
  INSERT INTO time_correction_requests(id,workspace_id,employee_id,requested_by_employee_id,kind,location_id,
    source_revision,source_snapshot,proposal,reason,request_hash)
  VALUES(p_request,p_workspace,p_employee,p_actor,'MISSING_ENTRY',p_location,source_rev,
    jsonb_build_object('recorded',false,'locationId',p_location,'assignmentId',p_assignment,
      'assignmentKey',target.shift_key,'sourceShiftId',target.source_shift_id,
      'scheduledStartAt',target.start_at,'scheduledEndAt',target.end_at),
    jsonb_build_object('startAt',p_proposed_start,'endAt',p_proposed_end),p_reason,p_request_hash);
  result_data=jsonb_build_object('status','pending','operationId',p_request,'requestId',p_request,'revision',1);
  INSERT INTO time_correction_events(id,request_id,revision,event_kind,actor_employee_id,operation_hash,result)
    VALUES(p_request,p_request,1,'REQUESTED',p_actor,p_request_hash,result_data);
  RETURN result_data;
END;
$$;
REVOKE ALL ON FUNCTION nevora_submit_assigned_time_correction(uuid,text,text,text,text,text,timestamptz,timestamptz,text,text) FROM PUBLIC;
DO $grants$
DECLARE app_role text;
BEGIN
 FOR app_role IN SELECT login_role FROM onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION nevora_submit_assigned_time_correction(uuid,text,text,text,text,text,timestamptz,timestamptz,text,text) TO %I',app_role);
 END LOOP;
END;
$grants$;

COMMIT;
