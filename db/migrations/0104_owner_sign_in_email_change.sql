BEGIN;

-- Owner sign-in email change (Jose, Dec 6, 2026, option A). An Owner changes
-- the email they sign in and recover their password with (employees.email)
-- from the iPhone app. They enter their current password first (checked by
-- the caller like a sign-in attempt); a single-use link then goes to the new
-- address, and employees.email changes only when that link is opened before
-- it expires. After the change, the caller tells the old address. One open
-- request per Owner: a newer request cancels the older one in the same
-- transaction. Rows are kept after they close so the daily limit counts them.
-- The Owner's phone saves at once, as on the web. The Employee and Lead
-- contact-email flow (migration 0099) is unchanged.
CREATE TABLE owner_email_changes(
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 employee_id text NOT NULL REFERENCES employees(id),
 -- The sign-in email the request replaces. If it changes another way, the link stops working.
 previous_email text CHECK(previous_email IS NULL OR length(previous_email)<=254),
 new_email text NOT NULL CHECK(length(new_email) BETWEEN 3 AND 254),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 confirmed_at timestamptz,
 cancelled_at timestamptz,
 CHECK(expires_at>requested_at),
 CHECK(confirmed_at IS NULL OR cancelled_at IS NULL)
);
CREATE UNIQUE INDEX owner_email_changes_open ON owner_email_changes(employee_id)
 WHERE confirmed_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX owner_email_changes_recent ON owner_email_changes(employee_id,requested_at);

-- The active Owner's phone, sign-in email, version and open, unexpired email
-- change. NULL for anyone else, or outside the workspace.
CREATE FUNCTION nevora_owner_account_view(p_employee text,p_workspace text) RETURNS jsonb
LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
  'phone',COALESCE(regexp_replace(e.phone,'^[[:space:]]+|[[:space:]]+$','','g'),''),
  'email',COALESCE(regexp_replace(e.email,'^[[:space:]]+|[[:space:]]+$','','g'),''),
  'version',GREATEST(e.updated_at,e.contact_updated_at)::text,
  'pending',(SELECT jsonb_build_object('email',c.new_email,
     'expiresAt',to_char(c.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   FROM owner_email_changes c
   WHERE c.employee_id=e.id AND c.confirmed_at IS NULL AND c.cancelled_at IS NULL AND c.expires_at>clock_timestamp()))
 FROM employees e
 WHERE e.id=p_employee AND e.role='OWNER' AND e.active
  AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
$$;

-- Saves the Owner's phone against the version they were shown. p_phone is
-- what was typed, cleaned; p_phone_store is its stored form, NULL when it
-- isn't a phone number. States: saved, conflict (with the latest details),
-- invalid_phone, unavailable.
CREATE FUNCTION nevora_owner_phone_save(p_employee text,p_workspace text,p_version text,p_phone text,p_phone_store text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 cur record;
BEGIN
 SELECT e.id,regexp_replace(e.phone,'^[[:space:]]+|[[:space:]]+$','','g') AS phone,
  GREATEST(e.updated_at,e.contact_updated_at)::text AS version
 INTO cur FROM employees e
 WHERE e.id=p_employee AND e.role='OWNER' AND e.active
  AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
 FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"unavailable"}'::jsonb; END IF;
 -- A repeated submission confirms what is already stored, whatever version it carries.
 IF COALESCE(cur.phone,'')=p_phone OR (p_phone_store IS NOT NULL AND cur.phone IS NOT DISTINCT FROM p_phone_store) THEN
  RETURN jsonb_build_object('state','saved','account',nevora_owner_account_view(p_employee,p_workspace));
 END IF;
 IF p_phone_store IS NULL THEN RETURN '{"state":"invalid_phone"}'::jsonb; END IF;
 IF cur.version IS DISTINCT FROM p_version THEN
  RETURN jsonb_build_object('state','conflict','account',nevora_owner_account_view(p_employee,p_workspace));
 END IF;
 UPDATE employees e SET phone=p_phone_store,
  contact_updated_at=GREATEST(clock_timestamp(),GREATEST(e.updated_at,e.contact_updated_at)+interval '1 microsecond')
 WHERE e.id=p_employee;
 RETURN jsonb_build_object('state','saved','account',nevora_owner_account_view(p_employee,p_workspace));
END;
$$;

-- Stores a sign-in email change as a request (token hash only) for the caller
-- to send its link. The caller has already checked the current password.
-- p_email NULL resends the open request: a new link replaces the old one.
-- States: requested (with `request`), same_email, invalid_email, email_taken,
-- email_limited, email_unavailable, no_request, unavailable. Nothing is
-- written unless the result is requested.
CREATE FUNCTION nevora_owner_email_request(p_employee text,p_workspace text,p_email text,p_email_valid boolean,p_can_send boolean,
 p_token_hash text,p_lifetime_seconds integer,p_daily_limit integer) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 cur record;
 target text := p_email;
 request jsonb;
BEGIN
 SELECT e.id,regexp_replace(COALESCE(e.email,''),'^[[:space:]]+|[[:space:]]+$','','g') AS email
 INTO cur FROM employees e
 WHERE e.id=p_employee AND e.role='OWNER' AND e.active
  AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
 FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"unavailable"}'::jsonb; END IF;
 IF target IS NULL THEN
  SELECT c.new_email INTO target FROM owner_email_changes c
  WHERE c.employee_id=p_employee AND c.confirmed_at IS NULL AND c.cancelled_at IS NULL AND c.expires_at>clock_timestamp();
  IF NOT FOUND THEN RETURN '{"state":"no_request"}'::jsonb; END IF;
 ELSE
  IF NOT p_email_valid OR target='' THEN RETURN '{"state":"invalid_email"}'::jsonb; END IF;
  IF lower(cur.email)=lower(target) THEN RETURN '{"state":"same_email"}'::jsonb; END IF;
 END IF;
 IF NOT p_can_send THEN RETURN '{"state":"email_unavailable"}'::jsonb; END IF;
 -- Sign-in emails are unique across every employee, active or not; contact emails across active ones.
 IF EXISTS(SELECT 1 FROM employees o WHERE o.id<>p_employee
   AND (lower(btrim(o.email))=lower(target) OR (o.active AND lower(btrim(o.contact_email))=lower(target)))) THEN
  RETURN '{"state":"email_taken"}'::jsonb;
 END IF;
 IF (SELECT count(*) FROM owner_email_changes c
   WHERE c.employee_id=p_employee AND c.requested_at>clock_timestamp()-interval '1 day')>=p_daily_limit THEN
  RETURN '{"state":"email_limited"}'::jsonb;
 END IF;
 UPDATE owner_email_changes SET cancelled_at=clock_timestamp()
 WHERE employee_id=p_employee AND confirmed_at IS NULL AND cancelled_at IS NULL;
 INSERT INTO owner_email_changes(token_hash,employee_id,previous_email,new_email,expires_at)
 VALUES(p_token_hash,p_employee,NULLIF(cur.email,''),target,clock_timestamp()+make_interval(secs=>p_lifetime_seconds))
 RETURNING jsonb_build_object('email',new_email,'expiresAt',to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
 INTO request;
 RETURN jsonb_build_object('state','requested','account',nevora_owner_account_view(p_employee,p_workspace),'request',request);
END;
$$;

-- Withdraws the Owner's open request; its link stops working.
CREATE FUNCTION nevora_owner_email_cancel(p_employee text,p_workspace text) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM employees e
 WHERE e.id=p_employee AND e.role='OWNER' AND e.active
  AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=p_workspace)
 FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"unavailable"}'::jsonb; END IF;
 UPDATE owner_email_changes SET cancelled_at=clock_timestamp()
 WHERE employee_id=p_employee AND confirmed_at IS NULL AND cancelled_at IS NULL;
 RETURN jsonb_build_object('state','cancelled','account',nevora_owner_account_view(p_employee,p_workspace));
END;
$$;

-- Opens the link from the email. No session is needed: the link proves the
-- mailbox. It works once, before it expires, while the person is an active
-- Owner who still signs in with the address it replaces, and while no one
-- else uses the new address. A used link stays used. The change also retires
-- password reset links sent to the old address. `previousEmail` is where the
-- caller sends the notice.
CREATE FUNCTION nevora_owner_email_confirm(p_token_hash text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
 req owner_email_changes%ROWTYPE;
 target_employee text;
 cur record;
BEGIN
 SELECT employee_id INTO target_employee FROM owner_email_changes WHERE token_hash=p_token_hash;
 IF NOT FOUND THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 -- Request, cancel and confirm all lock the employee before touching a request.
 SELECT e.active,e.role,e.first_name,regexp_replace(COALESCE(e.email,''),'^[[:space:]]+|[[:space:]]+$','','g') AS email
 INTO cur FROM employees e WHERE e.id=target_employee FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 SELECT * INTO req FROM owner_email_changes WHERE token_hash=p_token_hash FOR UPDATE;
 IF NOT FOUND OR req.confirmed_at IS NOT NULL OR req.cancelled_at IS NOT NULL THEN RETURN '{"state":"invalid"}'::jsonb; END IF;
 IF req.expires_at<=clock_timestamp() THEN RETURN '{"state":"expired"}'::jsonb; END IF;
 IF NOT cur.active OR cur.role<>'OWNER' OR lower(cur.email) IS DISTINCT FROM lower(COALESCE(req.previous_email,'')) THEN
  UPDATE owner_email_changes SET cancelled_at=clock_timestamp() WHERE token_hash=p_token_hash;
  RETURN '{"state":"invalid"}'::jsonb;
 END IF;
 -- The same order as contact email confirmation (0099), so the two can't both claim one address.
 PERFORM pg_advisory_xact_lock(hashtextextended('employee-contact-email:'||lower(req.new_email),0));
 IF EXISTS(SELECT 1 FROM employees o WHERE o.id<>req.employee_id
   AND (lower(btrim(o.email))=lower(req.new_email) OR (o.active AND lower(btrim(o.contact_email))=lower(req.new_email)))) THEN
  RETURN '{"state":"taken"}'::jsonb;
 END IF;
 UPDATE employees e SET email=req.new_email,
  -- A contact email that was the old sign-in address follows it.
  contact_email=CASE WHEN lower(btrim(e.contact_email))=lower(COALESCE(req.previous_email,'')) THEN req.new_email ELSE e.contact_email END,
  updated_at=GREATEST(clock_timestamp(),e.updated_at+interval '1 microsecond')
 WHERE e.id=req.employee_id;
 UPDATE password_recovery_proofs SET retired_at=clock_timestamp()
 WHERE employee_id=req.employee_id AND used_at IS NULL AND retired_at IS NULL;
 UPDATE owner_email_changes SET confirmed_at=clock_timestamp() WHERE token_hash=p_token_hash;
 RETURN jsonb_build_object('state','confirmed','email',req.new_email,'previousEmail',req.previous_email,'firstName',cur.first_name);
END;
$$;

REVOKE ALL ON owner_email_changes FROM PUBLIC;
DO $grants$
DECLARE app_role name;
BEGIN
 FOR app_role IN SELECT login_role FROM public.onboarding_runtime_roles WHERE kind='APP' LOOP
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.owner_email_changes TO %I',app_role);
 END LOOP;
END;
$grants$;

COMMIT;
