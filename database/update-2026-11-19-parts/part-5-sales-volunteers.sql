-- RILOYD update 19 Nov 2026 · PART 5 — BDE/BDM/ASM/SM/SSM always get the My Volunteers dashboard
-- Run after Parts 1–4. Replaces one function; changes no table, column or row. Safe to run again.
BEGIN;
CREATE OR REPLACE FUNCTION public.my_dashboards()
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ds text[] := '{}'; dep text; v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN ARRAY[]::text[]; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_uid AND role::text = 'admin') THEN
    ds := ARRAY['admin','crm','staff','my-volunteers','hr','support','finance','research','ventures','manpower','work'];
  END IF;
  IF to_regclass('public.crm_memberships') IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = v_uid AND active) THEN ds := array_append(ds, 'crm'); END IF;
  -- Sales team (BDE, BDM, ASM, SM, SSM) may always create volunteers, so My Volunteers is open before the first one exists.
  IF to_regclass('public.crm_memberships') IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = v_uid AND active AND role IN ('BDE','BDM','ASM','SM','SSM')) THEN ds := array_append(ds, 'my-volunteers'); END IF;
  IF to_regclass('public.education_staff_access') IS NOT NULL AND EXISTS (SELECT 1 FROM public.education_staff_access WHERE user_id = v_uid AND active) THEN ds := array_append(ds, 'staff'); END IF;
  IF to_regclass('public.volunteers') IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteers WHERE employee_id = v_uid) THEN ds := array_append(ds, 'my-volunteers'); END IF;
  IF to_regclass('public.department_staff') IS NOT NULL THEN
    FOR dep IN SELECT DISTINCT department FROM public.department_staff WHERE user_id = v_uid AND active LOOP
      ds := array_append(ds, CASE WHEN dep = 'accounts' THEN 'finance' ELSE dep END);
    END LOOP;
  END IF;
  IF cardinality(ds) > 0 THEN ds := array_append(ds, 'work'); END IF;
  IF to_regclass('public.volunteers') IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteers WHERE user_id = v_uid AND status = 'active') THEN ds := array_append(ds, 'volunteer'); END IF;
  IF to_regclass('public.hr_institute_members') IS NOT NULL AND public.institute_of_caller() IS NOT NULL THEN ds := array_append(ds, 'institute'); END IF;
  IF to_regclass('public.hr_candidates') IS NOT NULL AND EXISTS (SELECT 1 FROM public.hr_candidates WHERE candidate_user_id = v_uid) THEN ds := array_append(ds, 'candidate'); END IF;
  IF to_regclass('public.venture_clients') IS NOT NULL AND EXISTS (SELECT 1 FROM public.venture_clients WHERE owner_user_id = v_uid) THEN ds := array_append(ds, 'portal'); END IF;
  RETURN ARRAY(SELECT DISTINCT x FROM unnest(ds) x);
END $function$;
COMMIT;
