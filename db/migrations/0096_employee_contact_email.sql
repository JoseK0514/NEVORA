BEGIN;

-- A self-service address for work contact is independent of the registered
-- address used for credential recovery. NULL inherits the legacy address.
ALTER TABLE employees ADD COLUMN contact_email text;

COMMIT;
