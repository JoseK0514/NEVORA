BEGIN;

-- The live schedule's status is insufficient to admit a new assignment.
-- Mark established pre-revision assignments once during upgrade. New writes
-- retain the default false and enter timecards through an individual captured
-- assignment. Held changes to legacy assignments must not expose live terms.
ALTER TABLE public.shifts ADD COLUMN legacy_is_published boolean NOT NULL DEFAULT false;
UPDATE public.shifts sh SET legacy_is_published=true
FROM public.schedules s
WHERE s.id=sh.schedule_id AND s.status='PUBLISHED'
  AND NOT EXISTS (SELECT 1 FROM public.schedule_publication_revisions r WHERE r.week_start=s.week_start)
  AND NOT EXISTS (SELECT 1 FROM public.schedule_pending_edits e
    WHERE e.shift_id=sh.id AND e.week_start=s.week_start AND e.published_at IS NULL);

-- Keep each application on its original opening. When several postings for
-- the same shift are reduced into one, route pending applications to the
-- surviving pool while preserving their original identity and status.
ALTER TABLE public.schedule_plan_requests ADD COLUMN allocation_opening_id uuid;
ALTER TABLE public.schedule_plan_requests ADD CONSTRAINT schedule_plan_requests_allocation_fkey
 FOREIGN KEY(workspace_id,allocation_opening_id) REFERENCES public.schedule_plan_openings(workspace_id,id);
CREATE INDEX schedule_plan_requests_pending_pool ON public.schedule_plan_requests
 (workspace_id,COALESCE(allocation_opening_id,opening_id),employee_id) WHERE state='PENDING';

DO $grant$
DECLARE app_role name;
BEGIN
  FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
    EXECUTE format('GRANT UPDATE (allocation_opening_id) ON public.schedule_plan_requests TO %I',app_role);
  END LOOP;
END $grant$;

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
    SELECT r.week_start
    FROM schedule_publication_revision_shifts sh JOIN schedule_publication_revisions r ON r.id=sh.revision_id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    UNION
    SELECT s.week_start
    FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
      AND sh.legacy_is_published
  ), latest AS (
    SELECT DISTINCT ON (r.week_start) r.id,r.week_start
    FROM schedule_publication_revisions r
    JOIN candidate_weeks w ON w.week_start=r.week_start
    ORDER BY r.week_start,r.revision_number DESC
  ), published AS (
    SELECT sh.id,sh.location_id,sh.date,sh.start_time,sh.end_time,sh.is_callout_approved,
      sh.source_shift_id,sh.schedule_id,sh.position_id,sh.is_designated_lead
    FROM latest r JOIN schedule_publication_revision_shifts sh ON sh.revision_id=r.id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    UNION ALL
    -- Only individually marked legacy assignments can enter this fallback.
    -- Once a week has a revision, the latest snapshot takes precedence.
    SELECT 'legacy:'||sh.id,s.location_id,sh.date,sh.start_time,sh.end_time,false,
      sh.id,sh.schedule_id,sh.position_id,sh.is_designated_lead
    FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
      AND sh.legacy_is_published
      AND NOT EXISTS (SELECT 1 FROM latest r WHERE r.week_start=s.week_start)
      AND NOT EXISTS (SELECT 1 FROM schedule_pending_edits e
        WHERE e.shift_id=sh.id AND e.week_start=s.week_start AND e.published_at IS NULL)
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
