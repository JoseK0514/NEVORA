BEGIN;

CREATE TABLE public.employee_memo_templates (
  workspace_id text NOT NULL REFERENCES public.workspaces(id),
  id text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 140),
  category text NOT NULL CHECK (category IN ('attendance', 'general')),
  facts text NOT NULL CHECK (char_length(facts) <= 4000),
  next_step text NOT NULL CHECK (char_length(next_step) <= 2000),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
CREATE UNIQUE INDEX employee_memo_template_name ON public.employee_memo_templates(workspace_id, lower(name))
 WHERE deleted_at IS NULL;

CREATE TABLE public.employee_memos (
  workspace_id text NOT NULL REFERENCES public.workspaces(id),
  id uuid NOT NULL,
  employee_id text NOT NULL REFERENCES public.employees(id),
  author_id text NOT NULL REFERENCES public.employees(id),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'issued', 'withdrawn', 'discarded')),
  category text NOT NULL CHECK (category IN ('attendance', 'general')),
  subject text NOT NULL CHECK (char_length(subject) <= 140),
  incident_date date,
  facts text NOT NULL CHECK (char_length(facts) <= 4000),
  expectation text NOT NULL CHECK (char_length(expectation) <= 500),
  next_step text NOT NULL CHECK (char_length(next_step) <= 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_at timestamptz,
  issued_by text REFERENCES public.employees(id),
  issuer_name text,
  recipient_name text,
  issued_location text,
  issued_zone text,
  attendance_fingerprint text,
  replaces_id uuid,
  restricted boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, replaces_id) REFERENCES public.employee_memos(workspace_id, id),
  CHECK ((state IN ('issued','withdrawn')) = (issued_at IS NOT NULL)),
  CHECK (issued_at IS NULL OR (incident_date IS NOT NULL AND btrim(subject)<>'' AND btrim(facts)<>'')),
  CHECK (replaces_id IS NULL OR replaces_id <> id),
  CHECK (NOT restricted OR state='withdrawn')
);
CREATE INDEX employee_memos_history ON public.employee_memos(workspace_id, employee_id, issued_at DESC, id) WHERE issued_at IS NOT NULL;
CREATE INDEX employee_memos_recent ON public.employee_memos(workspace_id, updated_at DESC, id) WHERE state <> 'discarded';
CREATE UNIQUE INDEX employee_memos_one_replacement ON public.employee_memos(workspace_id, replaces_id)
 WHERE replaces_id IS NOT NULL AND state <> 'discarded';

CREATE TABLE public.employee_memo_events (
  workspace_id text NOT NULL,
  memo_id uuid NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN ('issued','viewed','acknowledged','declined','response','reviewed','withdrawn','replaced','restricted')),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  note text CHECK (char_length(note) <= 4000),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, memo_id, sequence),
  FOREIGN KEY (workspace_id, memo_id) REFERENCES public.employee_memos(workspace_id, id)
);
CREATE UNIQUE INDEX employee_memo_one_decision ON public.employee_memo_events(workspace_id, memo_id)
 WHERE kind IN ('acknowledged','declined');
CREATE UNIQUE INDEX employee_memo_one_view ON public.employee_memo_events(workspace_id, memo_id) WHERE kind='viewed';

CREATE TABLE public.employee_memo_operations (
  workspace_id text NOT NULL REFERENCES public.workspaces(id),
  actor_id text NOT NULL,
  id uuid NOT NULL,
  fingerprint bytea NOT NULL,
  result jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, actor_id, id)
);

CREATE TRIGGER employee_memo_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.employee_memo_events
 FOR EACH STATEMENT EXECUTE FUNCTION public.workforce_history_immutable();
CREATE TRIGGER employee_memo_operations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.employee_memo_operations
 FOR EACH STATEMENT EXECUTE FUNCTION public.workforce_history_immutable();

-- Freeze issued content even if a future internal writer gains table access.
CREATE FUNCTION public.nevora_employee_memo_freeze() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.issued_at IS NOT NULL AND
    (TG_OP='DELETE' OR NEW.state NOT IN ('issued','withdrawn')
     OR (OLD.state='withdrawn' AND NEW.state<>'withdrawn')
     OR (OLD.restricted AND NOT NEW.restricted)
     OR (to_jsonb(NEW)-ARRAY['state','restricted','updated_at']) IS DISTINCT FROM
        (to_jsonb(OLD)-ARRAY['state','restricted','updated_at'])) THEN
    RAISE EXCEPTION 'issued_employee_memo_immutable';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER employee_memos_frozen BEFORE UPDATE OR DELETE ON public.employee_memos
 FOR EACH ROW EXECUTE FUNCTION public.nevora_employee_memo_freeze();

-- Produce a revision of relevant attendance facts without collecting diagnoses,
-- correction explanations or callout reasons. Local business-day boundaries
-- preserve overnight clock entries and corrections touching the incident date.
-- The attendance projection also supports installations that have adopted shift absences.
CREATE FUNCTION public.nevora_employee_memo_absence_facts(p_workspace text,p_employee text,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE facts jsonb;
BEGIN
  IF to_regclass('public.nevora_shift_absence_projection') IS NULL THEN RETURN '[]'::jsonb; END IF;
  EXECUTE 'SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.shift_key),''[]''::jsonb)
    FROM (SELECT DISTINCT ON (shift_key) shift_key, action, starts_at, ends_at, no_notice, leave_id
      FROM public.nevora_shift_absence_projection
      WHERE workspace_id=$1 AND employee_id=$2 AND starts_at<$4 AND ends_at>$3
      ORDER BY shift_key,sequence DESC) a' INTO facts USING p_workspace,p_employee,p_start,p_end;
  RETURN facts;
END;
$$;
REVOKE ALL ON FUNCTION public.nevora_employee_memo_absence_facts(text,text,timestamptz,timestamptz) FROM PUBLIC;

CREATE FUNCTION public.nevora_employee_memo_lock_attendance() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  LOCK TABLE public.schedules,public.shifts,public.schedule_publication_revisions,public.schedule_publication_revision_shifts,
    public.time_entries,public.time_off_requests,public.shift_callouts,public.time_correction_requests,
    public.time_correction_events IN SHARE MODE NOWAIT;
  IF to_regclass('public.shift_absence_events') IS NOT NULL THEN
    EXECUTE 'LOCK TABLE public.shift_absence_events IN SHARE MODE NOWAIT';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.nevora_employee_memo_lock_attendance() FROM PUBLIC;

CREATE FUNCTION public.nevora_employee_memo_attendance(p_workspace text,p_employee text,p_day date,p_zone text)
RETURNS TABLE (fingerprint text, blocked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public SET TimeZone='UTC' AS $$
WITH bounds AS (
  SELECT p_day::timestamp AT TIME ZONE p_zone AS starts, (p_day+1)::timestamp AT TIME ZONE p_zone AS ends
), leave_rows AS (
  SELECT id,status,start_date,end_date,start_time,end_time FROM public.time_off_requests
  WHERE employee_id=p_employee AND p_day BETWEEN start_date AND end_date
), punch_rows AS (
  SELECT t.id,t.location_id,t.clock_in_at,t.clock_out_at FROM public.time_entries t
  JOIN public.locations l ON l.id=t.location_id AND l.workspace_id=p_workspace CROSS JOIN bounds b
  WHERE t.employee_id=p_employee AND t.clock_in_at<b.ends
    AND coalesce(t.clock_out_at,t.clock_in_at+interval '1 day')>=b.starts
), corrections AS (
  SELECT r.id,e.event_kind,e.revision FROM public.time_correction_requests r CROSS JOIN bounds b
  JOIN LATERAL (SELECT event_kind,revision FROM public.time_correction_events WHERE request_id=r.id ORDER BY revision DESC LIMIT 1) e ON true
  WHERE r.workspace_id=p_workspace AND r.employee_id=p_employee
    AND (r.time_entry_id IN(SELECT id FROM punch_rows)
      OR ((r.proposal->>'startAt')::timestamptz<b.ends AND (r.proposal->>'endAt')::timestamptz>b.starts))
), calls AS (
  SELECT c.id,c.status FROM public.shift_callouts c JOIN public.shifts sh ON sh.id=c.shift_id
  JOIN public.schedules sc ON sc.id=sh.schedule_id JOIN public.locations l ON l.id=sc.location_id AND l.workspace_id=p_workspace
  WHERE c.employee_id=p_employee AND (sh.date=p_day OR (sh.date=p_day-1 AND sh.end_time<sh.start_time))
), scheduled AS (
  SELECT coalesce(sh.source_shift_id,sh.id) AS id,sh.location_id,sh.date,sh.start_time,sh.end_time,sh.is_callout_approved
  FROM public.schedule_publication_revision_shifts sh
  JOIN public.schedule_publication_revisions r ON r.id=sh.revision_id
  JOIN public.locations l ON l.id=sh.location_id AND l.workspace_id=p_workspace
  WHERE sh.employee_id=p_employee AND (sh.date=p_day OR (sh.date=p_day-1 AND sh.end_time<sh.start_time))
    AND r.revision_number=(SELECT max(latest.revision_number) FROM public.schedule_publication_revisions latest WHERE latest.week_start=r.week_start)
  UNION ALL
  SELECT sh.id,sc.location_id,sh.date,sh.start_time,sh.end_time,false FROM public.shifts sh
  JOIN public.schedules sc ON sc.id=sh.schedule_id JOIN public.locations l ON l.id=sc.location_id AND l.workspace_id=p_workspace
  WHERE sh.employee_id=p_employee AND sc.status='PUBLISHED'
    AND (sh.date=p_day OR (sh.date=p_day-1 AND sh.end_time<sh.start_time))
    AND NOT EXISTS(SELECT 1 FROM public.schedule_publication_revisions r WHERE r.week_start=sc.week_start)
)
SELECT encode(sha256(convert_to(jsonb_build_array(
  p_zone,
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM leave_rows r),
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM punch_rows r),
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM corrections r),
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM calls r),
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM scheduled r),
  (SELECT public.nevora_employee_memo_absence_facts(p_workspace,p_employee,b.starts,b.ends) FROM bounds b)
)::text,'UTF8')),'hex'),
 EXISTS(SELECT 1 FROM leave_rows WHERE status IN ('PENDING','APPROVED'))
 OR EXISTS(SELECT 1 FROM corrections WHERE event_kind='REQUESTED')
 OR EXISTS(SELECT 1 FROM calls WHERE status IN ('PENDING','APPROVED'))
 OR EXISTS(SELECT 1 FROM scheduled WHERE is_callout_approved);
$$;

CREATE FUNCTION public.nevora_employee_memo_command(
  p_workspace text,p_actor text,p_session text,p_operation uuid,p_command jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  action text := p_command->>'action';
  target uuid;
  template text;
  expected integer;
  zone text;
  actor public.employees%ROWTYPE;
  person public.employees%ROWTYPE;
  memo public.employee_memos%ROWTYPE;
  prior public.employee_memos%ROWTYPE;
  saved_template public.employee_memo_templates%ROWTYPE;
  previous public.employee_memo_operations%ROWTYPE;
  check_result record;
  actor_name text;
  result jsonb;
  note_text text := nullif(btrim(p_command->>'note'),'');
  command_hash bytea := sha256(convert_to(p_command::text,'UTF8'));
  event_kind text;
  started_with text;
  is_owner_action boolean;
BEGIN
  IF p_operation IS NULL OR jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR action IS NULL
    OR action NOT IN ('save','send','discard','replace','withdraw','restrict','review','view','acknowledge','decline','respond','template_save','template_delete')
  THEN RETURN '{"status":"invalid"}'; END IF;

  expected := (p_command->>'revision')::integer;
  SELECT time_zone INTO zone FROM public.workspaces WHERE id=p_workspace AND singleton AND active FOR SHARE;
  IF NOT FOUND THEN RETURN '{"status":"denied"}'; END IF;
  -- One lock per company's low-volume memo actions serializes lifecycle and replay.
  PERFORM pg_advisory_xact_lock(hashtextextended('nevora:employee-memos:'||p_workspace,0));
  SELECT e.* INTO actor FROM public.employees e JOIN public.locations l ON l.id=e.primary_location_id
    WHERE e.id=p_actor AND l.workspace_id=p_workspace AND e.active FOR SHARE OF e;
  IF NOT FOUND THEN RETURN '{"status":"denied"}'; END IF;
  PERFORM 1 FROM public.employee_sessions WHERE token_hash=p_session AND employee_id=p_actor FOR SHARE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.employee_sessions
      WHERE token_hash=p_session AND employee_id=p_actor AND expires_at>clock_timestamp())
    OR EXISTS(SELECT 1 FROM public.employee_credentials WHERE employee_id=p_actor AND must_change_password)
  THEN RETURN '{"status":"denied"}'; END IF;

  is_owner_action := action NOT IN ('view','acknowledge','decline','respond');
  IF (is_owner_action AND actor.role<>'OWNER') OR (NOT is_owner_action AND actor.role NOT IN ('EMPLOYEE','LEAD'))
  THEN RETURN '{"status":"denied"}'; END IF;
  actor_name:=btrim(concat_ws(' ',actor.first_name,actor.last_name));
  SELECT * INTO previous FROM public.employee_memo_operations
   WHERE workspace_id=p_workspace AND actor_id=p_actor AND id=p_operation;
  IF FOUND THEN
    IF previous.fingerprint<>command_hash THEN RETURN '{"status":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;

  IF action IN ('template_save','template_delete') THEN
    template:=coalesce(p_command->>'templateId',gen_random_uuid()::text);
    SELECT * INTO saved_template FROM public.employee_memo_templates WHERE workspace_id=p_workspace AND id=template FOR UPDATE;
    IF (FOUND AND (saved_template.deleted_at IS NOT NULL OR saved_template.revision IS DISTINCT FROM expected))
      OR (NOT FOUND AND expected IS DISTINCT FROM 0) THEN RETURN '{"status":"conflict"}'; END IF;
    IF saved_template.id IS NULL AND p_command ? 'templateId'
      AND template NOT IN ('starter-late','starter-punch','starter-shift','starter-conduct','starter-coaching')
    THEN RETURN '{"status":"conflict"}'; END IF;

    IF action='template_save' THEN
      INSERT INTO public.employee_memo_templates(workspace_id,id,name,subject,category,facts,next_step)
      VALUES(p_workspace,template,btrim(p_command->>'name'),btrim(p_command->>'subject'),p_command->>'category',
        coalesce(p_command->>'facts',''),coalesce(p_command->>'nextStep',''))
      ON CONFLICT(workspace_id,id) DO UPDATE SET revision=employee_memo_templates.revision+1,
        name=excluded.name,subject=excluded.subject,category=excluded.category,facts=excluded.facts,next_step=excluded.next_step;
    ELSIF saved_template.id IS NULL THEN
      IF NOT p_command ? 'templateId' THEN RETURN '{"status":"invalid"}'; END IF;
      INSERT INTO public.employee_memo_templates(workspace_id,id,name,subject,category,facts,next_step,deleted_at)
      VALUES(p_workspace,template,template,template,'general','','',clock_timestamp());
    ELSE
      UPDATE public.employee_memo_templates SET deleted_at=clock_timestamp(),revision=revision+1
        WHERE workspace_id=p_workspace AND id=template;
    END IF;
    result:=jsonb_build_object('status','ok','templateId',template);
  ELSE
    target:=(p_command->>'memoId')::uuid;
    IF target IS NOT NULL THEN
      SELECT * INTO memo FROM public.employee_memos WHERE workspace_id=p_workspace AND id=target FOR UPDATE;
      IF NOT FOUND OR (NOT is_owner_action AND
         (memo.employee_id<>p_actor OR memo.restricted OR memo.issued_at IS NULL)) THEN RETURN '{"status":"denied"}'; END IF;
      IF expected IS DISTINCT FROM memo.revision THEN RETURN '{"status":"conflict"}'; END IF;
    ELSIF action<>'save' THEN RETURN '{"status":"invalid"}'; END IF;

    IF action='save' THEN
      IF target IS NOT NULL AND memo.state<>'draft' THEN RETURN '{"status":"conflict"}'; END IF;
      IF target IS NOT NULL AND memo.employee_id IS DISTINCT FROM p_command->>'employeeId'
      THEN RETURN '{"status":"conflict"}'; END IF;
      SELECT e.* INTO person FROM public.employees e JOIN public.locations l ON l.id=e.primary_location_id
       WHERE e.id=p_command->>'employeeId' AND l.workspace_id=p_workspace AND e.active AND e.role IN ('EMPLOYEE','LEAD') FOR SHARE OF e;
      IF NOT FOUND THEN RETURN '{"status":"denied"}'; END IF;
      IF (p_command->>'incidentDate')::date>(clock_timestamp() AT TIME ZONE zone)::date THEN RETURN '{"status":"invalid"}'; END IF;
      IF target IS NULL THEN
        target:=gen_random_uuid();
        INSERT INTO public.employee_memos(workspace_id,id,employee_id,author_id,category,subject,incident_date,facts,expectation,next_step)
        VALUES(p_workspace,target,person.id,p_actor,p_command->>'category',btrim(p_command->>'subject'),
          (p_command->>'incidentDate')::date,btrim(p_command->>'facts'),coalesce(p_command->>'expectation',''),coalesce(p_command->>'nextStep',''));
      ELSE
        UPDATE public.employee_memos SET revision=revision+1,category=p_command->>'category',subject=btrim(p_command->>'subject'),
          incident_date=(p_command->>'incidentDate')::date,facts=btrim(p_command->>'facts'),
          expectation=coalesce(p_command->>'expectation',''),next_step=coalesce(p_command->>'nextStep',''),updated_at=clock_timestamp()
        WHERE workspace_id=p_workspace AND id=target;
      END IF;
    ELSIF action='replace' THEN
      IF memo.state<>'issued' OR EXISTS(SELECT 1 FROM public.employee_memos
          WHERE workspace_id=p_workspace AND replaces_id=memo.id AND state<>'discarded')
      THEN RETURN '{"status":"conflict"}'; END IF;
      target:=gen_random_uuid();
      INSERT INTO public.employee_memos(workspace_id,id,employee_id,author_id,category,subject,incident_date,facts,expectation,next_step,replaces_id)
      VALUES(p_workspace,target,memo.employee_id,p_actor,memo.category,memo.subject,memo.incident_date,memo.facts,memo.expectation,memo.next_step,memo.id);
    ELSIF action='discard' THEN
      IF memo.state<>'draft' THEN RETURN '{"status":"conflict"}'; END IF;
      UPDATE public.employee_memos SET state='discarded',updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=target;
    ELSIF action='send' THEN
      IF memo.state<>'draft' THEN RETURN '{"status":"conflict"}'; END IF;
      IF memo.incident_date IS NULL OR btrim(memo.subject)='' OR btrim(memo.facts)='' THEN RETURN '{"status":"invalid"}'; END IF;
      SELECT e.* INTO person FROM public.employees e JOIN public.locations l ON l.id=e.primary_location_id
        WHERE e.id=memo.employee_id AND l.workspace_id=p_workspace AND e.active AND e.role IN ('EMPLOYEE','LEAD') FOR SHARE OF e;
      IF NOT FOUND THEN RETURN '{"status":"denied"}'; END IF;
      SELECT name INTO started_with FROM public.locations WHERE id=person.primary_location_id AND workspace_id=p_workspace FOR SHARE;
      IF p_command->>'recipientName' IS DISTINCT FROM btrim(concat_ws(' ',person.first_name,person.last_name))
        OR p_command->>'recipientLocation' IS DISTINCT FROM started_with
        OR p_command->>'recipientRole' IS DISTINCT FROM person.role
      THEN RETURN '{"status":"conflict"}'; END IF;
      IF memo.category='attendance' THEN
        PERFORM public.nevora_employee_memo_lock_attendance();
        SELECT * INTO check_result FROM public.nevora_employee_memo_attendance(p_workspace,person.id,memo.incident_date,zone);
        IF check_result.blocked THEN RETURN '{"status":"attendance_hold"}'; END IF;
        IF p_command->>'attendanceFingerprint' IS DISTINCT FROM check_result.fingerprint THEN RETURN '{"status":"conflict"}'; END IF;
        IF p_command->'verified' IS DISTINCT FROM 'true'::jsonb THEN RETURN '{"status":"verify_attendance"}'; END IF;
      END IF;
      IF NOT EXISTS(SELECT 1 FROM public.employee_sessions WHERE token_hash=p_session AND expires_at>clock_timestamp())
      THEN RETURN '{"status":"denied"}'; END IF;
      IF memo.replaces_id IS NOT NULL THEN
        SELECT * INTO prior FROM public.employee_memos WHERE workspace_id=p_workspace AND id=memo.replaces_id FOR UPDATE;
        IF NOT FOUND OR prior.state<>'issued' OR prior.employee_id<>person.id THEN RETURN '{"status":"conflict"}'; END IF;
        UPDATE public.employee_memos SET state='withdrawn',updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=prior.id;
        INSERT INTO public.employee_memo_events(workspace_id,memo_id,kind,actor_id,actor_name)
          VALUES(p_workspace,prior.id,'replaced',p_actor,actor_name);
      END IF;
      UPDATE public.employee_memos SET state='issued',issued_at=clock_timestamp(),updated_at=clock_timestamp(),
       issued_by=p_actor,issuer_name=actor_name,recipient_name=btrim(concat_ws(' ',person.first_name,person.last_name)),
       issued_location=started_with,issued_zone=zone,
       attendance_fingerprint=CASE WHEN memo.category='attendance' THEN p_command->>'attendanceFingerprint' END
       WHERE workspace_id=p_workspace AND id=target;
      event_kind:='issued';
    ELSE
      IF memo.state<>'issued' AND NOT (action='restrict' AND memo.state='withdrawn' AND NOT memo.restricted)
      THEN RETURN '{"status":"conflict"}'; END IF;
      CASE action
        WHEN 'withdraw','restrict' THEN
          IF note_text IS NULL THEN RETURN '{"status":"invalid"}'; END IF;
          UPDATE public.employee_memos SET state='withdrawn',restricted=(action='restrict'),updated_at=clock_timestamp()
           WHERE workspace_id=p_workspace AND id=target;
          event_kind:=CASE WHEN action='restrict' THEN 'restricted' ELSE 'withdrawn' END;
        WHEN 'acknowledge','decline' THEN
          IF EXISTS(SELECT 1 FROM public.employee_memo_events
            WHERE workspace_id=p_workspace AND memo_id=target AND kind IN ('acknowledged','declined'))
          THEN RETURN '{"status":"conflict"}'; END IF;
          IF action='acknowledge' AND memo.category='attendance' THEN
            PERFORM public.nevora_employee_memo_lock_attendance();
            SELECT * INTO check_result FROM public.nevora_employee_memo_attendance(p_workspace,p_actor,memo.incident_date,memo.issued_zone);
            IF check_result.blocked OR check_result.fingerprint IS DISTINCT FROM memo.attendance_fingerprint
            THEN RETURN '{"status":"attendance_hold"}'; END IF;
          END IF;
          event_kind:=CASE WHEN action='acknowledge' THEN 'acknowledged' ELSE 'declined' END;
        WHEN 'respond' THEN
          IF note_text IS NULL THEN RETURN '{"status":"invalid"}'; END IF;
          event_kind:='response';
        WHEN 'view' THEN event_kind:='viewed';
        WHEN 'review' THEN
          IF p_command->>'reviewCursor' IS DISTINCT FROM
              (SELECT coalesce(max(sequence),0)::text FROM public.employee_memo_events
               WHERE workspace_id=p_workspace AND memo_id=target AND kind IN ('response','declined'))
          THEN RETURN '{"status":"conflict"}'; END IF;
          event_kind:='reviewed';
      END CASE;
    END IF;
    IF event_kind IS NOT NULL THEN
      INSERT INTO public.employee_memo_events(workspace_id,memo_id,kind,actor_id,actor_name,note)
       VALUES(p_workspace,target,event_kind,p_actor,actor_name,
        CASE WHEN event_kind IN ('response','withdrawn','restricted') THEN note_text END)
      ON CONFLICT DO NOTHING;
    END IF;
    result:=jsonb_build_object('status','ok','memoId',target);
  END IF;

  INSERT INTO public.employee_memo_operations(workspace_id,actor_id,id,fingerprint,result)
   VALUES(p_workspace,p_actor,p_operation,command_hash,result);
  RETURN result;
EXCEPTION
  WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow
    OR not_null_violation OR check_violation OR string_data_right_truncation THEN RETURN '{"status":"invalid"}';
  WHEN lock_not_available THEN RETURN '{"status":"busy"}';
  WHEN unique_violation THEN RETURN '{"status":"conflict"}';
END;
$$;

REVOKE ALL ON public.employee_memos,public.employee_memo_templates,public.employee_memo_events,public.employee_memo_operations FROM PUBLIC;
REVOKE ALL ON FUNCTION public.nevora_employee_memo_command(text,text,text,uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.nevora_employee_memo_attendance(text,text,date,text) FROM PUBLIC;
DO $grants$
DECLARE app_role name;
BEGIN
  FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
    EXECUTE format('GRANT SELECT ON public.employee_memos, public.employee_memo_templates, public.employee_memo_events TO %I',app_role);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.nevora_employee_memo_command(text,text,text,uuid,jsonb), public.nevora_employee_memo_attendance(text,text,date,text) TO %I',app_role);
  END LOOP;
END;
$grants$;

COMMIT;
