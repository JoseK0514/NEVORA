BEGIN;

ALTER TABLE public.workspaces
  ADD COLUMN owner_confirms_open_shifts boolean NOT NULL DEFAULT false;

ALTER TABLE public.shifts
  ADD COLUMN requires_owner_confirmation boolean NOT NULL DEFAULT false;

ALTER TABLE public.manager_open_shifts
  DROP CONSTRAINT manager_open_shifts_assignment_visibility_check,
  ADD CONSTRAINT manager_open_shifts_assignment_visibility_check
    CHECK (assignment_visibility IN ('published', 'draft', 'pending'));

COMMIT;
