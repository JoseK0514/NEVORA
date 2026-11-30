-- Optional document metadata is empty when absent, never invented.
ALTER TABLE issued_pay_statements DROP CONSTRAINT issued_pay_statements_issuer_check;
ALTER TABLE issued_pay_statements ADD CHECK(length(issuer) BETWEEN 0 AND 160);
ALTER TABLE issued_pay_statements DROP CONSTRAINT issued_pay_statements_reference_check;
ALTER TABLE issued_pay_statements ADD CHECK(length(reference) BETWEEN 0 AND 160);
-- Separate command receipts preserve retry identity when a repeated upload
-- resolves to an already shared original. Existing documents remain untouched.
CREATE TABLE issued_statement_upload_receipts (
 workspace_id text NOT NULL,
 actor_employee_id text NOT NULL REFERENCES employees(id),
 operation_id uuid NOT NULL,
 command_hash text NOT NULL CHECK(command_hash ~ '^[a-f0-9]{64}$'),
 statement_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,actor_employee_id,operation_id),
 FOREIGN KEY(workspace_id,statement_id) REFERENCES issued_pay_statements(workspace_id,id)
);
INSERT INTO issued_statement_upload_receipts(workspace_id,actor_employee_id,operation_id,command_hash,statement_id,recorded_at)
 SELECT workspace_id,actor_employee_id,operation_id,command_hash,id,created_at FROM issued_pay_statements;
CREATE TRIGGER issued_upload_immutable BEFORE UPDATE OR DELETE ON issued_statement_upload_receipts FOR EACH ROW EXECUTE FUNCTION nevora_immutable_ledger();
CREATE TRIGGER issued_upload_no_truncate BEFORE TRUNCATE ON issued_statement_upload_receipts FOR EACH STATEMENT EXECUTE FUNCTION nevora_immutable_ledger();
CREATE INDEX issued_pay_statements_duplicate ON issued_pay_statements(workspace_id,employee_id,sha256);
REVOKE ALL ON issued_statement_upload_receipts FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOR r IN SELECT login_role FROM onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON issued_statement_upload_receipts TO %I',r);
 END LOOP;
END $$;
