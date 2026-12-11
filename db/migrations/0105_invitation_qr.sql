BEGIN;
-- Invite by QR code (Jose, Dec 7, 2026: "A, 15-minute QR"; docs/native/phase-4-plan.md). The Owner's phone shows the
-- invitation link as a QR code instead of emailing it. The invitation itself is the same company_invitations row as
-- an emailed one (single use, only the digest stored, the earlier link retired), issued for 15 minutes.
--
-- A base migration on purpose: it doesn't alter the company access tables (0032, a final migration pinned to the
-- recorded Development baseline). It adds two tables of its own:
-- 1. company_invitation_qr_issues: which invitations went to the Owner's phone instead of an email. The invitation's
--    delivery reads SHOWN_IN_PERSON from it, the truthful state. Append-only.
-- 2. company_invitation_qr_notices: when a QR invitation is used, the activation queues a notice to the person's
--    registered email in the same transaction, so a setup they didn't do is visible to them. The app sends it.
-- Apply it before the app code that reads it: the invitation status, activation and QR routes use both tables.

CREATE TABLE company_invitation_qr_issues (
 workspace_id text NOT NULL, invitation_id uuid NOT NULL,
 employee_id text NOT NULL REFERENCES employees(id), issuer_employee_id text NOT NULL REFERENCES employees(id),
 shown_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,invitation_id), CHECK(employee_id<>issuer_employee_id)
);
CREATE TRIGGER company_invitation_qr_issues_no_update BEFORE UPDATE OR DELETE ON company_invitation_qr_issues
 FOR EACH ROW EXECUTE FUNCTION nevora_immutable_ledger();
CREATE TRIGGER company_invitation_qr_issues_no_truncate BEFORE TRUNCATE ON company_invitation_qr_issues
 FOR EACH STATEMENT EXECUTE FUNCTION nevora_immutable_ledger();

CREATE TABLE company_invitation_qr_notices (
 workspace_id text NOT NULL, invitation_id uuid NOT NULL, employee_id text NOT NULL REFERENCES employees(id),
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp(), claimed_at timestamptz,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN('QUEUED','PROVIDER_ACCEPTED','FAILED')),
 completed_at timestamptz, CHECK((state='QUEUED')=(completed_at IS NULL)),
 PRIMARY KEY(workspace_id,invitation_id),
 FOREIGN KEY(workspace_id,invitation_id) REFERENCES company_invitation_qr_issues(workspace_id,invitation_id)
);
CREATE INDEX company_invitation_qr_notices_queued ON company_invitation_qr_notices(queued_at) WHERE state='QUEUED';

REVOKE ALL ON company_invitation_qr_issues, company_invitation_qr_notices FROM PUBLIC;
DO $grants$
DECLARE app_role name;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT ON public.company_invitation_qr_issues TO %I',app_role);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.company_invitation_qr_notices TO %I',app_role);
 END LOOP;
END;
$grants$;

COMMIT;
