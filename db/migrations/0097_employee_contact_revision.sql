BEGIN;

-- Self-service contact changes must not retire a proof for a registered
-- identity. Team profile forms review the later of the two revisions.
ALTER TABLE employees ADD COLUMN contact_updated_at timestamptz;

COMMIT;
