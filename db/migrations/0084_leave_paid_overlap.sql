BEGIN;

-- Reuses the installed PTO transition trigger. Existing approvals and ledger entries keep their recorded facts.
CREATE OR REPLACE FUNCTION workforce_pto_leave_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE policy pto_policy_revisions%ROWTYPE;
DECLARE prior pto_ledger%ROWTYPE;
DECLARE available bigint;
DECLARE local_day date;
BEGIN
  IF NEW.pto_policy_id IS NULL OR OLD.status=NEW.status THEN RETURN NEW; END IF;
  SELECT * INTO STRICT policy FROM pto_policy_revisions WHERE id=NEW.pto_policy_id;
  SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO STRICT local_day FROM workspaces WHERE id=policy.workspace_id;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array('pto', policy.workspace_id, NEW.employee_id, policy.code)::text, 0));

  IF NEW.status='APPROVED' THEN
    IF OLD.status<>'PENDING' OR NEW.reviewed_by IS NULL OR NEW.reviewed_by=NEW.employee_id THEN
      RAISE EXCEPTION 'pto_invalid_approval';
    END IF;
    -- Policy revisions share one balance. Check current approvals after the account
    -- lock, in the same READ COMMITTED transaction as the deduction.
    IF EXISTS (
      SELECT 1 FROM time_off_requests other
      JOIN pto_policy_revisions other_policy ON other_policy.id=other.pto_policy_id
      WHERE other.employee_id=NEW.employee_id AND other.status='APPROVED' AND other.id<>NEW.id
        AND other_policy.workspace_id=policy.workspace_id AND other_policy.code=policy.code
        AND other.start_date<=NEW.end_date AND NEW.start_date<=other.end_date
        -- Partial-day requests have one date. Adjacent end/start times do not overlap.
        AND (other.start_time IS NULL OR NEW.start_time IS NULL
          OR (other.start_time<NEW.end_time AND NEW.start_time<other.end_time))
    ) THEN RAISE EXCEPTION 'pto_overlapping_approval'; END IF;
    SELECT COALESCE(sum(minutes),0) INTO available FROM pto_ledger
      WHERE workspace_id=policy.workspace_id AND employee_id=NEW.employee_id AND policy_code=policy.code;
    IF available < NEW.pto_minutes THEN RAISE EXCEPTION 'pto_insufficient_balance'; END IF;
    INSERT INTO pto_ledger(workspace_id,employee_id,policy_id,policy_code,kind,minutes,effective_date,request_id,actor_employee_id)
      VALUES(policy.workspace_id,NEW.employee_id,policy.id,policy.code,'USAGE',-NEW.pto_minutes,local_day,NEW.id,NEW.reviewed_by);
  ELSIF OLD.status='APPROVED' THEN
    IF NEW.status<>'CANCELLED' OR NEW.cancelled_by IS NULL OR NEW.cancelled_at IS NULL OR NEW.cancelled_by=NEW.employee_id THEN
      RAISE EXCEPTION 'pto_invalid_cancellation';
    END IF;
    SELECT * INTO STRICT prior FROM pto_ledger WHERE workspace_id=policy.workspace_id AND request_id=NEW.id AND kind='USAGE';
    INSERT INTO pto_ledger(workspace_id,employee_id,policy_id,policy_code,kind,minutes,effective_date,request_id,actor_employee_id)
      VALUES(policy.workspace_id,NEW.employee_id,prior.policy_id,prior.policy_code,'REVERSAL',-prior.minutes,local_day,NEW.id,NEW.cancelled_by);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION workforce_pto_leave_transition() FROM PUBLIC;

COMMIT;
