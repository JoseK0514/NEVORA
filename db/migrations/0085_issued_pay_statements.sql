-- Original provider-issued PDFs, separate from NEVORA-calculated/generated pay.
CREATE TABLE issued_pay_statements (
 workspace_id text NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL,
 employee_id text NOT NULL REFERENCES employees(id),
 actor_employee_id text NOT NULL REFERENCES employees(id),
 operation_id uuid NOT NULL,
 command_hash text NOT NULL CHECK(command_hash ~ '^[a-f0-9]{64}$'),
 issuer text NOT NULL CHECK(length(issuer) BETWEEN 1 AND 160),
 reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 160),
 start_date date NOT NULL,
 end_date date NOT NULL CHECK(end_date>=start_date AND end_date-start_date<=366),
 payday date NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 2097152),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,actor_employee_id,operation_id)
);
CREATE INDEX issued_pay_statements_employee ON issued_pay_statements(workspace_id,employee_id,payday DESC);
CREATE TRIGGER issued_pay_immutable BEFORE UPDATE OR DELETE ON issued_pay_statements FOR EACH ROW EXECUTE FUNCTION nevora_immutable_ledger();
CREATE TRIGGER issued_pay_no_truncate BEFORE TRUNCATE ON issued_pay_statements FOR EACH STATEMENT EXECUTE FUNCTION nevora_immutable_ledger();
REVOKE ALL ON issued_pay_statements FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOR r IN SELECT login_role FROM onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON issued_pay_statements TO %I',r);
 END LOOP;
END $$;
