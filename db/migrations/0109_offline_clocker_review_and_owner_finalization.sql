BEGIN;

ALTER TABLE public.timecard_revisions
 DROP CONSTRAINT timecard_revision_own_change,
 ADD CONSTRAINT timecard_revision_own_change
  CHECK (own_change = (employee_id=actor_employee_id) AND (NOT own_change OR action IN ('APPROVE','FINALIZE')));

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
  IF p_actor=p_employee AND (p_action IS DISTINCT FROM 'APPROVE' AND p_action IS DISTINCT FROM 'FINALIZE'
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

-- An Owner's review decision is separate from the punch and never changes hours.
CREATE TABLE public.clocker_offline_review_resolutions (
 workspace_id text NOT NULL REFERENCES public.workspaces(id),
 device_id text NOT NULL,
 command_id uuid NOT NULL,
 operation_id uuid NOT NULL,
 actor_employee_id text NOT NULL REFERENCES public.employees(id),
 decision text NOT NULL CHECK(decision IN ('RESOLVED','DISMISSED')),
 resolved_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK(isfinite(resolved_at)),
 PRIMARY KEY(device_id,command_id),
 UNIQUE(workspace_id,operation_id),
 FOREIGN KEY(device_id,command_id) REFERENCES public.clocker_offline_punches(device_id,command_id)
);
CREATE INDEX clocker_offline_review_history
 ON public.clocker_offline_review_resolutions(workspace_id,resolved_at DESC,command_id,device_id);
CREATE FUNCTION public.nevora_guard_offline_clocker_review_resolution() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT public.nevora_active_workspace_owner(NEW.actor_employee_id,NEW.workspace_id)
   OR NOT EXISTS(SELECT 1 FROM public.clocker_offline_punches
     WHERE device_id=NEW.device_id AND command_id=NEW.command_id AND workspace_id=NEW.workspace_id AND outcome='review_required')
 THEN RAISE EXCEPTION 'clocker_offline_review_denied'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER clocker_offline_review_owner BEFORE INSERT ON public.clocker_offline_review_resolutions
 FOR EACH ROW EXECUTE FUNCTION public.nevora_guard_offline_clocker_review_resolution();
CREATE TRIGGER clocker_offline_review_immutable BEFORE UPDATE OR DELETE ON public.clocker_offline_review_resolutions
 FOR EACH ROW EXECUTE FUNCTION public.nevora_immutable_ledger();
CREATE TRIGGER clocker_offline_review_no_truncate BEFORE TRUNCATE ON public.clocker_offline_review_resolutions
 FOR EACH STATEMENT EXECUTE FUNCTION public.nevora_immutable_ledger();

REVOKE ALL ON TABLE public.clocker_offline_review_resolutions FROM PUBLIC;
DO $grants$
DECLARE app_role text;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON public.clocker_offline_review_resolutions TO %I',app_role);
 END LOOP;
END;
$grants$;

COMMIT;
