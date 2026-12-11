BEGIN;
-- Preserve the 0112 checklist kind when this migration joins the combined release.
ALTER TABLE notifications DROP CONSTRAINT notifications_source_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_kind_check CHECK
 (source_kind IN ('SCHEDULE','TIME_OFF','EXCHANGE','CALLOUT','AVAILABILITY',
 'MANAGER_SUMMARY','SELF_TEST','COMMUNICATION','PAYROLL_PREPARATION','PAYROLL_STATEMENT',
 'MISSED_CLOCK_IN','STAFF_TASK','OPEN_SHIFT_CLAIM'));
CREATE OR REPLACE FUNCTION management_alert_topic(source_kind text, event_type text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE source_kind
    WHEN 'TIME_OFF' THEN 'time-off' WHEN 'EXCHANGE' THEN 'shift-changes'
    WHEN 'OPEN_SHIFT_CLAIM' THEN 'shift-changes'
    WHEN 'CALLOUT' THEN 'unable-to-work' WHEN 'PAYROLL_PREPARATION' THEN 'payroll-ready'
    WHEN 'MISSED_CLOCK_IN' THEN 'missed-clock-in'
    ELSE CASE WHEN event_type IN ('CLOCK_REVIEW_REQUIRED','ATTENDANCE_REVIEW_REQUIRED','TIME_CORRECTION_REVIEW_REQUIRED') THEN 'clock-review' END END
$$;
COMMIT;
