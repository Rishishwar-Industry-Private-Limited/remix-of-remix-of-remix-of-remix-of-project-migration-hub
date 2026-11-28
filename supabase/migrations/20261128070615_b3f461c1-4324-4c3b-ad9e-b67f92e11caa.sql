ALTER TABLE public.account_signup_requests
  ADD COLUMN IF NOT EXISTS application_code text,
  ADD COLUMN IF NOT EXISTS credentials_generated_at timestamptz,
  ADD COLUMN IF NOT EXISTS credentials_generated_by uuid,
  ADD COLUMN IF NOT EXISTS source_id uuid,
  ADD COLUMN IF NOT EXISTS source_table text,
  ADD COLUMN IF NOT EXISTS target_department text;
CREATE UNIQUE INDEX IF NOT EXISTS account_signup_requests_source_uq ON public.account_signup_requests(source_table, source_id) WHERE source_table IS NOT NULL AND source_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.startup_grant_tracker (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  scheme_id text NOT NULL,
  status text NOT NULL DEFAULT 'interested',
  checked_docs text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, scheme_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.startup_grant_tracker TO authenticated;
GRANT ALL ON public.startup_grant_tracker TO service_role;
ALTER TABLE public.startup_grant_tracker ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sgt_own ON public.startup_grant_tracker;
CREATE POLICY sgt_own ON public.startup_grant_tracker FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.startup_valuation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code text NOT NULL DEFAULT ('VAL-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  client_id uuid,
  funding_id uuid,
  company_name text NOT NULL DEFAULT '',
  entity_kind text NOT NULL DEFAULT 'startup',
  category text NOT NULL DEFAULT '',
  sector text NOT NULL DEFAULT '',
  inputs jsonb NOT NULL DEFAULT '{}',
  balance_sheet jsonb NOT NULL DEFAULT '{}',
  valuation_result jsonb NOT NULL DEFAULT '{}',
  calculated_valuation numeric NOT NULL DEFAULT 0,
  recommended_min numeric NOT NULL DEFAULT 0,
  recommended_max numeric NOT NULL DEFAULT 0,
  signatures jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft',
  submitted_at timestamptz,
  verified_at timestamptz,
  verified_by uuid,
  verified_valuation numeric,
  verifier_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.startup_valuation_reports TO authenticated;
GRANT ALL ON public.startup_valuation_reports TO service_role;
ALTER TABLE public.startup_valuation_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS svr_read ON public.startup_valuation_reports;
CREATE POLICY svr_read ON public.startup_valuation_reports FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
DROP POLICY IF EXISTS svr_insert ON public.startup_valuation_reports;
CREATE POLICY svr_insert ON public.startup_valuation_reports FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid() AND status = 'draft' AND verified_at IS NULL AND verified_by IS NULL);
DROP POLICY IF EXISTS svr_update ON public.startup_valuation_reports;
CREATE POLICY svr_update ON public.startup_valuation_reports FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid() AND status IN ('draft','rejected'))
  WITH CHECK (owner_user_id = auth.uid() AND status IN ('draft','rejected') AND verified_by IS NULL);

CREATE OR REPLACE FUNCTION public.valuation_report_request_verification(_report_id uuid)
RETURNS public.startup_valuation_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.startup_valuation_reports;
BEGIN
  UPDATE public.startup_valuation_reports SET status='submitted', submitted_at=now(), updated_at=now()
   WHERE id=_report_id AND owner_user_id=auth.uid() AND status IN ('draft','rejected') RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Report not found or already submitted'; END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.valuation_report_request_verification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valuation_report_request_verification(uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.letter_gard_template_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_name text NOT NULL,
  department text,
  user_id uuid,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lg_tpl_access_uq ON public.letter_gard_template_access(template_name, coalesce(department,''), coalesce(user_id,'00000000-0000-0000-0000-000000000000'::uuid));
GRANT SELECT ON public.letter_gard_template_access TO authenticated;
GRANT ALL ON public.letter_gard_template_access TO service_role;
ALTER TABLE public.letter_gard_template_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_tpl_access_read ON public.letter_gard_template_access;
CREATE POLICY lg_tpl_access_read ON public.letter_gard_template_access FOR SELECT TO authenticated
  USING (public.letter_gard_admin() OR user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.letter_gard_template_allowed(_template text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.letter_gard_admin()
    OR NOT EXISTS (SELECT 1 FROM public.letter_gard_template_access WHERE template_name=_template)
    OR EXISTS (SELECT 1 FROM public.letter_gard_template_access a WHERE a.template_name=_template AND a.enabled
       AND (a.user_id=auth.uid() OR (a.department IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.department_staff d WHERE d.user_id=auth.uid() AND d.active AND lower(d.department)=lower(a.department)))))
$$;
CREATE OR REPLACE FUNCTION public.letter_gard_template_grant(_template text, _department text DEFAULT NULL, _email text DEFAULT NULL, _enabled boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _uid uuid; _dept text := nullif(trim(coalesce(_department,'')),'');
BEGIN
  IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can change template access'; END IF;
  IF nullif(trim(coalesce(_email,'')),'') IS NOT NULL THEN
    SELECT id INTO _uid FROM auth.users WHERE lower(email)=lower(trim(_email)) AND email_confirmed_at IS NOT NULL;
    IF _uid IS NULL THEN RAISE EXCEPTION 'No verified account with this email'; END IF;
    _dept := NULL;
  ELSIF _dept IS NULL THEN RAISE EXCEPTION 'Choose a department or an email';
  END IF;
  INSERT INTO public.letter_gard_template_access(template_name, department, user_id, enabled)
  VALUES (_template, _dept, _uid, _enabled)
  ON CONFLICT (template_name, coalesce(department,''), coalesce(user_id,'00000000-0000-0000-0000-000000000000'::uuid))
  DO UPDATE SET enabled=excluded.enabled, updated_at=now();
END $$;

CREATE OR REPLACE FUNCTION public.can_manage_registration_request(_req_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR EXISTS (
    SELECT 1 FROM public.account_signup_requests r WHERE r.id=_req_id AND r.mapped_staff_id=auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.registration_request_decide(_id uuid, _approve boolean, _note text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.has_role(auth.uid(),'admin') THEN
    UPDATE public.account_signup_requests SET admin_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
      admin_note=coalesce(_note,''), admin_decided_by=auth.uid(), admin_decided_at=now(), updated_at=now() WHERE id=_id;
  ELSIF EXISTS (SELECT 1 FROM public.account_signup_requests WHERE id=_id AND mapped_staff_id=auth.uid()) THEN
    UPDATE public.account_signup_requests SET staff_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
      staff_note=coalesce(_note,''), staff_decided_at=now(), updated_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Only the relevant person or Administrator can decide this request';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.link_generated_volunteer(_volunteer_id uuid, _user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.volunteers SET user_id=_user_id, updated_at=now() WHERE id=_volunteer_id AND (user_id IS NULL OR user_id=_user_id);
END $$;
REVOKE ALL ON FUNCTION public.link_generated_volunteer(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_generated_volunteer(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.registration_request_decide(uuid,boolean,text), public.can_manage_registration_request(uuid), public.letter_gard_template_grant(text,text,text,boolean) FROM anon;