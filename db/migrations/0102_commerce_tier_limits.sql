BEGIN;
-- Pricing tiers (Jose, Dec 5, 2026; docs/native/pricing-and-subscription-contract.md): plans cover 30, 50 or 100
-- active employees who aren't the Owner, and the trial covers 100. Legacy plans keep 15 and 30. Widening only: the
-- capacity trigger and every existing limit stay as they are, and nobody is deactivated.
ALTER TABLE public.nevora_commerce_installation DROP CONSTRAINT IF EXISTS nevora_commerce_installation_employee_limit_check;
ALTER TABLE public.nevora_commerce_installation ADD CONSTRAINT nevora_commerce_installation_employee_limit_check
 CHECK(employee_limit IN(15,30,50,100));
ALTER TABLE public.nevora_commerce_installation ALTER COLUMN employee_limit SET DEFAULT 100;
CREATE OR REPLACE FUNCTION public.nevora_commerce_apply_capacity(p_business text,p_installation text,p_secret text,p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF p_limit NOT IN(15,30,50,100) OR length(p_secret)<>43 THEN RETURN false; END IF;
 PERFORM 1 FROM public.onboarding_workspace_identity a JOIN public.onboarding_runtime_roles r ON r.kind='APP' AND r.login_role=session_user
 JOIN public.nevora_commerce_installation i ON i.workspace_id=a.workspace_id::text AND i.environment=a.environment AND i.incarnation=a.incarnation
 WHERE a.singleton AND a.lifecycle='ACTIVE' AND i.business_id=p_business AND i.installation_id=p_installation
 AND i.instance_secret_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex') FOR SHARE OF a;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.nevora_commerce_installation SET employee_limit=p_limit WHERE singleton AND business_id=p_business AND installation_id=p_installation;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.nevora_commerce_apply_capacity(text,text,text,integer) FROM PUBLIC;
-- A company billed through the App Store closes too; the Owner cancels the Apple subscription in iPhone Settings.
ALTER TABLE workspace_closures DROP CONSTRAINT IF EXISTS workspace_closures_billing_check;
ALTER TABLE workspace_closures ADD CONSTRAINT workspace_closures_billing_check CHECK(billing IN ('stripe','apple','trial','none'));
COMMIT;
