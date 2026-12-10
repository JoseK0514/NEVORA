BEGIN;

-- Company-wide updates snapshot every current Employee/Lead once. The
-- location and assignment receipt rules remain in force for the older scopes.
ALTER TABLE communication_revisions
  ALTER COLUMN location_id DROP NOT NULL,
  DROP CONSTRAINT communication_revisions_scope_kind_check,
  ADD CONSTRAINT communication_revisions_scope_kind_check CHECK(scope_kind IN('TODAYS_TEAM','LOCATION','SHIFT','COMPANY')),
  DROP CONSTRAINT communication_revisions_check,
  ADD CONSTRAINT communication_revisions_scope_terms CHECK(
    (scope_kind='COMPANY' AND type='OPERATIONAL_UPDATE' AND location_id IS NULL AND business_date IS NULL
      AND source_shift_id IS NULL AND assignment_episode_id IS NULL AND terms_fingerprint IS NULL)
    OR (location_id IS NOT NULL AND (
      (scope_kind='TODAYS_TEAM' AND business_date IS NOT NULL AND source_shift_id IS NULL AND assignment_episode_id IS NULL AND terms_fingerprint IS NULL)
      OR (scope_kind='LOCATION' AND business_date IS NULL AND source_shift_id IS NULL AND assignment_episode_id IS NULL AND terms_fingerprint IS NULL)
      OR (scope_kind='SHIFT' AND business_date IS NULL AND source_shift_id IS NOT NULL AND assignment_episode_id IS NOT NULL
        AND terms_fingerprint IS NOT NULL AND length(source_shift_id) BETWEEN 1 AND 200 AND length(assignment_episode_id) BETWEEN 1 AND 200
        AND length(terms_fingerprint) BETWEEN 1 AND 200)
    ))
  );

ALTER TABLE communication_recipients
  ALTER COLUMN location_id DROP NOT NULL,
  DROP CONSTRAINT communication_recipients_grant_kind_check,
  ADD CONSTRAINT communication_recipients_grant_kind_check CHECK(grant_kind IN('COMPANY','LOCATION','ASSIGNMENT')),
  DROP CONSTRAINT communication_recipients_check,
  ADD CONSTRAINT communication_recipients_grant_terms CHECK(
    (grant_kind IN ('COMPANY','LOCATION') AND (location_id IS NULL)=(grant_kind='COMPANY')
      AND source_shift_id IS NULL AND assignment_episode_id IS NULL AND terms_fingerprint IS NULL)
    OR (grant_kind='ASSIGNMENT' AND location_id IS NOT NULL AND source_shift_id IS NOT NULL
      AND assignment_episode_id IS NOT NULL AND terms_fingerprint IS NOT NULL AND length(source_shift_id) BETWEEN 1 AND 200
      AND length(assignment_episode_id) BETWEEN 1 AND 200 AND length(terms_fingerprint) BETWEEN 1 AND 200)
  );

CREATE OR REPLACE FUNCTION communication_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r communication_revisions%ROWTYPE; c communications%ROWTYPE; h integer; actor text;
BEGIN
 IF TG_TABLE_NAME='communications' THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'communication_history_immutable'; END IF;
  -- Author eligibility is a creation-time fact; later deactivation or relocation
  -- must not invalidate immutable history. New revision/lifecycle actors retain
  -- their current eligibility guards; protected commands own session authority.
  IF TG_OP='INSERT' AND NOT communication_same_workspace(NEW.author_employee_id,NEW.workspace_id) THEN RAISE EXCEPTION 'communication_actor_workspace'; END IF;
  IF TG_OP='INSERT' AND NEW.state<>'DRAFT' THEN RAISE EXCEPTION 'communication_stage_required'; END IF;
  IF TG_OP='UPDATE' THEN
   IF (NEW.id,NEW.workspace_id,NEW.author_employee_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.workspace_id,OLD.author_employee_id,OLD.created_at) OR OLD.state='WITHDRAWN' OR NEW.state='DRAFT' THEN RAISE EXCEPTION 'communication_identity_immutable'; END IF;
   SELECT * INTO r FROM communication_revisions WHERE workspace_id=NEW.workspace_id AND communication_id=NEW.id AND id=NEW.head_revision_id;
   IF r.id IS NULL OR r.published_at IS NULL THEN RAISE EXCEPTION 'communication_published_head_required'; END IF;
   IF NEW.state='WITHDRAWN' AND (OLD.state<>'PUBLISHED' OR NEW.head_revision_id<>OLD.head_revision_id) THEN RAISE EXCEPTION 'communication_withdraw_identity'; END IF;
   IF OLD.head_revision_id IS NOT NULL AND NEW.state='PUBLISHED' THEN
    SELECT version INTO h FROM communication_revisions WHERE id=OLD.head_revision_id;
    IF r.version<=h THEN RAISE EXCEPTION 'communication_head_must_advance'; END IF;
   END IF;
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO c FROM communications WHERE workspace_id=NEW.workspace_id AND id=NEW.communication_id FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'communication_parent_identity'; END IF;
 IF TG_TABLE_NAME='communication_revisions' THEN
  actor=NEW.created_by;
  IF c.state='WITHDRAWN' THEN RAISE EXCEPTION 'communication_withdrawn'; END IF;
  IF NOT EXISTS(SELECT 1 FROM employees WHERE id=actor AND active AND (role IN('OWNER','MANAGER') OR (role IN('EMPLOYEE','LEAD') AND NEW.type='TODAYS_TEAM' AND NEW.acknowledgement<>'REQUIRED'))) THEN RAISE EXCEPTION 'communication_author_role'; END IF;
  IF NEW.scope_kind='COMPANY' AND NOT EXISTS(SELECT 1 FROM employees WHERE id=actor AND role='OWNER' AND active) THEN
    RAISE EXCEPTION 'communication_author_role';
  END IF;
  IF NEW.content_hash<>communication_content_hash(ARRAY[NEW.type,NEW.scope_kind,NEW.location_id,NEW.business_date::text,NEW.source_shift_id,NEW.assignment_episode_id,NEW.terms_fingerprint,NEW.title,NEW.body,NEW.acknowledgement,CASE WHEN NEW.expires_at IS NULL THEN NULL ELSE to_char(NEW.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END]) THEN RAISE EXCEPTION 'communication_content_hash'; END IF;
  IF NEW.title ~ U&'[\200B\200E\200F\2028-\202E\2060-\206F\FEFF]' OR NEW.body ~ U&'[\200B\200E\200F\2028-\202E\2060-\206F\FEFF]' THEN RAISE EXCEPTION 'communication_unsafe_controls'; END IF;
 ELSIF TG_TABLE_NAME='communication_recipients' THEN
  actor=NEW.employee_id;
  IF c.state='WITHDRAWN' OR NOT EXISTS(SELECT 1 FROM employees WHERE id=actor AND active AND role IN('EMPLOYEE','LEAD')) THEN RAISE EXCEPTION 'communication_recipient_role'; END IF;
  SELECT * INTO r FROM communication_revisions WHERE workspace_id=NEW.workspace_id AND communication_id=NEW.communication_id AND id=NEW.revision_id;
  IF r.id IS NULL OR r.location_id IS DISTINCT FROM NEW.location_id OR r.published_at IS NULL OR NEW.observed_at<>r.audience_observed_at OR
   (r.scope_kind='LOCATION' AND NEW.grant_kind<>'LOCATION') OR
   (r.scope_kind='COMPANY' AND NEW.grant_kind<>'COMPANY') OR
   (r.scope_kind IN('TODAYS_TEAM','SHIFT') AND NEW.grant_kind<>'ASSIGNMENT') OR
   (r.scope_kind='SHIFT' AND (r.source_shift_id,r.assignment_episode_id,r.terms_fingerprint) IS DISTINCT FROM (NEW.source_shift_id,NEW.assignment_episode_id,NEW.terms_fingerprint)) THEN RAISE EXCEPTION 'communication_grant_context'; END IF;
  SELECT hr.version INTO h FROM communications root JOIN communication_revisions hr ON hr.id=root.head_revision_id WHERE root.id=NEW.communication_id;
  IF h IS NOT NULL AND r.version<=h THEN RAISE EXCEPTION 'communication_audience_frozen'; END IF;
 ELSIF TG_TABLE_NAME='communication_receipts' THEN
  actor=NEW.employee_id;
  IF c.state<>'PUBLISHED' OR c.head_revision_id<>NEW.revision_id THEN RAISE EXCEPTION 'communication_receipt_head'; END IF;
 ELSE actor=NEW.actor_employee_id;
 END IF;
 IF NOT communication_same_workspace(actor,NEW.workspace_id) THEN RAISE EXCEPTION 'communication_actor_workspace'; END IF;
 RETURN NEW;
END $$;

COMMIT;
