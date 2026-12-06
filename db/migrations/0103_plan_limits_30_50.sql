BEGIN;
-- Small covers up to 30 active employees and Team up to 50; the trial covers 50. The Owner isn't counted
-- (docs/native/pricing-and-subscription-contract.md, Dec 6, 2026). A stored 15 was Small and becomes 30; a stored 30
-- was Team or the trial and becomes 50. Apply this before the commerce service that sends 30 and 50, and only once.
ALTER TABLE public.nevora_commerce_installation DROP CONSTRAINT IF EXISTS nevora_commerce_installation_employee_limit_check;
UPDATE public.nevora_commerce_installation
 SET employee_limit=CASE employee_limit WHEN 15 THEN 30 WHEN 30 THEN 50 ELSE employee_limit END WHERE singleton;
ALTER TABLE public.nevora_commerce_installation ALTER COLUMN employee_limit SET DEFAULT 50;
ALTER TABLE public.nevora_commerce_installation ADD CONSTRAINT nevora_commerce_installation_employee_limit_check
 CHECK(employee_limit IN(30,50));
CREATE OR REPLACE FUNCTION public.nevora_commerce_apply_capacity(p_business text,p_installation text,p_secret text,p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF p_limit NOT IN(30,50) OR length(p_secret)<>43 THEN RETURN false; END IF;
 PERFORM 1 FROM public.onboarding_workspace_identity a JOIN public.onboarding_runtime_roles r ON r.kind='APP' AND r.login_role=session_user
 JOIN public.nevora_commerce_installation i ON i.workspace_id=a.workspace_id::text AND i.environment=a.environment AND i.incarnation=a.incarnation
 WHERE a.singleton AND a.lifecycle='ACTIVE' AND i.business_id=p_business AND i.installation_id=p_installation
 AND i.instance_secret_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex') FOR SHARE OF a;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.nevora_commerce_installation SET employee_limit=p_limit WHERE singleton AND business_id=p_business AND installation_id=p_installation;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.nevora_commerce_apply_capacity(text,text,text,integer) FROM PUBLIC;
COMMIT;
