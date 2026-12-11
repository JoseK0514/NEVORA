BEGIN;

-- The tablet's statement and the server's outcome are durable even when the
-- statement needs a separate review. A review receipt never mutates hours.
CREATE TABLE public.clocker_offline_punches (
 workspace_id text NOT NULL REFERENCES public.workspaces(id),
 device_id text NOT NULL REFERENCES public.clocker_devices(id),
 location_id text NOT NULL REFERENCES public.locations(id),
 command_id uuid NOT NULL,
 grant_id uuid NOT NULL,
 employee_id text NOT NULL REFERENCES public.employees(id),
 credential_version integer NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 action text NOT NULL CHECK(action IN ('CLOCK_IN','CLOCK_OUT','START_BREAK','END_BREAK')),
 previous_command_id uuid,
 tablet_recorded_at timestamptz NOT NULL CHECK(isfinite(tablet_recorded_at)),
 received_at timestamptz NOT NULL CHECK(isfinite(received_at)),
 outcome text NOT NULL CHECK(outcome IN ('recorded','review_required')),
 review_reason text CHECK(review_reason IN ('clock_disagreement','late_delivery','state_conflict')),
 time_entry_id text REFERENCES public.time_entries(id),
 receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'),
 PRIMARY KEY(device_id,command_id),
 CHECK((outcome='recorded') = (review_reason IS NULL)),
 CHECK((outcome='recorded') = (time_entry_id IS NOT NULL))
);
CREATE INDEX clocker_offline_punch_review
 ON public.clocker_offline_punches(workspace_id,received_at DESC,command_id) WHERE outcome='review_required';
CREATE INDEX clocker_offline_punch_entry
 ON public.clocker_offline_punches(time_entry_id) WHERE outcome='recorded';
CREATE TRIGGER clocker_offline_punch_immutable BEFORE UPDATE OR DELETE ON public.clocker_offline_punches
 FOR EACH ROW EXECUTE FUNCTION public.nevora_immutable_ledger();
CREATE TRIGGER clocker_offline_punch_no_truncate BEFORE TRUNCATE ON public.clocker_offline_punches
 FOR EACH STATEMENT EXECUTE FUNCTION public.nevora_immutable_ledger();

-- Online and offline writes share the canonical business checks. Only the
-- offline receipt writer supplies a capture time.
CREATE FUNCTION clocker_apply_punch_at(p_employee text,p_device text,p_location text,p_credential_version integer,
 p_command uuid,p_action text,p_expected jsonb,p_request_hash text,p_tablet_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 e time_entries%ROWTYPE; b break_entries%ROWTYPE; saved clocker_command_ledger%ROWTYPE;
 before_state jsonb; expected_state jsonb; result_state jsonb; receipt jsonb;
 performed timestamptz; last_boundary timestamptz; entry_id text; break_id text;
 selected_type clocker_break_types%ROWTYPE; break_settings jsonb;
BEGIN
 -- Lock order: workspace -> employee -> identity/device -> time/break state.
 -- The employee lock is also acquired by the caller before device locks.
 PERFORM id FROM employees WHERE id=p_employee FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_AUTH_REQUIRED'; END IF;
 SELECT * INTO saved FROM clocker_command_ledger WHERE device_id=p_device AND command_id=p_command;
 IF FOUND THEN
  IF saved.employee_id<>p_employee OR saved.credential_version<>p_credential_version
    OR saved.request_hash<>p_request_hash OR saved.action<>p_action THEN
   RAISE EXCEPTION 'clocker_punch_COMMAND_REUSED';
  END IF;
  RETURN saved.result;
 END IF;
 INSERT INTO clocker_employee_clock_state(employee_id) VALUES(p_employee) ON CONFLICT DO NOTHING;
 PERFORM employee_id FROM clocker_employee_clock_state WHERE employee_id=p_employee FOR UPDATE;
 SELECT * INTO e FROM time_entries WHERE employee_id=p_employee AND clock_out_at IS NULL FOR UPDATE;
 IF e.id IS NOT NULL THEN
  PERFORM id FROM break_entries WHERE time_entry_id=e.id ORDER BY id FOR UPDATE;
  SELECT * INTO b FROM break_entries WHERE time_entry_id=e.id AND break_end_at IS NULL;
 END IF;
 before_state=clocker_punch_snapshot(p_employee);
 expected_state=jsonb_build_object('revision',before_state->'revision',
  'timeEntryId',before_state->'entry'->'id','timeEntryVersion',before_state->'entry'->'version',
  'breakEntryId',before_state->'break'->'id','breakEntryVersion',before_state->'break'->'version');
 IF expected_state IS DISTINCT FROM (p_expected - 'breakType') THEN RAISE EXCEPTION 'clocker_punch_STALE_STATE'; END IF;
 IF e.id IS NOT NULL AND e.location_id<>p_location THEN RAISE EXCEPTION 'clocker_punch_OTHER_LOCATION'; END IF;
 IF p_action NOT IN ('CLOCK_IN','START_BREAK','END_BREAK','CLOCK_OUT')
   OR (p_action='CLOCK_IN' AND e.id IS NOT NULL)
   OR (p_action<>'CLOCK_IN' AND e.id IS NULL)
   OR (p_action='START_BREAK' AND e.status<>'CLOCKED_IN')
   OR (p_action='END_BREAK' AND e.status<>'ON_BREAK') THEN
  RAISE EXCEPTION 'clocker_punch_INVALID_TRANSITION';
 END IF;
 -- Validate the observed type under a lock. Catalog changes affect future starts only.
 -- Duplicate commands returned their original immutable receipt above.
 break_settings=b.break_type_snapshot;
 IF p_action='START_BREAK' THEN
  SELECT bt.* INTO selected_type FROM clocker_break_types bt JOIN locations l ON l.workspace_id=bt.workspace_id
   WHERE l.id=p_location AND bt.id=p_expected->'breakType'->>'id' FOR SHARE OF bt;
  IF selected_type.id IS NULL OR NOT selected_type.active
    OR selected_type.version::text IS DISTINCT FROM (p_expected->'breakType'->>'version') THEN
   RAISE EXCEPTION 'clocker_punch_BREAK_TYPE_CHANGED';
  END IF;
  break_settings=jsonb_build_object('id',selected_type.id,'version',selected_type.version,'name',selected_type.name,
   'category',selected_type.category,'targetMinutes',selected_type.target_minutes);
 END IF;
 -- Database wall time is sampled after all business locks, never from the client
 -- and never transaction-start now(). Clock regressions fail instead of altering history.
 performed=COALESCE(p_tablet_at,clock_timestamp());
 IF p_tablet_at IS NOT NULL AND (NOT isfinite(p_tablet_at) OR p_tablet_at>=clock_timestamp()) THEN
  RAISE EXCEPTION 'clocker_punch_CLOCK_INVALID';
 END IF;
 IF e.id IS NULL THEN
  SELECT max(clock_out_at) INTO last_boundary FROM time_entries WHERE employee_id=p_employee;
 ELSE
  SELECT GREATEST(e.clock_in_at,max(COALESCE(break_end_at,break_start_at))) INTO last_boundary
   FROM break_entries WHERE time_entry_id=e.id;
 END IF;
 IF performed<last_boundary OR (p_tablet_at IS NOT NULL AND performed<=last_boundary) THEN RAISE EXCEPTION 'clocker_punch_CLOCK_INVALID'; END IF;
 entry_id=e.id; break_id=b.id;
 IF p_action='CLOCK_IN' THEN
  entry_id=gen_random_uuid()::text;
  INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,status,created_at,updated_at)
   VALUES(entry_id,p_employee,p_location,p_device,performed,'CLOCKED_IN',performed,performed);
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 ELSIF p_action='START_BREAK' THEN
  break_id=gen_random_uuid()::text;
  INSERT INTO break_entries(id,time_entry_id,break_start_at,break_type_id,break_type_snapshot) VALUES(break_id,entry_id,performed,selected_type.id,break_settings);
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
  UPDATE time_entries SET status='ON_BREAK',version=version+1,updated_at=performed WHERE id=entry_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 ELSIF p_action='END_BREAK' THEN
  UPDATE break_entries SET break_end_at=performed,version=version+1 WHERE id=break_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
  UPDATE time_entries SET status='CLOCKED_IN',version=version+1,updated_at=performed WHERE id=entry_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 ELSE
  IF break_id IS NOT NULL THEN UPDATE break_entries SET break_end_at=performed,version=version+1 WHERE id=break_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF; END IF;
  UPDATE time_entries SET status='CLOCKED_OUT',clock_out_at=performed,version=version+1,updated_at=performed WHERE id=entry_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 END IF;
 UPDATE clocker_employee_clock_state SET revision=revision+1 WHERE employee_id=p_employee;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 result_state=clocker_punch_snapshot(p_employee);
 receipt=jsonb_build_object('commandId',p_command,'action',p_action,'timeEntryId',entry_id,
  'breakEntryId',break_id,'performedAt',performed,'snapshot',result_state,'breakType',break_settings)
  || CASE WHEN p_tablet_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('recordedOffline',true) END;
 INSERT INTO clocker_command_ledger(device_id,command_id,employee_id,credential_version,request_hash,action,time_entry_id,performed_at,result)
  VALUES(p_device,p_command,p_employee,p_credential_version,p_request_hash,p_action,entry_id,performed,receipt);
 IF NOT FOUND THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
 RETURN receipt;
END;
$$;


CREATE OR REPLACE FUNCTION clocker_apply_punch(p_employee text,p_device text,p_location text,p_credential_version integer,
 p_command uuid,p_action text,p_expected jsonb,p_request_hash text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.clocker_apply_punch_at(p_employee,p_device,p_location,p_credential_version,p_command,p_action,p_expected,p_request_hash,NULL);
$$;

CREATE FUNCTION public.clocker_sync_offline_punch(p_workspace text,p_device text,p_location text,p_employee text,
 p_version integer,p_grant uuid,p_command uuid,p_action text,p_expected jsonb,p_previous uuid,
 p_tablet_at timestamptz,p_reason text,p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE saved public.clocker_offline_punches%ROWTYPE; predecessor public.clocker_offline_punches%ROWTYPE;
 processed_at timestamptz; punch jsonb; state jsonb; response jsonb; review_reason text:=p_reason;
BEGIN
 PERFORM id FROM public.employees WHERE id=p_employee FOR UPDATE;
 IF NOT FOUND OR NOT isfinite(p_tablet_at) OR p_command IS NULL OR p_command IS NOT DISTINCT FROM p_previous
  OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'clocker_offline_INVALID'; END IF;
 SELECT * INTO saved FROM public.clocker_offline_punches WHERE device_id=p_device AND command_id=p_command;
 IF FOUND THEN
  IF saved.workspace_id<>p_workspace OR saved.location_id<>p_location OR saved.employee_id<>p_employee
   OR saved.credential_version<>p_version OR saved.request_hash<>p_hash OR saved.grant_id<>p_grant THEN
   RAISE EXCEPTION 'clocker_punch_COMMAND_REUSED';
  END IF;
  RETURN saved.receipt;
 END IF;
 IF EXISTS(SELECT 1 FROM public.clocker_command_ledger WHERE device_id=p_device AND command_id=p_command) THEN
  RAISE EXCEPTION 'clocker_punch_COMMAND_REUSED';
 END IF;

 processed_at=clock_timestamp();
 IF review_reason IS NULL AND (p_tablet_at>=processed_at OR p_tablet_at<processed_at-interval '4 hours') THEN
   review_reason=CASE WHEN p_tablet_at>=processed_at THEN 'clock_disagreement' ELSE 'late_delivery' END;
 END IF;
 IF p_previous IS NOT NULL THEN
  SELECT * INTO predecessor FROM public.clocker_offline_punches WHERE device_id=p_device AND command_id=p_previous
    AND workspace_id=p_workspace AND location_id=p_location AND employee_id=p_employee
    AND credential_version=p_version AND grant_id=p_grant;
  IF NOT FOUND THEN RAISE EXCEPTION 'clocker_offline_PREDECESSOR'; END IF;
  state=predecessor.receipt #> '{receipt,snapshot}';
  IF predecessor.outcome<>'recorded' OR predecessor.tablet_recorded_at>=p_tablet_at
   OR (state->'revision') IS DISTINCT FROM p_expected->'revision' THEN
    review_reason=COALESCE(review_reason,'state_conflict');
  ELSE
    -- A prior offline action received canonical entry and break IDs only after
    -- it synced. Its server receipt supplies those IDs for the next action.
    p_expected=p_expected || jsonb_build_object('timeEntryId',state->'entry'->'id','timeEntryVersion',state->'entry'->'version',
      'breakEntryId',state->'break'->'id','breakEntryVersion',state->'break'->'version');
  END IF;
 END IF;
 IF review_reason IS NULL THEN
  BEGIN
   punch=public.clocker_apply_punch_at(p_employee,p_device,p_location,p_version,p_command,p_action,p_expected,p_hash,p_tablet_at);
   IF p_action='CLOCK_IN' AND NOT EXISTS(SELECT 1 FROM public.time_entries WHERE id=punch->>'timeEntryId' AND schedule_context IS NOT NULL)
     THEN RAISE EXCEPTION 'clocker_punch_INTEGRITY'; END IF;
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM IN ('clocker_punch_STALE_STATE','clocker_punch_OTHER_LOCATION','clocker_punch_INVALID_TRANSITION',
     'clocker_punch_CLOCK_INVALID','clocker_punch_BREAK_TYPE_CHANGED','nevora_timecard_FINALIZED_PERIOD') THEN
    review_reason='state_conflict';
   ELSE
    RAISE;
   END IF;
  END;
 END IF;
 response=jsonb_build_object('state',CASE WHEN review_reason IS NULL THEN 'recorded' ELSE 'review_required' END,
  'receipt',COALESCE(punch,'{}'::jsonb)||jsonb_build_object('commandId',p_command,'action',p_action,
    'tabletRecordedAt',p_tablet_at,'receivedAt',processed_at,'recordedOffline',true));
 IF review_reason IS NOT NULL THEN response=response||jsonb_build_object('reason',review_reason); END IF;
 INSERT INTO public.clocker_offline_punches(workspace_id,device_id,location_id,command_id,employee_id,credential_version,grant_id,
  request_hash,action,previous_command_id,tablet_recorded_at,received_at,outcome,review_reason,time_entry_id,receipt)
 VALUES (p_workspace,p_device,p_location,p_command,p_employee,p_version,p_grant,p_hash,p_action,p_previous,p_tablet_at,processed_at,
   response->>'state',review_reason,punch->>'timeEntryId',response);
 RETURN response;
END;
$$;

REVOKE ALL ON TABLE public.clocker_offline_punches FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clocker_apply_punch_at(text,text,text,integer,uuid,text,jsonb,text,timestamptz),
 public.clocker_sync_offline_punch(text,text,text,text,integer,uuid,uuid,text,jsonb,uuid,timestamptz,text,text) FROM PUBLIC;
DO $grants$
DECLARE app_role text;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON public.clocker_offline_punches TO %I',app_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.clocker_apply_punch_at(text,text,text,integer,uuid,text,jsonb,text,timestamptz),
   public.clocker_sync_offline_punch(text,text,text,text,integer,uuid,uuid,text,jsonb,uuid,timestamptz,text,text) TO %I',app_role);
 END LOOP;
END;
$grants$;

-- Include offline provenance in the canonical timecard source and frozen snapshots.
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
        'breaks',COALESCE(b.items,'[]'::jsonb)) ||
         CASE WHEN EXISTS(SELECT 1 FROM clocker_offline_punches offline
           WHERE offline.time_entry_id=v.time_entry_id AND offline.outcome='recorded' AND offline.workspace_id=p_workspace)
           THEN jsonb_build_object('recordedOffline',true) ELSE '{}'::jsonb END AS value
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
