-- Sales team: Admin creates/promotes/maps; BDM/ASM/SM/SSM add people who stay without access until Admin or HR verifies;
-- ASM/SM/SSM get the recruitment portal.

ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS requested_by uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS requested_at timestamptz;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS proposed_salary numeric;
UPDATE public.crm_memberships SET verified_at = created_at WHERE verified_at IS NULL AND requested_by IS NULL;

-- A person added by a manager can never be switched on except through crm_verify_member.
CREATE OR REPLACE FUNCTION public.crm_membership_pending_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.requested_by IS NOT NULL AND NEW.verified_at IS NULL AND NEW.active THEN
    RAISE EXCEPTION 'This employee is waiting for Admin or HR verification' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_membership_pending_guard ON public.crm_memberships;
CREATE TRIGGER crm_membership_pending_guard BEFORE INSERT OR UPDATE ON public.crm_memberships
  FOR EACH ROW EXECUTE FUNCTION public.crm_membership_pending_guard();

-- Admin onboarding counts as verification.
CREATE OR REPLACE FUNCTION public.crm_onboard_member(_user_id uuid, _input jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _role text := _input->>'role'; _manager uuid := nullif(coalesce(_input->>'managerId', ''), '')::uuid;
  _code text := upper(btrim(coalesce(_input->>'employeeCode', ''))); _need text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF _user_id IS NULL OR _role IS NULL OR _role NOT IN ('sales','support','SSM','SM','ASM','BDM','BDE','JBDE') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  IF _code = '' OR btrim(coalesce(_input->>'fullName', '')) = '' THEN RAISE EXCEPTION 'Employee code and name are required'; END IF;
  _need := CASE WHEN public.crm_rank(_role) IS NULL THEN 'BDM' ELSE public.crm_senior_role(_role) END;
  IF _manager IS NOT NULL THEN
    IF _need IS NULL THEN RAISE EXCEPTION 'An SSM reports to the admin, not to a manager'; END IF;
    IF _manager = _user_id OR NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _manager AND active AND role = _need) THEN
      RAISE EXCEPTION 'Manager must be an active %', _need;
    END IF;
    IF _user_id = ANY(public.crm_upline(_manager)) THEN RAISE EXCEPTION 'This would make a loop in the reporting line'; END IF;
  END IF;
  INSERT INTO public.crm_memberships (user_id, role, manager_id, active, verified_at, verified_by)
  VALUES (_user_id, _role, _manager, coalesce((_input->>'active')::boolean, true), now(), auth.uid())
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, manager_id = EXCLUDED.manager_id, active = EXCLUDED.active,
    verified_at = coalesce(public.crm_memberships.verified_at, now()), verified_by = coalesce(public.crm_memberships.verified_by, auth.uid());
  INSERT INTO public.crm_employee_profiles (user_id, employee_code, full_name, phone, designation, photo_url, joining_date)
  VALUES (_user_id, _code, btrim(_input->>'fullName'), btrim(coalesce(_input->>'phone', '')), btrim(coalesce(_input->>'designation', '')),
    nullif(btrim(coalesce(_input->>'photoUrl', '')), ''), coalesce(nullif(coalesce(_input->>'joiningDate', ''), '')::date, current_date))
  ON CONFLICT (user_id) DO UPDATE SET employee_code = EXCLUDED.employee_code, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
    designation = EXCLUDED.designation, photo_url = EXCLUDED.photo_url, joining_date = EXCLUDED.joining_date;
END $function$;

-- Admin only: promote / change role, change who someone reports to (team mapping), switch access on or off.
CREATE OR REPLACE FUNCTION public.crm_admin_update_member(_user_id uuid, _role text, _manager uuid, _active boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _need text; _old record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _old FROM public.crm_memberships WHERE user_id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not a sales employee'; END IF;
  IF _old.requested_by IS NOT NULL AND _old.verified_at IS NULL THEN RAISE EXCEPTION 'Verify this employee first'; END IF;
  IF _role IS NULL OR _role NOT IN ('sales','support','SSM','SM','ASM','BDM','BDE','JBDE') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  _need := CASE WHEN public.crm_rank(_role) IS NULL THEN 'BDM' ELSE public.crm_senior_role(_role) END;
  IF _manager IS NOT NULL THEN
    IF _need IS NULL THEN RAISE EXCEPTION 'An SSM reports to the admin, not to a manager'; END IF;
    IF _manager = _user_id OR NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _manager AND active AND role = _need) THEN
      RAISE EXCEPTION 'Manager must be an active %', _need;
    END IF;
    IF _user_id = ANY(public.crm_upline(_manager)) THEN RAISE EXCEPTION 'This would make a loop in the reporting line'; END IF;
  END IF;
  UPDATE public.crm_memberships SET role = _role, manager_id = _manager, active = coalesce(_active, active) WHERE user_id = _user_id;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (auth.uid(), 'sales_member_updated', 'crm_memberships', _user_id::text,
    jsonb_build_object('old_role', _old.role, 'new_role', _role, 'old_manager', _old.manager_id, 'new_manager', _manager, 'active', _active));
END $function$;

-- BDM / ASM / SM / SSM add someone below them. The person gets NO access until Admin or HR verifies.
CREATE OR REPLACE FUNCTION public.crm_request_member(_user_id uuid, _input jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _me uuid := auth.uid(); _my text; _role text := _input->>'role';
  _manager uuid := nullif(coalesce(_input->>'managerId', ''), '')::uuid; _need text;
  _code text := upper(btrim(coalesce(_input->>'employeeCode', ''))); _old record; _salary numeric := nullif(coalesce(_input->>'monthlySalary', ''), '')::numeric;
BEGIN
  SELECT role INTO _my FROM public.crm_memberships WHERE user_id = _me AND active;
  IF _me IS NULL OR _my IS NULL OR _my NOT IN ('BDM','ASM','SM','SSM') THEN RAISE EXCEPTION 'Only a BDM, ASM, SM or SSM can add employees' USING ERRCODE = '42501'; END IF;
  IF _user_id IS NULL OR _user_id = _me THEN RAISE EXCEPTION 'Invalid employee'; END IF;
  IF public.has_role(_user_id, 'admin') THEN RAISE EXCEPTION 'This account is an administrator'; END IF;
  IF _role IS NULL OR public.crm_rank(_role) IS NULL OR public.crm_rank(_role) <= public.crm_rank(_my) THEN RAISE EXCEPTION 'You can only add roles below your own'; END IF;
  IF _code = '' OR btrim(coalesce(_input->>'fullName', '')) = '' THEN RAISE EXCEPTION 'Employee code and name are required'; END IF;
  IF _salary IS NOT NULL AND (_salary < 0 OR _salary > 100000000) THEN RAISE EXCEPTION 'Invalid salary'; END IF;
  _need := public.crm_senior_role(_role);
  IF _manager IS NULL AND _need = _my THEN _manager := _me; END IF;
  IF _manager IS NULL THEN RAISE EXCEPTION 'Choose the % this person reports to', _need; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _manager AND active AND role = _need) THEN RAISE EXCEPTION 'Manager must be an active %', _need; END IF;
  IF _manager <> _me AND NOT (_me = ANY(public.crm_upline(_manager))) THEN RAISE EXCEPTION 'The manager must be in your own team'; END IF;
  SELECT * INTO _old FROM public.crm_memberships WHERE user_id = _user_id;
  IF FOUND AND NOT (_old.requested_by IS NOT NULL AND _old.verified_at IS NULL) THEN RAISE EXCEPTION 'This person is already a sales employee'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_employee_profiles WHERE employee_code = _code AND user_id <> _user_id) THEN RAISE EXCEPTION 'Employee code already used'; END IF;
  INSERT INTO public.crm_memberships (user_id, role, manager_id, active, requested_by, requested_at, proposed_salary)
  VALUES (_user_id, _role, _manager, false, _me, now(), _salary)
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, manager_id = EXCLUDED.manager_id, active = false,
    requested_by = EXCLUDED.requested_by, requested_at = now(), proposed_salary = EXCLUDED.proposed_salary;
  INSERT INTO public.crm_employee_profiles (user_id, employee_code, full_name, phone, designation, joining_date)
  VALUES (_user_id, _code, btrim(_input->>'fullName'), btrim(coalesce(_input->>'phone', '')), btrim(coalesce(_input->>'designation', '')),
    coalesce(nullif(coalesce(_input->>'joiningDate', ''), '')::date, current_date))
  ON CONFLICT (user_id) DO UPDATE SET employee_code = EXCLUDED.employee_code, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
    designation = EXCLUDED.designation, joining_date = EXCLUDED.joining_date;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (_me, 'sales_member_requested', 'crm_memberships', _user_id::text, jsonb_build_object('role', _role, 'manager', _manager));
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT DISTINCT x.uid, 'action', 'New sales employee to verify', btrim(_input->>'fullName') || ' (' || _role || ') was added by ' || coalesce(public.person_name(_me), 'a manager') || '. Verify before they get access.', '/admin'
  FROM (SELECT user_id AS uid FROM public.user_roles WHERE role = 'admin' UNION SELECT user_id FROM public.department_staff WHERE department = 'hr' AND active) x;
END $function$;

-- People waiting for verification: Admin/HR see all, a manager sees the ones they or their team added.
CREATE OR REPLACE FUNCTION public.crm_pending_members()
 RETURNS TABLE(user_id uuid, email text, full_name text, employee_code text, phone text, designation text, joining_date date, role text,
   manager_id uuid, manager_name text, requested_by uuid, requester_name text, requested_at timestamptz, proposed_salary numeric)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _me uuid := auth.uid(); _all boolean;
BEGIN
  IF _me IS NULL THEN RETURN; END IF;
  _all := public.has_role(_me, 'admin') OR public.hr_staff();
  RETURN QUERY SELECT m.user_id, coalesce(u.email, '')::text, coalesce(p.full_name, '')::text, coalesce(p.employee_code, '')::text, coalesce(p.phone, '')::text,
      coalesce(p.designation, '')::text, p.joining_date, m.role, m.manager_id, coalesce(public.person_name(m.manager_id), '')::text, m.requested_by,
      coalesce(public.person_name(m.requested_by), '')::text, m.requested_at, m.proposed_salary
    FROM public.crm_memberships m LEFT JOIN auth.users u ON u.id = m.user_id LEFT JOIN public.crm_employee_profiles p ON p.user_id = m.user_id
    WHERE m.requested_by IS NOT NULL AND m.verified_at IS NULL
      AND (_all OR m.requested_by = _me OR _me = ANY(public.crm_upline(m.requested_by)))
    ORDER BY m.requested_at DESC;
END $function$;

-- Admin or HR approves (access switches on) or rejects (the request is removed; the login keeps no access).
CREATE OR REPLACE FUNCTION public.crm_verify_member(_user_id uuid, _approve boolean, _note text DEFAULT '')
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _me uuid := auth.uid(); _m record; _name text;
BEGIN
  IF _me IS NULL OR NOT (public.has_role(_me, 'admin') OR public.hr_staff()) THEN RAISE EXCEPTION 'Only Admin or HR can verify employees' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _m FROM public.crm_memberships WHERE user_id = _user_id;
  IF NOT FOUND OR _m.requested_by IS NULL OR _m.verified_at IS NOT NULL THEN RAISE EXCEPTION 'Nothing waiting for verification'; END IF;
  IF _user_id = _me THEN RAISE EXCEPTION 'You cannot verify yourself'; END IF;
  _name := coalesce(public.person_name(_user_id), 'The employee');
  IF _approve THEN
    IF _m.manager_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _m.manager_id AND active AND role = public.crm_senior_role(_m.role)) THEN
      RAISE EXCEPTION 'Their manager is no longer an active %', public.crm_senior_role(_m.role);
    END IF;
    UPDATE public.crm_memberships SET verified_at = now(), verified_by = _me, active = true WHERE user_id = _user_id;
  ELSE
    DELETE FROM public.crm_memberships WHERE user_id = _user_id;
    DELETE FROM public.crm_employee_profiles WHERE user_id = _user_id;
  END IF;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (_me, CASE WHEN _approve THEN 'sales_member_verified' ELSE 'sales_member_rejected' END, 'crm_memberships', _user_id::text,
    jsonb_build_object('role', _m.role, 'requested_by', _m.requested_by, 'note', left(coalesce(_note, ''), 300)));
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  VALUES (_m.requested_by, 'action', CASE WHEN _approve THEN 'Employee verified' ELSE 'Employee not approved' END,
    _name || ' (' || _m.role || ') ' || CASE WHEN _approve THEN 'is verified and can now sign in to the CRM.' ELSE 'was not approved.' || CASE WHEN coalesce(_note, '') <> '' THEN ' Reason: ' || left(_note, 300) ELSE '' END END, '/crm');
  RETURN CASE WHEN _approve THEN 'verified' ELSE 'rejected' END;
END $function$;

REVOKE ALL ON FUNCTION public.crm_admin_update_member(uuid, text, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_request_member(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_pending_members() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_verify_member(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_admin_update_member(uuid, text, uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_request_member(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_pending_members() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_verify_member(uuid, boolean, text) TO authenticated, service_role;

-- Users & access: show people waiting for verification as "pending:<role>".
CREATE OR REPLACE FUNCTION public.admin_user_directory()
 RETURNS TABLE(access text[], confirmed boolean, created_at timestamp with time zone, email text, employee_code text, full_name text, last_sign_in_at timestamp with time zone, user_id uuid)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 RETURN QUERY SELECT ARRAY(SELECT ur.role::text FROM user_roles ur WHERE ur.user_id=u.id
     UNION SELECT cm.role::text FROM crm_memberships cm WHERE cm.user_id=u.id AND cm.active
     UNION SELECT 'pending:'||cm.role FROM crm_memberships cm WHERE cm.user_id=u.id AND cm.requested_by IS NOT NULL AND cm.verified_at IS NULL
     UNION SELECT ds.department||':'||ds.level FROM department_staff ds WHERE ds.user_id=u.id AND ds.active),
   u.email_confirmed_at IS NOT NULL, u.created_at, coalesce(u.email, '')::text, coalesce(p.employee_code,'')::text, person_name(u.id)::text, u.last_sign_in_at, u.id
 FROM auth.users u LEFT JOIN crm_employee_profiles p ON p.user_id=u.id;
END $function$;

-- Recruitment portal: HR staff and admins as before, plus active ASM, SM and SSM.
CREATE OR REPLACE FUNCTION public.hr_recruiter()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (public.hr_staff()
    OR EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = auth.uid() AND active AND role IN ('ASM','SM','SSM')))
$$;
GRANT EXECUTE ON FUNCTION public.hr_recruiter() TO authenticated, service_role;

DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_job_openings;
CREATE POLICY sales_recruiter_all ON public.hr_job_openings FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_candidates;
CREATE POLICY sales_recruiter_all ON public.hr_candidates FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_interview_rounds;
CREATE POLICY sales_recruiter_all ON public.hr_interview_rounds FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_assessments;
CREATE POLICY sales_recruiter_all ON public.hr_assessments FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_candidate_events;
CREATE POLICY sales_recruiter_all ON public.hr_candidate_events FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_candidate_messages;
CREATE POLICY sales_recruiter_all ON public.hr_candidate_messages FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_all ON public.hr_referral_links;
CREATE POLICY sales_recruiter_all ON public.hr_referral_links FOR ALL TO authenticated USING (public.hr_recruiter()) WITH CHECK (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_read ON public.hr_referral_payouts;
CREATE POLICY sales_recruiter_read ON public.hr_referral_payouts FOR SELECT TO authenticated USING (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_read ON public.hr_institutes;
CREATE POLICY sales_recruiter_read ON public.hr_institutes FOR SELECT TO authenticated USING (public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_read ON public.hr_letter_templates;
CREATE POLICY sales_recruiter_read ON public.hr_letter_templates FOR SELECT TO authenticated USING (public.hr_recruiter());

DROP POLICY IF EXISTS sales_recruiter_resume_read ON storage.objects;
CREATE POLICY sales_recruiter_resume_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'hr-resumes' AND public.hr_recruiter());
DROP POLICY IF EXISTS sales_recruiter_resume_insert ON storage.objects;
CREATE POLICY sales_recruiter_resume_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'hr-resumes' AND name NOT LIKE '%..%' AND (storage.foldername(name))[1] = 'hr' AND public.hr_recruiter());