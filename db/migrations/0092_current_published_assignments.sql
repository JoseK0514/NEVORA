BEGIN;

-- A revision (including an empty one) is authoritative for its whole week.
-- Before the first revision, the first held edit holds the employee-visible
-- terms. A first CREATE/COPY has no published terms and must stay private.
CREATE FUNCTION nevora_current_published_assignments(p_workspace text,p_first_week date,p_last_week date)
RETURNS TABLE(id text,revision_id text,revision_number integer,week_start date,source_shift_id text,
  schedule_id text,location_id text,employee_id text,date date,start_time time,end_time time,
  position_id text,position_name text,is_designated_lead boolean,is_callout_approved boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  WITH latest AS MATERIALIZED (
    SELECT DISTINCT ON (r.week_start) r.id,r.week_start,r.revision_number
    FROM schedule_publication_revisions r
    WHERE r.week_start BETWEEN p_first_week AND p_last_week
    ORDER BY r.week_start,r.revision_number DESC
  ), first_edit AS MATERIALIZED (
    SELECT DISTINCT ON (e.week_start,e.shift_id) e.week_start,e.shift_id,e.before_snapshot AS prior
    FROM schedule_pending_edits e
    WHERE e.workspace_id=p_workspace AND e.week_start BETWEEN p_first_week AND p_last_week
      AND e.shift_id IS NOT NULL AND e.published_revision_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM latest r WHERE r.week_start=e.week_start)
    ORDER BY e.week_start,e.shift_id,e.created_at,e.id
  )
  SELECT sh.id,r.id,r.revision_number,r.week_start,sh.source_shift_id,sh.schedule_id,
    sh.location_id,sh.employee_id,sh.date,sh.start_time,sh.end_time,sh.position_id,
    sh.position_name,sh.is_designated_lead,sh.is_callout_approved
  FROM latest r JOIN schedule_publication_revision_shifts sh ON sh.revision_id=r.id
  JOIN locations l ON l.id=sh.location_id AND l.workspace_id=p_workspace
  UNION ALL
  SELECT 'legacy:'||sh.id,NULL,NULL,s.week_start,sh.id,s.id,s.location_id,
    sh.employee_id,sh.date,sh.start_time,sh.end_time,sh.position_id,p.name,sh.is_designated_lead,false
  FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
  JOIN locations l ON l.id=s.location_id AND l.workspace_id=p_workspace
  LEFT JOIN positions p ON p.id=sh.position_id AND p.workspace_id=p_workspace
  WHERE sh.legacy_is_published AND NOT sh.requires_owner_confirmation AND s.week_start BETWEEN p_first_week AND p_last_week
    AND NOT EXISTS (SELECT 1 FROM latest r WHERE r.week_start=s.week_start)
    AND NOT EXISTS (SELECT 1 FROM first_edit e WHERE e.week_start=s.week_start AND e.shift_id=sh.id)
  UNION ALL
  SELECT 'legacy:'||e.shift_id,NULL,NULL,e.week_start,e.shift_id,sh."scheduleId",sh."locationId",
    sh."employeeId",sh.date,sh."startTime",sh."endTime",sh."positionId",p.name,
    sh."isDesignatedLead",sh."isCalloutApproved"
  FROM first_edit e
  CROSS JOIN LATERAL jsonb_to_record(e.prior) sh("sourceShiftId" text,"scheduleId" text,"locationId" text,
    "employeeId" text,date date,"startTime" time,"endTime" time,"positionId" text,
    "isDesignatedLead" boolean,"isCalloutApproved" boolean)
  JOIN locations l ON l.id=sh."locationId" AND l.workspace_id=p_workspace
  LEFT JOIN positions p ON p.id=sh."positionId" AND p.workspace_id=p_workspace
  WHERE e.prior IS NOT NULL AND sh."sourceShiftId"=e.shift_id
    AND sh.date BETWEEN e.week_start AND e.week_start+6
    AND sh."scheduleId" IS NOT NULL AND sh."employeeId" IS NOT NULL
    AND sh."startTime" IS NOT NULL AND sh."endTime" IS NOT NULL
    AND sh."isDesignatedLead" IS NOT NULL AND sh."isCalloutApproved" IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION nevora_shift_absence_target(p_workspace text,p_employee text,p_assignment text,p_location text)
RETURNS TABLE(shift_key text,day date,start_at timestamptz,end_at timestamptz,time_zone text,source_shift_id text)
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  WITH candidate_weeks AS (
    SELECT r.week_start FROM schedule_publication_revision_shifts sh
    JOIN schedule_publication_revisions r ON r.id=sh.revision_id WHERE sh.id=p_assignment
    UNION
    SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
    WHERE left(p_assignment,7)='legacy:' AND sh.id=substr(p_assignment,8)
    UNION
    SELECT e.week_start FROM schedule_pending_edits e
    WHERE left(p_assignment,7)='legacy:' AND e.shift_id=substr(p_assignment,8) AND e.workspace_id=p_workspace
  )
  SELECT nevora_shift_absence_key(p_assignment,p.source_shift_id,p.schedule_id,p_employee,p.date,p.start_time,p.end_time,
      p.position_id,p.is_designated_lead),p.date,
    civil.starts AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.starts),
    civil.ends AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.ends),
    workspace_zone_for_local_time(p_workspace,civil.starts),p.source_shift_id
  FROM candidate_weeks w CROSS JOIN LATERAL nevora_current_published_assignments(p_workspace,w.week_start,w.week_start) p
  CROSS JOIN LATERAL (SELECT p.date+p.start_time AS starts,
    p.date+p.end_time+CASE WHEN p.end_time<p.start_time THEN interval '1 day' ELSE interval '0' END AS ends) civil
  WHERE p.id=p_assignment AND p.employee_id=p_employee AND p.location_id=p_location
$$;

CREATE OR REPLACE FUNCTION nevora_timecard_source(p_workspace text,p_employee text,p_start date,p_end date)
RETURNS jsonb LANGUAGE plpgsql AS $$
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
        'locationName',COALESCE(NULLIF(trim(l.short_name),''),trim(l.name)),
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

COMMIT;
