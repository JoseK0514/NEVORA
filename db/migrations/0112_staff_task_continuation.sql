BEGIN;
ALTER TABLE notifications DROP CONSTRAINT notifications_source_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_kind_check CHECK(source_kind IN('SCHEDULE','TIME_OFF','EXCHANGE','CALLOUT','AVAILABILITY','MANAGER_SUMMARY','SELF_TEST','COMMUNICATION','PAYROLL_PREPARATION','PAYROLL_STATEMENT','MISSED_CLOCK_IN','STAFF_TASK'));
-- Preserve original daily evidence. Only untouched days strictly after the
-- company's current business date can follow a revised/stopped template.
ALTER TABLE staff_task_instances ADD COLUMN superseded boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION staff_task_snapshot_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE local_today date;
BEGIN
 IF (NEW.id,NEW.workspace_id,NEW.template_id,NEW.business_date) IS DISTINCT FROM (OLD.id,OLD.workspace_id,OLD.template_id,OLD.business_date)
 THEN RAISE EXCEPTION 'staff_task_snapshot_immutable'; END IF;
 IF (NEW.location_id,NEW.snapshot,NEW.due_at,NEW.reminder_at) IS DISTINCT FROM (OLD.location_id,OLD.snapshot,OLD.due_at,OLD.reminder_at) THEN
  SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO local_today FROM workspaces WHERE id=OLD.workspace_id AND active;
  IF local_today IS NULL OR OLD.business_date<=local_today OR OLD.status NOT IN('OPEN','CANCELLED') OR cardinality(OLD.checked_item_ids)>0
   OR EXISTS(SELECT 1 FROM staff_task_events WHERE task_id=OLD.id AND kind NOT IN('MATERIALIZE','REVISE_FUTURE','ARCHIVE_FUTURE'))
   OR NOT EXISTS(SELECT 1 FROM staff_task_templates t WHERE t.id=OLD.template_id AND t.workspace_id=OLD.workspace_id AND NOT t.archived AND t.draft=NEW.snapshot AND t.location_id=NEW.location_id AND t.assignee_id=NEW.assignee_id)
  THEN RAISE EXCEPTION 'staff_task_snapshot_immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION staff_task_apply(w text, actor text, session_hash text, c jsonb, payload_hash text, plan jsonb, basis jsonb, allowed text[])
RETURNS jsonb LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE
 t staff_task_templates%ROWTYPE; i staff_task_instances%ROWTYPE; old jsonb; after_value jsonb;
 created staff_task_instances%ROWTYPE; op staff_task_operations%ROWTYPE; result jsonb; k text:=c->>'kind'; management boolean;
 template uuid; task uuid; loc text; assignee text; n integer:=0; occurrence jsonb; future staff_task_instances%ROWTYPE; local_today date;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'staff_task_isolation'; END IF;
 SELECT e.role IN('OWNER','MANAGER') INTO management FROM employees e JOIN locations l ON l.id=e.primary_location_id
 JOIN employee_sessions s ON s.employee_id=e.id WHERE e.id=actor AND e.active AND l.workspace_id=w
 AND s.token_hash=staff_task_apply.session_hash AND s.expires_at>clock_timestamp();
 IF management IS NULL THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 IF c ? 'taskId' THEN
  task:=(c->>'taskId')::uuid; SELECT * INTO i FROM staff_task_instances WHERE workspace_id=w AND id=task;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
  template:=i.template_id; loc:=i.location_id; assignee:=i.assignee_id; old:=to_jsonb(i);
 ELSE
  template:=(c->>'templateId')::uuid;
  SELECT * INTO t FROM staff_task_templates WHERE workspace_id=w AND id=template;
  IF k<>'CREATE_TEMPLATE' AND NOT FOUND THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
  loc:=COALESCE(t.location_id,c->'draft'->>'locationId'); assignee:=COALESCE(t.assignee_id,c->'draft'->>'assigneeId'); old:=CASE WHEN t.id IS NULL THEN NULL ELSE to_jsonb(t) END;
 END IF;
 IF NOT(loc=ANY(allowed)) OR (NOT management AND assignee<>actor) THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 IF (k IN('CREATE_TEMPLATE','REVISE_TEMPLATE','ARCHIVE_TEMPLATE','REOPEN','CANCEL','REASSIGN') AND NOT management)
 OR (k IN('CHECK_ITEM','COMPLETE','ACK_REMINDER') AND assignee<>actor) THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 -- Original target identity must still match after acquiring every lock. This
 -- prevents reassignment/location changes from invalidating the lock footprint.
 IF basis IS NOT NULL AND (loc IS DISTINCT FROM basis->>'locationId' OR assignee IS DISTINCT FROM basis->>'assigneeId') THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
 SELECT * INTO op FROM staff_task_operations o WHERE o.workspace_id=w AND o.actor_id=actor AND o.session_hash=staff_task_apply.session_hash AND o.operation_id=(c->>'operationId')::uuid;
 IF FOUND THEN
  IF op.payload_hash<>staff_task_apply.payload_hash THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  RETURN op.result;
 END IF;
 IF k<>'CREATE_TEMPLATE' AND COALESCE(i.revision,t.revision)<>(c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
 IF NOT EXISTS(SELECT 1 FROM locations WHERE id=loc AND workspace_id=w AND active) THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 IF k IN('CREATE_TEMPLATE','REVISE_TEMPLATE') THEN loc:=c->'draft'->>'locationId'; assignee:=c->'draft'->>'assigneeId'; END IF;
 IF k='REASSIGN' THEN assignee:=c->>'assigneeId'; END IF;
 IF k IN('CREATE_TEMPLATE','REVISE_TEMPLATE','SYNC_TEMPLATE','REASSIGN') THEN
  IF NOT(loc=ANY(allowed)) OR NOT EXISTS(SELECT 1 FROM employees e JOIN locations home ON home.id=e.primary_location_id JOIN locations target ON target.id=loc
   WHERE e.id=assignee AND e.active AND home.workspace_id=w AND target.workspace_id=w AND target.active
   AND(e.primary_location_id=loc OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=loc))) THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 END IF;
 SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO local_today FROM workspaces WHERE id=w AND active;
 IF local_today IS NULL THEN RAISE EXCEPTION 'staff_task_denied'; END IF;
 IF k='CREATE_TEMPLATE' THEN
  IF t.id IS NOT NULL THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  INSERT INTO staff_task_templates(id,workspace_id,location_id,assignee_id,draft,next_date) VALUES(template,w,loc,assignee,c->'draft',(c->'draft'->'schedule'->>'startDate')::date) RETURNING * INTO t;
 ELSIF k='REVISE_TEMPLATE' THEN
  IF t.archived THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  UPDATE staff_task_templates SET draft=c->'draft',location_id=loc,assignee_id=assignee,revision=revision+1,
   next_date=(plan->>'nextDate')::date
   WHERE id=template AND workspace_id=w RETURNING * INTO t;
 ELSIF k='ARCHIVE_TEMPLATE' THEN
  UPDATE staff_task_templates SET archived=true,revision=revision+1 WHERE id=template AND workspace_id=w RETURNING * INTO t;
 ELSIF k='SYNC_TEMPLATE' THEN
  IF t.archived THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  IF t.next_date::text IS DISTINCT FROM basis->>'nextDate' OR t.draft IS DISTINCT FROM basis->'draft' THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  IF jsonb_array_length(plan->'occurrences')>31 THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  FOR occurrence IN SELECT value FROM jsonb_array_elements(plan->'occurrences') LOOP
   INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at,reminder_at)
    VALUES(gen_random_uuid(),w,template,(occurrence->>'businessDate')::date,loc,assignee,t.draft,(occurrence->>'dueAt')::timestamptz,(occurrence->>'reminderAt')::timestamptz) ON CONFLICT(workspace_id,template_id,business_date) DO NOTHING RETURNING * INTO created;
   IF FOUND THEN n:=n+1;
    INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data) VALUES(gen_random_uuid(),w,template,created.id,actor,'MATERIALIZE',jsonb_build_object('before',NULL,'after',to_jsonb(created)));
   END IF;
  END LOOP;
  UPDATE staff_task_templates SET next_date=(plan->>'nextDate')::date,revision=revision+1 WHERE id=template AND workspace_id=w RETURNING * INTO t;
 ELSE
  IF i.superseded THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  IF k IN('CHECK_ITEM','COMPLETE','REASSIGN') AND i.status IN('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  IF k='CHECK_ITEM' THEN
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(i.snapshot->'checklist') x WHERE x->>'id'=c->>'itemId') THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
   IF (c->>'checked')::boolean THEN i.checked_item_ids:=ARRAY(SELECT DISTINCT x FROM unnest(i.checked_item_ids||ARRAY[c->>'itemId']) x ORDER BY x);
   ELSE i.checked_item_ids:=array_remove(i.checked_item_ids,c->>'itemId'); END IF;
   i.status:=CASE WHEN cardinality(i.checked_item_ids)>0 THEN 'IN_PROGRESS' ELSE 'OPEN' END;
  ELSIF k='COMPLETE' THEN
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(i.snapshot->'checklist') x WHERE NOT(x->>'id'=ANY(i.checked_item_ids))) THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
   i.status:='COMPLETED'; i.completed_by:=actor; i.completed_at:=clock_timestamp();
  ELSIF k='REOPEN' THEN
   IF i.status NOT IN('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
   i.status:='OPEN'; i.checked_item_ids:='{}'; i.completed_by:=NULL; i.completed_at:=NULL; i.reminder_generation:=i.reminder_generation+1;
  ELSIF k='CANCEL' THEN i.status:='CANCELLED'; i.completed_by:=NULL; i.completed_at:=NULL;
  ELSIF k='REASSIGN' THEN i.assignee_id:=assignee; i.status:='OPEN'; i.checked_item_ids:='{}'; i.reminder_generation:=i.reminder_generation+1;
  ELSIF k='ACK_REMINDER' THEN
   IF i.status IN('COMPLETED','CANCELLED') OR COALESCE(i.reminder_at,i.due_at)>clock_timestamp() THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
   INSERT INTO staff_task_reminder_acks(workspace_id,task_id,generation,employee_id) VALUES(w,task,i.reminder_generation,actor) ON CONFLICT DO NOTHING;
  ELSIF k<>'COMMENT' THEN RAISE EXCEPTION 'staff_task_conflict'; END IF;
  IF k<>'ACK_REMINDER' THEN i.revision:=i.revision+1; END IF;
  UPDATE staff_task_instances SET assignee_id=i.assignee_id,checked_item_ids=i.checked_item_ids,status=i.status,completed_by=i.completed_by,completed_at=i.completed_at,reminder_generation=i.reminder_generation,revision=i.revision WHERE workspace_id=w AND id=task;
 END IF;
 IF k IN('REVISE_TEMPLATE','ARCHIVE_TEMPLATE') THEN
  FOR future IN SELECT * FROM staff_task_instances x WHERE x.workspace_id=w AND x.template_id=template
   AND x.business_date>local_today AND x.status IN('OPEN','CANCELLED') AND cardinality(x.checked_item_ids)=0
   AND NOT EXISTS(SELECT 1 FROM staff_task_events ev WHERE ev.workspace_id=w AND ev.task_id=x.id AND ev.kind NOT IN('MATERIALIZE','REVISE_FUTURE','ARCHIVE_FUTURE'))
   ORDER BY x.business_date,x.id FOR UPDATE LOOP
   SELECT value INTO occurrence FROM jsonb_array_elements(COALESCE(plan->'occurrences','[]'::jsonb)) WHERE value->>'businessDate'=future.business_date::text;
   IF k='REVISE_TEMPLATE' AND occurrence IS NOT NULL THEN
    UPDATE staff_task_instances SET snapshot=t.draft,location_id=t.location_id,assignee_id=t.assignee_id,
     due_at=(occurrence->>'dueAt')::timestamptz,reminder_at=(occurrence->>'reminderAt')::timestamptz,
     status='OPEN',superseded=false,revision=revision+1,reminder_generation=reminder_generation+1 WHERE id=future.id RETURNING * INTO created;
   ELSE
    UPDATE staff_task_instances SET status='CANCELLED',superseded=true,revision=revision+1 WHERE id=future.id RETURNING * INTO created;
   END IF;
   INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data)
    VALUES(gen_random_uuid(),w,template,future.id,actor,CASE WHEN k='REVISE_TEMPLATE' THEN 'REVISE_FUTURE' ELSE 'ARCHIVE_FUTURE' END,jsonb_build_object('before',to_jsonb(future),'after',to_jsonb(created)));
  END LOOP;
  IF k='REVISE_TEMPLATE' THEN
   FOR occurrence IN SELECT value FROM jsonb_array_elements(plan->'occurrences') LOOP
    INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at,reminder_at)
     VALUES(gen_random_uuid(),w,template,(occurrence->>'businessDate')::date,loc,assignee,t.draft,(occurrence->>'dueAt')::timestamptz,(occurrence->>'reminderAt')::timestamptz)
     ON CONFLICT(workspace_id,template_id,business_date) DO NOTHING RETURNING * INTO created;
    IF FOUND THEN
     INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data) VALUES(gen_random_uuid(),w,template,created.id,actor,'MATERIALIZE',jsonb_build_object('before',NULL,'after',to_jsonb(created)));
    END IF;
   END LOOP;
  END IF;
 END IF;
 after_value:=CASE WHEN task IS NULL THEN to_jsonb(t) ELSE to_jsonb(i) END;
 INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data) VALUES(gen_random_uuid(),w,template,task,actor,k,jsonb_build_object('before',old,'after',after_value)||CASE WHEN k='COMMENT' THEN jsonb_build_object('body',c->>'body') ELSE '{}'::jsonb END);
 result:=jsonb_build_object('status','committed','operationId',c->>'operationId','templateId',template,'revision',COALESCE(i.revision,t.revision));
 IF task IS NOT NULL THEN result:=result||jsonb_build_object('taskId',task); END IF;
 IF k='SYNC_TEMPLATE' THEN result:=result||jsonb_build_object('createdCount',n,'nextDate',t.next_date,'more',plan->'more'); END IF;
 INSERT INTO staff_task_operations(workspace_id,actor_id,session_hash,operation_id,payload_hash,template_id,task_id,result) VALUES(w,actor,staff_task_apply.session_hash,(c->>'operationId')::uuid,staff_task_apply.payload_hash,template,task,result);
 RETURN result;
END $$;
-- Internal scheduler entry point. The configured company worker supplies no
-- invented employee session. Each batch rechecks live company/assignee authority.
CREATE FUNCTION staff_task_continue(w text, template uuid, expected integer, plan jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE t staff_task_templates%ROWTYPE; occurrence jsonb; created staff_task_instances%ROWTYPE; actor text; n integer:=0; local_today date;
BEGIN
 SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO local_today FROM workspaces WHERE id=w AND active AND singleton FOR SHARE;
 SELECT * INTO t FROM staff_task_templates WHERE workspace_id=w AND id=template FOR UPDATE;
 IF local_today IS NULL OR t.id IS NULL OR t.archived OR t.revision<>expected THEN RETURN 0; END IF;
 IF NOT EXISTS(SELECT 1 FROM employees e JOIN locations home ON home.id=e.primary_location_id JOIN locations l ON l.id=t.location_id
  WHERE e.id=t.assignee_id AND e.active AND home.workspace_id=w AND l.workspace_id=w AND l.active
  AND(e.primary_location_id=l.id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id))) THEN RETURN 0; END IF;
 IF jsonb_array_length(plan->'occurrences')>31 OR EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'occurrences') x WHERE (x->>'businessDate')::date<local_today OR (x->>'businessDate')::date>local_today+30) THEN RAISE EXCEPTION 'staff_task_plan_invalid'; END IF;
 SELECT actor_id INTO actor FROM staff_task_events WHERE workspace_id=w AND template_id=template AND kind='CREATE_TEMPLATE' ORDER BY created_at,id LIMIT 1;
 IF actor IS NULL THEN RETURN 0; END IF;
 FOR occurrence IN SELECT value FROM jsonb_array_elements(plan->'occurrences') LOOP
  INSERT INTO staff_task_instances(id,workspace_id,template_id,business_date,location_id,assignee_id,snapshot,due_at,reminder_at)
   VALUES(gen_random_uuid(),w,template,(occurrence->>'businessDate')::date,t.location_id,t.assignee_id,t.draft,(occurrence->>'dueAt')::timestamptz,(occurrence->>'reminderAt')::timestamptz)
   ON CONFLICT(workspace_id,template_id,business_date) DO NOTHING RETURNING * INTO created;
  IF FOUND THEN n:=n+1;
   INSERT INTO staff_task_events(id,workspace_id,template_id,task_id,actor_id,kind,data) VALUES(gen_random_uuid(),w,template,created.id,actor,'MATERIALIZE',jsonb_build_object('before',NULL,'after',to_jsonb(created),'trigger','SCHEDULED'));
  END IF;
 END LOOP;
 UPDATE staff_task_templates SET next_date=(plan->>'nextDate')::date,revision=revision+1 WHERE id=template AND workspace_id=w;
 RETURN n;
END $$;
DO $worker_upgrade$
DECLARE worker_role text;
BEGIN
 SELECT login_role::text INTO worker_role FROM onboarding_runtime_roles WHERE kind='WORKER';
 IF FOUND THEN
  -- Historical dedicated-company bootstrap recorded a 20-hex NOLOGIN worker.
  -- Its legacy adapter runs as APP; do not activate or grant this inactive role.
  IF worker_role ~ '^nv_worker_[a-f0-9]{20}$' AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=worker_role AND NOT rolcanlogin) THEN RETURN; END IF;
  IF worker_role !~ '^nv_worker_[a-f0-9]{24}$' OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=worker_role) THEN RAISE EXCEPTION 'staff_task_worker_role_invalid'; END IF;
  EXECUTE format('GRANT SELECT ON staff_task_templates,staff_task_instances,staff_task_events,staff_task_reminder_acks TO %I',worker_role);
  EXECUTE format('GRANT INSERT ON staff_task_instances,staff_task_events TO %I',worker_role);
  EXECUTE format('GRANT UPDATE(next_date,revision) ON staff_task_templates TO %I',worker_role);
 END IF;
END $worker_upgrade$;
COMMIT;
