BEGIN;
-- Company closure from the app (Jose, Dec 5, 2026; docs/native/company-closure-contract.md).
-- The only usable Owner closes the company now, or schedules it for the end of the paid period and can undo it
-- until then. Closing sets workspaces.active = false, ends every session, queues one email notice per employee and
-- saves the Owner's own account deletion request. Additive only: older code ignores both tables, and a company that
-- never closes has no rows. The rows hold no copy of profile data; notices read the address when they are sent.
CREATE TABLE IF NOT EXISTS workspace_closures (
 id uuid PRIMARY KEY,
 -- The Owner's command; a retry with the same operation returns the same closure.
 operation_id uuid NOT NULL UNIQUE,
 reference text NOT NULL UNIQUE CHECK (reference ~ '^CLS-[A-HJ-NP-Z2-9]{8}$'),
 workspace_id text NOT NULL REFERENCES workspaces(id),
 -- Nullable so the Owner's employee row can later be removed or de-identified.
 requested_by text REFERENCES employees(id) ON DELETE SET NULL,
 channel text NOT NULL CHECK (channel IN ('web', 'ios', 'android')),
 policy_version text NOT NULL CHECK (length(policy_version) BETWEEN 1 AND 64),
 mode text NOT NULL CHECK (mode IN ('now', 'period_end')),
 -- How the company paid when it asked: what billing had to stop.
 billing text NOT NULL CHECK (billing IN ('stripe', 'trial', 'none')),
 status text NOT NULL CHECK (status IN ('scheduled', 'closed', 'cancelled')),
 closes_at timestamptz NOT NULL,
 closed_at timestamptz,
 cancelled_at timestamptz,
 cancel_operation_id uuid UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
 CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL) AND (status = 'cancelled') = (cancel_operation_id IS NOT NULL)),
 CHECK (mode = 'period_end' OR status <> 'scheduled')
);
-- At most one closure that is waiting or done per company.
CREATE UNIQUE INDEX IF NOT EXISTS workspace_closure_one_open
  ON workspace_closures (workspace_id) WHERE status IN ('scheduled', 'closed');
CREATE INDEX IF NOT EXISTS workspace_closure_due
  ON workspace_closures (closes_at) WHERE status = 'scheduled';

-- One email per employee, sent after the closure commits. Leased so two workers never send the same one.
CREATE TABLE IF NOT EXISTS workspace_closure_notices (
 closure_id uuid NOT NULL REFERENCES workspace_closures(id),
 employee_id text NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sent', 'skipped', 'failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_until timestamptz,
 finished_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (closure_id, employee_id),
 CHECK ((state IN ('sent', 'skipped', 'failed')) = (finished_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS workspace_closure_notice_queue
  ON workspace_closure_notices (next_attempt_at) WHERE state = 'pending';

REVOKE ALL ON workspace_closures, workspace_closure_notices FROM PUBLIC;
DO $grants$
DECLARE app_role name;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind = 'APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.workspace_closures, public.workspace_closure_notices TO %I', app_role);
 END LOOP;
END;
$grants$;
COMMIT;
