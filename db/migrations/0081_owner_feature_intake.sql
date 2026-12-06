BEGIN;
-- Owners can stop new requests while the team finishes previously opened requests.
CREATE OR REPLACE FUNCTION nevora_set_workspace_presentation(p_operation uuid,p_workspace text,p_actor text,p_expected integer,p_settings jsonb,p_hash text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE prior nevora_workspace_presentation_revisions%ROWTYPE; latest nevora_workspace_presentation_revisions%ROWTYPE; saved nevora_workspace_presentation_revisions%ROWTYPE;
 before_settings jsonb; changes jsonb; logo text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM employees WHERE id=p_actor AND active AND role='OWNER') OR NOT EXISTS(SELECT 1 FROM workspaces WHERE id=p_workspace AND active) THEN RAISE EXCEPTION 'workspace_presentation_access_denied'; END IF;
 IF p_expected IS NULL OR p_expected<0 OR p_expected>2147483646 OR p_operation IS NULL OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' OR p_settings IS NULL OR jsonb_typeof(p_settings)<>'object' OR p_settings->>'version' IS DISTINCT FROM '1' OR jsonb_typeof(p_settings->'brand') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'workspace_presentation_invalid'; END IF;
 IF p_settings ? 'words' AND (jsonb_typeof(p_settings->'words')<>'object' OR (p_settings#>>'{words,preset}') IS NULL OR (p_settings#>>'{words,preset}') NOT IN ('standard','retail','restaurant','field','care')) THEN RAISE EXCEPTION 'workspace_presentation_invalid'; END IF;
 IF p_settings ? 'modules' AND (jsonb_typeof(p_settings->'modules')<>'object' OR jsonb_typeof(p_settings#>'{modules,disabled}') IS DISTINCT FROM 'array'
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_settings#>'{modules,disabled}') m WHERE jsonb_typeof(m)<>'string' OR m#>>'{}' NOT IN ('timeOff','marketplace','updates','payStatements','breaks'))) THEN RAISE EXCEPTION 'workspace_presentation_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('workspace-presentation:'||p_workspace,0));
 SELECT * INTO prior FROM nevora_workspace_presentation_revisions WHERE operation_id=p_operation;
 IF FOUND THEN
  IF prior.workspace_id<>p_workspace OR prior.actor_employee_id<>p_actor OR prior.command_hash<>p_hash OR prior.settings<>p_settings THEN RAISE EXCEPTION 'workspace_presentation_conflict'; END IF;
  RETURN jsonb_build_object('state','saved','operationId',prior.operation_id::text,'revision',prior.revision,'changedAt',prior.changed_at::text,'changedKeys',prior.changed_keys);
 END IF;
 logo=p_settings#>>'{brand,logoAssetId}';
 IF logo IS NOT NULL AND NOT EXISTS(SELECT 1 FROM nevora_workspace_presentation_assets a WHERE a.id::text=logo AND a.workspace_id=p_workspace) THEN RAISE EXCEPTION 'workspace_presentation_access_denied'; END IF;
 SELECT * INTO latest FROM nevora_workspace_presentation_revisions WHERE workspace_id=p_workspace ORDER BY revision DESC LIMIT 1;
 IF COALESCE(latest.revision,0)<>p_expected THEN RAISE EXCEPTION 'workspace_presentation_conflict'; END IF;
 before_settings=COALESCE(latest.settings,'{"version":1,"brand":{}}'::jsonb);
 WITH paths AS(SELECT section||'.'||field AS path,section,field FROM (SELECT unnest(ARRAY['brand','words','modules']) AS section) sections CROSS JOIN LATERAL (
  SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(before_settings->section)='object' THEN before_settings->section ELSE '{}'::jsonb END) AS field
  UNION SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(p_settings->section)='object' THEN p_settings->section ELSE '{}'::jsonb END)
 ) fields)
 SELECT COALESCE(jsonb_agg(path ORDER BY path),'[]'::jsonb) INTO changes FROM paths WHERE before_settings#>ARRAY[section,field] IS DISTINCT FROM p_settings#>ARRAY[section,field];
 INSERT INTO nevora_workspace_presentation_revisions(operation_id,workspace_id,revision,actor_employee_id,command_hash,previous_settings,settings,changed_keys)
 VALUES(p_operation,p_workspace,p_expected+1,p_actor,p_hash,before_settings,p_settings,changes) RETURNING * INTO saved;
 RETURN jsonb_build_object('state','saved','operationId',saved.operation_id::text,'revision',saved.revision,'changedAt',saved.changed_at::text,'changedKeys',saved.changed_keys);
END; $$;
REVOKE ALL ON FUNCTION nevora_set_workspace_presentation(uuid,text,text,integer,jsonb,text) FROM PUBLIC;

-- A concurrent creation and an Owner's change serialize on the same workspace.
-- AFTER INSERT also permits exact retries that return an existing row.
CREATE FUNCTION nevora_guard_feature_intake() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE company text; disabled jsonb;
BEGIN
 SELECT id INTO STRICT company FROM workspaces WHERE active;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('workspace-presentation:' || company, 0));
 SELECT settings#>'{modules,disabled}' INTO disabled FROM nevora_workspace_presentation_revisions
 WHERE workspace_id=company ORDER BY revision DESC LIMIT 1;
 IF disabled ? TG_ARGV[0] THEN RAISE EXCEPTION 'feature_intake_closed:%', TG_ARGV[0]; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION nevora_guard_feature_intake() FROM PUBLIC;
CREATE TRIGGER time_off_feature_intake AFTER INSERT ON time_off_requests
 FOR EACH ROW EXECUTE FUNCTION nevora_guard_feature_intake('timeOff');
CREATE TRIGGER callout_feature_intake AFTER INSERT ON shift_callouts
 FOR EACH ROW EXECUTE FUNCTION nevora_guard_feature_intake('marketplace');
-- Approving an existing callout may generate its linked coverage request.
CREATE TRIGGER exchange_feature_intake AFTER INSERT ON shift_exchanges
 FOR EACH ROW WHEN (NEW.linked_callout_id IS NULL) EXECUTE FUNCTION nevora_guard_feature_intake('marketplace');
CREATE TRIGGER open_shift_feature_intake AFTER INSERT ON manager_open_shifts
 FOR EACH ROW EXECUTE FUNCTION nevora_guard_feature_intake('marketplace');
COMMIT;
