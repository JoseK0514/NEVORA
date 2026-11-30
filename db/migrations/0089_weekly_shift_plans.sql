BEGIN;

CREATE TABLE weekly_shift_plans (
  workspace_id text NOT NULL REFERENCES workspaces(id),
  week_start date NOT NULL CHECK (EXTRACT(ISODOW FROM week_start) = 1),
  location_id text NOT NULL REFERENCES locations(id),
  rows jsonb NOT NULL CHECK (jsonb_typeof(rows) = 'array' AND jsonb_array_length(rows) <= 40),
  revision integer NOT NULL CHECK (revision > 0),
  updated_by text NOT NULL REFERENCES employees(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, week_start, location_id)
);

REVOKE ALL ON weekly_shift_plans FROM PUBLIC;
DO $$
DECLARE app_role text;
BEGIN
  SELECT login_role INTO app_role FROM onboarding_runtime_roles WHERE kind = 'APP';
  IF app_role IS NOT NULL THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON weekly_shift_plans TO %I', app_role);
  END IF;
END
$$;

COMMIT;
