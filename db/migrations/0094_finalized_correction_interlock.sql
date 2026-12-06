BEGIN;

-- A second correction changes the currently effective interval, which can be
-- outside both the recorded punch and the new proposal. Protect every affected
-- period at submission AND adjustment insertion, including requests admitted
-- before this upgrade. Keep the employee lock shared with timecard commands.
CREATE OR REPLACE FUNCTION nevora_timecard_correction_interlock() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  proposed_start timestamptz;
  proposed_end timestamptz;
  base_id uuid;
BEGIN
  PERFORM id FROM employees WHERE id=NEW.employee_id FOR UPDATE;
  IF TG_TABLE_NAME='time_correction_requests' THEN
    proposed_start=(NEW.proposal->>'startAt')::timestamptz;
    proposed_end=(NEW.proposal->>'endAt')::timestamptz;
    base_id=NEW.base_adjustment_id;
  ELSE
    proposed_start=NEW.effective_start_at;
    proposed_end=NEW.effective_end_at;
    base_id=NEW.supersedes_adjustment_id;
  END IF;

  IF EXISTS (
    WITH affected(first_at,after_at) AS (
      SELECT proposed_start,proposed_end
      UNION ALL
      SELECT clock_in_at,clock_out_at FROM time_entries
        WHERE id=NEW.time_entry_id
      UNION ALL
      -- Break corrections also affect the enclosing effective entry's card.
      SELECT start_at,end_at FROM nevora_effective_time_entries
        WHERE employee_id=NEW.employee_id AND time_entry_id=NEW.time_entry_id
      UNION ALL
      SELECT break_start_at,break_end_at FROM break_entries
        WHERE id=NEW.break_entry_id AND time_entry_id=NEW.time_entry_id
      UNION ALL
      SELECT start_at,end_at FROM nevora_effective_break_entries
        WHERE employee_id=NEW.employee_id AND break_entry_id=NEW.break_entry_id
      UNION ALL
      -- Missing-time corrections have no raw punch; retain their adjustment
      -- ancestry as well as the raw/effective intervals of recorded punches.
      SELECT effective_start_at,effective_end_at FROM time_correction_adjustments
        WHERE id=base_id AND employee_id=NEW.employee_id AND workspace_id=NEW.workspace_id
    )
    SELECT 1 FROM nevora_timecard_latest c JOIN affected a
      ON a.first_at<c.period_end_at
      AND COALESCE(a.after_at,'infinity'::timestamptz)>c.period_start_at
    WHERE c.employee_id=NEW.employee_id AND c.workspace_id=NEW.workspace_id
      AND c.action='FINALIZE'
  ) THEN
    RAISE EXCEPTION 'nevora_correction_FINALIZED_PERIOD';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
