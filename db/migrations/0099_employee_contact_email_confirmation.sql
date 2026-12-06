BEGIN;

-- Employee contact email confirmation (Jose, Nov 30, 2026). An Employee or Lead
-- changes their own phone at once. A new contact email waits here until its
-- owner opens the single-use link sent to that address; only then does
-- employees.contact_email change, so managers only ever read a confirmed
-- address. One open request per employee: a newer request cancels the older
-- one in the same transaction. Rows are kept after they close so the daily
-- request limit counts them. The registered sign-in and recovery address
-- (employees.email) is never changed here.
CREATE TABLE employee_contact_email_changes(
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 employee_id text NOT NULL REFERENCES employees(id),
 -- The contact email the request replaces. If it changes another way, the link stops working.
 previous_email text CHECK(previous_email IS NULL OR length(previous_email)<=254),
 new_email text NOT NULL CHECK(length(new_email) BETWEEN 3 AND 254),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 confirmed_at timestamptz,
 cancelled_at timestamptz,
 CHECK(expires_at>requested_at),
 CHECK(confirmed_at IS NULL OR cancelled_at IS NULL)
);
CREATE UNIQUE INDEX employee_contact_email_changes_open ON employee_contact_email_changes(employee_id)
 WHERE confirmed_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX employee_contact_email_changes_recent ON employee_contact_email_changes(employee_id,requested_at);

-- The employee's own contact details as the edit page shows them, with the
-- open, unexpired email change. NULL when the employee is outside the workspace.
CREATE FUNCTION nevora_employee_contact_view(p_employee text,p_workspace text) RETURNS jsonb
LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
  'phone',COALESCE(regexp_replace(e.phone,'^[[:space:]]+|[[:space:]]+$','','g'),''),
  'email',regexp_replace(COALESCE(e.contact_email,e.email,''),'^[[:space:]]+|[[:space:]]+$','','g'),
  'version',GREATEST(e.updated_at,e.contact_updated_at)::text,
  'pending',(SELECT jsonb_build_object('email',c.new_email,
     'expiresAt',to_char(c.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   FROM employee_contact_email_changes c
   WHERE c.employee_id=e.id AND c.confirmed_at IS NULL AND c.cancelled_at IS NULL AND c.expires_at>clock_timestamp()))
 FROM employees e
 WHERE e.id=p_employee AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
$$;

-- Saves the employee's own contact details against the version they were
-- shown. The phone and an emptied email apply at once; a new email address is
-- stored as a request (token hash only) for the caller to send its link.
-- States: saved (with `request` when a link must be sent), conflict,
-- invalid_phone, invalid_email, email_taken, email_limited, email_unavailable,
-- unavailable. Nothing is written unless the result is saved.
CREATE FUNCTION nevora_employee_contact_save(p_employee text,p_workspace text,p_version text,p_phone text,p_phone_store text,
 p_email text,p_email_valid boolean,p_can_send boolean,p_token_hash text,p_lifetime_seconds integer,p_daily_limit integer) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 cur record;
 phone_changed boolean;
 email_same boolean;
 email_direct boolean;
 email_confirm boolean;
 request jsonb;
BEGIN
 SELECT e.id,
  regexp_replace(e.phone,'^[[:space:]]+|[[:space:]]+$','','g') AS phone,
  regexp_replace(COALESCE(e.contact_email,e.email,''),'^[[:space:]]+|[[:space:]]+$','','g') AS email,
  GREATEST(e.updated_at,e.contact_updated_at)::text AS version
 INTO cur FROM employees e
 WHERE e.id=p_employee AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
 FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"unavailable"}'::jsonb; END IF;

 phone_changed := COALESCE(cur.phone,'') IS DISTINCT FROM p_phone AND cur.phone IS DISTINCT FROM p_phone_store;
 IF phone_changed AND p_phone_store IS NULL THEN RETURN '{"state":"invalid_phone"}'::jsonb; END IF;
 email_same := lower(cur.email)=lower(p_email);
 IF NOT email_same AND p_email<>'' AND NOT p_email_valid THEN RETURN '{"state":"invalid_email"}'::jsonb; END IF;
 email_direct := NOT email_same AND p_email='';
 email_confirm := NOT email_same AND p_email<>'';

 -- A repeated submission confirms what is already stored, whatever version it carries.
 IF NOT phone_changed AND NOT email_direct AND NOT email_confirm THEN
  RETURN jsonb_build_object('state','saved','contact',nevora_employee_contact_view(p_employee,p_workspace));
 END IF;
 IF cur.version IS DISTINCT FROM p_version THEN
  RETURN jsonb_build_object('state','conflict','contact',nevora_employee_contact_view(p_employee,p_workspace));
 END IF;
 IF email_confirm THEN
  IF NOT p_can_send THEN RETURN '{"state":"email_unavailable"}'::jsonb; END IF;
  IF EXISTS(SELECT 1 FROM employees o WHERE o.id<>p_employee AND o.active
    AND (lower(btrim(o.email))=lower(p_email) OR lower(btrim(o.contact_email))=lower(p_email))) THEN
   RETURN '{"state":"email_taken"}'::jsonb;
  END IF;
  IF (SELECT count(*) FROM employee_contact_email_changes c
    WHERE c.employee_id=p_employee AND c.requested_at>clock_timestamp()-interval '1 day')>=p_daily_limit THEN
   RETURN '{"state":"email_limited"}'::jsonb;
  END IF;
 END IF;

 IF phone_changed OR email_direct THEN
  UPDATE employees e SET
   phone=CASE WHEN phone_changed THEN p_phone_store ELSE e.phone END,
   contact_email=CASE WHEN email_direct THEN '' ELSE e.contact_email END,
   contact_updated_at=GREATEST(clock_timestamp(),GREATEST(e.updated_at,e.contact_updated_at)+interval '1 microsecond')
  WHERE e.id=p_employee;
 END IF;
 IF email_direct OR email_confirm THEN
  UPDATE employee_contact_email_changes SET cancelled_at=clock_timestamp()
  WHERE employee_id=p_employee AND confirmed_at IS NULL AND cancelled_at IS NULL;
 END IF;
 IF email_confirm THEN
  INSERT INTO employee_contact_email_changes(token_hash,employee_id,previous_email,new_email,expires_at)
  VALUES(p_token_hash,p_employee,NULLIF(cur.email,''),p_email,clock_timestamp()+make_interval(secs=>p_lifetime_seconds))
  RETURNING jsonb_build_object('email',new_email,'expiresAt',to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  INTO request;
 END IF;
 RETURN jsonb_build_object('state','saved','contact',nevora_employee_contact_view(p_employee,p_workspace),'request',request);
END;
$$;

-- Opens the link from the email. No session is needed: the link proves the
-- mailbox. It works once, before it expires, while the employee is active and
-- still has the contact email it replaces, and while no other active employee
-- uses the address. Opening a used link again reports the same confirmation.
CREATE FUNCTION nevora_employee_contact_email_confirm(p_token_hash text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 req employee_contact_email_changes%ROWTYPE;
 target_employee text;
 cur record;
BEGIN
 SELECT employee_id INTO target_employee FROM employee_contact_email_changes WHERE token_hash=p_token_hash;
 IF NOT FOUND THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 -- Save, cancel and confirm all lock the employee before touching a request.
 SELECT e.active,regexp_replace(COALESCE(e.contact_email,e.email,''),'^[[:space:]]+|[[:space:]]+$','','g') AS email
 INTO cur FROM employees e WHERE e.id=target_employee FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 SELECT * INTO req FROM employee_contact_email_changes WHERE token_hash=p_token_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 IF req.confirmed_at IS NOT NULL THEN
  RETURN CASE WHEN cur.active AND lower(cur.email)=lower(req.new_email)
   THEN jsonb_build_object('state','confirmed','email',req.new_email) ELSE '{"state":"invalid"}'::jsonb END;
 END IF;
 IF req.cancelled_at IS NOT NULL THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 IF req.expires_at<=clock_timestamp() THEN RETURN '{"state":"expired"}'::jsonb; END IF;
 IF NOT cur.active OR lower(cur.email) IS DISTINCT FROM lower(COALESCE(req.previous_email,'')) THEN
  UPDATE employee_contact_email_changes SET cancelled_at=clock_timestamp() WHERE token_hash=p_token_hash;
  RETURN '{"state":"invalid"}'::jsonb;
 END IF;
 -- Different employees can have pending links to the same address. Decide
 -- who gets to confirm it in one order, then check against committed addresses.
 PERFORM pg_advisory_xact_lock(hashtextextended('employee-contact-email:'||lower(req.new_email),0));
 IF EXISTS(SELECT 1 FROM employees o WHERE o.id<>req.employee_id AND o.active
   AND (lower(btrim(o.email))=lower(req.new_email) OR lower(btrim(o.contact_email))=lower(req.new_email))) THEN
  RETURN '{"state":"taken"}'::jsonb;
 END IF;
 UPDATE employees e SET contact_email=req.new_email,
  contact_updated_at=GREATEST(clock_timestamp(),GREATEST(e.updated_at,e.contact_updated_at)+interval '1 microsecond')
 WHERE e.id=req.employee_id;
 UPDATE employee_contact_email_changes SET confirmed_at=clock_timestamp() WHERE token_hash=p_token_hash;
 RETURN jsonb_build_object('state','confirmed','email',req.new_email);
END;
$$;

REVOKE ALL ON employee_contact_email_changes FROM PUBLIC;
DO $grants$
DECLARE app_role name;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.employee_contact_email_changes TO %I',app_role);
 END LOOP;
END;
$grants$;

COMMIT;
