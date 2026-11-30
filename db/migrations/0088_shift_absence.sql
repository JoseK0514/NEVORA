BEGIN;

CREATE TABLE shift_absence_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  operation_id uuid PRIMARY KEY,
  command_hash text NOT NULL,
  workspace_id text NOT NULL REFERENCES workspaces(id),
  employee_id text NOT NULL REFERENCES employees(id),
  assignment_id text NOT NULL,
  shift_key text NOT NULL,
  location_id text NOT NULL REFERENCES locations(id),
  shift_date date NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  action text NOT NULL CHECK (action IN ('RECORD','UNDO','CONVERT')),
  notice text CHECK (notice IN ('NONE','RECEIVED','UNKNOWN')),
  notice_at timestamptz CHECK (notice_at IS NULL OR notice = 'RECEIVED'),
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 500),
  leave_id text REFERENCES time_off_requests(id),
  actor_id text NOT NULL REFERENCES employees(id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((action = 'RECORD') = (notice IS NOT NULL AND reason IS NOT NULL)),
  CHECK ((action = 'CONVERT') = (leave_id IS NOT NULL))
);

CREATE INDEX shift_absence_events_assignment
  ON shift_absence_events(workspace_id, employee_id, assignment_id, sequence DESC);
CREATE INDEX shift_absence_events_shift
  ON shift_absence_events(workspace_id, employee_id, shift_key, sequence DESC);

CREATE TRIGGER shift_absence_events_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON shift_absence_events
  FOR EACH STATEMENT EXECUTE FUNCTION workforce_history_immutable();

-- The published row is the authority. An unchanged republish can follow a
-- stable live shift episode only when its material terms match the publication.
CREATE FUNCTION nevora_shift_absence_key(p_id text,p_shift text,p_schedule text,p_employee text,
  p_date date,p_start time,p_end time,p_position text,p_lead boolean)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT COALESCE((
    SELECT jsonb_build_array(s.id,s.assignment_episode_id,s.terms_revision)::text
    FROM shifts s
    WHERE s.id=p_shift AND s.assignment_episode_id IS NOT NULL
      AND (s.schedule_id,s.employee_id,s.date,s.start_time,s.end_time,s.position_id,s.is_designated_lead)
        IS NOT DISTINCT FROM (p_schedule,p_employee,p_date,p_start,p_end,p_position,p_lead)
  ),jsonb_build_array(p_id)::text)
$$;

-- Shared safe projection. Notes, notice and actor identity stay in the audit.
-- Undo stays in the sequence so a new publication cannot resurrect an event.
CREATE VIEW nevora_shift_absence_projection AS
SELECT sequence,operation_id,workspace_id,employee_id,assignment_id,shift_key,
       location_id,shift_date,starts_at,ends_at,action,leave_id,COALESCE(notice='NONE',false) AS no_notice
FROM shift_absence_events;

CREATE FUNCTION nevora_shift_absence_target(p_workspace text,p_employee text,p_assignment text,p_location text)
RETURNS TABLE(shift_key text, day date, start_at timestamptz, end_at timestamptz, time_zone text, source_shift_id text)
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  WITH published AS (
    SELECT p.source_shift_id,p.schedule_id,p.date,p.start_time,p.end_time,p.position_id,p.is_designated_lead
    FROM schedule_publication_revision_shifts p
    JOIN schedule_publication_revisions r ON r.id=p.revision_id
    JOIN locations l ON l.id=p.location_id AND l.workspace_id=p_workspace
    WHERE p.id=p_assignment AND p.employee_id=p_employee AND p.location_id=p_location
      AND r.id=(SELECT latest.id FROM schedule_publication_revisions latest
                WHERE latest.week_start=r.week_start ORDER BY latest.revision_number DESC LIMIT 1)
    UNION ALL
    SELECT s.id,s.schedule_id,s.date,s.start_time,s.end_time,s.position_id,s.is_designated_lead
    FROM shifts s
    JOIN schedules sc ON sc.id=s.schedule_id AND sc.status='PUBLISHED'
    JOIN locations l ON l.id=sc.location_id AND l.workspace_id=p_workspace
    WHERE 'legacy:'||s.id=p_assignment AND s.employee_id=p_employee AND sc.location_id=p_location
      AND NOT EXISTS (SELECT 1 FROM schedule_publication_revisions r WHERE r.week_start=sc.week_start)
  )
  SELECT nevora_shift_absence_key(p_assignment,p.source_shift_id,p.schedule_id,p_employee,p.date,p.start_time,p.end_time,
           p.position_id,p.is_designated_lead),p.date,
         civil.starts AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.starts),
         civil.ends AT TIME ZONE workspace_zone_for_local_time(p_workspace,civil.ends),
         workspace_zone_for_local_time(p_workspace,civil.starts),p.source_shift_id
  FROM published p
  CROSS JOIN LATERAL (SELECT p.date+p.start_time AS starts,
    p.date+p.end_time+CASE WHEN p.end_time<p.start_time THEN interval '1 day' ELSE interval '0' END AS ends) civil
$$;

-- Conversion references leave that has already passed the normal approval and
-- balance checks. Linking it never creates a second PTO ledger debit.
CREATE FUNCTION nevora_shift_absence_leave(p_workspace text,p_employee text,p_start timestamptz,p_end timestamptz)
RETURNS TABLE(id text, kind text) LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT r.id,p.code
  FROM time_off_requests r
  JOIN pto_policy_revisions p ON p.id=r.pto_policy_id AND p.workspace_id=p_workspace
  WHERE r.employee_id=p_employee AND r.status='APPROVED' AND p.code IN ('SICK','VACATION')
    AND CASE WHEN r.start_time IS NULL THEN workspace_timecard_day_boundary(p_workspace,r.start_date)->>'at'
        ELSE ((r.start_date+r.start_time) AT TIME ZONE workspace_zone_for_local_time(p_workspace,r.start_date+r.start_time))::text END::timestamptz<=p_start
    AND CASE WHEN r.end_time IS NULL THEN workspace_timecard_day_boundary(p_workspace,r.end_date+1)->>'at'
        ELSE ((r.end_date+r.end_time) AT TIME ZONE workspace_zone_for_local_time(p_workspace,r.end_date+r.end_time))::text END::timestamptz>=p_end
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
    SELECT r.week_start
    FROM schedule_publication_revision_shifts sh JOIN schedule_publication_revisions r ON r.id=sh.revision_id
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    UNION
    SELECT s.week_start
    FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id AND s.status='PUBLISHED'
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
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
    -- Pre-revision published rows still represent assignments. Once a week
    -- has a revision, its snapshot (including an empty one) takes precedence.
    SELECT 'legacy:'||sh.id,s.location_id,sh.date,sh.start_time,sh.end_time,false,
      sh.id,sh.schedule_id,sh.position_id,sh.is_designated_lead
    FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id AND s.status='PUBLISHED'
    WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
      AND NOT EXISTS (SELECT 1 FROM latest r WHERE r.week_start=s.week_start)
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
-- Locks follow the same order as publication and timecard review. The expected
-- hash and revision bind the decision to the timecard the Owner actually saw.
CREATE FUNCTION nevora_shift_absence_command(p_operation uuid,p_workspace text,p_employee text,p_actor text,
  p_session text,p_start date,p_end date,p_assignment text,p_location text,p_revision integer,p_hash text,
  p_action text,p_details jsonb,p_leave text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE workweek date; target record; source_data jsonb; selected jsonb;
  prior shift_absence_events%ROWTYPE; active_event shift_absence_events%ROWTYPE;
  command_hash text; notice_kind text; noticed_at timestamptz; owner_reason text;
BEGIN
  IF p_operation IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end NOT BETWEEN p_start AND p_start+30
    OR p_revision IS NULL OR p_revision<0 OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{32}$'
    OR p_action IS NULL OR p_action NOT IN ('RECORD','UNDO','CONVERT')
    OR p_details IS NULL OR jsonb_typeof(p_details)<>'object'
    OR (p_action='CONVERT') IS DISTINCT FROM (p_leave IS NOT NULL)
    OR (p_action<>'RECORD' AND p_details<>'{}'::jsonb)
  THEN RAISE EXCEPTION 'nevora_shift_absence_INVALID'; END IF;

  PERFORM id FROM workspaces WHERE id=p_workspace AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nevora_shift_absence_DENIED'; END IF;
  FOR workweek IN
    SELECT day::date FROM generate_series(date_trunc('week',(p_start-1)::timestamp),
      date_trunc('week',p_end::timestamp),interval '7 days') AS boundaries(day)
    UNION SELECT r.week_start FROM schedule_publication_revision_shifts sh
      JOIN schedule_publication_revisions r ON r.id=sh.revision_id
      WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    UNION SELECT s.week_start FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id AND s.status='PUBLISHED'
      WHERE sh.employee_id=p_employee AND sh.date BETWEEN p_start-1 AND p_end
    ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('schedule-week:'||workweek::text,0));
  END LOOP;

  PERFORM id FROM employees WHERE id IN (p_actor,p_employee) ORDER BY id FOR UPDATE;
  PERFORM token_hash FROM employee_sessions WHERE token_hash=p_session FOR SHARE;
  IF p_actor=p_employee OR NOT EXISTS(
    SELECT 1 FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
    JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=p_workspace
    WHERE s.token_hash=p_session AND e.id=p_actor AND e.active AND e.role='OWNER' AND s.expires_at>clock_timestamp()
  ) OR NOT EXISTS(
    SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=p_workspace
    WHERE e.id=p_employee
  ) THEN RAISE EXCEPTION 'nevora_shift_absence_DENIED'; END IF;

  command_hash:=md5(jsonb_build_array(p_workspace,p_employee,p_actor,p_start,p_end,p_assignment,p_location,
    p_revision,p_hash,p_action,p_details,p_leave)::text);
  SELECT * INTO prior FROM shift_absence_events WHERE operation_id=p_operation;
  IF FOUND THEN
    IF prior.command_hash<>command_hash THEN RAISE EXCEPTION 'nevora_shift_absence_CONFLICT'; END IF;
    RETURN jsonb_build_object('status','saved','operationId',p_operation);
  END IF;

  SELECT * INTO target FROM nevora_shift_absence_target(p_workspace,p_employee,p_assignment,p_location);
  IF NOT FOUND OR target.end_at>clock_timestamp() OR target.end_at<=target.start_at
    THEN RAISE EXCEPTION 'nevora_shift_absence_CONFLICT'; END IF;
  IF EXISTS(SELECT 1 FROM nevora_timecard_latest
    WHERE workspace_id=p_workspace AND employee_id=p_employee AND action='FINALIZE'
      AND start_date<=GREATEST(p_end,target.day+1) AND end_date>=LEAST(p_start,target.day)
      AND (start_date<=p_end AND end_date>=p_start OR
        COALESCE((snapshot->'periodBoundaries'->0->>'at')::timestamptz,
          start_date::timestamp AT TIME ZONE (snapshot->>'timeZone'))<target.end_at
        AND COALESCE((snapshot->'periodBoundaries'->-1->>'at')::timestamptz,
          (end_date+1)::timestamp AT TIME ZONE COALESCE(snapshot->>'periodEndTimeZone',snapshot->>'timeZone'))>target.start_at))
  THEN RAISE EXCEPTION 'nevora_shift_absence_FINALIZED'; END IF;

  IF EXISTS(SELECT 1 FROM payroll_runs r JOIN payroll_run_revisions c ON c.workspace_id=r.workspace_id AND c.run_id=r.id
    WHERE r.workspace_id=p_workspace AND r.start_date<=p_end AND r.end_date>=p_start AND c.payload->>'status'='APPROVED'
      AND (EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.payload->'rows')='array'
          THEN c.payload->'rows' ELSE '[]'::jsonb END) x WHERE x->>'employeeId'=p_employee)
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.payload->'nativeCalculation'->'employees')='array'
          THEN c.payload->'nativeCalculation'->'employees' ELSE '[]'::jsonb END) x WHERE x->>'employeeId'=p_employee)))
    THEN RAISE EXCEPTION 'nevora_shift_absence_FINALIZED'; END IF;

  source_data:=nevora_timecard_source(p_workspace,p_employee,p_start,p_end);
  IF md5(source_data::text)<>p_hash OR COALESCE((SELECT revision FROM nevora_timecard_latest
    WHERE workspace_id=p_workspace AND employee_id=p_employee AND start_date=p_start AND end_date=p_end),0)<>p_revision
  THEN RAISE EXCEPTION 'nevora_shift_absence_CONFLICT'; END IF;
  SELECT o INTO selected FROM jsonb_array_elements(COALESCE(source_data->'shiftOutcomes','[]'::jsonb)
    ||COALESCE(source_data->'resolvedShiftOutcomes','[]'::jsonb)) o
    WHERE o->>'assignmentId'=p_assignment AND o->>'locationId'=p_location;
  IF selected IS NULL OR selected->>'status'='APPROVED_CALLOUT' THEN RAISE EXCEPTION 'nevora_shift_absence_CONFLICT'; END IF;

  SELECT * INTO active_event FROM shift_absence_events WHERE operation_id=(selected->'attendance'->>'operationId')::uuid;
  IF p_action IN ('RECORD','CONVERT') THEN
    IF selected->'attendance'->>'conflict'='WORKED' OR selected->>'status'='APPROVED_LEAVE' AND p_action='RECORD'
      OR EXISTS(SELECT 1 FROM nevora_effective_time_entries v WHERE v.employee_id=p_employee
        AND v.location_id=p_location AND v.start_at<target.end_at AND (v.end_at IS NULL OR v.end_at>target.start_at))
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(source_data->'corrections') x WHERE x->>'status'='PENDING'
        AND (x->>'startAt')::timestamptz<target.end_at AND (x->>'endAt')::timestamptz>target.start_at)
    THEN RAISE EXCEPTION 'nevora_shift_absence_CHECK_TIME'; END IF;
    IF p_action='RECORD' AND EXISTS(SELECT 1 FROM shift_callouts c JOIN shifts sh ON sh.id=c.shift_id
      WHERE sh.id=target.source_shift_id AND c.employee_id=p_employee AND c.status='PENDING'
        AND (c.legacy_manual OR c.assignment_episode_id=sh.assignment_episode_id
          AND c.source_terms->>'termsRevision'=sh.terms_revision::text))
    THEN RAISE EXCEPTION 'nevora_shift_absence_REPORT_WAITING'; END IF;
  END IF;
  IF p_action='RECORD' THEN
    notice_kind:=p_details->>'notice';
    noticed_at:=(p_details->>'noticeAt')::timestamptz;
    owner_reason:=btrim(p_details->>'reason');
    IF p_details-ARRAY['notice','noticeAt','reason']<>'{}'::jsonb
      OR notice_kind IS NULL OR notice_kind NOT IN ('NONE','RECEIVED','UNKNOWN')
      OR (noticed_at IS NOT NULL AND (notice_kind<>'RECEIVED' OR NOT isfinite(noticed_at) OR noticed_at>clock_timestamp()))
      OR owner_reason IS NULL OR char_length(owner_reason) NOT BETWEEN 1 AND 500
      OR owner_reason~'[[:cntrl:]]'
    THEN RAISE EXCEPTION 'nevora_shift_absence_INVALID'; END IF;
  ELSIF p_action='UNDO' AND active_event.operation_id IS NULL THEN
    RAISE EXCEPTION 'nevora_shift_absence_CONFLICT';
  ELSIF p_action='CONVERT' THEN
    PERFORM id FROM time_off_requests WHERE id=p_leave AND employee_id=p_employee FOR SHARE;
    IF NOT EXISTS(SELECT 1 FROM nevora_shift_absence_leave(p_workspace,p_employee,target.start_at,target.end_at) WHERE id=p_leave)
    THEN RAISE EXCEPTION 'nevora_shift_absence_LEAVE_CHANGED'; END IF;
  END IF;

  INSERT INTO shift_absence_events(operation_id,command_hash,workspace_id,employee_id,assignment_id,shift_key,
    location_id,shift_date,starts_at,ends_at,action,notice,notice_at,reason,leave_id,actor_id)
  VALUES(p_operation,command_hash,p_workspace,p_employee,p_assignment,COALESCE(active_event.shift_key,target.shift_key),
    p_location,target.day,target.start_at,target.end_at,p_action,notice_kind,noticed_at,owner_reason,p_leave,p_actor);
  RETURN jsonb_build_object('status','saved','operationId',p_operation);
END;
$$;

CREATE FUNCTION nevora_shift_absence_detail(p_workspace text,p_employee text,p_assignment text,p_location text,
  p_start date,p_end date,p_actor text,p_session text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  WITH authorized AS MATERIALIZED (
    SELECT 1 FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
    JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=p_workspace
    WHERE s.token_hash=p_session AND e.id=p_actor AND e.id<>p_employee AND e.active
      AND e.role='OWNER' AND s.expires_at>statement_timestamp()
      AND EXISTS(SELECT 1 FROM employees t JOIN locations tl ON tl.id=t.primary_location_id
        WHERE t.id=p_employee AND tl.workspace_id=p_workspace)
  ), selected AS MATERIALIZED (
    SELECT o FROM authorized,
      LATERAL (SELECT nevora_timecard_source(p_workspace,p_employee,p_start,p_end) AS value) source,
      jsonb_array_elements(COALESCE(value->'shiftOutcomes','[]'::jsonb)
        ||COALESCE(value->'resolvedShiftOutcomes','[]'::jsonb)) o
    WHERE o->>'assignmentId'=p_assignment AND o->>'locationId'=p_location AND o->>'status'<>'APPROVED_CALLOUT'
      AND NOT EXISTS(SELECT 1 FROM nevora_timecard_latest f WHERE f.workspace_id=p_workspace AND f.employee_id=p_employee
        AND f.action='FINALIZE' AND f.start_date<=p_end AND f.end_date>=p_start)
  )
  SELECT jsonb_build_object('startAt',t.start_at::text,'endAt',t.end_at::text,
    'timeZone',t.time_zone,'notice',e.notice,'noticeAt',e.notice_at::text,'reason',e.reason,
    'leave',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'kind',l.kind) ORDER BY l.kind,l.id)
      FROM nevora_shift_absence_leave(p_workspace,p_employee,t.start_at,t.end_at) l),'[]'::jsonb))
  FROM selected CROSS JOIN nevora_shift_absence_target(p_workspace,p_employee,p_assignment,p_location) t
  LEFT JOIN shift_absence_events e ON e.operation_id=(selected.o->'attendance'->>'operationId')::uuid
  WHERE t.end_at<=statement_timestamp()
$$;

REVOKE ALL ON FUNCTION nevora_shift_absence_command(uuid,text,text,text,text,date,date,text,text,integer,text,text,jsonb,text),
  nevora_shift_absence_detail(text,text,text,text,date,date,text,text) FROM PUBLIC;

DO $grant$
DECLARE runtime_role record;
BEGIN
  FOR runtime_role IN SELECT kind,login_role FROM onboarding_runtime_roles WHERE kind IN ('APP','WORKER') LOOP
    EXECUTE format('GRANT SELECT ON nevora_shift_absence_projection TO %I',runtime_role.login_role);
    IF runtime_role.kind='APP' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION nevora_shift_absence_command(uuid,text,text,text,text,date,date,text,text,integer,text,text,jsonb,text),
        nevora_shift_absence_detail(text,text,text,text,date,date,text,text) TO %I',runtime_role.login_role);
    END IF;
  END LOOP;
END $grant$;

COMMIT;
