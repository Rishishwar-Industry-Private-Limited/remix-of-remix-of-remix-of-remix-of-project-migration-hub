-- RILOYD: volunteer ID card token, college partner portal, investor deal room (NDA) and manpower margins. Run once in your own Supabase after schema.sql.
-- 1) Volunteer ID card: a private token printed in the card's QR code; scanning it opens the public verify page.
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS card_token text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');
CREATE UNIQUE INDEX IF NOT EXISTS volunteers_card_token_key ON public.volunteers (card_token);

-- 2) College / school partner sub-portal (MoU optional): each institute gets its own referral code and a student report.
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS partner_code text;
UPDATE public.hr_institutes SET partner_code = 'INST-' || upper(substr(md5(id::text), 1, 6)) WHERE partner_code IS NULL;
ALTER TABLE public.hr_institutes ALTER COLUMN partner_code SET DEFAULT ('INST-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)));
ALTER TABLE public.hr_institutes ALTER COLUMN partner_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hr_institutes_partner_code_key ON public.hr_institutes (partner_code);
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS mou_accepted_at timestamptz;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS mou_accepted_name text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.institute_partner_info()
RETURNS TABLE (institute_id uuid, name text, partner_code text, mou_accepted_at timestamptz, mou_accepted_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, i.name, i.partner_code, i.mou_accepted_at, i.mou_accepted_name
  FROM public.hr_institutes i WHERE i.id::text = public.institute_of_caller()::text;
$$;
REVOKE ALL ON FUNCTION public.institute_partner_info() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.institute_partner_info() TO authenticated;

CREATE OR REPLACE FUNCTION public.institute_accept_mou(_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF length(trim(coalesce(_name, ''))) < 3 THEN RAISE EXCEPTION 'Type the full name of the person accepting.'; END IF;
  UPDATE public.hr_institutes SET mou_accepted_at = now(), mou_accepted_name = left(trim(_name), 120)
  WHERE id::text = public.institute_of_caller()::text AND mou_accepted_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.institute_accept_mou(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.institute_accept_mou(text) TO authenticated;

-- Students who registered with this institute's code: progress only, no contact details.
CREATE OR REPLACE FUNCTION public.institute_student_report()
RETURNS TABLE (programme text, reference text, student_name text, class_or_course text, place text, submitted_at timestamptz, payment_status text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (SELECT upper(partner_code) AS code FROM public.hr_institutes WHERE id::text = public.institute_of_caller()::text)
  SELECT 'Scholarship / Education Support'::text, e.ack_number::text, e.student_name::text,
         coalesce(nullif(e.current_class::text, ''), nullif(e.course_name::text, ''), e.student_category::text),
         concat_ws(', ', nullif(e.district::text, ''), nullif(e.state::text, '')),
         e.created_at, e.payment_status::text, e.status::text
  FROM public.education_support_registrations e, me WHERE upper(coalesce(e.coordinator_code, '')) = me.code
  UNION ALL
  SELECT 'Young Innovators 2026'::text, y.application_code::text, y.student_name::text, y.school_class::text, y.city::text, y.created_at,
         CASE WHEN EXISTS (SELECT 1 FROM public.programme_payments p WHERE (p.application_id = y.id OR p.provider_payment_id = y.application_code) AND p.status = 'paid') THEN 'paid'
              WHEN EXISTS (SELECT 1 FROM public.programme_payments p WHERE (p.application_id = y.id OR p.provider_payment_id = y.application_code) AND p.status = 'reference_submitted') THEN 'reference_submitted'
              ELSE 'pending' END,
         y.status::text
  FROM public.young_innovators_registrations y, me WHERE upper(coalesce(y.coordinator_code, '')) = me.code
  ORDER BY 6 DESC;
$$;
REVOKE ALL ON FUNCTION public.institute_student_report() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.institute_student_report() TO authenticated;

-- 3) Investor deal room: private link per investor; NDA first, then deck/business details unlock; every view logged.
CREATE TABLE public.deal_room_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.registration_applications(id) ON DELETE CASCADE,
  investor_name text NOT NULL,
  investor_firm text NOT NULL DEFAULT '',
  investor_email text NOT NULL DEFAULT '',
  token text NOT NULL UNIQUE DEFAULT (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at timestamptz,
  nda_signed_at timestamptz,
  nda_signed_name text NOT NULL DEFAULT '',
  nda_ip text,
  nda_version text NOT NULL DEFAULT '',
  view_count integer NOT NULL DEFAULT 0,
  last_viewed_at timestamptz
);
CREATE TABLE public.deal_room_events (
  id bigserial PRIMARY KEY,
  access_id uuid NOT NULL REFERENCES public.deal_room_access(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('opened', 'nda_signed', 'deck_opened', 'video_opened')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deal_room_access_app_idx ON public.deal_room_access (application_id);
CREATE INDEX deal_room_events_access_idx ON public.deal_room_events (access_id);
GRANT SELECT, INSERT, UPDATE ON public.deal_room_access TO authenticated;
GRANT SELECT ON public.deal_room_events TO authenticated;
GRANT ALL ON public.deal_room_access, public.deal_room_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.deal_room_events_id_seq TO service_role;
ALTER TABLE public.deal_room_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_room_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ventures desk reads deal rooms" ON public.deal_room_access FOR SELECT TO authenticated USING (public.pitch_can_score());
CREATE POLICY "ventures desk creates deal rooms" ON public.deal_room_access FOR INSERT TO authenticated WITH CHECK (public.pitch_can_score() AND created_by = auth.uid());
CREATE POLICY "ventures desk updates deal rooms" ON public.deal_room_access FOR UPDATE TO authenticated USING (public.pitch_can_score()) WITH CHECK (public.pitch_can_score());
CREATE POLICY "ventures desk reads deal room events" ON public.deal_room_events FOR SELECT TO authenticated USING (public.pitch_can_score());-- Partner institutes, candidates and startup/business clients now see their own portals after sign-in (these were missing from the dashboard list).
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
REVOKE ALL ON FUNCTION public.my_dashboards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_dashboards() TO authenticated, service_role;