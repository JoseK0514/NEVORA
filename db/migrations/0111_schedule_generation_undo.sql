BEGIN;
CREATE TABLE schedule_generation_runs (
 id uuid PRIMARY KEY,
 workspace_id text NOT NULL REFERENCES workspaces(id),
 actor_employee_id text NOT NULL REFERENCES employees(id),
 week_start date NOT NULL,
 after_hash text NOT NULL CHECK(after_hash ~ '^[a-f0-9]{64}$'),
 opening_state jsonb NOT NULL,
 added_ids text[] NOT NULL,
 removed_rows jsonb NOT NULL,
 created_schedule_ids text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE schedule_generation_undos (
 run_id uuid PRIMARY KEY REFERENCES schedule_generation_runs(id),
 undone_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER generation_runs_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON schedule_generation_runs
 FOR EACH STATEMENT EXECUTE FUNCTION nevora_immutable_ledger();
CREATE TRIGGER generation_undos_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON schedule_generation_undos
 FOR EACH STATEMENT EXECUTE FUNCTION nevora_immutable_ledger();
REVOKE ALL ON schedule_generation_runs,schedule_generation_undos FROM PUBLIC;
DO $grants$
DECLARE app_role text;
BEGIN
 FOR app_role IN SELECT login_role FROM onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON schedule_generation_runs,schedule_generation_undos TO %I',app_role);
 END LOOP;
END;
$grants$;
COMMIT;
