BEGIN;
-- Finding 50 (Jose, Dec 2, 2026): "Someone hasn't clocked in" for Owners and Managers.
-- Additive only. The notification ledger accepts one more source kind, Owners and
-- Managers may store one more own topic choice, and that topic maps the new kind.
-- Every existing row, choice and mapping keeps its meaning; absence still means on.
ALTER TABLE notifications DROP CONSTRAINT notifications_source_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_kind_check CHECK
 (source_kind IN ('SCHEDULE','TIME_OFF','EXCHANGE','CALLOUT','AVAILABILITY',
 'MANAGER_SUMMARY','SELF_TEST','COMMUNICATION','PAYROLL_PREPARATION','PAYROLL_STATEMENT',
 'MISSED_CLOCK_IN'));

ALTER TABLE employees DROP CONSTRAINT employees_management_alert_choices_check;
ALTER TABLE employees ADD CONSTRAINT employees_management_alert_choices_check CHECK
 (jsonb_typeof(management_alert_choices)='object'
  AND management_alert_choices-ARRAY['time-off','shift-changes','unable-to-work','clock-review','payroll-ready','missed-clock-in']='{}'::jsonb
  AND NOT jsonb_path_exists(management_alert_choices,'$.* ? (@.type() != "boolean")'));

CREATE OR REPLACE FUNCTION management_alert_topic(source_kind text, event_type text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE source_kind
    WHEN 'TIME_OFF' THEN 'time-off' WHEN 'EXCHANGE' THEN 'shift-changes'
    WHEN 'CALLOUT' THEN 'unable-to-work' WHEN 'PAYROLL_PREPARATION' THEN 'payroll-ready'
    WHEN 'MISSED_CLOCK_IN' THEN 'missed-clock-in'
    ELSE CASE WHEN event_type IN ('CLOCK_REVIEW_REQUIRED','ATTENDANCE_REVIEW_REQUIRED','TIME_CORRECTION_REVIEW_REQUIRED') THEN 'clock-review' END END
$$;
COMMIT;
