BEGIN;
-- Keep the original release hold everywhere except an explicitly approved Fuel database.
-- Installing this migration does not approve any workspace.
CREATE TABLE public.nevora_fuel_communications_preview_approval (
  workspace_id text PRIMARY KEY REFERENCES public.workspaces(id)
    CHECK (workspace_id = 'e0705dd9-1cf1-44c3-95ee-a6f607982b36'),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approved_by name NOT NULL DEFAULT current_user
);
REVOKE ALL ON public.nevora_fuel_communications_preview_approval FROM PUBLIC;

-- Read only the activation receipt. Runtime roles cannot change or read the receipt itself.
CREATE FUNCTION public.nevora_fuel_communications_preview(p_workspace text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT current_database() = 'fuel_demo_20261201' AND EXISTS (
    SELECT 1
    FROM public.nevora_fuel_communications_preview_approval approval
    JOIN public.workspaces workspace ON workspace.id = approval.workspace_id
    WHERE workspace.active AND workspace.singleton
      AND (p_workspace IS NULL OR workspace.id = p_workspace)
  )
$$;
REVOKE ALL ON FUNCTION public.nevora_fuel_communications_preview(text) FROM PUBLIC;

DO $$ DECLARE app_role text; BEGIN
  SELECT login_role::text INTO app_role FROM public.onboarding_runtime_roles WHERE kind='APP';
  IF app_role IS NOT NULL THEN
    IF app_role !~ '^nv_app_[a-f0-9]{24}$' OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_roles WHERE rolname=app_role AND NOT rolsuper AND NOT rolcreaterole
        AND NOT rolcreatedb AND NOT rolbypassrls
    ) THEN RAISE EXCEPTION 'fuel_communications_runtime_role_invalid'; END IF;
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.nevora_fuel_communications_preview(text) TO %I', app_role);
  END IF;
END $$;

-- Forward replacement of the invoker command. Its existing session, membership,
-- revision and operation receipt checks stay in the same function.
CREATE OR REPLACE FUNCTION public.conversation_apply(w text,p text,s text,c jsonb,h text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r conversations%ROWTYPE; m conversation_members%ROWTYPE; prior conversation_operations%ROWTYPE;
 op uuid:=(c->>'operationId')::uuid; cid uuid:=(c->>'conversationId')::uuid; kind text:=c->>'kind';
 people text[]; target text; key text; ord bigint; n bigint; receipt jsonb;
BEGIN
 IF NOT COALESCE((inet_server_addr() IN('127.0.0.1'::inet,'::1'::inet)
 AND current_database() ~ '^(nevora_foundation_test_|nevora_exchange_test_|fuel_phase3_test_)[a-z0-9_]+$'
 AND EXISTS(SELECT 1 FROM pg_database WHERE datname=current_database() AND shobj_description(oid,'pg_database') ~ '^fuel-phase3-disposable:[a-f0-9-]{36}$')) OR public.nevora_fuel_communications_preview(w),false) THEN RAISE EXCEPTION 'conversation_activation_held'; END IF;
 IF NOT EXISTS(SELECT 1 FROM employee_sessions es JOIN employees e ON e.id=es.employee_id WHERE es.token_hash=s AND e.id=p AND e.active AND es.expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
 SELECT * INTO prior FROM conversation_operations WHERE workspace_id=w AND actor_id=p AND session_hash=s AND operation_id=op;
 IF FOUND THEN
  SELECT * INTO r FROM conversations WHERE workspace_id=w AND id=prior.conversation_id;
  IF NOT conversation_member_allowed(w,p,r.id,prior.membership_epoch) AND NOT(prior.receipt->>'kind'='LEAVE' AND conversation_person_allowed(w,p,r.location_id) AND EXISTS(SELECT 1 FROM conversation_members lm JOIN operational_subject_versions lv ON lv.workspace_id=lm.workspace_id AND lv.employee_id=lm.employee_id WHERE lm.workspace_id=w AND lm.conversation_id=r.id AND lm.epoch=prior.membership_epoch AND lm.employee_id=p AND lm.role_generation=lv.generation)) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  IF prior.payload_hash<>h THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
  RETURN prior.receipt;
 END IF;
 IF kind IN('CREATE_DIRECT','CREATE_GROUP') THEN
  IF NOT conversation_person_allowed(w,p,c->>'locationId') THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  IF kind='CREATE_GROUP' AND NOT EXISTS(SELECT 1 FROM employees WHERE id=p AND role IN('OWNER','MANAGER')) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  people:=CASE WHEN kind='CREATE_DIRECT' THEN ARRAY[p,c->>'peerId'] ELSE ARRAY[p]||ARRAY(SELECT jsonb_array_elements_text(c->'memberIds')) END;
  IF cardinality(people)<2 OR cardinality(people)>20 OR cardinality(people)<>(SELECT count(DISTINCT x) FROM unnest(people)x) OR EXISTS(SELECT 1 FROM unnest(people)x WHERE NOT conversation_person_allowed(w,x,c->>'locationId')) OR NOT conversation_topic_allowed(w,p,c->>'locationId',c->'context'->>'kind',c->'context'->>'id') THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  IF kind='CREATE_DIRECT' THEN
   SELECT encode(sha256(convert_to(jsonb_build_array(c->>'locationId',c->'context',(SELECT jsonb_agg(jsonb_build_array(v.employee_id,v.generation) ORDER BY v.employee_id) FROM operational_subject_versions v WHERE v.workspace_id=w AND v.employee_id=ANY(people)))::text,'UTF8')),'hex') INTO key;
   SELECT * INTO r FROM conversations WHERE workspace_id=w AND direct_key=key;
  END IF;
  IF r.id IS NULL THEN
   INSERT INTO conversation_streams(workspace_id) VALUES(w) ON CONFLICT DO NOTHING;
   UPDATE conversation_streams SET last_order=last_order+1 WHERE workspace_id=w RETURNING last_order INTO ord;
   INSERT INTO conversations(id,workspace_id,location_id,kind,title,direct_key,topic_kind,topic_id,created_order)
    VALUES(cid,w,c->>'locationId',CASE kind WHEN 'CREATE_DIRECT' THEN 'DIRECT' ELSE 'GROUP' END,c->>'title',key,c->'context'->>'kind',c->'context'->>'id',ord) RETURNING * INTO r;
   INSERT INTO conversation_members(workspace_id,conversation_id,employee_id,role_generation,joined_after)
    SELECT w,r.id,v.employee_id,v.generation,0 FROM operational_subject_versions v WHERE v.workspace_id=w AND v.employee_id=ANY(people);
  ELSIF NOT conversation_member_allowed(w,p,r.id) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  SELECT * INTO m FROM conversation_members WHERE workspace_id=w AND conversation_id=r.id AND employee_id=p AND ended_at IS NULL;
 ELSE
  SELECT * INTO r FROM conversations WHERE workspace_id=w AND id=cid;
  IF NOT FOUND OR NOT conversation_member_allowed(w,p,cid,(c->>'membershipEpoch')::uuid) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
  SELECT * INTO m FROM conversation_members WHERE epoch=(c->>'membershipEpoch')::uuid;
  IF r.revision<>(c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
  IF kind='SEND' THEN
   IF r.archived OR EXISTS(SELECT 1 FROM conversation_members cm JOIN operational_subject_versions v ON v.workspace_id=cm.workspace_id AND v.employee_id=cm.employee_id WHERE cm.workspace_id=w AND cm.conversation_id=r.id AND cm.ended_at IS NULL AND(cm.role_generation<>v.generation OR NOT conversation_person_allowed(w,cm.employee_id,r.location_id))) THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
   UPDATE conversation_streams SET last_order=last_order+1 WHERE workspace_id=w RETURNING last_order INTO ord;
   UPDATE conversations SET last_sequence=last_sequence+1 WHERE id=r.id RETURNING * INTO r;
   INSERT INTO conversation_messages(id,workspace_id,conversation_id,sequence,stream_order,author_id,author_epoch,body) VALUES((c->>'messageId')::uuid,w,r.id,r.last_sequence,ord,p,m.epoch,c->>'body');
  ELSIF kind='MARK_READ' THEN
   n:=(c->>'throughSequence')::bigint;
   IF n>r.last_sequence OR n<m.joined_after THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
   UPDATE conversation_members SET read_through=greatest(read_through,n) WHERE epoch=m.epoch;
  ELSIF kind='SET_MUTED' THEN UPDATE conversation_members SET muted=(c->>'muted')::boolean WHERE epoch=m.epoch;
  ELSE
   IF r.kind<>'GROUP' THEN RAISE EXCEPTION 'conversation_denied'; END IF;
   IF kind<>'LEAVE' AND NOT EXISTS(SELECT 1 FROM employees WHERE id=p AND role IN('OWNER','MANAGER')) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
   IF kind='ADD_MEMBER' THEN
    target:=c->>'employeeId';
    IF NOT conversation_person_allowed(w,target,r.location_id) THEN RAISE EXCEPTION 'conversation_denied'; END IF;
    IF conversation_member_allowed(w,target,r.id) OR(SELECT count(*) FROM conversation_members WHERE workspace_id=w AND conversation_id=r.id AND ended_at IS NULL)>=20 THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
    UPDATE conversation_members SET ended_at=clock_timestamp() WHERE workspace_id=w AND conversation_id=r.id AND employee_id=target AND ended_at IS NULL;
    INSERT INTO conversation_members(workspace_id,conversation_id,employee_id,role_generation,joined_after,read_through) SELECT w,r.id,target,generation,r.last_sequence,r.last_sequence FROM operational_subject_versions WHERE workspace_id=w AND employee_id=target;
   ELSIF kind IN('REMOVE_MEMBER','LEAVE') THEN
    target:=CASE kind WHEN 'LEAVE' THEN p ELSE c->>'employeeId' END;
    IF kind='REMOVE_MEMBER' AND target=p THEN RAISE EXCEPTION 'conversation_denied'; END IF;
    IF kind='LEAVE' AND EXISTS(SELECT 1 FROM employees WHERE id=p AND role IN('OWNER','MANAGER')) AND NOT EXISTS(SELECT 1 FROM conversation_members cm JOIN employees e ON e.id=cm.employee_id WHERE cm.workspace_id=w AND cm.conversation_id=r.id AND cm.employee_id<>p AND e.role IN('OWNER','MANAGER') AND conversation_member_allowed(w,e.id,r.id,cm.epoch)) THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
    UPDATE conversation_members SET ended_at=clock_timestamp() WHERE workspace_id=w AND conversation_id=r.id AND employee_id=target AND ended_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'conversation_conflict'; END IF;
   ELSIF kind='RENAME_GROUP' THEN UPDATE conversations SET title=c->>'title' WHERE id=r.id;
   ELSIF kind='SET_ARCHIVED' THEN UPDATE conversations SET archived=(c->>'archived')::boolean WHERE id=r.id;
   ELSE RAISE EXCEPTION 'conversation_invalid'; END IF;
   UPDATE conversations SET revision=revision+1 WHERE id=r.id RETURNING * INTO r;
  END IF;
 END IF;
 receipt:=jsonb_build_object('status','committed','operationId',op,'kind',kind,'conversationId',r.id,'requestedConversationId',cid,'revision',r.revision,'membershipEpoch',m.epoch);
 IF kind='SEND' THEN receipt:=receipt||jsonb_build_object('messageId',c->>'messageId','sequence',r.last_sequence::text); END IF;
 INSERT INTO conversation_events(workspace_id,conversation_id,actor_id,kind,data) VALUES(w,r.id,p,kind,jsonb_build_object('revision',r.revision,'target',c->>'employeeId'));
 INSERT INTO conversation_operations(workspace_id,actor_id,session_hash,operation_id,payload_hash,conversation_id,membership_epoch,receipt) VALUES(w,p,s,op,h,r.id,m.epoch,receipt);
 RETURN receipt;
END $$;
COMMIT;
