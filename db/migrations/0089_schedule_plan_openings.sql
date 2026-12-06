BEGIN;

-- An opening is staffing demand. A confirmed assignment continues to live in shifts.
CREATE TABLE public.schedule_plan_openings (
  workspace_id text NOT NULL REFERENCES public.workspaces(id),
  id uuid NOT NULL,
  location_id text NOT NULL,
  week_start date NOT NULL,
  date date NOT NULL CHECK (date BETWEEN week_start AND week_start+6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  starts_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  position_id text REFERENCES public.positions(id),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 40),
  remaining integer NOT NULL CHECK (remaining BETWEEN 0 AND capacity),
  state text NOT NULL DEFAULT 'PRIVATE' CHECK (state IN ('PRIVATE','REQUESTS','FILLED','CLOSED')),
  created_by text NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id,id),
  FOREIGN KEY (workspace_id,location_id) REFERENCES public.locations(workspace_id,id),
  CHECK (start_time < time '24:00' AND start_time <> end_time),
  CHECK ((state IN ('PRIVATE','REQUESTS') AND remaining>0) OR
         (state='FILLED' AND remaining=0) OR state='CLOSED')
);
CREATE INDEX schedule_plan_openings_week ON public.schedule_plan_openings(workspace_id,week_start,location_id,date);
CREATE INDEX schedule_plan_openings_requests ON public.schedule_plan_openings(workspace_id,starts_at) WHERE state='REQUESTS';

CREATE TABLE public.schedule_plan_requests (
  workspace_id text NOT NULL,
  opening_id uuid NOT NULL,
  employee_id text NOT NULL REFERENCES public.employees(id),
  state text NOT NULL CHECK (state IN ('PENDING','WITHDRAWN','APPROVED','FILLED','CLOSED')),
  assignment_id text UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id,opening_id,employee_id),
  FOREIGN KEY (workspace_id,opening_id) REFERENCES public.schedule_plan_openings(workspace_id,id),
  CHECK ((state='APPROVED') = (assignment_id IS NOT NULL))
);
CREATE INDEX schedule_plan_requests_employee ON public.schedule_plan_requests(workspace_id,employee_id,updated_at);

CREATE TABLE public.schedule_plan_receipts (
  workspace_id text NOT NULL REFERENCES public.workspaces(id),
  id uuid NOT NULL,
  actor_id text NOT NULL REFERENCES public.employees(id),
  command_hash text NOT NULL CHECK (command_hash ~ '^[0-9a-f]{64}$'),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id,id)
);
CREATE TRIGGER schedule_plan_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.schedule_plan_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION public.workforce_history_immutable();

CREATE TRIGGER schedule_plan_opening_intake AFTER UPDATE OF state ON public.schedule_plan_openings
  FOR EACH ROW WHEN (NEW.state='REQUESTS' AND OLD.state<>'REQUESTS')
  EXECUTE FUNCTION public.nevora_guard_feature_intake('marketplace');
CREATE TRIGGER schedule_plan_request_intake AFTER INSERT OR UPDATE OF state ON public.schedule_plan_requests
  FOR EACH ROW WHEN (NEW.state='PENDING')
  EXECUTE FUNCTION public.nevora_guard_feature_intake('marketplace');

REVOKE ALL ON public.schedule_plan_openings,public.schedule_plan_requests,public.schedule_plan_receipts FROM PUBLIC;
DO $grant$
DECLARE app_role name;
BEGIN
  FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
    EXECUTE format('GRANT SELECT,INSERT ON public.schedule_plan_openings,public.schedule_plan_requests,public.schedule_plan_receipts TO %I',app_role);
    EXECUTE format('GRANT UPDATE (state,remaining) ON public.schedule_plan_openings TO %I',app_role);
    EXECUTE format('GRANT UPDATE (state,assignment_id,updated_at) ON public.schedule_plan_requests TO %I',app_role);
  END LOOP;
END $grant$;
COMMIT;
