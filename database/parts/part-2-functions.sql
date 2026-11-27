-- PART 2 (Functions). Run after part-1.
BEGIN;
SET LOCAL check_function_bodies = off;
SET LOCAL client_min_messages = warning;
-- ===== 5) Functions (replaced with the app's current version) =====
DO $riloyd_do_0$ DECLARE d text := $riloyd_fn_0$CREATE OR REPLACE FUNCTION public._meeting_visible(_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND ( public.has_role(auth.uid(), 'admin') OR EXISTS(SELECT 1 FROM meetings WHERE id=_id AND organizer_id=auth.uid()) OR EXISTS(SELECT 1 FROM meeting_attendees WHERE meeting_id=_id AND user_id=auth.uid()))
$function$$riloyd_fn_0$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._meeting_visible(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _meeting_visible: %', SQLERRM; END;
END $riloyd_do_0$;
DO $riloyd_do_1$ DECLARE d text := $riloyd_fn_1$CREATE OR REPLACE FUNCTION public._notify_payment_staff(_title text, _body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.notifications(user_id, kind, title, body, link)
  SELECT u.id, 'action', left(_title, 160), left(coalesce(_body, ''), 300),
         CASE WHEN public.has_role(u.id, 'admin') THEN '/admin#payment-verification' ELSE '/finance#f-payments' END
  FROM auth.users u
  WHERE u.id IS DISTINCT FROM auth.uid()
    AND (public.has_role(u.id, 'admin')
         OR EXISTS (SELECT 1 FROM public.department_staff d WHERE d.user_id = u.id AND d.active AND d.department IN ('accounts', 'finance')));
END $function$$riloyd_fn_1$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._notify_payment_staff(_title text, _body text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _notify_payment_staff: %', SQLERRM; END;
END $riloyd_do_1$;
DO $riloyd_do_2$ DECLARE d text := $riloyd_fn_2$CREATE OR REPLACE FUNCTION public._payment_apply(_source text, _id uuid, _approve boolean, _note text, _method text, _import uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_collections; v_txn text;
BEGIN
  IF _source = 'programme' THEN
    UPDATE public.programme_payments SET status = CASE WHEN _approve THEN 'paid' ELSE 'failed' END, paid_at = CASE WHEN _approve THEN now() ELSE NULL END
      WHERE id = _id AND status NOT IN ('paid','failed') RETURNING provider_reference INTO v_txn;
  ELSIF _source = 'education' THEN
    UPDATE public.education_support_registrations SET payment_status = CASE WHEN _approve THEN 'paid' ELSE 'failed' END
      WHERE id = _id AND payment_status NOT IN ('paid','failed') RETURNING payment_reference INTO v_txn;
  ELSIF _source = 'crm' THEN
    SELECT * INTO c FROM public.crm_collections WHERE id = _id FOR UPDATE;
    IF NOT FOUND OR c.status <> 'unverified' THEN RETURN 'skipped'; END IF;
    IF _method <> 'auto' AND NOT public.fin_access() THEN RETURN 'needs_accounts'; END IF;
    IF _method = 'auto' OR (auth.uid() IN (c.owner_id, c.recorded_by) AND NOT public.has_role(auth.uid(), 'admin')) THEN RETURN 'own_collection'; END IF;
    UPDATE public.crm_collections SET status = CASE WHEN _approve THEN 'verified' ELSE 'rejected' END, verified_by = auth.uid(), verified_at = now(), verify_note = coalesce(_note, '')
      WHERE id = _id;
    v_txn := c.reference;
  ELSE
    RAISE EXCEPTION 'Unknown payment source';
  END IF;
  IF v_txn IS NULL THEN RETURN 'skipped'; END IF;
  INSERT INTO public.payment_verification_log (source, record_id, txn_id, action, method, note, import_id)
  VALUES (_source, _id, public.payment_txn_norm(v_txn), CASE WHEN _approve THEN 'verified' ELSE 'rejected' END, _method, coalesce(_note, ''), _import);
  RETURN CASE WHEN _approve THEN 'verified' ELSE 'rejected' END;
END $function$$riloyd_fn_2$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._payment_apply(_source text, _id uuid, _approve boolean, _note text, _method text, _import uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _payment_apply: %', SQLERRM; END;
END $riloyd_do_2$;
DO $riloyd_do_3$ DECLARE d text := $riloyd_fn_3$CREATE OR REPLACE FUNCTION public._payment_match_txn(_txn text, _amount numeric, _upload_dupe boolean, _import uuid, _method text DEFAULT 'bulk'::text, OUT result text, OUT reason text, OUT m_source text, OUT m_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; v record; r text;
BEGIN
  SELECT count(*) INTO n FROM public.payment_txn_entries_for(_txn) e WHERE e.state <> 'rejected';
  IF n = 0 THEN result := 'unmatched'; reason := 'No form or collection has this transaction ID yet'; RETURN; END IF;
  IF n > 1 THEN result := 'suspect'; reason := format('Same transaction ID on %s entries', n); RETURN; END IF;
  SELECT * INTO v FROM public.payment_txn_entries_for(_txn) e WHERE e.state <> 'rejected' LIMIT 1;
  m_source := v.source; m_id := v.record_id;
  IF v.state = 'verified' THEN result := 'already_verified'; reason := ''; RETURN; END IF;
  IF _upload_dupe THEN result := 'suspect'; reason := 'This transaction ID is more than once in the gateway file'; RETURN; END IF;
  IF _amount IS NOT NULL AND v.amount > 0 AND _amount + 1 < v.amount THEN
    result := 'suspect'; reason := format('Gateway amount %s is less than the expected %s', _amount, v.amount); RETURN;
  END IF;
  r := public._payment_apply(v.source, v.record_id, true, 'Matched with the payment gateway file', _method, _import);
  IF r = 'verified' THEN result := 'matched'; reason := '';
  ELSIF r = 'own_collection' THEN result := 'suspect'; reason := 'Sales collection: another Accounts person must verify it';
  ELSIF r = 'needs_accounts' THEN result := 'suspect'; reason := 'Sales collection: Accounts must verify it';
  ELSE result := 'already_verified'; reason := ''; END IF;
END $function$$riloyd_fn_3$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._payment_match_txn(_txn text, _amount numeric, _upload_dupe boolean, _import uuid, _method text, OUT result text, OUT reason text, OUT m_source text, OUT m_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _payment_match_txn: %', SQLERRM; END;
END $riloyd_do_3$;
DO $riloyd_do_4$ DECLARE d text := $riloyd_fn_4$CREATE OR REPLACE FUNCTION public._request_dispatch(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests; BEGIN
SELECT * INTO r FROM requests WHERE id=_id;
INSERT INTO notifications(user_id,kind,title,body,link)
SELECT u.id,'action',r.code||' · '||r.title,'Waiting for '||coalesce(r.current_step,r.status),'request:'||r.id
FROM auth.users u WHERE u.id<>r.applicant_id AND
(public.has_role(u.id,'admin') OR (r.status='pending' AND (u.id=r.manager_id AND r.current_step IN ('manager','coordinator') OR EXISTS(SELECT 1 FROM department_staff d WHERE d.user_id=u.id AND d.active AND d.department=r.current_step))));
END;
$function$$riloyd_fn_4$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._request_dispatch(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _request_dispatch: %', SQLERRM; END;
END $riloyd_do_4$;
DO $riloyd_do_5$ DECLARE d text := $riloyd_fn_5$CREATE OR REPLACE FUNCTION public._request_event(_id uuid, _action text, _note text, _step text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
INSERT INTO request_events(request_id,actor_id,actor_name,action,note,step) VALUES(_id,auth.uid(),CASE WHEN auth.uid() IS NULL THEN 'System' ELSE public.person_name(auth.uid()) END,_action,coalesce(_note,''),_step);
INSERT INTO audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),_action,'requests',_id::text,jsonb_build_object('note',_note,'step',_step));
INSERT INTO notifications(user_id,kind,title,body,link) SELECT applicant_id,'info',code||' · '||_action,coalesce(_note,''),'request:'||id FROM requests WHERE id=_id;
END;
$function$$riloyd_fn_5$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._request_event(_id uuid, _action text, _note text, _step text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _request_event: %', SQLERRM; END;
END $riloyd_do_5$;
DO $riloyd_do_6$ DECLARE d text := $riloyd_fn_6$CREATE OR REPLACE FUNCTION public._request_visible(_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM requests r WHERE r.id=_id AND (public._work_team(r.applicant_id) OR public.request_can_act(r.id) OR EXISTS(SELECT 1 FROM department_staff d WHERE d.user_id=auth.uid() AND d.active AND d.department=ANY(r.steps))))
$function$$riloyd_fn_6$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._request_visible(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _request_visible: %', SQLERRM; END;
END $riloyd_do_6$;
DO $riloyd_do_7$ DECLARE d text := $riloyd_fn_7$CREATE OR REPLACE FUNCTION public._work_department(_dept text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR EXISTS (SELECT 1 FROM department_staff WHERE user_id=auth.uid() AND active AND department=_dept))
$function$$riloyd_fn_7$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._work_department(_dept text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _work_department: %', SQLERRM; END;
END $riloyd_do_7$;
DO $riloyd_do_8$ DECLARE d text := $riloyd_fn_8$CREATE OR REPLACE FUNCTION public._work_manager(_uid uuid)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT coalesce((SELECT manager_id FROM crm_memberships WHERE user_id=_uid AND active),(SELECT u.id FROM volunteers v JOIN auth.users u ON u.id=v.employee_id WHERE v.user_id=_uid LIMIT 1)) WHERE auth.uid() IS NOT NULL
$function$$riloyd_fn_8$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._work_manager(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _work_manager: %', SQLERRM; END;
END $riloyd_do_8$;
DO $riloyd_do_9$ DECLARE d text := $riloyd_fn_9$CREATE OR REPLACE FUNCTION public._work_team(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND (_uid=auth.uid() OR public._work_department('hr') OR public._work_manager(_uid)=auth.uid())
$function$$riloyd_fn_9$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public._work_team(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function _work_team: %', SQLERRM; END;
END $riloyd_do_9$;
DO $riloyd_do_10$ DECLARE d text := $riloyd_fn_10$CREATE OR REPLACE FUNCTION public.ack_state_code(_state text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(lpad(array_position(ARRAY['andhra pradesh','arunachal pradesh','assam','bihar','chhattisgarh','goa','gujarat','haryana','himachal pradesh','jharkhand',
    'karnataka','kerala','madhya pradesh','maharashtra','manipur','meghalaya','mizoram','nagaland','odisha','punjab',
    'rajasthan','sikkim','tamil nadu','telangana','tripura','uttar pradesh','uttarakhand','west bengal',
    'andaman and nicobar islands','chandigarh','dadra and nagar haveli and daman and diu','delhi','jammu and kashmir','ladakh','lakshadweep','puducherry'],
    lower(btrim(coalesce(_state, ''))))::text, 2, '0'), '00')
$function$$riloyd_fn_10$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.ack_state_code(_state text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function ack_state_code: %', SQLERRM; END;
END $riloyd_do_10$;
DO $riloyd_do_11$ DECLARE d text := $riloyd_fn_11$CREATE OR REPLACE FUNCTION public.admin_automation_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 RETURN jsonb_build_object('queued',(SELECT count(*) FROM sheet_mirror_queue),'failing',(SELECT count(*) FROM sheet_mirror_queue WHERE last_error IS NOT NULL AND last_error<>''),'oldest',(SELECT min(queued_at) FROM sheet_mirror_queue),'errors',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT * FROM sheet_mirror_queue WHERE last_error IS NOT NULL AND last_error<>'' ORDER BY queued_at LIMIT 50) q),'[]'::jsonb));
END $function$$riloyd_fn_11$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_automation_status()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_automation_status: %', SQLERRM; END;
END $riloyd_do_11$;
DO $riloyd_do_12$ DECLARE d text := $riloyd_fn_12$CREATE OR REPLACE FUNCTION public.admin_daily_digest(_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  d date := coalesce(_day, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  s timestamptz; e timestamptz; m date;
  forms jsonb; money jsonb; sales jsonb; hr jsonb; fin jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  s := d::timestamp AT TIME ZONE 'Asia/Kolkata'; e := s + interval '1 day'; m := date_trunc('month', d)::date;

  forms := jsonb_build_object(
    'Education Support', (SELECT count(*) FROM public.education_support_registrations WHERE created_at >= s AND created_at < e),
    'Young Innovators', (SELECT count(*) FROM public.young_innovators_registrations WHERE created_at >= s AND created_at < e),
    'Funding Programme', (SELECT count(*) FROM public.registration_applications WHERE category = 'funding' AND created_at >= s AND created_at < e),
    'Prototype Funding', (SELECT count(*) FROM public.registration_applications WHERE category = 'prototype' AND created_at >= s AND created_at < e),
    'Startup / mentor / investor / business', (SELECT count(*) FROM public.registration_applications WHERE category IN ('startup','mentor','investor','business') AND created_at >= s AND created_at < e),
    'Enquiries', (SELECT count(*) FROM public.contact_submissions WHERE created_at >= s AND created_at < e),
    'Foundation', (SELECT count(*) FROM public.foundation_submissions WHERE created_at >= s AND created_at < e),
    'Programme applications', (SELECT count(*) FROM public.programme_applications WHERE created_at >= s AND created_at < e),
    'Job applications', (SELECT count(*) FROM public.hr_candidates WHERE created_at >= s AND created_at < e),
    'Volunteer applications', (SELECT count(*) FROM public.volunteers WHERE created_at >= s AND created_at < e));

  money := jsonb_build_object(
    'sales_recorded', (SELECT coalesce(sum(amount), 0) FROM public.crm_collections WHERE collected_on = d AND status <> 'rejected'),
    'sales_verified', (SELECT coalesce(sum(amount), 0) FROM public.crm_collections WHERE status = 'verified' AND verified_at >= s AND verified_at < e),
    'programme_received', (SELECT coalesce(sum(amount_paise), 0) / 100.0 FROM public.programme_payments WHERE status <> 'failed' AND created_at >= s AND created_at < e),
    'programme_verified', (SELECT coalesce(sum(amount_paise), 0) / 100.0 FROM public.programme_payments WHERE status = 'paid' AND paid_at >= s AND paid_at < e),
    'education_received', (SELECT coalesce(sum(registration_fee), 0) FROM public.education_support_registrations WHERE payment_status <> 'failed' AND payment_reference_at >= s AND payment_reference_at < e),
    'education_verified', (SELECT coalesce(sum(r.registration_fee), 0) FROM public.payment_verification_log l JOIN public.education_support_registrations r ON r.id = l.record_id
                             WHERE l.source = 'education' AND l.action = 'verified' AND l.created_at >= s AND l.created_at < e),
    'waiting_check', (SELECT count(*) FROM public.programme_payments WHERE status = 'reference_submitted')
                   + (SELECT count(*) FROM public.education_support_registrations WHERE payment_status = 'reference_submitted')
                   + (SELECT count(*) FROM public.crm_collections WHERE status = 'unverified'));

  WITH people AS (
    SELECT mb.user_id, mb.role, coalesce(nullif(p.full_name, ''), 'Team member') AS name,
      (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c WHERE c.owner_id = mb.user_id AND c.status <> 'rejected' AND c.collected_on = d) AS today,
      (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c WHERE c.owner_id = mb.user_id AND c.status <> 'rejected' AND c.collected_on >= m AND c.collected_on < d) AS before_today,
      (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c WHERE c.owner_id = mb.user_id AND c.status = 'verified' AND c.collected_on >= m AND c.collected_on <= d) AS month_verified,
      (SELECT t.revenue_target FROM public.crm_targets t WHERE t.owner_id = mb.user_id AND t.month = m LIMIT 1) AS target
    FROM public.crm_memberships mb LEFT JOIN public.crm_employee_profiles p ON p.user_id = mb.user_id
    WHERE mb.active AND mb.role IN ('BDE','BDM','JBDE','ASM','SM','SSM'))
  SELECT jsonb_build_object(
    'achieved', coalesce((SELECT jsonb_agg(jsonb_build_object('name', name, 'role', role, 'amount', month_verified, 'target', target) ORDER BY month_verified DESC) FROM people WHERE coalesce(target, 0) > 0 AND month_verified >= target), '[]'::jsonb),
    'zero_broken', coalesce((SELECT jsonb_agg(jsonb_build_object('name', name, 'role', role, 'amount', today) ORDER BY today DESC) FROM people WHERE today > 0 AND before_today = 0), '[]'::jsonb),
    'still_zero', coalesce((SELECT jsonb_agg(jsonb_build_object('name', name, 'role', role) ORDER BY name) FROM people WHERE today = 0 AND before_today = 0), '[]'::jsonb),
    'team_size', (SELECT count(*) FROM people))
  INTO sales;

  hr := jsonb_build_object(
    'absent', (SELECT count(*) FROM public.attendance_records WHERE day = d AND status = 'absent'),
    'on_leave', (SELECT count(*) FROM public.attendance_records WHERE day = d AND status = 'leave'),
    'present', (SELECT count(*) FROM public.attendance_records WHERE day = d AND status IN ('present','wfh','half_day')),
    'not_marked', (SELECT count(*) FROM public.hr_employee_master h WHERE h.user_id IS NOT NULL AND coalesce(h.status, 'active') = 'active'
                     AND NOT EXISTS (SELECT 1 FROM public.attendance_records a WHERE a.user_id = h.user_id AND a.day = d)));

  fin := jsonb_build_object(
    'volunteer_payouts', (SELECT count(*) FROM public.volunteer_withdrawals WHERE status IN ('pending','processing')),
    'volunteer_payouts_amount', (SELECT coalesce(sum(amount), 0) FROM public.volunteer_withdrawals WHERE status IN ('pending','processing')),
    'referral_payouts', (SELECT count(*) FROM public.hr_referral_payouts WHERE status NOT IN ('paid','rejected','cancelled')),
    'referral_payouts_amount', (SELECT coalesce(sum(amount), 0) FROM public.hr_referral_payouts WHERE status NOT IN ('paid','rejected','cancelled')));

  RETURN jsonb_build_object('day', d, 'forms', forms, 'money', money, 'sales', sales, 'hr', hr, 'finance', fin);
END $function$$riloyd_fn_12$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_daily_digest(_day date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_daily_digest: %', SQLERRM; END;
END $riloyd_do_12$;
DO $riloyd_do_13$ DECLARE d text := $riloyd_fn_13$CREATE OR REPLACE FUNCTION public.admin_department_staff()
 RETURNS TABLE(user_id uuid, full_name text, email text, department text, level text, approval_limit numeric, active boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
  RETURN QUERY SELECT d.user_id, public.person_name(d.user_id)::text, coalesce(u.email, '')::text, d.department::text, d.level::text, d.approval_limit, d.active
  FROM public.department_staff d JOIN auth.users u ON u.id = d.user_id ORDER BY d.department, u.email;
END;
$function$$riloyd_fn_13$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_department_staff()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_department_staff: %', SQLERRM; END;
END $riloyd_do_13$;
DO $riloyd_do_14$ DECLARE d text := $riloyd_fn_14$CREATE OR REPLACE FUNCTION public.admin_import_records(_table text, _rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _allowed constant text[] := ARRAY['contact_submissions','registration_applications','employees','people_profiles',
    'customer_reports','country_logos','country_programme_fees','prototype_submissions','young_innovators_registrations'];
  _row jsonb; _cols text; _bad text; _n integer; _inserted integer := 0; _skipped integer := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF _table IS NULL OR NOT (_table = ANY (_allowed)) THEN RAISE EXCEPTION 'This table cannot be imported'; END IF;
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Provide 1 to 1000 rows'; END IF;
  FOR _row IN SELECT value FROM jsonb_array_elements(_rows) LOOP
    IF jsonb_typeof(_row) <> 'object' OR _row = '{}'::jsonb THEN RAISE EXCEPTION 'Each row must be a non-empty object'; END IF;
    SELECT k INTO _bad FROM jsonb_object_keys(_row) AS k
      WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = format('public.%I', _table)::regclass
                        AND a.attname = k AND a.attnum > 0 AND NOT a.attisdropped) LIMIT 1;
    IF _bad IS NOT NULL THEN RAISE EXCEPTION 'Unknown column %', _bad; END IF;
    SELECT string_agg(format('%I', k), ', ') INTO _cols FROM jsonb_object_keys(_row) AS k;
    EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT DO NOTHING',
      _table, _cols, _cols, _table) USING _row;
    GET DIAGNOSTICS _n = ROW_COUNT;
    IF _n > 0 THEN _inserted := _inserted + 1; ELSE _skipped := _skipped + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', _inserted, 'skipped', _skipped);
END $function$$riloyd_fn_14$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_import_records(_table text, _rows jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_import_records: %', SQLERRM; END;
END $riloyd_do_14$;
DO $riloyd_do_15$ DECLARE d text := $riloyd_fn_15$CREATE OR REPLACE FUNCTION public.admin_integration_status()
 RETURNS TABLE(provider text, config jsonb, enabled boolean, status text, last_error text, last_tested_at timestamp with time zone, last_sync_at timestamp with time zone, has_secret boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 RETURN QUERY SELECT c.provider,(SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}') FROM jsonb_each(c.config) e WHERE e.key IN ('organization_id','region','page_id','ad_account_id','accounts_domain','api_domain')),c.enabled,c.status,c.last_error,c.last_tested_at,c.last_sync_at,c.secret_cipher<>'' FROM public.integration_connections c;
END $function$$riloyd_fn_15$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_integration_status()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_integration_status: %', SQLERRM; END;
END $riloyd_do_15$;
DO $riloyd_do_16$ DECLARE d text := $riloyd_fn_16$CREATE OR REPLACE FUNCTION public.admin_people_mapping_track()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now(); NEW.updated_by := auth.uid();
  INSERT INTO public.admin_people_mapping_log(kind, person_id, old_rm, new_rm, old_bde, new_bde, note, changed_by)
  VALUES (NEW.kind, NEW.person_id, CASE WHEN TG_OP='UPDATE' THEN OLD.rm_user_id END, NEW.rm_user_id,
          CASE WHEN TG_OP='UPDATE' THEN OLD.bde_user_id END, NEW.bde_user_id, NEW.note, auth.uid());
  RETURN NEW;
END $function$$riloyd_fn_16$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_people_mapping_track()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_people_mapping_track: %', SQLERRM; END;
END $riloyd_do_16$;
DO $riloyd_do_17$ DECLARE d text := $riloyd_fn_17$CREATE OR REPLACE FUNCTION public.admin_period_report(_from date, _to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a timestamptz:=_from::timestamp AT TIME ZONE 'Asia/Kolkata'; b timestamptz:=(_to+1)::timestamp AT TIME ZONE 'Asia/Kolkata'; sales jsonb; support jsonb; hr jsonb; finance jsonb; ventures jsonb; research jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF _from IS NULL OR _to IS NULL OR _to<_from THEN RAISE EXCEPTION 'Invalid date range'; END IF;
 SELECT jsonb_build_object('leads',count(*),'won',count(*) FILTER(WHERE stage='won'),'won_value',coalesce(sum(amount) FILTER(WHERE stage='won'),0)) INTO sales FROM crm_leads WHERE created_at>=a AND created_at<b;
 sales:=sales||jsonb_build_object('verified',(SELECT coalesce(sum(amount),0) FROM crm_collections WHERE status='verified' AND collected_on BETWEEN _from AND _to),'unverified',(SELECT coalesce(sum(amount),0) FROM crm_collections WHERE status NOT IN ('verified','rejected') AND collected_on BETWEEN _from AND _to),'people',coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',m.user_id,'role',m.role,'manager_id',m.manager_id,'name',person_name(m.user_id),'target',(SELECT coalesce(sum(revenue_target),0) FROM crm_targets WHERE owner_id=m.user_id AND month BETWEEN date_trunc('month',_from)::date AND _to),'collected',(SELECT coalesce(sum(amount),0) FROM crm_collections WHERE owner_id=m.user_id AND status='verified' AND collected_on BETWEEN _from AND _to),'leads',(SELECT count(*) FROM crm_leads WHERE owner_id=m.user_id AND created_at>=a AND created_at<b),'won',(SELECT count(*) FROM crm_leads WHERE owner_id=m.user_id AND stage='won' AND updated_at>=a AND updated_at<b))) FROM crm_memberships m WHERE m.active),'[]'::jsonb));
 SELECT jsonb_build_object('opened',count(*) FILTER(WHERE created_at>=a AND created_at<b),'resolved',count(*) FILTER(WHERE resolved_at>=a AND resolved_at<b),'open_now',count(*) FILTER(WHERE status NOT IN ('resolved','closed')),'overdue',count(*) FILTER(WHERE status NOT IN ('resolved','closed') AND due_at<now()),'avg_first_response_hours',avg(extract(epoch FROM first_response_at-created_at)/3600) FILTER(WHERE created_at>=a AND created_at<b)) INTO support FROM customer_tickets;
 SELECT jsonb_build_object('requests',coalesce((SELECT jsonb_object_agg(status,n) FROM (SELECT status,count(*) n FROM requests WHERE created_at>=a AND created_at<b GROUP BY status) q),'{}'::jsonb),'pending_now',(SELECT count(*) FROM requests WHERE status='pending'),'applications',(SELECT count(*) FROM g4_report_rows('hr_candidates') j WHERE (j->>'created_at')::timestamptz>=a AND (j->>'created_at')::timestamptz<b),'hires',(SELECT count(*) FROM g4_report_rows('hr_candidates') j WHERE j->>'status'='hired' AND (j->>'updated_at')::timestamptz>=a AND (j->>'updated_at')::timestamptz<b),'open_jobs',(SELECT count(*) FROM g4_report_rows('hr_job_openings') j WHERE j->>'status'='open'),'jobs_waiting_approval',(SELECT count(*) FROM g4_report_rows('hr_job_openings') j WHERE j->>'status' IN ('pending','pending_approval'))) INTO hr;
 SELECT jsonb_build_object('verified_collections',sales->'verified','refunds_paid',coalesce((SELECT sum(amount) FROM requests WHERE type='customer_refund' AND status='paid' AND updated_at>=a AND updated_at<b),0),'manpower_paid',coalesce((SELECT sum((j->>'total')::numeric) FROM g4_report_rows('manpower_invoices') j WHERE j->>'status'='paid' AND (j->>'paid_at')::timestamptz>=a AND (j->>'paid_at')::timestamptz<b),0),'manpower_unpaid',coalesce((SELECT sum((j->>'total')::numeric) FROM g4_report_rows('manpower_invoices') j WHERE j->>'status'<>'paid'),0)) INTO finance;
 SELECT jsonb_build_object('new_clients',(SELECT count(*) FROM g4_report_rows('venture_clients') j WHERE (j->>'created_at')::timestamptz>=a AND (j->>'created_at')::timestamptz<b),'files_opened',(SELECT count(*) FROM g4_report_rows('funding_applications') j WHERE (j->>'created_at')::timestamptz>=a AND (j->>'created_at')::timestamptz<b),'funded',(SELECT count(*) FROM g4_report_rows('funding_applications') j WHERE j->>'status'='funded' AND (j->>'updated_at')::timestamptz>=a AND (j->>'updated_at')::timestamptz<b),'active_files',(SELECT count(*) FROM g4_report_rows('funding_applications') j WHERE j->>'status' NOT IN ('funded','rejected','closed','cancelled'))) INTO ventures;
 SELECT jsonb_build_object('requests',count(*) FILTER(WHERE created_at>=a AND created_at<b),'delivered',count(*) FILTER(WHERE status='delivered' AND updated_at>=a AND updated_at<b),'open_now',count(*) FILTER(WHERE status NOT IN ('delivered','cancelled'))) INTO research FROM research_requests;
 RETURN jsonb_build_object('sales',sales,'support',support,'hr',hr,'finance',finance,'ventures',ventures,'research',research);
END $function$$riloyd_fn_17$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_period_report(_from date, _to date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_period_report: %', SQLERRM; END;
END $riloyd_do_17$;
DO $riloyd_do_18$ DECLARE d text := $riloyd_fn_18$CREATE OR REPLACE FUNCTION public.admin_retry_sheet_copies()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 UPDATE sheet_mirror_queue SET attempts=0,last_error=NULL WHERE last_error IS NOT NULL AND last_error<>''; GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $function$$riloyd_fn_18$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_retry_sheet_copies()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_retry_sheet_copies: %', SQLERRM; END;
END $riloyd_do_18$;
DO $riloyd_do_19$ DECLARE d text := $riloyd_fn_19$CREATE OR REPLACE FUNCTION public.admin_revenue_monitor()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE v_verified numeric; v_unverified numeric; v_refunds numeric; v_expenses numeric; v_payouts numeric;
        v_cv bigint; v_cu bigint; v_cr bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(sum(amount) FILTER (WHERE status = 'verified'), 0),
         coalesce(sum(amount) FILTER (WHERE status = 'unverified'), 0),
         count(*) FILTER (WHERE status = 'verified'),
         count(*) FILTER (WHERE status = 'unverified'),
         count(*) FILTER (WHERE status = 'rejected')
    INTO v_verified, v_unverified, v_cv, v_cu, v_cr
    FROM public.crm_collections;
  SELECT coalesce(sum(amount), 0) INTO v_refunds FROM public.requests WHERE type = 'customer_refund' AND status = 'paid';
  SELECT coalesce(sum(amount), 0) INTO v_expenses FROM public.requests WHERE type IN ('expense', 'reimbursement', 'payment_request', 'salary_advance') AND status = 'paid';
  SELECT coalesce(sum(amount), 0) INTO v_payouts FROM (
    SELECT amount FROM public.volunteer_withdrawals WHERE status = 'paid'
    UNION ALL SELECT amount FROM public.hr_referral_payouts WHERE status = 'paid'
    UNION ALL SELECT net FROM public.hr_payslips WHERE status = 'paid'
  ) p;
  RETURN jsonb_build_object(
    'verified', v_verified, 'unverified', v_unverified,
    'total', v_verified + v_unverified,
    'refunds', v_refunds, 'expenses', v_expenses, 'payouts', v_payouts,
    'deductions', v_refunds + v_expenses + v_payouts,
    'net', v_verified - v_refunds - v_expenses - v_payouts,
    'counts', jsonb_build_object('verified', v_cv, 'unverified', v_cu, 'rejected', v_cr),
    'by_source', (SELECT coalesce(jsonb_agg(jsonb_build_object('source', s, 'verified', ve, 'unverified', uv, 'transactions', n) ORDER BY s), '[]'::jsonb)
      FROM (SELECT CASE WHEN form_source = 'education' THEN 'Education Support' WHEN form_source = 'programme' THEN 'Programme payment' ELSE 'Sales collection' END AS s,
                   coalesce(sum(amount) FILTER (WHERE status = 'verified'), 0) AS ve,
                   coalesce(sum(amount) FILTER (WHERE status = 'unverified'), 0) AS uv, count(*) AS n
            FROM public.crm_collections GROUP BY 1) x),
    'by_person', (SELECT coalesce(jsonb_agg(jsonb_build_object('owner', o, 'verified', ve, 'unverified', uv, 'transactions', n) ORDER BY ve DESC), '[]'::jsonb)
      FROM (SELECT owner_id AS o, coalesce(sum(amount) FILTER (WHERE status = 'verified'), 0) AS ve,
                   coalesce(sum(amount) FILTER (WHERE status = 'unverified'), 0) AS uv, count(*) AS n
            FROM public.crm_collections GROUP BY owner_id ORDER BY ve DESC LIMIT 20) y)
  );
END $function$$riloyd_fn_19$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_revenue_monitor()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_revenue_monitor: %', SQLERRM; END;
END $riloyd_do_19$;
DO $riloyd_do_20$ DECLARE d text := $riloyd_fn_20$CREATE OR REPLACE FUNCTION public.admin_save_employee(_employee_id text, _code text, _full_name text, _photo_url text, _designation text, _department text, _status text, _valid_until text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _id text := trim(coalesce(_employee_id, ''));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF _id = '' OR trim(coalesce(_full_name, '')) = '' THEN RAISE EXCEPTION 'Employee ID and name are required'; END IF;
  IF coalesce(_status, 'active') NOT IN ('active', 'inactive') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  IF EXISTS (SELECT 1 FROM public.employees e WHERE upper(e.employee_id) = upper(_id)) THEN
    UPDATE public.employees e SET
      full_name = trim(_full_name),
      photo_url = nullif(trim(coalesce(_photo_url, '')), ''),
      designation = coalesce(_designation, ''),
      department = coalesce(_department, ''),
      status = coalesce(_status, 'active'),
      valid_until = nullif(coalesce(_valid_until, ''), '')::date,
      code_hash = CASE WHEN coalesce(_code, '') <> '' THEN extensions.crypt(_code, extensions.gen_salt('bf', 10)) ELSE e.code_hash END,
      updated_at = now()
    WHERE upper(e.employee_id) = upper(_id);
  ELSE
    IF length(coalesce(_code, '')) < 6 THEN RAISE EXCEPTION 'A verification code of at least 6 characters is required'; END IF;
    INSERT INTO public.employees (employee_id, code_hash, full_name, photo_url, designation, department, status, valid_until)
    VALUES (_id, extensions.crypt(_code, extensions.gen_salt('bf', 10)), trim(_full_name), nullif(trim(coalesce(_photo_url, '')), ''),
      coalesce(_designation, ''), coalesce(_department, ''), coalesce(_status, 'active'), nullif(coalesce(_valid_until, ''), '')::date);
  END IF;
END $function$$riloyd_fn_20$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_save_employee(_employee_id text, _code text, _full_name text, _photo_url text, _designation text, _department text, _status text, _valid_until text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_save_employee: %', SQLERRM; END;
END $riloyd_do_20$;
DO $riloyd_do_21$ DECLARE d text := $riloyd_fn_21$CREATE OR REPLACE FUNCTION public.admin_set_department_staff(_email text, _department text, _active boolean, _level text DEFAULT 'executive'::text, _limit numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid; BEGIN IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
SELECT id INTO uid FROM auth.users WHERE lower(email)=lower(trim(_email)) AND email_confirmed_at IS NOT NULL;
IF uid IS NULL THEN RAISE EXCEPTION 'Verified account required'; END IF;
INSERT INTO department_staff(user_id,department,active,level,approval_limit) VALUES(uid,_department,_active,_level,_limit) ON CONFLICT(user_id,department) DO UPDATE SET active=excluded.active,level=excluded.level,approval_limit=excluded.approval_limit,updated_at=now();
INSERT INTO audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),'department_access','department_staff',uid::text,jsonb_build_object('department',_department,'active',_active)); END;
$function$$riloyd_fn_21$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_set_department_staff(_email text, _department text, _active boolean, _level text, _limit numeric)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_set_department_staff: %', SQLERRM; END;
END $riloyd_do_21$;
DO $riloyd_do_22$ DECLARE d text := $riloyd_fn_22$CREATE OR REPLACE FUNCTION public.admin_setup_metadata()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t jsonb; f jsonb; tr jsonb; BEGIN IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
SELECT coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'columns',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'nullable',NOT a.attnotnull) ORDER BY a.attnum),'[]'::jsonb) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)) ORDER BY c.relname),'[]'::jsonb) INTO t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p');
SELECT coalesce(jsonb_agg(DISTINCT p.proname),'[]'::jsonb) INTO f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public';
SELECT coalesce(jsonb_agg(DISTINCT g.tgname),'[]'::jsonb) INTO tr FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT g.tgisinternal;
RETURN jsonb_build_object('tables',t,'functions',f,'triggers',tr); END;
$function$$riloyd_fn_22$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_setup_metadata()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_setup_metadata: %', SQLERRM; END;
END $riloyd_do_22$;
DO $riloyd_do_23$ DECLARE d text := $riloyd_fn_23$CREATE OR REPLACE FUNCTION public.admin_user_directory()
 RETURNS TABLE(access text[], confirmed boolean, created_at timestamp with time zone, email text, employee_code text, full_name text, last_sign_in_at timestamp with time zone, user_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 RETURN QUERY SELECT ARRAY(SELECT ur.role::text FROM user_roles ur WHERE ur.user_id=u.id
     UNION SELECT cm.role::text FROM crm_memberships cm WHERE cm.user_id=u.id AND cm.active
     UNION SELECT 'pending:'||cm.role FROM crm_memberships cm WHERE cm.user_id=u.id AND cm.requested_by IS NOT NULL AND cm.verified_at IS NULL
     UNION SELECT ds.department||':'||ds.level FROM department_staff ds WHERE ds.user_id=u.id AND ds.active),
   u.email_confirmed_at IS NOT NULL, u.created_at, coalesce(u.email, '')::text, coalesce(p.employee_code,'')::text, person_name(u.id)::text, u.last_sign_in_at, u.id
 FROM auth.users u LEFT JOIN crm_employee_profiles p ON p.user_id=u.id;
END $function$$riloyd_fn_23$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_user_directory()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_user_directory: %', SQLERRM; END;
END $riloyd_do_23$;
DO $riloyd_do_24$ DECLARE d text := $riloyd_fn_24$CREATE OR REPLACE FUNCTION public.admin_view_as(_reason text, _target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF length(trim(_reason))<10 THEN RAISE EXCEPTION 'Reason must contain at least 10 characters'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=_target) THEN RAISE EXCEPTION 'User not found'; END IF;
 INSERT INTO admin_view_as_log(admin_id,target_id,reason) VALUES(auth.uid(),_target,_reason);
 SELECT jsonb_build_object('email',d.email,'last_sign_in',d.last_sign_in_at,'roles',d.access,'activity',coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM (SELECT event,path,created_at FROM user_activity_logs WHERE user_id=_target ORDER BY created_at DESC LIMIT 30) a),'[]'::jsonb),'letters',coalesce((SELECT jsonb_agg(jsonb_build_object('title',h->>'title','issued_at',h->>'issued_at')) FROM g4_report_rows('hr_letters') h WHERE h->>'user_id'=_target::text),'[]'::jsonb)) INTO r FROM admin_user_directory() d WHERE d.user_id=_target;
 RETURN r;
END $function$$riloyd_fn_24$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.admin_view_as(_reason text, _target uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function admin_view_as: %', SQLERRM; END;
END $riloyd_do_24$;
DO $riloyd_do_25$ DECLARE d text := $riloyd_fn_25$CREATE OR REPLACE FUNCTION public.assign_education_ack_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _temp text; _paid boolean;
BEGIN
  _paid := NEW.payment_status = 'paid';
  IF TG_OP = 'INSERT' AND coalesce(NEW.ack_number, '') = '' THEN
    IF coalesce(NEW.registration_id, '') = '' THEN
      LOOP
        _temp := 'R' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYMMDD') || public.ack_state_code(NEW.state)
          || lpad(floor(random() * 10000000)::int::text, 7, '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.education_support_registrations WHERE ack_number = _temp OR registration_id = _temp);
      END LOOP;
      NEW.registration_id := _temp;
    END IF;
    IF _paid THEN NEW.ack_number := public.issue_ack_number('01', NEW.state);
    ELSE NEW.ack_number := NEW.registration_id; END IF;
    RETURN NEW;
  END IF;
  IF _paid AND NEW.ack_number ~ '^[A-Z]' THEN
    NEW.registration_id := NEW.ack_number;
    NEW.ack_number := public.issue_ack_number('01', NEW.state);
    IF TG_OP = 'UPDATE' THEN
      UPDATE public.crm_customers SET acknowledgement = NEW.ack_number WHERE acknowledgement = NEW.registration_id;
    END IF;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_25$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.assign_education_ack_number()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function assign_education_ack_number: %', SQLERRM; END;
END $riloyd_do_25$;
DO $riloyd_do_26$ DECLARE d text := $riloyd_fn_26$CREATE OR REPLACE FUNCTION public.assign_form_ack_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _form text := TG_ARGV[0]; _state text;
BEGIN
  IF TG_TABLE_NAME IN ('foundation_submissions', 'contact_submissions') THEN
    IF coalesce(NEW.ack_number, '') <> '' THEN RETURN NEW; END IF;
  ELSIF coalesce(NEW.application_code, '') <> '' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME IN ('registration_applications', 'programme_applications', 'foundation_submissions') THEN
    _state := NEW.details->>'state';
  END IF;
  IF TG_TABLE_NAME IN ('foundation_submissions', 'contact_submissions') THEN
    NEW.ack_number := public.issue_ack_number(_form, _state);
  ELSE
    NEW.application_code := public.issue_ack_number(_form, _state);
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_26$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.assign_form_ack_number()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function assign_form_ack_number: %', SQLERRM; END;
END $riloyd_do_26$;
DO $riloyd_do_27$ DECLARE d text := $riloyd_fn_27$CREATE OR REPLACE FUNCTION public.attendance_mark(_action text)
 RETURNS attendance_records
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; r attendance_records; BEGIN
IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.my_dashboards() x WHERE x IS NOT NULL) THEN RAISE EXCEPTION 'Work access required'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
IF _action='in' THEN
INSERT INTO attendance_records(user_id,day) VALUES(auth.uid(),d) ON CONFLICT(user_id,day) DO NOTHING;
SELECT * INTO r FROM attendance_records WHERE user_id=auth.uid() AND day=d FOR UPDATE;
IF r.check_in IS NOT NULL OR r.status='leave' THEN RAISE EXCEPTION 'Already checked in or on leave'; END IF;
UPDATE attendance_records SET check_in=now(),updated_at=now() WHERE user_id=auth.uid() AND day=d RETURNING * INTO r;
ELSIF _action='out' THEN UPDATE attendance_records SET check_out=now(),updated_at=now() WHERE user_id=auth.uid() AND day=d AND check_in IS NOT NULL AND check_out IS NULL RETURNING * INTO r; IF NOT FOUND THEN RAISE EXCEPTION 'No open check-in'; END IF;
ELSE RAISE EXCEPTION 'Invalid attendance action'; END IF; RETURN r; END;
$function$$riloyd_fn_27$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.attendance_mark(_action text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function attendance_mark: %', SQLERRM; END;
END $riloyd_do_27$;
DO $riloyd_do_28$ DECLARE d text := $riloyd_fn_28$CREATE OR REPLACE FUNCTION public.c_critical_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_TABLE_NAME='volunteers' THEN
  IF TG_OP='UPDATE' AND NEW.commission_percent IS NOT DISTINCT FROM OLD.commission_percent THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' AND NEW.commission_percent IS NULL THEN RETURN NEW; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.c_critical_write_context WHERE tx=txid_current() AND actor=auth.uid()) THEN RAISE EXCEPTION 'Critical setting requires maker-checker approval'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$$riloyd_fn_28$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.c_critical_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function c_critical_guard: %', SQLERRM; END;
END $riloyd_do_28$;
DO $riloyd_do_29$ DECLARE d text := $riloyd_fn_29$CREATE OR REPLACE FUNCTION public.c_department_access(_department text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ok boolean := false;
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 IF public.has_role(auth.uid(),'admin') THEN RETURN true; END IF;
 IF to_regclass('public.department_staff') IS NOT NULL THEN
  EXECUTE 'SELECT EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=$1 AND department=$2 AND active)' INTO ok USING auth.uid(),_department;
 END IF;
 RETURN ok;
END $function$$riloyd_fn_29$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.c_department_access(_department text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function c_department_access: %', SQLERRM; END;
END $riloyd_do_29$;
DO $riloyd_do_30$ DECLARE d text := $riloyd_fn_30$CREATE OR REPLACE FUNCTION public.c_settings_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a jsonb := '{}'; b jsonb := '{}'; delta jsonb; who uuid; area_name text;
BEGIN
 IF TG_OP<>'INSERT' THEN a:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN b:=to_jsonb(NEW); END IF;
 who:=coalesce(auth.uid(),nullif(b->>'updated_by','')::uuid);
 SELECT coalesce(jsonb_object_agg(k,'"changed"'::jsonb),'{}') INTO delta FROM (SELECT key k FROM jsonb_each(a||b) WHERE a->key IS DISTINCT FROM b->key AND key NOT IN ('updated_at','updated_by')) s;
 area_name:=CASE TG_TABLE_NAME WHEN 'integration_connections' THEN 'Integrations' WHEN 'google_copy_settings' THEN 'Google Sheet & Drive' WHEN 'payment_options' THEN 'Payment configuration' ELSE 'Settings' END;
 IF delta<>'{}' THEN INSERT INTO public.settings_change_log(area,item,action,actor_id,actor_name,changes)
 VALUES(area_name,coalesce(b->>'key',a->>'key',b->>'provider',a->>'provider',b->>'form_key',a->>'form_key',TG_TABLE_NAME),TG_OP,who,coalesce((SELECT display_name FROM public.profiles WHERE id=who),'System'),delta); END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$$riloyd_fn_30$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.c_settings_history()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function c_settings_history: %', SQLERRM; END;
END $riloyd_do_30$;
DO $riloyd_do_31$ DECLARE d text := $riloyd_fn_31$CREATE OR REPLACE FUNCTION public.c_staff_name(_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN auth.uid() IS NULL OR _uid IS NULL THEN NULL ELSE coalesce(
    (SELECT nullif(full_name,'') FROM public.crm_employee_profiles WHERE user_id = _uid),
    (SELECT nullif(full_name,'') FROM public.volunteers WHERE user_id = _uid LIMIT 1),
    (SELECT nullif(display_name,'') FROM public.profiles WHERE id = _uid),
    'Staff') END
$function$$riloyd_fn_31$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.c_staff_name(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function c_staff_name: %', SQLERRM; END;
END $riloyd_do_31$;
DO $riloyd_do_32$ DECLARE d text := $riloyd_fn_32$CREATE OR REPLACE FUNCTION public.c_ticket_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prefix text; n integer;
BEGIN
 IF TG_OP='INSERT' THEN
  prefix := 'TKT-'||to_char(now() AT TIME ZONE 'Asia/Kolkata','YYMMDD')||'-';
  PERFORM pg_advisory_xact_lock(hashtextextended(prefix,0));
  SELECT coalesce(max(right(ticket_code,5)::integer),0)+1 INTO n FROM public.customer_tickets WHERE ticket_code LIKE prefix||'%' AND ticket_code ~ '^TKT-[0-9]{6}-[0-9]{5}$';
  IF n>99999 THEN RAISE EXCEPTION 'Daily ticket capacity reached'; END IF;
  NEW.ticket_code:=prefix||lpad(n::text,5,'0');
 END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $function$$riloyd_fn_32$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.c_ticket_stamp()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function c_ticket_stamp: %', SQLERRM; END;
END $riloyd_do_32$;
DO $riloyd_do_33$ DECLARE d text := $riloyd_fn_33$CREATE OR REPLACE FUNCTION public.can_view_people_profiles()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 RETURN public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator') OR public.crm_role() IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.registration_applications a JOIN auth.users u ON lower(a.email)=lower(u.email) WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL AND a.status='approved');
END $function$$riloyd_fn_33$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.can_view_people_profiles()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function can_view_people_profiles: %', SQLERRM; END;
END $riloyd_do_33$;
DO $riloyd_do_34$ DECLARE d text := $riloyd_fn_34$CREATE OR REPLACE FUNCTION public.candidate_email()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT lower(email) FROM auth.users WHERE id=auth.uid() $function$$riloyd_fn_34$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_email()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_email: %', SQLERRM; END;
END $riloyd_do_34$;
DO $riloyd_do_35$ DECLARE d text := $riloyd_fn_35$CREATE OR REPLACE FUNCTION public.candidate_my_applications()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'ref',c.application_ref,'job_title',coalesce(j.title,'General application'),'job_code',j.job_code,'department',j.department,'location',j.location,'designation',j.designation,'stage',c.stage,'stage_label',hr_stage_text(c.stage),'applied_at',c.created_at,'has_resume',c.resume_path IS NOT NULL,'offer_status',c.offer_status,'offered_ctc',CASE WHEN c.stage IN ('offered','hired','offer_declined') THEN c.offered_ctc END,'joining_date',c.joining_date,'probation_months',c.probation_months,'referral',nullif(c.referral_name,''),'profile',jsonb_build_object('full_name',c.full_name,'phone',c.phone,'city',c.city,'qualification',c.qualification,'university',c.university,'skills',c.skills,'experience_years',c.experience_years,'dob',c.dob,'current_address',c.current_address),
 'timeline',coalesce((SELECT jsonb_agg(jsonb_build_object('stage',e.to_stage,'label',hr_stage_text(e.to_stage),'at',e.created_at) ORDER BY e.created_at) FROM hr_candidate_events e WHERE e.candidate_id=c.id),'[]'::jsonb),
 'rounds',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'type',r.round_type,'at',r.scheduled_at,'mode',r.mode,'where',r.location_or_link,'status',r.status,'feedback',r.candidate_feedback) ORDER BY r.scheduled_at) FROM hr_interview_rounds r WHERE r.candidate_id=c.id),'[]'::jsonb),
 'assessments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'kind',a.kind,'title',a.title,'instructions',a.instructions,'link',a.link,'due_at',a.due_at,'status',a.status,'submitted_at',a.submitted_at,'marks',CASE WHEN a.share_score THEN a.marks END,'max_marks',CASE WHEN a.share_score THEN a.max_marks END,'result',CASE WHEN a.share_score THEN a.result END)) FROM hr_assessments a WHERE a.candidate_id=c.id),'[]'::jsonb),
 'messages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'sender',m.sender,'kind',m.kind,'body',m.body,'has_file',m.file_path IS NOT NULL,'at',m.created_at) ORDER BY m.created_at) FROM hr_candidate_messages m WHERE m.candidate_id=c.id),'[]'::jsonb)) ORDER BY c.created_at DESC),'[]'::jsonb) FROM hr_candidates c LEFT JOIN hr_job_openings j ON j.id=c.job_id WHERE auth.uid() IS NOT NULL AND lower(c.email)=candidate_email() AND c.email<>'' $function$$riloyd_fn_35$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_my_applications()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_my_applications: %', SQLERRM; END;
END $riloyd_do_35$;
DO $riloyd_do_36$ DECLARE d text := $riloyd_fn_36$CREATE OR REPLACE FUNCTION public.candidate_owns(_candidate uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM hr_candidates WHERE id=_candidate AND lower(email)=candidate_email() AND email<>'') $function$$riloyd_fn_36$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_owns(_candidate uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_owns: %', SQLERRM; END;
END $riloyd_do_36$;
DO $riloyd_do_37$ DECLARE d text := $riloyd_fn_37$CREATE OR REPLACE FUNCTION public.candidate_respond_offer(_accept boolean, _candidate uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT candidate_owns(_candidate) THEN RAISE EXCEPTION 'Not your application'; END IF;
UPDATE hr_candidates SET offer_status=CASE WHEN _accept THEN 'accepted' ELSE 'declined' END,stage=CASE WHEN _accept THEN stage ELSE 'offer_declined' END,offer_note=coalesce(_note,''),offer_responded_at=now() WHERE id=_candidate AND stage='offered' AND offer_status NOT IN ('accepted','declined'); IF NOT FOUND THEN RAISE EXCEPTION 'No pending offer'; END IF; END $function$$riloyd_fn_37$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_respond_offer(_accept boolean, _candidate uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_respond_offer: %', SQLERRM; END;
END $riloyd_do_37$;
DO $riloyd_do_38$ DECLARE d text := $riloyd_fn_38$CREATE OR REPLACE FUNCTION public.candidate_send_message(_body text, _candidate uuid, _file_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT candidate_owns(_candidate) THEN RAISE EXCEPTION 'Not your application'; END IF;
IF length(trim(coalesce(_body,'')))=0 OR length(_body)>10000 THEN RAISE EXCEPTION 'Message required (maximum 10000 characters)'; END IF;
IF _file_path IS NOT NULL AND (_file_path NOT LIKE 'candidate/'||auth.uid()::text||'/%' OR _file_path LIKE '%..%') THEN RAISE EXCEPTION 'Invalid file'; END IF;
INSERT INTO hr_candidate_messages(candidate_id,sender,sender_id,body,file_path) VALUES(_candidate,'candidate',auth.uid(),_body,_file_path); END $function$$riloyd_fn_38$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_send_message(_body text, _candidate uuid, _file_path text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_send_message: %', SQLERRM; END;
END $riloyd_do_38$;
DO $riloyd_do_39$ DECLARE d text := $riloyd_fn_39$CREATE OR REPLACE FUNCTION public.candidate_set_resume(_candidate uuid, _path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT candidate_owns(_candidate) THEN RAISE EXCEPTION 'Not your application'; END IF;
IF _path IS NULL OR _path NOT LIKE 'candidate/'||auth.uid()::text||'/%' OR _path LIKE '%..%' THEN RAISE EXCEPTION 'Invalid file'; END IF;
UPDATE hr_candidates SET resume_path=_path WHERE id=_candidate; END $function$$riloyd_fn_39$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_set_resume(_candidate uuid, _path text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_set_resume: %', SQLERRM; END;
END $riloyd_do_39$;
DO $riloyd_do_40$ DECLARE d text := $riloyd_fn_40$CREATE OR REPLACE FUNCTION public.candidate_submit_assessment(_assessment uuid, _note text, _file_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT EXISTS(SELECT 1 FROM hr_assessments WHERE id=_assessment AND candidate_owns(candidate_id)) THEN RAISE EXCEPTION 'Not your assessment'; END IF;
IF _file_path IS NOT NULL AND (_file_path NOT LIKE 'candidate/'||auth.uid()::text||'/%' OR _file_path LIKE '%..%') THEN RAISE EXCEPTION 'Invalid file'; END IF;
IF trim(coalesce(_note,''))='' AND _file_path IS NULL THEN RAISE EXCEPTION 'Submission required'; END IF;
UPDATE hr_assessments SET submission_note=coalesce(_note,''),submission_path=_file_path,submitted_at=now(),status='submitted' WHERE id=_assessment AND status IN ('assigned','pending') AND (due_at IS NULL OR due_at>=now()); IF NOT FOUND THEN RAISE EXCEPTION 'Assessment is closed or overdue'; END IF; END $function$$riloyd_fn_40$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_submit_assessment(_assessment uuid, _note text, _file_path text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_submit_assessment: %', SQLERRM; END;
END $riloyd_do_40$;
DO $riloyd_do_41$ DECLARE d text := $riloyd_fn_41$CREATE OR REPLACE FUNCTION public.candidate_withdraw(_candidate uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT candidate_owns(_candidate) THEN RAISE EXCEPTION 'Not your application'; END IF;
UPDATE hr_candidates SET stage='withdrawn' WHERE id=_candidate AND stage NOT IN ('hired','rejected','withdrawn','offer_declined'); IF NOT FOUND THEN RAISE EXCEPTION 'Application is closed'; END IF; END $function$$riloyd_fn_41$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.candidate_withdraw(_candidate uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function candidate_withdraw: %', SQLERRM; END;
END $riloyd_do_41$;
DO $riloyd_do_42$ DECLARE d text := $riloyd_fn_42$CREATE OR REPLACE FUNCTION public.careers_apply(_d jsonb, _job uuid, _ref text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c hr_candidates; r hr_referral_links; payload jsonb; warning text; BEGIN
IF NOT EXISTS(SELECT 1 FROM careers_open_jobs() WHERE id=_job) THEN RAISE EXCEPTION 'Job is not accepting applications'; END IF;
IF coalesce((_d->>'confirm')::boolean,false)=false OR length(trim(coalesce(_d->>'full_name','')))<2 OR coalesce(_d->>'email','') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(regexp_replace(coalesce(_d->>'phone',''),'\D','','g'))<10 OR trim(coalesce(_d->>'qualification',''))='' THEN RAISE EXCEPTION 'Confirm name, email, phone and qualification'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(lower(_d->>'email')||_job::text,0));
IF EXISTS(SELECT 1 FROM hr_candidates WHERE job_id=_job AND (lower(email)=lower(trim(_d->>'email')) OR regexp_replace(phone,'\D','','g')=regexp_replace(_d->>'phone','\D','','g'))) THEN RAISE EXCEPTION 'An application already exists for this job'; END IF;
IF coalesce(_d->>'resume_path','')<>'' AND (auth.uid() IS NULL OR (_d->>'resume_path') NOT LIKE 'candidate/'||auth.uid()::text||'/%' OR (_d->>'resume_path') LIKE '%..%') THEN RAISE EXCEPTION 'Invalid resume path'; END IF;
IF coalesce(_ref,'')<>'' THEN
 IF (careers_referral_lookup(_ref,_job)->>'valid')::boolean THEN SELECT * INTO r FROM hr_referral_links WHERE upper(code)=upper(trim(_ref)); ELSE warning:='Referral code was invalid or expired; application saved without referral'; END IF;
END IF;
SELECT jsonb_object_agg(key,value) INTO payload FROM jsonb_each(_d) WHERE key = ANY(ARRAY['full_name','email','phone','city','state','pincode','dob','gender','current_address','permanent_address','qualification','course','specialisation','university','passing_year','score','is_fresher','experience_years','current_org','current_designation','current_ctc','expected_ctc','notice_period','skills','languages','why_join','availability','resume_path']);
SELECT * INTO c FROM jsonb_populate_record(NULL::hr_candidates,payload);
INSERT INTO hr_candidates(full_name,email,phone,job_id) VALUES(trim(c.full_name),lower(trim(c.email)),c.phone,_job) RETURNING * INTO c;
payload:=payload - ARRAY['full_name','email','phone'];
SELECT * INTO c FROM jsonb_populate_record(c,payload);
UPDATE hr_candidates SET city=c.city,state=c.state,pincode=c.pincode,dob=c.dob,gender=c.gender,current_address=c.current_address,permanent_address=c.permanent_address,qualification=c.qualification,course=c.course,specialisation=c.specialisation,university=c.university,passing_year=c.passing_year,score=c.score,is_fresher=c.is_fresher,experience_years=c.experience_years,current_org=c.current_org,current_designation=c.current_designation,current_ctc=c.current_ctc,expected_ctc=c.expected_ctc,notice_period=c.notice_period,skills=c.skills,languages=c.languages,why_join=c.why_join,availability=c.availability,resume_path=c.resume_path,source=CASE WHEN r.id IS NULL THEN 'career_page' ELSE 'referral' END,referral_link_id=r.id,referral_code=coalesce(r.code,''),referral_name=coalesce(r.owner_name,''),institute_id=r.institute_id,candidate_user_id=CASE WHEN candidate_email()=lower(c.email) THEN auth.uid() END WHERE id=c.id;
RETURN jsonb_build_object('ref',c.application_ref,'referral',r.owner_name,'warning',warning);
END $function$$riloyd_fn_42$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.careers_apply(_d jsonb, _job uuid, _ref text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function careers_apply: %', SQLERRM; END;
END $riloyd_do_42$;
DO $riloyd_do_43$ DECLARE d text := $riloyd_fn_43$CREATE OR REPLACE FUNCTION public.careers_open_jobs()
 RETURNS TABLE(apply_end date, created_at timestamp with time zone, department text, description text, designation text, employment_type text, experience_required text, id uuid, job_code text, location text, openings integer, qualification text, required_docs text, responsibilities text, salary_range text, selection_process text, skills text, title text, work_mode text, working_days text, working_hours text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT j.apply_end,j.created_at,j.department,j.description,j.designation,j.employment_type,j.experience_required,j.id,j.job_code,j.location,j.openings,j.qualification,j.required_docs,j.responsibilities,CASE WHEN j.show_salary THEN j.salary_range ELSE '' END,j.selection_process,j.skills,j.title,j.work_mode,j.working_days,j.working_hours FROM hr_job_openings j WHERE j.status='open' AND j.visibility='public' AND (j.apply_start IS NULL OR j.apply_start<=current_date) AND (j.apply_end IS NULL OR j.apply_end>=current_date) $function$$riloyd_fn_43$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.careers_open_jobs()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function careers_open_jobs: %', SQLERRM; END;
END $riloyd_do_43$;
DO $riloyd_do_44$ DECLARE d text := $riloyd_fn_44$CREATE OR REPLACE FUNCTION public.careers_referral_click(_code text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ UPDATE hr_referral_links SET clicks=clicks+1 WHERE upper(code)=upper(trim(_code)) AND active AND (expires_at IS NULL OR expires_at>now()) $function$$riloyd_fn_44$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.careers_referral_click(_code text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function careers_referral_click: %', SQLERRM; END;
END $riloyd_do_44$;
DO $riloyd_do_45$ DECLARE d text := $riloyd_fn_45$CREATE OR REPLACE FUNCTION public.careers_referral_lookup(_code text, _job uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT coalesce((SELECT jsonb_build_object('valid',true,'code',r.code,'kind',r.kind,'name',r.owner_name,'institute',i.name) FROM hr_referral_links r LEFT JOIN hr_institutes i ON i.id=r.institute_id WHERE upper(r.code)=upper(trim(_code)) AND r.active AND (r.expires_at IS NULL OR r.expires_at>now()) AND (_job IS NULL OR r.job_id IS NULL OR r.job_id=_job) AND (r.institute_id IS NULL OR i.active)),jsonb_build_object('valid',false,'reason','Invalid, expired or mismatched referral code')) $function$$riloyd_fn_45$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.careers_referral_lookup(_code text, _job uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function careers_referral_lookup: %', SQLERRM; END;
END $riloyd_do_45$;
DO $riloyd_do_46$ DECLARE d text := $riloyd_fn_46$CREATE OR REPLACE FUNCTION public.careers_status(_phone text, _ref text)
 RETURNS TABLE(applied_at timestamp with time zone, interview_at timestamp with time zone, job_title text, stage text, stage_label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT c.created_at,c.interview_at,j.title,c.stage,hr_stage_text(c.stage) FROM hr_candidates c LEFT JOIN hr_job_openings j ON j.id=c.job_id WHERE upper(c.application_ref)=upper(trim(_ref)) AND length(regexp_replace(_phone,'\D','','g'))>=10 AND regexp_replace(c.phone,'\D','','g')=regexp_replace(_phone,'\D','','g') $function$$riloyd_fn_46$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.careers_status(_phone text, _ref text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function careers_status: %', SQLERRM; END;
END $riloyd_do_46$;
DO $riloyd_do_47$ DECLARE d text := $riloyd_fn_47$CREATE OR REPLACE FUNCTION public.claim_first_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Admin sign-up is closed. An existing admin or the database owner adds new admins.' USING ERRCODE = '42501';
END $function$$riloyd_fn_47$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.claim_first_admin()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function claim_first_admin: %', SQLERRM; END;
END $riloyd_do_47$;
DO $riloyd_do_48$ DECLARE d text := $riloyd_fn_48$CREATE OR REPLACE FUNCTION public.complete_forwarded_enquiry(_ticket uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.customer_tickets;
BEGIN
 IF auth.uid() IS NULL OR char_length(btrim(coalesce(_note,'')))<5 OR char_length(_note)>4000 THEN RAISE EXCEPTION 'Add an outcome note (5–4000 characters)'; END IF;
 SELECT * INTO t FROM public.customer_tickets WHERE id=_ticket FOR UPDATE;
 IF NOT FOUND OR t.forwarded_to IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'This enquiry is not assigned to you'; END IF;
 UPDATE public.customer_tickets SET resolution=btrim(_note),status='resolved' WHERE id=t.id;
END $function$$riloyd_fn_48$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.complete_forwarded_enquiry(_ticket uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function complete_forwarded_enquiry: %', SQLERRM; END;
END $riloyd_do_48$;
DO $riloyd_do_49$ DECLARE d text := $riloyd_fn_49$CREATE OR REPLACE FUNCTION public.consume_form_submission_limit(_key_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _attempts integer;
BEGIN
  IF _key_hash IS NULL OR length(_key_hash) < 16 THEN RAISE EXCEPTION 'Invalid limiter key'; END IF;
  INSERT INTO public.form_submission_limits AS l (key_hash, window_started_at, attempts) VALUES (_key_hash, now(), 1)
  ON CONFLICT (key_hash) DO UPDATE SET
    attempts = CASE WHEN l.window_started_at < now() - interval '15 minutes' THEN 1 ELSE l.attempts + 1 END,
    window_started_at = CASE WHEN l.window_started_at < now() - interval '15 minutes' THEN now() ELSE l.window_started_at END
  RETURNING attempts INTO _attempts;
  IF random() < 0.01 THEN DELETE FROM public.form_submission_limits WHERE window_started_at < now() - interval '1 day'; END IF;
  RETURN _attempts <= 5;
END $function$$riloyd_fn_49$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.consume_form_submission_limit(_key_hash text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function consume_form_submission_limit: %', SQLERRM; END;
END $riloyd_do_49$;
DO $riloyd_do_50$ DECLARE d text := $riloyd_fn_50$CREATE OR REPLACE FUNCTION public.coordinator_name_for_code(_code text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(
    (SELECT p.full_name FROM public.referral_named_links l JOIN public.crm_employee_profiles p ON p.user_id = l.owner_id
      JOIN public.crm_memberships m ON m.user_id = l.owner_id AND m.active WHERE l.active AND l.code = upper(btrim(_code)) LIMIT 1),
    (SELECT c.full_name FROM public.coordinators c WHERE c.active AND upper(c.referral_code) = upper(btrim(_code)) LIMIT 1),
    (SELECT p.full_name FROM public.crm_employee_profiles p JOIN public.crm_memberships m ON m.user_id = p.user_id AND m.active
      WHERE upper(p.employee_code) = upper(btrim(_code)) LIMIT 1),
    (SELECT v.full_name FROM public.volunteers v WHERE v.status = 'active' AND v.referral_code = upper(btrim(_code)) LIMIT 1))
$function$$riloyd_fn_50$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.coordinator_name_for_code(_code text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function coordinator_name_for_code: %', SQLERRM; END;
END $riloyd_do_50$;
DO $riloyd_do_51$ DECLARE d text := $riloyd_fn_51$CREATE OR REPLACE FUNCTION public.coordinator_referral_stats()
 RETURNS TABLE(coordinator_id uuid, leads bigint, submitted bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT s.cid, count(*)::bigint, count(*) FILTER (WHERE s.done)::bigint FROM (
    SELECT t.coordinator_id AS cid, true AS done FROM public.contact_submissions t WHERE t.coordinator_id IS NOT NULL
    UNION ALL SELECT t.coordinator_id, true FROM public.registration_applications t WHERE t.coordinator_id IS NOT NULL
    UNION ALL SELECT t.coordinator_id, true FROM public.foundation_submissions t WHERE t.coordinator_id IS NOT NULL
    UNION ALL SELECT t.coordinator_id, t.form_status = 'completed' FROM public.education_support_registrations t WHERE t.coordinator_id IS NOT NULL
    UNION ALL SELECT t.coordinator_id, t.submission_status = 'submitted' FROM public.young_innovators_registrations t WHERE t.coordinator_id IS NOT NULL
    UNION ALL SELECT t.coordinator_id, t.submission_status = 'submitted' FROM public.programme_applications t WHERE t.coordinator_id IS NOT NULL
  ) s GROUP BY s.cid;
END $function$$riloyd_fn_51$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.coordinator_referral_stats()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function coordinator_referral_stats: %', SQLERRM; END;
END $riloyd_do_51$;
DO $riloyd_do_52$ DECLARE d text := $riloyd_fn_52$CREATE OR REPLACE FUNCTION public.create_account_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, display_name)
    VALUES (NEW.id, left(coalesce(nullif(NEW.raw_user_meta_data->>'display_name', ''), nullif(NEW.raw_user_meta_data->>'full_name', ''),
      split_part(coalesce(NEW.email, ''), '@', 1)), 100))
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Account profile not created: %', SQLERRM;
  END;
  RETURN NEW;
END $function$$riloyd_fn_52$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.create_account_profile()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function create_account_profile: %', SQLERRM; END;
END $riloyd_do_52$;
DO $riloyd_do_53$ DECLARE d text := $riloyd_fn_53$CREATE OR REPLACE FUNCTION public.create_signup_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _t text := NEW.raw_user_meta_data->>'signup_type'; _code text := nullif(btrim(coalesce(NEW.raw_user_meta_data->>'referral_code','')),''); _staff uuid;
BEGIN
  IF _t IS NULL OR _t NOT IN ('startup','investor','mentor','volunteer','candidate','institute') THEN RETURN NEW; END IF;
  BEGIN _staff := public.crm_owner_for_code(_code); EXCEPTION WHEN others THEN _staff := NULL; END;
  INSERT INTO public.account_signup_requests(user_id, email, user_type, full_name, phone, referral_code, mapped_staff_id, staff_status)
  VALUES (NEW.id, NEW.email, _t, left(coalesce(NEW.raw_user_meta_data->>'full_name',''),120), left(NEW.raw_user_meta_data->>'phone',20), left(_code,40), _staff,
          CASE WHEN _staff IS NULL THEN 'not_needed' ELSE 'pending' END)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $function$$riloyd_fn_53$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.create_signup_request()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function create_signup_request: %', SQLERRM; END;
END $riloyd_do_53$;
DO $riloyd_do_54$ DECLARE d text := $riloyd_fn_54$CREATE OR REPLACE FUNCTION public.critical_change_decide(_id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.critical_changes; allowed text[]; k text; prev jsonb; p jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO c FROM public.critical_changes WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'pending' THEN RAISE EXCEPTION 'Pending change not found'; END IF;
 IF _approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;
 IF _approve THEN
  p := c.payload;
  allowed := CASE c.kind WHEN 'payment_option' THEN ARRAY['amount','payment_link','embed_code','razorpay_button_id']
    WHEN 'payout_rules' THEN ARRAY['max_percent','min_withdrawal','payout_note']
    WHEN 'form_commission' THEN ARRAY['percent','flat_amount','active']
    WHEN 'volunteer_rate' THEN ARRAY['commission_percent']
    WHEN 'incentive_plan' THEN ARRAY['slabs','active'] END;
  IF allowed IS NULL THEN RAISE EXCEPTION 'Unknown kind'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(c.kind||':'||c.target,0));
  CASE c.kind
   WHEN 'payment_option' THEN SELECT to_jsonb(t) INTO prev FROM public.payment_options t WHERE t.key::text=c.target FOR UPDATE;
   WHEN 'payout_rules' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteer_settings t WHERE t.id::text=c.target FOR UPDATE;
   WHEN 'form_commission' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteer_form_commissions t WHERE t.form_key::text=c.target FOR UPDATE;
   WHEN 'volunteer_rate' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteers t WHERE t.id::text=c.target FOR UPDATE;
   ELSE SELECT to_jsonb(t) INTO prev FROM public.crm_incentive_plans t WHERE t.role::text=c.target FOR UPDATE;
  END CASE;
  IF coalesce(prev,'{}') IS DISTINCT FROM c.current THEN RAISE EXCEPTION 'Target changed; propose again'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Unsupported field %',k; END IF; END LOOP;
  IF p='{}' THEN RAISE EXCEPTION 'Empty change'; END IF;
  IF p ? 'amount' AND (p->>'amount')::numeric<0 THEN RAISE EXCEPTION 'Negative amount'; END IF;
  FOREACH k IN ARRAY ARRAY['max_percent','percent','commission_percent'] LOOP
   IF p ? k AND (p->>k)::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Invalid percent'; END IF;
  END LOOP;
  IF p ? 'min_withdrawal' AND coalesce((p->>'min_withdrawal')::numeric,0)<1 THEN RAISE EXCEPTION 'Invalid minimum'; END IF;
  IF p ? 'flat_amount' AND coalesce((p->>'flat_amount')::numeric,-1)<0 THEN RAISE EXCEPTION 'Invalid flat amount'; END IF;
  IF c.kind='incentive_plan' AND (c.target NOT IN ('BDE','BDM') OR jsonb_typeof(p->'slabs') IS DISTINCT FROM 'array') THEN RAISE EXCEPTION 'Invalid incentive plan'; END IF;
  INSERT INTO public.c_critical_write_context VALUES(txid_current(),auth.uid());
  CASE c.kind
   WHEN 'payment_option' THEN
    UPDATE public.payment_options t SET
      amount = CASE WHEN p ? 'amount' THEN n.amount ELSE t.amount END,
      payment_link = CASE WHEN p ? 'payment_link' THEN n.payment_link ELSE t.payment_link END,
      embed_code = CASE WHEN p ? 'embed_code' THEN n.embed_code ELSE t.embed_code END,
      razorpay_button_id = CASE WHEN p ? 'razorpay_button_id' THEN n.razorpay_button_id ELSE t.razorpay_button_id END
    FROM jsonb_populate_record(NULL::public.payment_options, p) n WHERE t.key::text=c.target;
   WHEN 'payout_rules' THEN
    UPDATE public.volunteer_settings t SET
      max_percent = CASE WHEN p ? 'max_percent' THEN n.max_percent ELSE t.max_percent END,
      min_withdrawal = CASE WHEN p ? 'min_withdrawal' THEN n.min_withdrawal ELSE t.min_withdrawal END,
      payout_note = CASE WHEN p ? 'payout_note' THEN n.payout_note ELSE t.payout_note END
    FROM jsonb_populate_record(NULL::public.volunteer_settings, p) n WHERE t.id::text=c.target;
   WHEN 'form_commission' THEN
    UPDATE public.volunteer_form_commissions t SET
      percent = CASE WHEN p ? 'percent' THEN n.percent ELSE t.percent END,
      flat_amount = CASE WHEN p ? 'flat_amount' THEN n.flat_amount ELSE t.flat_amount END,
      active = CASE WHEN p ? 'active' THEN n.active ELSE t.active END
    FROM jsonb_populate_record(NULL::public.volunteer_form_commissions, p) n WHERE t.form_key::text=c.target;
   WHEN 'volunteer_rate' THEN
    UPDATE public.volunteers t SET
      commission_percent = CASE WHEN p ? 'commission_percent' THEN n.commission_percent ELSE t.commission_percent END
    FROM jsonb_populate_record(NULL::public.volunteers, p) n WHERE t.id::text=c.target;
   ELSE
    IF prev IS NULL THEN
     INSERT INTO public.crm_incentive_plans(role,slabs,active) VALUES(c.target,p->'slabs',coalesce((p->>'active')::boolean,true));
    ELSE
     UPDATE public.crm_incentive_plans t SET
       slabs = CASE WHEN p ? 'slabs' THEN n.slabs ELSE t.slabs END,
       active = CASE WHEN p ? 'active' THEN n.active ELSE t.active END
     FROM jsonb_populate_record(NULL::public.crm_incentive_plans, p) n WHERE t.role::text=c.target;
    END IF;
  END CASE;
  DELETE FROM public.c_critical_write_context WHERE tx=txid_current();
 END IF;
 UPDATE public.critical_changes SET status=CASE WHEN _approve THEN 'applied' ELSE 'rejected' END,
   decided_by=auth.uid(),decided_at=now(),note=left(coalesce(_note,''),2000) WHERE id=_id;
 RETURN true;
END $function$$riloyd_fn_54$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.critical_change_decide(_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function critical_change_decide: %', SQLERRM; END;
END $riloyd_do_54$;
DO $riloyd_do_55$ DECLARE d text := $riloyd_fn_55$CREATE OR REPLACE FUNCTION public.critical_change_propose(_kind text, _target text, _payload jsonb, _summary text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prev jsonb; result text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF _payload IS NULL OR jsonb_typeof(_payload)<>'object' OR coalesce(length(_target),0)=0 THEN RAISE EXCEPTION 'Invalid proposal'; END IF;
 CASE _kind
  WHEN 'payment_option' THEN SELECT to_jsonb(t) INTO prev FROM public.payment_options t WHERE t.key::text=_target;
  WHEN 'payout_rules' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteer_settings t WHERE t.id::text=_target;
  WHEN 'form_commission' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteer_form_commissions t WHERE t.form_key::text=_target;
  WHEN 'volunteer_rate' THEN SELECT to_jsonb(t) INTO prev FROM public.volunteers t WHERE t.id::text=_target;
  WHEN 'incentive_plan' THEN SELECT to_jsonb(t) INTO prev FROM public.crm_incentive_plans t WHERE t.role::text=_target;
  ELSE RAISE EXCEPTION 'Unknown kind';
 END CASE;
 IF prev IS NULL AND _kind<>'incentive_plan' THEN RAISE EXCEPTION 'Target missing'; END IF;
 INSERT INTO public.critical_changes(kind,target,payload,current,summary,requested_by)
 VALUES(_kind,_target,_payload,coalesce(prev,'{}'),left(coalesce(_summary,''),300),auth.uid()) RETURNING code INTO result;
 RETURN result;
END $function$$riloyd_fn_55$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.critical_change_propose(_kind text, _target text, _payload jsonb, _summary text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function critical_change_propose: %', SQLERRM; END;
END $riloyd_do_55$;
DO $riloyd_do_56$ DECLARE d text := $riloyd_fn_56$CREATE OR REPLACE FUNCTION public.critical_change_revoke(_id uuid, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.critical_changes; back jsonb := '{}'; k text; ncode text; nid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO c FROM public.critical_changes WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'applied' THEN RAISE EXCEPTION 'Only an applied change can be revoked'; END IF;
 IF c.current = '{}'::jsonb THEN RAISE EXCEPTION 'Nothing to restore: this created a new setting'; END IF;
 FOR k IN SELECT jsonb_object_keys(c.payload) LOOP back := back || jsonb_build_object(k, c.current->k); END LOOP;
 ncode := public.critical_change_propose(c.kind, c.target, back, left('Revoke of '||c.code,300));
 SELECT id INTO nid FROM public.critical_changes WHERE critical_changes.code = ncode;
 PERFORM public.critical_change_decide(nid, true, left('Revoked '||c.code||CASE WHEN length(trim(coalesce(_note,'')))>0 THEN ': '||_note ELSE '' END,2000));
 UPDATE public.critical_changes SET status='revoked', revoked_by=auth.uid(), revoked_at=now(),
   note=left(trim(note||' Revoked'||CASE WHEN length(trim(coalesce(_note,'')))>0 THEN ': '||_note ELSE '' END),2000) WHERE id=_id;
 RETURN ncode;
END $function$$riloyd_fn_56$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.critical_change_revoke(_id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function critical_change_revoke: %', SQLERRM; END;
END $riloyd_do_56$;
DO $riloyd_do_57$ DECLARE d text := $riloyd_fn_57$CREATE OR REPLACE FUNCTION public.crm_ack_coaching(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 UPDATE crm_coaching_notes SET acknowledged_at=coalesce(acknowledged_at,now()) WHERE id=_id AND employee_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found or not yours'; END IF;
END $function$$riloyd_fn_57$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_ack_coaching(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_ack_coaching: %', SQLERRM; END;
END $riloyd_do_57$;
DO $riloyd_do_58$ DECLARE d text := $riloyd_fn_58$CREATE OR REPLACE FUNCTION public.crm_admin_delete_lead(_lead uuid, _actor uuid, _reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads;
BEGIN
  IF _actor IS NULL OR NOT public.has_role(_actor, 'admin') THEN
    RAISE EXCEPTION 'Only an admin can delete leads' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, details)
  VALUES (_actor, 'crm_lead_deleted', 'crm_leads', _lead::text,
          jsonb_build_object('lead', to_jsonb(l), 'reason', left(coalesce(trim(_reason), ''), 500)));
  UPDATE public.crm_collections SET lead_id = NULL WHERE lead_id = _lead;
  DELETE FROM public.crm_leads WHERE id = _lead;
END $function$$riloyd_fn_58$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_admin_delete_lead(_lead uuid, _actor uuid, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_admin_delete_lead: %', SQLERRM; END;
END $riloyd_do_58$;
DO $riloyd_do_59$ DECLARE d text := $riloyd_fn_59$CREATE OR REPLACE FUNCTION public.crm_admin_update_member(_user_id uuid, _role text, _manager uuid, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
END $function$$riloyd_fn_59$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_admin_update_member(_user_id uuid, _role text, _manager uuid, _active boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_admin_update_member: %', SQLERRM; END;
END $riloyd_do_59$;
DO $riloyd_do_60$ DECLARE d text := $riloyd_fn_60$CREATE OR REPLACE FUNCTION public.crm_assign_lead(_lead uuid, _owner uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _role text := public.crm_role(); _current uuid; _customer uuid;
BEGIN
  IF _role IS NULL OR NOT public.crm_is_manager_role(_role) THEN RAISE EXCEPTION 'Only an admin or a manager can reassign leads' USING ERRCODE = '42501'; END IF;
  SELECT owner_id, customer_id INTO _current, _customer FROM public.crm_leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  IF _role <> 'admin' AND (NOT public.crm_can_access(_current) OR _owner IS NULL OR NOT public.crm_can_access(_owner)) THEN
    RAISE EXCEPTION 'Lead and employee must be in your team' USING ERRCODE = '42501';
  END IF;
  IF _owner IS NOT NULL AND NOT public.has_role(_owner, 'admin') AND NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _owner AND active) THEN
    RAISE EXCEPTION 'Employee is not active';
  END IF;
  IF _current IS DISTINCT FROM _owner THEN
    INSERT INTO public.crm_lead_assignments(lead_id, from_owner, to_owner, changed_by, reason)
    VALUES (_lead, _current, _owner, auth.uid(), CASE WHEN _current IS NULL THEN 'Unassigned lead assigned' ELSE 'Assigned from CRM' END);
  END IF;
  UPDATE public.crm_leads SET owner_id = _owner, updated_at = now() WHERE id = _lead;
  UPDATE public.crm_customers SET owner_id = _owner WHERE id = _customer AND (owner_id IS NULL OR owner_id IS NOT DISTINCT FROM _current);
END $function$$riloyd_fn_60$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_assign_lead(_lead uuid, _owner uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_assign_lead: %', SQLERRM; END;
END $riloyd_do_60$;
DO $riloyd_do_61$ DECLARE d text := $riloyd_fn_61$CREATE OR REPLACE FUNCTION public.crm_attendance_collection_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE st text;
BEGIN
  IF NEW.status NOT IN ('present', 'half_day') THEN RETURN NEW; END IF;
  IF public.crm_sales_role(NEW.user_id) IS NULL THEN RETURN NEW; END IF;
  IF NOT coalesce((SELECT collection_attendance FROM public.crm_pay_settings WHERE id), true) THEN RETURN NEW; END IF;
  st := public.crm_collection_day_status(NEW.user_id, NEW.day);
  NEW.status := st;
  NEW.note := CASE st WHEN 'present' THEN 'Full day — collection reached the day''s attendance target'
                      WHEN 'half_day' THEN 'Half day — verified collection covered the daily salary'
                      ELSE 'Absent until verified collection covers the daily salary' END;
  RETURN NEW;
END $function$$riloyd_fn_61$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_attendance_collection_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_attendance_collection_guard: %', SQLERRM; END;
END $riloyd_do_61$;
DO $riloyd_do_62$ DECLARE d text := $riloyd_fn_62$CREATE OR REPLACE FUNCTION public.crm_auto_share_eligible(_source text, _source_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT _source = 'enquiry' AND EXISTS (SELECT 1 FROM public.contact_submissions c WHERE c.id = _source_id AND c.enquiry_kind = 'service')
$function$$riloyd_fn_62$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_auto_share_eligible(_source text, _source_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_auto_share_eligible: %', SQLERRM; END;
END $riloyd_do_62$;
DO $riloyd_do_63$ DECLARE d text := $riloyd_fn_63$CREATE OR REPLACE FUNCTION public.crm_auto_share_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.owner_id IS NULL OR coalesce(current_setting('riloyd.auto_shared_lead', true), '') <> NEW.id::text THEN RETURN NEW; END IF;
 INSERT INTO public.crm_lead_assignments(lead_id, from_owner, to_owner, changed_by, reason)
 VALUES (NEW.id, NULL, NEW.owner_id, NULL, 'Auto lead sharing: new ' || coalesce(NEW.source, 'form') || ' lead');
 UPDATE public.crm_customers SET owner_id = NEW.owner_id WHERE id = NEW.customer_id AND owner_id IS NULL;
 RETURN NEW;
END $function$$riloyd_fn_63$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_auto_share_log()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_auto_share_log: %', SQLERRM; END;
END $riloyd_do_63$;
DO $riloyd_do_64$ DECLARE d text := $riloyd_fn_64$CREATE OR REPLACE FUNCTION public.crm_auto_share_pick()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE target uuid; enabled boolean;
BEGIN
 IF NEW.owner_id IS NOT NULL OR NEW.support_intake_pending THEN RETURN NEW; END IF;
 SELECT (value #>> '{}') = 'true' INTO enabled FROM public.global_settings WHERE key = 'crm_auto_lead_sharing';
 IF NOT coalesce(enabled, false) OR NOT public.crm_auto_share_eligible(NEW.source, NEW.source_id) THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('crm_auto_lead_sharing', 0));
 SELECT m.user_id INTO target FROM public.crm_memberships m
   LEFT JOIN public.crm_lead_assignments a ON a.to_owner = m.user_id AND a.reason LIKE 'Auto lead sharing:%'
  WHERE m.active AND m.role = 'BDE' AND public.support_sales_eligible(m.user_id)
  GROUP BY m.user_id ORDER BY max(a.created_at) NULLS FIRST, m.user_id LIMIT 1;
 IF target IS NULL THEN RETURN NEW; END IF;
 NEW.owner_id := target;
 PERFORM set_config('riloyd.auto_shared_lead', NEW.id::text, true);
 RETURN NEW;
EXCEPTION WHEN others THEN
 RAISE WARNING 'Auto lead sharing skipped: %', SQLERRM; RETURN NEW;  -- never block a form submission
END $function$$riloyd_fn_64$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_auto_share_pick()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_auto_share_pick: %', SQLERRM; END;
END $riloyd_do_64$;
DO $riloyd_do_65$ DECLARE d text := $riloyd_fn_65$CREATE OR REPLACE FUNCTION public.crm_backdate_form(_lead uuid, _date date, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads; today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead;
  IF l.id IS NULL OR l.source <> 'education' OR l.source_id IS NULL THEN RAISE EXCEPTION 'Only scholarship form leads can be back-dated'; END IF;
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    IF public.crm_sales_role(auth.uid()) IS NULL THEN RAISE EXCEPTION 'Sales access required'; END IF;
    IF l.owner_id IS NULL OR NOT public.crm_can_access(l.owner_id) THEN RAISE EXCEPTION 'This lead is not in your team'; END IF;
  END IF;
  IF _date IS NULL OR _date > today OR _date < today - 60 THEN RAISE EXCEPTION 'Back date must be within the last 60 days'; END IF;
  IF length(trim(coalesce(_reason, ''))) < 5 THEN RAISE EXCEPTION 'Please give a reason'; END IF;
  UPDATE public.education_support_registrations SET form_date = _date, form_date_set_by = auth.uid(), form_date_set_at = now(), form_date_reason = left(trim(_reason), 500) WHERE id = l.source_id;
  UPDATE public.crm_collections SET collected_on = _date WHERE form_source = 'education' AND form_record_id = l.source_id;
  INSERT INTO public.audit_logs(action, actor_id, entity, entity_id, details)
    VALUES ('form_backdated', auth.uid(), 'education_support_registrations', l.source_id::text, jsonb_build_object('lead', _lead, 'form_date', _date, 'reason', left(trim(_reason), 300)));
END $function$$riloyd_fn_65$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_backdate_form(_lead uuid, _date date, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_backdate_form: %', SQLERRM; END;
END $riloyd_do_65$;
DO $riloyd_do_66$ DECLARE d text := $riloyd_fn_66$CREATE OR REPLACE FUNCTION public.crm_can_access(_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN public.has_role(auth.uid(), 'admin') THEN true
    WHEN _owner IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.crm_memberships me
      WHERE me.user_id = auth.uid() AND me.active
        AND (_owner = auth.uid() OR (me.role <> 'support' AND auth.uid() = ANY(public.crm_upline(_owner)))))
  END
$function$$riloyd_fn_66$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_can_access(_owner uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_can_access: %', SQLERRM; END;
END $riloyd_do_66$;
DO $riloyd_do_67$ DECLARE d text := $riloyd_fn_67$CREATE OR REPLACE FUNCTION public.crm_claim_lead(_lead uuid, _note text, _proof text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t text;
BEGIN
  IF public.crm_role() IS NULL THEN RAISE EXCEPTION 'Only sales staff can claim leads'; END IF;
  IF length(trim(coalesce(_note,''))) < 5 AND coalesce(_proof,'') = '' THEN RAISE EXCEPTION 'Add proof (a note or a file)'; END IF;
  IF coalesce(_proof,'') <> '' AND _proof NOT LIKE 'claims/' || auth.uid()::text || '/%' THEN RAISE EXCEPTION 'Invalid proof file'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_leads WHERE id = _lead AND owner_id IS NULL) THEN RAISE EXCEPTION 'This lead is already assigned'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_leads WHERE id = _lead AND (website_lead_at IS NOT NULL OR created_at < now() - interval '7 days')) THEN
    RAISE EXCEPTION 'The 7-day claim window is over; this lead now belongs to Admin as a Website lead';
  END IF;
  INSERT INTO public.crm_lead_claims(lead_id, claimant_id, proof_note, proof_path)
  VALUES (_lead, auth.uid(), trim(coalesce(_note,'')), nullif(_proof,'')) RETURNING ticket_no INTO t;
  RETURN t;
END $function$$riloyd_fn_67$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_claim_lead(_lead uuid, _note text, _proof text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_claim_lead: %', SQLERRM; END;
END $riloyd_do_67$;
DO $riloyd_do_68$ DECLARE d text := $riloyd_fn_68$CREATE OR REPLACE FUNCTION public.crm_claim_proof_access(_claim uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_lead_claims;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO c FROM public.crm_lead_claims WHERE id = _claim;
  IF c.id IS NULL OR c.proof_path IS NULL THEN RAISE EXCEPTION 'No proof file'; END IF;
  IF c.claimant_id <> auth.uid() AND NOT public.lead_claim_verifier() THEN
    INSERT INTO public.audit_logs(action, actor_id, entity, entity_id, details) VALUES ('lead_claim_proof_denied', auth.uid(), 'crm_lead_claims', c.id::text, jsonb_build_object('ticket', c.ticket_no));
    RAISE EXCEPTION 'Not allowed';
  END IF;
  INSERT INTO public.audit_logs(action, actor_id, entity, entity_id, details) VALUES ('lead_claim_proof_opened', auth.uid(), 'crm_lead_claims', c.id::text, jsonb_build_object('ticket', c.ticket_no, 'own', c.claimant_id = auth.uid()));
  RETURN c.proof_path;
END $function$$riloyd_fn_68$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_claim_proof_access(_claim uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_claim_proof_access: %', SQLERRM; END;
END $riloyd_do_68$;
DO $riloyd_do_69$ DECLARE d text := $riloyd_fn_69$CREATE OR REPLACE FUNCTION public.crm_collection_attendance_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; st text; note_txt text;
BEGIN
  IF NEW.status <> 'verified' OR (TG_OP = 'UPDATE' AND OLD.status = 'verified') THEN RETURN NEW; END IF;
  IF NOT coalesce((SELECT collection_attendance FROM public.crm_pay_settings WHERE id), true) THEN RETURN NEW; END IF;
  FOR u IN SELECT NEW.owner_id UNION SELECT unnest(public.crm_upline(NEW.owner_id)) LOOP
    IF u IS NULL OR public.crm_sales_role(u) IS NULL THEN CONTINUE; END IF;
    st := public.crm_collection_day_status(u, NEW.collected_on);
    IF st NOT IN ('present', 'half_day') THEN CONTINUE; END IF;
    note_txt := CASE st WHEN 'present' THEN 'Full day — collection reached the day''s attendance target' ELSE 'Half day — verified collection covered the daily salary' END;
    INSERT INTO public.attendance_records (user_id, day, status, note)
    VALUES (u, NEW.collected_on, st, note_txt)
    ON CONFLICT (user_id, day) DO UPDATE
      SET status = CASE WHEN public.attendance_records.status IN ('leave', 'holiday', 'wfh') THEN public.attendance_records.status ELSE st END,
          note = CASE WHEN public.attendance_records.status IN ('leave', 'holiday', 'wfh') THEN public.attendance_records.note ELSE note_txt END,
          updated_at = now();
  END LOOP;
  RETURN NEW;
END $function$$riloyd_fn_69$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_collection_attendance_sync()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_collection_attendance_sync: %', SQLERRM; END;
END $riloyd_do_69$;
DO $riloyd_do_70$ DECLARE d text := $riloyd_fn_70$CREATE OR REPLACE FUNCTION public.crm_collection_day_status(_user uuid, _day date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.crm_salary_rules; ids uuid[] := public.crm_team_ids(_user); sal numeric; tgt numeric; v numeric; wd integer; ds numeric; dt numeric; full_amt numeric; half_amt numeric;
BEGIN
  v := coalesce((SELECT sum(c.amount) FROM public.crm_collections c
                 WHERE c.owner_id = ANY(ids) AND c.collected_on = _day AND c.status = 'verified'), 0);
  IF public.crm_monthly_salary(_user) <= 0 THEN
    RETURN CASE WHEN v >= coalesce((SELECT s.min_daily_collection FROM public.crm_pay_settings s WHERE s.id), 1) THEN 'present' ELSE 'absent' END;
  END IF;
  SELECT * INTO r FROM public.crm_salary_rules WHERE id;
  wd := coalesce(r.working_days, 22);
  SELECT coalesce(sum(public.crm_monthly_salary(u)), 0), coalesce(sum(public.crm_month_target(u, _day)), 0) INTO sal, tgt FROM unnest(ids) u;
  ds := round(sal / wd, 2);
  dt := round(tgt / wd, 2);
  full_amt := round(least(dt * coalesce(r.full_day_target_percent, 12.5) / 100, ds * coalesce(r.full_day_salary_multiple, 2.5)), 2);
  half_amt := least(full_amt, round(ds * coalesce(r.half_day_salary_multiple, 1), 2));
  RETURN CASE WHEN v >= full_amt THEN 'present' WHEN v >= half_amt THEN 'half_day' ELSE 'absent' END;
END $function$$riloyd_fn_70$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_collection_day_status(_user uuid, _day date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_collection_day_status: %', SQLERRM; END;
END $riloyd_do_70$;
DO $riloyd_do_71$ DECLARE d text := $riloyd_fn_71$CREATE OR REPLACE FUNCTION public.crm_collection_present(_user uuid, _day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.crm_collection_day_status(_user, _day) IN ('present', 'half_day')
$function$$riloyd_fn_71$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_collection_present(_user uuid, _day date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_collection_present: %', SQLERRM; END;
END $riloyd_do_71$;
DO $riloyd_do_72$ DECLARE d text := $riloyd_fn_72$CREATE OR REPLACE FUNCTION public.crm_collection_rejected_lost()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' AND NEW.lead_id IS NOT NULL THEN PERFORM public.crm_lead_mark_lost_if_rejected(NEW.lead_id); END IF;
  RETURN NEW;
END $function$$riloyd_fn_72$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_collection_rejected_lost()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_collection_rejected_lost: %', SQLERRM; END;
END $riloyd_do_72$;
DO $riloyd_do_73$ DECLARE d text := $riloyd_fn_73$CREATE OR REPLACE FUNCTION public.crm_collection_verified_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status = 'verified' AND NEW.status = 'verified'
     AND (NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.collected_on IS DISTINCT FROM OLD.collected_on
       OR NEW.mode IS DISTINCT FROM OLD.mode
       OR NEW.reference IS DISTINCT FROM OLD.reference
       OR NEW.bank_reference IS DISTINCT FROM OLD.bank_reference
       OR NEW.payer_name IS DISTINCT FROM OLD.payer_name
       OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id) THEN
    RAISE EXCEPTION 'Verified transaction details cannot be changed';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_73$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_collection_verified_lock()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_collection_verified_lock: %', SQLERRM; END;
END $riloyd_do_73$;
DO $riloyd_do_74$ DECLARE d text := $riloyd_fn_74$CREATE OR REPLACE FUNCTION public.crm_company_target(_user uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.crm_round_target(public.crm_monthly_salary(_user) * coalesce((SELECT r.target_multiple FROM public.crm_salary_rules r WHERE r.id), 23.75)) $function$$riloyd_fn_74$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_company_target(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_company_target: %', SQLERRM; END;
END $riloyd_do_74$;
DO $riloyd_do_75$ DECLARE d text := $riloyd_fn_75$CREATE OR REPLACE FUNCTION public.crm_contact_category_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_contact_categories k WHERE k.id = NEW.category_id AND k.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'Choose one of your own categories' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'crm_my_contacts' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $function$$riloyd_fn_75$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_contact_category_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_contact_category_guard: %', SQLERRM; END;
END $riloyd_do_75$;
DO $riloyd_do_76$ DECLARE d text := $riloyd_fn_76$CREATE OR REPLACE FUNCTION public.crm_create_lead(_input jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r text; owner uuid; c uuid; l uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 r:=public.crm_role(); owner:=(_input->>'ownerId')::uuid;
 IF r IS NULL OR r='support' THEN RAISE EXCEPTION 'Sales access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.crm_memberships WHERE user_id=owner AND active AND role<>'support') THEN RAISE EXCEPTION 'Invalid owner'; END IF;
 IF r<>'admin' AND NOT public.crm_can_access(owner) THEN RAISE EXCEPTION 'Owner outside scope'; END IF;
 IF coalesce(length(trim(_input->>'title')),0)=0 OR coalesce(length(trim(_input->>'fullName')),0)=0 OR coalesce((_input->>'amount')::numeric,-1) NOT BETWEEN 0 AND 1e10 THEN RAISE EXCEPTION 'Invalid lead'; END IF;
 INSERT INTO public.crm_customers(customer_code,full_name,email,phone,company,owner_id,acknowledgement) VALUES('CUS-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16)),_input->>'fullName',coalesce(_input->>'email',''),coalesce(_input->>'phone',''),coalesce(_input->>'company',''),owner,nullif(_input->>'acknowledgement','')) RETURNING id INTO c;
 INSERT INTO public.crm_leads(customer_id,title,amount,owner_id,next_follow_up,source,stage) VALUES(c,_input->>'title',(_input->>'amount')::numeric,owner,nullif(_input->>'followUp','')::date,'manual','new') RETURNING id INTO l; RETURN l;
END $function$$riloyd_fn_76$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_create_lead(_input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_create_lead: %', SQLERRM; END;
END $riloyd_do_76$;
DO $riloyd_do_77$ DECLARE d text := $riloyd_fn_77$CREATE OR REPLACE FUNCTION public.crm_customer_lookup(_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r text; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 r:=public.crm_role(); IF r IS NULL THEN RAISE EXCEPTION 'CRM access required'; END IF;
 IF length(trim(_reference))<6 THEN RAISE EXCEPTION 'Exact customer reference required'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'customer_code',c.customer_code,'full_name',c.full_name,'email',c.email,'phone',c.phone,'company',c.company,'acknowledgement',c.acknowledgement)),'[]') INTO result FROM public.crm_customers c
 WHERE (lower(c.customer_code)=lower(trim(_reference)) OR lower(c.acknowledgement)=lower(trim(_reference)))
 AND (r IN ('admin','support') OR public.crm_can_access(c.owner_id));
 RETURN result;
END $function$$riloyd_fn_77$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_customer_lookup(_reference text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_customer_lookup: %', SQLERRM; END;
END $riloyd_do_77$;
DO $riloyd_do_78$ DECLARE d text := $riloyd_fn_78$CREATE OR REPLACE FUNCTION public.crm_decide_claim(_claim uuid, _approve boolean, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_lead_claims;
BEGIN
  IF NOT public.lead_claim_verifier() THEN RAISE EXCEPTION 'Only Admin or Support can verify claims'; END IF;
  SELECT * INTO c FROM public.crm_lead_claims WHERE id = _claim FOR UPDATE;
  IF c.id IS NULL OR c.status <> 'pending' THEN RAISE EXCEPTION 'Claim is not pending'; END IF;
  IF _approve THEN
    UPDATE public.crm_leads SET owner_id = c.claimant_id, updated_at = now() WHERE id = c.lead_id AND owner_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lead was already assigned'; END IF;
    UPDATE public.crm_lead_claims SET status='rejected', decided_by=auth.uid(), decided_at=now(), decision_note='Another claim was approved'
      WHERE lead_id = c.lead_id AND status='pending' AND id <> c.id;
  END IF;
  UPDATE public.crm_lead_claims SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(_note,'') WHERE id = c.id;
END $function$$riloyd_fn_78$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_decide_claim(_claim uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_decide_claim: %', SQLERRM; END;
END $riloyd_do_78$;
DO $riloyd_do_79$ DECLARE d text := $riloyd_fn_79$CREATE OR REPLACE FUNCTION public.crm_doc_folder_ok(_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM crm_customers c WHERE c.id::text=split_part(_name,'/',1) AND (crm_can_access(c.owner_id) OR EXISTS(SELECT 1 FROM crm_leads l WHERE l.customer_id=c.id AND crm_can_access(l.owner_id))))
$function$$riloyd_fn_79$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_doc_folder_ok(_name text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_doc_folder_ok: %', SQLERRM; END;
END $riloyd_do_79$;
DO $riloyd_do_80$ DECLARE d text := $riloyd_fn_80$CREATE OR REPLACE FUNCTION public.crm_downline(_user uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH RECURSIVE d(uid, active, depth) AS (
    SELECT m.user_id, m.active, 1 FROM public.crm_memberships m WHERE m.manager_id = _user AND m.user_id <> _user
    UNION ALL
    SELECT m.user_id, m.active, d.depth + 1 FROM public.crm_memberships m JOIN d ON m.manager_id = d.uid WHERE d.depth < 10
  ) SELECT coalesce(array_agg(DISTINCT uid), '{}'::uuid[]) FROM d WHERE active AND uid <> _user
$function$$riloyd_fn_80$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_downline(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_downline: %', SQLERRM; END;
END $riloyd_do_80$;
DO $riloyd_do_81$ DECLARE d text := $riloyd_fn_81$CREATE OR REPLACE FUNCTION public.crm_ensure_month_targets(_month date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m date := date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date; n integer := 0; x record;
BEGIN
  FOR x IN SELECT mm.user_id, public.crm_company_target(mm.user_id) AS t FROM public.crm_memberships mm
           WHERE mm.active AND mm.role IN ('SSM','SM','ASM','BDM','BDE','JBDE')
             AND NOT EXISTS (SELECT 1 FROM public.crm_targets ct WHERE ct.owner_id = mm.user_id AND ct.month = m) LOOP
    CONTINUE WHEN x.t <= 0;
    INSERT INTO public.crm_targets(owner_id, month, revenue_target) VALUES (x.user_id, m, x.t) ON CONFLICT (owner_id, month) DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.target_revisions(action, changed_by, changed_by_name, changed_by_role, month, new_calls, new_revenue, new_wins, owner_id, reason)
      VALUES ('auto', coalesce(auth.uid(), x.user_id), 'Automatic (salary)', 'system', m, 0, x.t, 0, x.user_id, 'Set automatically from monthly salary');
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$$riloyd_fn_81$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_ensure_month_targets(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_ensure_month_targets: %', SQLERRM; END;
END $riloyd_do_81$;
DO $riloyd_do_82$ DECLARE d text := $riloyd_fn_82$CREATE OR REPLACE FUNCTION public.crm_expire_unclaimed_leads()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
 UPDATE public.crm_leads l SET website_lead_at = now()
  WHERE l.owner_id IS NULL AND l.website_lead_at IS NULL AND NOT l.support_intake_pending
    AND l.created_at < now() - interval '7 days'
    AND NOT EXISTS (SELECT 1 FROM public.crm_lead_claims c WHERE c.lead_id = l.id AND c.status = 'pending');
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $function$$riloyd_fn_82$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_expire_unclaimed_leads()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_expire_unclaimed_leads: %', SQLERRM; END;
END $riloyd_do_82$;
DO $riloyd_do_83$ DECLARE d text := $riloyd_fn_83$CREATE OR REPLACE FUNCTION public.crm_form_payment_backdate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date;
BEGIN
  IF NEW.form_source = 'education' AND NEW.form_record_id IS NOT NULL THEN
    SELECT form_date INTO d FROM public.education_support_registrations WHERE id = NEW.form_record_id;
    IF d IS NOT NULL THEN NEW.collected_on := d; END IF;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_83$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_form_payment_backdate()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_form_payment_backdate: %', SQLERRM; END;
END $riloyd_do_83$;
DO $riloyd_do_84$ DECLARE d text := $riloyd_fn_84$CREATE OR REPLACE FUNCTION public.crm_form_payment_sync(_source text, _id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l record; v_ref text; v_utr text; v_amt numeric; v_on date; v_payer text; v_label text; ok boolean := false; existing uuid;
BEGIN
  IF _source = 'education' THEN
    SELECT e.payment_reference, e.payment_bank_reference, coalesce(e.registration_fee, 0)::numeric, ((coalesce(e.payment_reference_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, coalesce(e.student_name, ''),
           'Education Support ' || coalesce(e.ack_number, e.registration_id, ''), e.payment_status = 'paid'
      INTO v_ref, v_utr, v_amt, v_on, v_payer, v_label, ok FROM public.education_support_registrations e WHERE e.id = _id;
  ELSIF _source = 'programme' THEN
    SELECT p.provider_reference, p.bank_reference, round(p.amount_paise / 100.0, 2), ((coalesce(p.paid_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, p.payer_name, coalesce(nullif(p.programme, ''), 'Programme') || ' payment', p.status = 'paid'
      INTO v_ref, v_utr, v_amt, v_on, v_payer, v_label, ok FROM public.programme_payments p WHERE p.id = _id;
  ELSE RETURN; END IF;
  IF NOT coalesce(ok, false) THEN RETURN; END IF;
  FOR l IN SELECT ld.id, ld.owner_id FROM public.crm_leads ld
           WHERE (_source = 'education' AND ld.source = 'education' AND ld.source_id = _id)
              OR (_source = 'programme' AND ld.source <> 'education' AND ld.source_id IS NOT NULL AND ld.source_id = (SELECT application_id FROM public.programme_payments WHERE id = _id))
  LOOP
    IF l.owner_id IS NOT NULL AND v_amt > 0 AND NOT EXISTS (SELECT 1 FROM public.crm_collections WHERE form_source = _source AND form_record_id = _id)
       AND NOT EXISTS (SELECT 1 FROM public.volunteer_commissions vc WHERE vc.status <> 'reversed'
                       AND vc.source_id = CASE WHEN _source = 'education' THEN _id ELSE (SELECT application_id FROM public.programme_payments WHERE id = _id) END) THEN
      existing := NULL;
      SELECT c.id INTO existing FROM public.crm_collections c
        WHERE c.lead_id = l.id AND c.status <> 'rejected'
          AND ((coalesce(btrim(v_ref), '') <> '' AND public.payment_txn_norm(v_ref) IN (public.payment_txn_norm(c.reference), public.payment_txn_norm(c.bank_reference)))
            OR (coalesce(btrim(v_utr), '') <> '' AND public.payment_txn_norm(v_utr) IN (public.payment_txn_norm(c.reference), public.payment_txn_norm(c.bank_reference))))
        LIMIT 1;
      IF existing IS NOT NULL THEN
        UPDATE public.crm_collections SET status = 'verified', verified_by = coalesce(verified_by, auth.uid()), verified_at = coalesce(verified_at, now()),
               verify_note = CASE WHEN verify_note = '' THEN 'Verified with the form payment' ELSE verify_note END,
               bank_reference = CASE WHEN bank_reference = '' THEN left(coalesce(v_utr, ''), 80) ELSE bank_reference END
          WHERE id = existing AND status = 'unverified';
      ELSE
        INSERT INTO public.crm_collections (lead_id, owner_id, amount, collected_on, mode, reference, bank_reference, payer_name, note, status, recorded_by, verified_by, verified_at, verify_note, form_source, form_record_id)
        VALUES (l.id, l.owner_id, v_amt, v_on, 'gateway', left(coalesce(v_ref, ''), 80), left(coalesce(v_utr, ''), 80), left(coalesce(v_payer, ''), 120), left(v_label, 500), 'verified',
                coalesce(auth.uid(), l.owner_id), auth.uid(), now(), 'Verified form payment', _source, _id)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
    PERFORM public.crm_lead_try_win(l.id);
  END LOOP;
END $function$$riloyd_fn_84$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_form_payment_sync(_source text, _id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_form_payment_sync: %', SQLERRM; END;
END $riloyd_do_84$;
DO $riloyd_do_85$ DECLARE d text := $riloyd_fn_85$CREATE OR REPLACE FUNCTION public.crm_forward_to_support(_lead uuid, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text := public.crm_role(); l crm_leads; c crm_customers; paid numeric; t_id uuid; t_code text;
BEGIN
 IF auth.uid() IS NULL OR who IS NULL OR (who <> 'admin' AND coalesce(public.crm_rank(who), 99) > 5) THEN
   RAISE EXCEPTION 'Only a BDE or a senior can forward a lead to Support' USING ERRCODE = '42501'; END IF;
 IF length(coalesce(_note,'')) > 1000 THEN RAISE EXCEPTION 'Note is too long'; END IF;
 SELECT * INTO l FROM public.crm_leads WHERE id = _lead FOR UPDATE;
 IF NOT FOUND OR (who <> 'admin' AND NOT public.crm_can_access(l.owner_id)) THEN RAISE EXCEPTION 'Lead not found in your team'; END IF;
 IF l.stage <> 'won' THEN RAISE EXCEPTION 'Move the lead to Won first'; END IF;
 SELECT coalesce(sum(amount), 0) INTO paid FROM public.crm_collections WHERE lead_id = _lead AND status = 'verified';
 IF paid <= 0 THEN RAISE EXCEPTION 'Payment is not confirmed yet: Accounts must verify a collection for this lead first'; END IF;
 IF EXISTS (SELECT 1 FROM public.crm_support_handoffs WHERE lead_id = _lead) THEN RAISE EXCEPTION 'This lead was already forwarded to Support'; END IF;
 SELECT * INTO c FROM public.crm_customers WHERE id = l.customer_id;
 INSERT INTO public.customer_tickets (ticket_code, full_name, email, phone, customer_reference, category, priority, subject, description, channel, request_type)
 VALUES ('', coalesce(c.full_name, 'Customer'), coalesce(c.email, ''), coalesce(c.phone, ''), coalesce(c.acknowledgement, c.customer_code), 'service', 'high',
   left('Won deal: ' || l.title, 200),
   left(concat_ws(E'\n', 'Forwarded from the sales CRM after payment confirmation.',
     'Deal: ' || l.title, 'Deal value: Rs. ' || l.amount::text, 'Verified payment: Rs. ' || paid::text,
     'Customer ID: ' || coalesce(c.customer_code, '—'), 'Company: ' || coalesce(nullif(c.company, ''), '—'),
     'Sales owner: ' || coalesce(public.person_name(l.owner_id), '—'), 'Forwarded by: ' || public.person_name(auth.uid()),
     CASE WHEN nullif(trim(_note), '') IS NOT NULL THEN 'Note: ' || trim(_note) END), 3000),
   'crm', 'general')
 RETURNING id, ticket_code INTO t_id, t_code;
 INSERT INTO public.crm_support_handoffs (lead_id, ticket_id, ticket_code, forwarded_by, note) VALUES (_lead, t_id, t_code, auth.uid(), coalesce(trim(_note), ''));
 INSERT INTO public.crm_activities (owner_id, actor_id, lead_id, kind, body)
 VALUES (coalesce(l.owner_id, auth.uid()), auth.uid(), _lead, 'note', 'Forwarded to Support desk — ticket ' || t_code || coalesce('. ' || nullif(trim(_note), ''), ''));
 RETURN t_code;
END $function$$riloyd_fn_85$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_forward_to_support(_lead uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_forward_to_support: %', SQLERRM; END;
END $riloyd_do_85$;
DO $riloyd_do_86$ DECLARE d text := $riloyd_fn_86$CREATE OR REPLACE FUNCTION public.crm_import_submission(_id uuid, _kind text, _owner uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _row jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF _owner IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _owner AND active) THEN
    RAISE EXCEPTION 'Owner must be an active CRM employee';
  END IF;
  _row := CASE _kind
    WHEN 'enquiry' THEN (SELECT to_jsonb(t) FROM public.contact_submissions t WHERE t.id = _id)
    WHEN 'registration' THEN (SELECT to_jsonb(t) FROM public.registration_applications t WHERE t.id = _id)
    WHEN 'education' THEN (SELECT to_jsonb(t) FROM public.education_support_registrations t WHERE t.id = _id)
    WHEN 'foundation' THEN (SELECT to_jsonb(t) FROM public.foundation_submissions t WHERE t.id = _id)
    WHEN 'young_innovators' THEN (SELECT to_jsonb(t) FROM public.young_innovators_registrations t WHERE t.id = _id)
    WHEN 'programme' THEN (SELECT to_jsonb(t) FROM public.programme_applications t WHERE t.id = _id)
  END;
  IF _row IS NULL THEN RAISE EXCEPTION 'Submission not found'; END IF;
  PERFORM public.crm_submission_lead(_kind, _row, _owner);
END $function$$riloyd_fn_86$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_import_submission(_id uuid, _kind text, _owner uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_import_submission: %', SQLERRM; END;
END $riloyd_do_86$;
DO $riloyd_do_87$ DECLARE d text := $riloyd_fn_87$CREATE OR REPLACE FUNCTION public.crm_intake_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb := to_jsonb(NEW); team text;
BEGIN
  BEGIN
    team := public.form_team_route(TG_TABLE_NAME, r);
    IF team IS NOT NULL AND public.crm_owner_for_code(r->>'coordinator_code') IS NULL THEN
      PERFORM public.form_route_to_team(team, TG_TABLE_NAME, r);
      RETURN NEW;
    END IF;
    PERFORM public.crm_submission_lead(CASE TG_TABLE_NAME
      WHEN 'contact_submissions' THEN 'enquiry'
      WHEN 'registration_applications' THEN 'registration'
      WHEN 'education_support_registrations' THEN 'education'
      WHEN 'foundation_submissions' THEN 'foundation'
      WHEN 'young_innovators_registrations' THEN 'young_innovators'
      WHEN 'programme_applications' THEN 'programme' END, r, NULL);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'CRM intake skipped for %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NEW;
END $function$$riloyd_fn_87$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_intake_submission()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_intake_submission: %', SQLERRM; END;
END $riloyd_do_87$;
DO $riloyd_do_88$ DECLARE d text := $riloyd_fn_88$CREATE OR REPLACE FUNCTION public.crm_is_manager_role(_role text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT _role IN ('admin','SSM','SM','ASM','BDM','BDE')
$function$$riloyd_fn_88$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_is_manager_role(_role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_is_manager_role: %', SQLERRM; END;
END $riloyd_do_88$;
DO $riloyd_do_89$ DECLARE d text := $riloyd_fn_89$CREATE OR REPLACE FUNCTION public.crm_lead_claim_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs(action, actor_id, entity, entity_id, details) VALUES ('lead_claim_submitted', auth.uid(), 'crm_lead_claims', NEW.id::text, jsonb_build_object('ticket', NEW.ticket_no, 'lead', NEW.lead_id, 'proof_file', NEW.proof_path IS NOT NULL));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.audit_logs(action, actor_id, entity, entity_id, details) VALUES ('lead_claim_' || NEW.status, auth.uid(), 'crm_lead_claims', NEW.id::text, jsonb_build_object('ticket', NEW.ticket_no, 'lead', NEW.lead_id, 'claimant', NEW.claimant_id, 'note', NEW.decision_note, 'decided_at', NEW.decided_at));
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_89$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_lead_claim_audit()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_lead_claim_audit: %', SQLERRM; END;
END $riloyd_do_89$;
DO $riloyd_do_90$ DECLARE d text := $riloyd_fn_90$CREATE OR REPLACE FUNCTION public.crm_lead_mark_lost_if_rejected(_lead uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF public.crm_lead_payment_state(_lead) = 'rejected' THEN
    UPDATE public.crm_leads SET stage = 'lost', updated_at = now() WHERE id = _lead AND stage <> 'lost';
  END IF;
END $function$$riloyd_fn_90$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_lead_mark_lost_if_rejected(_lead uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_lead_mark_lost_if_rejected: %', SQLERRM; END;
END $riloyd_do_90$;
DO $riloyd_do_91$ DECLARE d text := $riloyd_fn_91$CREATE OR REPLACE FUNCTION public.crm_lead_payment_state(_lead uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads; s text[] := '{}';
BEGIN
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead;
  IF NOT FOUND THEN RETURN 'none'; END IF;
  s := s || ARRAY(SELECT CASE status WHEN 'verified' THEN 'verified' WHEN 'rejected' THEN 'rejected' ELSE 'unverified' END FROM public.crm_collections WHERE lead_id = _lead);
  IF l.source = 'education' AND l.source_id IS NOT NULL THEN
    s := s || ARRAY(SELECT CASE e.payment_status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END
                    FROM public.education_support_registrations e WHERE e.id = l.source_id AND (e.payment_status IN ('paid','failed') OR coalesce(btrim(e.payment_reference), '') <> ''));
  ELSIF l.source_id IS NOT NULL THEN
    s := s || ARRAY(SELECT CASE p.status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END
                    FROM public.programme_payments p WHERE p.application_id = l.source_id AND (p.status IN ('paid','failed') OR coalesce(btrim(p.provider_reference), '') <> ''));
  END IF;
  IF 'verified' = ANY(s) THEN RETURN 'verified'; END IF;
  IF 'unverified' = ANY(s) THEN RETURN 'unverified'; END IF;
  IF 'rejected' = ANY(s) THEN RETURN 'rejected'; END IF;
  RETURN 'none';
END $function$$riloyd_fn_91$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_lead_payment_state(_lead uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_lead_payment_state: %', SQLERRM; END;
END $riloyd_do_91$;
DO $riloyd_do_92$ DECLARE d text := $riloyd_fn_92$CREATE OR REPLACE FUNCTION public.crm_lead_try_win(_lead uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads; paid boolean := false; complete boolean := true;
BEGIN
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead;
  IF NOT FOUND OR l.stage = 'won' THEN RETURN false; END IF;
  paid := EXISTS (SELECT 1 FROM public.crm_collections c WHERE c.lead_id = _lead AND c.status = 'verified');
  IF l.source = 'education' AND l.source_id IS NOT NULL THEN
    SELECT (e.form_status = 'completed'), (paid OR e.payment_status = 'paid') INTO complete, paid FROM public.education_support_registrations e WHERE e.id = l.source_id;
    complete := coalesce(complete, false); paid := coalesce(paid, false);
  ELSIF l.source_id IS NOT NULL AND NOT paid THEN
    paid := EXISTS (SELECT 1 FROM public.programme_payments p WHERE p.application_id = l.source_id AND p.status = 'paid');
  END IF;
  IF paid AND complete THEN
    UPDATE public.crm_leads SET stage = 'won', updated_at = now() WHERE id = _lead AND stage <> 'won';
    RETURN true;
  END IF;
  RETURN false;
END $function$$riloyd_fn_92$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_lead_try_win(_lead uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_lead_try_win: %', SQLERRM; END;
END $riloyd_do_92$;
DO $riloyd_do_93$ DECLARE d text := $riloyd_fn_93$CREATE OR REPLACE FUNCTION public.crm_lead_won_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.stage = 'won' AND OLD.stage IS DISTINCT FROM 'won' AND public.crm_lead_payment_state(NEW.id) <> 'verified' THEN
    RAISE EXCEPTION 'A lead can be Won only after its payment is verified' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_93$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_lead_won_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_lead_won_guard: %', SQLERRM; END;
END $riloyd_do_93$;
DO $riloyd_do_94$ DECLARE d text := $riloyd_fn_94$CREATE OR REPLACE FUNCTION public.crm_leaderboard(_month date)
 RETURNS TABLE(full_name text, rank bigint, role text, user_id uuid, verified numeric, won_deals bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR crm_role() IS NULL THEN RAISE EXCEPTION 'CRM access required'; END IF;
 RETURN QUERY SELECT person_name(q.uid),rank() OVER(ORDER BY q.v DESC,q.w DESC),q.r,q.uid,q.v,q.w FROM (
 SELECT m.user_id uid,m.role::text r,
 (SELECT coalesce(sum(c.amount),0) FROM crm_collections c WHERE c.owner_id=m.user_id AND c.status='verified' AND date_trunc('month',c.collected_on)=date_trunc('month',_month)) v,
 (SELECT count(*) FROM crm_leads l WHERE l.owner_id=m.user_id AND l.stage='won' AND date_trunc('month',l.updated_at)=date_trunc('month',_month)) w
 FROM crm_memberships m WHERE m.active AND m.role IN ('BDE','BDM','sales')) q;
END $function$$riloyd_fn_94$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_leaderboard(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_leaderboard: %', SQLERRM; END;
END $riloyd_do_94$;
DO $riloyd_do_95$ DECLARE d text := $riloyd_fn_95$CREATE OR REPLACE FUNCTION public.crm_membership_pending_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.requested_by IS NOT NULL AND NEW.verified_at IS NULL AND NEW.active THEN
    RAISE EXCEPTION 'This employee is waiting for Admin or HR verification' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_95$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_membership_pending_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_membership_pending_guard: %', SQLERRM; END;
END $riloyd_do_95$;
DO $riloyd_do_96$ DECLARE d text := $riloyd_fn_96$CREATE OR REPLACE FUNCTION public.crm_month_target(_user uuid, _month date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT coalesce((SELECT t.revenue_target FROM public.crm_targets t WHERE t.owner_id = _user AND t.month = date_trunc('month', _month)::date), public.crm_company_target(_user)) $function$$riloyd_fn_96$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_month_target(_user uuid, _month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_month_target: %', SQLERRM; END;
END $riloyd_do_96$;
DO $riloyd_do_97$ DECLARE d text := $riloyd_fn_97$CREATE OR REPLACE FUNCTION public.crm_monthly_salary(_user uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce((SELECT s.monthly_gross FROM public.hr_salary_structures s WHERE s.user_id = _user), 0)
$function$$riloyd_fn_97$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_monthly_salary(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_monthly_salary: %', SQLERRM; END;
END $riloyd_do_97$;
DO $riloyd_do_98$ DECLARE d text := $riloyd_fn_98$CREATE OR REPLACE FUNCTION public.crm_my_daily_wage()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT round(public.crm_monthly_salary(auth.uid()) / coalesce((SELECT r.working_days FROM public.crm_salary_rules r WHERE r.id), 22), 2)
  WHERE auth.uid() IS NOT NULL
$function$$riloyd_fn_98$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_my_daily_wage()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_my_daily_wage: %', SQLERRM; END;
END $riloyd_do_98$;
DO $riloyd_do_99$ DECLARE d text := $riloyd_fn_99$CREATE OR REPLACE FUNCTION public.crm_my_manager()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.manager_id FROM public.crm_memberships m WHERE m.user_id = auth.uid() AND m.active
$function$$riloyd_fn_99$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_my_manager()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_my_manager: %', SQLERRM; END;
END $riloyd_do_99$;
DO $riloyd_do_100$ DECLARE d text := $riloyd_fn_100$CREATE OR REPLACE FUNCTION public.crm_next_role(_role text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE _role WHEN 'SSM' THEN 'SM' WHEN 'SM' THEN 'ASM' WHEN 'ASM' THEN 'BDM' WHEN 'BDM' THEN 'BDE' WHEN 'BDE' THEN 'JBDE' END $function$$riloyd_fn_100$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_next_role(_role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_next_role: %', SQLERRM; END;
END $riloyd_do_100$;
DO $riloyd_do_101$ DECLARE d text := $riloyd_fn_101$CREATE OR REPLACE FUNCTION public.crm_onboard_member(_user_id uuid, _input jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _role text := _input->>'role'; _manager uuid := nullif(coalesce(_input->>'managerId', ''), '')::uuid;
  _code text := upper(btrim(coalesce(_input->>'employeeCode', ''))); _need text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF _user_id IS NULL OR _role IS NULL OR _role NOT IN ('sales','support','SSM','SM','ASM','BDM','BDE','JBDE') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  IF btrim(coalesce(_input->>'fullName', '')) = '' THEN RAISE EXCEPTION 'Name is required'; END IF;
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
  ON CONFLICT (user_id) DO UPDATE SET employee_code = CASE WHEN _code = '' THEN public.crm_employee_profiles.employee_code ELSE EXCLUDED.employee_code END, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
    designation = EXCLUDED.designation, photo_url = EXCLUDED.photo_url, joining_date = EXCLUDED.joining_date;
END $function$$riloyd_fn_101$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_onboard_member(_user_id uuid, _input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_onboard_member: %', SQLERRM; END;
END $riloyd_do_101$;
DO $riloyd_do_102$ DECLARE d text := $riloyd_fn_102$CREATE OR REPLACE FUNCTION public.crm_owner_for_code(_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c text := upper(btrim(coalesce(_code, ''))); _owner uuid;
BEGIN
  IF _c = '' THEN RETURN NULL; END IF;
  SELECT l.owner_id INTO _owner FROM public.referral_named_links l
    JOIN public.crm_memberships m ON m.user_id = l.owner_id AND m.active
    WHERE l.code = _c AND l.active LIMIT 1;
  IF _owner IS NULL THEN
    SELECT p.user_id INTO _owner FROM public.crm_employee_profiles p
      JOIN public.crm_memberships m ON m.user_id = p.user_id AND m.active
      WHERE upper(p.employee_code) = _c LIMIT 1;
  END IF;
  IF _owner IS NULL THEN
    SELECT s.user_id INTO _owner FROM public.education_staff_access s
      JOIN public.crm_memberships m ON m.user_id = s.user_id AND m.active
      WHERE s.active AND upper(s.referral_code) = _c LIMIT 1;
  END IF;
  IF _owner IS NULL THEN
    SELECT v.employee_id INTO _owner FROM public.volunteers v
      JOIN public.crm_memberships m ON m.user_id = v.employee_id AND m.active
      WHERE v.referral_code = _c LIMIT 1;
  END IF;
  RETURN _owner;
END $function$$riloyd_fn_102$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_owner_for_code(_code text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_owner_for_code: %', SQLERRM; END;
END $riloyd_do_102$;
DO $riloyd_do_103$ DECLARE d text := $riloyd_fn_103$CREATE OR REPLACE FUNCTION public.crm_pay_settings_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.work_start >= NEW.zero_cutoff THEN RAISE EXCEPTION 'Work start must be before the zero cut-off time' USING ERRCODE = '22023'; END IF;
  NEW.updated_at := now(); NEW.updated_by := auth.uid();
  RETURN NEW;
END $function$$riloyd_fn_103$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_pay_settings_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_pay_settings_guard: %', SQLERRM; END;
END $riloyd_do_103$;
DO $riloyd_do_104$ DECLARE d text := $riloyd_fn_104$CREATE OR REPLACE FUNCTION public.crm_payment_dropoffs()
 RETURNS TABLE(source text, source_id uuid, ref_code text, name text, phone text, programme text, page text, registered_at timestamp with time zone, owner_name text, reminder_1h_due boolean, morning_due boolean, task_created boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  RETURN QUERY
  SELECT c.source, c.source_id, c.ref_code, c.name, c.phone, c.programme, c.page, c.registered_at,
    coalesce(public.c_staff_name(ld.owner_id), ''),
    now() >= c.registered_at + interval '1 hour',
    now() >= ((((c.registered_at AT TIME ZONE 'Asia/Kolkata')::date + 1) + time '09:00') AT TIME ZONE 'Asia/Kolkata'),
    EXISTS (SELECT 1 FROM public.payment_nurture_steps s WHERE s.source = c.source AND s.source_id = c.source_id AND s.step = 'bde_task_day3' AND s.channel = 'crm_task')
  FROM public.payment_nurture_candidates() c
  LEFT JOIN public.crm_leads ld ON ld.source = c.source AND ld.source_id = c.source_id
  WHERE public.has_role(auth.uid(), 'admin') OR (ld.owner_id IS NOT NULL AND public.crm_can_access(ld.owner_id))
  ORDER BY c.registered_at DESC LIMIT 500;
END $function$$riloyd_fn_104$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_payment_dropoffs()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_payment_dropoffs: %', SQLERRM; END;
END $riloyd_do_104$;
DO $riloyd_do_105$ DECLARE d text := $riloyd_fn_105$CREATE OR REPLACE FUNCTION public.crm_pending_members()
 RETURNS TABLE(user_id uuid, email text, full_name text, employee_code text, phone text, designation text, joining_date date, role text, manager_id uuid, manager_name text, requested_by uuid, requester_name text, requested_at timestamp with time zone, proposed_salary numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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
END $function$$riloyd_fn_105$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_pending_members()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_pending_members: %', SQLERRM; END;
END $riloyd_do_105$;
DO $riloyd_do_106$ DECLARE d text := $riloyd_fn_106$CREATE OR REPLACE FUNCTION public.crm_rank(_role text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE _role WHEN 'SSM' THEN 1 WHEN 'SM' THEN 2 WHEN 'ASM' THEN 3 WHEN 'BDM' THEN 4 WHEN 'BDE' THEN 5 WHEN 'JBDE' THEN 6 END
$function$$riloyd_fn_106$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_rank(_role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_rank: %', SQLERRM; END;
END $riloyd_do_106$;
DO $riloyd_do_107$ DECLARE d text := $riloyd_fn_107$CREATE OR REPLACE FUNCTION public.crm_reassign_leads(_leads uuid[], _owner uuid, _reason text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l crm_leads; n integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT public.crm_is_manager_role(coalesce(crm_role(),'')) OR NOT crm_can_access(_owner) OR length(trim(_reason))<3 THEN RAISE EXCEPTION 'Manager access and reason required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=_owner AND active) THEN RAISE EXCEPTION 'Inactive owner'; END IF;
 FOR l IN SELECT * FROM crm_leads WHERE id=ANY(_leads) FOR UPDATE LOOP
  IF NOT crm_can_access(l.owner_id) AND NOT (crm_role()='admin') THEN RAISE EXCEPTION 'Lead outside your team'; END IF;
  IF l.owner_id IS DISTINCT FROM _owner THEN
   INSERT INTO crm_lead_assignments(lead_id,from_owner,to_owner,changed_by,reason) VALUES(l.id,l.owner_id,_owner,auth.uid(),_reason);
   UPDATE crm_leads SET owner_id=_owner,updated_at=now() WHERE id=l.id; n:=n+1;
  END IF;
 END LOOP; RETURN n;
END $function$$riloyd_fn_107$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_reassign_leads(_leads uuid[], _owner uuid, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_reassign_leads: %', SQLERRM; END;
END $riloyd_do_107$;
DO $riloyd_do_108$ DECLARE d text := $riloyd_fn_108$CREATE OR REPLACE FUNCTION public.crm_record_collection(_lead uuid, _owner uuid, _amount numeric, _date date, _mode text, _reference text, _payer text, _note text, _bank_reference text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid:=_owner; v_lead_owner uuid; v_code text; v_ref text:=btrim(coalesce(_reference,'')); v_utr text:=btrim(coalesce(_bank_reference,''));
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND public.crm_sales_role(auth.uid()) IS NULL THEN RAISE EXCEPTION 'Sales access required'; END IF;
 IF _lead IS NOT NULL THEN
  SELECT owner_id INTO v_lead_owner FROM public.crm_leads WHERE id=_lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  v_owner:=coalesce(v_owner,v_lead_owner);
  IF v_lead_owner IS NOT NULL AND v_owner IS DISTINCT FROM v_lead_owner THEN RAISE EXCEPTION 'Collection owner must match lead owner'; END IF;
 END IF;
 v_owner:=coalesce(v_owner,auth.uid());
 IF public.crm_sales_role(v_owner) IS NULL THEN RAISE EXCEPTION 'Active sales owner required'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND NOT public.crm_can_access(v_owner) THEN RAISE EXCEPTION 'Owner outside your team'; END IF;
 IF _date IS NULL OR _date>(now() AT TIME ZONE 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Valid collection date required'; END IF;
 IF _mode<>'cash' AND v_ref='' AND v_utr='' THEN RAISE EXCEPTION 'Enter the transaction ID or the bank reference / UTR number'; END IF;
 IF length(v_ref)>80 OR length(v_utr)>80 OR length(_payer)>120 OR length(_note)>500 THEN RAISE EXCEPTION 'Collection text too long'; END IF;
 INSERT INTO public.crm_collections(lead_id,owner_id,amount,collected_on,mode,reference,bank_reference,payer_name,note,recorded_by)
 VALUES(_lead,v_owner,_amount,_date,_mode,CASE WHEN v_ref<>'' THEN v_ref ELSE v_utr END,v_utr,coalesce(_payer,''),coalesce(_note,''),auth.uid()) RETURNING code INTO v_code;
 RETURN v_code;
END $function$$riloyd_fn_108$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_record_collection(_lead uuid, _owner uuid, _amount numeric, _date date, _mode text, _reference text, _payer text, _note text, _bank_reference text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_record_collection: %', SQLERRM; END;
END $riloyd_do_108$;
DO $riloyd_do_109$ DECLARE d text := $riloyd_fn_109$CREATE OR REPLACE FUNCTION public.crm_request_member(_user_id uuid, _input jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
  IF btrim(coalesce(_input->>'fullName', '')) = '' THEN RAISE EXCEPTION 'Name is required'; END IF;
  IF _salary IS NOT NULL AND (_salary < 0 OR _salary > 100000000) THEN RAISE EXCEPTION 'Invalid salary'; END IF;
  _need := public.crm_senior_role(_role);
  IF _manager IS NULL AND _need = _my THEN _manager := _me; END IF;
  IF _manager IS NULL THEN RAISE EXCEPTION 'Choose the % this person reports to', _need; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _manager AND active AND role = _need) THEN RAISE EXCEPTION 'Manager must be an active %', _need; END IF;
  IF _manager <> _me AND NOT (_me = ANY(public.crm_upline(_manager))) THEN RAISE EXCEPTION 'The manager must be in your own team'; END IF;
  SELECT * INTO _old FROM public.crm_memberships WHERE user_id = _user_id;
  IF FOUND AND NOT (_old.requested_by IS NOT NULL AND _old.verified_at IS NULL) THEN RAISE EXCEPTION 'This person is already a sales employee'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_employee_profiles WHERE _code <> '' AND employee_code = _code AND user_id <> _user_id) THEN RAISE EXCEPTION 'Employee code already used'; END IF;
  INSERT INTO public.crm_memberships (user_id, role, manager_id, active, requested_by, requested_at, proposed_salary)
  VALUES (_user_id, _role, _manager, false, _me, now(), _salary)
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, manager_id = EXCLUDED.manager_id, active = false,
    requested_by = EXCLUDED.requested_by, requested_at = now(), proposed_salary = EXCLUDED.proposed_salary;
  INSERT INTO public.crm_employee_profiles (user_id, employee_code, full_name, phone, designation, joining_date)
  VALUES (_user_id, _code, btrim(_input->>'fullName'), btrim(coalesce(_input->>'phone', '')), btrim(coalesce(_input->>'designation', '')),
    coalesce(nullif(coalesce(_input->>'joiningDate', ''), '')::date, current_date))
  ON CONFLICT (user_id) DO UPDATE SET employee_code = CASE WHEN _code = '' THEN public.crm_employee_profiles.employee_code ELSE EXCLUDED.employee_code END, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
    designation = EXCLUDED.designation, joining_date = EXCLUDED.joining_date;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (_me, 'sales_member_requested', 'crm_memberships', _user_id::text, jsonb_build_object('role', _role, 'manager', _manager));
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT DISTINCT x.uid, 'action', 'New sales employee to verify', btrim(_input->>'fullName') || ' (' || _role || ') was added by ' || coalesce(public.person_name(_me), 'a manager') || '. Verify before they get access.', '/admin'
  FROM (SELECT user_id AS uid FROM public.user_roles WHERE role = 'admin' UNION SELECT user_id FROM public.department_staff WHERE department = 'hr' AND active) x;
END $function$$riloyd_fn_109$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_request_member(_user_id uuid, _input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_request_member: %', SQLERRM; END;
END $riloyd_do_109$;
DO $riloyd_do_110$ DECLARE d text := $riloyd_fn_110$CREATE OR REPLACE FUNCTION public.crm_review_daily_report(_id uuid, _status text, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR crm_role() NOT IN ('admin','BDM') OR _status NOT IN ('reviewed','needs_changes') OR (_status='needs_changes' AND length(trim(_note))=0) THEN RAISE EXCEPTION 'Invalid review or access'; END IF;
 UPDATE crm_daily_reports SET status=_status,review_note=_note,reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now() WHERE id=_id AND owner_id<>auth.uid() AND crm_can_access(owner_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Report not accessible'; END IF;
END $function$$riloyd_fn_110$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_review_daily_report(_id uuid, _status text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_review_daily_report: %', SQLERRM; END;
END $riloyd_do_110$;
DO $riloyd_do_111$ DECLARE d text := $riloyd_fn_111$CREATE OR REPLACE FUNCTION public.crm_role()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r text;
BEGIN
 IF auth.uid() IS NULL THEN RETURN NULL; END IF;
 IF public.has_role(auth.uid(),'admin') THEN RETURN 'admin'; END IF;
 SELECT role INTO r FROM public.crm_memberships WHERE user_id=auth.uid() AND active; RETURN r;
END $function$$riloyd_fn_111$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_role()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_role: %', SQLERRM; END;
END $riloyd_do_111$;
DO $riloyd_do_112$ DECLARE d text := $riloyd_fn_112$CREATE OR REPLACE FUNCTION public.crm_role_leaderboard(_month date, _role text DEFAULT NULL::text)
 RETURNS TABLE(board text, board_role text, user_id uuid, full_name text, role text, rank bigint, own_verified numeric, team_verified numeric, won_deals bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _me uuid := auth.uid();
  _admin boolean;
  _my_role text;
  _r text;
  _mine uuid[] := '{}'::uuid[];
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  _admin := public.has_role(_me, 'admin');
  SELECT m.role::text INTO _my_role FROM public.crm_memberships m WHERE m.user_id = _me AND m.active LIMIT 1;
  IF _admin THEN
    _r := CASE WHEN _role IN ('BDM','ASM','SM','SSM') THEN _role ELSE 'BDM' END;
  ELSIF _my_role IN ('BDM','ASM','SM','SSM') THEN
    _r := _my_role;
    _mine := public.crm_downline(_me);
  ELSE
    RAISE EXCEPTION 'This leaderboard is for BDM, ASM, SM and SSM only';
  END IF;

  RETURN QUERY
  WITH own AS (
    SELECT m.user_id uid, m.role::text r,
      (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c
        WHERE c.owner_id = m.user_id AND c.status = 'verified'
          AND date_trunc('month', c.collected_on) = date_trunc('month', _month)) v,
      (SELECT count(*) FROM public.crm_leads l
        WHERE l.owner_id = m.user_id AND l.stage = 'won'
          AND date_trunc('month', l.updated_at) = date_trunc('month', _month)) w
    FROM public.crm_memberships m
    WHERE m.active AND (m.role::text = _r OR m.user_id = ANY(_mine))
  ),
  peers AS (
    SELECT o.uid, o.r, o.v, o.w,
      o.v + (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c
              WHERE c.owner_id = ANY(public.crm_downline(o.uid)) AND c.status = 'verified'
                AND date_trunc('month', c.collected_on) = date_trunc('month', _month)) t
    FROM own o WHERE o.r = _r
  ),
  team AS (
    SELECT o.uid, o.r, o.v, o.w FROM own o WHERE o.uid = ANY(_mine)
  )
  SELECT 'peers'::text, _r, p.uid, public.person_name(p.uid), p.r,
         rank() OVER (ORDER BY p.t DESC, p.v DESC, p.w DESC), p.v, p.t, p.w
  FROM peers p
  UNION ALL
  SELECT 'team'::text, _r, t.uid, public.person_name(t.uid), t.r,
         rank() OVER (ORDER BY t.v DESC, t.w DESC), t.v, NULL::numeric, t.w
  FROM team t;
END $function$$riloyd_fn_112$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_role_leaderboard(_month date, _role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_role_leaderboard: %', SQLERRM; END;
END $riloyd_do_112$;
DO $riloyd_do_113$ DECLARE d text := $riloyd_fn_113$CREATE OR REPLACE FUNCTION public.crm_round_target(_n numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN coalesce(_n,0) <= 0 THEN 0 ELSE ceil(_n / 10000.0) * 10000 END $function$$riloyd_fn_113$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_round_target(_n numeric)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_round_target: %', SQLERRM; END;
END $riloyd_do_113$;
DO $riloyd_do_114$ DECLARE d text := $riloyd_fn_114$CREATE OR REPLACE FUNCTION public.crm_route_submission(_source text, _source_id uuid, _full_name text, _email text, _phone text, _company text, _title text, _code text, _acknowledgement text, _amount numeric, _owner uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _lead uuid; _customer uuid; _o uuid;
BEGIN
  SELECT id INTO _lead FROM public.crm_leads WHERE source = _source AND source_id = _source_id;
  IF FOUND THEN RETURN _lead; END IF;
  _o := coalesce(_owner, public.crm_owner_for_code(_code));
  IF btrim(coalesce(_email, '')) <> '' THEN
    SELECT id INTO _customer FROM public.crm_customers WHERE lower(email) = lower(btrim(_email)) ORDER BY created_at LIMIT 1;
  END IF;
  IF _customer IS NULL THEN
    INSERT INTO public.crm_customers (full_name, email, phone, company, acknowledgement, owner_id)
    VALUES (left(coalesce(nullif(btrim(_full_name), ''), 'Website visitor'), 200), left(btrim(coalesce(_email, '')), 320),
      left(btrim(coalesce(_phone, '')), 40), left(coalesce(_company, ''), 150), nullif(left(coalesce(_acknowledgement, ''), 60), ''), _o)
    RETURNING id INTO _customer;
  ELSIF _o IS NOT NULL THEN
    UPDATE public.crm_customers SET owner_id = _o WHERE id = _customer AND owner_id IS NULL;
  END IF;
  INSERT INTO public.crm_leads (customer_id, title, amount, source, source_id, owner_id, referral_code)
  VALUES (_customer, left(coalesce(nullif(btrim(_title), ''), 'Website lead'), 200), coalesce(_amount, 0), _source, _source_id, _o,
    nullif(upper(btrim(coalesce(_code, ''))), ''))
  RETURNING id INTO _lead;
  RETURN _lead;
END $function$$riloyd_fn_114$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_route_submission(_source text, _source_id uuid, _full_name text, _email text, _phone text, _company text, _title text, _code text, _acknowledgement text, _amount numeric, _owner uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_route_submission: %', SQLERRM; END;
END $riloyd_do_114$;
DO $riloyd_do_115$ DECLARE d text := $riloyd_fn_115$CREATE OR REPLACE FUNCTION public.crm_salary_rules_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now(); NEW.updated_by := auth.uid();
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (auth.uid(), 'sales_salary_rules', 'crm_salary_rules', 'default', jsonb_build_object('old', to_jsonb(OLD) - 'updated_at' - 'updated_by', 'new', to_jsonb(NEW) - 'updated_at' - 'updated_by'));
  RETURN NEW;
END $function$$riloyd_fn_115$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_salary_rules_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_salary_rules_guard: %', SQLERRM; END;
END $riloyd_do_115$;
DO $riloyd_do_116$ DECLARE d text := $riloyd_fn_116$CREATE OR REPLACE FUNCTION public.crm_sales_month(_user uuid, _month date)
 RETURNS TABLE(sales_role text, direct_verified numeric, volunteer_revenue numeric, revenue_target numeric, collection_days integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH p AS (SELECT date_trunc('month', _month)::date AS m0, (date_trunc('month', _month) + interval '1 month')::date AS m1, public.crm_team_ids(_user) AS ids)
  SELECT public.crm_sales_role(_user),
    coalesce((SELECT sum(c.amount) FROM public.crm_collections c, p WHERE c.owner_id = ANY(p.ids) AND c.status = 'verified' AND c.collected_on >= p.m0 AND c.collected_on < p.m1), 0)::numeric,
    coalesce((SELECT sum(vc.fee_amount) FROM public.volunteer_commissions vc JOIN public.volunteers v ON v.id = vc.volunteer_id, p
              WHERE v.employee_id = ANY(p.ids) AND vc.status = 'credited' AND vc.form_key <> 'fixed_incentive'
                AND (coalesce(vc.credited_at, vc.created_at) AT TIME ZONE 'Asia/Kolkata')::date >= p.m0
                AND (coalesce(vc.credited_at, vc.created_at) AT TIME ZONE 'Asia/Kolkata')::date < p.m1), 0)::numeric,
    coalesce((SELECT sum(t.revenue_target) FROM public.crm_targets t, p WHERE t.owner_id = ANY(p.ids) AND t.month >= p.m0 AND t.month < p.m1), 0)::numeric,
    (SELECT count(*)::integer FROM generate_series((SELECT m0 FROM p), (SELECT m1 FROM p) - 1, interval '1 day') g(d)
     WHERE public.crm_collection_present(_user, g.d::date))
$function$$riloyd_fn_116$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_sales_month(_user uuid, _month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_sales_month: %', SQLERRM; END;
END $riloyd_do_116$;
DO $riloyd_do_117$ DECLARE d text := $riloyd_fn_117$CREATE OR REPLACE FUNCTION public.crm_sales_paid_days(_user uuid, _month date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(sum(CASE public.crm_collection_day_status(_user, g.d::date) WHEN 'present' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END), 0)::numeric
  FROM generate_series(date_trunc('month', _month)::date, (date_trunc('month', _month) + interval '1 month')::date - 1, interval '1 day') g(d)
$function$$riloyd_fn_117$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_sales_paid_days(_user uuid, _month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_sales_paid_days: %', SQLERRM; END;
END $riloyd_do_117$;
DO $riloyd_do_118$ DECLARE d text := $riloyd_fn_118$CREATE OR REPLACE FUNCTION public.crm_sales_role(_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role FROM public.crm_memberships WHERE user_id = _user AND active AND role IN ('SSM','SM','ASM','BDM','BDE','JBDE') LIMIT 1
$function$$riloyd_fn_118$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_sales_role(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_sales_role: %', SQLERRM; END;
END $riloyd_do_118$;
DO $riloyd_do_119$ DECLARE d text := $riloyd_fn_119$CREATE OR REPLACE FUNCTION public.crm_sales_target_month(_user uuid, _month date)
 RETURNS TABLE(sales_role text, individual_target numeric, team_target numeric, individual_achieved numeric, team_achieved numeric, individual_direct numeric, team_direct numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH p AS (SELECT date_trunc('month', _month)::date AS m0, (date_trunc('month', _month) + interval '1 month')::date AS m1),
  team AS (SELECT unnest(public.crm_team_ids(_user)) AS uid),
  per AS (
    SELECT t.uid,
      public.crm_month_target(t.uid, (SELECT m0 FROM p)) AS target,
      coalesce((SELECT sum(c.amount) FROM public.crm_collections c, p WHERE c.owner_id = t.uid AND c.status = 'verified' AND c.collected_on >= p.m0 AND c.collected_on < p.m1), 0) AS direct,
      coalesce((SELECT sum(vc.fee_amount) FROM public.volunteer_commissions vc JOIN public.volunteers v ON v.id = vc.volunteer_id, p
                WHERE v.employee_id = t.uid AND vc.status = 'credited' AND vc.form_key <> 'fixed_incentive'
                  AND (coalesce(vc.credited_at, vc.created_at) AT TIME ZONE 'Asia/Kolkata')::date >= p.m0
                  AND (coalesce(vc.credited_at, vc.created_at) AT TIME ZONE 'Asia/Kolkata')::date < p.m1), 0) AS vol
    FROM team t)
  SELECT public.crm_sales_role(_user),
    coalesce((SELECT target FROM per WHERE uid = _user), 0)::numeric,
    coalesce((SELECT sum(target) FROM per), 0)::numeric,
    coalesce((SELECT direct + vol FROM per WHERE uid = _user), 0)::numeric,
    coalesce((SELECT sum(direct + vol) FROM per), 0)::numeric,
    coalesce((SELECT direct FROM per WHERE uid = _user), 0)::numeric,
    coalesce((SELECT sum(direct) FROM per), 0)::numeric
$function$$riloyd_fn_119$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_sales_target_month(_user uuid, _month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_sales_target_month: %', SQLERRM; END;
END $riloyd_do_119$;
DO $riloyd_do_120$ DECLARE d text := $riloyd_fn_120$CREATE OR REPLACE FUNCTION public.crm_sales_target_rows()
 RETURNS TABLE(user_id uuid, role text, company_target numeric, daily_salary numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.user_id, m.role, public.crm_company_target(m.user_id),
         CASE WHEN m.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')
              THEN round(public.crm_monthly_salary(m.user_id) / coalesce((SELECT r.working_days FROM public.crm_salary_rules r WHERE r.id), 22), 2) END
  FROM public.crm_memberships m
  WHERE auth.uid() IS NOT NULL AND m.active AND m.role IN ('SSM','SM','ASM','BDM','BDE','JBDE')
    AND (public.has_role(auth.uid(), 'admin') OR m.user_id = ANY(public.crm_team_ids(auth.uid())))
$function$$riloyd_fn_120$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_sales_target_rows()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_sales_target_rows: %', SQLERRM; END;
END $riloyd_do_120$;
DO $riloyd_do_121$ DECLARE d text := $riloyd_fn_121$CREATE OR REPLACE FUNCTION public.crm_senior_role(_role text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE _role WHEN 'SM' THEN 'SSM' WHEN 'ASM' THEN 'SM' WHEN 'BDM' THEN 'ASM' WHEN 'BDE' THEN 'BDM' WHEN 'JBDE' THEN 'BDE' END
$function$$riloyd_fn_121$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_senior_role(_role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_senior_role: %', SQLERRM; END;
END $riloyd_do_121$;
DO $riloyd_do_122$ DECLARE d text := $riloyd_fn_122$CREATE OR REPLACE FUNCTION public.crm_submission_lead(_kind text, r jsonb, _owner uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN CASE _kind
    WHEN 'enquiry' THEN public.crm_route_submission('enquiry', (r->>'id')::uuid, r->>'name', r->>'email', r->>'phone', '',
      'Enquiry: ' || coalesce(r->>'service', ''), r->>'coordinator_code', NULL, 0, _owner)
    WHEN 'registration' THEN public.crm_route_submission('registration', (r->>'id')::uuid, r->>'full_name', r->>'email', r->>'phone',
      coalesce(r->'details'->>'startupName', r->'details'->>'organization', r->'details'->>'businessName', ''),
      'Registration: ' || coalesce(r->>'category', ''), r->>'coordinator_code', r->>'application_code', 0, _owner)
    WHEN 'education' THEN public.crm_route_submission('education', (r->>'id')::uuid, r->>'student_name', r->>'email', r->>'mobile',
      coalesce(r->>'institution_name', ''), 'Education Support: ' || coalesce(r->>'application_type', ''), r->>'coordinator_code',
      r->>'ack_number', coalesce((r->>'registration_fee')::numeric, 0), _owner)
    WHEN 'foundation' THEN public.crm_route_submission('foundation', (r->>'id')::uuid, r->>'full_name', r->>'email', r->>'phone', '',
      'Foundation: ' || coalesce(r->>'kind', ''), r->>'coordinator_code', NULL, 0, _owner)
    WHEN 'young_innovators' THEN public.crm_route_submission('young_innovators', (r->>'id')::uuid, r->>'guardian_name', r->>'guardian_email',
      r->>'guardian_phone', '', 'Young Innovators: Class ' || coalesce(r->>'school_class', ''), r->>'coordinator_code', r->>'application_code',
      coalesce((r->>'fee_amount')::numeric, 0), _owner)
    WHEN 'programme' THEN public.crm_route_submission('programme', (r->>'id')::uuid, r->>'full_name', r->>'email', r->>'phone', '',
      'Programme: ' || coalesce(r->>'programme', ''), r->>'coordinator_code', r->>'application_code',
      coalesce((r->>'amount_paise')::numeric, 0) / 100, _owner)
    ELSE NULL END;
END $function$$riloyd_fn_122$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_submission_lead(_kind text, r jsonb, _owner uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_submission_lead: %', SQLERRM; END;
END $riloyd_do_122$;
DO $riloyd_do_123$ DECLARE d text := $riloyd_fn_123$CREATE OR REPLACE FUNCTION public.crm_submit_daily_report(_date date, _summary text, _blockers text DEFAULT ''::text, _plan text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r uuid;
BEGIN
 IF auth.uid() IS NULL OR crm_role() IS NULL OR _date>(now() AT TIME ZONE 'Asia/Kolkata')::date OR length(trim(_summary))<10 THEN RAISE EXCEPTION 'Invalid report or access'; END IF;
 INSERT INTO crm_daily_reports(owner_id,report_date,summary,blockers,plan_tomorrow,calls,meetings,new_leads,follow_ups_done,won_deals,collected)
 SELECT auth.uid(),_date,_summary,_blockers,_plan,
 (SELECT count(*) FROM crm_activities WHERE actor_id=auth.uid() AND kind='call' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=_date),
 (SELECT count(*) FROM crm_activities WHERE actor_id=auth.uid() AND kind='meeting' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=_date),
 (SELECT count(*) FROM crm_leads WHERE owner_id=auth.uid() AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=_date),
 (SELECT count(*) FROM crm_tasks WHERE owner_id=auth.uid() AND status='done' AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date=_date),
 (SELECT count(*) FROM crm_leads WHERE owner_id=auth.uid() AND stage='won' AND (updated_at AT TIME ZONE 'Asia/Kolkata')::date=_date),
 (SELECT coalesce(sum(amount),0) FROM crm_collections WHERE owner_id=auth.uid() AND status<>'rejected' AND collected_on=_date)
 ON CONFLICT(owner_id,report_date) DO UPDATE SET summary=excluded.summary,blockers=excluded.blockers,plan_tomorrow=excluded.plan_tomorrow,calls=excluded.calls,meetings=excluded.meetings,new_leads=excluded.new_leads,follow_ups_done=excluded.follow_ups_done,won_deals=excluded.won_deals,collected=excluded.collected,status='submitted',reviewed_at=NULL,reviewed_by=NULL,updated_at=now()
 WHERE crm_daily_reports.status<>'reviewed' RETURNING id INTO r;
 IF r IS NULL THEN RAISE EXCEPTION 'Reviewed report is locked'; END IF; RETURN r;
END $function$$riloyd_fn_123$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_submit_daily_report(_date date, _summary text, _blockers text, _plan text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_submit_daily_report: %', SQLERRM; END;
END $riloyd_do_123$;
DO $riloyd_do_124$ DECLARE d text := $riloyd_fn_124$CREATE OR REPLACE FUNCTION public.crm_target_transfer(_month date, _to uuid[], _amounts numeric[], _note text DEFAULT ''::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); my_role text := public.crm_sales_role(auth.uid()); nxt text; m date := date_trunc('month', _month)::date;
  total numeric := 0; i integer; mine crm_targets; rec crm_targets; cnt integer := coalesce(array_length(_to, 1), 0);
BEGIN
  IF me IS NULL OR my_role IS NULL THEN RAISE EXCEPTION 'Only sales staff can transfer a target.'; END IF;
  nxt := public.crm_next_role(my_role);
  IF nxt IS NULL THEN RAISE EXCEPTION 'A % has no junior level to transfer to.', my_role; END IF;
  IF cnt = 0 OR cnt <> coalesce(array_length(_amounts, 1), 0) THEN RAISE EXCEPTION 'Pick at least one junior and an amount for each.'; END IF;
  IF m < date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata')::date)::date THEN RAISE EXCEPTION 'Past months cannot be changed.'; END IF;
  FOR i IN 1..cnt LOOP
    IF _amounts[i] IS NULL OR _amounts[i] <= 0 THEN RAISE EXCEPTION 'Every amount must be more than zero.'; END IF;
    IF _to[i] = me OR NOT EXISTS (SELECT 1 FROM public.crm_memberships x WHERE x.user_id = _to[i] AND x.manager_id = me AND x.active AND x.role = nxt) THEN
      RAISE EXCEPTION 'You can transfer only to your own direct % juniors.', nxt; END IF;
    total := total + _amounts[i];
  END LOOP;
  PERFORM pg_advisory_xact_lock(hashtextextended(me::text || m::text, 0));
  INSERT INTO public.crm_targets(owner_id, month, revenue_target) VALUES (me, m, public.crm_company_target(me)) ON CONFLICT (owner_id, month) DO NOTHING;
  SELECT * INTO mine FROM public.crm_targets WHERE owner_id = me AND month = m FOR UPDATE;
  IF total > mine.revenue_target THEN RAISE EXCEPTION 'You can transfer at most your remaining target (₹%).', mine.revenue_target; END IF;
  UPDATE public.crm_targets SET revenue_target = revenue_target - total WHERE id = mine.id;
  INSERT INTO public.target_revisions(action, changed_by, changed_by_name, changed_by_role, month, new_calls, new_revenue, new_wins, old_calls, old_revenue, old_wins, owner_id, reason)
  VALUES ('transfer_out', me, public.person_name(me), my_role, m, mine.calls_target, mine.revenue_target - total, mine.wins_target, mine.calls_target, mine.revenue_target, mine.wins_target, me, 'Transferred to juniors' || CASE WHEN length(trim(coalesce(_note,''))) > 0 THEN ': ' || left(_note, 300) ELSE '' END);
  FOR i IN 1..cnt LOOP
    INSERT INTO public.crm_targets(owner_id, month, revenue_target) VALUES (_to[i], m, public.crm_company_target(_to[i])) ON CONFLICT (owner_id, month) DO NOTHING;
    SELECT * INTO rec FROM public.crm_targets WHERE owner_id = _to[i] AND month = m FOR UPDATE;
    UPDATE public.crm_targets SET revenue_target = revenue_target + _amounts[i] WHERE id = rec.id;
    INSERT INTO public.crm_target_transfers(month, from_user, to_user, amount, note) VALUES (m, me, _to[i], _amounts[i], left(coalesce(_note, ''), 300));
    INSERT INTO public.target_revisions(action, changed_by, changed_by_name, changed_by_role, month, new_calls, new_revenue, new_wins, old_calls, old_revenue, old_wins, owner_id, reason)
    VALUES ('transfer_in', me, public.person_name(me), my_role, m, rec.calls_target, rec.revenue_target + _amounts[i], rec.wins_target, rec.calls_target, rec.revenue_target, rec.wins_target, _to[i], 'Target received from ' || public.person_name(me));
  END LOOP;
  RETURN cnt;
END $function$$riloyd_fn_124$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_target_transfer(_month date, _to uuid[], _amounts numeric[], _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_target_transfer: %', SQLERRM; END;
END $riloyd_do_124$;
DO $riloyd_do_125$ DECLARE d text := $riloyd_fn_125$CREATE OR REPLACE FUNCTION public.crm_target_transfer_edit(_id uuid, _amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t crm_target_transfers; delta numeric; s crm_targets; r crm_targets;
BEGIN
  SELECT * INTO t FROM public.crm_target_transfers WHERE id = _id FOR UPDATE;
  IF t.id IS NULL OR t.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'Transfer not found.'; END IF;
  IF auth.uid() IS NULL OR (t.from_user <> auth.uid() AND NOT public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Only the senior who gave this target can change it.'; END IF;
  IF _amount IS NULL OR _amount < 0 THEN RAISE EXCEPTION 'Enter zero or more.'; END IF;
  IF t.month < date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata')::date)::date THEN RAISE EXCEPTION 'Past months cannot be changed.'; END IF;
  delta := _amount - t.amount;
  PERFORM pg_advisory_xact_lock(hashtextextended(t.from_user::text || t.month::text, 0));
  SELECT * INTO s FROM public.crm_targets WHERE owner_id = t.from_user AND month = t.month FOR UPDATE;
  SELECT * INTO r FROM public.crm_targets WHERE owner_id = t.to_user AND month = t.month FOR UPDATE;
  IF delta > coalesce(s.revenue_target, 0) THEN RAISE EXCEPTION 'You can add at most your remaining target (₹%).', coalesce(s.revenue_target, 0); END IF;
  IF coalesce(r.revenue_target, 0) + delta < 0 THEN RAISE EXCEPTION 'The junior has already passed part of this target on; their target cannot go below zero.'; END IF;
  UPDATE public.crm_targets SET revenue_target = revenue_target - delta WHERE id = s.id;
  UPDATE public.crm_targets SET revenue_target = revenue_target + delta WHERE id = r.id;
  UPDATE public.crm_target_transfers SET amount = _amount, updated_at = now(), cancelled_at = CASE WHEN _amount = 0 THEN now() END WHERE id = t.id;
  INSERT INTO public.target_revisions(action, changed_by, changed_by_name, changed_by_role, month, new_calls, new_revenue, new_wins, old_calls, old_revenue, old_wins, owner_id, reason)
  VALUES ('transfer_edit', auth.uid(), public.person_name(auth.uid()), coalesce(public.crm_role(), ''), t.month, r.calls_target, r.revenue_target + delta, r.wins_target, r.calls_target, r.revenue_target, r.wins_target, t.to_user,
          CASE WHEN _amount = 0 THEN 'Transferred target taken back' ELSE 'Transferred target changed' END);
END $function$$riloyd_fn_125$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_target_transfer_edit(_id uuid, _amount numeric)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_target_transfer_edit: %', SQLERRM; END;
END $riloyd_do_125$;
DO $riloyd_do_126$ DECLARE d text := $riloyd_fn_126$CREATE OR REPLACE FUNCTION public.crm_team_attendance(_month date DEFAULT NULL::date)
 RETURNS TABLE(user_id uuid, day date, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH m AS (SELECT date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date AS m0),
  people AS (
    SELECT mm.user_id FROM public.crm_memberships mm
    WHERE auth.uid() IS NOT NULL AND mm.active AND mm.role IN ('SSM','SM','ASM','BDM','BDE','JBDE')
      AND (public.has_role(auth.uid(), 'admin') OR public.hr_staff() OR mm.user_id = auth.uid() OR mm.user_id = ANY(public.crm_downline(auth.uid())))),
  days AS (SELECT g.d::date AS day FROM m, generate_series(m.m0, least((m.m0 + interval '1 month')::date - 1, (now() AT TIME ZONE 'Asia/Kolkata')::date), interval '1 day') g(d))
  SELECT p.user_id, d.day, public.crm_collection_day_status(p.user_id, d.day) FROM people p CROSS JOIN days d
$function$$riloyd_fn_126$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_team_attendance(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_team_attendance: %', SQLERRM; END;
END $riloyd_do_126$;
DO $riloyd_do_127$ DECLARE d text := $riloyd_fn_127$CREATE OR REPLACE FUNCTION public.crm_team_ids(_user uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.crm_sales_role(_user) IS NOT NULL THEN array_prepend(_user, public.crm_downline(_user)) ELSE ARRAY[_user] END
$function$$riloyd_fn_127$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_team_ids(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_team_ids: %', SQLERRM; END;
END $riloyd_do_127$;
DO $riloyd_do_128$ DECLARE d text := $riloyd_fn_128$CREATE OR REPLACE FUNCTION public.crm_team_volunteers()
 RETURNS TABLE(id uuid, volunteer_code text, full_name text, mobile text, district text, state text, status text, kyc_status text, employee_id uuid, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text := public.crm_role();
BEGIN
 IF auth.uid() IS NULL OR who IS NULL THEN RAISE EXCEPTION 'CRM access required' USING ERRCODE = '42501'; END IF;
 RETURN QUERY SELECT v.id, v.volunteer_code, v.full_name, v.mobile, v.district, v.state, v.status, v.kyc_status, v.employee_id, v.created_at
   FROM public.volunteers v
  WHERE who = 'admin' OR v.employee_id = auth.uid() OR (who <> 'support' AND auth.uid() = ANY(public.crm_upline(v.employee_id)))
  ORDER BY v.created_at DESC LIMIT 5000;
END $function$$riloyd_fn_128$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_team_volunteers()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_team_volunteers: %', SQLERRM; END;
END $riloyd_do_128$;
DO $riloyd_do_129$ DECLARE d text := $riloyd_fn_129$CREATE OR REPLACE FUNCTION public.crm_unassigned_leads_for_claim()
 RETURNS TABLE(id uuid, title text, source text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF public.crm_role() IS NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Not allowed'; END IF;
 RETURN QUERY SELECT l.id,l.title,l.source,l.created_at FROM public.crm_leads l
  WHERE l.owner_id IS NULL AND NOT l.support_intake_pending AND l.website_lead_at IS NULL AND l.created_at >= now() - interval '7 days'
  ORDER BY l.created_at DESC LIMIT 500;
END $function$$riloyd_fn_129$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_unassigned_leads_for_claim()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_unassigned_leads_for_claim: %', SQLERRM; END;
END $riloyd_do_129$;
DO $riloyd_do_130$ DECLARE d text := $riloyd_fn_130$CREATE OR REPLACE FUNCTION public.crm_unassigned_verified_payments()
 RETURNS TABLE(source text, record_id uuid, lead_id uuid, lead_title text, payer text, reference text, amount numeric, paid_on date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH pay AS (
    SELECT 'education'::text AS source, e.id AS record_id, e.id AS link_id, coalesce(e.student_name, '') AS payer, coalesce(e.payment_reference, '') AS reference,
           coalesce(e.registration_fee, 0)::numeric AS amount, ((coalesce(e.payment_reference_at, e.created_at)) AT TIME ZONE 'Asia/Kolkata')::date AS paid_on
    FROM public.education_support_registrations e WHERE e.payment_status = 'paid'
    UNION ALL
    SELECT 'programme'::text, p.id, p.application_id, coalesce(p.payer_name, ''), coalesce(p.provider_reference, ''),
           round(p.amount_paise / 100.0, 2), ((coalesce(p.paid_at, p.created_at)) AT TIME ZONE 'Asia/Kolkata')::date
    FROM public.programme_payments p WHERE p.status = 'paid'
  )
  SELECT pay.source, pay.record_id, l.id, coalesce(l.title, ''), pay.payer, pay.reference, pay.amount, pay.paid_on
  FROM pay
  LEFT JOIN LATERAL (
    SELECT ld.id, ld.title FROM public.crm_leads ld
    WHERE pay.link_id IS NOT NULL AND ld.source_id = pay.link_id
      AND ((pay.source = 'education' AND ld.source = 'education') OR (pay.source = 'programme' AND ld.source <> 'education'))
    ORDER BY ld.created_at LIMIT 1
  ) l ON true
  WHERE pay.amount > 0
    AND NOT EXISTS (SELECT 1 FROM public.crm_collections c WHERE c.form_source = pay.source AND c.form_record_id = pay.record_id)
    AND NOT EXISTS (SELECT 1 FROM public.volunteer_commissions vc WHERE vc.status <> 'reversed' AND vc.source_id = pay.link_id)
    AND NOT EXISTS (SELECT 1 FROM public.crm_leads ld WHERE pay.link_id IS NOT NULL AND ld.source_id = pay.link_id AND ld.owner_id IS NOT NULL
                    AND ((pay.source = 'education' AND ld.source = 'education') OR (pay.source = 'programme' AND ld.source <> 'education')))
$function$$riloyd_fn_130$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_unassigned_verified_payments()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_unassigned_verified_payments: %', SQLERRM; END;
END $riloyd_do_130$;
DO $riloyd_do_131$ DECLARE d text := $riloyd_fn_131$CREATE OR REPLACE FUNCTION public.crm_upline(_user uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH RECURSIVE u(uid, depth) AS (
    SELECT m.manager_id, 1 FROM public.crm_memberships m WHERE m.user_id = _user AND m.manager_id IS NOT NULL
    UNION ALL
    SELECT m.manager_id, u.depth + 1 FROM public.crm_memberships m JOIN u ON m.user_id = u.uid
    WHERE m.manager_id IS NOT NULL AND u.depth < 10
  ) SELECT coalesce(array_agg(uid), '{}'::uuid[]) FROM u WHERE uid IS DISTINCT FROM _user
$function$$riloyd_fn_131$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_upline(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_upline: %', SQLERRM; END;
END $riloyd_do_131$;
DO $riloyd_do_132$ DECLARE d text := $riloyd_fn_132$CREATE OR REPLACE FUNCTION public.crm_verify_collection(_id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_collections; v_status text; is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Accounts or Finance access required'; END IF;
 SELECT * INTO c FROM public.crm_collections WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'unverified' THEN RAISE EXCEPTION 'Collection must be unverified'; END IF;
 IF auth.uid() IN (c.owner_id,c.recorded_by) AND NOT is_admin THEN RAISE EXCEPTION 'A different person must verify'; END IF;
 IF _approve IS NULL OR (NOT _approve AND nullif(trim(_note),'') IS NULL AND NOT is_admin) THEN RAISE EXCEPTION 'Decision and rejection reason required'; END IF;
 v_status:=CASE WHEN _approve THEN 'verified' ELSE 'rejected' END;
 UPDATE public.crm_collections SET status=v_status,verified_by=auth.uid(),verified_at=now(),verify_note=coalesce(_note,'') WHERE id=_id;
 RETURN v_status;
END $function$$riloyd_fn_132$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_verify_collection(_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_verify_collection: %', SQLERRM; END;
END $riloyd_do_132$;
DO $riloyd_do_133$ DECLARE d text := $riloyd_fn_133$CREATE OR REPLACE FUNCTION public.crm_verify_member(_user_id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
END $function$$riloyd_fn_133$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_verify_member(_user_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_verify_member: %', SQLERRM; END;
END $riloyd_do_133$;
DO $riloyd_do_134$ DECLARE d text := $riloyd_fn_134$CREATE OR REPLACE FUNCTION public.crm_volunteer_revenue(_since date)
 RETURNS TABLE(employee_id uuid, day date, revenue numeric, forms bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE all_rows boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  all_rows := public.has_role(auth.uid(), 'admin') OR public.fin_access() OR public.hr_or_finance();
  IF NOT all_rows AND public.crm_sales_role(auth.uid()) IS NULL THEN RAISE EXCEPTION 'Sales access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT v.employee_id, (coalesce(c.credited_at, c.created_at) AT TIME ZONE 'Asia/Kolkata')::date, sum(c.fee_amount)::numeric, count(*)
    FROM public.volunteer_commissions c JOIN public.volunteers v ON v.id = c.volunteer_id
    WHERE c.status = 'credited' AND c.form_key <> 'fixed_incentive'
      AND (coalesce(c.credited_at, c.created_at) AT TIME ZONE 'Asia/Kolkata')::date >= coalesce(_since, date '2000-01-01')
      AND (all_rows OR v.employee_id = ANY(public.crm_team_ids(auth.uid())))
    GROUP BY 1, 2;
END $function$$riloyd_fn_134$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_volunteer_revenue(_since date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_volunteer_revenue: %', SQLERRM; END;
END $riloyd_do_134$;
DO $riloyd_do_135$ DECLARE d text := $riloyd_fn_135$CREATE OR REPLACE FUNCTION public.crm_zero_collection_nudge()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t timestamp := now() AT TIME ZONE 'Asia/Kolkata'; d date := (now() AT TIME ZONE 'Asia/Kolkata')::date; s public.crm_pay_settings; n integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.crm_pay_settings WHERE id;
  IF NOT FOUND OR NOT s.collection_attendance THEN RETURN 0; END IF;
  IF t::time < s.work_start OR t::time >= s.zero_cutoff OR extract(isodow FROM d) = 7 THEN RETURN 0; END IF;
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT m.user_id, 'alert', 'Remove your zero before ' || to_char(s.zero_cutoff, 'FMHH12:MI AM') || '!',
         'Remove your zero before ' || to_char(s.zero_cutoff, 'FMHH12:MI AM') || '! Start today''s collection to mark your daily attendance and protect your daily wage.', '/crm'
  FROM public.crm_memberships m
  WHERE m.active AND m.role IN ('BDE', 'BDM')
    AND NOT EXISTS (SELECT 1 FROM public.crm_collections c WHERE c.owner_id = ANY(public.crm_team_ids(m.user_id)) AND c.collected_on = d AND c.status <> 'rejected')
    AND NOT EXISTS (SELECT 1 FROM public.attendance_records a WHERE a.user_id = m.user_id AND a.day = d AND a.status IN ('leave', 'holiday'))
    AND NOT EXISTS (SELECT 1 FROM public.notifications x WHERE x.user_id = m.user_id AND x.title LIKE 'Remove your zero%'
                    AND x.created_at > now() - make_interval(mins => s.nudge_every_minutes - 1));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$$riloyd_fn_135$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.crm_zero_collection_nudge()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function crm_zero_collection_nudge: %', SQLERRM; END;
END $riloyd_do_135$;
DO $riloyd_do_136$ DECLARE d text := $riloyd_fn_136$CREATE OR REPLACE FUNCTION public.customer_form_autofill(_email text, _mobile text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text:=lower(trim(_email)); v_mobile text:=regexp_replace(_mobile,'[^0-9]','','g'); v_customer text; v_profile jsonb;
BEGIN
  IF length(v_mobile)=12 AND left(v_mobile,2)='91' THEN v_mobile:=right(v_mobile,10); END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR v_mobile !~ '^[6-9][0-9]{9}$' THEN RETURN NULL; END IF;
  v_customer:=encode(digest(v_email||'|'||v_mobile,'sha256'),'hex');
  SELECT safe_profile INTO v_profile FROM public.customer_form_entries WHERE customer_hash=v_customer AND status='completed' ORDER BY completed_at DESC LIMIT 1;
  RETURN v_profile;
END;
$function$$riloyd_fn_136$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.customer_form_autofill(_email text, _mobile text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function customer_form_autofill: %', SQLERRM; END;
END $riloyd_do_136$;
DO $riloyd_do_137$ DECLARE d text := $riloyd_fn_137$CREATE OR REPLACE FUNCTION public.customer_form_complete(_entry uuid, _source_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN UPDATE public.customer_form_entries SET status='completed',source_id=_source_id,completed_at=now() WHERE id=_entry AND status='reserved'; IF NOT FOUND THEN RAISE EXCEPTION 'Form identity reservation not found'; END IF; END;
$function$$riloyd_fn_137$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.customer_form_complete(_entry uuid, _source_id text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function customer_form_complete: %', SQLERRM; END;
END $riloyd_do_137$;
DO $riloyd_do_138$ DECLARE d text := $riloyd_fn_138$CREATE OR REPLACE FUNCTION public.customer_form_release(_entry uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN DELETE FROM public.customer_form_entries WHERE id=_entry AND status='reserved'; END;
$function$$riloyd_fn_138$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.customer_form_release(_entry uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function customer_form_release: %', SQLERRM; END;
END $riloyd_do_138$;
DO $riloyd_do_139$ DECLARE d text := $riloyd_fn_139$CREATE OR REPLACE FUNCTION public.customer_form_reserve(_form_key text, _name text, _email text, _mobile text, _for_someone_else boolean, _aadhaar text, _safe_profile jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text:=lower(trim(_email)); v_mobile text:=regexp_replace(_mobile,'[^0-9]','','g');
  v_name text:=lower(trim(regexp_replace(_name,'\s+',' ','g'))); v_customer text; v_mobile_hash text; v_aadhaar text;
  v_existing public.customer_form_entries%ROWTYPE; v_count integer; v_id uuid;
BEGIN
  IF _form_key !~ '^[a-z0-9_:-]{2,80}$' OR length(v_name)<2 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please check the applicant name, email and form.'; END IF;
  IF length(v_mobile)=12 AND left(v_mobile,2)='91' THEN v_mobile:=right(v_mobile,10); END IF;
  IF v_mobile !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid 10-digit Indian mobile number.'; END IF;
  v_customer:=encode(digest(v_email||'|'||v_mobile,'sha256'),'hex'); v_mobile_hash:=encode(digest(v_mobile,'sha256'),'hex');
  PERFORM pg_advisory_xact_lock(hashtext(_form_key||'|'||v_mobile_hash));
  DELETE FROM public.customer_form_entries WHERE status='reserved' AND created_at<now()-interval '15 minutes';
  SELECT * INTO v_existing FROM public.customer_form_entries WHERE form_key = _form_key AND customer_hash=v_customer;
  IF v_existing.id IS NOT NULL THEN RAISE EXCEPTION 'This customer has already submitted this form. Please use Track Application or contact Support.'; END IF;
  SELECT count(*) INTO v_count FROM public.customer_form_entries WHERE form_key = _form_key AND mobile_hash=v_mobile_hash;
  IF v_count>=3 THEN RAISE EXCEPTION 'This mobile number has already been used for three applicants on this form. Contact Support for help.'; END IF;
  IF v_count>0 THEN
    IF NOT COALESCE(_for_someone_else,false) THEN RAISE EXCEPTION 'This mobile was used for another applicant. Confirm that you are submitting for someone else.'; END IF;
    IF _aadhaar IS NULL OR _aadhaar !~ '^[2-9][0-9]{11}$' THEN RAISE EXCEPTION 'For another applicant on the same mobile, enter the new applicant''s 12-digit Aadhaar number.'; END IF;
    IF EXISTS(SELECT 1 FROM public.customer_form_entries WHERE form_key = _form_key AND mobile_hash=v_mobile_hash AND name_normalized=v_name) THEN RAISE EXCEPTION 'A different applicant name is required when this mobile is used again.'; END IF;
    v_aadhaar:=encode(digest(_aadhaar,'sha256'),'hex');
    IF EXISTS(SELECT 1 FROM public.customer_form_entries WHERE form_key = _form_key AND aadhaar_hash=v_aadhaar) THEN RAISE EXCEPTION 'This Aadhaar identity has already been used on this form.'; END IF;
  END IF;
  INSERT INTO public.customer_form_entries(form_key,customer_hash,mobile_hash,name_normalized,aadhaar_hash,safe_profile)
  VALUES(_form_key,v_customer,v_mobile_hash,v_name,v_aadhaar,jsonb_strip_nulls(jsonb_build_object('fullName',NULLIF(trim(_name),''),'city',NULLIF(trim(_safe_profile->>'city'),''),'organization',NULLIF(trim(_safe_profile->>'organization'),'')))) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$$riloyd_fn_139$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.customer_form_reserve(_form_key text, _name text, _email text, _mobile text, _for_someone_else boolean, _aadhaar text, _safe_profile jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function customer_form_reserve: %', SQLERRM; END;
END $riloyd_do_139$;
DO $riloyd_do_140$ DECLARE d text := $riloyd_fn_140$CREATE OR REPLACE FUNCTION public.daily_work_reports_build(_edition text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  d date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  lo timestamptz; hi timestamptz; r record; n integer := 0;
  leads bigint; calls bigint; tasks bigint; collections bigint; verified numeric;
  metrics jsonb; missing text[];
BEGIN
  -- EXECUTE is service_role only (see grants below). No caller-supplied user id.
  IF _edition IS NULL OR _edition NOT IN ('evening','night') THEN
    RAISE EXCEPTION 'edition must be evening or night' USING ERRCODE='22023';
  END IF;
  lo := d::timestamp AT TIME ZONE 'Asia/Kolkata';
  hi := CASE WHEN _edition='evening' THEN (d + time '19:00') AT TIME ZONE 'Asia/Kolkata'
    ELSE (d + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' END;
  -- Half-open intervals include the entire last second of the night edition.
  FOR r IN SELECT * FROM public.dashboard_time_log WHERE day=d LOOP
    leads:=0; calls:=0; tasks:=0; collections:=0; verified:=0; missing:='{}';
    IF to_regclass('public.crm_leads') IS NOT NULL THEN
      SELECT count(*) INTO leads FROM public.crm_leads l
      WHERE l.created_at>=lo AND l.created_at<hi AND l.owner_id=r.user_id;
      -- crm_leads has no created_by. If an installation logs creation activities,
      -- count those too, once per lead, rather than counting arbitrary edits.
      IF to_regclass('public.crm_activities') IS NOT NULL THEN
        SELECT count(DISTINCT id) INTO leads FROM (
          SELECT l.id FROM public.crm_leads l WHERE l.created_at>=lo AND l.created_at<hi AND l.owner_id=r.user_id
          UNION
          SELECT a.lead_id FROM public.crm_activities a
          WHERE a.actor_id=r.user_id AND a.kind IN ('lead_created','lead_create')
            AND a.created_at>=lo AND a.created_at<hi AND a.lead_id IS NOT NULL
        ) created;
      END IF;
    ELSE missing:=array_append(missing,'crm_leads'); END IF;
    IF to_regclass('public.crm_activities') IS NOT NULL THEN
      SELECT count(*) INTO calls FROM public.crm_activities
      WHERE actor_id=r.user_id AND kind='call' AND created_at>=lo AND created_at<hi;
    ELSE missing:=array_append(missing,'crm_activities'); END IF;
    IF to_regclass('public.crm_tasks') IS NOT NULL THEN
      -- Current schema uses completed_at, not updated_at; future installations
      -- with updated_at use it preferentially to match "done, updated today".
      SELECT count(*) INTO tasks FROM public.crm_tasks t
      WHERE t.owner_id=r.user_id AND t.status='done'
        AND coalesce((to_jsonb(t)->>'updated_at')::timestamptz,t.completed_at)>=lo
        AND coalesce((to_jsonb(t)->>'updated_at')::timestamptz,t.completed_at)<hi;
    ELSE missing:=array_append(missing,'crm_tasks'); END IF;
    IF to_regclass('public.crm_collections') IS NOT NULL THEN
      SELECT count(*), coalesce(sum(amount) FILTER (WHERE status='verified' AND verified_at<hi),0)
      INTO collections,verified FROM public.crm_collections
      WHERE owner_id=r.user_id AND created_at>=lo AND created_at<hi;
    ELSE missing:=array_append(missing,'crm_collections'); END IF;
    metrics := jsonb_build_object(
      'open_minutes',floor((CASE WHEN _edition='evening' THEN r.evening_open_seconds ELSE r.open_seconds END)::numeric/60),
      'active_minutes',floor((CASE WHEN _edition='evening' THEN r.evening_active_seconds ELSE r.active_seconds END)::numeric/60),
      'leads_created',leads,'calls_logged',calls,'tasks_done',tasks,
      'collections_recorded',collections,'verified_amount',verified,
      'timezone','Asia/Kolkata','period_start',lo,'period_end_exclusive',hi,
      'generated_at',now(),'missing_sources',to_jsonb(missing),
      'time_note','Visible-tab estimate, not attendance or productivity; simultaneous tabs may overlap');
    INSERT INTO public.daily_work_reports(user_id,day,edition,summary)
    VALUES(r.user_id,d,_edition,metrics)
    ON CONFLICT(user_id,day,edition) DO UPDATE SET summary=excluded.summary, whatsapp_sent_at=NULL, whatsapp_error=NULL;
    n:=n+1;
    -- WhatsApp: the job route sends each new report to the employee's verified number (staff_whatsapp_verifications).
  END LOOP;
  RETURN n;
END $function$$riloyd_fn_140$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.daily_work_reports_build(_edition text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function daily_work_reports_build: %', SQLERRM; END;
END $riloyd_do_140$;
DO $riloyd_do_141$ DECLARE d text := $riloyd_fn_141$CREATE OR REPLACE FUNCTION public.dashboard_time_ping(_dashboard text, _open_seconds integer, _active_seconds integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  u uuid := auth.uid(); stamp timestamptz := clock_timestamp();
  d date := (stamp AT TIME ZONE 'Asia/Kolkata')::date;
  o integer := least(120, greatest(0, coalesce(_open_seconds, 0)));
  a integer; eo integer; ea integer; start_day timestamptz; cutoff timestamptz;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF _dashboard IS NULL OR _dashboard NOT IN ('admin','crm','staff','my-volunteers','hr','support','finance','research','ventures','manpower','marketing','work') THEN
    RAISE EXCEPTION 'Unknown staff dashboard' USING ERRCODE='22023';
  END IF;
  start_day := d::timestamp AT TIME ZONE 'Asia/Kolkata';
  -- Do not credit yesterday's tail to today after an IST midnight flush.
  o := least(o, greatest(0, floor(extract(epoch FROM stamp - start_day))::integer));
  a := least(o, greatest(0, coalesce(_active_seconds, 0)));
  IF o = 0 THEN RETURN; END IF;
  cutoff := (d + time '19:00') AT TIME ZONE 'Asia/Kolkata';
  eo := greatest(0, least(o, floor(extract(epoch FROM cutoff - stamp))::integer + o));
  ea := floor(a::numeric * eo / o)::integer;
  INSERT INTO public.dashboard_time_log AS t (user_id,day,open_seconds,active_seconds,first_seen,last_seen,dashboards,evening_open_seconds,evening_active_seconds)
  VALUES (u,d,o,a,stamp - make_interval(secs => o),stamp,ARRAY[_dashboard],eo,ea)
  ON CONFLICT (user_id,day) DO UPDATE SET
    open_seconds=t.open_seconds+o, active_seconds=t.active_seconds+a,
    last_seen=greatest(t.last_seen,stamp),
    dashboards=ARRAY(SELECT DISTINCT x FROM unnest(t.dashboards || ARRAY[_dashboard]) x ORDER BY x),
    evening_open_seconds=t.evening_open_seconds+eo,
    evening_active_seconds=t.evening_active_seconds+ea;
END $function$$riloyd_fn_141$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.dashboard_time_ping(_dashboard text, _open_seconds integer, _active_seconds integer)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function dashboard_time_ping: %', SQLERRM; END;
END $riloyd_do_141$;
DO $riloyd_do_142$ DECLARE d text := $riloyd_fn_142$CREATE OR REPLACE FUNCTION public.department_requests(_dept text, _status text DEFAULT NULL::text)
 RETURNS SETOF requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF; IF NOT public._work_department(_dept) OR (_dept='all' AND NOT public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Department access required'; END IF; RETURN QUERY SELECT r.* FROM requests r WHERE (_dept='all' OR _dept=ANY(r.steps)) AND (_status IS NULL OR _status='' OR r.status=_status) ORDER BY r.created_at DESC LIMIT 1000; END;
$function$$riloyd_fn_142$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.department_requests(_dept text, _status text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function department_requests: %', SQLERRM; END;
END $riloyd_do_142$;
DO $riloyd_do_143$ DECLARE d text := $riloyd_fn_143$CREATE OR REPLACE FUNCTION public.department_staff_senior_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.senior AND NEW.level <> 'manager' THEN NEW.senior := false; END IF;
  RETURN NEW;
END $function$$riloyd_fn_143$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.department_staff_senior_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function department_staff_senior_guard: %', SQLERRM; END;
END $riloyd_do_143$;
DO $riloyd_do_144$ DECLARE d text := $riloyd_fn_144$CREATE OR REPLACE FUNCTION public.drive_copy_status(_bucket text, _paths text[])
 RETURNS TABLE(object_path text, status text, drive_link text, last_error text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT o.name, coalesce(u.status,'waiting'),
    CASE WHEN public.has_role(auth.uid(),'admin') THEN u.drive_link END,
    CASE WHEN coalesce(u.status,'') IN ('failed','too_large') THEN u.last_error ELSE '' END
  FROM storage.objects o
  LEFT JOIN public.uploaded_files u ON u.bucket=o.bucket_id AND u.object_path=o.name
  WHERE auth.uid() IS NOT NULL AND o.bucket_id=_bucket AND o.name = ANY(_paths)
    AND (o.owner_id = auth.uid()::text OR public.has_role(auth.uid(),'admin'))
  LIMIT 500
$function$$riloyd_fn_144$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.drive_copy_status(_bucket text, _paths text[])'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function drive_copy_status: %', SQLERRM; END;
END $riloyd_do_144$;
DO $riloyd_do_145$ DECLARE d text := $riloyd_fn_145$CREATE OR REPLACE FUNCTION public.education_payment_ref_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') AND (
       (coalesce(OLD.payment_reference, '') <> '' AND NEW.payment_reference IS DISTINCT FROM OLD.payment_reference)
    OR (coalesce(OLD.payment_bank_reference, '') <> '' AND NEW.payment_bank_reference IS DISTINCT FROM OLD.payment_bank_reference)) THEN
    RAISE EXCEPTION 'Payment ID / UTR is locked; only Admin can change it';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_145$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.education_payment_ref_lock()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function education_payment_ref_lock: %', SQLERRM; END;
END $riloyd_do_145$;
DO $riloyd_do_146$ DECLARE d text := $riloyd_fn_146$CREATE OR REPLACE FUNCTION public.education_payment_rejected_lost()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l uuid;
BEGIN
  IF NEW.payment_status = 'failed' AND OLD.payment_status IS DISTINCT FROM 'failed' THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source = 'education' AND source_id = NEW.id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_146$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.education_payment_rejected_lost()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function education_payment_rejected_lost: %', SQLERRM; END;
END $riloyd_do_146$;
DO $riloyd_do_147$ DECLARE d text := $riloyd_fn_147$CREATE OR REPLACE FUNCTION public.email_mark_manual(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _lead uuid;
BEGIN
  SELECT lead_id INTO _lead FROM public.email_outbox WHERE id = _id;
  IF _lead IS NULL OR NOT public.whatsapp_can_see_lead(_lead) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.email_outbox SET status = 'manual', sent_by = auth.uid(), updated_at = now(),
    status_times = status_times || jsonb_build_object('manual', now())
  WHERE id = _id AND status IN ('pending','failed');
END $function$$riloyd_fn_147$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.email_mark_manual(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function email_mark_manual: %', SQLERRM; END;
END $riloyd_do_147$;
DO $riloyd_do_148$ DECLARE d text := $riloyd_fn_148$CREATE OR REPLACE FUNCTION public.email_queue_welcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c record; _ref text := '';
BEGIN
  BEGIN
    IF NEW.source NOT IN ('enquiry','registration','education','foundation','young_innovators','programme','meta_ads') THEN RETURN NEW; END IF;
    SELECT full_name, email, coalesce(acknowledgement, '') AS ack INTO _c FROM public.crm_customers WHERE id = NEW.customer_id;
    IF NEW.source_id IS NOT NULL THEN
      IF NEW.source = 'enquiry' THEN SELECT ack_number INTO _ref FROM public.contact_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'education' THEN SELECT ack_number INTO _ref FROM public.education_support_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'foundation' THEN SELECT ack_number INTO _ref FROM public.foundation_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'registration' THEN SELECT application_code INTO _ref FROM public.registration_applications WHERE id = NEW.source_id;
      ELSIF NEW.source = 'young_innovators' THEN SELECT application_code INTO _ref FROM public.young_innovators_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'programme' THEN SELECT application_code INTO _ref FROM public.programme_applications WHERE id = NEW.source_id;
      END IF;
    END IF;
    INSERT INTO public.email_outbox (lead_id, customer_id, source, email, full_name, reference, status)
    VALUES (NEW.id, NEW.customer_id, NEW.source, lower(trim(coalesce(_c.email, ''))), coalesce(_c.full_name, ''),
      left(coalesce(nullif(_ref, ''), _c.ack, ''), 60),
      CASE WHEN coalesce(_c.email, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' THEN 'pending' ELSE 'skipped' END)
    ON CONFLICT (lead_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Welcome email not queued for lead %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $function$$riloyd_fn_148$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.email_queue_welcome()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function email_queue_welcome: %', SQLERRM; END;
END $riloyd_do_148$;
DO $riloyd_do_149$ DECLARE d text := $riloyd_fn_149$CREATE OR REPLACE FUNCTION public.employee_code_fill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.employee_code IS NULL OR btrim(NEW.employee_code) = '' OR upper(btrim(NEW.employee_code)) = 'AUTO' THEN
    NEW.employee_code := public.next_employee_code();
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_149$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.employee_code_fill()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function employee_code_fill: %', SQLERRM; END;
END $riloyd_do_149$;
DO $riloyd_do_150$ DECLARE d text := $riloyd_fn_150$CREATE OR REPLACE FUNCTION public.enquiry_claim_triage_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM public.crm_leads WHERE id=NEW.lead_id AND support_intake_pending) THEN RAISE EXCEPTION 'Support must coordinate this enquiry before Sales can claim it'; END IF;
 RETURN NEW;
END $function$$riloyd_fn_150$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.enquiry_claim_triage_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function enquiry_claim_triage_guard: %', SQLERRM; END;
END $riloyd_do_150$;
DO $riloyd_do_151$ DECLARE d text := $riloyd_fn_151$CREATE OR REPLACE FUNCTION public.enquiry_contact_no_referral()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.enquiry_kind='contact' THEN NEW.coordinator_code:=NULL; NEW.coordinator_id:=NULL; END IF;
 RETURN NEW;
END $function$$riloyd_fn_151$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.enquiry_contact_no_referral()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function enquiry_contact_no_referral: %', SQLERRM; END;
END $riloyd_do_151$;
DO $riloyd_do_152$ DECLARE d text := $riloyd_fn_152$CREATE OR REPLACE FUNCTION public.enquiry_create_service_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads; r jsonb:=to_jsonb(NEW); src text; kind text; requirement text; pending boolean;
BEGIN
 IF TG_TABLE_NAME='contact_submissions' THEN
  kind:=coalesce(r->>'enquiry_kind','contact');
  IF kind NOT IN ('contact','service') THEN RETURN NEW; END IF;
  src:='enquiry'; requirement:=coalesce(r->>'message','');
 ELSIF TG_TABLE_NAME='registration_applications' THEN
  IF r->>'category' NOT IN ('mentor','investor','startup','business') THEN RETURN NEW; END IF;
  kind:='registration'; src:='registration'; requirement:=coalesce((r->'details')::text,'');
 ELSE RETURN NEW;
 END IF;
 SELECT * INTO l FROM public.crm_leads WHERE source=src AND source_id=NEW.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Enquiry routing unavailable. Please retry.'; END IF;
 pending:=kind='contact' OR l.owner_id IS NULL;
 UPDATE public.crm_leads SET support_intake_pending=pending WHERE id=l.id;
 INSERT INTO public.customer_tickets(ticket_code,full_name,email,phone,customer_reference,category,subject,description,enquiry_lead_id)
 VALUES('',coalesce(r->>'name',r->>'full_name','Customer'),coalesce(r->>'email',''),coalesce(r->>'phone',''),coalesce(r->>'ack_number',r->>'application_code'), 'service',left(l.title,150),requirement,l.id)
 ON CONFLICT (enquiry_lead_id) WHERE enquiry_lead_id IS NOT NULL DO NOTHING;
 RETURN NEW;
END $function$$riloyd_fn_152$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.enquiry_create_service_ticket()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function enquiry_create_service_ticket: %', SQLERRM; END;
END $riloyd_do_152$;
DO $riloyd_do_153$ DECLARE d text := $riloyd_fn_153$CREATE OR REPLACE FUNCTION public.enquiry_lead_triage_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF OLD.support_intake_pending THEN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND NEW.support_intake_pending THEN RAISE EXCEPTION 'Support must coordinate this enquiry before Sales assignment'; END IF;
  IF NOT NEW.support_intake_pending AND NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Only Support can forward this enquiry'; END IF;
 END IF;
 RETURN NEW;
END $function$$riloyd_fn_153$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.enquiry_lead_triage_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function enquiry_lead_triage_guard: %', SQLERRM; END;
END $riloyd_do_153$;
DO $riloyd_do_154$ DECLARE d text := $riloyd_fn_154$CREATE OR REPLACE FUNCTION public.enquiry_sales_recipient_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.routed_department='sales' AND NEW.forwarded_to IS DISTINCT FROM OLD.forwarded_to THEN
  IF NOT EXISTS(SELECT 1 FROM public.crm_memberships m JOIN auth.users u ON u.id=m.user_id WHERE m.user_id=NEW.forwarded_to AND m.active AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<now())) THEN RAISE EXCEPTION 'Sales recipient must have a verified active account'; END IF;
 END IF;
 RETURN NEW;
END $function$$riloyd_fn_154$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.enquiry_sales_recipient_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function enquiry_sales_recipient_guard: %', SQLERRM; END;
END $riloyd_do_154$;
DO $riloyd_do_155$ DECLARE d text := $riloyd_fn_155$CREATE OR REPLACE FUNCTION public.escalation_enabled()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j jsonb; enabled boolean:=true; BEGIN
IF auth.uid() IS NULL AND coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Authentication required'; END IF;
IF to_regclass('public.global_settings') IS NOT NULL THEN
EXECUTE 'SELECT to_jsonb(g) FROM public.global_settings g WHERE to_jsonb(g)->>''key'' IN (''work_escalations_enabled'',''escalation_enabled'') LIMIT 1' INTO j;
IF j IS NOT NULL THEN enabled:=coalesce((j->>'value')::boolean,true); END IF; END IF;
RETURN enabled; END;
$function$$riloyd_fn_155$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.escalation_enabled()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function escalation_enabled: %', SQLERRM; END;
END $riloyd_do_155$;
DO $riloyd_do_156$ DECLARE d text := $riloyd_fn_156$CREATE OR REPLACE FUNCTION public.fin_access(_scope text DEFAULT 'read'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 IF public.has_role(auth.uid(), 'admin') THEN RETURN true; END IF;
 RETURN EXISTS (SELECT 1 FROM public.department_staff d WHERE d.user_id=auth.uid() AND d.active AND
 CASE _scope WHEN 'accounts' THEN d.department='accounts' WHEN 'finance' THEN d.department='finance'
 WHEN 'manager' THEN d.department IN ('accounts','finance') AND d.level='manager'
 ELSE d.department IN ('accounts','finance') END);
END $function$$riloyd_fn_156$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_access(_scope text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_access: %', SQLERRM; END;
END $riloyd_do_156$;
DO $riloyd_do_157$ DECLARE d text := $riloyd_fn_157$CREATE OR REPLACE FUNCTION public.fin_account_balances()
 RETURNS TABLE(id uuid, name text, kind text, bank_name text, account_last4 text, opening_balance numeric, opening_date date, low_balance_alert numeric, active boolean, balance numeric, unreconciled bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 RETURN QUERY SELECT a.id,a.name,a.kind,a.bank_name,a.account_last4,a.opening_balance,a.opening_date,a.low_balance_alert,a.active,
 a.opening_balance+coalesce((SELECT sum(CASE WHEN t.direction='in' THEN t.amount ELSE -t.amount END) FROM public.fin_transactions t WHERE t.account_id=a.id AND t.status<>'void' AND t.txn_date>=a.opening_date),0),
 (SELECT count(*) FROM public.fin_bank_lines l WHERE l.account_id=a.id AND l.status<>'reconciled') FROM public.fin_accounts a ORDER BY a.name;
END $function$$riloyd_fn_157$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_account_balances()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_account_balances: %', SQLERRM; END;
END $riloyd_do_157$;
DO $riloyd_do_158$ DECLARE d text := $riloyd_fn_158$CREATE OR REPLACE FUNCTION public.fin_bank_line_action(_line uuid, _action text, _txn uuid DEFAULT NULL::uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.fin_bank_lines; t public.fin_transactions; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access('accounts') THEN RAISE EXCEPTION 'Accounts access required'; END IF;
 SELECT * INTO l FROM public.fin_bank_lines WHERE id=_line FOR UPDATE;
 IF NOT FOUND OR l.status='reconciled' THEN RAISE EXCEPTION 'Line not found or locked'; END IF;
 IF _action='match' THEN
  SELECT * INTO t FROM public.fin_transactions WHERE id=_txn FOR UPDATE;
  IF NOT FOUND OR t.status NOT IN ('recorded','verified') OR t.account_id IS DISTINCT FROM l.account_id OR t.amount<>abs(l.amount) OR t.direction<>(CASE WHEN l.amount>0 THEN 'in' ELSE 'out' END) THEN RAISE EXCEPTION 'Entry does not match account, amount or direction'; END IF;
  UPDATE public.fin_bank_lines SET transaction_id=_txn,status='matched',note=coalesce(_note,'') WHERE id=_line;
 ELSIF _action='reconcile' THEN
  IF l.status<>'matched' THEN RAISE EXCEPTION 'Match the line first'; END IF;
  SELECT * INTO t FROM public.fin_transactions WHERE id=l.transaction_id FOR UPDATE;
  IF t.status<>'verified' OR t.account_id IS DISTINCT FROM l.account_id OR t.amount<>abs(l.amount) OR t.direction<>(CASE WHEN l.amount>0 THEN 'in' ELSE 'out' END) THEN RAISE EXCEPTION 'Matched entry must be verified and consistent'; END IF;
  UPDATE public.fin_transactions SET status='reconciled',reconciled_by=auth.uid(),reconciled_at=now() WHERE id=t.id;
  UPDATE public.fin_bank_lines SET status='reconciled',reconciled_by=auth.uid(),reconciled_at=now() WHERE id=_line;
 ELSIF _action='unmatch' THEN
  UPDATE public.fin_bank_lines SET status='unmatched',transaction_id=NULL,note=coalesce(_note,'') WHERE id=_line;
 ELSIF _action='dispute' THEN
  IF nullif(trim(_note),'') IS NULL THEN RAISE EXCEPTION 'Dispute note required'; END IF;
  UPDATE public.fin_bank_lines SET status='disputed',transaction_id=NULL,note=_note WHERE id=_line;
 ELSIF _action IN ('bank_charge','interest','received') THEN
  IF l.transaction_id IS NOT NULL THEN RAISE EXCEPTION 'Unmatch first'; END IF;
  IF (_action='bank_charge' AND l.amount>0) OR (_action IN ('interest','received') AND l.amount<0) THEN RAISE EXCEPTION 'Invalid direction'; END IF;
  v_id:=public.fin_record_transaction(jsonb_build_object('type',_action,'amount',abs(l.amount),'txn_date',l.line_date,'account_id',l.account_id,'utr',l.ref,'description',l.description,'category',CASE WHEN _action='bank_charge' THEN 'Bank charges' WHEN _action='interest' THEN 'Interest' ELSE '' END));
  UPDATE public.fin_bank_lines SET status='matched',transaction_id=v_id,note=coalesce(_note,'') WHERE id=_line;
 ELSE RAISE EXCEPTION 'Unknown bank action'; END IF;
END $function$$riloyd_fn_158$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_bank_line_action(_line uuid, _action text, _txn uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_bank_line_action: %', SQLERRM; END;
END $riloyd_do_158$;
DO $riloyd_do_159$ DECLARE d text := $riloyd_fn_159$CREATE OR REPLACE FUNCTION public.fin_budget_status(_month date DEFAULT CURRENT_DATE)
 RETURNS TABLE(id uuid, month date, department text, category text, amount numeric, spent numeric, percent numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 RETURN QUERY SELECT b.id,b.month,b.department,b.category,b.amount,s.n,round(100*s.n/b.amount,2)
 FROM public.fin_budgets b CROSS JOIN LATERAL (SELECT coalesce(sum(t.amount),0) n FROM public.fin_transactions t WHERE t.status<>'void' AND t.direction='out' AND t.category=b.category AND (b.department='All' OR t.department=b.department) AND date_trunc('month',t.txn_date)::date=b.month) s
 WHERE b.month=date_trunc('month',_month)::date;
END $function$$riloyd_fn_159$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_budget_status(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_budget_status: %', SQLERRM; END;
END $riloyd_do_159$;
DO $riloyd_do_160$ DECLARE d text := $riloyd_fn_160$CREATE OR REPLACE FUNCTION public.fin_dues_list()
 RETURNS TABLE(id uuid, direction text, party_name text, invoice_ref text, amount numeric, due_date date, description text, next_follow_up date, hold_status text, settled numeric, outstanding numeric, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 RETURN QUERY SELECT d.id,d.direction,d.party_name,d.invoice_ref,d.amount,d.due_date,d.description,d.next_follow_up,d.hold_status,s.n,greatest(0,d.amount-s.n),
 CASE WHEN s.n>=d.amount THEN 'paid' WHEN d.hold_status<>'none' THEN d.hold_status WHEN d.due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'overdue' WHEN s.n>0 THEN 'partial' ELSE 'not_due' END
 FROM public.fin_dues d CROSS JOIN LATERAL (SELECT coalesce(sum(t.amount),0) n FROM public.fin_transactions t WHERE t.due_id=d.id AND t.status<>'void' AND t.direction=CASE d.direction WHEN 'receivable' THEN 'in' ELSE 'out' END) s ORDER BY d.due_date;
END $function$$riloyd_fn_160$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_dues_list()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_dues_list: %', SQLERRM; END;
END $riloyd_do_160$;
DO $riloyd_do_161$ DECLARE d text := $riloyd_fn_161$CREATE OR REPLACE FUNCTION public.fin_import_bank_lines(_account uuid, _lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb; v_date date; v_amount numeric; v_id uuid; v_txn uuid; v_candidates uuid[]; n_insert int:=0; n_duplicate int:=0; n_invalid int:=0; n_matched int:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access('accounts') THEN RAISE EXCEPTION 'Accounts access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.fin_accounts WHERE id=_account AND active) THEN RAISE EXCEPTION 'Active account required'; END IF;
 IF jsonb_typeof(_lines)<>'array' OR jsonb_array_length(_lines)>10000 THEN RAISE EXCEPTION 'Expected at most 10000 bank lines'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_account::text,0));
 FOR r IN SELECT value FROM jsonb_array_elements(_lines) LOOP
  BEGIN
   v_date:=(r->>'date')::date; v_amount:=(r->>'amount')::numeric(18,2);
   IF v_date IS NULL OR v_amount IS NULL OR v_amount=0 THEN n_invalid:=n_invalid+1; CONTINUE; END IF;
  EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format OR numeric_value_out_of_range THEN n_invalid:=n_invalid+1; CONTINUE;
  END;
  v_id:=NULL;
  INSERT INTO public.fin_bank_lines(account_id,line_date,description,ref,amount) VALUES(_account,v_date,coalesce(r->>'description',''),coalesce(r->>'ref',''),v_amount) ON CONFLICT(account_id,line_date,description,ref,amount) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN n_duplicate:=n_duplicate+1; CONTINUE; END IF;
  n_insert:=n_insert+1;
  SELECT array_agg(t.id) INTO v_candidates FROM public.fin_transactions t WHERE t.account_id=_account AND t.status IN ('recorded','verified') AND t.amount=abs(v_amount) AND t.direction=CASE WHEN v_amount>0 THEN 'in' ELSE 'out' END
   AND ((nullif(r->>'ref','') IS NOT NULL AND t.utr=r->>'ref') OR abs(t.txn_date-v_date)<=3)
   AND NOT EXISTS(SELECT 1 FROM public.fin_bank_lines b WHERE b.transaction_id=t.id);
  IF cardinality(v_candidates)=1 THEN
   v_txn:=v_candidates[1];
   BEGIN
    PERFORM public.fin_bank_line_action(v_id,'match',v_txn,'Auto-matched (unique candidate)'); n_matched:=n_matched+1;
   EXCEPTION WHEN unique_violation THEN NULL;
   END;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('inserted',n_insert,'duplicates',n_duplicate,'invalid',n_invalid,'matched',n_matched);
END $function$$riloyd_fn_161$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_import_bank_lines(_account uuid, _lines jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_import_bank_lines: %', SQLERRM; END;
END $riloyd_do_161$;
DO $riloyd_do_162$ DECLARE d text := $riloyd_fn_162$CREATE OR REPLACE FUNCTION public.fin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o jsonb; v_month date:=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date; request_stats jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 SELECT jsonb_build_object(
 'bank_balance',coalesce(sum(balance) FILTER(WHERE active AND kind<>'cash'),0),
 'cash_balance',coalesce(sum(balance) FILTER(WHERE active AND kind='cash'),0),
 'accounts',count(*) FILTER(WHERE active),
 'low_balance',count(*) FILTER(WHERE active AND low_balance_alert>0 AND balance<low_balance_alert)) INTO o FROM public.fin_account_balances();
 SELECT o || jsonb_build_object(
 'received_month',coalesce(sum(amount) FILTER(WHERE direction='in' AND txn_date>=v_month),0),
 'paid_month',coalesce(sum(amount) FILTER(WHERE direction='out' AND txn_date>=v_month),0),
 'unverified_entries',count(*) FILTER(WHERE status='recorded'),
 'missing_proof',count(*) FILTER(WHERE direction='out' AND nullif(proof_path,'') IS NULL)) INTO o FROM public.fin_transactions WHERE status<>'void';
 SELECT o || jsonb_build_object(
 'receivables',coalesce(sum(outstanding) FILTER(WHERE direction='receivable'),0),
 'payables',coalesce(sum(outstanding) FILTER(WHERE direction='payable'),0),
 'overdue_receivables',count(*) FILTER(WHERE direction='receivable' AND outstanding>0 AND due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date),
 'overdue_payables',count(*) FILTER(WHERE direction='payable' AND outstanding>0 AND due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date)) INTO o FROM public.fin_dues_list();
 SELECT o || jsonb_build_object('volunteer_pending',count(*),'volunteer_pending_amount',coalesce(sum(amount),0)) INTO o FROM public.volunteer_withdrawals WHERE status IN ('pending','processing');
 o:=o || jsonb_build_object('unreconciled_lines',(SELECT count(*) FROM public.fin_bank_lines WHERE status<>'reconciled'),'budgets_over_75',(SELECT count(*) FROM public.fin_budget_status(v_month) WHERE percent>=75));
 SELECT o || jsonb_build_object('monthly',coalesce(jsonb_agg(jsonb_build_object('month',to_char(m.month,'YYYY-MM'),'income',s.income,'expense',s.expense) ORDER BY m.month),'[]'::jsonb)) INTO o
 FROM generate_series(v_month-interval '11 months',v_month,interval '1 month') m(month)
 CROSS JOIN LATERAL (SELECT coalesce(sum(t.amount) FILTER(WHERE t.direction='in'),0) income,coalesce(sum(t.amount) FILTER(WHERE t.direction='out'),0) expense FROM public.fin_transactions t WHERE t.status<>'void' AND t.txn_date>=m.month::date AND t.txn_date<(m.month+interval '1 month')::date) s;
 SELECT o || jsonb_build_object('categories',coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb)) INTO o FROM (SELECT category,sum(amount) amount FROM public.fin_transactions WHERE status<>'void' AND direction='out' AND txn_date>=v_month AND txn_date<(v_month+interval '1 month')::date GROUP BY category ORDER BY sum(amount) DESC) c;
 IF to_regclass('public.requests') IS NOT NULL THEN
  EXECUTE $q$
   SELECT jsonb_build_object(
    'pending_expenses',count(*) FILTER(WHERE j->>'status'='pending' AND j->>'type' IN ('expense','expense_claim','reimbursement')),
    'pending_expense_amount',coalesce(sum(nullif(j->>'amount','')::numeric) FILTER(WHERE j->>'status'='pending' AND j->>'type' IN ('expense','expense_claim','reimbursement')),0),
    'pending_approvals',count(*) FILTER(WHERE j->>'status'='pending' AND (j->>'kind'='money' OR nullif(j->>'amount','')::numeric>0)),
    'ready_to_pay',count(*) FILTER(WHERE j->>'status'='approved' AND nullif(j->>'amount','')::numeric>0),
    'ready_to_pay_amount',coalesce(sum(nullif(j->>'amount','')::numeric) FILTER(WHERE j->>'status'='approved' AND nullif(j->>'amount','')::numeric>0),0))
   FROM (SELECT to_jsonb(r) j FROM public.requests r) x
  $q$ INTO request_stats;
 ELSE
  request_stats:=jsonb_build_object('pending_expenses',NULL,'pending_expense_amount',NULL,'pending_approvals',NULL,'ready_to_pay',NULL,'ready_to_pay_amount',NULL);
 END IF;
 RETURN o || request_stats;
END $function$$riloyd_fn_162$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_overview()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_overview: %', SQLERRM; END;
END $riloyd_do_162$;
DO $riloyd_do_163$ DECLARE d text := $riloyd_fn_163$CREATE OR REPLACE FUNCTION public.fin_record_transaction(_input jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_type text:=_input->>'type'; v_dir text; v_correct uuid:=nullif(_input->>'corrects_id','')::uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 IF (v_type='adjustment' OR v_correct IS NOT NULL) AND NOT public.fin_access('manager') THEN RAISE EXCEPTION 'Manager required for corrections'; END IF;
 v_dir:=CASE WHEN v_type IN ('received','interest') THEN 'in' WHEN v_type IN ('transfer','adjustment') THEN _input->>'direction' ELSE 'out' END;
 IF nullif(_input->>'account_id','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.fin_accounts WHERE id=(_input->>'account_id')::uuid AND active) THEN RAISE EXCEPTION 'Active account required'; END IF;
 IF nullif(_input->>'due_id','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.fin_dues WHERE id=(_input->>'due_id')::uuid AND direction=CASE v_dir WHEN 'in' THEN 'receivable' ELSE 'payable' END) THEN RAISE EXCEPTION 'Due direction mismatch'; END IF;
 INSERT INTO public.fin_transactions(type,direction,amount,txn_date,account_id,mode,utr,category,department,party_id,party_name,due_id,description,proof_path,corrects_id,created_by)
 VALUES(v_type,v_dir,(_input->>'amount')::numeric,coalesce(nullif(_input->>'txn_date','')::date,(now() AT TIME ZONE 'Asia/Kolkata')::date),nullif(_input->>'account_id','')::uuid,coalesce(_input->>'mode','bank'),coalesce(_input->>'utr',''),coalesce(_input->>'category',''),coalesce(nullif(_input->>'department',''),'All'),nullif(_input->>'party_id','')::uuid,coalesce(_input->>'party_name',''),nullif(_input->>'due_id','')::uuid,coalesce(_input->>'description',''),coalesce(_input->>'proof_path',''),v_correct,auth.uid()) RETURNING id INTO v_id;
 RETURN v_id;
END $function$$riloyd_fn_163$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_record_transaction(_input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_record_transaction: %', SQLERRM; END;
END $riloyd_do_163$;
DO $riloyd_do_164$ DECLARE d text := $riloyd_fn_164$CREATE OR REPLACE FUNCTION public.fin_verify_transaction(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.fin_transactions;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access('accounts') THEN RAISE EXCEPTION 'Accounts access required'; END IF;
 SELECT * INTO t FROM public.fin_transactions WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR t.status<>'recorded' THEN RAISE EXCEPTION 'Entry must be recorded'; END IF;
 IF t.created_by IS NULL OR t.created_by=auth.uid() THEN RAISE EXCEPTION 'A different person must verify'; END IF;
 UPDATE public.fin_transactions SET status='verified',verified_at=now(),verified_by=auth.uid() WHERE id=_id;
END $function$$riloyd_fn_164$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_verify_transaction(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_verify_transaction: %', SQLERRM; END;
END $riloyd_do_164$;
DO $riloyd_do_165$ DECLARE d text := $riloyd_fn_165$CREATE OR REPLACE FUNCTION public.fin_void_transaction(_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access('manager') THEN RAISE EXCEPTION 'Manager access required'; END IF;
 IF nullif(trim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Reason required'; END IF;
 UPDATE public.fin_transactions SET status='void',void_reason=_reason,voided_by=auth.uid(),voided_at=now() WHERE id=_id AND status IN ('recorded','verified') AND source='manual' AND NOT EXISTS(SELECT 1 FROM public.fin_bank_lines WHERE transaction_id=_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Entry locked or matched; unmatch first'; END IF;
END $function$$riloyd_fn_165$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.fin_void_transaction(_id uuid, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function fin_void_transaction: %', SQLERRM; END;
END $riloyd_do_165$;
DO $riloyd_do_166$ DECLARE d text := $riloyd_fn_166$CREATE OR REPLACE FUNCTION public.finance_withdrawals()
 RETURNS TABLE(id uuid, request_number text, volunteer_id uuid, volunteer_name text, volunteer_code text, kyc_status text, amount numeric, payout_masked text, method text, status text, requested_at timestamp with time zone, processed_at timestamp with time zone, paid_at timestamp with time zone, transaction_id text, rejection_reason text, proof_path text, verified_at timestamp with time zone, verified_by uuid, verified_by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 RETURN QUERY SELECT w.id,w.request_number,w.volunteer_id,v.full_name,v.volunteer_code,v.kyc_status,w.amount::numeric,w.payout_masked,w.method,w.status,w.requested_at,w.processed_at,w.paid_at,w.transaction_id,w.rejection_reason,w.proof_path,w.verified_at,w.verified_by,p.display_name
 FROM public.volunteer_withdrawals w JOIN public.volunteers v ON v.id=w.volunteer_id LEFT JOIN public.profiles p ON p.id=w.verified_by ORDER BY w.requested_at DESC;
END $function$$riloyd_fn_166$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.finance_withdrawals()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function finance_withdrawals: %', SQLERRM; END;
END $riloyd_do_166$;
DO $riloyd_do_167$ DECLARE d text := $riloyd_fn_167$CREATE OR REPLACE FUNCTION public.first_admin_setup_status()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE first_id uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('public.first_admin_setup',0));
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE role::text='admin') THEN RETURN 'closed'; END IF;
 SELECT id INTO first_id FROM auth.users WHERE coalesce(email,'') NOT ILIKE '%@riloyd.demo' ORDER BY created_at,id LIMIT 1;
 IF first_id=auth.uid() THEN RETURN 'eligible'; END IF;
 RETURN 'closed';
END $function$$riloyd_fn_167$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.first_admin_setup_status()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function first_admin_setup_status: %', SQLERRM; END;
END $riloyd_do_167$;
DO $riloyd_do_168$ DECLARE d text := $riloyd_fn_168$CREATE OR REPLACE FUNCTION public.form_route_to_team(_team text, _table text, r jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE target uuid; tid uuid; code text; subj text; descr text; dept text;
BEGIN
 IF _team IN ('hr','marketing') THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('form_team_rotation_' || _team, 0));
  SELECT s.user_id INTO target FROM public.department_staff s
    LEFT JOIN public.customer_tickets t ON t.forwarded_to = s.user_id AND t.routed_department = _team AND t.status NOT IN ('resolved','closed')
   WHERE s.department = _team AND s.active
   GROUP BY s.user_id ORDER BY count(t.id), s.user_id LIMIT 1;
 END IF;
 dept := CASE WHEN target IS NULL THEN 'support' ELSE _team END;
 subj := left(CASE _team WHEN 'hr' THEN 'HR: ' WHEN 'marketing' THEN 'Marketing: ' ELSE 'Support: ' END ||
   CASE WHEN _table = 'contact_submissions' THEN coalesce(nullif(r->>'service',''), 'Website enquiry')
        ELSE 'Foundation ' || replace(coalesce(r->>'kind',''), '_', ' ') END, 150);
 descr := left(coalesce(nullif(r->>'message',''), nullif(r->'details'->>'message',''), (r->'details')::text, ''), 4000);
 INSERT INTO public.customer_tickets(ticket_code, full_name, email, phone, customer_reference, category, subject, description,
   routed_department, forwarded_to, forwarded_at, final_requirement, status)
 VALUES ('', left(coalesce(nullif(btrim(coalesce(r->>'name', r->>'full_name', '')), ''), 'Website visitor'), 200),
   coalesce(r->>'email', ''), coalesce(r->>'phone', ''), nullif(r->>'ack_number', ''), 'service', subj, descr,
   dept, target, CASE WHEN target IS NOT NULL THEN now() END, CASE WHEN target IS NOT NULL THEN descr ELSE '' END,
   CASE WHEN target IS NOT NULL THEN 'in_progress' ELSE 'open' END)
 RETURNING id, ticket_code INTO tid, code;
 IF target IS NOT NULL THEN
  INSERT INTO public.customer_ticket_events(ticket_id, action, actor_id, actor_name, note)
  VALUES (tid, 'forwarded', NULL, 'System', _team || ' (automatic, by form type)');
  INSERT INTO public.notifications(user_id, kind, title, body, link)
  VALUES (target, 'action', CASE _team WHEN 'hr' THEN 'New HR enquiry: ' ELSE 'New marketing enquiry: ' END || code, left(descr, 500), '/work');
 END IF;
 RETURN tid;
END $function$$riloyd_fn_168$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.form_route_to_team(_team text, _table text, r jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function form_route_to_team: %', SQLERRM; END;
END $riloyd_do_168$;
DO $riloyd_do_169$ DECLARE d text := $riloyd_fn_169$CREATE OR REPLACE FUNCTION public.form_team_route(_table text, r jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT CASE
  WHEN _table = 'contact_submissions' AND r->>'enquiry_kind' = 'volunteer' THEN 'hr'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'volunteer' THEN 'hr'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'partner' THEN 'marketing'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'contact' THEN 'support'
  ELSE NULL END
$function$$riloyd_fn_169$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.form_team_route(_table text, r jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function form_team_route: %', SQLERRM; END;
END $riloyd_do_169$;
DO $riloyd_do_170$ DECLARE d text := $riloyd_fn_170$CREATE OR REPLACE FUNCTION public.funding_move(_app uuid, _stage uuid, _status text, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a funding_applications; BEGIN
 IF NOT venture_is_admin() THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO STRICT a FROM funding_applications WHERE id=_app FOR UPDATE;
 UPDATE funding_applications SET stage_id=_stage,status=_status WHERE id=_app;
 UPDATE funding_stage_history SET note=_note WHERE id=(SELECT id FROM funding_stage_history WHERE application_id=_app ORDER BY created_at DESC LIMIT 1);
END $function$$riloyd_fn_170$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.funding_move(_app uuid, _stage uuid, _status text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function funding_move: %', SQLERRM; END;
END $riloyd_do_170$;
DO $riloyd_do_171$ DECLARE d text := $riloyd_fn_171$CREATE OR REPLACE FUNCTION public.funding_public_feedback(_app uuid)
 RETURNS TABLE(created_at timestamp with time zone, decision text, public_remarks text, round integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT e.created_at,e.decision,e.public_remarks,e.round FROM jury_evaluations e JOIN funding_applications a ON a.id=e.application_id WHERE a.id=_app AND venture_can_see(a.client_id) $function$$riloyd_fn_171$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.funding_public_feedback(_app uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function funding_public_feedback: %', SQLERRM; END;
END $riloyd_do_171$;
DO $riloyd_do_172$ DECLARE d text := $riloyd_fn_172$CREATE OR REPLACE FUNCTION public.g1_candidate_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
IF NEW.stage NOT IN ('applied','screening','shortlisted','assessment','interview','selected','offered','hired','rejected','withdrawn','offer_declined','on_hold','waitlisted') OR NEW.offer_status NOT IN ('none','released','pending','accepted','declined','not_sent','sent') OR NEW.experience_years<0 OR NEW.rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Invalid candidate values'; END IF;
NEW.updated_at:=now(); RETURN NEW; END $function$$riloyd_fn_172$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g1_candidate_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g1_candidate_guard: %', SQLERRM; END;
END $riloyd_do_172$;
DO $riloyd_do_173$ DECLARE d text := $riloyd_fn_173$CREATE OR REPLACE FUNCTION public.g1_candidate_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF TG_OP='INSERT' THEN INSERT INTO hr_candidate_events(candidate_id,to_stage,actor_id,actor_name) VALUES(NEW.id,NEW.stage,auth.uid(),coalesce(candidate_email(),'Applicant'));
ELSIF NEW.stage IS DISTINCT FROM OLD.stage THEN INSERT INTO hr_candidate_events(candidate_id,from_stage,to_stage,actor_id,actor_name) VALUES(NEW.id,OLD.stage,NEW.stage,auth.uid(),coalesce(candidate_email(),'Staff')); END IF; RETURN NEW; END $function$$riloyd_fn_173$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g1_candidate_history()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g1_candidate_history: %', SQLERRM; END;
END $riloyd_do_173$;
DO $riloyd_do_174$ DECLARE d text := $riloyd_fn_174$CREATE OR REPLACE FUNCTION public.g1_job_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
IF NEW.status NOT IN ('draft','pending_approval','open','on_hold','closed','cancelled','archived') OR NEW.openings<1 OR NEW.visibility NOT IN ('public','internal','private') OR NEW.work_mode NOT IN ('office','hybrid','remote','field') OR NEW.employment_type NOT IN ('full_time','part_time','intern','contract') THEN RAISE EXCEPTION 'Invalid job configuration'; END IF;
IF NEW.apply_start>NEW.apply_end THEN RAISE EXCEPTION 'Invalid application dates'; END IF;
IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
 IF NEW.status='open' AND NOT hr_is_manager() THEN RAISE EXCEPTION 'Only HR managers can publish'; END IF;
 IF NEW.status IN ('cancelled','archived') AND NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF TG_OP='UPDATE' AND OLD.status='archived' AND NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF NEW.status='open' THEN NEW.approved_at:=now(); NEW.approved_by:=auth.uid(); END IF;
END IF;
NEW.updated_at:=now(); RETURN NEW; END $function$$riloyd_fn_174$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g1_job_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g1_job_guard: %', SQLERRM; END;
END $riloyd_do_174$;
DO $riloyd_do_175$ DECLARE d text := $riloyd_fn_175$CREATE OR REPLACE FUNCTION public.g1_round_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT hr_staff() AND (OLD.interviewer_user_id IS DISTINCT FROM auth.uid() OR (to_jsonb(NEW)-ARRAY['internal_feedback','candidate_feedback','score','recommendation','status','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['internal_feedback','candidate_feedback','score','recommendation','status','updated_at'])) THEN RAISE EXCEPTION 'Only assigned round feedback may be edited'; END IF;
NEW.updated_at:=now(); RETURN NEW; END $function$$riloyd_fn_175$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g1_round_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g1_round_guard: %', SQLERRM; END;
END $riloyd_do_175$;
DO $riloyd_do_176$ DECLARE d text := $riloyd_fn_176$CREATE OR REPLACE FUNCTION public.g2_hr_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF TG_TABLE_NAME='hr_salary_structures' THEN
  IF NOT hr_staff() OR NEW.user_id=auth.uid() THEN RAISE EXCEPTION 'HR cannot change their own salary'; END IF;
  IF NEW.basic<0 OR NEW.hra<0 OR NEW.allowances<0 OR NEW.deductions<0 THEN RAISE EXCEPTION 'Negative salary component'; END IF;
  NEW.monthly_gross:=NEW.basic+NEW.hra+NEW.allowances; NEW.updated_at:=now(); NEW.updated_by:=auth.uid();
  INSERT INTO audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),lower(TG_OP),'hr_salary_structures',NEW.user_id::text,jsonb_build_object('old',CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,'new',to_jsonb(NEW)));
 ELSIF TG_TABLE_NAME='hr_exits' THEN
  IF NOT hr_staff() OR NEW.user_id=auth.uid() THEN RAISE EXCEPTION 'HR must review another employee'; END IF;
  IF TG_OP='UPDATE' AND OLD.status='settled' THEN RAISE EXCEPTION 'Settled exit is immutable'; END IF;
  IF NEW.status NOT IN ('notice','clearance','settled') THEN RAISE EXCEPTION 'Invalid exit status'; END IF;
  IF NEW.status<>'settled' THEN UPDATE hr_employee_master SET status='notice',updated_at=now() WHERE user_id=NEW.user_id; END IF;
  NEW.fnf_amount:=NEW.pending_salary+NEW.leave_encashment+NEW.other_dues-NEW.recoveries; NEW.updated_at:=now();
  IF NEW.status='settled' AND (TG_OP='INSERT' OR OLD.status<>'settled') THEN
   IF NOT NEW.assets_returned THEN RAISE EXCEPTION 'Assets must be returned'; END IF;
   NEW.settled_at:=now();
   UPDATE employees SET status='inactive',card_status='inactive',updated_at=now() WHERE id IN(SELECT employee_record_id FROM hr_employee_master WHERE user_id=NEW.user_id);
   UPDATE hr_employee_master SET status='exited',updated_at=now() WHERE user_id=NEW.user_id;
   UPDATE department_staff SET active=false WHERE user_id=NEW.user_id;
   UPDATE crm_memberships SET active=false WHERE user_id=NEW.user_id;
  END IF;
 ELSIF TG_TABLE_NAME='hr_grievances' THEN NEW.updated_at:=now();
 END IF;
 RETURN NEW;
END $function$$riloyd_fn_176$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g2_hr_change()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g2_hr_change: %', SQLERRM; END;
END $riloyd_do_176$;
DO $riloyd_do_177$ DECLARE d text := $riloyd_fn_177$CREATE OR REPLACE FUNCTION public.g3_document_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 IF NEW.application_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM funding_applications WHERE id=NEW.application_id AND client_id=NEW.client_id) THEN RAISE EXCEPTION 'Application client mismatch'; END IF;
 IF NEW.file_path IS NOT NULL AND venture_folder_client(NEW.file_path) IS DISTINCT FROM NEW.client_id THEN RAISE EXCEPTION 'Document folder must belong to client'; END IF;
 IF auth.uid() IS NOT NULL AND NOT venture_can_work(NEW.client_id) THEN
 IF NOT venture_is_owner(NEW.client_id) THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF TG_OP='UPDATE' THEN
 IF NEW.client_id<>OLD.client_id OR NEW.application_id IS DISTINCT FROM OLD.application_id OR NEW.doc_type<>OLD.doc_type OR NEW.review_note<>OLD.review_note OR NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN RAISE EXCEPTION 'Only upload fields may be changed'; END IF;
 END IF;
 NEW.status='pending_review'; NEW.uploaded_by=auth.uid();
 END IF;
 NEW.updated_at=now(); RETURN NEW; END $function$$riloyd_fn_177$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_document_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_document_guard: %', SQLERRM; END;
END $riloyd_do_177$;
DO $riloyd_do_178$ DECLARE d text := $riloyd_fn_178$CREATE OR REPLACE FUNCTION public.g3_funding_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE lim integer; BEGIN
 IF TG_OP='UPDATE' AND (NEW.stage_id IS DISTINCT FROM OLD.stage_id OR NEW.status IS DISTINCT FROM OLD.status) AND auth.uid() IS NOT NULL AND NOT venture_is_admin() THEN RAISE EXCEPTION 'Only Admin moves funding files'; END IF;
 IF TG_OP='INSERT' THEN
 IF NOT venture_is_admin() AND auth.uid() IS NOT NULL AND (NEW.status<>'active' OR NEW.stage_id IS NOT NULL OR NEW.internal_notes<>'' OR NEW.next_action<>'') THEN RAISE EXCEPTION 'New files must start at screening'; END IF;
 IF NEW.stage_id IS NULL THEN SELECT id INTO NEW.stage_id FROM funding_stages WHERE active ORDER BY position LIMIT 1; END IF;
 NEW.created_by=auth.uid();
 END IF;
 SELECT position INTO lim FROM funding_stages WHERE id=NEW.stage_id;
 IF EXISTS(SELECT 1 FROM funding_stages s WHERE s.jury_round IS NOT NULL AND (NEW.status='funded' OR s.position<coalesce(lim,0)) AND NOT EXISTS(SELECT 1 FROM jury_evaluations e WHERE e.application_id=NEW.id AND e.round=s.jury_round AND e.decision='cleared')) THEN RAISE EXCEPTION 'Mandatory jury round must be cleared first'; END IF;
 NEW.updated_at=now(); RETURN NEW;
END $function$$riloyd_fn_178$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_funding_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_funding_guard: %', SQLERRM; END;
END $riloyd_do_178$;
DO $riloyd_do_179$ DECLARE d text := $riloyd_fn_179$CREATE OR REPLACE FUNCTION public.g3_funding_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 IF TG_OP='INSERT' THEN INSERT INTO funding_stage_history(application_id,to_stage,status,changed_by) VALUES(NEW.id,NEW.stage_id,NEW.status,auth.uid());
 ELSIF NEW.stage_id IS DISTINCT FROM OLD.stage_id OR NEW.status IS DISTINCT FROM OLD.status THEN INSERT INTO funding_stage_history(application_id,from_stage,to_stage,status,changed_by) VALUES(NEW.id,OLD.stage_id,NEW.stage_id,NEW.status,auth.uid()); END IF;
 RETURN NEW; END $function$$riloyd_fn_179$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_funding_history()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_funding_history: %', SQLERRM; END;
END $riloyd_do_179$;
DO $riloyd_do_180$ DECLARE d text := $riloyd_fn_180$CREATE OR REPLACE FUNCTION public.g3_invoice_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 IF TG_OP='INSERT' THEN INSERT INTO manpower_events(client_id,item_table,item_id,event,actor_id) VALUES(NEW.client_id,'invoice',NEW.id,'invoice_issued',auth.uid());
 ELSIF OLD.status IS DISTINCT FROM NEW.status THEN INSERT INTO manpower_events(client_id,item_table,item_id,event,actor_id) VALUES(NEW.client_id,'invoice',NEW.id,'invoice_'||NEW.status,auth.uid()); END IF; RETURN NEW; END $function$$riloyd_fn_180$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_invoice_log()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_invoice_log: %', SQLERRM; END;
END $riloyd_do_180$;
DO $riloyd_do_181$ DECLARE d text := $riloyd_fn_181$CREATE OR REPLACE FUNCTION public.g3_manpower_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ev text; req uuid; item text; BEGIN
 NEW.updated_at=now();
 IF TG_TABLE_NAME='manpower_requirements' THEN item='requirement'; req=NEW.id; IF TG_OP='INSERT' THEN ev='requirement_posted'; ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status='closed' THEN ev='requirement_closed'; END IF;
 ELSIF TG_TABLE_NAME='manpower_candidates' THEN item='candidate';req=NEW.requirement_id; IF TG_OP='INSERT' THEN ev='candidate_'||NEW.stage; ELSIF NEW.stage IS DISTINCT FROM OLD.stage THEN ev='candidate_'||NEW.stage; END IF;
 IF NOT EXISTS(SELECT 1 FROM manpower_requirements WHERE id=NEW.requirement_id AND client_id=NEW.client_id) THEN RAISE EXCEPTION 'Candidate client mismatch'; END IF;
 ELSIF TG_TABLE_NAME='manpower_deployments' THEN item='deployment';req=NEW.requirement_id;
 IF NEW.requirement_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM manpower_requirements WHERE id=NEW.requirement_id AND client_id=NEW.client_id) THEN RAISE EXCEPTION 'Deployment client mismatch'; END IF;
 IF NEW.candidate_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM manpower_candidates WHERE id=NEW.candidate_id AND client_id=NEW.client_id) THEN RAISE EXCEPTION 'Candidate client mismatch'; END IF;
 ELSIF TG_TABLE_NAME='manpower_timesheets' THEN item='timesheet';
 SELECT requirement_id INTO req FROM manpower_deployments WHERE id=NEW.deployment_id AND client_id=NEW.client_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Timesheet client mismatch'; END IF;
 IF TG_OP='INSERT' THEN ev='timesheet_'||NEW.status; ELSIF NEW.status IS DISTINCT FROM OLD.status THEN ev='timesheet_'||CASE WHEN NEW.status='client_approved' THEN 'approved' ELSE NEW.status END; END IF;
 END IF;
 IF ev IS NOT NULL THEN INSERT INTO manpower_events(client_id,requirement_id,item_table,item_id,event,actor_id) VALUES(NEW.client_id,req,item,NEW.id,ev,auth.uid()); END IF;
 RETURN NEW; END $function$$riloyd_fn_181$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_manpower_log()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_manpower_log: %', SQLERRM; END;
END $riloyd_do_181$;
DO $riloyd_do_182$ DECLARE d text := $riloyd_fn_182$CREATE OR REPLACE FUNCTION public.g3_stage_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
 IF OLD.jury_round IS NOT NULL THEN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Mandatory jury stages cannot be removed'; END IF;
 IF NEW.jury_round IS DISTINCT FROM OLD.jury_round OR NOT NEW.active OR NEW.position<>OLD.position THEN RAISE EXCEPTION 'Mandatory jury stages cannot be disabled or reordered'; END IF;
 END IF; IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $function$$riloyd_fn_182$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g3_stage_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g3_stage_guard: %', SQLERRM; END;
END $riloyd_do_182$;
DO $riloyd_do_183$ DECLARE d text := $riloyd_fn_183$CREATE OR REPLACE FUNCTION public.g4_refund_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  UPDATE customer_tickets SET finance_status=CASE WHEN NEW.status='pending' THEN 'sent' ELSE NEW.status END WHERE finance_request_id=NEW.id;
 END IF; RETURN NEW;
END $function$$riloyd_fn_183$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_refund_sync()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_refund_sync: %', SQLERRM; END;
END $riloyd_do_183$;
DO $riloyd_do_184$ DECLARE d text := $riloyd_fn_184$CREATE OR REPLACE FUNCTION public.g4_report_rows(_table text)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 CASE _table
  WHEN 'hr_letters' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.hr_letters t;
  WHEN 'hr_job_openings' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.hr_job_openings t;
  WHEN 'hr_candidates' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.hr_candidates t;
  WHEN 'venture_clients' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.venture_clients t;
  WHEN 'funding_applications' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.funding_applications t;
  WHEN 'manpower_invoices' THEN RETURN QUERY SELECT to_jsonb(t) FROM public.manpower_invoices t;
  ELSE RAISE EXCEPTION 'Invalid report source';
 END CASE;
END $function$$riloyd_fn_184$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_report_rows(_table text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_report_rows: %', SQLERRM; END;
END $riloyd_do_184$;
DO $riloyd_do_185$ DECLARE d text := $riloyd_fn_185$CREATE OR REPLACE FUNCTION public.g4_request_counter()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.code ~ '^REQ-[0-9]{4}-[0-9]+$' THEN
 INSERT INTO work_request_counters(period,last_serial) VALUES(split_part(NEW.code,'-',2),split_part(NEW.code,'-',3)::integer) ON CONFLICT(period) DO UPDATE SET last_serial=greatest(work_request_counters.last_serial,excluded.last_serial);
 END IF; RETURN NEW;
END $function$$riloyd_fn_185$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_request_counter()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_request_counter: %', SQLERRM; END;
END $riloyd_do_185$;
DO $riloyd_do_186$ DECLARE d text := $riloyd_fn_186$CREATE OR REPLACE FUNCTION public.g4_task_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.status='done' THEN NEW.completed_at:=coalesce(OLD.completed_at,now()); ELSE NEW.completed_at:=NULL; END IF;
 RETURN NEW;
END $function$$riloyd_fn_186$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_task_stamp()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_task_stamp: %', SQLERRM; END;
END $riloyd_do_186$;
DO $riloyd_do_187$ DECLARE d text := $riloyd_fn_187$CREATE OR REPLACE FUNCTION public.g4_ticket_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE k text;
BEGIN
 IF TG_OP='INSERT' THEN k:='created';
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN k:=NEW.status;
 ELSIF NEW.finance_status IS DISTINCT FROM OLD.finance_status THEN k:='finance_'||NEW.finance_status;
 ELSIF NEW.escalation_level IS DISTINCT FROM OLD.escalation_level THEN k:='escalated';
 ELSIF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN k:='assigned';
 ELSE k:='updated'; END IF;
 INSERT INTO customer_ticket_events(ticket_id,action,actor_id,actor_name,note) VALUES(NEW.id,k,auth.uid(),coalesce(c_staff_name(auth.uid()),'System'),CASE WHEN TG_OP='INSERT' THEN '' ELSE NEW.resolution END);
 RETURN NEW;
END $function$$riloyd_fn_187$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_ticket_history()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_ticket_history: %', SQLERRM; END;
END $riloyd_do_187$;
DO $riloyd_do_188$ DECLARE d text := $riloyd_fn_188$CREATE OR REPLACE FUNCTION public.g4_ticket_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP='INSERT' THEN NEW.due_at:=coalesce(NEW.due_at,now()+support_sla(NEW.priority));
 ELSE
  IF NEW.priority IS DISTINCT FROM OLD.priority THEN NEW.due_at:=NEW.created_at+support_sla(NEW.priority); END IF;
  IF NEW.status IN ('resolved','closed') THEN NEW.resolved_at:=coalesce(OLD.resolved_at,now()); ELSE NEW.resolved_at:=NULL; END IF;
  IF NEW.status<>'open' OR NEW.resolution IS DISTINCT FROM OLD.resolution THEN NEW.first_response_at:=coalesce(OLD.first_response_at,now()); END IF;
  IF NEW.escalation_level>OLD.escalation_level THEN NEW.escalated_at:=now(); END IF;
  IF NEW.csat_rating IS DISTINCT FROM OLD.csat_rating THEN NEW.csat_at:=now(); END IF;
 END IF; RETURN NEW;
END $function$$riloyd_fn_188$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.g4_ticket_lifecycle()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function g4_ticket_lifecycle: %', SQLERRM; END;
END $riloyd_do_188$;
DO $riloyd_do_189$ DECLARE d text := $riloyd_fn_189$CREATE OR REPLACE FUNCTION public.grievance_status(_code text)
 RETURNS TABLE(hr_response text, status text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT g.hr_response,g.status,g.updated_at FROM hr_grievances g WHERE auth.uid() IS NOT NULL AND g.tracking_code=upper(trim(_code))
$function$$riloyd_fn_189$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.grievance_status(_code text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function grievance_status: %', SQLERRM; END;
END $riloyd_do_189$;
DO $riloyd_do_190$ DECLARE d text := $riloyd_fn_190$CREATE OR REPLACE FUNCTION public.grievance_submit(_anonymous boolean, _category text, _details text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c text:='GRV-'||upper(replace(gen_random_uuid()::text,'-',''));
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF length(trim(coalesce(_details,'')))<10 OR length(_details)>10000 OR length(trim(coalesce(_category,'')))=0 THEN RAISE EXCEPTION 'Category and details required'; END IF;
 INSERT INTO hr_grievances(tracking_code,category,details,anonymous,submitted_by) VALUES(c,_category,_details,coalesce(_anonymous,true),CASE WHEN coalesce(_anonymous,true) THEN NULL ELSE auth.uid() END);
 RETURN c;
END $function$$riloyd_fn_190$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.grievance_submit(_anonymous boolean, _category text, _details text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function grievance_submit: %', SQLERRM; END;
END $riloyd_do_190$;
DO $riloyd_do_191$ DECLARE d text := $riloyd_fn_191$CREATE OR REPLACE FUNCTION public.guard_education_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.flags_checked_at IS DISTINCT FROM OLD.flags_checked_at AND NEW.flags_confirmed_at IS NOT DISTINCT FROM OLD.flags_confirmed_at THEN
      NEW.flags_confirmed_at := NULL; NEW.flags_confirmed_by := NULL;
    END IF;
    IF NEW.flags_confirmed_at IS NOT NULL AND NEW.flags_confirmed_at IS DISTINCT FROM OLD.flags_confirmed_at THEN
      IF NEW.flags_checked_at IS NULL THEN RAISE EXCEPTION 'Run the mismatch check first' USING ERRCODE = '23514'; END IF;
      NEW.flags_confirmed_at := now(); NEW.flags_confirmed_by := auth.uid();
    END IF;
    NEW.updated_at := now();
  END IF;
  IF NEW.approval_status = 'approved' AND (TG_OP = 'INSERT' OR OLD.approval_status IS DISTINCT FROM 'approved') THEN
    IF NEW.payment_status <> 'paid' OR NEW.flags_checked_at IS NULL OR NEW.flags_confirmed_at IS NULL THEN
      RAISE EXCEPTION 'Approval needs confirmed payment and a confirmed mismatch check' USING ERRCODE = '23514';
    END IF;
    NEW.approved_at := now(); NEW.approved_by := auth.uid();
  ELSIF NEW.approval_status IS DISTINCT FROM 'approved' THEN
    NEW.approved_at := NULL; NEW.approved_by := NULL;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_191$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.guard_education_approval()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function guard_education_approval: %', SQLERRM; END;
END $riloyd_do_191$;
DO $riloyd_do_192$ DECLARE d text := $riloyd_fn_192$CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$function$$riloyd_fn_192$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.has_role(_user_id uuid, _role app_role)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function has_role: %', SQLERRM; END;
END $riloyd_do_192$;
DO $riloyd_do_193$ DECLARE d text := $riloyd_fn_193$CREATE OR REPLACE FUNCTION public.hr_add_institute_member(_email text, _institute uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE u uuid; BEGIN
IF NOT hr_staff() THEN RAISE EXCEPTION 'HR access required'; END IF;
IF NOT EXISTS(SELECT 1 FROM hr_institutes WHERE id=_institute AND active) THEN RAISE EXCEPTION 'Institute inactive or missing'; END IF;
SELECT id INTO u FROM auth.users WHERE lower(email)=lower(trim(_email)); IF u IS NULL THEN RAISE EXCEPTION 'User must register first'; END IF;
INSERT INTO hr_institute_members(institute_id,user_id,added_by) VALUES(_institute,u,auth.uid()) ON CONFLICT(institute_id,user_id) DO UPDATE SET active=true,added_by=auth.uid(); RETURN u; END $function$$riloyd_fn_193$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_add_institute_member(_email text, _institute uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_add_institute_member: %', SQLERRM; END;
END $riloyd_do_193$;
DO $riloyd_do_194$ DECLARE d text := $riloyd_fn_194$CREATE OR REPLACE FUNCTION public.hr_advance_balances()
 RETURNS TABLE(amount numeric, balance numeric, created_at timestamp with time zone, id uuid, monthly_recovery numeric, note text, recovered numeric, request_id uuid, start_month date, status text, user_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT a.amount,greatest(0,a.amount-coalesce(x.total,0)),a.created_at,a.id,a.monthly_recovery,a.note,coalesce(x.total,0),a.request_id,a.start_month,a.status,a.user_id FROM hr_advances a LEFT JOIN LATERAL(SELECT sum(i.amount) total FROM hr_payslip_items i JOIN hr_payslips p ON p.id=i.payslip_id WHERE i.advance_id=a.id AND p.status IN ('approved','paid')) x ON true WHERE auth.uid() IS NOT NULL AND (hr_or_finance() OR a.user_id=auth.uid())
$function$$riloyd_fn_194$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_advance_balances()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_advance_balances: %', SQLERRM; END;
END $riloyd_do_194$;
DO $riloyd_do_195$ DECLARE d text := $riloyd_fn_195$CREATE OR REPLACE FUNCTION public.hr_advance_cancel(_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT hr_or_finance() OR length(trim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'Forbidden or reason missing'; END IF;
 UPDATE hr_advances SET status='cancelled',note=note||E'\nCancelled: '||_reason WHERE id=_id AND status='active' AND user_id<>auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Active plan not found or own plan'; END IF;
 INSERT INTO audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),'cancel','hr_advances',_id::text,jsonb_build_object('reason',_reason));
END $function$$riloyd_fn_195$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_advance_cancel(_id uuid, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_advance_cancel: %', SQLERRM; END;
END $riloyd_do_195$;
DO $riloyd_do_196$ DECLARE d text := $riloyd_fn_196$CREATE OR REPLACE FUNCTION public.hr_advance_plan(_amount numeric, _monthly numeric, _start date, _user uuid, _note text DEFAULT ''::text, _request uuid DEFAULT NULL::uuid)
 RETURNS hr_advances
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.hr_advances;
BEGIN
 IF auth.uid() IS NULL OR NOT hr_or_finance() OR _user=auth.uid() THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF _amount IS NULL OR _monthly IS NULL OR _amount<=0 OR _monthly<=0 OR _monthly>_amount OR _start IS NULL THEN RAISE EXCEPTION 'Invalid recovery plan'; END IF;
 IF _request IS NOT NULL AND NOT EXISTS(SELECT 1 FROM requests WHERE id=_request AND applicant_id=_user AND type='salary_advance' AND status IN ('approved','paid') AND amount=_amount) THEN RAISE EXCEPTION 'Approved matching advance request required'; END IF;
 INSERT INTO hr_advances(user_id,amount,monthly_recovery,start_month,note,request_id,created_by) VALUES(_user,_amount,_monthly,date_trunc('month',_start)::date,coalesce(_note,''),_request,auth.uid()) RETURNING * INTO r;
 RETURN r;
END $function$$riloyd_fn_196$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_advance_plan(_amount numeric, _monthly numeric, _start date, _user uuid, _note text, _request uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_advance_plan: %', SQLERRM; END;
END $riloyd_do_196$;
DO $riloyd_do_197$ DECLARE d text := $riloyd_fn_197$CREATE OR REPLACE FUNCTION public.hr_attendance_pct(_user uuid, _from date, _to date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN count(*) = 0 THEN 0 ELSE round(100.0 * sum(CASE status WHEN 'present' THEN 1 WHEN 'wfh' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END) / count(*), 1) END
  FROM public.attendance_records WHERE user_id = _user AND day BETWEEN _from AND _to AND status IN ('present','wfh','half_day','absent','leave')
$function$$riloyd_fn_197$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_attendance_pct(_user uuid, _from date, _to date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_attendance_pct: %', SQLERRM; END;
END $riloyd_do_197$;
DO $riloyd_do_198$ DECLARE d text := $riloyd_fn_198$CREATE OR REPLACE FUNCTION public.hr_bulk_candidates(_institute uuid, _job uuid, _rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE inst uuid; r jsonb; n integer:=0; idx integer:=0; skipped jsonb:='[]'; reason text; exp numeric; BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
inst:=CASE WHEN hr_staff() THEN _institute ELSE institute_of_caller() END;
IF NOT hr_staff() AND (inst IS NULL OR (_institute IS NOT NULL AND _institute<>inst)) THEN RAISE EXCEPTION 'Institute access required'; END IF;
IF inst IS NOT NULL AND NOT EXISTS(SELECT 1 FROM hr_institutes WHERE id=inst AND active) THEN RAISE EXCEPTION 'Inactive institute'; END IF;
IF _job IS NOT NULL AND NOT EXISTS(SELECT 1 FROM careers_open_jobs() WHERE id=_job) THEN RAISE EXCEPTION 'Choose an open job'; END IF;
IF jsonb_typeof(_rows)<>'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Provide 1 to 500 rows'; END IF;
FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
idx:=idx+1; reason:=NULL; exp:=NULL;
IF length(trim(coalesce(r->>'full_name','')))<2 THEN reason:='Name required';
ELSIF coalesce(r->>'email','')='' AND length(regexp_replace(coalesce(r->>'phone',''),'\D','','g'))<10 THEN reason:='Email or mobile required';
ELSIF coalesce(r->>'email','')<>'' AND (r->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN reason:='Invalid email';
ELSIF coalesce(r->>'phone','')<>'' AND length(regexp_replace(r->>'phone','\D','','g'))<10 THEN reason:='Invalid mobile';
ELSIF coalesce(r->>'experience_years','')<>'' AND (r->>'experience_years') !~ '^\d+(\.\d+)?$' THEN reason:='Invalid experience'; END IF;
IF reason IS NULL THEN
PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(_job::text,'general'),0));
IF EXISTS(SELECT 1 FROM hr_candidates c WHERE c.job_id IS NOT DISTINCT FROM _job AND ((coalesce(r->>'email','')<>'' AND lower(c.email)=lower(trim(r->>'email'))) OR (coalesce(r->>'phone','')<>'' AND regexp_replace(c.phone,'\D','','g')=regexp_replace(r->>'phone','\D','','g')))) THEN reason:='Duplicate application'; END IF; END IF;
IF reason IS NOT NULL THEN skipped:=skipped||jsonb_build_array(jsonb_build_object('row',idx,'name',r->>'full_name','reason',reason)); CONTINUE; END IF;
exp:=nullif(r->>'experience_years','')::numeric;
INSERT INTO hr_candidates(full_name,email,phone,city,experience_years,notes,job_id,institute_id,source,created_by) VALUES(trim(r->>'full_name'),lower(trim(coalesce(r->>'email',''))),coalesce(r->>'phone',''),coalesce(r->>'city',''),exp,coalesce(r->>'notes',''),_job,inst,CASE WHEN inst IS NOT NULL THEN 'campus' ELSE 'other' END,auth.uid()); n:=n+1;
END LOOP; RETURN jsonb_build_object('added',n,'skipped',skipped); END $function$$riloyd_fn_198$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_bulk_candidates(_institute uuid, _job uuid, _rows jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_bulk_candidates: %', SQLERRM; END;
END $riloyd_do_198$;
DO $riloyd_do_199$ DECLARE d text := $riloyd_fn_199$CREATE OR REPLACE FUNCTION public.hr_correction_review(_approve boolean, _id uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r hr_attendance_corrections;
BEGIN
 IF auth.uid() IS NULL OR NOT hr_staff() THEN RAISE EXCEPTION 'Forbidden'; END IF;
 SELECT * INTO r FROM hr_attendance_corrections WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' OR r.user_id=auth.uid() THEN RAISE EXCEPTION 'Pending correction for another employee required'; END IF;
 IF _approve THEN
 INSERT INTO attendance_records(user_id,day,status,check_in,check_out,note) VALUES(r.user_id,r.day,r.requested_status,r.check_in,r.check_out,'Correction: '||r.reason) ON CONFLICT(user_id,day) DO UPDATE SET status=excluded.status,check_in=excluded.check_in,check_out=excluded.check_out,note=excluded.note,updated_at=now();
 END IF;
 UPDATE hr_attendance_corrections SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewed_by=auth.uid(),review_note=coalesce(_note,'') WHERE id=_id;
END $function$$riloyd_fn_199$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_correction_review(_approve boolean, _id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_correction_review: %', SQLERRM; END;
END $riloyd_do_199$;
DO $riloyd_do_200$ DECLARE d text := $riloyd_fn_200$CREATE OR REPLACE FUNCTION public.hr_generate_payroll(_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m date:=date_trunc('month',_month)::date; s record; a record; r record; p hr_payslips; n integer:=0; days numeric; inc numeric; reimb numeric; pz numeric; recovery numeric; take numeric; owed numeric; available numeric; slab jsonb;
  sm record; st record; linked boolean:=coalesce((SELECT collection_attendance FROM crm_pay_settings WHERE id),true); rev_for_slab numeric; rev_for_pay numeric; tgt numeric;
  divisor numeric; wd integer:=coalesce((SELECT working_days FROM crm_salary_rules WHERE id),22); gate jsonb; gate_ok boolean; bp crm_incentive_plans; slab2 jsonb; bde_gate jsonb; own_pct numeric;
  default_gates jsonb:='{"JBDE":{"team":null,"individual":20},"BDE":{"team":null,"individual":20},"BDM":{"team":52.5,"individual":30},"ASM":{"team":65.5,"individual":45},"SM":{"team":75,"individual":50},"SSM":{"team":85,"individual":60}}';
BEGIN
 IF auth.uid() IS NULL OR NOT hr_or_finance() THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Month required'; END IF;
 PERFORM pg_advisory_xact_lock(272002);
 FOR s IN SELECT ss.*,o.verified_revenue,o.revenue_target,o.plan_active,o.plan_slabs FROM hr_salary_structures ss JOIN hr_people_overview(m) o ON o.user_id=ss.user_id WHERE ss.effective_from<m+interval '1 month' AND NOT EXISTS(SELECT 1 FROM hr_employee_master em WHERE em.user_id=ss.user_id AND em.status IN ('inactive','exited')) LOOP
  SELECT * INTO p FROM hr_payslips WHERE user_id=s.user_id AND month=m FOR UPDATE;
  IF FOUND AND p.status<>'draft' THEN CONTINUE; END IF;
  IF p.id IS NULL THEN
   INSERT INTO hr_payslips(user_id,month,created_by) VALUES(s.user_id,m,auth.uid()) RETURNING * INTO p;
  END IF;
  DELETE FROM hr_payslip_items WHERE payslip_id=p.id;
  SELECT * INTO sm FROM crm_sales_month(s.user_id,m);
  gate_ok:=true;
  IF linked AND sm.sales_role IS NOT NULL THEN
   divisor:=wd;
   days:=greatest(0,wd-least(wd,crm_sales_paid_days(s.user_id,m)));
   SELECT * INTO st FROM crm_sales_target_month(s.user_id,m);
   IF sm.sales_role IN ('BDE','JBDE') THEN rev_for_slab:=st.individual_achieved; rev_for_pay:=st.individual_direct; tgt:=st.individual_target;
   ELSE rev_for_slab:=st.team_achieved; rev_for_pay:=greatest(0,st.team_direct-st.individual_direct); tgt:=st.team_target; END IF;
   gate:=coalesce((SELECT g.gates->sm.sales_role FROM crm_salary_rules g WHERE g.id), default_gates->sm.sales_role);
   gate_ok:=st.individual_target>0 AND floor(st.individual_achieved/st.individual_target*1000)/10>=coalesce((gate->>'individual')::numeric,0)
     AND (gate->'team' IS NULL OR jsonb_typeof(gate->'team')='null' OR (st.team_target>0 AND floor(st.team_achieved/st.team_target*1000)/10>=(gate->>'team')::numeric));
  ELSE
   divisor:=30;
   SELECT coalesce(sum(CASE status WHEN 'absent' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END),0) INTO days FROM attendance_records WHERE user_id=s.user_id AND day>=m AND day<m+interval '1 month';
   rev_for_slab:=coalesce(s.verified_revenue,0); rev_for_pay:=coalesce(s.verified_revenue,0); tgt:=coalesce(s.revenue_target,0);
  END IF;
  inc:=0; slab:=NULL;
  IF s.plan_active AND tgt>0 AND gate_ok THEN
   SELECT x INTO slab FROM jsonb_array_elements(coalesce(s.plan_slabs,'[]')) x WHERE (x->>'min')::numeric<=floor(rev_for_slab/tgt*100) ORDER BY (x->>'min')::numeric DESC LIMIT 1;
   IF slab IS NOT NULL THEN inc:=round(rev_for_pay*(slab->>'rate')::numeric/100+(slab->>'bonus')::numeric); END IF;
  END IF;
  IF linked AND sm.sales_role IN ('SSM','SM','ASM','BDM') AND st.individual_target>0 AND st.individual_direct>0 THEN
   slab2:=NULL; SELECT * INTO bp FROM crm_incentive_plans WHERE role='BDE';
   bde_gate:=coalesce((SELECT g.gates->'BDE' FROM crm_salary_rules g WHERE g.id), default_gates->'BDE');
   own_pct:=floor(st.individual_achieved/st.individual_target*1000)/10;
   IF bp.active AND own_pct>=coalesce((bde_gate->>'individual')::numeric,0) THEN
    SELECT x INTO slab2 FROM jsonb_array_elements(coalesce(bp.slabs,'[]')) x WHERE (x->>'min')::numeric<=floor(st.individual_achieved/st.individual_target*100) ORDER BY (x->>'min')::numeric DESC LIMIT 1;
    IF slab2 IS NOT NULL THEN inc:=inc+round(st.individual_direct*(slab2->>'rate')::numeric/100+(slab2->>'bonus')::numeric); END IF;
   END IF;
  END IF;
  reimb:=0;
  FOR r IN SELECT q.* FROM requests q WHERE q.applicant_id=s.user_id AND q.type='reimbursement' AND q.status IN ('approved','paid') AND q.updated_at<m+interval '1 month' AND NOT EXISTS(SELECT 1 FROM hr_payslip_items i WHERE i.request_id=q.id AND i.kind='reimbursement') ORDER BY q.created_at FOR UPDATE LOOP
   INSERT INTO hr_payslip_items(payslip_id,user_id,kind,amount,label,request_id) VALUES(p.id,s.user_id,'reimbursement',coalesce(r.amount,0),r.title,r.id);
   reimb:=reimb+coalesce(r.amount,0);
  END LOOP;
  pz:=CASE WHEN coalesce(s.pazy_card,0)>0 AND hr_pazy_eligible(s.user_id,(m+interval '1 month'-interval '1 day')::date) THEN s.pazy_card ELSE 0 END;
  available:=greatest(0,s.monthly_gross-s.deductions-round(s.monthly_gross/divisor*days,2)+inc+reimb+pz); recovery:=0;
  FOR a IN SELECT * FROM hr_advances WHERE user_id=s.user_id AND status='active' AND start_month<=m ORDER BY start_month,created_at,id FOR UPDATE LOOP
   SELECT greatest(0,a.amount-coalesce(sum(i.amount),0)) INTO owed FROM hr_payslip_items i JOIN hr_payslips ps ON ps.id=i.payslip_id WHERE i.advance_id=a.id AND ps.id<>p.id;
   take:=greatest(0,least(a.monthly_recovery,owed,available-recovery));
   IF take>0 THEN INSERT INTO hr_payslip_items(payslip_id,user_id,kind,amount,label,advance_id) VALUES(p.id,s.user_id,'advance_recovery',take,'Salary advance recovery',a.id); END IF;
   recovery:=recovery+take;
  END LOOP;
  UPDATE hr_payslips SET basic=s.basic,hra=s.hra,allowances=s.allowances,gross=s.monthly_gross,deductions=s.deductions,lop_days=days,lop_amount=round(s.monthly_gross/divisor*days,2),incentive=inc,pazy_card=pz,reimbursement=reimb,advance_recovery=recovery,net=greatest(0,available-recovery),updated_at=now() WHERE id=p.id;
  n:=n+1; p:=NULL;
 END LOOP;
 RETURN n;
END $function$$riloyd_fn_200$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_generate_payroll(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_generate_payroll: %', SQLERRM; END;
END $riloyd_do_200$;
DO $riloyd_do_201$ DECLARE d text := $riloyd_fn_201$CREATE OR REPLACE FUNCTION public.hr_is_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND active AND department = 'hr' AND level = 'manager'))
$function$$riloyd_fn_201$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_is_manager()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_is_manager: %', SQLERRM; END;
END $riloyd_do_201$;
DO $riloyd_do_202$ DECLARE d text := $riloyd_fn_202$CREATE OR REPLACE FUNCTION public.hr_notify_staff(_body text, _title text, _link text DEFAULT '/hr'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF NOT hr_staff() THEN RAISE EXCEPTION 'HR access required'; END IF;
INSERT INTO notifications(user_id,title,body,link) SELECT DISTINCT u.id,_title,_body,coalesce(_link,'/hr') FROM auth.users u WHERE has_role(u.id,'admin') OR EXISTS(SELECT 1 FROM department_staff d WHERE d.user_id=u.id AND d.department='hr' AND d.active);
END $function$$riloyd_fn_202$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_notify_staff(_body text, _title text, _link text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_notify_staff: %', SQLERRM; END;
END $riloyd_do_202$;
DO $riloyd_do_203$ DECLARE d text := $riloyd_fn_203$CREATE OR REPLACE FUNCTION public.hr_onboarding_start(_employee_id text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE n integer; BEGIN
IF NOT hr_staff() THEN RAISE EXCEPTION 'HR access required'; END IF;
IF NOT EXISTS(SELECT 1 FROM employees WHERE employee_id=_employee_id) THEN RAISE EXCEPTION 'Employee not found'; END IF;
INSERT INTO hr_onboarding_tasks(employee_id,task,sort) SELECT _employee_id,t,ord::integer FROM unnest(ARRAY['Document verification','KYC verification','Bank details','Employee profile','Appointment letter','ID card','HRMS account','Initial targets']) WITH ORDINALITY AS x(t,ord) ON CONFLICT(employee_id,task) DO NOTHING; GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $function$$riloyd_fn_203$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_onboarding_start(_employee_id text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_onboarding_start: %', SQLERRM; END;
END $riloyd_do_203$;
DO $riloyd_do_204$ DECLARE d text := $riloyd_fn_204$CREATE OR REPLACE FUNCTION public.hr_or_finance()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND active AND department IN ('hr','accounts','finance')))
$function$$riloyd_fn_204$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_or_finance()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_or_finance: %', SQLERRM; END;
END $riloyd_do_204$;
DO $riloyd_do_205$ DECLARE d text := $riloyd_fn_205$CREATE OR REPLACE FUNCTION public.hr_pazy_eligible(_user uuid, _on date)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j date;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.hr_or_finance() THEN RETURN false; END IF;
  SELECT joining_date INTO j FROM public.hr_employee_master WHERE user_id = _user;
  IF j IS NULL OR _on < (j + interval '3 months')::date THEN RETURN false; END IF;
  RETURN public.hr_attendance_pct(_user, greatest(j, _on - 90), _on) >= 80;
END $function$$riloyd_fn_205$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_pazy_eligible(_user uuid, _on date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_pazy_eligible: %', SQLERRM; END;
END $riloyd_do_205$;
DO $riloyd_do_206$ DECLARE d text := $riloyd_fn_206$CREATE OR REPLACE FUNCTION public.hr_pazy_status(_user uuid, _on date DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata'::text))::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j date; pct numeric := 0; months_ok boolean := false;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> _user AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.hr_or_finance()) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  SELECT joining_date INTO j FROM public.hr_employee_master WHERE user_id = _user;
  IF j IS NOT NULL THEN
    months_ok := _on >= (j + interval '3 months')::date;
    pct := public.hr_attendance_pct(_user, greatest(j, _on - 90), _on);
  END IF;
  RETURN jsonb_build_object('joining_date', j, 'eligible_from', CASE WHEN j IS NULL THEN NULL ELSE (j + interval '3 months')::date END,
    'attendance_pct', pct, 'eligible', j IS NOT NULL AND months_ok AND pct >= 80);
END $function$$riloyd_fn_206$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_pazy_status(_user uuid, _on date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_pazy_status: %', SQLERRM; END;
END $riloyd_do_206$;
DO $riloyd_do_207$ DECLARE d text := $riloyd_fn_207$CREATE OR REPLACE FUNCTION public.hr_people_overview(_month date DEFAULT CURRENT_DATE)
 RETURNS TABLE(absent bigint, deductions numeric, departments text, designation text, employee_code text, full_name text, half_days bigint, leave_days bigint, manager_name text, marked_days bigint, monthly_gross numeric, net_pay numeric, plan_active boolean, plan_slabs jsonb, present bigint, revenue_target numeric, team_role text, unverified_revenue numeric, user_id uuid, verified_revenue numeric, wfh bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT hr_or_finance() THEN RAISE EXCEPTION 'Forbidden'; END IF;
 RETURN QUERY
 WITH people AS (SELECT m.user_id FROM hr_employee_master m UNION SELECT c.user_id FROM crm_memberships c WHERE c.active UNION SELECT d.user_id FROM department_staff d WHERE d.active)
 SELECT coalesce(a.ab,0),s.deductions,coalesce(nullif(m.department,''),d.depts,''),coalesce(nullif(m.designation,''),p.designation,''),coalesce(nullif(m.employee_code,''),p.employee_code,''),coalesce(nullif(m.full_name,''),p.full_name,person_name(u.user_id)),coalesce(a.hd,0),coalesce(a.ld,0),person_name(coalesce(m.reporting_manager,c.manager_id)),coalesce(a.total,0),s.monthly_gross,greatest(0,s.monthly_gross-s.deductions),ip.active,ip.slabs,coalesce(a.pr,0),t.revenue_target,c.role,coalesce(v.unverified,0),u.user_id,coalesce(v.verified,0),coalesce(a.wf,0)
 FROM people u LEFT JOIN hr_employee_master m ON m.user_id=u.user_id LEFT JOIN crm_employee_profiles p ON p.user_id=u.user_id LEFT JOIN hr_salary_structures s ON s.user_id=u.user_id LEFT JOIN crm_memberships c ON c.user_id=u.user_id AND c.active LEFT JOIN crm_incentive_plans ip ON ip.role=c.role LEFT JOIN crm_targets t ON t.owner_id=u.user_id AND t.month=date_trunc('month',_month)::date
 LEFT JOIN LATERAL(SELECT string_agg(ds.department,', ' ORDER BY ds.department) depts FROM department_staff ds WHERE ds.user_id=u.user_id AND ds.active) d ON true
 LEFT JOIN LATERAL(SELECT count(*) total,count(*) FILTER(WHERE ar.status='absent') ab,count(*) FILTER(WHERE ar.status='half_day') hd,count(*) FILTER(WHERE ar.status='leave') ld,count(*) FILTER(WHERE ar.status='present') pr,count(*) FILTER(WHERE ar.status='wfh') wf FROM attendance_records ar WHERE ar.user_id=u.user_id AND ar.day>=date_trunc('month',_month)::date AND ar.day<(date_trunc('month',_month)+interval '1 month')::date) a ON true
 LEFT JOIN LATERAL(SELECT sum(cc.amount) FILTER(WHERE cc.status='verified') verified,sum(cc.amount) FILTER(WHERE cc.status='unverified') unverified FROM crm_collections cc WHERE cc.owner_id=u.user_id AND cc.collected_on>=date_trunc('month',_month)::date AND cc.collected_on<(date_trunc('month',_month)+interval '1 month')::date) v ON true;
END $function$$riloyd_fn_207$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_people_overview(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_people_overview: %', SQLERRM; END;
END $riloyd_do_207$;
DO $riloyd_do_208$ DECLARE d text := $riloyd_fn_208$CREATE OR REPLACE FUNCTION public.hr_recruiter()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.hr_staff()
    OR EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = auth.uid() AND active AND role IN ('ASM','SM','SSM')))
$function$$riloyd_fn_208$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_recruiter()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_recruiter: %', SQLERRM; END;
END $riloyd_do_208$;
DO $riloyd_do_209$ DECLARE d text := $riloyd_fn_209$CREATE OR REPLACE FUNCTION public.hr_salary_compute()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE parts numeric; pz numeric := 0;
BEGIN
  parts := coalesce(NEW.basic,0) + coalesce(NEW.hra,0) + coalesce(NEW.allowances,0) + NEW.conveyance + NEW.special_allowance
         + NEW.wfh_desk + NEW.mobile_recharge + NEW.other_allowances;
  IF parts > 0 THEN NEW.monthly_gross := parts; END IF;
  IF coalesce(NEW.pazy_card, 0) > 0 AND public.hr_pazy_eligible(NEW.user_id, (now() AT TIME ZONE 'Asia/Kolkata')::date) THEN pz := NEW.pazy_card; END IF;
  NEW.net_pay := greatest(coalesce(NEW.monthly_gross,0) + NEW.performance_incentive + pz - coalesce(NEW.deductions,0), 0);
  RETURN NEW;
END $function$$riloyd_fn_209$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_salary_compute()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_salary_compute: %', SQLERRM; END;
END $riloyd_do_209$;
DO $riloyd_do_210$ DECLARE d text := $riloyd_fn_210$CREATE OR REPLACE FUNCTION public.hr_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND active AND department = 'hr'))
$function$$riloyd_fn_210$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_staff()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_staff: %', SQLERRM; END;
END $riloyd_do_210$;
DO $riloyd_do_211$ DECLARE d text := $riloyd_fn_211$CREATE OR REPLACE FUNCTION public.hr_stage_text(_s text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE _s WHEN 'applied' THEN 'Application submitted' WHEN 'offered' THEN 'Offer released' WHEN 'hired' THEN 'Joined' ELSE initcap(replace(_s,'_',' ')) END $function$$riloyd_fn_211$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_stage_text(_s text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_stage_text: %', SQLERRM; END;
END $riloyd_do_211$;
DO $riloyd_do_212$ DECLARE d text := $riloyd_fn_212$CREATE OR REPLACE FUNCTION public.hr_workforce_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_staff_member(auth.uid())
    OR EXISTS (SELECT 1 FROM public.hr_employee_master e WHERE e.user_id = auth.uid()))
$function$$riloyd_fn_212$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.hr_workforce_member()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function hr_workforce_member: %', SQLERRM; END;
END $riloyd_do_212$;
DO $riloyd_do_213$ DECLARE d text := $riloyd_fn_213$CREATE OR REPLACE FUNCTION public.institute_accept_mou(_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF length(trim(coalesce(_name, ''))) < 3 THEN RAISE EXCEPTION 'Type the full name of the person accepting.'; END IF;
  UPDATE public.hr_institutes SET mou_accepted_at = now(), mou_accepted_name = left(trim(_name), 120)
  WHERE id::text = public.institute_of_caller()::text AND mou_accepted_at IS NULL;
END $function$$riloyd_fn_213$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.institute_accept_mou(_name text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function institute_accept_mou: %', SQLERRM; END;
END $riloyd_do_213$;
DO $riloyd_do_214$ DECLARE d text := $riloyd_fn_214$CREATE OR REPLACE FUNCTION public.institute_candidates(_institute uuid DEFAULT NULL::uuid)
 RETURNS TABLE(absent_days bigint, applied_on timestamp with time zone, days_tracked integer, employment_status text, full_name text, id uuid, institute_id uuid, institute_name text, job_title text, joining_date date, leave_days bigint, present_days bigint, stage text, tracking_until date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT a.absent,c.created_at,CASE WHEN c.stage='hired' AND c.joining_date IS NOT NULL THEN greatest(0,least(current_date,(c.joining_date+interval '3 months')::date)-c.joining_date+1) ELSE 0 END,e.status,c.full_name,c.id,i.id,i.name,j.title,c.joining_date,a.leave,a.present,c.stage,(c.joining_date+interval '3 months')::date
FROM hr_candidates c JOIN hr_institutes i ON i.id=c.institute_id LEFT JOIN hr_job_openings j ON j.id=c.job_id LEFT JOIN volunteers v ON v.user_id=c.employee_user_id LEFT JOIN employees e ON e.id=v.employee_id
LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE ar.status='absent') absent,count(*) FILTER(WHERE ar.status='leave') leave,count(*) FILTER(WHERE ar.status IN ('present','wfh','half_day')) present FROM attendance_records ar WHERE c.stage='hired' AND ar.user_id=c.employee_user_id AND ar.day>=c.joining_date AND ar.day< c.joining_date+interval '3 months' AND ar.day<=current_date) a ON true
WHERE auth.uid() IS NOT NULL AND ((hr_staff() AND (_institute IS NULL OR c.institute_id=_institute)) OR (c.institute_id=institute_of_caller() AND (_institute IS NULL OR _institute=c.institute_id))) $function$$riloyd_fn_214$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.institute_candidates(_institute uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function institute_candidates: %', SQLERRM; END;
END $riloyd_do_214$;
DO $riloyd_do_215$ DECLARE d text := $riloyd_fn_215$CREATE OR REPLACE FUNCTION public.institute_of_caller()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT m.institute_id FROM hr_institute_members m JOIN hr_institutes i ON i.id=m.institute_id WHERE m.user_id=auth.uid() AND m.active AND i.active ORDER BY m.created_at LIMIT 1 $function$$riloyd_fn_215$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.institute_of_caller()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function institute_of_caller: %', SQLERRM; END;
END $riloyd_do_215$;
DO $riloyd_do_216$ DECLARE d text := $riloyd_fn_216$CREATE OR REPLACE FUNCTION public.institute_partner_info()
 RETURNS TABLE(institute_id uuid, name text, partner_code text, mou_accepted_at timestamp with time zone, mou_accepted_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT i.id, i.name, i.partner_code, i.mou_accepted_at, i.mou_accepted_name
  FROM public.hr_institutes i WHERE i.id::text = public.institute_of_caller()::text;
$function$$riloyd_fn_216$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.institute_partner_info()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function institute_partner_info: %', SQLERRM; END;
END $riloyd_do_216$;
DO $riloyd_do_217$ DECLARE d text := $riloyd_fn_217$CREATE OR REPLACE FUNCTION public.institute_student_report()
 RETURNS TABLE(programme text, reference text, student_name text, class_or_course text, place text, submitted_at timestamp with time zone, payment_status text, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$$riloyd_fn_217$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.institute_student_report()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function institute_student_report: %', SQLERRM; END;
END $riloyd_do_217$;
DO $riloyd_do_218$ DECLARE d text := $riloyd_fn_218$CREATE OR REPLACE FUNCTION public.integration_report(_provider text, _ok boolean, _message text DEFAULT ''::text, _items integer DEFAULT 0)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Service role required'; END IF;
 INSERT INTO public.integration_sync_logs(provider,action,ok,message,items) VALUES(_provider,'sync',_ok,CASE WHEN _ok THEN 'Sync completed' ELSE 'Integration failed; inspect secure server logs' END,greatest(coalesce(_items,0),0));
 UPDATE public.integration_connections SET status=CASE WHEN _ok THEN 'connected' ELSE 'error' END,last_error=CASE WHEN _ok THEN '' ELSE 'Integration failed; inspect secure server logs' END,last_sync_at=CASE WHEN _ok THEN now() ELSE last_sync_at END,updated_at=now() WHERE provider=_provider;
 IF NOT _ok AND to_regclass('public.notifications') IS NOT NULL AND
 (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='notifications' AND column_name IN ('user_id','title','body'))=3 THEN
  EXECUTE 'INSERT INTO public.notifications(user_id,title,body) SELECT DISTINCT user_id,$1,$2 FROM public.user_roles WHERE role::text=''admin''' USING 'Integration failure: '||_provider,'Review the Integration Centre and secure server logs.';
 END IF;
END $function$$riloyd_fn_218$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.integration_report(_provider text, _ok boolean, _message text, _items integer)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function integration_report: %', SQLERRM; END;
END $riloyd_do_218$;
DO $riloyd_do_219$ DECLARE d text := $riloyd_fn_219$CREATE OR REPLACE FUNCTION public.interviewer_my_rounds()
 RETURNS TABLE(candidate_id uuid, candidate_name text, experience_years numeric, id uuid, internal_feedback text, job_title text, location_or_link text, mode text, qualification text, recommendation text, round_type text, scheduled_at timestamp with time zone, score numeric, skills text, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT c.id,c.full_name,c.experience_years,r.id,r.internal_feedback,j.title,r.location_or_link,r.mode,c.qualification,r.recommendation,r.round_type,r.scheduled_at,r.score,c.skills,r.status FROM hr_interview_rounds r JOIN hr_candidates c ON c.id=r.candidate_id LEFT JOIN hr_job_openings j ON j.id=c.job_id WHERE auth.uid() IS NOT NULL AND (r.interviewer_user_id=auth.uid() OR hr_staff()) $function$$riloyd_fn_219$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.interviewer_my_rounds()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function interviewer_my_rounds: %', SQLERRM; END;
END $riloyd_do_219$;
DO $riloyd_do_220$ DECLARE d text := $riloyd_fn_220$CREATE OR REPLACE FUNCTION public.inv_add_document(_funding uuid, _name text, _kind text, _path text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _path NOT LIKE auth.uid()::text || '/%' THEN RAISE EXCEPTION 'Invalid file path'; END IF;
  INSERT INTO public.inv_documents(funding_id,owner_user_id,name,kind,file_path) VALUES(_funding,auth.uid(),trim(_name),COALESCE(NULLIF(_kind,''),'other'),_path)
  ON CONFLICT(funding_id,file_path) DO UPDATE SET name=EXCLUDED.name,kind=EXCLUDED.kind,updated_at=now() RETURNING id INTO v_id;
  PERFORM public.inv_log(_funding,NULL,'document_added',jsonb_build_object('kind',_kind));
  RETURN v_id;
END;
$function$$riloyd_fn_220$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_add_document(_funding uuid, _name text, _kind text, _path text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_add_document: %', SQLERRM; END;
END $riloyd_do_220$;
DO $riloyd_do_221$ DECLARE d text := $riloyd_fn_221$CREATE OR REPLACE FUNCTION public.inv_admin_funding(_funding uuid, _action text, _rm uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.inv_is_admin() THEN RAISE EXCEPTION 'Admin required'; END IF;
  IF _action='verify' THEN UPDATE public.inv_funding SET verification_status='verified',updated_at=now() WHERE id=_funding;
  ELSIF _action='approve' THEN UPDATE public.inv_funding SET verification_status='riloyd_approved',admin_approved=true,status='approved_for_publication',updated_at=now() WHERE id=_funding;
  ELSIF _action='assign' THEN
    IF _rm IS NULL OR NOT EXISTS(SELECT 1 FROM public.crm_memberships WHERE user_id=_rm AND active AND role<>'support') THEN RAISE EXCEPTION 'Choose an active Sales RM'; END IF;
    UPDATE public.inv_funding SET rm_user_id=_rm,status=CASE WHEN status='submitted' THEN 'rm_review' ELSE status END,updated_at=now() WHERE id=_funding;
  ELSIF _action='reject' THEN UPDATE public.inv_funding SET status='rejected',updated_at=now() WHERE id=_funding;
  ELSE RAISE EXCEPTION 'Unknown action'; END IF;
  PERFORM public.inv_log(_funding,NULL,'admin_funding_'||_action,jsonb_build_object('rm',_rm));
END;
$function$$riloyd_fn_221$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_admin_funding(_funding uuid, _action text, _rm uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_admin_funding: %', SQLERRM; END;
END $riloyd_do_221$;
DO $riloyd_do_222$ DECLARE d text := $riloyd_fn_222$CREATE OR REPLACE FUNCTION public.inv_admin_investor(_investor uuid, _action text, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_status text;
BEGIN
  IF NOT public.inv_is_admin() THEN RAISE EXCEPTION 'Admin required'; END IF;
  v_status:=CASE _action WHEN 'verify' THEN 'verified' WHEN 'reject' THEN 'rejected' WHEN 'suspend' THEN 'suspended' ELSE NULL END; IF v_status IS NULL THEN RAISE EXCEPTION 'Unknown action'; END IF;
  UPDATE public.inv_investors SET status=v_status,verification_note=NULLIF(_note,''),updated_at=now() WHERE user_id=_investor;
  INSERT INTO public.inv_activity(actor_user_id,action,detail) VALUES(auth.uid(),'investor_'||_action,jsonb_build_object('investor',_investor,'note',_note));
END;
$function$$riloyd_fn_222$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_admin_investor(_investor uuid, _action text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_admin_investor: %', SQLERRM; END;
END $riloyd_do_222$;
DO $riloyd_do_223$ DECLARE d text := $riloyd_fn_223$CREATE OR REPLACE FUNCTION public.inv_answer_question(_id uuid, _answer text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q public.inv_questions%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.inv_questions WHERE id=_id FOR UPDATE;
  IF q.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.inv_funding f WHERE f.id=q.funding_id AND f.owner_user_id=auth.uid()) OR q.question_status<>'approved' THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF length(trim(_answer))<2 OR length(_answer)>6000 THEN RAISE EXCEPTION 'Answer must be 2–6000 characters'; END IF;
  IF _answer ~* '([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+91[ -]?)?[6-9][0-9][ -]?[0-9]{4}[ -]?[0-9]{4})' THEN RAISE EXCEPTION 'Contact details are not allowed; communicate through the RM'; END IF;
  UPDATE public.inv_questions SET answer=trim(_answer),answer_status='rm_review',updated_at=now() WHERE id=q.id;
  PERFORM public.inv_log(q.funding_id,NULL,'answer_submitted',jsonb_build_object('question_id',q.id));
END;
$function$$riloyd_fn_223$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_answer_question(_id uuid, _answer text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_answer_question: %', SQLERRM; END;
END $riloyd_do_223$;
DO $riloyd_do_224$ DECLARE d text := $riloyd_fn_224$CREATE OR REPLACE FUNCTION public.inv_apply_investor(_input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid:=auth.uid(); v_code text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(COALESCE(_input->>'full_name',''))) < 2 THEN RAISE EXCEPTION 'Full name is required'; END IF;
  INSERT INTO public.inv_investors(user_id,full_name,organization,investor_type,phone,pan,registration_id,address,experience,industries,preferred_stages,geography,min_ticket,max_ticket,risk_preference,kyc_document_path)
  VALUES(v_uid,trim(_input->>'full_name'),NULLIF(_input->>'organization',''),COALESCE(NULLIF(_input->>'investor_type',''),'Individual Investor'),NULLIF(_input->>'phone',''),NULLIF(_input->>'pan',''),NULLIF(_input->>'registration_id',''),NULLIF(_input->>'address',''),NULLIF(_input->>'experience',''),COALESCE((SELECT array_agg(value) FROM jsonb_array_elements_text(COALESCE(_input->'industries','[]'::jsonb))),'{}'),COALESCE((SELECT array_agg(value) FROM jsonb_array_elements_text(COALESCE(_input->'preferred_stages','[]'::jsonb))),'{}'),NULLIF(_input->>'geography',''),COALESCE(NULLIF(_input->>'min_ticket','')::numeric,0),COALESCE(NULLIF(_input->>'max_ticket','')::numeric,0),NULLIF(_input->>'risk_preference',''),NULLIF(_input->>'kyc_document_path',''))
  ON CONFLICT(user_id) DO UPDATE SET full_name=EXCLUDED.full_name,organization=EXCLUDED.organization,investor_type=EXCLUDED.investor_type,phone=EXCLUDED.phone,pan=EXCLUDED.pan,registration_id=EXCLUDED.registration_id,address=EXCLUDED.address,experience=EXCLUDED.experience,industries=EXCLUDED.industries,preferred_stages=EXCLUDED.preferred_stages,geography=EXCLUDED.geography,min_ticket=EXCLUDED.min_ticket,max_ticket=EXCLUDED.max_ticket,risk_preference=EXCLUDED.risk_preference,kyc_document_path=EXCLUDED.kyc_document_path,status=CASE WHEN public.inv_investors.status='verified' THEN 'pending' ELSE public.inv_investors.status END,updated_at=now()
  RETURNING investor_code INTO v_code;
  RETURN jsonb_build_object('investor_code',v_code,'status','pending');
END;
$function$$riloyd_fn_224$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_apply_investor(_input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_apply_investor: %', SQLERRM; END;
END $riloyd_do_224$;
DO $riloyd_do_225$ DECLARE d text := $riloyd_fn_225$CREATE OR REPLACE FUNCTION public.inv_ask_question(_funding uuid, _section text, _question text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_investors WHERE user_id=auth.uid() AND status='verified') OR NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=_funding AND status='published') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF length(trim(_question))<5 OR length(_question)>4000 THEN RAISE EXCEPTION 'Question must be 5–4000 characters'; END IF;
  IF _question ~* '([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+91[ -]?)?[6-9][0-9][ -]?[0-9]{4}[ -]?[0-9]{4})' THEN RAISE EXCEPTION 'Contact details are not allowed; communicate through the RM'; END IF;
  INSERT INTO public.inv_questions(funding_id,investor_user_id,section,question) VALUES(_funding,auth.uid(),NULLIF(_section,''),trim(_question)) RETURNING id INTO v_id;
  PERFORM public.inv_log(_funding,NULL,'question_submitted',jsonb_build_object('question_id',v_id));
  RETURN v_id;
END;
$function$$riloyd_fn_225$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_ask_question(_funding uuid, _section text, _question text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_ask_question: %', SQLERRM; END;
END $riloyd_do_225$;
DO $riloyd_do_226$ DECLARE d text := $riloyd_fn_226$CREATE OR REPLACE FUNCTION public.inv_close_deal(_bid uuid, _checklist jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.inv_bids%ROWTYPE; v_received numeric;
BEGIN
  IF NOT public.inv_is_admin() THEN RAISE EXCEPTION 'Admin closure confirmation required'; END IF;
  SELECT * INTO b FROM public.inv_bids WHERE id=_bid FOR UPDATE; IF b.id IS NULL THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF b.status NOT IN ('accepted_in_principle','deal_documentation') THEN RAISE EXCEPTION 'Deal must be accepted in principle or in documentation'; END IF;
  IF NOT COALESCE((_checklist->>'agreements')::boolean,false) OR NOT COALESCE((_checklist->>'conditions')::boolean,false) OR NOT COALESCE((_checklist->>'compliance')::boolean,false) THEN RAISE EXCEPTION 'Agreements, funding conditions and compliance checks must be complete'; END IF;
  SELECT COALESCE(sum(CASE WHEN kind IN ('receipt','tranche') THEN amount WHEN kind='refund' THEN -amount ELSE 0 END),0) INTO v_received FROM public.inv_finance WHERE bid_id=b.id AND status='confirmed';
  IF v_received<b.amount THEN RAISE EXCEPTION 'Confirmed funds received are less than the accepted offer'; END IF;
  UPDATE public.inv_bids SET status='deal_closed',closure_checklist=_checklist,identity_revealed=true,updated_at=now() WHERE id=b.id;
  UPDATE public.inv_funding SET status='closed',updated_at=now() WHERE id=b.funding_id;
  PERFORM public.inv_log(b.funding_id,b.id,'deal_closed_identity_revealed',_checklist);
END;
$function$$riloyd_fn_226$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_close_deal(_bid uuid, _checklist jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_close_deal: %', SQLERRM; END;
END $riloyd_do_226$;
DO $riloyd_do_227$ DECLARE d text := $riloyd_fn_227$CREATE OR REPLACE FUNCTION public.inv_document_action(_id uuid, _action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d public.inv_documents%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.inv_documents WHERE id=_id FOR UPDATE; IF d.id IS NULL THEN RAISE EXCEPTION 'Document not found'; END IF;
  IF _action IN ('share','unshare') THEN
    IF d.owner_user_id<>auth.uid() THEN RAISE EXCEPTION 'Not allowed'; END IF;
    UPDATE public.inv_documents SET disclosure_consent=_action='share',updated_at=now() WHERE id=d.id;
  ELSIF _action IN ('verify','reject') THEN
    IF NOT public.inv_is_rm(d.funding_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
    UPDATE public.inv_documents SET status=CASE WHEN _action='verify' THEN 'verified' ELSE 'rejected' END,updated_at=now() WHERE id=d.id;
  ELSE RAISE EXCEPTION 'Unknown action'; END IF;
  PERFORM public.inv_log(d.funding_id,NULL,'document_'||_action,jsonb_build_object('document',d.name));
END;
$function$$riloyd_fn_227$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_document_action(_id uuid, _action text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_document_action: %', SQLERRM; END;
END $riloyd_do_227$;
DO $riloyd_do_228$ DECLARE d text := $riloyd_fn_228$CREATE OR REPLACE FUNCTION public.inv_finance_record(_bid uuid, _kind text, _amount numeric, _status text, _reference text, _note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; b public.inv_bids%ROWTYPE;
BEGIN
  IF NOT public.inv_is_finance() THEN RAISE EXCEPTION 'Finance access required'; END IF;
  SELECT * INTO b FROM public.inv_bids WHERE id=_bid; IF b.id IS NULL THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF _kind NOT IN ('commitment','receipt','tranche','refund','service_fee') OR _status NOT IN ('pending','confirmed','rejected') OR _amount<=0 THEN RAISE EXCEPTION 'Invalid finance record'; END IF;
  IF _status='confirmed' AND length(trim(COALESCE(_reference,'')))<4 THEN RAISE EXCEPTION 'Bank / payment reference is required for confirmation'; END IF;
  INSERT INTO public.inv_finance(bid_id,kind,amount,status,reference,note,recorded_by) VALUES(_bid,_kind,_amount,_status,NULLIF(_reference,''),NULLIF(_note,''),auth.uid()) RETURNING id INTO v_id;
  PERFORM public.inv_log(b.funding_id,b.id,'finance_recorded',jsonb_build_object('kind',_kind,'amount',_amount,'status',_status));
  RETURN v_id;
END;
$function$$riloyd_fn_228$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_finance_record(_bid uuid, _kind text, _amount numeric, _status text, _reference text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_finance_record: %', SQLERRM; END;
END $riloyd_do_228$;
DO $riloyd_do_229$ DECLARE d text := $riloyd_fn_229$CREATE OR REPLACE FUNCTION public.inv_finance_record_v2(_bid uuid, _kind text, _amount numeric, _status text, _reference text, _note text, _escrow_status text, _utr text, _expected_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; b public.inv_bids%ROWTYPE; v_ref text:=NULLIF(trim(COALESCE(_utr,'')),'');
BEGIN
  IF NOT public.inv_is_finance() THEN RAISE EXCEPTION 'Finance access required'; END IF;
  SELECT * INTO b FROM public.inv_bids WHERE id=_bid; IF b.id IS NULL THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF _kind NOT IN ('commitment','receipt','tranche','refund','service_fee') OR _status NOT IN ('pending','confirmed','rejected') OR _amount<=0 THEN RAISE EXCEPTION 'Invalid finance record'; END IF;
  v_ref:=COALESCE(v_ref,NULLIF(trim(COALESCE(_reference,'')),''));
  IF _status='confirmed' AND length(COALESCE(v_ref,''))<4 THEN RAISE EXCEPTION 'UTR / bank payment reference is required for confirmation'; END IF;
  IF _escrow_status NOT IN ('not_applicable','awaiting_funding','escrowed','partially_released','released','refunded') THEN RAISE EXCEPTION 'Invalid escrow status'; END IF;
  INSERT INTO public.inv_finance(bid_id,kind,amount,status,reference,note,recorded_by,escrow_status,utr,expected_at,confirmed_at)
  VALUES(_bid,_kind,_amount,_status,v_ref,NULLIF(_note,''),auth.uid(),_escrow_status,v_ref,_expected_at,CASE WHEN _status='confirmed' THEN now() ELSE NULL END) RETURNING id INTO v_id;
  PERFORM public.inv_log(b.funding_id,b.id,'finance_recorded',jsonb_build_object('kind',_kind,'amount',_amount,'status',_status,'escrow_status',_escrow_status));
  RETURN v_id;
END;
$function$$riloyd_fn_229$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_finance_record_v2(_bid uuid, _kind text, _amount numeric, _status text, _reference text, _note text, _escrow_status text, _utr text, _expected_at timestamp with time zone)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_finance_record_v2: %', SQLERRM; END;
END $riloyd_do_229$;
DO $riloyd_do_230$ DECLARE d text := $riloyd_fn_230$CREATE OR REPLACE FUNCTION public.inv_interest(_funding uuid, _kind text, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _kind NOT IN ('saved','shortlisted','due_diligence') THEN RAISE EXCEPTION 'Unknown interest'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.inv_investors WHERE user_id=auth.uid() AND status='verified') OR NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=_funding AND status='published') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _active THEN INSERT INTO public.inv_interests(funding_id,investor_user_id,kind) VALUES(_funding,auth.uid(),_kind) ON CONFLICT(funding_id,investor_user_id,kind) DO NOTHING;
  ELSE DELETE FROM public.inv_interests WHERE funding_id=_funding AND investor_user_id=auth.uid() AND kind=_kind; END IF;
  PERFORM public.inv_log(_funding,NULL,'interest_'||CASE WHEN _active THEN 'added' ELSE 'removed' END,jsonb_build_object('kind',_kind));
END;
$function$$riloyd_fn_230$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_interest(_funding uuid, _kind text, _active boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_interest: %', SQLERRM; END;
END $riloyd_do_230$;
DO $riloyd_do_231$ DECLARE d text := $riloyd_fn_231$CREATE OR REPLACE FUNCTION public.inv_investor_bid_action(_id uuid, _action text, _input jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.inv_bids%ROWTYPE; v_amount numeric; v_equity numeric;
BEGIN
  SELECT * INTO b FROM public.inv_bids WHERE id=_id AND investor_user_id=auth.uid() FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Bid not found'; END IF;
  IF _action='withdraw' AND b.status IN ('rm_review','startup_review','under_negotiation','counter_rm_review','counter_offer','clarification_requested') THEN
    UPDATE public.inv_bids SET status='withdrawn',updated_at=now() WHERE id=b.id;
  ELSIF _action='accept_counter' AND b.status='counter_offer' THEN
    v_amount:=COALESCE(NULLIF(b.counter_offer->>'amount','')::numeric,b.amount);
    v_equity:=COALESCE(NULLIF(b.counter_offer->>'equity','')::numeric,b.equity);
    IF v_amount<=0 OR v_equity<=0 OR v_equity>100 THEN RAISE EXCEPTION 'Invalid counter offer'; END IF;
    UPDATE public.inv_bids SET amount=v_amount,equity=v_equity,pre_money=round((v_amount/(v_equity/100.0))-v_amount,2),post_money=round(v_amount/(v_equity/100.0),2),conditions=COALESCE(NULLIF(b.counter_offer->>'terms',''),conditions),status='accepted_in_principle',updated_at=now() WHERE id=b.id;
  ELSIF _action='revise' AND b.status IN ('counter_offer','information_required','startup_review','under_negotiation') THEN
    v_amount:=COALESCE(NULLIF(_input->>'amount','')::numeric,b.amount); v_equity:=COALESCE(NULLIF(_input->>'equity','')::numeric,b.equity);
    IF v_amount<=0 OR v_equity<=0 OR v_equity>100 THEN RAISE EXCEPTION 'Invalid revised offer'; END IF;
    UPDATE public.inv_bids SET amount=v_amount,equity=v_equity,pre_money=round((v_amount/(v_equity/100.0))-v_amount,2),post_money=round(v_amount/(v_equity/100.0),2),conditions=COALESCE(NULLIF(_input->>'conditions',''),conditions),timeline=COALESCE(NULLIF(_input->>'timeline',''),timeline),status='rm_review',counter_offer=NULL,updated_at=now() WHERE id=b.id;
  ELSE RAISE EXCEPTION 'This action is not available for the current bid'; END IF;
  PERFORM public.inv_log(b.funding_id,b.id,'investor_bid_'||_action,_input);
END;
$function$$riloyd_fn_231$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_investor_bid_action(_id uuid, _action text, _input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_investor_bid_action: %', SQLERRM; END;
END $riloyd_do_231$;
DO $riloyd_do_232$ DECLARE d text := $riloyd_fn_232$CREATE OR REPLACE FUNCTION public.inv_investor_offers()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY SELECT jsonb_build_object('id',b.id,'deal_code',b.deal_code,'funding_id',b.funding_id,'investor_user_id',b.investor_user_id,'amount',b.amount,'equity',b.equity,'pre_money',b.pre_money,'post_money',b.post_money,'investment_type',b.investment_type,'conditions',b.conditions,'timeline',b.timeline,'offer_expiry',b.offer_expiry,'status',b.status,'shortlisted',b.shortlisted,'counter_offer',CASE WHEN b.status='counter_offer' THEN b.counter_offer ELSE NULL END,'identity_revealed',b.identity_revealed,'created_at',b.created_at,'updated_at',b.updated_at) FROM public.inv_bids b WHERE b.investor_user_id=auth.uid() ORDER BY b.created_at DESC;
END;
$function$$riloyd_fn_232$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_investor_offers()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_investor_offers: %', SQLERRM; END;
END $riloyd_do_232$;
DO $riloyd_do_233$ DECLARE d text := $riloyd_fn_233$CREATE OR REPLACE FUNCTION public.inv_investor_questions()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY SELECT jsonb_build_object('id',q.id,'funding_id',q.funding_id,'section',q.section,'question',q.question,'answer',CASE WHEN q.answer_status='approved' THEN q.answer ELSE NULL END,'question_status',q.question_status,'answer_status',q.answer_status,'created_at',q.created_at) FROM public.inv_questions q WHERE q.investor_user_id=auth.uid() ORDER BY q.created_at DESC;
END;
$function$$riloyd_fn_233$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_investor_questions()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_investor_questions: %', SQLERRM; END;
END $riloyd_do_233$;
DO $riloyd_do_234$ DECLARE d text := $riloyd_fn_234$CREATE OR REPLACE FUNCTION public.inv_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin');
$function$$riloyd_fn_234$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_is_admin()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_is_admin: %', SQLERRM; END;
END $riloyd_do_234$;
DO $riloyd_do_235$ DECLARE d text := $riloyd_fn_235$CREATE OR REPLACE FUNCTION public.inv_is_bid_participant(_bid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS(SELECT 1 FROM public.inv_bids b JOIN public.inv_funding f ON f.id=b.funding_id WHERE b.id=_bid AND (b.investor_user_id=auth.uid() OR f.owner_user_id=auth.uid()));
$function$$riloyd_fn_235$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_is_bid_participant(_bid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_is_bid_participant: %', SQLERRM; END;
END $riloyd_do_235$;
DO $riloyd_do_236$ DECLARE d text := $riloyd_fn_236$CREATE OR REPLACE FUNCTION public.inv_is_finance()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.inv_is_admin() OR public.c_department_access('finance') OR public.c_department_access('accounts');
$function$$riloyd_fn_236$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_is_finance()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_is_finance: %', SQLERRM; END;
END $riloyd_do_236$;
DO $riloyd_do_237$ DECLARE d text := $riloyd_fn_237$CREATE OR REPLACE FUNCTION public.inv_is_rm(_funding uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.inv_is_admin() OR EXISTS (SELECT 1 FROM public.inv_funding f WHERE f.id=_funding AND f.rm_user_id=auth.uid());
$function$$riloyd_fn_237$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_is_rm(_funding uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_is_rm: %', SQLERRM; END;
END $riloyd_do_237$;
DO $riloyd_do_238$ DECLARE d text := $riloyd_fn_238$CREATE OR REPLACE FUNCTION public.inv_log(_funding uuid, _bid uuid, _action text, _detail jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.inv_activity(funding_id,bid_id,actor_user_id,action,detail) VALUES (_funding,_bid,auth.uid(),_action,COALESCE(_detail,'{}'::jsonb));
END;
$function$$riloyd_fn_238$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_log(_funding uuid, _bid uuid, _action text, _detail jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_log: %', SQLERRM; END;
END $riloyd_do_238$;
DO $riloyd_do_239$ DECLARE d text := $riloyd_fn_239$CREATE OR REPLACE FUNCTION public.inv_marketplace()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_investors WHERE user_id=auth.uid() AND status='verified') AND NOT public.inv_is_admin() THEN RAISE EXCEPTION 'Investor verification is required'; END IF;
  RETURN QUERY SELECT jsonb_build_object('id',f.id,'startup_name',f.startup_name,'industry',f.industry,'stage',f.stage,'location',f.location,'overview',f.overview,'funding_required',f.funding_required,'minimum_investment',f.minimum_investment,'maximum_investment',f.maximum_investment,'equity_min',f.equity_min,'equity_max',f.equity_max,'proposed_valuation',f.proposed_valuation,'investment_type',f.investment_type,'verification_status',f.verification_status,'pitch_deck',f.pitch_deck,'published_at',f.published_at) FROM public.inv_funding f WHERE f.status='published' ORDER BY f.published_at DESC;
END;
$function$$riloyd_fn_239$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_marketplace()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_marketplace: %', SQLERRM; END;
END $riloyd_do_239$;
DO $riloyd_do_240$ DECLARE d text := $riloyd_fn_240$CREATE OR REPLACE FUNCTION public.inv_moderate_question(_id uuid, _part text, _decision text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q public.inv_questions%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.inv_questions WHERE id=_id FOR UPDATE; IF q.id IS NULL OR NOT public.inv_is_rm(q.funding_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _decision NOT IN ('approve','reject','revision') THEN RAISE EXCEPTION 'Unknown decision'; END IF;
  IF _part='question' THEN UPDATE public.inv_questions SET question_status=CASE _decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revision_required' END,moderated_by=auth.uid(),updated_at=now() WHERE id=q.id;
  ELSIF _part='answer' THEN UPDATE public.inv_questions SET answer_status=CASE _decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revision_required' END,moderated_by=auth.uid(),updated_at=now() WHERE id=q.id;
  ELSE RAISE EXCEPTION 'Unknown part'; END IF;
  PERFORM public.inv_log(q.funding_id,NULL,'moderated_'||_part,jsonb_build_object('decision',_decision,'question_id',q.id));
END;
$function$$riloyd_fn_240$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_moderate_question(_id uuid, _part text, _decision text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_moderate_question: %', SQLERRM; END;
END $riloyd_do_240$;
DO $riloyd_do_241$ DECLARE d text := $riloyd_fn_241$CREATE OR REPLACE FUNCTION public.inv_pitch_share(_funding uuid, _enabled boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE f public.inv_funding%ROWTYPE; token text;
BEGIN
  SELECT * INTO f FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid();
  IF f.id IS NULL THEN RAISE EXCEPTION 'Funding application not found'; END IF;
  IF _enabled AND f.status<>'published' THEN RAISE EXCEPTION 'Publish the approved funding profile before sharing it'; END IF;
  IF NOT _enabled THEN UPDATE public.inv_funding SET public_share_enabled=false,share_token_hash=NULL,updated_at=now() WHERE id=_funding; RETURN NULL; END IF;
  token:=gen_random_uuid()::text||gen_random_uuid()::text;
  UPDATE public.inv_funding SET public_share_enabled=true,share_token_hash=encode(digest(token,'sha256'),'hex'),updated_at=now() WHERE id=_funding;
  PERFORM public.inv_log(_funding,NULL,'pitch_share_enabled','{}'::jsonb);
  RETURN token;
END;
$function$$riloyd_fn_241$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_pitch_share(_funding uuid, _enabled boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_pitch_share: %', SQLERRM; END;
END $riloyd_do_241$;
DO $riloyd_do_242$ DECLARE d text := $riloyd_fn_242$CREATE OR REPLACE FUNCTION public.inv_rm_bid(_id uuid, _action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.inv_bids%ROWTYPE; v_status text;
BEGIN
  SELECT * INTO b FROM public.inv_bids WHERE id=_id FOR UPDATE; IF b.id IS NULL OR NOT public.inv_is_rm(b.funding_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF b.status IN ('deal_closed','withdrawn','rejected') THEN RAISE EXCEPTION 'This bid is final and cannot be reopened'; END IF;
  IF _action='release' AND b.status<>'rm_review' THEN RAISE EXCEPTION 'Only a new RM-review bid can be released'; END IF;
  IF _action='release_counter' AND b.status<>'counter_rm_review' THEN RAISE EXCEPTION 'Only a pending counter offer can be released'; END IF;
  v_status:=CASE _action WHEN 'release' THEN 'startup_review' WHEN 'release_counter' THEN 'counter_offer' WHEN 'negotiate' THEN 'under_negotiation' WHEN 'documentation' THEN 'deal_documentation' WHEN 'reject' THEN 'rejected' WHEN 'request_info' THEN 'information_required' ELSE NULL END;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Unknown action'; END IF;
  UPDATE public.inv_bids SET status=v_status,updated_at=now() WHERE id=b.id;
  PERFORM public.inv_log(b.funding_id,b.id,'rm_bid_'||_action,jsonb_build_object('from',b.status,'to',v_status));
END;
$function$$riloyd_fn_242$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_rm_bid(_id uuid, _action text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_rm_bid: %', SQLERRM; END;
END $riloyd_do_242$;
DO $riloyd_do_243$ DECLARE d text := $riloyd_fn_243$CREATE OR REPLACE FUNCTION public.inv_rm_funding(_funding uuid, _action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.inv_funding%ROWTYPE; v_status text;
BEGIN
  SELECT * INTO f FROM public.inv_funding WHERE id=_funding FOR UPDATE; IF f.id IS NULL OR NOT public.inv_is_rm(f.id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _action='publish' THEN
    IF NOT f.admin_approved OR f.verification_status<>'riloyd_approved' THEN RAISE EXCEPTION 'RILOYD approval is required before publication'; END IF;
    UPDATE public.inv_funding SET status='published',published_at=now(),updated_at=now() WHERE id=f.id;
  ELSE
    v_status:=CASE _action WHEN 'review' THEN 'under_review' WHEN 'request_info' THEN 'information_required' WHEN 'recommend' THEN 'approval_pending' WHEN 'pause' THEN 'paused' ELSE NULL END;
    IF v_status IS NULL THEN RAISE EXCEPTION 'Unknown action'; END IF;
    UPDATE public.inv_funding SET status=v_status,updated_at=now() WHERE id=f.id;
  END IF;
  PERFORM public.inv_log(f.id,NULL,'rm_funding_'||_action,'{}'::jsonb);
END;
$function$$riloyd_fn_243$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_rm_funding(_funding uuid, _action text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_rm_funding: %', SQLERRM; END;
END $riloyd_do_243$;
DO $riloyd_do_244$ DECLARE d text := $riloyd_fn_244$CREATE OR REPLACE FUNCTION public.inv_save_cap_table(_funding uuid, _entries jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.inv_funding%ROWTYPE; item jsonb; total numeric:=0;
BEGIN
  SELECT * INTO f FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid();
  IF f.id IS NULL THEN RAISE EXCEPTION 'Funding application not found'; END IF;
  IF f.status NOT IN ('draft','information_required','rejected') THEN RAISE EXCEPTION 'Cap table is locked while this application is under review'; END IF;
  IF jsonb_typeof(_entries)<>'array' OR jsonb_array_length(_entries)<1 OR jsonb_array_length(_entries)>100 THEN RAISE EXCEPTION 'Add between 1 and 100 shareholders'; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(_entries) LOOP
    IF length(trim(COALESCE(item->>'holder_name','')))<2 OR item->>'holder_type' NOT IN ('founder','team','esop','investor','other') OR COALESCE((item->>'shares')::numeric,0)<=0 THEN RAISE EXCEPTION 'Every shareholder needs a name, valid type and positive shares'; END IF;
    total:=total+(item->>'shares')::numeric;
  END LOOP;
  IF total<=0 OR total>1000000000000 THEN RAISE EXCEPTION 'Enter a valid total share count'; END IF;
  DELETE FROM public.inv_cap_table_entries WHERE funding_id=_funding;
  INSERT INTO public.inv_cap_table_entries(funding_id,holder_name,holder_type,shares)
  SELECT _funding,trim(value->>'holder_name'),value->>'holder_type',(value->>'shares')::numeric FROM jsonb_array_elements(_entries);
  PERFORM public.inv_log(_funding,NULL,'cap_table_saved',jsonb_build_object('holders',jsonb_array_length(_entries),'shares',total));
END;
$function$$riloyd_fn_244$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_save_cap_table(_funding uuid, _entries jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_save_cap_table: %', SQLERRM; END;
END $riloyd_do_244$;
DO $riloyd_do_245$ DECLARE d text := $riloyd_fn_245$CREATE OR REPLACE FUNCTION public.inv_save_funding(_input jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid:=auth.uid(); v_client public.venture_clients%ROWTYPE; v_id uuid:=NULLIF(_input->>'id','')::uuid; v_existing public.inv_funding%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_client FROM public.venture_clients WHERE owner_user_id=v_uid ORDER BY created_at LIMIT 1;
  IF v_client.id IS NULL THEN RAISE EXCEPTION 'Register your company first'; END IF;
  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.inv_funding WHERE id=v_id AND owner_user_id=v_uid FOR UPDATE;
    IF v_existing.id IS NULL THEN RAISE EXCEPTION 'Funding application not found'; END IF;
    IF v_existing.status NOT IN ('draft','information_required','rejected') THEN RAISE EXCEPTION 'This application is already under review'; END IF;
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.inv_funding(client_id,owner_user_id,startup_name,registration_id,industry,stage,location,overview,profile,pitch_deck,funding_required,minimum_investment,maximum_investment,equity_min,equity_max,proposed_valuation,investment_type)
    VALUES(v_client.id,v_uid,COALESCE(NULLIF(_input->>'startup_name',''),v_client.name),COALESCE(NULLIF(_input->>'registration_id',''),v_client.cin),NULLIF(_input->>'industry',''),NULLIF(_input->>'stage',''),NULLIF(_input->>'location',''),NULLIF(_input->>'overview',''),COALESCE(_input->'profile','{}'::jsonb),COALESCE(_input->'pitch_deck',v_client.pitch_deck,'{}'::jsonb),COALESCE(NULLIF(_input->>'funding_required','')::numeric,0),COALESCE(NULLIF(_input->>'minimum_investment','')::numeric,0),COALESCE(NULLIF(_input->>'maximum_investment','')::numeric,0),NULLIF(_input->>'equity_min','')::numeric,NULLIF(_input->>'equity_max','')::numeric,COALESCE(NULLIF(_input->>'proposed_valuation','')::numeric,0),NULLIF(_input->>'investment_type','')) RETURNING id INTO v_id;
  ELSE
    UPDATE public.inv_funding SET startup_name=COALESCE(NULLIF(_input->>'startup_name',''),startup_name),registration_id=NULLIF(_input->>'registration_id',''),industry=NULLIF(_input->>'industry',''),stage=NULLIF(_input->>'stage',''),location=NULLIF(_input->>'location',''),overview=NULLIF(_input->>'overview',''),profile=COALESCE(_input->'profile',profile),pitch_deck=COALESCE(_input->'pitch_deck',pitch_deck),funding_required=COALESCE(NULLIF(_input->>'funding_required','')::numeric,funding_required),minimum_investment=COALESCE(NULLIF(_input->>'minimum_investment','')::numeric,minimum_investment),maximum_investment=COALESCE(NULLIF(_input->>'maximum_investment','')::numeric,maximum_investment),equity_min=NULLIF(_input->>'equity_min','')::numeric,equity_max=NULLIF(_input->>'equity_max','')::numeric,proposed_valuation=COALESCE(NULLIF(_input->>'proposed_valuation','')::numeric,proposed_valuation),investment_type=NULLIF(_input->>'investment_type',''),status='draft',updated_at=now() WHERE id=v_id;
  END IF;
  PERFORM public.inv_log(v_id,NULL,'funding_saved',jsonb_build_object('startup',COALESCE(NULLIF(_input->>'startup_name',''),v_client.name)));
  RETURN v_id;
END;
$function$$riloyd_fn_245$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_save_funding(_input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_save_funding: %', SQLERRM; END;
END $riloyd_do_245$;
DO $riloyd_do_246$ DECLARE d text := $riloyd_fn_246$CREATE OR REPLACE FUNCTION public.inv_set_pitch_video(_funding uuid, _path text, _name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.inv_funding%ROWTYPE;
BEGIN
  SELECT * INTO f FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid();
  IF f.id IS NULL THEN RAISE EXCEPTION 'Funding application not found'; END IF;
  IF f.status NOT IN ('draft','information_required','rejected','published') THEN RAISE EXCEPTION 'Video cannot be changed during review'; END IF;
  IF _path IS NOT NULL AND (_path !~ ('^'||f.owner_user_id::text||'/funding/'||_funding::text||'/pitch-video/') OR _path !~ '\.(mp4|webm)$') THEN RAISE EXCEPTION 'Upload an MP4 or WebM pitch video in your private funding folder'; END IF;
  UPDATE public.inv_funding SET pitch_video_path=_path,pitch_video_name=CASE WHEN _path IS NULL THEN NULL ELSE NULLIF(trim(_name),'pitch-video') END,updated_at=now() WHERE id=_funding;
  PERFORM public.inv_log(_funding,NULL,CASE WHEN _path IS NULL THEN 'pitch_video_removed' ELSE 'pitch_video_uploaded' END,'{}'::jsonb);
END;
$function$$riloyd_fn_246$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_set_pitch_video(_funding uuid, _path text, _name text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_set_pitch_video: %', SQLERRM; END;
END $riloyd_do_246$;
DO $riloyd_do_247$ DECLARE d text := $riloyd_fn_247$CREATE OR REPLACE FUNCTION public.inv_startup_bid_action(_id uuid, _action text, _input jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.inv_bids%ROWTYPE; v_status text;
BEGIN
  SELECT * INTO b FROM public.inv_bids WHERE id=_id FOR UPDATE;
  IF b.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.inv_funding f WHERE f.id=b.funding_id AND f.owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF b.status NOT IN ('startup_review','under_negotiation','counter_offer','clarification_requested','on_hold') THEN RAISE EXCEPTION 'This offer is not open for a startup decision'; END IF;
  IF _action='shortlist' THEN UPDATE public.inv_bids SET shortlisted=NOT shortlisted,updated_at=now() WHERE id=b.id;
  ELSE
    v_status:=CASE _action WHEN 'accept' THEN 'accepted_in_principle' WHEN 'reject' THEN 'rejected' WHEN 'hold' THEN 'on_hold' WHEN 'counter' THEN 'counter_rm_review' WHEN 'clarify' THEN 'clarification_requested' ELSE NULL END;
    IF v_status IS NULL THEN RAISE EXCEPTION 'Unknown action'; END IF;
    IF _action='counter' AND (NULLIF(_input->>'amount','')::numeric IS NULL OR NULLIF(_input->>'amount','')::numeric<=0 OR NULLIF(_input->>'equity','')::numeric IS NULL OR NULLIF(_input->>'equity','')::numeric<=0 OR NULLIF(_input->>'equity','')::numeric>100) THEN RAISE EXCEPTION 'Valid counter amount and equity are required'; END IF;
    UPDATE public.inv_bids SET status=v_status,counter_offer=CASE WHEN _action='counter' THEN _input ELSE counter_offer END,updated_at=now() WHERE id=b.id;
  END IF;
  PERFORM public.inv_log(b.funding_id,b.id,'startup_bid_'||_action,_input);
END;
$function$$riloyd_fn_247$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_startup_bid_action(_id uuid, _action text, _input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_startup_bid_action: %', SQLERRM; END;
END $riloyd_do_247$;
DO $riloyd_do_248$ DECLARE d text := $riloyd_fn_248$CREATE OR REPLACE FUNCTION public.inv_startup_offers(_funding uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY SELECT jsonb_build_object('id',b.id,'deal_code',b.deal_code,'investor_code',i.investor_code,'amount',b.amount,'equity',b.equity,'pre_money',b.pre_money,'post_money',b.post_money,'investment_type',b.investment_type,'conditions',b.conditions,'timeline',b.timeline,'offer_expiry',b.offer_expiry,'status',b.status,'shortlisted',b.shortlisted,'counter_offer',b.counter_offer,'identity_revealed',b.identity_revealed,'created_at',b.created_at,'updated_at',b.updated_at) || CASE WHEN b.identity_revealed AND b.status='deal_closed' THEN jsonb_build_object('investor_name',i.full_name,'investor_organization',i.organization) ELSE '{}'::jsonb END
  FROM public.inv_bids b JOIN public.inv_investors i ON i.user_id=b.investor_user_id WHERE b.funding_id=_funding AND b.status NOT IN ('rm_review','information_required') ORDER BY b.created_at DESC;
END;
$function$$riloyd_fn_248$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_startup_offers(_funding uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_startup_offers: %', SQLERRM; END;
END $riloyd_do_248$;
DO $riloyd_do_249$ DECLARE d text := $riloyd_fn_249$CREATE OR REPLACE FUNCTION public.inv_startup_questions(_funding uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY SELECT jsonb_build_object('id',q.id,'section',q.section,'question',q.question,'answer',q.answer,'question_status',q.question_status,'answer_status',q.answer_status,'created_at',q.created_at) FROM public.inv_questions q WHERE q.funding_id=_funding AND q.question_status='approved' ORDER BY q.created_at;
END;
$function$$riloyd_fn_249$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_startup_questions(_funding uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_startup_questions: %', SQLERRM; END;
END $riloyd_do_249$;
DO $riloyd_do_250$ DECLARE d text := $riloyd_fn_250$CREATE OR REPLACE FUNCTION public.inv_submit_bid(_input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_funding uuid:=NULLIF(_input->>'funding_id','')::uuid; v_amount numeric:=NULLIF(_input->>'amount','')::numeric; v_equity numeric:=NULLIF(_input->>'equity','')::numeric; v_id uuid; v_deal text;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.inv_investors WHERE user_id=auth.uid() AND status='verified') OR NOT EXISTS(SELECT 1 FROM public.inv_funding WHERE id=v_funding AND status='published') THEN RAISE EXCEPTION 'Verified investor and published opportunity required'; END IF;
  IF v_amount IS NULL OR v_amount<=0 OR v_equity IS NULL OR v_equity<=0 OR v_equity>100 THEN RAISE EXCEPTION 'Enter a valid investment amount and equity percentage'; END IF;
  INSERT INTO public.inv_bids(funding_id,investor_user_id,amount,equity,pre_money,post_money,investment_type,conditions,timeline,offer_expiry)
  VALUES(v_funding,auth.uid(),v_amount,v_equity,round((v_amount/(v_equity/100.0))-v_amount,2),round(v_amount/(v_equity/100.0),2),COALESCE(NULLIF(_input->>'investment_type',''),'equity'),NULLIF(_input->>'conditions',''),NULLIF(_input->>'timeline',''),NULLIF(_input->>'offer_expiry','')::date) RETURNING id,deal_code INTO v_id,v_deal;
  PERFORM public.inv_log(v_funding,v_id,'bid_submitted',jsonb_build_object('deal_code',v_deal,'amount',v_amount,'equity',v_equity));
  RETURN jsonb_build_object('id',v_id,'deal_code',v_deal,'status','rm_review');
END;
$function$$riloyd_fn_250$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_submit_bid(_input jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_submit_bid: %', SQLERRM; END;
END $riloyd_do_250$;
DO $riloyd_do_251$ DECLARE d text := $riloyd_fn_251$CREATE OR REPLACE FUNCTION public.inv_submit_funding(_funding uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.inv_funding%ROWTYPE; v_rm uuid;
BEGIN
  SELECT * INTO f FROM public.inv_funding WHERE id=_funding AND owner_user_id=auth.uid() FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'Funding application not found'; END IF;
  IF f.status NOT IN ('draft','information_required','rejected') THEN RAISE EXCEPTION 'Already submitted'; END IF;
  IF f.funding_required<=0 OR length(trim(COALESCE(f.overview,'')))<20 OR f.pitch_deck='{}'::jsonb THEN RAISE EXCEPTION 'Complete funding amount, business overview and pitch deck first'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.inv_documents d WHERE d.funding_id=f.id) THEN RAISE EXCEPTION 'Add at least one investment document first'; END IF;
  SELECT m.user_id INTO v_rm FROM public.crm_memberships m WHERE m.active AND m.role<>'support'
    ORDER BY (SELECT count(*) FROM public.inv_funding x WHERE x.rm_user_id=m.user_id AND x.status NOT IN ('closed','rejected','withdrawn')),m.created_at LIMIT 1;
  UPDATE public.inv_funding SET status=CASE WHEN v_rm IS NULL THEN 'submitted' ELSE 'rm_review' END,rm_user_id=COALESCE(f.rm_user_id,v_rm),updated_at=now() WHERE id=f.id;
  PERFORM public.inv_log(f.id,NULL,'funding_submitted',jsonb_build_object('rm_assigned',v_rm IS NOT NULL));
END;
$function$$riloyd_fn_251$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_submit_funding(_funding uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_submit_funding: %', SQLERRM; END;
END $riloyd_do_251$;
DO $riloyd_do_252$ DECLARE d text := $riloyd_fn_252$CREATE OR REPLACE FUNCTION public.inv_support_overview()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.c_department_access('support') AND NOT public.inv_is_admin() THEN RAISE EXCEPTION 'Support access required'; END IF;
  RETURN QUERY SELECT jsonb_build_object('id',f.id,'startup_name',f.startup_name,'industry',f.industry,'status',f.status,'verification_status',f.verification_status,'updated_at',f.updated_at,'pending_questions',(SELECT count(*) FROM public.inv_questions q WHERE q.funding_id=f.id AND (q.question_status='rm_review' OR q.answer_status='rm_review')),'active_bids',(SELECT count(*) FROM public.inv_bids b WHERE b.funding_id=f.id AND b.status NOT IN ('rejected','withdrawn','deal_closed'))) FROM public.inv_funding f ORDER BY f.updated_at DESC;
END;
$function$$riloyd_fn_252$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.inv_support_overview()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function inv_support_overview: %', SQLERRM; END;
END $riloyd_do_252$;
DO $riloyd_do_253$ DECLARE d text := $riloyd_fn_253$CREATE OR REPLACE FUNCTION public.is_active_employee(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = 'admin')
    OR EXISTS (SELECT 1 FROM public.education_staff_access s WHERE s.user_id = _uid AND s.active)
    OR EXISTS (SELECT 1 FROM public.crm_memberships m WHERE m.user_id = _uid AND m.active))
$function$$riloyd_fn_253$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.is_active_employee(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function is_active_employee: %', SQLERRM; END;
END $riloyd_do_253$;
DO $riloyd_do_254$ DECLARE d text := $riloyd_fn_254$CREATE OR REPLACE FUNCTION public.is_active_rm_or_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.crm_memberships
      WHERE user_id = auth.uid() AND active = true
    );
$function$$riloyd_fn_254$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.is_active_rm_or_admin()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function is_active_rm_or_admin: %', SQLERRM; END;
END $riloyd_do_254$;
DO $riloyd_do_255$ DECLARE d text := $riloyd_fn_255$CREATE OR REPLACE FUNCTION public.is_linked_volunteer(_uid uuid, _active_only boolean DEFAULT true)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteers v WHERE v.user_id = _uid AND (NOT _active_only OR v.status = 'active'))
$function$$riloyd_fn_255$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.is_linked_volunteer(_uid uuid, _active_only boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function is_linked_volunteer: %', SQLERRM; END;
END $riloyd_do_255$;
DO $riloyd_do_256$ DECLARE d text := $riloyd_fn_256$CREATE OR REPLACE FUNCTION public.is_staff_member(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid IS NOT NULL AND (
    public.has_role(_uid, 'admin') OR public.has_role(_uid, 'moderator')
    OR EXISTS (SELECT 1 FROM public.crm_memberships m WHERE m.user_id = _uid AND m.active)
    OR EXISTS (SELECT 1 FROM public.department_staff d WHERE d.user_id = _uid AND d.active)
    OR EXISTS (SELECT 1 FROM public.education_staff_access e WHERE e.user_id = _uid AND e.active))
$function$$riloyd_fn_256$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.is_staff_member(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function is_staff_member: %', SQLERRM; END;
END $riloyd_do_256$;
DO $riloyd_do_257$ DECLARE d text := $riloyd_fn_257$CREATE OR REPLACE FUNCTION public.issue_ack_number(_form text, _state text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _serial integer; _initial integer; _table text; _column text; _maximum integer; _name text;
BEGIN
  _name := CASE _form WHEN '01' THEN 'Scholarship' WHEN '02' THEN 'Young Innovators' WHEN '03' THEN 'Funding Programme'
    WHEN '04' THEN 'Foundation' WHEN '05' THEN 'Registration' WHEN '06' THEN 'Enquiry' END;
  IF _name IS NULL THEN RAISE EXCEPTION 'Unknown form code for acknowledgement number'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('acknowledgement:' || _form));
  IF NOT EXISTS (SELECT 1 FROM public.ack_form_counters WHERE form_code = _form) THEN
    _initial := 0;
    FOR _table, _column IN SELECT c.table_name, c.column_name FROM information_schema.columns c WHERE c.table_schema='public' AND c.column_name IN ('ack_number','acknowledgement_number','acknowledgement_no') LOOP
      EXECUTE format('SELECT coalesce(max(right(%1$I,5)::integer),0) FROM public.%2$I WHERE %1$I ~ ''^[0-9]{15}$'' AND substring(%1$I FROM 9 FOR 2) = $1', _column, _table) INTO _maximum USING _form;
      _initial := greatest(_initial, _maximum);
    END LOOP;
    INSERT INTO public.ack_form_counters(form_code, form_name, last_serial) VALUES (_form, _name, _initial) ON CONFLICT (form_code) DO NOTHING;
  END IF;
  UPDATE public.ack_form_counters SET last_serial = last_serial + 1 WHERE form_code = _form AND last_serial < 99999 RETURNING last_serial INTO _serial;
  IF _serial IS NULL THEN RAISE EXCEPTION 'Acknowledgement series exhausted; contact the Foundation team'; END IF;
  RETURN to_char(now() AT TIME ZONE 'Asia/Kolkata','YYMMDD') || public.ack_state_code(_state) || _form || lpad(_serial::text,5,'0');
END $function$$riloyd_fn_257$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.issue_ack_number(_form text, _state text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function issue_ack_number: %', SQLERRM; END;
END $riloyd_do_257$;
DO $riloyd_do_258$ DECLARE d text := $riloyd_fn_258$CREATE OR REPLACE FUNCTION public.job_role_apply(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.job_role_changes; m public.crm_memberships; need text; mgr uuid; bad int;
BEGIN
 SELECT * INTO c FROM public.job_role_changes WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Role change not found'; END IF;
 IF public.job_role_current(c.user_id,c.track,c.department) IS DISTINCT FROM c.from_role THEN RAISE EXCEPTION 'This person''s role changed after the request. Please ask again.'; END IF;
 IF c.track='sales' THEN
  SELECT * INTO m FROM public.crm_memberships WHERE user_id=c.user_id FOR UPDATE;
  need := public.crm_senior_role(c.to_role);
  IF need IS NULL THEN mgr := NULL;
  ELSE
   mgr := coalesce(c.new_manager, m.manager_id);
   IF mgr IS NULL OR mgr=c.user_id OR NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id=mgr AND active AND role=need) THEN
    RAISE EXCEPTION 'Choose who they will report to: an active %', need;
   END IF;
   IF c.user_id = ANY(public.crm_upline(mgr)) THEN RAISE EXCEPTION 'This would make a loop in the reporting line'; END IF;
  END IF;
  SELECT count(*) INTO bad FROM public.crm_memberships t WHERE t.manager_id=c.user_id AND t.active AND public.crm_senior_role(t.role) IS DISTINCT FROM c.to_role;
  IF bad>0 THEN RAISE EXCEPTION 'Move their % team member(s) to another manager first (Admin → Sales team), then change the role.', bad; END IF;
  UPDATE public.crm_memberships SET role=c.to_role, manager_id=mgr WHERE user_id=c.user_id;
  UPDATE public.crm_employee_profiles SET designation = c.to_role WHERE user_id=c.user_id;
 ELSE
  UPDATE public.department_staff SET level=CASE WHEN c.to_role='executive' THEN 'executive' ELSE 'manager' END, senior=(c.to_role='senior_manager'), updated_at=now()
  WHERE user_id=c.user_id AND department=c.department;
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,details)
 VALUES(auth.uid(),'job_role_'||c.direction,'job_role_changes',c.user_id::text,jsonb_build_object('code',c.code,'track',c.track,'department',c.department,'from',c.from_role,'to',c.to_role,'manager',mgr,'requested_by',c.requested_by));
 INSERT INTO public.notifications(user_id,title,body,link)
 VALUES(c.user_id, CASE WHEN c.direction='promotion' THEN 'Congratulations: you are promoted' ELSE 'Your job role has changed' END, initcap(replace(c.from_role,'_',' '))||' → '||initcap(replace(c.to_role,'_',' ')), '/login');
END $function$$riloyd_fn_258$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_apply(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_apply: %', SQLERRM; END;
END $riloyd_do_258$;
DO $riloyd_do_259$ DECLARE d text := $riloyd_fn_259$CREATE OR REPLACE FUNCTION public.job_role_change_decide(_id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.job_role_changes;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only Admin can approve job role changes'; END IF;
 SELECT * INTO c FROM public.job_role_changes WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'pending' THEN RAISE EXCEPTION 'This request is no longer waiting'; END IF;
 IF _approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;
 IF _approve THEN PERFORM public.job_role_apply(c.id); END IF;
 UPDATE public.job_role_changes SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by=auth.uid(), decided_at=now(), decision_note=left(btrim(coalesce(_note,'')),1000) WHERE id=c.id;
 INSERT INTO public.notifications(user_id,title,body,link)
 VALUES(c.requested_by,'Job role change '||CASE WHEN _approve THEN 'approved' ELSE 'rejected' END||': '||c.code, public.c_staff_name(c.user_id)||': '||c.from_role||' → '||c.to_role, '/hr');
 RETURN jsonb_build_object('code',c.code,'status',CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,'direction',c.direction);
END $function$$riloyd_fn_259$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_change_decide(_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_change_decide: %', SQLERRM; END;
END $riloyd_do_259$;
DO $riloyd_do_260$ DECLARE d text := $riloyd_fn_260$CREATE OR REPLACE FUNCTION public.job_role_change_request(_user uuid, _track text, _department text, _to_role text, _reason text, _manager uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE is_admin boolean; cur text; dir text; rid uuid; rcode text; dept text;
BEGIN
 IF NOT public.hr_staff() THEN RAISE EXCEPTION 'Admin or HR access required'; END IF;
 is_admin := public.has_role(auth.uid(),'admin');
 IF _user=auth.uid() AND NOT is_admin THEN RAISE EXCEPTION 'You cannot change your own job role'; END IF;
 IF _track NOT IN ('sales','department') THEN RAISE EXCEPTION 'Unknown role type'; END IF;
 dept := CASE WHEN _track='department' THEN _department END;
 IF _track='department' AND dept IS NULL THEN RAISE EXCEPTION 'Choose the department'; END IF;
 IF char_length(btrim(coalesce(_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Write a reason (5–1000 characters)'; END IF;
 cur := public.job_role_current(_user,_track,dept);
 IF cur IS NULL THEN RAISE EXCEPTION 'This person has no active role here'; END IF;
 IF public.job_role_rank(_track,_to_role) IS NULL THEN RAISE EXCEPTION 'Choose a valid new role'; END IF;
 IF _to_role=cur THEN RAISE EXCEPTION 'The new role is the same as the current role'; END IF;
 dir := CASE WHEN public.job_role_rank(_track,_to_role) > public.job_role_rank(_track,cur) THEN 'promotion' ELSE 'demotion' END;
 IF EXISTS (SELECT 1 FROM public.job_role_changes WHERE user_id=_user AND track=_track AND coalesce(department,'')=coalesce(dept,'') AND status='pending') THEN
  RAISE EXCEPTION 'A role change for this person is already waiting for Admin approval';
 END IF;
 INSERT INTO public.job_role_changes(user_id,track,department,from_role,to_role,new_manager,direction,reason,requested_by)
 VALUES(_user,_track,dept,cur,_to_role,CASE WHEN _track='sales' THEN _manager END,dir,btrim(_reason),auth.uid()) RETURNING id, code INTO rid, rcode;
 IF is_admin THEN
  PERFORM public.job_role_apply(rid);
  UPDATE public.job_role_changes SET status='approved',decided_by=auth.uid(),decided_at=now(),decision_note='Applied by Admin' WHERE id=rid;
  RETURN jsonb_build_object('code',rcode,'status','approved','direction',dir);
 END IF;
 INSERT INTO public.notifications(user_id,title,body,link)
 SELECT r.user_id,'Job role change needs approval: '||rcode, public.c_staff_name(_user)||': '||cur||' → '||_to_role, '/admin'
 FROM public.user_roles r WHERE r.role='admin';
 RETURN jsonb_build_object('code',rcode,'status','pending','direction',dir);
END $function$$riloyd_fn_260$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_change_request(_user uuid, _track text, _department text, _to_role text, _reason text, _manager uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_change_request: %', SQLERRM; END;
END $riloyd_do_260$;
DO $riloyd_do_261$ DECLARE d text := $riloyd_fn_261$CREATE OR REPLACE FUNCTION public.job_role_current(_user uuid, _track text, _department text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN _track='sales' THEN (SELECT m.role FROM public.crm_memberships m WHERE m.user_id=_user AND m.active AND (m.requested_by IS NULL OR m.verified_at IS NOT NULL) AND public.crm_rank(m.role) IS NOT NULL)
              ELSE (SELECT CASE WHEN d.level='manager' AND d.senior THEN 'senior_manager' ELSE d.level END FROM public.department_staff d WHERE d.user_id=_user AND d.department=_department AND d.active) END
$function$$riloyd_fn_261$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_current(_user uuid, _track text, _department text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_current: %', SQLERRM; END;
END $riloyd_do_261$;
DO $riloyd_do_262$ DECLARE d text := $riloyd_fn_262$CREATE OR REPLACE FUNCTION public.job_role_people()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.hr_staff() THEN RAISE EXCEPTION 'Admin or HR access required'; END IF;
 RETURN jsonb_build_object(
  'sales', coalesce((SELECT jsonb_agg(jsonb_build_object('userId',m.user_id,'name',coalesce(public.c_staff_name(m.user_id),'Staff'),'role',m.role,'managerId',m.manager_id,
     'managerName',public.c_staff_name(m.manager_id),'teamCount',(SELECT count(*) FROM public.crm_memberships t WHERE t.manager_id=m.user_id AND t.active)) ORDER BY public.crm_rank(m.role), m.user_id)
    FROM public.crm_memberships m WHERE m.active AND (m.requested_by IS NULL OR m.verified_at IS NOT NULL) AND public.crm_rank(m.role) IS NOT NULL),'[]'::jsonb),
  'departments', coalesce((SELECT jsonb_agg(jsonb_build_object('userId',d.user_id,'name',coalesce(public.c_staff_name(d.user_id),'Staff'),'department',d.department,
     'role',CASE WHEN d.level='manager' AND d.senior THEN 'senior_manager' ELSE d.level END) ORDER BY d.department, d.user_id)
    FROM public.department_staff d WHERE d.active),'[]'::jsonb));
END $function$$riloyd_fn_262$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_people()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_people: %', SQLERRM; END;
END $riloyd_do_262$;
DO $riloyd_do_263$ DECLARE d text := $riloyd_fn_263$CREATE OR REPLACE FUNCTION public.job_role_rank(_track text, _role text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN _track='sales' THEN CASE _role WHEN 'JBDE' THEN 1 WHEN 'BDE' THEN 2 WHEN 'BDM' THEN 3 WHEN 'ASM' THEN 4 WHEN 'SM' THEN 5 WHEN 'SSM' THEN 6 END
              WHEN _track='department' THEN CASE _role WHEN 'executive' THEN 1 WHEN 'manager' THEN 2 WHEN 'senior_manager' THEN 3 END END
$function$$riloyd_fn_263$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.job_role_rank(_track text, _role text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function job_role_rank: %', SQLERRM; END;
END $riloyd_do_263$;
DO $riloyd_do_264$ DECLARE d text := $riloyd_fn_264$CREATE OR REPLACE FUNCTION public.json_text_list(_value jsonb)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE jsonb_typeof(_value)
    WHEN 'array' THEN ARRAY(SELECT public.people_profile_safe_text(x) FROM jsonb_array_elements_text(_value) x WHERE btrim(x) <> '' LIMIT 12)
    WHEN 'string' THEN ARRAY(SELECT public.people_profile_safe_text(x) FROM unnest(string_to_array(_value #>> '{}', ',')) x WHERE btrim(x) <> '' LIMIT 12)
    ELSE '{}'::text[] END
$function$$riloyd_fn_264$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.json_text_list(_value jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function json_text_list: %', SQLERRM; END;
END $riloyd_do_264$;
DO $riloyd_do_265$ DECLARE d text := $riloyd_fn_265$CREATE OR REPLACE FUNCTION public.lead_claim_verifier()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin') OR coalesce(public.c_department_access('support'), false)
$function$$riloyd_fn_265$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.lead_claim_verifier()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function lead_claim_verifier: %', SQLERRM; END;
END $riloyd_do_265$;
DO $riloyd_do_266$ DECLARE d text := $riloyd_fn_266$CREATE OR REPLACE FUNCTION public.leave_summary()
 RETURNS TABLE(leave_type text, label text, allowed numeric, used numeric, pending numeric, available numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
RETURN QUERY SELECT l.leave_type,l.label,l.days_per_year,coalesce(sum(r.days) FILTER(WHERE r.status='approved'),0),coalesce(sum(r.days) FILTER(WHERE r.status='pending'),0),greatest(0,l.days_per_year-coalesce(sum(r.days) FILTER(WHERE r.status IN ('approved','pending')),0)) FROM leave_policies l LEFT JOIN requests r ON r.type='leave' AND r.applicant_id=auth.uid() AND r.details->>'leave_type'=l.leave_type AND extract(year FROM r.from_date)=extract(year FROM current_date) GROUP BY l.leave_type,l.label,l.days_per_year,l.sort_order ORDER BY l.sort_order; END;
$function$$riloyd_fn_266$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.leave_summary()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function leave_summary: %', SQLERRM; END;
END $riloyd_do_266$;
DO $riloyd_do_267$ DECLARE d text := $riloyd_fn_267$CREATE OR REPLACE FUNCTION public.letter_category_parent_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.parent_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.letter_gard_categories p
       WHERE p.id = NEW.parent_id AND p.parent_id IS NULL AND p.active AND p.id <> NEW.id
     ) THEN
    RAISE EXCEPTION 'Choose an active parent category first';
  END IF;
  IF NEW.parent_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.letter_gard_categories c WHERE c.parent_id = NEW.id) THEN
    RAISE EXCEPTION 'A parent category cannot become a subcategory';
  END IF;
  IF position(' / ' in NEW.name) > 0 THEN
    RAISE EXCEPTION 'Category names cannot contain / separators';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_267$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_category_parent_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_category_parent_guard: %', SQLERRM; END;
END $riloyd_do_267$;
DO $riloyd_do_268$ DECLARE d text := $riloyd_fn_268$CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.letter_gard_letters; y integer; n bigint; suffix text; s public.letter_gard_settings; cat text;
BEGIN
  IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
  SELECT * INTO r FROM public.letter_gard_letters WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
  IF _action = 'submit' THEN
    IF r.status <> 'draft' OR (r.created_by <> auth.uid() AND NOT public.letter_gard_admin()) THEN
      RAISE EXCEPTION 'Only the creator or Admin can submit a draft';
    END IF;
    UPDATE public.letter_gard_letters SET status = 'pending' WHERE id = _id;
  ELSIF _action = 'approve' THEN
    IF NOT public.letter_gard_admin() OR r.status <> 'pending' THEN
      RAISE EXCEPTION 'Only Admin can approve a pending letter';
    END IF;
    SELECT * INTO s FROM public.letter_gard_settings WHERE id;
    IF NOT FOUND THEN
      s.org_prefix := 'RILOYD'; s.outgoing_code := 'OUT'; s.incoming_code := 'IN'; s.reference_code := 'REF';
    END IF;
    SELECT nullif(concat_ws('/', nullif(p.code, ''), nullif(c.code, '')), '') INTO cat
    FROM public.letter_gard_categories p
    LEFT JOIN public.letter_gard_categories c
      ON c.parent_id = p.id AND c.active AND lower(c.name) = lower(split_part(r.category, ' / ', 2))
    WHERE p.parent_id IS NULL AND p.active AND lower(p.name) = lower(split_part(r.category, ' / ', 1))
    LIMIT 1;
    y := extract(year FROM now() AT TIME ZONE 'Asia/Kolkata');
    INSERT INTO public.letter_gard_counters(year, serial) VALUES (y, 1)
      ON CONFLICT (year) DO UPDATE SET serial = letter_gard_counters.serial + 1
      RETURNING serial INTO n;
    suffix := coalesce(cat || '/', '') || y::text || '/' || lpad(n::text, greatest(6, length(n::text)), '0');
    UPDATE public.letter_gard_letters
      SET status = 'approved', approved_by = auth.uid(), approved_at = now(),
          letter_number = s.org_prefix || '/' || CASE WHEN r.direction = 'incoming' THEN s.incoming_code ELSE s.outgoing_code END || '/' || suffix,
          reference_number = s.org_prefix || '/' || s.reference_code || '/' || suffix,
          note = _note
      WHERE id = _id;
  ELSIF _action IN ('reject', 'revoke') THEN
    IF NOT public.letter_gard_admin() OR (CASE WHEN _action = 'reject' THEN r.status <> 'pending' ELSE r.status <> 'approved' END) THEN
      RAISE EXCEPTION 'Only Admin can reject pending or revoke approved letters';
    END IF;
    IF length(trim(_note)) = 0 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE public.letter_gard_letters
      SET status = CASE WHEN _action = 'reject' THEN 'rejected' ELSE 'revoked' END,
          note = left(_note, 2000)
      WHERE id = _id;
  ELSIF _action = 'dispatch' THEN
    IF r.direction <> 'outgoing' OR r.status <> 'approved' OR length(trim(_note)) = 0 THEN
      RAISE EXCEPTION 'Only approved outgoing letters can be dispatched; enter the dispatch mode';
    END IF;
    UPDATE public.letter_gard_letters SET dispatch_mode = left(_note, 150), dispatched_at = now() WHERE id = _id;
  ELSE
    RAISE EXCEPTION 'Invalid action';
  END IF;
  INSERT INTO public.letter_gard_events(letter_id, actor, action, note) VALUES (_id, auth.uid(), _action, left(_note, 2000));
END $function$$riloyd_fn_268$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_act(_id uuid, _action text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_act: %', SQLERRM; END;
END $riloyd_do_268$;
DO $riloyd_do_269$ DECLARE d text := $riloyd_fn_269$CREATE OR REPLACE FUNCTION public.letter_gard_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin');
$function$$riloyd_fn_269$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_admin()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_admin: %', SQLERRM; END;
END $riloyd_do_269$;
DO $riloyd_do_270$ DECLARE d text := $riloyd_fn_270$CREATE OR REPLACE FUNCTION public.letter_gard_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND (public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department IN ('hr','accounts','finance')) OR EXISTS(SELECT 1 FROM public.letter_gard_access WHERE user_id=auth.uid() AND active));
$function$$riloyd_fn_270$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_allowed()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_allowed: %', SQLERRM; END;
END $riloyd_do_270$;
DO $riloyd_do_271$ DECLARE d text := $riloyd_fn_271$CREATE OR REPLACE FUNCTION public.letter_gard_analytics(_since date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE summary jsonb; timeline jsonb; recent jsonb;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 WITH visible AS (SELECT * FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters'))
 SELECT jsonb_build_object('letter_generated',count(*) FILTER(WHERE kind='letter_generated'),'letter_approval',count(*) FILTER(WHERE kind='letter_approval'),'letter_revocation',count(*) FILTER(WHERE kind='letter_revocation'),'approval_change',count(*) FILTER(WHERE kind='approval_change'),'approval_revocation',count(*) FILTER(WHERE kind='approval_revocation'),'target_revocation',count(*) FILTER(WHERE kind='target_revocation')) INTO summary FROM visible;
 SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') INTO timeline FROM (SELECT (occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS day,kind,count(*) total FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') GROUP BY 1,2) x;
 SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM (SELECT id,kind,source_id,occurred_at,details FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') ORDER BY occurred_at DESC LIMIT 100) x;
 RETURN jsonb_build_object('counts',summary,'timeline',timeline,'recent',recent,'admin',public.letter_gard_admin());
END $function$$riloyd_fn_271$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_analytics(_since date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_analytics: %', SQLERRM; END;
END $riloyd_do_271$;
DO $riloyd_do_272$ DECLARE d text := $riloyd_fn_272$CREATE OR REPLACE FUNCTION public.letter_gard_attach(_id uuid, _path text, _name text, _type text, _size bigint, _kind text DEFAULT 'attachment'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.letter_gard_letters;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 SELECT * INTO l FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR split_part(_path,'/',1)<>_id::text OR _path LIKE '%..%' OR _path LIKE '%\\%' THEN RAISE EXCEPTION 'Invalid letter file'; END IF;
 IF _kind='attachment' AND l.status NOT IN ('draft','rejected') THEN RAISE EXCEPTION 'Issued letter attachments are locked'; END IF;
 IF _kind NOT IN ('attachment','generated_pdf') OR length(trim(coalesce(_name,'')))=0 THEN RAISE EXCEPTION 'Invalid attachment'; END IF;
 INSERT INTO public.letter_gard_files(letter_id,path,file_name,file_type,size_bytes,kind,artifact_state,created_by) VALUES(_id,_path,left(_name,250),left(_type,100),_size,_kind,l.status,auth.uid());
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'file_attached',left(_name,250));
END $function$$riloyd_fn_272$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_attach(_id uuid, _path text, _name text, _type text, _size bigint, _kind text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_attach: %', SQLERRM; END;
END $riloyd_do_272$;
DO $riloyd_do_273$ DECLARE d text := $riloyd_fn_273$CREATE OR REPLACE FUNCTION public.letter_gard_files_for(_id uuid)
 RETURNS SETOF letter_gard_files
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_files WHERE letter_id=_id ORDER BY created_at DESC;
END $function$$riloyd_fn_273$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_files_for(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_files_for: %', SQLERRM; END;
END $riloyd_do_273$;
DO $riloyd_do_274$ DECLARE d text := $riloyd_fn_274$CREATE OR REPLACE FUNCTION public.letter_gard_grant(_email text, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid;
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can manage access'; END IF;
 SELECT id INTO uid FROM auth.users WHERE lower(email)=lower(trim(_email));
 IF uid IS NULL THEN RAISE EXCEPTION 'No existing login with this email'; END IF;
 IF _active AND NOT EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.crm_memberships WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND role::text='admin') THEN RAISE EXCEPTION 'Give this login employee/department access first'; END IF;
 INSERT INTO public.letter_gard_access(user_id,granted_by,active) VALUES(uid,auth.uid(),_active) ON CONFLICT(user_id) DO UPDATE SET active=_active,granted_by=auth.uid();
END $function$$riloyd_fn_274$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_grant(_email text, _active boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_grant: %', SQLERRM; END;
END $riloyd_do_274$;
DO $riloyd_do_275$ DECLARE d text := $riloyd_fn_275$CREATE OR REPLACE FUNCTION public.letter_gard_hr()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department='hr');
$function$$riloyd_fn_275$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_hr()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_hr: %', SQLERRM; END;
END $riloyd_do_275$;
DO $riloyd_do_276$ DECLARE d text := $riloyd_fn_276$CREATE OR REPLACE FUNCTION public.letter_gard_offers()
 RETURNS SETOF letter_gard_letters
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_letters WHERE offer_snapshot IS NOT NULL ORDER BY created_at DESC LIMIT 500;
END $function$$riloyd_fn_276$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_offers()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_offers: %', SQLERRM; END;
END $riloyd_do_276$;
DO $riloyd_do_277$ DECLARE d text := $riloyd_fn_277$CREATE OR REPLACE FUNCTION public.letter_gard_save(_id uuid, _data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.letter_gard_letters; result uuid;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 IF length(trim(coalesce(_data->>'title','')))=0 OR length(coalesce(_data->>'title',''))>250 OR length(trim(coalesce(_data->>'party','')))=0 OR length(coalesce(_data->>'content','')) NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Complete subject, recipient/sender and letter content'; END IF;
 IF _data->>'direction' NOT IN ('incoming','outgoing') THEN RAISE EXCEPTION 'Invalid direction'; END IF;
 IF _data ? 'offer_snapshot' AND _data->'offer_snapshot'<>'null'::jsonb THEN
  IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required for offer letters'; END IF;
  IF _data->>'direction'<>'outgoing' OR coalesce(_data->'offer_snapshot'->>'template_id','') NOT IN ('provisional-bde','sales-bde','social-media-manager') OR jsonb_typeof(_data->'offer_snapshot'->'form') IS DISTINCT FROM 'object' OR jsonb_typeof(_data->'offer_snapshot'->'gross') IS DISTINCT FROM 'number' OR (_data->'offer_snapshot'->>'gross')::numeric NOT BETWEEN 0 AND 10000000 OR length(trim(coalesce(_data->'offer_snapshot'->'form'->>'name','')))=0 THEN RAISE EXCEPTION 'Invalid offer snapshot'; END IF;
  IF octet_length((_data->'offer_snapshot')::text)>50000 OR trim(_data->'offer_snapshot'->'form'->>'name') IS DISTINCT FROM trim(_data->>'party') THEN RAISE EXCEPTION 'Offer name must match its recipient'; END IF;
 END IF;
 IF _id IS NOT NULL THEN
   SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
   IF r.status NOT IN ('draft','rejected') OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can edit an unissued letter'; END IF;
   UPDATE public.letter_gard_letters SET title=trim(_data->>'title'),direction=_data->>'direction',category=coalesce(_data->>'category','General'),letter_type=coalesce(_data->>'letter_type','Letter'),party=trim(_data->>'party'),department=coalesce(_data->>'department',''),issue_date=(_data->>'issue_date')::date,received_date=nullif(_data->>'received_date','')::date,external_reference=coalesce(_data->>'external_reference',''),content=_data->>'content',valid_until=nullif(_data->>'valid_until','')::date,status='draft',note='',offer_snapshot=_data->'offer_snapshot' WHERE id=_id RETURNING id INTO result;
 ELSE
   INSERT INTO public.letter_gard_letters(direction,title,category,letter_type,party,department,issue_date,received_date,external_reference,content,valid_until,created_by,offer_snapshot)
   VALUES(_data->>'direction',trim(_data->>'title'),coalesce(_data->>'category','General'),coalesce(_data->>'letter_type','Letter'),trim(_data->>'party'),coalesce(_data->>'department',''),(_data->>'issue_date')::date,nullif(_data->>'received_date','')::date,coalesce(_data->>'external_reference',''),_data->>'content',nullif(_data->>'valid_until','')::date,auth.uid(),_data->'offer_snapshot') RETURNING id INTO result;
 END IF;
 INSERT INTO public.letter_gard_events(letter_id,actor,action) VALUES(result,auth.uid(),CASE WHEN _id IS NULL THEN 'created' ELSE 'edited' END);
 RETURN result;
END $function$$riloyd_fn_277$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_save(_id uuid, _data jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_save: %', SQLERRM; END;
END $riloyd_do_277$;
DO $riloyd_do_278$ DECLARE d text := $riloyd_fn_278$CREATE OR REPLACE FUNCTION public.letter_gard_search_offers(_query text)
 RETURNS SETOF letter_gard_letters
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q text:=trim(_query);
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 IF length(q) NOT BETWEEN 2 AND 250 THEN RAISE EXCEPTION 'Use 2 to 250 characters'; END IF;
 RETURN QUERY SELECT l.* FROM public.letter_gard_letters l WHERE l.offer_snapshot IS NOT NULL AND
 (strpos(lower(l.party),lower(q))>0 OR strpos(lower(l.title),lower(q))>0 OR strpos(lower(coalesce(l.letter_number,'')),lower(q))>0 OR strpos(lower(coalesce(l.reference_number,'')),lower(q))>0 OR
 to_tsvector('simple',l.party||' '||l.title||' '||l.content) @@ plainto_tsquery('simple',q))
 ORDER BY (strpos(lower(l.party),lower(q))>0) DESC,l.created_at DESC LIMIT 20;
END $function$$riloyd_fn_278$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_search_offers(_query text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_search_offers: %', SQLERRM; END;
END $riloyd_do_278$;
DO $riloyd_do_279$ DECLARE d text := $riloyd_fn_279$CREATE OR REPLACE FUNCTION public.letter_gard_set_signatory(_id uuid, _signatory uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can choose the signing authority'; END IF;
  IF _signatory IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.letter_gard_signatories WHERE id=_signatory AND active) THEN RAISE EXCEPTION 'Signing authority not found'; END IF;
  UPDATE public.letter_gard_letters SET signatory_id=_signatory WHERE id=_id;
  INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'signatory',coalesce(_signatory::text,'issuer'));
END $function$$riloyd_fn_279$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_set_signatory(_id uuid, _signatory uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_set_signatory: %', SQLERRM; END;
END $riloyd_do_279$;
DO $riloyd_do_280$ DECLARE d text := $riloyd_fn_280$CREATE OR REPLACE FUNCTION public.letter_gard_track_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE k text; source uuid; a uuid; d jsonb:='{}';
BEGIN
 IF TG_TABLE_NAME='letter_gard_events' THEN
  source:=NEW.letter_id; a:=NEW.actor;
  k:=CASE NEW.action WHEN 'created' THEN 'letter_generated' WHEN 'approve' THEN 'letter_approval' WHEN 'revoke' THEN 'letter_revocation' END;
 ELSIF TG_TABLE_NAME='critical_changes' THEN
  source:=NEW.id; a:=auth.uid();
  IF NEW.status IS DISTINCT FROM OLD.status THEN
   k:=CASE NEW.status WHEN 'applied' THEN 'approval_change' WHEN 'rejected' THEN 'approval_change' WHEN 'revoked' THEN 'approval_revocation' END;
   d:=jsonb_build_object('status',NEW.status);
  END IF;
 ELSIF TG_TABLE_NAME='crm_target_transfers' THEN
  source:=NEW.id; a:=auth.uid();
  IF OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL THEN k:='target_revocation';d:=jsonb_build_object('amount',OLD.amount,'month',NEW.month); END IF;
 END IF;
 IF k IS NOT NULL THEN INSERT INTO public.letter_gard_activity(kind,source_table,source_id,actor,details) VALUES(k,CASE WHEN TG_TABLE_NAME='letter_gard_events' THEN 'letter_gard_letters' ELSE TG_TABLE_NAME END,source,a,d); END IF;
 RETURN NEW;
END $function$$riloyd_fn_280$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_track_activity()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_track_activity: %', SQLERRM; END;
END $riloyd_do_280$;
DO $riloyd_do_281$ DECLARE d text := $riloyd_fn_281$CREATE OR REPLACE FUNCTION public.letter_gard_workspace()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a boolean:=public.letter_gard_admin(); ok boolean:=public.letter_gard_allowed();
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF NOT ok THEN RETURN jsonb_build_object('allowed',false,'admin',false,'letters','[]'::jsonb,'access','[]'::jsonb); END IF;
 RETURN jsonb_build_object('allowed',true,'admin',a,'hr',public.letter_gard_hr(),'user_id',auth.uid(),'letters',coalesce((SELECT jsonb_agg(t ORDER BY t.created_at DESC) FROM public.letter_gard_letters t),'[]'::jsonb),
 'access',CASE WHEN a THEN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',x.user_id,'full_name',coalesce(u.raw_user_meta_data->>'full_name',u.email),'email',u.email)) FROM public.letter_gard_access x JOIN auth.users u ON u.id=x.user_id WHERE x.active),'[]'::jsonb) ELSE '[]'::jsonb END);
END $function$$riloyd_fn_281$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.letter_gard_workspace()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function letter_gard_workspace: %', SQLERRM; END;
END $riloyd_do_281$;
DO $riloyd_do_282$ DECLARE d text := $riloyd_fn_282$CREATE OR REPLACE FUNCTION public.manpower_client_candidates()
 RETURNS TABLE(client_feedback text, experience_years numeric, full_name text, id uuid, interview_at timestamp with time zone, location text, requirement_id uuid, role_title text, skills text, stage text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT c.client_feedback,c.experience_years,c.full_name,c.id,c.interview_at,c.location,c.requirement_id,r.role_title,c.skills,c.stage FROM manpower_candidates c JOIN manpower_requirements r ON r.id=c.requirement_id WHERE venture_is_owner(c.client_id) AND c.stage NOT IN ('sourced','screened') $function$$riloyd_fn_282$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_client_candidates()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_client_candidates: %', SQLERRM; END;
END $riloyd_do_282$;
DO $riloyd_do_283$ DECLARE d text := $riloyd_fn_283$CREATE OR REPLACE FUNCTION public.manpower_client_decide(_decision text, _id uuid, _feedback text DEFAULT ''::text, _interview_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 IF _decision NOT IN ('selected','rejected','client_interview') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
 UPDATE manpower_candidates SET stage=_decision,client_feedback=_feedback,interview_at=_interview_at WHERE id=_id AND venture_is_owner(client_id) AND stage IN ('shared','client_interview');
 IF NOT FOUND THEN RAISE EXCEPTION 'Candidate not available'; END IF; END $function$$riloyd_fn_283$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_client_decide(_decision text, _id uuid, _feedback text, _interview_at timestamp with time zone)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_client_decide: %', SQLERRM; END;
END $riloyd_do_283$;
DO $riloyd_do_284$ DECLARE d text := $riloyd_fn_284$CREATE OR REPLACE FUNCTION public.manpower_client_deployments()
 RETURNS TABLE(billing_rate numeric, designation text, end_date date, id uuid, replacement_reason text, role_title text, start_date date, status text, worker_code text, worker_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT d.billing_rate,d.designation,d.end_date,d.id,d.replacement_reason,r.role_title,d.start_date,d.status,d.worker_code,d.worker_name FROM manpower_deployments d LEFT JOIN manpower_requirements r ON r.id=d.requirement_id WHERE venture_is_owner(d.client_id) $function$$riloyd_fn_284$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_client_deployments()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_client_deployments: %', SQLERRM; END;
END $riloyd_do_284$;
DO $riloyd_do_285$ DECLARE d text := $riloyd_fn_285$CREATE OR REPLACE FUNCTION public.manpower_client_timesheet(_approve boolean, _id uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 UPDATE manpower_timesheets SET status=CASE WHEN _approve THEN 'client_approved' ELSE 'disputed' END,client_note=_note,approved_at=CASE WHEN _approve THEN now() END WHERE id=_id AND venture_is_owner(client_id) AND status='submitted';
 IF NOT FOUND THEN RAISE EXCEPTION 'Timesheet not available'; END IF; END $function$$riloyd_fn_285$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_client_timesheet(_approve boolean, _id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_client_timesheet: %', SQLERRM; END;
END $riloyd_do_285$;
DO $riloyd_do_286$ DECLARE d text := $riloyd_fn_286$CREATE OR REPLACE FUNCTION public.manpower_generate_invoice(_client uuid, _fee_percent numeric, _month date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE sub numeric; fee numeric; tax numeric; ls jsonb; iid uuid; ino text; BEGIN
 IF NOT venture_can_work(_client) THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF _fee_percent<0 OR _fee_percent>100 THEN RAISE EXCEPTION 'Invalid fee'; END IF;
 PERFORM 1 FROM venture_clients WHERE id=_client FOR UPDATE;
 PERFORM 1 FROM manpower_timesheets WHERE client_id=_client AND month=_month AND status='client_approved' FOR UPDATE;
 SELECT sum(round(d.billing_rate*least(t.present_days,t.working_days)/t.working_days+t.ot_hours*d.ot_rate,2)), jsonb_agg(jsonb_build_object('timesheet_id',t.id,'deployment_id',d.id,'worker_name',d.worker_name,'designation',d.designation,'worker_code',d.worker_code,'present_days',t.present_days,'working_days',t.working_days,'ot_hours',t.ot_hours,'billing_rate',d.billing_rate,'amount',round(d.billing_rate*least(t.present_days,t.working_days)/t.working_days+t.ot_hours*d.ot_rate,2))) INTO sub,ls FROM manpower_timesheets t JOIN manpower_deployments d ON d.id=t.deployment_id WHERE t.client_id=_client AND t.month=_month AND t.status='client_approved';
 IF sub IS NULL THEN RAISE EXCEPTION 'No approved attendance to invoice'; END IF;
 fee=round(sub*_fee_percent/100,2); tax=round((sub+fee)*0.18,2); ino='MP-'||to_char(now(),'YYYYMM')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 INSERT INTO manpower_invoices(client_id,client_name,month,invoice_no,lines,subtotal,service_fee_percent,service_fee,gst_percent,gst,total,created_by) SELECT _client,name,_month,ino,ls,sub,_fee_percent,fee,18,tax,sub+fee+tax,auth.uid() FROM venture_clients WHERE id=_client RETURNING id INTO iid;
 UPDATE manpower_timesheets SET status='invoiced' WHERE client_id=_client AND month=_month AND status='client_approved'; RETURN ino;
END $function$$riloyd_fn_286$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_generate_invoice(_client uuid, _fee_percent numeric, _month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_generate_invoice: %', SQLERRM; END;
END $riloyd_do_286$;
DO $riloyd_do_287$ DECLARE d text := $riloyd_fn_287$CREATE OR REPLACE FUNCTION public.manpower_in_rpc()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$ SELECT current_setting('g3.manpower_rpc',true)='on' $function$$riloyd_fn_287$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_in_rpc()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_in_rpc: %', SQLERRM; END;
END $riloyd_do_287$;
DO $riloyd_do_288$ DECLARE d text := $riloyd_fn_288$CREATE OR REPLACE FUNCTION public.manpower_invoice_action(_action text, _id uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE i manpower_invoices; BEGIN
 SELECT * INTO STRICT i FROM manpower_invoices WHERE id=_id FOR UPDATE;
 IF i.status<>'issued' THEN RAISE EXCEPTION 'Invoice already settled'; END IF;
 IF _action='paid' THEN
 IF NOT (public._work_department('accounts') OR public._work_department('finance')) THEN RAISE EXCEPTION 'Finance access required'; END IF;
 UPDATE manpower_invoices SET status='paid',paid_at=now(),paid_by=auth.uid(),paid_reference=_note WHERE id=_id;
 ELSIF _action='cancel' THEN
 IF NOT venture_can_work(i.client_id) THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF trim(_note)='' THEN RAISE EXCEPTION 'Cancellation reason required'; END IF;
 UPDATE manpower_invoices SET status='cancelled',cancel_reason=_note WHERE id=_id;
 UPDATE manpower_timesheets SET status='client_approved' WHERE id IN(SELECT (x->>'timesheet_id')::uuid FROM jsonb_array_elements(i.lines) x) AND status='invoiced';
 ELSE RAISE EXCEPTION 'Invalid action'; END IF; END $function$$riloyd_fn_288$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_invoice_action(_action text, _id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_invoice_action: %', SQLERRM; END;
END $riloyd_do_288$;
DO $riloyd_do_289$ DECLARE d text := $riloyd_fn_289$CREATE OR REPLACE FUNCTION public.manpower_request_replacement(_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
 IF trim(_reason)='' THEN RAISE EXCEPTION 'Reason required'; END IF;
 UPDATE manpower_deployments SET status='replacement_requested',replacement_reason=_reason WHERE id=_id AND (venture_is_owner(client_id) OR venture_can_work(client_id)) AND status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Deployment not available'; END IF; END $function$$riloyd_fn_289$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.manpower_request_replacement(_id uuid, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function manpower_request_replacement: %', SQLERRM; END;
END $riloyd_do_289$;
DO $riloyd_do_290$ DECLARE d text := $riloyd_fn_290$CREATE OR REPLACE FUNCTION public.meeting_create(_title text, _agenda text, _starts timestamp with time zone, _duration integer, _location text, _attendees uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE mid uuid; BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
IF NOT(EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=auth.uid() AND active) OR EXISTS(SELECT 1 FROM department_staff WHERE user_id=auth.uid() AND active) OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Employee access required'; END IF;
IF length(trim(_title))<3 OR _starts IS NULL OR coalesce(cardinality(_attendees),0)=0 OR cardinality(_attendees)>200 THEN RAISE EXCEPTION 'Invalid meeting'; END IF;
IF EXISTS(SELECT 1 FROM unnest(_attendees) a WHERE NOT EXISTS(SELECT 1 FROM public.work_contacts() c WHERE c.user_id=a)) THEN RAISE EXCEPTION 'Invalid attendee'; END IF;
INSERT INTO meetings(organizer_id,title,agenda,starts_at,duration_min,location) VALUES(auth.uid(),trim(_title),coalesce(_agenda,''),_starts,_duration,coalesce(_location,'')) RETURNING id INTO mid;
INSERT INTO meeting_attendees(meeting_id,user_id) SELECT mid,a FROM unnest(_attendees) a GROUP BY a;
INSERT INTO notifications(user_id,title,body,link) SELECT a,'Meeting: '||_title,_starts::text,'/work#meetings' FROM unnest(_attendees) a GROUP BY a;
RETURN mid; END;
$function$$riloyd_fn_290$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.meeting_create(_title text, _agenda text, _starts timestamp with time zone, _duration integer, _location text, _attendees uuid[])'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function meeting_create: %', SQLERRM; END;
END $riloyd_do_290$;
DO $riloyd_do_291$ DECLARE d text := $riloyd_fn_291$CREATE OR REPLACE FUNCTION public.meeting_update(_id uuid, _status text DEFAULT NULL::text, _response text DEFAULT NULL::text, _minutes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m meetings; BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
SELECT * INTO m FROM meetings WHERE id=_id FOR UPDATE; IF NOT FOUND OR m.status<>'scheduled' THEN RAISE EXCEPTION 'Meeting unavailable'; END IF;
IF _status IS NOT NULL OR _minutes IS NOT NULL THEN IF m.organizer_id<>auth.uid() THEN RAISE EXCEPTION 'Organizer required'; END IF;
UPDATE meetings SET status=coalesce(_status,status),minutes=coalesce(_minutes,minutes),updated_at=now() WHERE id=_id; END IF;
IF _response IS NOT NULL THEN UPDATE meeting_attendees SET response=_response WHERE meeting_id=_id AND user_id=auth.uid(); IF NOT FOUND THEN RAISE EXCEPTION 'Not invited'; END IF; END IF; END;
$function$$riloyd_fn_291$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.meeting_update(_id uuid, _status text, _response text, _minutes text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function meeting_update: %', SQLERRM; END;
END $riloyd_do_291$;
DO $riloyd_do_292$ DECLARE d text := $riloyd_fn_292$CREATE OR REPLACE FUNCTION public.mentor_access_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE side text := public.mentorship_side(NEW.mentorship_id);
BEGIN
  IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    -- Only the startup decides; the mentor may only re-ask (back to pending) after a rejection or revoke.
    IF side='mentor' AND NOT (NEW.status='pending' AND OLD.status IN ('rejected','revoked')) THEN RAISE EXCEPTION 'Only the startup can change this access'; END IF;
    NEW.decided_at := now();
  END IF;
  IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.mentor_access_log(access_id,mentorship_id,module,old_status,new_status,actor)
    VALUES (NEW.id,NEW.mentorship_id,NEW.module,CASE WHEN TG_OP='UPDATE' THEN OLD.status END,NEW.status,auth.uid());
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_292$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_access_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_access_guard: %', SQLERRM; END;
END $riloyd_do_292$;
DO $riloyd_do_293$ DECLARE d text := $riloyd_fn_293$CREATE OR REPLACE FUNCTION public.mentor_is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department IN ('accounts','finance','support'))
$function$$riloyd_fn_293$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_is_staff()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_is_staff: %', SQLERRM; END;
END $riloyd_do_293$;
DO $riloyd_do_294$ DECLARE d text := $riloyd_fn_294$CREATE OR REPLACE FUNCTION public.mentor_my_startups()
 RETURNS TABLE(mentorship_id uuid, mentor_id uuid, client_name text, sector text, status text, plan text, message text, requested_by text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.id, m.mentor_id, c.name, c.sector, m.status, m.plan, m.message, m.requested_by, m.created_at
  FROM public.mentorships m JOIN public.venture_clients c ON c.id=m.client_id
  WHERE public.mentorship_side(m.id) IN ('mentor','staff','rm') ORDER BY m.created_at DESC
$function$$riloyd_fn_294$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_my_startups()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_my_startups: %', SQLERRM; END;
END $riloyd_do_294$;
DO $riloyd_do_295$ DECLARE d text := $riloyd_fn_295$CREATE OR REPLACE FUNCTION public.mentor_rm_info()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('name', public.c_staff_name(p.rm_user_id)) FROM public.mentor_profiles p WHERE p.user_id=auth.uid() AND p.rm_user_id IS NOT NULL
$function$$riloyd_fn_295$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_rm_info()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_rm_info: %', SQLERRM; END;
END $riloyd_do_295$;
DO $riloyd_do_296$ DECLARE d text := $riloyd_fn_296$CREATE OR REPLACE FUNCTION public.mentor_session_defaults()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP='INSERT' AND NEW.status='scheduled' AND NULLIF(trim(COALESCE(NEW.meeting_link,'')), '') IS NULL THEN NEW.meeting_link:='https://meet.jit.si/riloyd-mentor-'||gen_random_uuid()::text; END IF;
  IF NEW.meeting_link IS NOT NULL AND NEW.meeting_link !~ '^https://' THEN RAISE EXCEPTION 'Meeting link must use HTTPS'; END IF;
  IF TG_OP='UPDATE' AND (NEW.rating IS DISTINCT FROM OLD.rating OR NEW.feedback IS DISTINCT FROM OLD.feedback OR NEW.action_plan IS DISTINCT FROM OLD.action_plan) THEN
    IF public.mentorship_side(NEW.mentorship_id)<>'startup' THEN RAISE EXCEPTION 'Only the startup can submit session feedback'; END IF;
    IF NEW.status<>'completed' OR NEW.rating NOT BETWEEN 1 AND 5 OR OLD.rating IS NOT NULL THEN RAISE EXCEPTION 'Session feedback is allowed once after completion'; END IF;
    NEW.feedback_submitted_at:=now();
  END IF;
  RETURN NEW;
END;
$function$$riloyd_fn_296$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_session_defaults()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_session_defaults: %', SQLERRM; END;
END $riloyd_do_296$;
DO $riloyd_do_297$ DECLARE d text := $riloyd_fn_297$CREATE OR REPLACE FUNCTION public.mentor_startup_data(_mentorship uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.venture_clients; mods text[]; out jsonb := '{}'::jsonb;
BEGIN
  IF public.mentorship_side(_mentorship) <> 'mentor' THEN RAISE EXCEPTION 'Not your mentorship'; END IF;
  SELECT vc.* INTO c FROM public.venture_clients vc JOIN public.mentorships m ON m.client_id=vc.id WHERE m.id=_mentorship AND m.status='active';
  IF c.id IS NULL THEN RETURN out; END IF;
  SELECT array_agg(module) INTO mods FROM public.mentor_access WHERE mentorship_id=_mentorship AND status IN ('approved','limited');
  mods := COALESCE(mods,'{}');
  out := jsonb_build_object('name', c.name, 'modules', to_jsonb(mods));
  IF 'company_profile' = ANY(mods) THEN out := out || jsonb_build_object('company_profile', jsonb_build_object('Sector',c.sector,'City',c.city,'Website',c.website,'Founder',c.founder_name,'Category',c.category)); END IF;
  IF 'team' = ANY(mods) THEN out := out || jsonb_build_object('team', jsonb_build_object('Team size',c.team_size)); END IF;
  IF 'financials' = ANY(mods) THEN out := out || jsonb_build_object('financials', jsonb_build_object('Monthly revenue',c.monthly_revenue)); END IF;
  IF 'pitch_deck' = ANY(mods) THEN out := out || jsonb_build_object('pitch_deck', c.pitch_deck, 'pitch', c.pitch); END IF;
  IF 'funding_progress' = ANY(mods) THEN out := out || jsonb_build_object('funding_progress', jsonb_build_object('Status', c.status)); END IF;
  RETURN out;
END $function$$riloyd_fn_297$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentor_startup_data(_mentorship uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentor_startup_data: %', SQLERRM; END;
END $riloyd_do_297$;
DO $riloyd_do_298$ DECLARE d text := $riloyd_fn_298$CREATE OR REPLACE FUNCTION public.mentorship_side(_m uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN m.mentor_id = auth.uid() THEN 'mentor'
    WHEN EXISTS (SELECT 1 FROM public.venture_clients c WHERE c.id=m.client_id AND c.owner_user_id=auth.uid()) THEN 'startup'
    WHEN public.mentor_is_staff() THEN 'staff'
    WHEN EXISTS (SELECT 1 FROM public.mentor_profiles p WHERE p.user_id=m.mentor_id AND p.rm_user_id=auth.uid()) THEN 'rm' END
  FROM public.mentorships m WHERE m.id=_m
$function$$riloyd_fn_298$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mentorship_side(_m uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mentorship_side: %', SQLERRM; END;
END $riloyd_do_298$;
DO $riloyd_do_299$ DECLARE d text := $riloyd_fn_299$CREATE OR REPLACE FUNCTION public.mkt_campaign_report()
 RETURNS TABLE(campaign_id uuid, leads bigint, won bigint, revenue numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.mkt_is_team() THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT c.id,
    (SELECT count(*) FROM public.crm_leads l WHERE l.campaign_id = c.id),
    (SELECT count(*) FROM public.crm_leads l WHERE l.campaign_id = c.id AND l.stage = 'won'),
    coalesce((SELECT sum(k.amount) FROM public.crm_collections k JOIN public.crm_leads l ON l.id = k.lead_id WHERE l.campaign_id = c.id AND k.status = 'verified'), 0)
  FROM public.mkt_campaigns c;
END $function$$riloyd_fn_299$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_campaign_report()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_campaign_report: %', SQLERRM; END;
END $riloyd_do_299$;
DO $riloyd_do_300$ DECLARE d text := $riloyd_fn_300$CREATE OR REPLACE FUNCTION public.mkt_contact_referral_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP='INSERT' THEN
  IF auth.uid() IS NULL OR NEW.submitted_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sign in to share contacts'; END IF;
  IF NEW.sharing_consent IS DISTINCT FROM true OR NEW.recipient_permission IS DISTINCT FROM true OR NEW.consent_version IS DISTINCT FROM 'contact-referral-v1' THEN RAISE EXCEPTION 'Both permission declarations are required'; END IF;
  IF NEW.phone !~ '^\+[1-9][0-9]{7,14}$' OR length(NEW.contact_name)>100 THEN RAISE EXCEPTION 'Invalid contact details'; END IF;
  IF NEW.referral_code !~ '^[A-Z0-9-]{0,40}$' OR NEW.referral_path !~ '^/[A-Za-z0-9/_-]*$' OR length(NEW.referral_path)>200 OR NEW.referral_path IN ('/contact','/contact/') THEN RAISE EXCEPTION 'Invalid referral context'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.submitted_by::text, 20261122));
  IF (SELECT count(*) FROM public.mkt_contact_referrals WHERE submitted_by=NEW.submitted_by AND created_at>now()-interval '1 day')>=200 THEN RAISE EXCEPTION 'Daily contact sharing limit reached'; END IF;
  NEW.status:='new'; NEW.team_note:=''; NEW.source:='mobile_app_referral'; NEW.consented_at:=now(); NEW.created_at:=now();
 ELSE
  IF NOT public.mkt_is_staff() THEN RAISE EXCEPTION 'Marketing access required'; END IF;
  IF NEW.submitted_by IS DISTINCT FROM OLD.submitted_by OR NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.contact_name IS DISTINCT FROM OLD.contact_name OR NEW.phone IS DISTINCT FROM OLD.phone OR NEW.referral_code IS DISTINCT FROM OLD.referral_code OR NEW.referral_path IS DISTINCT FROM OLD.referral_path OR NEW.source IS DISTINCT FROM OLD.source OR NEW.sharing_consent IS DISTINCT FROM OLD.sharing_consent OR NEW.recipient_permission IS DISTINCT FROM OLD.recipient_permission OR NEW.consent_version IS DISTINCT FROM OLD.consent_version OR NEW.consented_at IS DISTINCT FROM OLD.consented_at OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'Submitted contact and permission cannot be changed'; END IF;
 END IF;
 IF NEW.status NOT IN ('new','reviewed','contacted','closed') OR length(NEW.team_note)>1000 THEN RAISE EXCEPTION 'Invalid review'; END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $function$$riloyd_fn_300$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_contact_referral_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_contact_referral_guard: %', SQLERRM; END;
END $riloyd_do_300$;
DO $riloyd_do_301$ DECLARE d text := $riloyd_fn_301$CREATE OR REPLACE FUNCTION public.mkt_inbox_live_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.source := 'manual'; NEW.external_id := NULL; NEW.external_parent := ''; NEW.reply_sent_at := NULL; NEW.reply_error := '';
    ELSE
      NEW.source := OLD.source; NEW.external_id := OLD.external_id; NEW.external_parent := OLD.external_parent;
      NEW.reply_sent_at := OLD.reply_sent_at; NEW.reply_error := OLD.reply_error;
      -- A reply that already went out on the platform cannot be rewritten afterwards.
      IF OLD.reply_sent_at IS NOT NULL THEN NEW.reply := OLD.reply; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_301$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_inbox_live_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_inbox_live_guard: %', SQLERRM; END;
END $riloyd_do_301$;
DO $riloyd_do_302$ DECLARE d text := $riloyd_fn_302$CREATE OR REPLACE FUNCTION public.mkt_inbox_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.source = 'live' THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT s.user_id, 'action', 'New ' || CASE NEW.kind WHEN 'message' THEN 'message' WHEN 'mention' THEN 'mention' ELSE 'comment' END || ' on ' || initcap(NEW.platform),
      left(coalesce(nullif(NEW.from_name, ''), 'Someone') || ': ' || NEW.message, 200), '/marketing#m-inbox'
    FROM public.department_staff s WHERE s.department = 'marketing' AND s.active AND s.user_id IS NOT NULL;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'Inbox alert skipped: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_302$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_inbox_notify()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_inbox_notify: %', SQLERRM; END;
END $riloyd_do_302$;
DO $riloyd_do_303$ DECLARE d text := $riloyd_fn_303$CREATE OR REPLACE FUNCTION public.mkt_is_field()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.mkt_is_team()
    OR EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = auth.uid() AND active)
    OR EXISTS (SELECT 1 FROM public.volunteers WHERE user_id = auth.uid() AND status = 'active')
$function$$riloyd_fn_303$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_is_field()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_is_field: %', SQLERRM; END;
END $riloyd_do_303$;
DO $riloyd_do_304$ DECLARE d text := $riloyd_fn_304$CREATE OR REPLACE FUNCTION public.mkt_is_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND department = 'marketing' AND active AND level = 'manager'))
$function$$riloyd_fn_304$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_is_manager()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_is_manager: %', SQLERRM; END;
END $riloyd_do_304$;
DO $riloyd_do_305$ DECLARE d text := $riloyd_fn_305$CREATE OR REPLACE FUNCTION public.mkt_is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND department = 'marketing' AND active))
$function$$riloyd_fn_305$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_is_staff()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_is_staff: %', SQLERRM; END;
END $riloyd_do_305$;
DO $riloyd_do_306$ DECLARE d text := $riloyd_fn_306$CREATE OR REPLACE FUNCTION public.mkt_is_team()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.mkt_is_staff() OR EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = auth.uid() AND active AND role IN ('ASM','SM','SSM'))
$function$$riloyd_fn_306$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_is_team()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_is_team: %', SQLERRM; END;
END $riloyd_do_306$;
DO $riloyd_do_307$ DECLARE d text := $riloyd_fn_307$CREATE OR REPLACE FUNCTION public.mkt_month_lock(_month date, _lock boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.mkt_is_manager() THEN RAISE EXCEPTION 'Only the Marketing Manager or Admin can finalise the month' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.mkt_month_plans(month, updated_by) VALUES (date_trunc('month', _month)::date, auth.uid()) ON CONFLICT (month) DO NOTHING;
  UPDATE public.mkt_month_plans SET locked = _lock, locked_by = CASE WHEN _lock THEN auth.uid() END, locked_at = CASE WHEN _lock THEN now() END, updated_by = auth.uid()
   WHERE month = date_trunc('month', _month)::date;
END $function$$riloyd_fn_307$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_month_lock(_month date, _lock boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_month_lock: %', SQLERRM; END;
END $riloyd_do_307$;
DO $riloyd_do_308$ DECLARE d text := $riloyd_fn_308$CREATE OR REPLACE FUNCTION public.mkt_my_branding()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; p record; code text;
BEGIN
  IF NOT public.mkt_is_field() THEN RAISE EXCEPTION 'Poster access required' USING ERRCODE = '42501'; END IF;
  SELECT full_name, phone, employee_code INTO p FROM public.crm_employee_profiles WHERE user_id = auth.uid();
  SELECT referral_code INTO code FROM public.education_staff_access WHERE user_id = auth.uid() AND active;
  IF p.full_name IS NOT NULL OR code IS NOT NULL THEN
    RETURN jsonb_build_object('name', coalesce(p.full_name, ''), 'mobile', coalesce(p.phone, ''), 'code', coalesce(nullif(code, ''), p.employee_code, ''), 'kind', 'employee');
  END IF;
  SELECT full_name, mobile, referral_code INTO v FROM public.volunteers WHERE user_id = auth.uid() AND status = 'active';
  IF v.full_name IS NOT NULL THEN
    RETURN jsonb_build_object('name', v.full_name, 'mobile', coalesce(v.mobile, ''), 'code', coalesce(v.referral_code, ''), 'kind', 'volunteer');
  END IF;
  RETURN jsonb_build_object('name', '', 'mobile', '', 'code', '', 'kind', 'none');
END $function$$riloyd_fn_308$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_my_branding()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_my_branding: %', SQLERRM; END;
END $riloyd_do_308$;
DO $riloyd_do_309$ DECLARE d text := $riloyd_fn_309$CREATE OR REPLACE FUNCTION public.mkt_notify_managers(_title text, _body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.department_staff WHERE department = 'marketing' AND active AND level = 'manager') THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT user_id, 'action', _title, _body, '/marketing#m-approvals' FROM public.department_staff WHERE department = 'marketing' AND active AND level = 'manager' AND user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  ELSE
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT user_id, 'action', _title, _body, '/marketing#m-approvals' FROM public.user_roles WHERE role::text = 'admin' AND user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  END IF;
END $function$$riloyd_fn_309$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_notify_managers(_title text, _body text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_notify_managers: %', SQLERRM; END;
END $riloyd_do_309$;
DO $riloyd_do_310$ DECLARE d text := $riloyd_fn_310$CREATE OR REPLACE FUNCTION public.mkt_post_auto_published(_post uuid, _links jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.mkt_posts;
BEGIN
  SELECT * INTO p FROM public.mkt_posts WHERE id = _post FOR UPDATE;
  IF NOT FOUND OR p.status <> 'approved' THEN RETURN; END IF;
  UPDATE public.mkt_posts SET status = 'published', published_at = now(), published_by = NULL,
    publish_links = coalesce(publish_links, '{}'::jsonb) || coalesce(_links, '{}'::jsonb) WHERE id = _post;
  INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status, note)
  VALUES (_post, NULL, 'auto_published', 'approved', 'published', 'Published automatically at the go-live time');
  INSERT INTO public.notifications(user_id, kind, title, body, link) VALUES (p.author_id, 'action', 'Post published: ' || p.code, left(p.title, 200), '/marketing#m-posts');
END $function$$riloyd_fn_310$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_post_auto_published(_post uuid, _links jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_post_auto_published: %', SQLERRM; END;
END $riloyd_do_310$;
DO $riloyd_do_311$ DECLARE d text := $riloyd_fn_311$CREATE OR REPLACE FUNCTION public.mkt_post_decide(_post uuid, _decision text, _note text DEFAULT ''::text, _scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.mkt_posts; s public.mkt_content_slots; new_status text; at timestamptz;
BEGIN
  IF NOT public.mkt_is_manager() THEN RAISE EXCEPTION 'Only the Marketing Manager or Admin can approve posts' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.mkt_posts WHERE id = _post FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post not found'; END IF;
  IF p.status <> 'submitted' THEN RAISE EXCEPTION 'Only posts waiting for review can be decided'; END IF;
  new_status := CASE _decision WHEN 'approve' THEN 'approved' WHEN 'revision' THEN 'revision' WHEN 'reject' THEN 'rejected' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'Unknown decision'; END IF;
  IF new_status <> 'approved' AND length(trim(coalesce(_note, ''))) < 3 THEN RAISE EXCEPTION 'Write a short comment for the author'; END IF;
  at := coalesce(_scheduled_at, p.scheduled_at);
  IF new_status = 'approved' AND at IS NULL AND p.slot_id IS NOT NULL THEN
    SELECT * INTO s FROM public.mkt_content_slots WHERE id = p.slot_id;
    IF FOUND THEN at := ((s.slot_date + coalesce(s.slot_time, time '10:00')) AT TIME ZONE 'Asia/Kolkata'); END IF;
  END IF;
  UPDATE public.mkt_posts SET status = new_status, reviewed_by = auth.uid(), reviewed_at = now(), review_note = coalesce(_note, ''),
    scheduled_at = CASE WHEN new_status = 'approved' THEN at ELSE scheduled_at END WHERE id = _post;
  INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status, note) VALUES (_post, auth.uid(), _decision, p.status, new_status, coalesce(_note, ''));
  INSERT INTO public.notifications(user_id, kind, title, body, link) VALUES (p.author_id, 'action',
    CASE new_status WHEN 'approved' THEN 'Post approved: ' WHEN 'revision' THEN 'Changes requested: ' ELSE 'Post rejected: ' END || p.code,
    left(CASE WHEN length(trim(coalesce(_note, ''))) > 0 THEN _note ELSE p.title END, 200), '/marketing#m-posts');
END $function$$riloyd_fn_311$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_post_decide(_post uuid, _decision text, _note text, _scheduled_at timestamp with time zone)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_post_decide: %', SQLERRM; END;
END $riloyd_do_311$;
DO $riloyd_do_312$ DECLARE d text := $riloyd_fn_312$CREATE OR REPLACE FUNCTION public.mkt_post_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, to_status) VALUES (NEW.id, auth.uid(), 'created', NEW.status);
  ELSIF NEW.status = OLD.status AND (NEW.title, NEW.caption, NEW.hashtags, NEW.variants, NEW.platforms, NEW.media_paths, NEW.slot_id, NEW.scheduled_at)
        IS DISTINCT FROM (OLD.title, OLD.caption, OLD.hashtags, OLD.variants, OLD.platforms, OLD.media_paths, OLD.slot_id, OLD.scheduled_at) THEN
    INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status, note)
    VALUES (NEW.id, auth.uid(), CASE WHEN NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at OR NEW.slot_id IS DISTINCT FROM OLD.slot_id THEN 'rescheduled' ELSE 'edited' END, OLD.status, NEW.status, '');
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_312$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_post_log()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_post_log: %', SQLERRM; END;
END $riloyd_do_312$;
DO $riloyd_do_313$ DECLARE d text := $riloyd_fn_313$CREATE OR REPLACE FUNCTION public.mkt_post_publish(_post uuid, _links jsonb DEFAULT '{}'::jsonb, _override_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.mkt_posts; is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT public.mkt_is_manager() THEN RAISE EXCEPTION 'Only the Marketing Manager or Admin can publish' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.mkt_posts WHERE id = _post FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post not found'; END IF;
  IF p.status = 'published' THEN RAISE EXCEPTION 'This post is already published'; END IF;
  IF p.status <> 'approved' THEN
    IF NOT is_admin THEN RAISE EXCEPTION 'Only approved posts can be published. Admin can override in an emergency.' USING ERRCODE = '42501'; END IF;
    IF length(trim(coalesce(_override_note, ''))) < 5 THEN RAISE EXCEPTION 'Write why you are publishing without approval'; END IF;
  END IF;
  UPDATE public.mkt_posts SET status = 'published', published_at = now(), published_by = auth.uid(), publish_links = coalesce(_links, '{}'::jsonb),
    override_note = CASE WHEN p.status <> 'approved' THEN _override_note ELSE override_note END WHERE id = _post;
  INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status, note)
  VALUES (_post, auth.uid(), CASE WHEN p.status <> 'approved' THEN 'admin_override_publish' ELSE 'published' END, p.status, 'published', coalesce(_override_note, ''));
  IF p.author_id <> auth.uid() THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link) VALUES (p.author_id, 'action', 'Post published: ' || p.code, left(p.title, 200), '/marketing#m-posts');
  END IF;
END $function$$riloyd_fn_313$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_post_publish(_post uuid, _links jsonb, _override_note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_post_publish: %', SQLERRM; END;
END $riloyd_do_313$;
DO $riloyd_do_314$ DECLARE d text := $riloyd_fn_314$CREATE OR REPLACE FUNCTION public.mkt_post_submit(_post uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.mkt_posts;
BEGIN
  IF NOT public.mkt_is_team() THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.mkt_posts WHERE id = _post FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post not found'; END IF;
  IF p.author_id <> auth.uid() AND NOT public.mkt_is_manager() THEN RAISE EXCEPTION 'Only the author can submit this post' USING ERRCODE = '42501'; END IF;
  IF p.status NOT IN ('draft','revision') THEN RAISE EXCEPTION 'Only drafts or posts sent back for changes can be submitted'; END IF;
  IF cardinality(p.platforms) = 0 THEN RAISE EXCEPTION 'Choose at least one platform before submitting'; END IF;
  IF length(trim(p.caption)) = 0 AND p.variants = '{}'::jsonb THEN RAISE EXCEPTION 'Write a caption before submitting'; END IF;
  UPDATE public.mkt_posts SET status = 'submitted', submitted_at = now() WHERE id = _post;
  INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status) VALUES (_post, auth.uid(), 'submitted', p.status, 'submitted');
  PERFORM public.mkt_notify_managers('Post waiting for approval: ' || p.code, left(p.title, 140));
END $function$$riloyd_fn_314$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_post_submit(_post uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_post_submit: %', SQLERRM; END;
END $riloyd_do_314$;
DO $riloyd_do_315$ DECLARE d text := $riloyd_fn_315$CREATE OR REPLACE FUNCTION public.mkt_posts_publish_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.publish_state := '{}'::jsonb; NEW.publish_attempts := 0; NEW.publish_error := ''; NEW.publish_claimed_at := NULL;
    ELSE
      NEW.publish_state := OLD.publish_state; NEW.publish_attempts := OLD.publish_attempts;
      NEW.publish_error := OLD.publish_error; NEW.publish_claimed_at := OLD.publish_claimed_at;
    END IF;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_315$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_posts_publish_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_posts_publish_guard: %', SQLERRM; END;
END $riloyd_do_315$;
DO $riloyd_do_316$ DECLARE d text := $riloyd_fn_316$CREATE OR REPLACE FUNCTION public.mkt_review_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE tid uuid;
BEGIN
  IF NEW.rating <= 2 AND NEW.ticket_id IS NULL THEN
    INSERT INTO public.customer_tickets(ticket_code, full_name, email, phone, category, priority, subject, description, channel, request_type)
    VALUES ('', coalesce(nullif(trim(NEW.reviewer_name), ''), 'Reviewer'), '', coalesce(NEW.reviewer_phone, ''), 'service', 'high',
      left(NEW.rating || '★ ' || initcap(NEW.platform) || ' review' || CASE WHEN NEW.location <> '' THEN ' · ' || NEW.location ELSE '' END, 150),
      coalesce(nullif(NEW.review_text, ''), '(no text)') || CASE WHEN NEW.url <> '' THEN E'\n\nReview link: ' || NEW.url ELSE '' END,
      'review', 'complaint')
    RETURNING id INTO tid;
    NEW.ticket_id := tid;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_316$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_review_ticket()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_review_ticket: %', SQLERRM; END;
END $riloyd_do_316$;
DO $riloyd_do_317$ DECLARE d text := $riloyd_fn_317$CREATE OR REPLACE FUNCTION public.mkt_review_tickets()
 RETURNS TABLE(review_id uuid, ticket_code text, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.mkt_is_team() THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.id, t.ticket_code, t.status FROM public.mkt_reviews r JOIN public.customer_tickets t ON t.id = r.ticket_id;
END $function$$riloyd_fn_317$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_review_tickets()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_review_tickets: %', SQLERRM; END;
END $riloyd_do_317$;
DO $riloyd_do_318$ DECLARE d text := $riloyd_fn_318$CREATE OR REPLACE FUNCTION public.mkt_slot_claim(_slot uuid, _claim boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s public.mkt_content_slots;
BEGIN
  IF NOT public.mkt_is_staff() THEN RAISE EXCEPTION 'Only the marketing content team can claim slots' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.mkt_content_slots WHERE id = _slot FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Slot not found'; END IF;
  IF _claim THEN
    IF s.assigned_to IS NOT NULL AND s.assigned_to <> auth.uid() THEN RAISE EXCEPTION 'This slot is already taken by someone else'; END IF;
    UPDATE public.mkt_content_slots SET assigned_to = auth.uid() WHERE id = _slot;
  ELSE
    IF s.assigned_to IS DISTINCT FROM auth.uid() AND NOT public.mkt_is_manager() THEN RAISE EXCEPTION 'You can only release your own slot'; END IF;
    UPDATE public.mkt_content_slots SET assigned_to = NULL WHERE id = _slot;
  END IF;
END $function$$riloyd_fn_318$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_slot_claim(_slot uuid, _claim boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_slot_claim: %', SQLERRM; END;
END $riloyd_do_318$;
DO $riloyd_do_319$ DECLARE d text := $riloyd_fn_319$CREATE OR REPLACE FUNCTION public.mkt_tag_lead_campaign()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.campaign_id IS NULL THEN
    BEGIN
      SELECT c.id INTO NEW.campaign_id FROM public.mkt_campaigns c
       WHERE c.status = 'active' AND c.lead_source = NEW.source
         AND (c.start_date IS NULL OR c.start_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date)
         AND (c.end_date IS NULL OR c.end_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date)
         AND (c.match_text = '' OR coalesce(NEW.title, '') ILIKE '%' || c.match_text || '%')
       ORDER BY (c.match_text <> '') DESC, c.start_date DESC NULLS LAST, c.created_at DESC LIMIT 1;
    EXCEPTION WHEN others THEN NEW.campaign_id := NULL;
    END;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_319$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_tag_lead_campaign()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_tag_lead_campaign: %', SQLERRM; END;
END $riloyd_do_319$;
DO $riloyd_do_320$ DECLARE d text := $riloyd_fn_320$CREATE OR REPLACE FUNCTION public.mkt_team_people()
 RETURNS TABLE(user_id uuid, name text, role text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.mkt_is_team() THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  WITH p AS (
    SELECT d.user_id AS uid, CASE WHEN d.level = 'manager' THEN 'Marketing Manager' ELSE 'Content / Design' END AS r, 1 AS ord FROM public.department_staff d WHERE d.department = 'marketing' AND d.active
    UNION ALL SELECT ur.user_id, 'Admin', 0 FROM public.user_roles ur WHERE ur.role::text = 'admin'
    UNION ALL SELECT m.user_id, m.role, 2 FROM public.crm_memberships m WHERE m.active AND m.role IN ('ASM','SM','SSM')
  ), one AS (SELECT DISTINCT ON (uid) uid, r FROM p ORDER BY uid, ord)
  SELECT one.uid, coalesce(nullif(trim(e.full_name), ''), split_part(u.email, '@', 1), 'Team member')::text, one.r::text
  FROM one LEFT JOIN public.crm_employee_profiles e ON e.user_id = one.uid LEFT JOIN auth.users u ON u.id = one.uid;
END $function$$riloyd_fn_320$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_team_people()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_team_people: %', SQLERRM; END;
END $riloyd_do_320$;
DO $riloyd_do_321$ DECLARE d text := $riloyd_fn_321$CREATE OR REPLACE FUNCTION public.mkt_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at := now(); RETURN NEW; END $function$$riloyd_fn_321$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.mkt_touch()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function mkt_touch: %', SQLERRM; END;
END $riloyd_do_321$;
DO $riloyd_do_322$ DECLARE d text := $riloyd_fn_322$CREATE OR REPLACE FUNCTION public.my_approval_queue()
 RETURNS SETOF requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;  RETURN QUERY SELECT r.* FROM requests r WHERE public.request_can_act(r.id) ORDER BY r.created_at DESC LIMIT 1000; END;
$function$$riloyd_fn_322$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.my_approval_queue()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function my_approval_queue: %', SQLERRM; END;
END $riloyd_do_322$;
DO $riloyd_do_323$ DECLARE d text := $riloyd_fn_323$CREATE OR REPLACE FUNCTION public.my_dashboards()
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ds text[] := '{}'; dep text; v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN ARRAY[]::text[]; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_uid AND role::text = 'admin') THEN ds := ARRAY['admin','crm','staff','my-volunteers','hr','support','finance','research','ventures','manpower','marketing','work']; END IF;
  IF to_regclass('public.crm_memberships') IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = v_uid AND active) THEN ds := array_append(ds, 'crm'); END IF;
  IF to_regclass('public.crm_memberships') IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = v_uid AND active AND role IN ('BDE','BDM','ASM','SM','SSM')) THEN ds := array_append(ds, 'my-volunteers'); END IF;
  IF to_regclass('public.crm_memberships') IS NOT NULL AND EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = v_uid AND active AND role IN ('ASM','SM','SSM')) THEN ds := array_append(ds, 'marketing'); END IF;
  IF to_regclass('public.education_staff_access') IS NOT NULL AND EXISTS (SELECT 1 FROM public.education_staff_access WHERE user_id = v_uid AND active) THEN ds := array_append(ds, 'staff'); END IF;
  IF to_regclass('public.volunteers') IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteers WHERE employee_id = v_uid) THEN ds := array_append(ds, 'my-volunteers'); END IF;
  IF to_regclass('public.department_staff') IS NOT NULL THEN FOR dep IN SELECT DISTINCT department FROM public.department_staff WHERE user_id = v_uid AND active LOOP ds := array_append(ds, CASE WHEN dep = 'accounts' THEN 'finance' ELSE dep END); END LOOP; END IF;
  IF cardinality(ds) > 0 THEN ds := array_append(ds, 'work'); END IF;
  IF to_regclass('public.volunteers') IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteers WHERE user_id = v_uid AND status = 'active') THEN ds := array_append(ds, 'volunteer'); END IF;
  IF to_regclass('public.hr_institute_members') IS NOT NULL AND public.institute_of_caller() IS NOT NULL THEN ds := array_append(ds, 'institute'); END IF;
  IF to_regclass('public.hr_candidates') IS NOT NULL AND EXISTS (SELECT 1 FROM public.hr_candidates WHERE candidate_user_id = v_uid) THEN ds := array_append(ds, 'candidate'); END IF;
  IF to_regclass('public.venture_clients') IS NOT NULL AND EXISTS (SELECT 1 FROM public.venture_clients WHERE owner_user_id = v_uid) THEN ds := array_append(ds, 'portal'); END IF;
  IF to_regclass('public.mentor_profiles') IS NOT NULL AND EXISTS (SELECT 1 FROM public.mentor_profiles WHERE user_id = v_uid) THEN ds := array_append(ds, 'mentor'); END IF;
  IF to_regclass('public.inv_investors') IS NOT NULL AND EXISTS (SELECT 1 FROM public.inv_investors WHERE user_id = v_uid) THEN ds := array_append(ds, 'investor'); END IF;
  RETURN ARRAY(SELECT DISTINCT x FROM unnest(ds) x);
END;
$function$$riloyd_fn_323$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.my_dashboards()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function my_dashboards: %', SQLERRM; END;
END $riloyd_do_323$;
DO $riloyd_do_324$ DECLARE d text := $riloyd_fn_324$CREATE OR REPLACE FUNCTION public.my_id_card()
 RETURNS TABLE(card_color text, card_footer text, department text, designation text, employee_id text, full_name text, joining_date date, photo_url text, valid_until date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT s.card_color,s.card_footer,e.department,e.designation,e.employee_id,e.full_name,e.joining_date,e.photo_url,e.valid_until FROM employees e JOIN hr_employee_master m ON m.employee_record_id=e.id CROSS JOIN hr_settings s WHERE auth.uid() IS NOT NULL AND m.user_id=auth.uid() AND m.status='active' AND e.status='active' AND e.card_status<>'inactive' AND (e.valid_until IS NULL OR e.valid_until>=current_date)
$function$$riloyd_fn_324$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.my_id_card()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function my_id_card: %', SQLERRM; END;
END $riloyd_do_324$;
DO $riloyd_do_325$ DECLARE d text := $riloyd_fn_325$CREATE OR REPLACE FUNCTION public.my_target_progress(_month date)
 RETURNS TABLE(calls bigint, calls_target integer, has_target boolean, revenue_target numeric, verified_collection numeric, wins_target integer, won_deals bigint, won_value numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m date:=date_trunc('month',_month)::date;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 RETURN QUERY SELECT
 (SELECT count(*) FROM crm_activities a WHERE a.actor_id=auth.uid() AND a.kind='call' AND a.created_at>=m AND a.created_at<m+interval '1 month'),
 coalesce(t.calls_target,0),t.id IS NOT NULL,coalesce(t.revenue_target,0),
 (SELECT coalesce(sum(c.amount),0) FROM crm_collections c WHERE c.owner_id=auth.uid() AND c.status='verified' AND c.collected_on>=m AND c.collected_on<m+interval '1 month'),coalesce(t.wins_target,0),
 (SELECT count(*) FROM crm_leads l WHERE l.owner_id=auth.uid() AND l.stage='won' AND l.updated_at>=m AND l.updated_at<m+interval '1 month'),
 (SELECT coalesce(sum(l.amount),0) FROM crm_leads l WHERE l.owner_id=auth.uid() AND l.stage='won' AND l.updated_at>=m AND l.updated_at<m+interval '1 month')
 FROM (SELECT 1) x LEFT JOIN crm_targets t ON t.owner_id=auth.uid() AND t.month=m;
END $function$$riloyd_fn_325$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.my_target_progress(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function my_target_progress: %', SQLERRM; END;
END $riloyd_do_325$;
DO $riloyd_do_326$ DECLARE d text := $riloyd_fn_326$CREATE OR REPLACE FUNCTION public.next_employee_code()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c text;
BEGIN
  LOOP
    _c := 'RIL' || lpad(nextval('public.employee_code_seq')::text, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.crm_employee_profiles WHERE upper(employee_code) = _c)
      AND NOT EXISTS (SELECT 1 FROM public.hr_employee_master WHERE upper(employee_code) = _c);
  END LOOP;
  RETURN _c;
END $function$$riloyd_fn_326$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.next_employee_code()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function next_employee_code: %', SQLERRM; END;
END $riloyd_do_326$;
DO $riloyd_do_327$ DECLARE d text := $riloyd_fn_327$CREATE OR REPLACE FUNCTION public.notifications_mark_read(_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF; UPDATE notifications SET read_at=now() WHERE user_id=auth.uid() AND read_at IS NULL AND (_id IS NULL OR id=_id); END;
$function$$riloyd_fn_327$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notifications_mark_read(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notifications_mark_read: %', SQLERRM; END;
END $riloyd_do_327$;
DO $riloyd_do_328$ DECLARE d text := $riloyd_fn_328$CREATE OR REPLACE FUNCTION public.notify_lead_assigned()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.owner_id IS NULL OR NEW.owner_id IS NOT DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.owner_id IS NOT DISTINCT FROM NEW.owner_id THEN RETURN NEW; END IF;
  INSERT INTO public.notifications(user_id, kind, title, body, link)
  VALUES (NEW.owner_id, 'alert', 'New lead assigned: ' || left(coalesce(NEW.title,''), 80),
          'Stage: ' || coalesce(NEW.stage,'new') || '. Call the customer soon.', '/crm');
  RETURN NEW;
END $function$$riloyd_fn_328$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_lead_assigned()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_lead_assigned: %', SQLERRM; END;
END $riloyd_do_328$;
DO $riloyd_do_329$ DECLARE d text := $riloyd_fn_329$CREATE OR REPLACE FUNCTION public.notify_new_collection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'unverified' THEN
    PERFORM public._notify_payment_staff('New collection to verify: ' || coalesce(NEW.code, ''),
      '₹' || to_char(NEW.amount, 'FM99,99,99,99,990.00') || ' · ' || coalesce(NEW.mode, '') || CASE WHEN coalesce(btrim(NEW.reference), '') <> '' THEN ' · ' || NEW.reference ELSE '' END);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_collection: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_329$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_collection()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_collection: %', SQLERRM; END;
END $riloyd_do_329$;
DO $riloyd_do_330$ DECLARE d text := $riloyd_fn_330$CREATE OR REPLACE FUNCTION public.notify_new_crm_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM auth.uid() THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    VALUES (NEW.owner_id, 'action', 'New ticket ' || coalesce(NEW.ticket_code, '') || ': ' || left(coalesce(NEW.subject, ''), 80),
            'Priority: ' || coalesce(NEW.priority, 'normal') || '.', '/crm#support');
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_crm_ticket: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_330$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_crm_ticket()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_crm_ticket: %', SQLERRM; END;
END $riloyd_do_330$;
DO $riloyd_do_331$ DECLARE d text := $riloyd_fn_331$CREATE OR REPLACE FUNCTION public.notify_new_edu_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(btrim(NEW.payment_reference), '') <> ''
     AND (TG_OP = 'INSERT' OR coalesce(btrim(OLD.payment_reference), '') = '') THEN
    PERFORM public._notify_payment_staff('New scholarship payment ID', coalesce(NEW.student_name, '') || ' · ' || NEW.payment_reference);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_edu_payment: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_331$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_edu_payment()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_edu_payment: %', SQLERRM; END;
END $riloyd_do_331$;
DO $riloyd_do_332$ DECLARE d text := $riloyd_fn_332$CREATE OR REPLACE FUNCTION public.notify_new_lead()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.owner_id IS NULL THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT r.user_id, 'action', 'New lead: ' || left(coalesce(NEW.title, ''), 80),
           'Unassigned · ' || coalesce(NEW.source, 'manual') || '. Assign it to an employee.', '/crm#inbox'
    FROM public.user_roles r WHERE r.role::text = 'admin' AND r.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_lead: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_332$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_lead()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_lead: %', SQLERRM; END;
END $riloyd_do_332$;
DO $riloyd_do_333$ DECLARE d text := $riloyd_fn_333$CREATE OR REPLACE FUNCTION public.notify_new_programme_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(btrim(NEW.provider_reference), '') <> ''
     AND (TG_OP = 'INSERT' OR coalesce(btrim(OLD.provider_reference), '') = '') THEN
    PERFORM public._notify_payment_staff('New payment: ' || coalesce(nullif(NEW.programme, ''), 'Programme'),
      coalesce(NEW.payer_name, '') || ' · ₹' || to_char(coalesce(NEW.amount_paise, 0) / 100.0, 'FM99,99,99,99,990.00') || ' · ' || NEW.provider_reference);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_programme_payment: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_333$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_programme_payment()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_programme_payment: %', SQLERRM; END;
END $riloyd_do_333$;
DO $riloyd_do_334$ DECLARE d text := $riloyd_fn_334$CREATE OR REPLACE FUNCTION public.notify_new_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _title text;
BEGIN
  IF NEW.priority IN ('urgent', 'high') OR NEW.status IN ('resolved', 'closed') THEN RETURN NEW; END IF;
  IF NEW.routed_department <> 'support' AND NEW.forwarded_to IS NOT NULL THEN RETURN NEW; END IF;
  _title := 'New ticket ' || coalesce(NEW.ticket_code, '') || ': ' || left(coalesce(NEW.subject, ''), 80);
  IF NEW.assigned_to IS NOT NULL THEN
    IF NEW.assigned_to IS DISTINCT FROM auth.uid() THEN
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (NEW.assigned_to, 'action', _title, 'From ' || coalesce(NEW.full_name, 'a customer') || '.', '/support-desk');
    END IF;
  ELSE
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT ds.user_id, 'action', _title, 'From ' || coalesce(NEW.full_name, 'a customer') || '. No one is assigned yet.', '/support-desk'
    FROM public.department_staff ds
    WHERE ds.department = 'support' AND ds.active AND ds.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_ticket: %', SQLERRM; RETURN NEW;
END $function$$riloyd_fn_334$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_new_ticket()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_new_ticket: %', SQLERRM; END;
END $riloyd_do_334$;
DO $riloyd_do_335$ DECLARE d text := $riloyd_fn_335$CREATE OR REPLACE FUNCTION public.notify_urgent_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _title text;
BEGIN
  IF NEW.priority NOT IN ('urgent','high') OR NEW.status IN ('resolved','closed') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.assigned_to IS NOT DISTINCT FROM NEW.assigned_to AND OLD.priority IS NOT DISTINCT FROM NEW.priority THEN RETURN NEW; END IF;
  _title := initcap(NEW.priority) || ' ticket ' || coalesce(NEW.ticket_code,'') || ': ' || left(coalesce(NEW.subject,''), 80);
  IF NEW.assigned_to IS NOT NULL THEN
    IF NEW.assigned_to IS DISTINCT FROM auth.uid() THEN
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (NEW.assigned_to, 'alert', _title, 'Customer: ' || coalesce(NEW.full_name,'') || '. Please respond within the SLA.', '/support-desk');
    END IF;
  ELSE
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT ds.user_id, 'alert', _title, 'No one is assigned yet. Please assign an owner.', '/support-desk'
    FROM public.department_staff ds
    WHERE ds.department = 'support' AND ds.level = 'manager' AND ds.active AND ds.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_335$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.notify_urgent_ticket()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function notify_urgent_ticket: %', SQLERRM; END;
END $riloyd_do_335$;
DO $riloyd_do_336$ DECLARE d text := $riloyd_fn_336$CREATE OR REPLACE FUNCTION public.payment_auto_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t text; u text; k text; g record; m record;
BEGIN
  IF TG_TABLE_NAME = 'programme_payments' THEN t := public.payment_txn_norm(NEW.provider_reference); u := public.payment_txn_norm(NEW.bank_reference);
  ELSIF TG_TABLE_NAME = 'education_support_registrations' THEN t := public.payment_txn_norm(NEW.payment_reference); u := public.payment_txn_norm(NEW.payment_bank_reference);
  ELSE RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY[t, u] LOOP
    CONTINUE WHEN coalesce(k, '') = '';
    BEGIN
      SELECT r.amount, r.import_id INTO g FROM public.payment_gateway_rows r WHERE r.txn_id = k AND r.result = 'unmatched' ORDER BY r.created_at DESC LIMIT 1;
      IF FOUND THEN
        SELECT * INTO m FROM public._payment_match_txn(k, g.amount, false, g.import_id, 'auto');
        IF m.result <> 'unmatched' THEN
          UPDATE public.payment_gateway_rows SET result = m.result, reason = coalesce(m.reason, ''), matched_source = m.m_source, matched_id = m.m_id WHERE txn_id = k AND result = 'unmatched';
          EXIT;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'payment auto match skipped: %', SQLERRM;
    END;
  END LOOP;
  RETURN NEW;
END $function$$riloyd_fn_336$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_auto_match()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_auto_match: %', SQLERRM; END;
END $riloyd_do_336$;
DO $riloyd_do_337$ DECLARE d text := $riloyd_fn_337$CREATE OR REPLACE FUNCTION public.payment_bulk_verify(_file_name text, _rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE imp uuid; x jsonb; t text; u text; amt numeric; cnt jsonb; m record;
  tot integer := 0; mat integer := 0; already integer := 0; un integer := 0; sus integer := 0;
BEGIN
  IF NOT public.payment_staff(true) THEN RAISE EXCEPTION 'Admin or Accounts access required'; END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) = 0 THEN RAISE EXCEPTION 'The file has no transaction IDs'; END IF;
  IF jsonb_array_length(_rows) > 5000 THEN RAISE EXCEPTION 'Upload at most 5,000 rows at a time'; END IF;
  INSERT INTO public.payment_gateway_imports (file_name) VALUES (left(coalesce(_file_name, ''), 200)) RETURNING id INTO imp;
  SELECT coalesce(jsonb_object_agg(k, c), '{}'::jsonb) INTO cnt
    FROM (SELECT public.payment_txn_norm(coalesce(nullif(y->>'txn', ''), y->>'utr')) AS k, count(*) AS c FROM jsonb_array_elements(_rows) y GROUP BY 1) z WHERE k <> '';
  FOR x IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    t := left(public.payment_txn_norm(x->>'txn'), 80);
    u := left(public.payment_txn_norm(x->>'utr'), 80);
    IF length(t) < 4 THEN t := u; u := ''; END IF;
    IF length(t) < 4 THEN CONTINUE; END IF;
    amt := CASE WHEN coalesce(x->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$' THEN (x->>'amount')::numeric ELSE NULL END;
    SELECT * INTO m FROM public._payment_match_txn(t, amt, coalesce((cnt->>t)::integer, 0) > 1, imp, 'bulk');
    IF m.result = 'unmatched' AND length(u) >= 4 AND u <> t THEN
      SELECT * INTO m FROM public._payment_match_txn(u, amt, false, imp, 'bulk');
      IF m.result <> 'unmatched' THEN t := u; END IF;
    END IF;
    INSERT INTO public.payment_gateway_rows (import_id, txn_id, amount, paid_on, payer, result, reason, matched_source, matched_id)
    VALUES (imp, t, amt, left(coalesce(x->>'date', ''), 40), left(coalesce(x->>'payer', ''), 120), m.result, coalesce(m.reason, ''), m.m_source, m.m_id);
    tot := tot + 1;
    IF m.result = 'matched' THEN mat := mat + 1; ELSIF m.result = 'already_verified' THEN already := already + 1;
    ELSIF m.result = 'suspect' THEN sus := sus + 1; ELSE un := un + 1; END IF;
  END LOOP;
  UPDATE public.payment_gateway_imports SET total_rows = tot, matched = mat, already_verified = already, unmatched = un, suspect = sus WHERE id = imp;
  RETURN jsonb_build_object('import_id', imp, 'total', tot, 'matched', mat, 'already_verified', already, 'unmatched', un, 'suspect', sus);
END $function$$riloyd_fn_337$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_bulk_verify(_file_name text, _rows jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_bulk_verify: %', SQLERRM; END;
END $riloyd_do_337$;
DO $riloyd_do_338$ DECLARE d text := $riloyd_fn_338$CREATE OR REPLACE FUNCTION public.payment_delete(_source text, _id uuid, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; removed integer := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM public.payment_txn_entries() e WHERE e.source = _source AND e.record_id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF _source IN ('programme', 'education') THEN
    DELETE FROM public.crm_collections WHERE form_source = _source AND form_record_id = _id;
    GET DIAGNOSTICS removed = ROW_COUNT;
  END IF;
  IF _source = 'programme' THEN
    DELETE FROM public.programme_payments WHERE id = _id;
  ELSIF _source = 'education' THEN
    UPDATE public.education_support_registrations
      SET payment_reference = NULL, payment_bank_reference = NULL, payment_status = 'pending'
      WHERE id = _id;
  ELSIF _source = 'crm' THEN
    DELETE FROM public.crm_collections WHERE id = _id;
  ELSE
    RAISE EXCEPTION 'Unknown payment source';
  END IF;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (auth.uid(), 'payment_deleted', _source, _id::text,
          jsonb_build_object('txn_id', v.txn_raw, 'utr', v.utr_raw, 'amount', v.amount, 'payer', v.payer, 'state', v.state,
                             'revenue_rows_removed', removed, 'note', btrim(coalesce(_note, ''))));
  RETURN 'deleted';
END $function$$riloyd_fn_338$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_delete(_source text, _id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_delete: %', SQLERRM; END;
END $riloyd_do_338$;
DO $riloyd_do_339$ DECLARE d text := $riloyd_fn_339$CREATE OR REPLACE FUNCTION public.payment_directory(_search text DEFAULT ''::text, _state text DEFAULT 'all'::text, _limit integer DEFAULT 300)
 RETURNS TABLE(source text, record_id uuid, txn_id text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamp with time zone, same_txn_count integer, in_gateway boolean, verified_by_bulk boolean, utr text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE q text := public.payment_txn_norm(_search); s text := lower(btrim(coalesce(_search, '')));
BEGIN
  IF NOT public.payment_staff() THEN RAISE EXCEPTION 'Admin, Accounts or Support access required'; END IF;
  RETURN QUERY
  WITH e AS MATERIALIZED (SELECT * FROM public.payment_txn_entries()),
  x AS (
    SELECT e.*, (SELECT count(*)::integer FROM e e2 WHERE e2.state <> 'rejected'
                  AND (e2.txn_norm IN (e.txn_norm, nullif(e.utr_norm, '')) OR (e2.utr_norm <> '' AND e2.utr_norm IN (e.txn_norm, nullif(e.utr_norm, ''))))) AS n
    FROM e
    WHERE (s = '' OR e.txn_norm LIKE '%' || q || '%' OR e.utr_norm LIKE '%' || q || '%' OR lower(e.ref_code) LIKE '%' || s || '%' OR lower(e.payer) LIKE '%' || s || '%' OR e.phone LIKE '%' || s || '%')
  )
  SELECT x.source, x.record_id, x.txn_raw, x.ref_code, x.payer, x.phone, x.programme, x.amount, x.state, x.submitted_at, x.n,
    EXISTS (SELECT 1 FROM public.payment_gateway_rows g WHERE g.txn_id = x.txn_norm OR (x.utr_norm <> '' AND g.txn_id = x.utr_norm)),
    EXISTS (SELECT 1 FROM public.payment_verification_log l WHERE l.source = x.source AND l.record_id = x.record_id AND l.method IN ('bulk','auto') AND l.action = 'verified'),
    x.utr_raw
  FROM x
  WHERE (_state = 'all' OR (_state = 'suspect' AND x.n > 1 AND x.state <> 'rejected') OR x.state = _state)
  ORDER BY (x.n > 1 AND x.state = 'unverified') DESC, (x.state = 'unverified') DESC, x.submitted_at DESC
  LIMIT least(greatest(coalesce(_limit, 300), 1), 1000);
END $function$$riloyd_fn_339$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_directory(_search text, _state text, _limit integer)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_directory: %', SQLERRM; END;
END $riloyd_do_339$;
DO $riloyd_do_340$ DECLARE d text := $riloyd_fn_340$CREATE OR REPLACE FUNCTION public.payment_key_count(_txn text, _utr text DEFAULT ''::text, _forms_only boolean DEFAULT false, _exclude uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT count(*)::integer FROM public.payment_txn_entries() e
  WHERE e.state <> 'rejected' AND (_exclude IS NULL OR e.record_id <> _exclude) AND (NOT _forms_only OR e.source <> 'crm')
    AND ((public.payment_txn_norm(_txn) <> '' AND public.payment_txn_norm(_txn) IN (e.txn_norm, e.utr_norm))
      OR (public.payment_txn_norm(_utr) <> '' AND public.payment_txn_norm(_utr) IN (e.txn_norm, e.utr_norm)))
$function$$riloyd_fn_340$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_key_count(_txn text, _utr text, _forms_only boolean, _exclude uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_key_count: %', SQLERRM; END;
END $riloyd_do_340$;
DO $riloyd_do_341$ DECLARE d text := $riloyd_fn_341$CREATE OR REPLACE FUNCTION public.payment_mark(_source text, _id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; n integer; r text; note text := btrim(coalesce(_note, '')); is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT public.payment_staff() THEN RAISE EXCEPTION 'Admin, Accounts or Support access required'; END IF;
  IF _approve IS NULL THEN RAISE EXCEPTION 'Choose verify or reject'; END IF;
  IF NOT _approve AND note = '' AND NOT is_admin THEN RAISE EXCEPTION 'Write why the payment is rejected'; END IF;
  SELECT * INTO v FROM (SELECT * FROM public.payment_txn_entries() e WHERE e.source = _source AND e.record_id = _id) x;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF v.state <> 'unverified' THEN RAISE EXCEPTION 'This payment is already %', v.state; END IF;
  n := public.payment_key_count(v.txn_norm, v.utr_norm);
  IF _approve AND n > 1 THEN
    IF NOT public.fin_access() THEN RAISE EXCEPTION 'Suspect: this transaction ID / UTR is on % entries. Only Admin or Accounts can verify it.', n; END IF;
    IF note = '' THEN RAISE EXCEPTION 'Suspect: this transaction ID / UTR is on % entries. Write a note saying why this one is genuine.', n; END IF;
  END IF;
  r := public._payment_apply(_source, _id, _approve, note, 'manual', NULL);
  IF r = 'own_collection' THEN RAISE EXCEPTION 'A different person must verify a sales collection'; END IF;
  IF r = 'needs_accounts' THEN RAISE EXCEPTION 'Sales collections are verified by Accounts or Admin'; END IF;
  IF r = 'skipped' THEN RAISE EXCEPTION 'This payment was already decided'; END IF;
  RETURN r;
END $function$$riloyd_fn_341$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_mark(_source text, _id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_mark: %', SQLERRM; END;
END $riloyd_do_341$;
DO $riloyd_do_342$ DECLARE d text := $riloyd_fn_342$CREATE OR REPLACE FUNCTION public.payment_nurture_candidates()
 RETURNS TABLE(source text, source_id uuid, ref_code text, name text, phone text, programme text, page text, registered_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT 'young_innovators'::text, y.id, y.application_code, y.guardian_name, y.guardian_phone, 'Young Innovators 2026', '/young-innovators-2026', y.created_at
  FROM public.young_innovators_registrations y
  WHERE y.created_at > now() - interval '14 days' AND y.status <> 'rejected'
    AND NOT EXISTS (SELECT 1 FROM public.programme_payments p WHERE p.status <> 'failed' AND (p.application_id = y.id OR p.provider_payment_id = y.application_code))
  UNION ALL
  SELECT 'registration'::text, r.id, r.application_code, r.full_name, r.phone,
    CASE r.category WHEN 'funding' THEN 'Funding Programme' ELSE 'Prototype Funding' END,
    CASE r.category WHEN 'funding' THEN '/funding-programme' ELSE '/prototype-funding' END, r.created_at
  FROM public.registration_applications r
  WHERE r.category IN ('funding','prototype') AND r.created_at > now() - interval '14 days' AND r.status <> 'rejected'
    AND NOT EXISTS (SELECT 1 FROM public.programme_payments p WHERE p.status <> 'failed' AND (p.application_id = r.id OR p.provider_payment_id = r.application_code))
  UNION ALL
  SELECT 'education'::text, e.id, coalesce(e.ack_number, e.registration_id, ''), e.student_name, e.mobile, 'Education Support', '/education-support', e.created_at
  FROM public.education_support_registrations e
  WHERE e.created_at > now() - interval '14 days' AND e.payment_status IN ('pending','failed') AND coalesce(btrim(e.payment_reference), '') = ''
$function$$riloyd_fn_342$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_nurture_candidates()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_nurture_candidates: %', SQLERRM; END;
END $riloyd_do_342$;
DO $riloyd_do_343$ DECLARE d text := $riloyd_fn_343$CREATE OR REPLACE FUNCTION public.payment_nurture_run()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; l record; tid uuid; n integer := 0;
BEGIN
  FOR c IN SELECT * FROM public.payment_nurture_candidates() LOOP
    INSERT INTO public.payment_nurture_steps (source, source_id, step, due_at) VALUES
      (c.source, c.source_id, 'reminder_1h', c.registered_at + interval '1 hour'),
      (c.source, c.source_id, 'reminder_morning', (((c.registered_at AT TIME ZONE 'Asia/Kolkata')::date + 1) + time '09:00') AT TIME ZONE 'Asia/Kolkata'),
      (c.source, c.source_id, 'bde_task_day3', c.registered_at + interval '3 days')
    ON CONFLICT (source, source_id, step) DO NOTHING;
    IF now() >= c.registered_at + interval '3 days' AND EXISTS (SELECT 1 FROM public.payment_nurture_steps s WHERE s.source = c.source AND s.source_id = c.source_id AND s.step = 'bde_task_day3' AND s.done_at IS NULL) THEN
      SELECT ld.owner_id, ld.customer_id INTO l FROM public.crm_leads ld WHERE ld.source = c.source AND ld.source_id = c.source_id LIMIT 1;
      IF FOUND AND l.owner_id IS NOT NULL THEN
        INSERT INTO public.crm_tasks (title, owner_id, customer_id, due_date, status, priority, description)
        VALUES (left('Payment drop-off: please call ' || coalesce(nullif(c.name, ''), 'this applicant'), 200), l.owner_id, l.customer_id,
          (now() AT TIME ZONE 'Asia/Kolkata')::date, 'open', 'urgent',
          format('%s registered for %s on %s (reference %s) but has not paid yet. Call %s and help them finish the payment.',
            coalesce(nullif(c.name, ''), 'This applicant'), c.programme, to_char(c.registered_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY'), coalesce(nullif(c.ref_code, ''), '—'), coalesce(nullif(c.phone, ''), 'them')))
        RETURNING id INTO tid;
        UPDATE public.payment_nurture_steps SET done_at = now(), channel = 'crm_task', task_id = tid WHERE source = c.source AND source_id = c.source_id AND step = 'bde_task_day3';
        n := n + 1;
      ELSE
        UPDATE public.payment_nurture_steps SET done_at = now(), channel = 'none', note = 'No sales owner on this lead' WHERE source = c.source AND source_id = c.source_id AND step = 'bde_task_day3';
      END IF;
    END IF;
  END LOOP;
  RETURN n;
END $function$$riloyd_fn_343$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_nurture_run()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_nurture_run: %', SQLERRM; END;
END $riloyd_do_343$;
DO $riloyd_do_344$ DECLARE d text := $riloyd_fn_344$CREATE OR REPLACE FUNCTION public.payment_rematch()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g record; m record; mat integer := 0; sus integer := 0;
BEGIN
  IF NOT public.payment_staff(true) THEN RAISE EXCEPTION 'Admin or Accounts access required'; END IF;
  FOR g IN SELECT DISTINCT ON (r.txn_id) r.txn_id, r.amount, r.import_id FROM public.payment_gateway_rows r WHERE r.result = 'unmatched' ORDER BY r.txn_id, r.created_at DESC LOOP
    SELECT * INTO m FROM public._payment_match_txn(g.txn_id, g.amount, false, g.import_id, 'bulk');
    IF m.result <> 'unmatched' THEN
      UPDATE public.payment_gateway_rows SET result = m.result, reason = coalesce(m.reason, ''), matched_source = m.m_source, matched_id = m.m_id WHERE txn_id = g.txn_id AND result = 'unmatched';
      IF m.result = 'matched' THEN mat := mat + 1; ELSIF m.result = 'suspect' THEN sus := sus + 1; END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('matched', mat, 'suspect', sus);
END $function$$riloyd_fn_344$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_rematch()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_rematch: %', SQLERRM; END;
END $riloyd_do_344$;
DO $riloyd_do_345$ DECLARE d text := $riloyd_fn_345$CREATE OR REPLACE FUNCTION public.payment_staff(_bulk boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR public.fin_access()
    OR (NOT _bulk AND public.c_department_access('support')))
$function$$riloyd_fn_345$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_staff(_bulk boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_staff: %', SQLERRM; END;
END $riloyd_do_345$;
DO $riloyd_do_346$ DECLARE d text := $riloyd_fn_346$CREATE OR REPLACE FUNCTION public.payment_txn_entries()
 RETURNS TABLE(source text, record_id uuid, txn_norm text, txn_raw text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamp with time zone, utr_norm text, utr_raw text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT 'programme'::text, p.id, public.payment_txn_norm(p.provider_reference), p.provider_reference, coalesce(p.provider_payment_id, ''), p.payer_name, coalesce(p.payer_phone, ''), p.programme,
    round(p.amount_paise / 100.0, 2), CASE p.status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, p.created_at,
    public.payment_txn_norm(p.bank_reference), coalesce(p.bank_reference, '')
  FROM public.programme_payments p WHERE coalesce(btrim(p.provider_reference), '') <> ''
  UNION ALL
  SELECT 'education'::text, e.id, public.payment_txn_norm(e.payment_reference), e.payment_reference, coalesce(e.ack_number, e.registration_id, ''), coalesce(e.student_name, ''), coalesce(e.mobile, ''), 'Education Support',
    coalesce(e.registration_fee, 0)::numeric, CASE e.payment_status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, coalesce(e.payment_reference_at, e.created_at),
    public.payment_txn_norm(e.payment_bank_reference), coalesce(e.payment_bank_reference, '')
  FROM public.education_support_registrations e WHERE coalesce(btrim(e.payment_reference), '') <> ''
  UNION ALL
  SELECT 'crm'::text, c.id, public.payment_txn_norm(c.reference), c.reference, c.code, c.payer_name, '', 'Sales collection', c.amount,
    CASE c.status WHEN 'verified' THEN 'verified' WHEN 'rejected' THEN 'rejected' ELSE 'unverified' END, c.created_at,
    public.payment_txn_norm(c.bank_reference), coalesce(c.bank_reference, '')
  FROM public.crm_collections c WHERE coalesce(btrim(c.reference), '') <> '' AND c.mode <> 'cash' AND c.form_record_id IS NULL
$function$$riloyd_fn_346$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_txn_entries()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_txn_entries: %', SQLERRM; END;
END $riloyd_do_346$;
DO $riloyd_do_347$ DECLARE d text := $riloyd_fn_347$CREATE OR REPLACE FUNCTION public.payment_txn_entries_for(_txn text)
 RETURNS TABLE(source text, record_id uuid, txn_norm text, txn_raw text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamp with time zone, utr_norm text, utr_raw text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT e.* FROM public.payment_txn_entries() e
  WHERE coalesce(_txn, '') <> '' AND (e.txn_norm = _txn OR e.utr_norm = _txn)
$function$$riloyd_fn_347$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_txn_entries_for(_txn text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_txn_entries_for: %', SQLERRM; END;
END $riloyd_do_347$;
DO $riloyd_do_348$ DECLARE d text := $riloyd_fn_348$CREATE OR REPLACE FUNCTION public.payment_txn_norm(_v text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT upper(regexp_replace(coalesce(_v, ''), '\s+', '', 'g')) $function$$riloyd_fn_348$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.payment_txn_norm(_v text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function payment_txn_norm: %', SQLERRM; END;
END $riloyd_do_348$;
DO $riloyd_do_349$ DECLARE d text := $riloyd_fn_349$CREATE OR REPLACE FUNCTION public.people_profile_safe_text(_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT left(btrim(regexp_replace(regexp_replace(coalesce(_value, ''),
    '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '', 'g'),
    '\+?[0-9][0-9 ().-]{7,}[0-9]', '', 'g')), 600)
$function$$riloyd_fn_349$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.people_profile_safe_text(_value text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function people_profile_safe_text: %', SQLERRM; END;
END $riloyd_do_349$;
DO $riloyd_do_350$ DECLARE d text := $riloyd_fn_350$CREATE OR REPLACE FUNCTION public.person_name(_uid uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF; RETURN coalesce((SELECT nullif(full_name,'') FROM crm_employee_profiles WHERE user_id=_uid),(SELECT nullif(full_name,'') FROM volunteers WHERE user_id=_uid LIMIT 1),(SELECT nullif(display_name,'') FROM profiles WHERE id=_uid),'Employee'); END;
$function$$riloyd_fn_350$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.person_name(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function person_name: %', SQLERRM; END;
END $riloyd_do_350$;
DO $riloyd_do_351$ DECLARE d text := $riloyd_fn_351$CREATE OR REPLACE FUNCTION public.pitch_applications()
 RETURNS TABLE(id uuid, application_code text, category text, full_name text, startup_name text, stage text, sector text, funding_required text, pitch_summary text, video_link text, has_deck boolean, payment_verified boolean, status text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  IF NOT public.pitch_can_score() THEN RAISE EXCEPTION 'Ventures desk or jury access required'; END IF;
  RETURN QUERY SELECT a.id, a.application_code, a.category, a.full_name, coalesce(a.details->>'startupName', ''), coalesce(a.details->>'startupStage', ''),
    coalesce(a.details->>'industry', ''), coalesce(a.details->>'fundingRequired', ''), coalesce(a.details->>'pitchSummary', ''), coalesce(a.details->>'videoLink', ''),
    a.document_path IS NOT NULL,
    EXISTS (SELECT 1 FROM public.programme_payments p WHERE p.status = 'paid' AND (p.application_id = a.id OR p.provider_payment_id = a.application_code)),
    a.status, a.created_at
  FROM public.registration_applications a WHERE a.category IN ('funding','prototype') ORDER BY a.created_at DESC LIMIT 1000;
END $function$$riloyd_fn_351$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.pitch_applications()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function pitch_applications: %', SQLERRM; END;
END $riloyd_do_351$;
DO $riloyd_do_352$ DECLARE d text := $riloyd_fn_352$CREATE OR REPLACE FUNCTION public.pitch_can_score()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR public.venture_is_juror() OR public.c_department_access('ventures'))
$function$$riloyd_fn_352$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.pitch_can_score()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function pitch_can_score: %', SQLERRM; END;
END $riloyd_do_352$;
DO $riloyd_do_353$ DECLARE d text := $riloyd_fn_353$CREATE OR REPLACE FUNCTION public.pitch_pass_mark()
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT 24::numeric $function$$riloyd_fn_353$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.pitch_pass_mark()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function pitch_pass_mark: %', SQLERRM; END;
END $riloyd_do_353$;
DO $riloyd_do_354$ DECLARE d text := $riloyd_fn_354$CREATE OR REPLACE FUNCTION public.pitch_round_average(_app uuid, _round text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT round(avg(problem + market + innovation + team)::numeric, 1) FROM public.pitch_scorecards WHERE application_id = _app AND round = _round
$function$$riloyd_fn_354$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.pitch_round_average(_app uuid, _round text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function pitch_round_average: %', SQLERRM; END;
END $riloyd_do_354$;
DO $riloyd_do_355$ DECLARE d text := $riloyd_fn_355$CREATE OR REPLACE FUNCTION public.pitch_scorecard_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prev text; a numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.registration_applications r WHERE r.id = NEW.application_id AND r.category IN ('funding','prototype')) THEN
    RAISE EXCEPTION 'Scorecards are only for Funding Programme and Prototype Funding applications';
  END IF;
  prev := CASE NEW.round WHEN 'round_2' THEN 'round_1' WHEN 'investor' THEN 'round_2' ELSE NULL END;
  IF prev IS NOT NULL THEN
    a := public.pitch_round_average(NEW.application_id, prev);
    IF a IS NULL OR a < public.pitch_pass_mark() THEN RAISE EXCEPTION 'The previous round must be passed first'; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$$riloyd_fn_355$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.pitch_scorecard_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function pitch_scorecard_guard: %', SQLERRM; END;
END $riloyd_do_355$;
DO $riloyd_do_356$ DECLARE d text := $riloyd_fn_356$CREATE OR REPLACE FUNCTION public.programme_payment_rejected_lost()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l uuid;
BEGIN
  IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' AND NEW.application_id IS NOT NULL THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source <> 'education' AND source_id = NEW.application_id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_356$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.programme_payment_rejected_lost()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function programme_payment_rejected_lost: %', SQLERRM; END;
END $riloyd_do_356$;
DO $riloyd_do_357$ DECLARE d text := $riloyd_fn_357$CREATE OR REPLACE FUNCTION public.public_team_directory()
 RETURNS TABLE(department text, designation text, full_name text, kind text, location text, member_id text, photo_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT e.department,e.designation,e.full_name,'employee'::text,''::text,e.employee_id,e.photo_url FROM employees e WHERE e.public_listing AND e.status='active'
 UNION ALL SELECT 'Volunteer', 'Volunteer',v.full_name,'volunteer',concat_ws(', ',nullif(v.district,''),nullif(v.state,'')),v.volunteer_code,NULL::text FROM volunteers v WHERE v.public_listing AND v.status='active'
$function$$riloyd_fn_357$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.public_team_directory()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function public_team_directory: %', SQLERRM; END;
END $riloyd_do_357$;
DO $riloyd_do_358$ DECLARE d text := $riloyd_fn_358$CREATE OR REPLACE FUNCTION public.push_subscribe(_endpoint text, _p256dh text, _auth text, _level text DEFAULT 'all'::text, _user_agent text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF _endpoint IS NULL OR _endpoint !~ '^https://' OR length(_endpoint) > 1000
     OR length(coalesce(_p256dh, '')) NOT BETWEEN 80 AND 100 OR length(coalesce(_auth, '')) NOT BETWEEN 16 AND 40 THEN
    RAISE EXCEPTION 'Invalid push subscription' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, level, user_agent)
  VALUES (auth.uid(), _endpoint, _p256dh, _auth, CASE WHEN _level = 'urgent' THEN 'urgent' ELSE 'all' END, left(coalesce(_user_agent, ''), 300))
  ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
    level = EXCLUDED.level, user_agent = EXCLUDED.user_agent, last_error = '', updated_at = now();
  -- At most 10 devices per person; the oldest drop off.
  DELETE FROM public.push_subscriptions WHERE user_id = auth.uid() AND id NOT IN (
    SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY updated_at DESC LIMIT 10);
END $function$$riloyd_fn_358$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.push_subscribe(_endpoint text, _p256dh text, _auth text, _level text, _user_agent text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function push_subscribe: %', SQLERRM; END;
END $riloyd_do_358$;
DO $riloyd_do_359$ DECLARE d text := $riloyd_fn_359$CREATE OR REPLACE FUNCTION public.push_unsubscribe(_endpoint text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  DELETE FROM public.push_subscriptions WHERE endpoint = _endpoint AND user_id = auth.uid();
$function$$riloyd_fn_359$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.push_unsubscribe(_endpoint text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function push_unsubscribe: %', SQLERRM; END;
END $riloyd_do_359$;
DO $riloyd_do_360$ DECLARE d text := $riloyd_fn_360$CREATE OR REPLACE FUNCTION public.queue_drive_document()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.document_path IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.document_path IS DISTINCT FROM OLD.document_path) THEN
    INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind)
    VALUES (TG_TABLE_NAME, NEW.id, 'file')
    ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_360$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.queue_drive_document()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function queue_drive_document: %', SQLERRM; END;
END $riloyd_do_360$;
DO $riloyd_do_361$ DECLARE d text := $riloyd_fn_361$CREATE OR REPLACE FUNCTION public.queue_new_uploaded_files()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE added integer;
BEGIN
 INSERT INTO public.uploaded_files(bucket,object_path,section,file_name,file_type,size_bytes,uploaded_at)
 SELECT o.bucket_id,o.name,
 CASE o.bucket_id WHEN 'customer-reports' THEN 'Customer reports' WHEN 'request-files' THEN 'Request attachments' WHEN 'hr-resumes' THEN 'HR resumes'
 WHEN 'venture-docs' THEN 'Business funding documents' WHEN 'investment-documents' THEN 'Startup pitch and investment documents' WHEN 'finance-proofs' THEN 'Finance proofs' WHEN 'crm-docs' THEN 'CRM documents' WHEN 'manpower-files' THEN 'Manpower files'
 WHEN 'marketing-assets' THEN 'Dashboard images and videos' WHEN 'letter-gard-files' THEN 'Letter Gard' WHEN 'registration-documents' THEN 'Registration documents' WHEN 'volunteer-photos' THEN 'Volunteer images' WHEN 'staff-library' THEN 'Staff file library' END,
 regexp_replace(o.name,'^.*/',''),coalesce(o.metadata->>'mimetype',''),coalesce(nullif(o.metadata->>'size','')::bigint,0),coalesce(o.updated_at,o.created_at,now())
 FROM storage.objects o WHERE o.bucket_id IN ('customer-reports','request-files','hr-resumes','venture-docs','investment-documents','finance-proofs','crm-docs','manpower-files','marketing-assets','letter-gard-files','registration-documents','volunteer-photos','staff-library')
 AND o.name NOT LIKE '%.emptyFolderPlaceholder'
 ON CONFLICT(bucket,object_path) DO UPDATE SET uploaded_at=excluded.uploaded_at,size_bytes=excluded.size_bytes,file_type=excluded.file_type,status='waiting',attempts=0,last_error='',drive_file_id=null,drive_link=null,copied_at=null
 WHERE uploaded_files.uploaded_at<excluded.uploaded_at;
 GET DIAGNOSTICS added=ROW_COUNT;
 RETURN added;
END $function$$riloyd_fn_361$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.queue_new_uploaded_files()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function queue_new_uploaded_files: %', SQLERRM; END;
END $riloyd_do_361$;
DO $riloyd_do_362$ DECLARE d text := $riloyd_fn_362$CREATE OR REPLACE FUNCTION public.queue_sheet_mirror()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind)
  VALUES (TG_TABLE_NAME, NEW.id, 'row')
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  RETURN NEW;
END $function$$riloyd_fn_362$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.queue_sheet_mirror()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function queue_sheet_mirror: %', SQLERRM; END;
END $riloyd_do_362$;
DO $riloyd_do_363$ DECLARE d text := $riloyd_fn_363$CREATE OR REPLACE FUNCTION public.referral_link_create(_name text, _form_key text DEFAULT NULL::text, _note text DEFAULT ''::text)
 RETURNS referral_named_links
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _me uuid := auth.uid(); _base text; _code text; _row public.referral_named_links; _i int := 0;
  _chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
BEGIN
  IF _me IS NULL OR NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _me AND active AND role IN ('SSM','SM','ASM','BDM','BDE','JBDE','sales')) THEN
    RAISE EXCEPTION 'Only active sales employees can create referral links' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(_name, ''))) < 2 OR length(btrim(_name)) > 120 THEN RAISE EXCEPTION 'Give the link a name (2–120 characters)'; END IF;
  IF _form_key IS NOT NULL AND _form_key NOT IN ('education','contact','startup','investor','mentor','business','young-innovators','foundation') THEN RAISE EXCEPTION 'Unknown form'; END IF;
  IF (SELECT count(*) FROM public.referral_named_links WHERE owner_id = _me) >= 200 THEN RAISE EXCEPTION 'You already have 200 links'; END IF;
  SELECT upper(regexp_replace(coalesce(employee_code, ''), '[^A-Za-z0-9]', '', 'g')) INTO _base FROM public.crm_employee_profiles WHERE user_id = _me;
  _base := left(coalesce(nullif(_base, ''), 'RL'), 24);
  LOOP
    _i := _i + 1;
    _code := _base || '-' || (SELECT string_agg(substr(_chars, 1 + floor(random() * length(_chars))::int, 1), '') FROM generate_series(1, 5));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.referral_named_links WHERE code = _code)
      AND NOT EXISTS (SELECT 1 FROM public.crm_employee_profiles WHERE upper(employee_code) = _code)
      AND NOT EXISTS (SELECT 1 FROM public.education_staff_access WHERE upper(referral_code) = _code)
      AND NOT EXISTS (SELECT 1 FROM public.coordinators WHERE upper(referral_code) = _code)
      AND NOT EXISTS (SELECT 1 FROM public.volunteers WHERE upper(referral_code) = _code);
    IF _i > 20 THEN RAISE EXCEPTION 'Could not make a unique code, please try again'; END IF;
  END LOOP;
  INSERT INTO public.referral_named_links (code, owner_id, name, form_key, note)
  VALUES (_code, _me, btrim(_name), _form_key, left(coalesce(_note, ''), 300)) RETURNING * INTO _row;
  RETURN _row;
END $function$$riloyd_fn_363$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.referral_link_create(_name text, _form_key text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function referral_link_create: %', SQLERRM; END;
END $riloyd_do_363$;
DO $riloyd_do_364$ DECLARE d text := $riloyd_fn_364$CREATE OR REPLACE FUNCTION public.referral_link_stats()
 RETURNS TABLE(id uuid, code text, name text, form_key text, note text, active boolean, created_at timestamp with time zone, owner_id uuid, owner_name text, forms_total bigint, completed bigint, in_progress bigint, payment_pending bigint, paid bigint, leads_open bigint, leads_won bigint, last_form_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE _me uuid := auth.uid(); _admin boolean;
BEGIN
  IF _me IS NULL THEN RETURN; END IF;
  _admin := public.has_role(_me, 'admin');
  RETURN QUERY
  WITH links AS (SELECT * FROM public.referral_named_links l WHERE _admin OR l.owner_id = _me),
  forms AS (
    SELECT upper(btrim(s.coordinator_code)) c, true done, false edu, NULL::text pay, s.created_at at FROM public.contact_submissions s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
    UNION ALL SELECT upper(btrim(s.coordinator_code)), true, false, NULL, s.created_at FROM public.registration_applications s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
    UNION ALL SELECT upper(btrim(s.coordinator_code)), true, false, NULL, s.created_at FROM public.foundation_submissions s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
    UNION ALL SELECT upper(btrim(s.coordinator_code)), true, false, NULL, s.created_at FROM public.programme_applications s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
    UNION ALL SELECT upper(btrim(s.coordinator_code)), true, false, NULL, s.created_at FROM public.young_innovators_registrations s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
    UNION ALL SELECT upper(btrim(s.coordinator_code)), s.form_status = 'completed', true, s.payment_status, s.created_at FROM public.education_support_registrations s WHERE s.coordinator_code IS NOT NULL AND btrim(s.coordinator_code) <> ''
  )
  SELECT l.id, l.code, l.name, l.form_key, l.note, l.active, l.created_at, l.owner_id, coalesce(public.person_name(l.owner_id), '')::text,
    (SELECT count(*) FROM forms f WHERE f.c = l.code),
    (SELECT count(*) FROM forms f WHERE f.c = l.code AND f.done),
    (SELECT count(*) FROM forms f WHERE f.c = l.code AND NOT f.done),
    (SELECT count(*) FROM forms f WHERE f.c = l.code AND f.edu AND coalesce(f.pay, '') <> 'paid'),
    (SELECT count(*) FROM forms f WHERE f.c = l.code AND f.edu AND f.pay = 'paid'),
    (SELECT count(*) FROM public.crm_leads cl WHERE cl.referral_code = l.code AND cl.stage NOT IN ('won','lost')),
    (SELECT count(*) FROM public.crm_leads cl WHERE cl.referral_code = l.code AND cl.stage = 'won'),
    (SELECT max(f.at) FROM forms f WHERE f.c = l.code)
  FROM links l ORDER BY l.created_at DESC;
END $function$$riloyd_fn_364$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.referral_link_stats()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function referral_link_stats: %', SQLERRM; END;
END $riloyd_do_364$;
DO $riloyd_do_365$ DECLARE d text := $riloyd_fn_365$CREATE OR REPLACE FUNCTION public.referral_named_links_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.code IS DISTINCT FROM OLD.code OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'The link code and its owner cannot be changed';
  END IF;
  NEW.name := left(btrim(NEW.name), 120); NEW.note := left(coalesce(NEW.note, ''), 300);
  IF length(NEW.name) < 2 THEN RAISE EXCEPTION 'Give the link a name'; END IF;
  RETURN NEW;
END $function$$riloyd_fn_365$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.referral_named_links_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function referral_named_links_guard: %', SQLERRM; END;
END $riloyd_do_365$;
DO $riloyd_do_366$ DECLARE d text := $riloyd_fn_366$CREATE OR REPLACE FUNCTION public.request_act(_id uuid, _action text, _note text DEFAULT ''::text, _ref text DEFAULT ''::text, _proof_path text DEFAULT ''::text, _account_id uuid DEFAULT NULL::uuid)
 RETURNS requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests; k text; s text; h integer; a text; BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
SELECT * INTO r FROM requests WHERE id=_id FOR UPDATE;
IF NOT FOUND OR NOT public.request_can_act(_id) THEN RAISE EXCEPTION 'Not authorized to act'; END IF;
SELECT kind,sla_hours INTO k,h FROM request_routes WHERE type=r.type; s:=r.current_step;
IF _action='paid' THEN RAISE EXCEPTION 'Payment posting deferred: use the finance-domain ledger integration'; END IF;
IF r.status<>'pending' THEN RAISE EXCEPTION 'Request is no longer pending'; END IF;
IF _action='reject' THEN IF nullif(trim(_note),'') IS NULL THEN RAISE EXCEPTION 'Rejection reason required'; END IF; r.status:='rejected'; a:='rejected';
ELSIF _action IN ('approve','resolve') THEN
IF k='ticket' THEN r.status:='resolved'; r.resolution:=coalesce(_note,''); a:='resolved';
ELSIF r.step_index+1<cardinality(r.steps) THEN r.step_index:=r.step_index+1; r.current_step:=r.steps[r.step_index+1]; r.due_at:=now()+make_interval(hours=>h); r.escalated_at:=NULL; a:='forwarded';
ELSE r.status:='approved'; a:='approved'; END IF;
ELSE RAISE EXCEPTION 'Invalid action'; END IF;
IF r.status<>'pending' THEN r.current_step:=NULL; r.due_at:=NULL; END IF;
UPDATE requests SET status=r.status,step_index=r.step_index,current_step=r.current_step,due_at=r.due_at,escalated_at=r.escalated_at,resolution=r.resolution,updated_at=now() WHERE id=_id;
IF r.status='approved' AND (r.type IN ('leave','wfh') OR k='attendance') THEN
INSERT INTO attendance_records(user_id,day,status,note,request_id)
SELECT r.applicant_id,x::date,CASE WHEN r.type='wfh' THEN 'wfh' WHEN r.type='leave' THEN CASE WHEN coalesce((r.details->>'half_day')::boolean,false) THEN 'half_day' ELSE 'leave' END ELSE coalesce(r.details->>'status','present') END,r.code,r.id
FROM generate_series(r.from_date::timestamp,r.to_date::timestamp,interval '1 day') x WHERE extract(dow FROM x)<>0
ON CONFLICT(user_id,day) DO UPDATE SET status=excluded.status,note=excluded.note,request_id=excluded.request_id,updated_at=now(); END IF;
PERFORM public._request_event(_id,a,_note,s); IF r.status='pending' THEN PERFORM public._request_dispatch(_id); END IF;
SELECT * INTO r FROM requests WHERE id=_id; RETURN r; END;
$function$$riloyd_fn_366$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_act(_id uuid, _action text, _note text, _ref text, _proof_path text, _account_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_act: %', SQLERRM; END;
END $riloyd_do_366$;
DO $riloyd_do_367$ DECLARE d text := $riloyd_fn_367$CREATE OR REPLACE FUNCTION public.request_can_act(_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.requests; k text; BEGIN
IF auth.uid() IS NULL THEN RETURN false; END IF;
SELECT * INTO r FROM requests WHERE id=_id; IF NOT FOUND OR r.applicant_id=auth.uid() THEN RETURN false; END IF;
SELECT kind INTO k FROM request_routes WHERE type=r.type;
IF k='money' AND EXISTS(SELECT 1 FROM request_events WHERE request_id=_id AND actor_id=auth.uid() AND action IN ('approved','forwarded','paid')) THEN RETURN false; END IF;
IF r.status='approved' AND k='money' THEN RETURN public._work_department('accounts'); END IF;
IF r.status<>'pending' THEN RETURN false; END IF;
IF public.has_role(auth.uid(), 'admin') THEN RETURN true; END IF;
IF r.current_step IN ('manager','coordinator') THEN RETURN r.manager_id=auth.uid(); END IF;
RETURN EXISTS(SELECT 1 FROM department_staff d WHERE d.user_id=auth.uid() AND d.active AND d.department=r.current_step AND (r.current_step<>'finance' OR (d.level='manager' AND (d.approval_limit IS NULL OR r.amount<=d.approval_limit)))); END;
$function$$riloyd_fn_367$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_can_act(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_can_act: %', SQLERRM; END;
END $riloyd_do_367$;
DO $riloyd_do_368$ DECLARE d text := $riloyd_fn_368$CREATE OR REPLACE FUNCTION public.request_cancel(_id uuid, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests; BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
SELECT * INTO r FROM requests WHERE id=_id FOR UPDATE;
IF r.applicant_id IS DISTINCT FROM auth.uid() OR NOT(r.status='pending' OR (r.status='approved' AND r.type IN ('leave','wfh','volunteer_absence') AND r.from_date>(now() AT TIME ZONE 'Asia/Kolkata')::date)) THEN RAISE EXCEPTION 'Cannot cancel'; END IF;
UPDATE requests SET status='cancelled',current_step=NULL,due_at=NULL,updated_at=now() WHERE id=_id;
DELETE FROM attendance_records WHERE request_id=_id AND day>(now() AT TIME ZONE 'Asia/Kolkata')::date AND check_in IS NULL;
PERFORM public._request_event(_id,'cancelled',_note,r.current_step); END;
$function$$riloyd_fn_368$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_cancel(_id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_cancel: %', SQLERRM; END;
END $riloyd_do_368$;
DO $riloyd_do_369$ DECLARE d text := $riloyd_fn_369$CREATE OR REPLACE FUNCTION public.request_comment(_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL OR NOT public._request_visible(_id) THEN RAISE EXCEPTION 'Not authorized'; END IF; IF nullif(trim(_note),'') IS NULL THEN RAISE EXCEPTION 'Comment required'; END IF; PERFORM public._request_event(_id,'comment',_note,NULL); END;
$function$$riloyd_fn_369$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_comment(_id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_comment: %', SQLERRM; END;
END $riloyd_do_369$;
DO $riloyd_do_370$ DECLARE d text := $riloyd_fn_370$CREATE OR REPLACE FUNCTION public.request_on_behalf_people()
 RETURNS TABLE(user_id uuid, name text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.user_id, public.person_name(m.user_id), m.role
  FROM public.crm_memberships m
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.crm_memberships me WHERE me.user_id = auth.uid() AND me.active AND me.role IN ('BDM','ASM','SM','SSM'))
    AND m.active AND m.user_id <> auth.uid()
    AND m.user_id = ANY(public.crm_downline(auth.uid()))
  ORDER BY 2
$function$$riloyd_fn_370$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_on_behalf_people()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_on_behalf_people: %', SQLERRM; END;
END $riloyd_do_370$;
DO $riloyd_do_371$ DECLARE d text := $riloyd_fn_371$CREATE OR REPLACE FUNCTION public.request_submit(_type text, _title text, _description text DEFAULT ''::text, _details jsonb DEFAULT '{}'::jsonb, _from date DEFAULT NULL::date, _to date DEFAULT NULL::date, _amount numeric DEFAULT NULL::numeric, _priority text DEFAULT 'normal'::text)
 RETURNS requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rt request_routes; r requests; st text[]; mgr uuid; n integer; d numeric; isvol boolean; allowance numeric; reserved numeric; BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
IF nullif(_details->>'client_key','') IS NOT NULL THEN SELECT * INTO r FROM requests WHERE applicant_id=auth.uid() AND details->>'client_key'=_details->>'client_key'; IF FOUND THEN RETURN r; END IF; END IF;
SELECT * INTO rt FROM request_routes WHERE type=_type AND active; IF NOT FOUND THEN RAISE EXCEPTION 'Inactive request type'; END IF;
SELECT EXISTS(SELECT 1 FROM volunteers WHERE user_id=auth.uid() AND status='active') INTO isvol;
IF rt.audience='volunteer' AND NOT isvol THEN RAISE EXCEPTION 'Active volunteer required'; END IF;
IF rt.audience='employee' AND NOT (EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=auth.uid() AND active) OR EXISTS(SELECT 1 FROM department_staff WHERE user_id=auth.uid() AND active) OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Employee access required'; END IF;
IF length(trim(_title)) NOT BETWEEN 1 AND 150 OR jsonb_typeof(_details)<>'object' THEN RAISE EXCEPTION 'Invalid request'; END IF;
IF rt.kind IN ('leave','attendance') THEN
IF _from IS NULL OR _to IS NULL OR _to<_from OR _to-_from>366 OR extract(year FROM _from)<>extract(year FROM _to) THEN RAISE EXCEPTION 'Invalid dates (same year, up to 366 days)'; END IF;
SELECT count(*) INTO d FROM generate_series(_from::timestamp,_to::timestamp,interval '1 day') x WHERE extract(dow FROM x)<>0;
IF coalesce((_details->>'half_day')::boolean,false) THEN IF _from<>_to THEN RAISE EXCEPTION 'Half day requires one date'; END IF; d:=d/2; END IF;
END IF;
IF _type='leave' THEN
SELECT days_per_year INTO allowance FROM leave_policies WHERE leave_type=_details->>'leave_type'; IF NOT FOUND OR d<=0 THEN RAISE EXCEPTION 'Invalid leave'; END IF;
IF EXISTS(SELECT 1 FROM requests WHERE applicant_id=auth.uid() AND type='leave' AND status IN ('pending','approved') AND from_date<=_to AND to_date>=_from) THEN RAISE EXCEPTION 'Overlapping leave'; END IF;
SELECT coalesce(sum(days),0) INTO reserved FROM requests WHERE applicant_id=auth.uid() AND type='leave' AND status IN ('pending','approved') AND details->>'leave_type'=_details->>'leave_type' AND extract(year FROM from_date)=extract(year FROM _from);
IF _details->>'leave_type'<>'unpaid' AND reserved+d>allowance THEN RAISE EXCEPTION 'Insufficient leave balance'; END IF;
END IF;
IF rt.kind='money' AND (_amount IS NULL OR _amount<=0) THEN RAISE EXCEPTION 'Positive amount required'; END IF;
mgr:=public._work_manager(auth.uid()); st:=CASE WHEN mgr IS NOT NULL THEN rt.steps ELSE array_remove(array_remove(rt.steps_no_manager,'manager'),'coordinator') END;
IF coalesce(cardinality(st),0)=0 THEN st:=ARRAY['admin']; END IF;
IF NOT st <@ ARRAY['manager','coordinator','hr','support','accounts','finance','admin']::text[] THEN RAISE EXCEPTION 'Invalid approval route'; END IF;
INSERT INTO public.work_request_counters(period,last_serial) VALUES(to_char(now(),'YYMM'),1) ON CONFLICT(period) DO UPDATE SET last_serial=work_request_counters.last_serial+1 RETURNING last_serial INTO n;
INSERT INTO requests(code,type,title,description,applicant_id,applicant_name,applicant_role,manager_id,steps,current_step,from_date,to_date,days,amount,details,priority,due_at)
VALUES('REQ-'||to_char(now(),'YYMM')||'-'||lpad(n::text,greatest(5,length(n::text)),'0'),_type,trim(_title),coalesce(_description,''),auth.uid(),public.person_name(auth.uid()),CASE WHEN isvol THEN 'volunteer' ELSE 'employee' END,mgr,st,st[1],_from,_to,d,_amount,coalesce(_details,'{}'),_priority,now()+make_interval(hours=>rt.sla_hours)) RETURNING * INTO r;
PERFORM public._request_event(r.id,'submitted','',r.current_step); PERFORM public._request_dispatch(r.id); RETURN r; END;
$function$$riloyd_fn_371$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_submit(_type text, _title text, _description text, _details jsonb, _from date, _to date, _amount numeric, _priority text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_submit: %', SQLERRM; END;
END $riloyd_do_371$;
DO $riloyd_do_372$ DECLARE d text := $riloyd_fn_372$CREATE OR REPLACE FUNCTION public.request_submit_for(_applicant uuid, _type text, _title text, _description text DEFAULT ''::text, _details jsonb DEFAULT '{}'::jsonb, _from date DEFAULT NULL::date, _to date DEFAULT NULL::date, _amount numeric DEFAULT NULL::numeric, _priority text DEFAULT 'normal'::text)
 RETURNS requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rt request_routes; r requests; st text[]; mgr uuid; n integer; d numeric; allowance numeric; reserved numeric; me uuid := auth.uid(); det jsonb; BEGIN
IF me IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
IF NOT EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=me AND active AND role IN ('BDM','ASM','SM','SSM')) THEN RAISE EXCEPTION 'Only a BDM, ASM, SM or SSM can raise a request for a junior' USING ERRCODE='42501'; END IF;
IF _applicant IS NULL OR _applicant=me OR NOT (_applicant = ANY(public.crm_downline(me))) OR NOT EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=_applicant AND active) THEN RAISE EXCEPTION 'You can raise requests only for active people in your own team' USING ERRCODE='42501'; END IF;
IF _type IN ('resignation','complaint') THEN RAISE EXCEPTION 'This request must be raised by the person themselves'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(_applicant::text,0));
IF jsonb_typeof(coalesce(_details,'{}'::jsonb))<>'object' THEN RAISE EXCEPTION 'Invalid request'; END IF;
IF nullif(_details->>'client_key','') IS NOT NULL THEN SELECT * INTO r FROM requests WHERE applicant_id=_applicant AND details->>'client_key'=_details->>'client_key'; IF FOUND THEN RETURN r; END IF; END IF;
SELECT * INTO rt FROM request_routes WHERE type=_type AND active; IF NOT FOUND THEN RAISE EXCEPTION 'Inactive request type'; END IF;
IF rt.audience NOT IN ('employee','all') THEN RAISE EXCEPTION 'This request type is not for employees'; END IF;
IF length(trim(_title)) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Invalid request'; END IF;
IF rt.kind IN ('leave','attendance') THEN
IF _from IS NULL OR _to IS NULL OR _to<_from OR _to-_from>366 OR extract(year FROM _from)<>extract(year FROM _to) THEN RAISE EXCEPTION 'Invalid dates (same year, up to 366 days)'; END IF;
SELECT count(*) INTO d FROM generate_series(_from::timestamp,_to::timestamp,interval '1 day') x WHERE extract(dow FROM x)<>0;
IF coalesce((_details->>'half_day')::boolean,false) THEN IF _from<>_to THEN RAISE EXCEPTION 'Half day requires one date'; END IF; d:=d/2; END IF;
END IF;
IF _type='leave' THEN
SELECT days_per_year INTO allowance FROM leave_policies WHERE leave_type=_details->>'leave_type'; IF NOT FOUND OR d<=0 THEN RAISE EXCEPTION 'Invalid leave'; END IF;
IF EXISTS(SELECT 1 FROM requests WHERE applicant_id=_applicant AND type='leave' AND status IN ('pending','approved') AND from_date<=_to AND to_date>=_from) THEN RAISE EXCEPTION 'Overlapping leave'; END IF;
SELECT coalesce(sum(days),0) INTO reserved FROM requests WHERE applicant_id=_applicant AND type='leave' AND status IN ('pending','approved') AND details->>'leave_type'=_details->>'leave_type' AND extract(year FROM from_date)=extract(year FROM _from);
IF _details->>'leave_type'<>'unpaid' AND reserved+d>allowance THEN RAISE EXCEPTION 'Insufficient leave balance'; END IF;
END IF;
IF rt.kind='money' AND (_amount IS NULL OR _amount<=0) THEN RAISE EXCEPTION 'Positive amount required'; END IF;
mgr:=public._work_manager(_applicant);
IF mgr=me THEN mgr:=public._work_manager(me); END IF;  -- the raiser never approves their own raise
st:=CASE WHEN mgr IS NOT NULL THEN rt.steps ELSE array_remove(array_remove(rt.steps_no_manager,'manager'),'coordinator') END;
IF coalesce(cardinality(st),0)=0 THEN st:=ARRAY['admin']; END IF;
IF NOT st <@ ARRAY['manager','coordinator','hr','support','accounts','finance','admin']::text[] THEN RAISE EXCEPTION 'Invalid approval route'; END IF;
det:=coalesce(_details,'{}'::jsonb)||jsonb_build_object('raised_by',me,'raised_by_name',public.person_name(me));
INSERT INTO public.work_request_counters(period,last_serial) VALUES(to_char(now(),'YYMM'),1) ON CONFLICT(period) DO UPDATE SET last_serial=work_request_counters.last_serial+1 RETURNING last_serial INTO n;
INSERT INTO requests(code,type,title,description,applicant_id,applicant_name,applicant_role,manager_id,steps,current_step,from_date,to_date,days,amount,details,priority,due_at)
VALUES('REQ-'||to_char(now(),'YYMM')||'-'||lpad(n::text,greatest(5,length(n::text)),'0'),_type,trim(_title),coalesce(_description,''),_applicant,public.person_name(_applicant),'employee',mgr,st,st[1],_from,_to,d,_amount,det,coalesce(nullif(_priority,''),'normal'),now()+make_interval(hours=>rt.sla_hours)) RETURNING * INTO r;
PERFORM public._request_event(r.id,'submitted','Raised by '||public.person_name(me)||' on behalf of '||r.applicant_name,r.current_step); PERFORM public._request_dispatch(r.id); RETURN r; END;
$function$$riloyd_fn_372$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.request_submit_for(_applicant uuid, _type text, _title text, _description text, _details jsonb, _from date, _to date, _amount numeric, _priority text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function request_submit_for: %', SQLERRM; END;
END $riloyd_do_372$;
DO $riloyd_do_373$ DECLARE d text := $riloyd_fn_373$CREATE OR REPLACE FUNCTION public.requeue_all_google_copies(_include_documents boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _count integer := 0;
  _n integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'contact_submissions', id, 'row' FROM public.contact_submissions
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'registration_applications', id, 'row' FROM public.registration_applications
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'programme_applications', id, 'row' FROM public.programme_applications
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'foundation_submissions', id, 'row' FROM public.foundation_submissions
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'young_innovators_registrations', id, 'row' FROM public.young_innovators_registrations
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'prototype_submissions', id, 'row' FROM public.prototype_submissions
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'crm_leads', id, 'row' FROM public.crm_leads
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'programme_payments', id, 'row' FROM public.programme_payments
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind) SELECT 'uploaded_files', id, 'row' FROM public.uploaded_files
  ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
  GET DIAGNOSTICS _n = ROW_COUNT; _count := _count + _n;
  IF _include_documents THEN
    INSERT INTO public.sheet_mirror_queue (source_table, row_id, kind)
    SELECT 'registration_applications', id, 'file' FROM public.registration_applications WHERE document_path IS NOT NULL
    ON CONFLICT (source_table, row_id, kind) DO UPDATE SET queued_at = now(), attempts = 0, last_error = '';
    UPDATE public.uploaded_files SET status = 'waiting', attempts = 0, last_error = '' WHERE status = 'failed';
  END IF;
  RETURN _count;
END $function$$riloyd_fn_373$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.requeue_all_google_copies(_include_documents boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function requeue_all_google_copies: %', SQLERRM; END;
END $riloyd_do_373$;
DO $riloyd_do_374$ DECLARE d text := $riloyd_fn_374$CREATE OR REPLACE FUNCTION public.research_add_lead(_request uuid, _lead jsonb, _verified boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result uuid; r public.research_requests;
BEGIN
 IF auth.uid() IS NULL OR NOT public.c_department_access('research') THEN RAISE EXCEPTION 'Research access required'; END IF;
 SELECT * INTO r FROM public.research_requests WHERE id=_request FOR UPDATE;
 IF NOT FOUND OR r.status IN ('delivered','cancelled') THEN RAISE EXCEPTION 'Request closed or missing'; END IF;
 IF coalesce(length(trim(_lead->>'company')),0)=0 THEN RAISE EXCEPTION 'Company required'; END IF;
 IF (SELECT count(*) FROM public.research_request_leads WHERE request_id=_request)>=r.quantity THEN RAISE EXCEPTION 'Requested quantity reached'; END IF;
 INSERT INTO public.research_leads(company,contact_name,designation,phone,email,website,industry,location,notes,verified_at,verified_by,created_by)
 VALUES(_lead->>'company',coalesce(_lead->>'contact_name',''),coalesce(_lead->>'designation',''),coalesce(_lead->>'phone',''),coalesce(_lead->>'email',''),coalesce(_lead->>'website',''),coalesce(_lead->>'industry',''),coalesce(_lead->>'location',''),coalesce(_lead->>'notes',''),CASE WHEN _verified THEN now() END,CASE WHEN _verified THEN auth.uid() END,auth.uid()) RETURNING id INTO result;
 INSERT INTO public.research_request_leads(request_id,lead_id) VALUES(_request,result);
 UPDATE public.research_requests SET status=CASE WHEN status='open' THEN 'in_progress' ELSE status END,updated_at=now() WHERE id=_request; RETURN result;
END $function$$riloyd_fn_374$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_add_lead(_request uuid, _lead jsonb, _verified boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_add_lead: %', SQLERRM; END;
END $riloyd_do_374$;
DO $riloyd_do_375$ DECLARE d text := $riloyd_fn_375$CREATE OR REPLACE FUNCTION public.research_cancel(_request uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 UPDATE public.research_requests SET status='cancelled',updated_at=now() WHERE id=_request AND (requested_by=auth.uid() OR public.c_department_access('research')) AND status NOT IN ('delivered','cancelled');
 IF NOT FOUND THEN RAISE EXCEPTION 'Request unavailable'; END IF; RETURN true;
END $function$$riloyd_fn_375$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_cancel(_request uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_cancel: %', SQLERRM; END;
END $riloyd_do_375$;
DO $riloyd_do_376$ DECLARE d text := $riloyd_fn_376$CREATE OR REPLACE FUNCTION public.research_deliver(_request uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.research_requests; n integer; total integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.c_department_access('research') THEN RAISE EXCEPTION 'Research access required'; END IF;
 SELECT * INTO r FROM public.research_requests WHERE id=_request FOR UPDATE;
 IF NOT FOUND OR r.status IN ('delivered','cancelled') THEN RAISE EXCEPTION 'Request closed or missing'; END IF;
 UPDATE public.research_request_leads x SET delivered_at=now() FROM public.research_leads l WHERE x.request_id=_request AND x.lead_id=l.id AND x.delivered_at IS NULL AND l.verified_at>=now()-interval '90 days';
 GET DIAGNOSTICS n=ROW_COUNT;
 SELECT count(*) INTO total FROM public.research_request_leads WHERE request_id=_request AND delivered_at IS NOT NULL;
 UPDATE public.research_requests SET status=CASE WHEN total>=quantity THEN 'delivered' WHEN total>0 THEN 'partial' ELSE 'in_progress' END,updated_at=now() WHERE id=_request; RETURN n;
END $function$$riloyd_fn_376$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_deliver(_request uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_deliver: %', SQLERRM; END;
END $riloyd_do_376$;
DO $riloyd_do_377$ DECLARE d text := $riloyd_fn_377$CREATE OR REPLACE FUNCTION public.research_request_create(_title text, _criteria text, _industry text, _location text, _quantity integer, _difficulty text, _department text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date := (now() AT TIME ZONE 'Asia/Kolkata')::date; days integer; result uuid; nm text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF length(trim(_title))<3 OR _quantity IS NULL OR _quantity NOT BETWEEN 1 AND 10000 OR _difficulty IS NULL OR _difficulty NOT IN ('simple','medium','advanced') THEN RAISE EXCEPTION 'Invalid request'; END IF;
 days:=CASE _difficulty WHEN 'simple' THEN 2 WHEN 'medium' THEN 5 ELSE 10 END;
 WHILE days>0 LOOP d:=d+1; IF extract(dow FROM d)<>0 THEN days:=days-1; END IF; END LOOP;
 SELECT display_name INTO nm FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.research_requests(title,requested_by,requester_name,criteria,industry,location,quantity,difficulty,department,due_date)
 VALUES(trim(_title),auth.uid(),coalesce(nm,'Member'),coalesce(_criteria,''),coalesce(_industry,''),coalesce(_location,''),_quantity,_difficulty,coalesce(_department,''),d) RETURNING id INTO result; RETURN result;
END $function$$riloyd_fn_377$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_request_create(_title text, _criteria text, _industry text, _location text, _quantity integer, _difficulty text, _department text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_request_create: %', SQLERRM; END;
END $riloyd_do_377$;
DO $riloyd_do_378$ DECLARE d text := $riloyd_fn_378$CREATE OR REPLACE FUNCTION public.research_reuse_leads(_request uuid, _limit integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.research_requests; n integer; cap integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.c_department_access('research') THEN RAISE EXCEPTION 'Research access required'; END IF;
 SELECT * INTO r FROM public.research_requests WHERE id=_request FOR UPDATE;
 IF NOT FOUND OR r.status IN ('delivered','cancelled') THEN RAISE EXCEPTION 'Request closed or missing'; END IF;
 SELECT greatest(0,least(coalesce(_limit,0),r.quantity-count(*)::integer)) INTO cap FROM public.research_request_leads WHERE request_id=_request;
 INSERT INTO public.research_request_leads(request_id,lead_id,reused)
 SELECT _request,l.id,true FROM public.research_leads l WHERE l.verified_at>=now()-interval '90 days' AND (r.industry='' OR l.industry ILIKE '%'||r.industry||'%') AND (r.location='' OR l.location ILIKE '%'||r.location||'%') AND NOT EXISTS(SELECT 1 FROM public.research_request_leads x WHERE x.request_id=_request AND x.lead_id=l.id) ORDER BY l.verified_at DESC,l.id LIMIT cap ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n>0 THEN UPDATE public.research_requests SET status=CASE WHEN status='open' THEN 'in_progress' ELSE status END,updated_at=now() WHERE id=_request; END IF; RETURN n;
END $function$$riloyd_fn_378$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_reuse_leads(_request uuid, _limit integer)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_reuse_leads: %', SQLERRM; END;
END $riloyd_do_378$;
DO $riloyd_do_379$ DECLARE d text := $riloyd_fn_379$CREATE OR REPLACE FUNCTION public.research_reverify(_lead uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.c_department_access('research') THEN RAISE EXCEPTION 'Research access required'; END IF;
 UPDATE public.research_leads SET verified_at=now(),verified_by=auth.uid(),updated_at=now() WHERE id=_lead;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF; RETURN true;
END $function$$riloyd_fn_379$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.research_reverify(_lead uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function research_reverify: %', SQLERRM; END;
END $riloyd_do_379$;
DO $riloyd_do_380$ DECLARE d text := $riloyd_fn_380$CREATE OR REPLACE FUNCTION public.reward_scheme_for_employee(_audience text, _creator uuid, _employee uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE _audience WHEN 'all' THEN true WHEN 'own' THEN _employee = _creator ELSE _employee = ANY(public.crm_team_ids(_creator)) END
$function$$riloyd_fn_380$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.reward_scheme_for_employee(_audience text, _creator uuid, _employee uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function reward_scheme_for_employee: %', SQLERRM; END;
END $riloyd_do_380$;
DO $riloyd_do_381$ DECLARE d text := $riloyd_fn_381$CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$$riloyd_fn_381$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.rls_auto_enable()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function rls_auto_enable: %', SQLERRM; END;
END $riloyd_do_381$;
DO $riloyd_do_382$ DECLARE d text := $riloyd_fn_382$CREATE OR REPLACE FUNCTION public.run_request_escalations()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests; n integer:=0; BEGIN
IF coalesce(auth.role(),'')<>'service_role' AND (auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Service role or admin required'; END IF;
IF NOT public.escalation_enabled() THEN RETURN 0; END IF;
FOR r IN SELECT * FROM requests WHERE status='pending' AND due_at<now() AND escalated_at IS NULL FOR UPDATE SKIP LOCKED LOOP
UPDATE requests SET escalated_at=now(),updated_at=now() WHERE id=r.id;
PERFORM public._request_event(r.id,'escalated','SLA exceeded',r.current_step);
INSERT INTO notifications(user_id,kind,title,body,link) SELECT user_id,'alert',r.code||' overdue',r.title,'request:'||r.id FROM user_roles WHERE role::text='admin'; n:=n+1;
END LOOP; RETURN n; END;
$function$$riloyd_fn_382$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.run_request_escalations()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function run_request_escalations: %', SQLERRM; END;
END $riloyd_do_382$;
DO $riloyd_do_383$ DECLARE d text := $riloyd_fn_383$CREATE OR REPLACE FUNCTION public.set_profile_verification(_id uuid, _status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prev text;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF _status NOT IN ('verified','non_verified','riloyd_approved') OR _status IS NULL THEN RAISE EXCEPTION 'Invalid verification category'; END IF;
 SELECT verification_status INTO prev FROM public.people_profiles WHERE id=_id AND person_group IN ('mentors','startups','investors') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mentor, startup or investor profile required'; END IF;
 UPDATE public.people_profiles SET verification_status=_status,verification_by=auth.uid(),verification_at=now() WHERE id=_id;
 INSERT INTO public.profile_verification_events(profile_id,actor,old_status,new_status) VALUES(_id,auth.uid(),prev,_status);
END $function$$riloyd_fn_383$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.set_profile_verification(_id uuid, _status text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function set_profile_verification: %', SQLERRM; END;
END $riloyd_do_383$;
DO $riloyd_do_384$ DECLARE d text := $riloyd_fn_384$CREATE OR REPLACE FUNCTION public.signup_capture_investment_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE amount_text text;
BEGIN
  IF NEW.user_type = 'investor' AND NEW.investment_amount IS NULL THEN
    SELECT raw_user_meta_data->>'investment_amount' INTO amount_text FROM auth.users WHERE id = NEW.user_id;
    IF amount_text IS NOT NULL AND amount_text <> '' THEN
      IF amount_text !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Enter a valid investment amount in INR'; END IF;
      NEW.investment_amount := amount_text::numeric;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$$riloyd_fn_384$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.signup_capture_investment_amount()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function signup_capture_investment_amount: %', SQLERRM; END;
END $riloyd_do_384$;
DO $riloyd_do_385$ DECLARE d text := $riloyd_fn_385$CREATE OR REPLACE FUNCTION public.signup_request_admin_decide(_id uuid, _approve boolean, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Only Admin can grant portal access'; END IF;
  UPDATE public.account_signup_requests SET admin_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    admin_note = left(_note, 500), admin_decided_by = auth.uid(), admin_decided_at = now(), updated_at = now()
  WHERE id = _id;
END $function$$riloyd_fn_385$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.signup_request_admin_decide(_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function signup_request_admin_decide: %', SQLERRM; END;
END $riloyd_do_385$;
DO $riloyd_do_386$ DECLARE d text := $riloyd_fn_386$CREATE OR REPLACE FUNCTION public.signup_request_staff_decide(_id uuid, _approve boolean, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.account_signup_requests SET staff_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    staff_note = left(_note, 500), staff_decided_at = now(), updated_at = now()
  WHERE id = _id AND mapped_staff_id = auth.uid() AND auth.uid() IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the mapped employee can approve this account setup'; END IF;
END $function$$riloyd_fn_386$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.signup_request_staff_decide(_id uuid, _approve boolean, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function signup_request_staff_decide: %', SQLERRM; END;
END $riloyd_do_386$;
DO $riloyd_do_387$ DECLARE d text := $riloyd_fn_387$CREATE OR REPLACE FUNCTION public.staff_library_files_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at = now(); RETURN NEW; END $function$$riloyd_fn_387$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.staff_library_files_touch()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function staff_library_files_touch: %', SQLERRM; END;
END $riloyd_do_387$;
DO $riloyd_do_388$ DECLARE d text := $riloyd_fn_388$CREATE OR REPLACE FUNCTION public.staff_profiles_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at := now(); RETURN NEW; END $function$$riloyd_fn_388$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.staff_profiles_touch()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function staff_profiles_touch: %', SQLERRM; END;
END $riloyd_do_388$;
DO $riloyd_do_389$ DECLARE d text := $riloyd_fn_389$CREATE OR REPLACE FUNCTION public.startup_save_company(_input jsonb, _id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid:=auth.uid(); result_id uuid; request_row public.account_signup_requests;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 SELECT * INTO request_row FROM public.account_signup_requests WHERE user_id=uid;
 IF FOUND THEN
  IF request_row.user_type <> 'startup' OR request_row.admin_status <> 'approved' THEN RAISE EXCEPTION 'Administrator must approve a startup account before company registration'; END IF;
 END IF;
 IF jsonb_typeof(_input) <> 'object' OR length(btrim(coalesce(_input->>'name',''))) NOT BETWEEN 2 AND 160 OR length(coalesce(_input->>'phone','')) NOT BETWEEN 8 AND 20 OR length(_input::text)>20000 THEN RAISE EXCEPTION 'Check company name and phone'; END IF;
 IF coalesce(_input->>'kind','startup') NOT IN ('startup','business','manpower') THEN RAISE EXCEPTION 'Invalid company type'; END IF;
 IF _id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.venture_clients WHERE owner_user_id=uid) THEN RAISE EXCEPTION 'Your company is already registered'; END IF;
  INSERT INTO public.venture_clients(owner_user_id,kind,category,name,sector,founder_name,email,phone,city,website,pitch)
  VALUES(uid,coalesce(_input->>'kind','startup'),coalesce(_input->>'category','idea'),btrim(_input->>'name'),left(coalesce(_input->>'sector',''),160),left(coalesce(_input->>'founder_name',''),120),left(coalesce(_input->>'email',''),254),_input->>'phone',left(coalesce(_input->>'city',''),120),left(coalesce(_input->>'website',''),500),left(coalesce(_input->>'pitch',''),10000)) RETURNING id INTO result_id;
 ELSE
  UPDATE public.venture_clients SET name=btrim(_input->>'name'),sector=left(coalesce(_input->>'sector',''),160),founder_name=left(coalesce(_input->>'founder_name',''),120),email=left(coalesce(_input->>'email',''),254),phone=_input->>'phone',city=left(coalesce(_input->>'city',''),120),website=left(coalesce(_input->>'website',''),500),cin=left(coalesce(_input->>'cin',''),100),gst=left(coalesce(_input->>'gst',''),100),category=coalesce(_input->>'category','idea'),pitch=left(coalesce(_input->>'pitch',''),10000),updated_at=now() WHERE id=_id AND owner_user_id=uid RETURNING id INTO result_id;
  IF result_id IS NULL THEN RAISE EXCEPTION 'Company not found or not yours'; END IF;
 END IF;
 RETURN result_id;
END;
$function$$riloyd_fn_389$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.startup_save_company(_input jsonb, _id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function startup_save_company: %', SQLERRM; END;
END $riloyd_do_389$;
DO $riloyd_do_390$ DECLARE d text := $riloyd_fn_390$CREATE OR REPLACE FUNCTION public.startup_save_pitch_deck(_deck jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.venture_clients SET pitch_deck = COALESCE(_deck,'{}'::jsonb), updated_at = now() WHERE owner_user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'No company registered for this account'; END IF;
END $function$$riloyd_fn_390$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.startup_save_pitch_deck(_deck jsonb)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function startup_save_pitch_deck: %', SQLERRM; END;
END $riloyd_do_390$;
DO $riloyd_do_391$ DECLARE d text := $riloyd_fn_391$CREATE OR REPLACE FUNCTION public.support_chat_alert(_users uuid[], _title text, _body text, _link text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT DISTINCT u, 'action', left(_title, 120), left(_body, 200), _link FROM unnest(_users) u WHERE u IS NOT NULL;
EXCEPTION WHEN others THEN RAISE WARNING 'Chat alert skipped: %', SQLERRM;
END $function$$riloyd_fn_391$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_chat_alert(_users uuid[], _title text, _body text, _link text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_chat_alert: %', SQLERRM; END;
END $riloyd_do_391$;
DO $riloyd_do_392$ DECLARE d text := $riloyd_fn_392$CREATE OR REPLACE FUNCTION public.support_chat_name(_uid uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n text;
BEGIN
  BEGIN n := nullif(public.person_name(_uid), 'Employee'); EXCEPTION WHEN others THEN n := NULL; END;
  IF n IS NULL THEN
    SELECT coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), nullif(split_part(u.email, '@', 1), ''))
      INTO n FROM auth.users u WHERE u.id = _uid;
  END IF;
  RETURN left(coalesce(n, 'Customer'), 120);
END $function$$riloyd_fn_392$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_chat_name(_uid uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_chat_name: %', SQLERRM; END;
END $riloyd_do_392$;
DO $riloyd_do_393$ DECLARE d text := $riloyd_fn_393$CREATE OR REPLACE FUNCTION public.support_chat_ping(_chat uuid, _typing boolean DEFAULT false, _viewing boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.support_chats; me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  -- Support with the Live chat inbox open: show as online on every chat assigned to them.
  IF public.c_department_access('support') THEN
    UPDATE public.support_chats SET staff_seen_at = now() WHERE assigned_to = me AND status <> 'resolved' AND id IS DISTINCT FROM _chat
      AND (staff_seen_at IS NULL OR staff_seen_at < now() - interval '10 seconds');
  END IF;
  IF _chat IS NULL THEN RETURN; END IF;
  SELECT * INTO c FROM public.support_chats WHERE id = _chat;
  IF NOT FOUND THEN RETURN; END IF;
  IF c.customer_id = me THEN
    UPDATE public.support_chats SET customer_seen_at = now(), customer_viewing = coalesce(_viewing, false),
      customer_typing_until = CASE WHEN _typing THEN now() + interval '6 seconds' ELSE NULL END,
      customer_read_at = CASE WHEN _viewing THEN now() ELSE customer_read_at END WHERE id = c.id;
  ELSIF public.c_department_access('support') THEN
    UPDATE public.support_chats SET staff_seen_at = now(),
      staff_typing_until = CASE WHEN _typing THEN now() + interval '6 seconds' ELSE NULL END,
      staff_read_at = CASE WHEN _viewing THEN now() ELSE staff_read_at END WHERE id = c.id;
  END IF;
END $function$$riloyd_fn_393$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_chat_ping(_chat uuid, _typing boolean, _viewing boolean)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_chat_ping: %', SQLERRM; END;
END $riloyd_do_393$;
DO $riloyd_do_394$ DECLARE d text := $riloyd_fn_394$CREATE OR REPLACE FUNCTION public.support_chat_send(_chat uuid, _body text, _from text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.support_chats; me uuid := auth.uid(); msg text := btrim(regexp_replace(coalesce(_body, ''), '[\r\n]{3,}', E'\n\n', 'g'));
  kind text; nm text; new_id uuid; fresh boolean := false; team uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF char_length(msg) = 0 THEN RAISE EXCEPTION 'Write a message first' USING ERRCODE = '22023'; END IF;
  IF char_length(msg) > 2000 THEN RAISE EXCEPTION 'Message is too long (2000 characters at most)' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.support_chat_messages WHERE sender_id = me AND created_at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Too many messages in a minute — please wait a moment' USING ERRCODE = '54000';
  END IF;
  nm := public.support_chat_name(me);

  IF _chat IS NULL THEN
    SELECT * INTO c FROM public.support_chats WHERE customer_id = me AND status <> 'resolved' FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.support_chats (customer_id, customer_name, customer_email, started_from, customer_seen_at, customer_viewing, customer_read_at)
      VALUES (me, nm, coalesce((SELECT email FROM auth.users WHERE id = me), ''), left(coalesce(_from, ''), 40), now(), true, now())
      RETURNING * INTO c;
      fresh := true;
    END IF;
  ELSE
    SELECT * INTO c FROM public.support_chats WHERE id = _chat FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chat not found' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF c.customer_id = me THEN
    kind := 'customer';
    IF c.status = 'resolved' THEN
      -- Writing again after a chat was closed starts a fresh one.
      RETURN public.support_chat_send(NULL, msg, c.started_from);
    END IF;
    UPDATE public.support_chats SET last_message_at = now(), last_message_preview = left(msg, 140), last_sender = 'customer',
      customer_seen_at = now(), customer_typing_until = NULL, customer_read_at = now(), updated_at = now() WHERE id = c.id;
  ELSE
    IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501'; END IF;
    kind := 'staff';
    UPDATE public.support_chats SET last_message_at = now(), last_message_preview = left(msg, 140), last_sender = 'staff',
      assigned_to = coalesce(assigned_to, me), assigned_name = CASE WHEN assigned_to IS NULL THEN nm ELSE assigned_name END,
      status = 'open', resolved_at = NULL, staff_seen_at = now(), staff_typing_until = NULL, staff_read_at = now(), updated_at = now()
    WHERE id = c.id;
  END IF;

  INSERT INTO public.support_chat_messages (chat_id, sender_id, sender_kind, sender_name, body) VALUES (c.id, me, kind, nm, msg) RETURNING id INTO new_id;

  IF kind = 'staff' AND (c.customer_seen_at IS NULL OR c.customer_seen_at < now() - interval '1 minute' OR NOT c.customer_viewing) THEN
    PERFORM public.support_chat_alert(ARRAY[c.customer_id], 'Support replied', nm || ': ' || left(msg, 120), 'support-chat');
  ELSIF kind = 'customer' AND c.assigned_to IS NOT NULL AND (c.staff_seen_at IS NULL OR c.staff_seen_at < now() - interval '1 minute') THEN
    PERFORM public.support_chat_alert(ARRAY[c.assigned_to], 'New chat message', nm || ': ' || left(msg, 120), '/support-desk#s-chat');
  ELSIF kind = 'customer' AND c.assigned_to IS NULL AND fresh THEN
    SELECT array_agg(user_id) INTO team FROM public.department_staff WHERE department = 'support' AND active;
    IF team IS NOT NULL THEN PERFORM public.support_chat_alert(team, 'New Support chat', nm || ': ' || left(msg, 120), '/support-desk#s-chat'); END IF;
  END IF;
  RETURN c.id;
END $function$$riloyd_fn_394$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_chat_send(_chat uuid, _body text, _from text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_chat_send: %', SQLERRM; END;
END $riloyd_do_394$;
DO $riloyd_do_395$ DECLARE d text := $riloyd_fn_395$CREATE OR REPLACE FUNCTION public.support_chat_update(_chat uuid, _action text, _to uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.support_chats; me uuid := auth.uid(); nm text; target uuid; tname text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.support_chats WHERE id = _chat FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chat not found' USING ERRCODE = 'P0002'; END IF;
  nm := public.support_chat_name(me);
  IF c.customer_id = me AND _action = 'end' THEN
    IF c.status <> 'resolved' THEN
      UPDATE public.support_chats SET status = 'resolved', resolved_at = now(), customer_viewing = false, updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' ended the chat');
    END IF;
    RETURN;
  END IF;
  IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501'; END IF;
  IF _action IN ('take', 'transfer') THEN
    target := CASE WHEN _action = 'take' THEN me ELSE _to END;
    IF target IS NULL THEN RAISE EXCEPTION 'Choose a Support team member' USING ERRCODE = '22023'; END IF;
    IF target <> me AND NOT EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = target AND department = 'support' AND active) THEN
      RAISE EXCEPTION 'That person is not active in Support' USING ERRCODE = '22023';
    END IF;
    IF c.status = 'resolved' AND EXISTS (SELECT 1 FROM public.support_chats WHERE customer_id = c.customer_id AND status <> 'resolved' AND id <> c.id) THEN
      RAISE EXCEPTION 'This person already has another open chat' USING ERRCODE = '23505';
    END IF;
    tname := public.support_chat_name(target);
    UPDATE public.support_chats SET assigned_to = target, assigned_name = tname, status = 'open', resolved_at = NULL, updated_at = now() WHERE id = c.id;
    INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body)
    VALUES (c.id, 'system', '', CASE WHEN _action = 'take' THEN tname || ' joined the chat' ELSE nm || ' handed the chat to ' || tname END);
    IF target <> me THEN PERFORM public.support_chat_alert(ARRAY[target], 'Chat handed to you', c.customer_name || ': ' || c.last_message_preview, '/support-desk#s-chat'); END IF;
  ELSIF _action = 'resolve' THEN
    IF c.status <> 'resolved' THEN
      UPDATE public.support_chats SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' marked the chat as resolved');
    END IF;
  ELSIF _action = 'reopen' THEN
    IF c.status = 'resolved' THEN
      IF EXISTS (SELECT 1 FROM public.support_chats WHERE customer_id = c.customer_id AND status <> 'resolved' AND id <> c.id) THEN
        RAISE EXCEPTION 'This person already has another open chat' USING ERRCODE = '23505';
      END IF;
      UPDATE public.support_chats SET status = CASE WHEN assigned_to IS NULL THEN 'waiting' ELSE 'open' END, resolved_at = NULL, updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' reopened the chat');
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown chat action' USING ERRCODE = '22023';
  END IF;
END $function$$riloyd_fn_395$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_chat_update(_chat uuid, _action text, _to uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_chat_update: %', SQLERRM; END;
END $riloyd_do_395$;
DO $riloyd_do_396$ DECLARE d text := $riloyd_fn_396$CREATE OR REPLACE FUNCTION public.support_enquiry_recipients()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('userId',d.user_id,'department',d.department,'name',public.c_staff_name(d.user_id)) ORDER BY d.department,d.user_id) FROM public.department_staff d WHERE d.active AND d.department<>'support'),'[]'::jsonb);
END $function$$riloyd_fn_396$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_enquiry_recipients()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_enquiry_recipients: %', SQLERRM; END;
END $riloyd_do_396$;
DO $riloyd_do_397$ DECLARE d text := $riloyd_fn_397$CREATE OR REPLACE FUNCTION public.support_forward_enquiry(_ticket uuid, _department text, _requirement text, _recipient uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.customer_tickets; l public.crm_leads; target uuid; target_name text; how text;
BEGIN
 IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 IF char_length(btrim(coalesce(_requirement,'')))<10 OR char_length(_requirement)>4000 THEN RAISE EXCEPTION 'Record the final customer requirement (10–4000 characters)'; END IF;
 SELECT * INTO t FROM public.customer_tickets WHERE id=_ticket FOR UPDATE;
 IF NOT FOUND OR t.enquiry_lead_id IS NULL THEN RAISE EXCEPTION 'Not a service enquiry ticket'; END IF;
 IF t.routed_department<>'support' THEN RAISE EXCEPTION 'This enquiry was already forwarded'; END IF;
 SELECT * INTO l FROM public.crm_leads WHERE id=t.enquiry_lead_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Enquiry lead unavailable'; END IF;
 IF _department='sales' THEN
  IF NOT l.support_intake_pending AND l.owner_id IS NOT NULL AND public.support_sales_eligible(l.owner_id) THEN
   target:=l.owner_id; how:='existing_owner';
  ELSE
   PERFORM pg_advisory_xact_lock(hashtextextended('support_sales_rotation',0));
   IF _recipient IS NOT NULL THEN
    IF NOT public.support_sales_eligible(_recipient) THEN RAISE EXCEPTION 'Choose an active, verified Sales employee'; END IF;
    target:=_recipient; how:='chosen';
   ELSE
    SELECT m.user_id INTO target FROM public.crm_memberships m LEFT JOIN public.crm_lead_assignments a ON a.to_owner=m.user_id AND a.reason LIKE 'Support sales rotation:%'
    WHERE m.active AND public.support_sales_eligible(m.user_id) AND m.role IN ('sales','SSM','SM','ASM','BDM','BDE','JBDE')
    GROUP BY m.user_id ORDER BY count(a.id),max(a.created_at) NULLS FIRST,m.user_id LIMIT 1;
    IF target IS NULL THEN RAISE EXCEPTION 'No active Sales employees. Keep the enquiry with Support until Sales is available.'; END IF;
    how:='rotation';
   END IF;
   INSERT INTO public.crm_lead_assignments(lead_id,from_owner,to_owner,changed_by,reason)
   VALUES(l.id,l.owner_id,target,auth.uid(),'Support sales rotation: '||t.ticket_code||CASE WHEN how='chosen' THEN ' (chosen by Support)' ELSE '' END);
  END IF;
  UPDATE public.crm_leads SET support_intake_pending=false,owner_id=target,updated_at=now() WHERE id=l.id;
  UPDATE public.crm_customers SET owner_id=target WHERE id=l.customer_id AND owner_id IS NULL;
 ELSE
  IF _recipient IS NULL OR NOT EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=_recipient AND department=_department AND active AND department<>'support') THEN RAISE EXCEPTION 'Choose an active employee in the relevant department'; END IF;
  target:=_recipient; how:='chosen';
 END IF;
 target_name:=public.c_staff_name(target);
 UPDATE public.customer_tickets SET routed_department=_department,forwarded_to=target,final_requirement=btrim(_requirement),forwarded_at=now(),status='in_progress' WHERE id=t.id;
 INSERT INTO public.customer_ticket_events(ticket_id,action,actor_id,actor_name,note) VALUES(t.id,'forwarded',auth.uid(),public.c_staff_name(auth.uid()),_department||' → '||coalesce(target_name,'Employee')||E'\n'||btrim(_requirement));
 INSERT INTO public.notifications(user_id,title,body,link) VALUES(target,'Service enquiry: '||t.ticket_code,left(btrim(_requirement),500),'/work');
 RETURN jsonb_build_object('ownerId',target,'ownerName',target_name,'department',_department,'ticketCode',t.ticket_code,'assignment',how);
END $function$$riloyd_fn_397$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_forward_enquiry(_ticket uuid, _department text, _requirement text, _recipient uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_forward_enquiry: %', SQLERRM; END;
END $riloyd_do_397$;
DO $riloyd_do_398$ DECLARE d text := $riloyd_fn_398$CREATE OR REPLACE FUNCTION public.support_is_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = auth.uid() AND active AND department = 'support' AND level = 'manager'))
$function$$riloyd_fn_398$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_is_manager()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_is_manager: %', SQLERRM; END;
END $riloyd_do_398$;
DO $riloyd_do_399$ DECLARE d text := $riloyd_fn_399$CREATE OR REPLACE FUNCTION public.support_log_ticket(_channel text, _description text, _email text, _full_name text, _phone text, _request_type text, _subject text, _category text DEFAULT 'general'::text, _priority text DEFAULT 'normal'::text, _reference text DEFAULT ''::text)
 RETURNS customer_tickets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r customer_tickets;
BEGIN
 IF auth.uid() IS NULL OR NOT c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 IF length(trim(_full_name))=0 OR length(trim(_subject))=0 OR length(trim(_description))=0 THEN RAISE EXCEPTION 'Name, subject and description required'; END IF;
 INSERT INTO customer_tickets(full_name,email,phone,customer_reference,category,priority,subject,description,assigned_to,channel,request_type,due_at)
 VALUES(_full_name,_email,_phone,nullif(_reference,''),_category,_priority,_subject,_description,auth.uid(),_channel,_request_type,now()+support_sla(_priority)) RETURNING * INTO r;
 RETURN r;
END $function$$riloyd_fn_399$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_log_ticket(_channel text, _description text, _email text, _full_name text, _phone text, _request_type text, _subject text, _category text, _priority text, _reference text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_log_ticket: %', SQLERRM; END;
END $riloyd_do_399$;
DO $riloyd_do_400$ DECLARE d text := $riloyd_fn_400$CREATE OR REPLACE FUNCTION public.support_sales_candidates(_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.customer_tickets; l public.crm_leads; owner jsonb;
BEGIN
 IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 SELECT * INTO t FROM public.customer_tickets WHERE id=_ticket;
 IF NOT FOUND OR t.enquiry_lead_id IS NULL THEN RAISE EXCEPTION 'Not a service enquiry ticket'; END IF;
 SELECT * INTO l FROM public.crm_leads WHERE id=t.enquiry_lead_id;
 IF FOUND AND NOT l.support_intake_pending AND l.owner_id IS NOT NULL AND public.support_sales_eligible(l.owner_id) THEN
  owner:=jsonb_build_object('userId',l.owner_id,'name',public.c_staff_name(l.owner_id));
 END IF;
 RETURN jsonb_build_object('currentOwner',owner,'candidates',coalesce((
  SELECT jsonb_agg(jsonb_build_object(
    'userId',m.user_id,'name',coalesce(public.c_staff_name(m.user_id),'Sales employee'),'role',m.role,
    'openLeads',(SELECT count(*) FROM public.crm_leads x WHERE x.owner_id=m.user_id AND x.stage NOT IN ('won','lost')),
    'wonLeads',(SELECT count(*) FROM public.crm_leads x WHERE x.owner_id=m.user_id AND x.stage='won'),
    'rotationCount',(SELECT count(*) FROM public.crm_lead_assignments a WHERE a.to_owner=m.user_id AND a.reason LIKE 'Support sales rotation:%'),
    'wonServices',coalesce((SELECT jsonb_agg(DISTINCT s.name) FROM (
       SELECT CASE WHEN x.source='enquiry' THEN (SELECT c.service FROM public.contact_submissions c WHERE c.id=x.source_id)
                   WHEN x.source='registration' THEN (SELECT r.category FROM public.registration_applications r WHERE r.id=x.source_id) END AS name
       FROM public.crm_leads x WHERE x.owner_id=m.user_id AND x.stage='won' ORDER BY x.updated_at DESC LIMIT 50) s WHERE s.name IS NOT NULL AND s.name<>''),'[]'::jsonb)
  ) ORDER BY m.role, m.user_id)
  FROM (SELECT DISTINCT ON (user_id) user_id, role FROM public.crm_memberships WHERE active AND role IN ('sales','SSM','SM','ASM','BDM','BDE','JBDE') ORDER BY user_id, created_at) m
  WHERE public.support_sales_eligible(m.user_id)),'[]'::jsonb));
END $function$$riloyd_fn_400$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_sales_candidates(_ticket uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_sales_candidates: %', SQLERRM; END;
END $riloyd_do_400$;
DO $riloyd_do_401$ DECLARE d text := $riloyd_fn_401$CREATE OR REPLACE FUNCTION public.support_sales_eligible(_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.crm_memberships m WHERE m.user_id=_user AND m.active AND m.role IN ('sales','SSM','SM','ASM','BDM','BDE','JBDE'))
  AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id=_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<now()))
$function$$riloyd_fn_401$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_sales_eligible(_user uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_sales_eligible: %', SQLERRM; END;
END $riloyd_do_401$;
DO $riloyd_do_402$ DECLARE d text := $riloyd_fn_402$CREATE OR REPLACE FUNCTION public.support_send_refund(_amount numeric, _ticket uuid, _note text DEFAULT ''::text)
 RETURNS customer_tickets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t customer_tickets; r requests;
BEGIN
 IF auth.uid() IS NULL OR NOT c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 IF _amount IS NULL OR _amount<=0 THEN RAISE EXCEPTION 'Positive amount required'; END IF;
 SELECT * INTO t FROM customer_tickets WHERE id=_ticket FOR UPDATE;
 IF NOT FOUND OR t.finance_request_id IS NOT NULL OR t.request_type NOT IN ('refund','cancellation') THEN RAISE EXCEPTION 'Ticket unavailable or refund already sent'; END IF;
 SELECT * INTO r FROM request_submit(_type=>'customer_refund',_title=>'Refund · '||t.ticket_code||' · '||t.full_name,_description=>_note,_details=>jsonb_build_object('ticket_id',t.id,'ticket_code',t.ticket_code,'customer',t.full_name,'kind',t.request_type),_amount=>_amount);
 UPDATE customer_tickets SET finance_request_id=r.id,finance_status='sent',refund_amount=_amount WHERE id=_ticket RETURNING * INTO t;
 RETURN t;
END $function$$riloyd_fn_402$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_send_refund(_amount numeric, _ticket uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_send_refund: %', SQLERRM; END;
END $riloyd_do_402$;
DO $riloyd_do_403$ DECLARE d text := $riloyd_fn_403$CREATE OR REPLACE FUNCTION public.support_sla(_priority text)
 RETURNS interval
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE _priority WHEN 'urgent' THEN interval '4 hours' WHEN 'high' THEN interval '24 hours' ELSE interval '48 hours' END $function$$riloyd_fn_403$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_sla(_priority text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_sla: %', SQLERRM; END;
END $riloyd_do_403$;
DO $riloyd_do_404$ DECLARE d text := $riloyd_fn_404$CREATE OR REPLACE FUNCTION public.support_team()
 RETURNS TABLE(active boolean, full_name text, level text, user_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT c_department_access('support') THEN RAISE EXCEPTION 'Support access required'; END IF;
 RETURN QUERY SELECT d.active,person_name(d.user_id),d.level,d.user_id FROM department_staff d WHERE d.department='support';
END $function$$riloyd_fn_404$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.support_team()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function support_team: %', SQLERRM; END;
END $riloyd_do_404$;
DO $riloyd_do_405$ DECLARE d text := $riloyd_fn_405$CREATE OR REPLACE FUNCTION public.sync_approved_application_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _d jsonb := coalesce(NEW.details, '{}'::jsonb);
  _group text; _name text; _role text; _location text; _focus text[]; _summary text; _slug text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'approved' THEN
    DELETE FROM public.people_profiles WHERE source_application_id = NEW.id;
    RETURN NEW;
  END IF;
  _group := CASE NEW.category WHEN 'investor' THEN 'investors' WHEN 'mentor' THEN 'mentors' WHEN 'startup' THEN 'startups' WHEN 'business' THEN 'businesses' END;
  IF _group IS NULL THEN RETURN NEW; END IF;
  _name := public.people_profile_safe_text(CASE NEW.category
    WHEN 'startup' THEN coalesce(nullif(_d->>'startupName', ''), NEW.full_name)
    WHEN 'business' THEN coalesce(nullif(_d->>'businessName', ''), NEW.full_name)
    ELSE NEW.full_name END);
  _role := public.people_profile_safe_text(CASE NEW.category
    WHEN 'mentor' THEN concat_ws(', ', nullif(_d->>'designation', ''), nullif(_d->>'organization', ''))
    WHEN 'investor' THEN coalesce(_d->>'investmentFocus', '')
    WHEN 'startup' THEN concat_ws(' · ', nullif(_d->>'startupStage', ''), nullif(_d->>'industry', ''))
    ELSE coalesce(_d->>'industry', '') END);
  _location := public.people_profile_safe_text(coalesce(nullif(_d->>'location', ''), nullif(_d->>'headquarter', ''), nullif(_d->>'city', ''), ''));
  _focus := public.json_text_list(coalesce(_d->'supportAreas', _d->'expertise', _d->'interests', _d->'mentorAudience'));
  _summary := public.people_profile_safe_text(coalesce(nullif(_d->>'product', ''), nullif(_d->>'mentorAreas', ''),
    nullif(_d->>'investmentThesis', ''), nullif(_d->>'products', ''), ''));
  _slug := btrim(lower(regexp_replace(coalesce(nullif(_name, ''), 'profile'), '[^a-zA-Z0-9]+', '-', 'g')), '-')
    || '-' || left(replace(NEW.id::text, '-', ''), 6);
  INSERT INTO public.people_profiles (person_group, slug, name, role, location, focus, summary, source_application_id)
  VALUES (_group, _slug, coalesce(nullif(_name, ''), 'Profile'), _role, _location, coalesce(_focus, '{}'), _summary, NEW.id)
  ON CONFLICT (source_application_id) DO UPDATE SET
    person_group = EXCLUDED.person_group, name = EXCLUDED.name, role = EXCLUDED.role,
    location = EXCLUDED.location, focus = EXCLUDED.focus, summary = EXCLUDED.summary;
  RETURN NEW;
END $function$$riloyd_fn_405$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.sync_approved_application_profile()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function sync_approved_application_profile: %', SQLERRM; END;
END $riloyd_do_405$;
DO $riloyd_do_406$ DECLARE d text := $riloyd_fn_406$CREATE OR REPLACE FUNCTION public.target_set(_calls integer, _month date, _owner uuid, _revenue numeric, _wins integer, _reason text DEFAULT ''::text)
 RETURNS target_revisions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE old crm_targets; r target_revisions; m date:=date_trunc('month',_month)::date; who text:=coalesce(crm_role(), CASE WHEN hr_staff() THEN 'hr' END);
BEGIN
 IF auth.uid() IS NULL OR who IS NULL THEN RAISE EXCEPTION 'CRM access required'; END IF;
 IF who NOT IN ('admin','hr') AND NOT hr_staff() THEN
  RAISE EXCEPTION 'Targets are set automatically from salary. Only Admin or HR can change them — use "Transfer target" to pass part of your own target to your juniors.';
 END IF;
 IF _calls<0 OR _revenue<0 OR _wins<0 THEN RAISE EXCEPTION 'Targets must be nonnegative'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_owner::text||m::text,0));
 SELECT * INTO old FROM crm_targets WHERE owner_id=_owner AND month=m FOR UPDATE;
 IF old.id IS NOT NULL AND length(trim(_reason))<3 THEN RAISE EXCEPTION 'Revision reason required'; END IF;
 INSERT INTO crm_targets(owner_id,month,calls_target,revenue_target,wins_target) VALUES(_owner,m,_calls,_revenue,_wins)
 ON CONFLICT(owner_id,month) DO UPDATE SET calls_target=excluded.calls_target,revenue_target=excluded.revenue_target,wins_target=excluded.wins_target;
 INSERT INTO target_revisions(action,changed_by,changed_by_name,changed_by_role,month,new_calls,new_revenue,new_wins,old_calls,old_revenue,old_wins,owner_id,reason)
 VALUES(CASE WHEN old.id IS NULL THEN 'created' ELSE 'revised' END,auth.uid(),person_name(auth.uid()),who,m,_calls,_revenue,_wins,old.calls_target,old.revenue_target,old.wins_target,_owner,_reason) RETURNING * INTO r; RETURN r;
END $function$$riloyd_fn_406$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.target_set(_calls integer, _month date, _owner uuid, _revenue numeric, _wins integer, _reason text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function target_set: %', SQLERRM; END;
END $riloyd_do_406$;
DO $riloyd_do_407$ DECLARE d text := $riloyd_fn_407$CREATE OR REPLACE FUNCTION public.team_attendance(_from date, _to date)
 RETURNS TABLE(user_id uuid, full_name text, day date, status text, check_in timestamp with time zone, check_out timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF; IF _from IS NULL OR _to IS NULL OR _to<_from OR _to-_from>61 THEN RAISE EXCEPTION 'Select at most 62 days'; END IF; RETURN QUERY SELECT a.user_id,public.person_name(a.user_id),a.day,a.status,a.check_in,a.check_out FROM attendance_records a WHERE a.day BETWEEN _from AND _to AND public._work_team(a.user_id) ORDER BY a.day DESC,a.user_id; END;
$function$$riloyd_fn_407$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.team_attendance(_from date, _to date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function team_attendance: %', SQLERRM; END;
END $riloyd_do_407$;
DO $riloyd_do_408$ DECLARE d text := $riloyd_fn_408$CREATE OR REPLACE FUNCTION public.team_requests()
 RETURNS SETOF requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;  RETURN QUERY SELECT r.* FROM requests r WHERE r.manager_id=auth.uid() ORDER BY r.created_at DESC LIMIT 1000; END;
$function$$riloyd_fn_408$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.team_requests()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function team_requests: %', SQLERRM; END;
END $riloyd_do_408$;
DO $riloyd_do_409$ DECLARE d text := $riloyd_fn_409$CREATE OR REPLACE FUNCTION public.trg_collection_won()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'verified' AND NEW.lead_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'verified') THEN
    BEGIN PERFORM public.crm_lead_try_win(NEW.lead_id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'lead won skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_409$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.trg_collection_won()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function trg_collection_won: %', SQLERRM; END;
END $riloyd_do_409$;
DO $riloyd_do_410$ DECLARE d text := $riloyd_fn_410$CREATE OR REPLACE FUNCTION public.trg_edu_payment_to_crm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.payment_status = 'paid' AND (OLD.payment_status IS DISTINCT FROM 'paid' OR OLD.form_status IS DISTINCT FROM NEW.form_status) THEN
    BEGIN PERFORM public.crm_form_payment_sync('education', NEW.id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'education payment to CRM skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_410$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.trg_edu_payment_to_crm()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function trg_edu_payment_to_crm: %', SQLERRM; END;
END $riloyd_do_410$;
DO $riloyd_do_411$ DECLARE d text := $riloyd_fn_411$CREATE OR REPLACE FUNCTION public.trg_lead_owner_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p uuid;
BEGIN
  IF OLD.owner_id IS NULL AND NEW.owner_id IS NOT NULL AND NEW.source_id IS NOT NULL THEN
    BEGIN
      IF NEW.source = 'education' THEN PERFORM public.crm_form_payment_sync('education', NEW.source_id);
      ELSE FOR p IN SELECT id FROM public.programme_payments WHERE application_id = NEW.source_id AND status = 'paid' LOOP PERFORM public.crm_form_payment_sync('programme', p); END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'lead owner payment sync skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_411$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.trg_lead_owner_payment()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function trg_lead_owner_payment: %', SQLERRM; END;
END $riloyd_do_411$;
DO $riloyd_do_412$ DECLARE d text := $riloyd_fn_412$CREATE OR REPLACE FUNCTION public.trg_programme_payment_to_crm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'paid' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid') THEN
    BEGIN PERFORM public.crm_form_payment_sync('programme', NEW.id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'programme payment to CRM skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_412$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.trg_programme_payment_to_crm()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function trg_programme_payment_to_crm: %', SQLERRM; END;
END $riloyd_do_412$;
DO $riloyd_do_413$ DECLARE d text := $riloyd_fn_413$CREATE OR REPLACE FUNCTION public.uploaded_files_retry(_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only Admin can retry Drive copies'; END IF;
  UPDATE public.uploaded_files SET status='waiting', attempts=0, last_error=''
   WHERE id = ANY(_ids) AND status='failed';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$$riloyd_fn_413$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.uploaded_files_retry(_ids uuid[])'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function uploaded_files_retry: %', SQLERRM; END;
END $riloyd_do_413$;
DO $riloyd_do_414$ DECLARE d text := $riloyd_fn_414$CREATE OR REPLACE FUNCTION public.venture_can_see(_client uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT venture_can_see_ops(_client) OR venture_is_juror() $function$$riloyd_fn_414$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_can_see(_client uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_can_see: %', SQLERRM; END;
END $riloyd_do_414$;
DO $riloyd_do_415$ DECLARE d text := $riloyd_fn_415$CREATE OR REPLACE FUNCTION public.venture_can_see_ops(_client uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT venture_is_owner(_client) OR venture_can_work(_client) $function$$riloyd_fn_415$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_can_see_ops(_client uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_can_see_ops: %', SQLERRM; END;
END $riloyd_do_415$;
DO $riloyd_do_416$ DECLARE d text := $riloyd_fn_416$CREATE OR REPLACE FUNCTION public.venture_can_work(_client uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND (venture_is_admin() OR (venture_is_desk() AND EXISTS(SELECT 1 FROM venture_clients WHERE id=_client AND crm_can_access(assigned_bde)))) $function$$riloyd_fn_416$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_can_work(_client uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_can_work: %', SQLERRM; END;
END $riloyd_do_416$;
DO $riloyd_do_417$ DECLARE d text := $riloyd_fn_417$CREATE OR REPLACE FUNCTION public.venture_folder_client(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ BEGIN RETURN split_part(_name,'/',1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN NULL; END $function$$riloyd_fn_417$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_folder_client(_name text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_folder_client: %', SQLERRM; END;
END $riloyd_do_417$;
DO $riloyd_do_418$ DECLARE d text := $riloyd_fn_418$CREATE OR REPLACE FUNCTION public.venture_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND has_role(auth.uid(),'admin') $function$$riloyd_fn_418$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_is_admin()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_is_admin: %', SQLERRM; END;
END $riloyd_do_418$;
DO $riloyd_do_419$ DECLARE d text := $riloyd_fn_419$CREATE OR REPLACE FUNCTION public.venture_is_desk()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND (venture_is_admin() OR EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=auth.uid() AND active AND role IN ('BDE','BDM','sales'))) $function$$riloyd_fn_419$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_is_desk()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_is_desk: %', SQLERRM; END;
END $riloyd_do_419$;
DO $riloyd_do_420$ DECLARE d text := $riloyd_fn_420$CREATE OR REPLACE FUNCTION public.venture_is_juror()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM venture_jurors WHERE user_id=auth.uid() AND active) $function$$riloyd_fn_420$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_is_juror()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_is_juror: %', SQLERRM; END;
END $riloyd_do_420$;
DO $riloyd_do_421$ DECLARE d text := $riloyd_fn_421$CREATE OR REPLACE FUNCTION public.venture_is_owner(_client uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM venture_clients WHERE id=_client AND owner_user_id=auth.uid()) $function$$riloyd_fn_421$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.venture_is_owner(_client uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function venture_is_owner: %', SQLERRM; END;
END $riloyd_do_421$;
DO $riloyd_do_422$ DECLARE d text := $riloyd_fn_422$CREATE OR REPLACE FUNCTION public.verify_employee(_employee_id text, _code text)
 RETURNS TABLE(employee_id text, full_name text, photo_url text, designation text, department text, status text, valid_until date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
#variable_conflict use_column
DECLARE _id text := upper(trim(coalesce(_employee_id, ''))); _e public.employees%ROWTYPE; _ok boolean := false;
BEGIN
  IF (SELECT count(*) FROM public.employee_verification_attempts a
      WHERE a.employee_id = _id AND NOT a.success AND a.created_at > now() - interval '15 minutes') >= 5 THEN
    RAISE EXCEPTION 'too_many_attempts';
  END IF;
  SELECT * INTO _e FROM public.employees e WHERE upper(e.employee_id) = _id;
  IF FOUND AND coalesce(_code, '') <> '' THEN _ok := _e.code_hash = extensions.crypt(_code, _e.code_hash); END IF;
  INSERT INTO public.employee_verification_attempts (employee_id, success) VALUES (_id, _ok);
  IF random() < 0.01 THEN DELETE FROM public.employee_verification_attempts a WHERE a.created_at < now() - interval '7 days'; END IF;
  IF _ok THEN
    RETURN QUERY SELECT _e.employee_id, _e.full_name, _e.photo_url, _e.designation, _e.department, _e.status, _e.valid_until;
  END IF;
END $function$$riloyd_fn_422$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.verify_employee(_employee_id text, _code text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function verify_employee: %', SQLERRM; END;
END $riloyd_do_422$;
DO $riloyd_do_423$ DECLARE d text := $riloyd_fn_423$CREATE OR REPLACE FUNCTION public.verify_volunteer(_code text, _volunteer_id text)
 RETURNS TABLE(full_name text, location text, member_since timestamp with time zone, status text, volunteer_id text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT v.full_name,concat_ws(', ',nullif(v.district,''),nullif(v.state,'')),coalesce(v.activated_at,v.created_at),v.status,v.volunteer_code
 FROM volunteers v JOIN volunteer_verify_codes c ON c.volunteer_id=v.id
 WHERE lower(v.volunteer_code)=lower(trim(_volunteer_id)) AND length(trim(_code)) BETWEEN 6 AND 64 AND c.code_hash=extensions.crypt(trim(_code),c.code_hash)
$function$$riloyd_fn_423$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.verify_volunteer(_code text, _volunteer_id text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function verify_volunteer: %', SQLERRM; END;
END $riloyd_do_423$;
DO $riloyd_do_424$ DECLARE d text := $riloyd_fn_424$CREATE OR REPLACE FUNCTION public.visitor_log_clear(_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _ips text[];
BEGIN
  IF coalesce(_reference, '') = '' THEN RETURN; END IF;
  SELECT array_agg(DISTINCT ip) INTO _ips FROM public.visitor_form_links WHERE reference = _reference;
  IF _ips IS NULL THEN RETURN; END IF;
  DELETE FROM public.site_page_views WHERE ip = ANY(_ips);
  DELETE FROM public.visitor_form_links WHERE reference = _reference;
END $function$$riloyd_fn_424$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.visitor_log_clear(_reference text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function visitor_log_clear: %', SQLERRM; END;
END $riloyd_do_424$;
DO $riloyd_do_425$ DECLARE d text := $riloyd_fn_425$CREATE OR REPLACE FUNCTION public.visitor_log_clear_education()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' THEN
    PERFORM public.visitor_log_clear(NEW.ack_number);
    PERFORM public.visitor_log_clear(NEW.registration_id);
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_425$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.visitor_log_clear_education()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function visitor_log_clear_education: %', SQLERRM; END;
END $riloyd_do_425$;
DO $riloyd_do_426$ DECLARE d text := $riloyd_fn_426$CREATE OR REPLACE FUNCTION public.visitor_log_clear_programme()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _code text;
BEGIN
  IF NEW.status = 'paid' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid') THEN
    PERFORM public.visitor_log_clear(NEW.provider_payment_id);
    IF NEW.application_id IS NOT NULL THEN
      SELECT application_code INTO _code FROM public.registration_applications WHERE id = NEW.application_id;
      IF _code IS NULL THEN SELECT application_code INTO _code FROM public.young_innovators_registrations WHERE id = NEW.application_id; END IF;
      PERFORM public.visitor_log_clear(_code);
    END IF;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_426$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.visitor_log_clear_programme()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function visitor_log_clear_programme: %', SQLERRM; END;
END $riloyd_do_426$;
DO $riloyd_do_427$ DECLARE d text := $riloyd_fn_427$CREATE OR REPLACE FUNCTION public.volunteer_access(_volunteer uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _volunteer IS NULL THEN NULL
    WHEN public.has_role(auth.uid(), 'admin') THEN 'admin'
    WHEN EXISTS (SELECT 1 FROM public.volunteers v WHERE v.id = _volunteer AND v.user_id = auth.uid()) THEN 'self'
    WHEN EXISTS (SELECT 1 FROM public.volunteers v WHERE v.id = _volunteer AND v.employee_id = auth.uid())
      AND public.is_active_employee(auth.uid()) THEN 'employee'
    ELSE NULL END
$function$$riloyd_fn_427$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_access(_volunteer uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_access: %', SQLERRM; END;
END $riloyd_do_427$;
DO $riloyd_do_428$ DECLARE d text := $riloyd_fn_428$CREATE OR REPLACE FUNCTION public.volunteer_available_balance(_volunteer uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce((SELECT sum(amount) FROM public.volunteer_commissions WHERE volunteer_id = _volunteer AND status = 'credited'), 0)
       - coalesce((SELECT sum(amount) FROM public.volunteer_withdrawals WHERE volunteer_id = _volunteer AND status IN ('pending', 'processing', 'paid')), 0)
$function$$riloyd_fn_428$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_available_balance(_volunteer uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_available_balance: %', SQLERRM; END;
END $riloyd_do_428$;
DO $riloyd_do_429$ DECLARE d text := $riloyd_fn_429$CREATE OR REPLACE FUNCTION public.volunteer_claim_account()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _email text; _confirmed timestamptz; _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in first' USING ERRCODE = '42501'; END IF;
  SELECT id INTO _id FROM public.volunteers WHERE user_id = auth.uid();
  IF FOUND THEN RETURN _id; END IF;
  SELECT lower(email), email_confirmed_at INTO _email, _confirmed FROM auth.users WHERE id = auth.uid();
  IF _confirmed IS NULL THEN RAISE EXCEPTION 'Please verify your email first' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('riloyd.volunteer_system', 'on', true);
  UPDATE public.volunteers SET user_id = auth.uid(), activated_at = now(), last_login_at = now()
    WHERE lower(email) = _email AND user_id IS NULL AND status = 'active' AND employee_id <> auth.uid()
    RETURNING id INTO _id;
  PERFORM set_config('riloyd.volunteer_system', 'off', true);
  IF _id IS NULL THEN RAISE EXCEPTION 'No active volunteer registration was found for this email. Ask your employee to check it.' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.volunteer_notify(_id, 'status', 'Welcome to the RILOYD volunteer programme', 'Your volunteer account is active. Share your referral link to get started.');
  RETURN _id;
END $function$$riloyd_fn_429$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_claim_account()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_claim_account: %', SQLERRM; END;
END $riloyd_do_429$;
DO $riloyd_do_430$ DECLARE d text := $riloyd_fn_430$CREATE OR REPLACE FUNCTION public.volunteer_escalate_withdrawal(_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _w public.volunteer_withdrawals%ROWTYPE;
BEGIN
  SELECT * INTO _w FROM public.volunteer_withdrawals WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR coalesce(public.volunteer_access(_w.volunteer_id), '') NOT IN ('employee', 'admin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF _w.status NOT IN ('pending', 'processing') THEN RAISE EXCEPTION 'Only waiting withdrawals can be escalated' USING ERRCODE = '22023'; END IF;
  UPDATE public.volunteer_withdrawals SET escalated_at = now(), escalation_note = left(btrim(coalesce(_note, '')), 300) WHERE id = _id;
END $function$$riloyd_fn_430$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_escalate_withdrawal(_id uuid, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_escalate_withdrawal: %', SQLERRM; END;
END $riloyd_do_430$;
DO $riloyd_do_431$ DECLARE d text := $riloyd_fn_431$CREATE OR REPLACE FUNCTION public.volunteer_folder_access(_name text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN split_part(coalesce(_name, ''), '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.volunteer_access(split_part(_name, '/', 1)::uuid) END
$function$$riloyd_fn_431$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_folder_access(_name text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_folder_access: %', SQLERRM; END;
END $riloyd_do_431$;
DO $riloyd_do_432$ DECLARE d text := $riloyd_fn_432$CREATE OR REPLACE FUNCTION public.volunteer_has_verify_code(_volunteer uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM volunteers WHERE id=_volunteer AND (user_id=auth.uid() OR employee_id=auth.uid() OR has_role(auth.uid(),'admin'))) THEN RAISE EXCEPTION 'Not authorized'; END IF;
 RETURN EXISTS(SELECT 1 FROM volunteer_verify_codes WHERE volunteer_id=_volunteer);
END $function$$riloyd_fn_432$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_has_verify_code(_volunteer uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_has_verify_code: %', SQLERRM; END;
END $riloyd_do_432$;
DO $riloyd_do_433$ DECLARE d text := $riloyd_fn_433$CREATE OR REPLACE FUNCTION public.volunteer_incentive_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF coalesce(current_setting('riloyd.volunteer_incentive', true), '') <> 'on' THEN
      NEW.incentive_mode := 'commission'; NEW.fixed_incentive := 0; NEW.revenue_target := 0;
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.incentive_mode IS DISTINCT FROM OLD.incentive_mode OR NEW.fixed_incentive IS DISTINCT FROM OLD.fixed_incentive OR NEW.revenue_target IS DISTINCT FROM OLD.revenue_target)
     AND coalesce(current_setting('riloyd.volunteer_incentive', true), '') <> 'on'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'Use "Set incentive" (Admin or BDM) to change a volunteer''s incentive' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_433$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_incentive_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_incentive_guard: %', SQLERRM; END;
END $riloyd_do_433$;
DO $riloyd_do_434$ DECLARE d text := $riloyd_fn_434$CREATE OR REPLACE FUNCTION public.volunteer_is_active()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.user_id = auth.uid() AND v.status = 'active');
$function$$riloyd_fn_434$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_is_active()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_is_active: %', SQLERRM; END;
END $riloyd_do_434$;
DO $riloyd_do_435$ DECLARE d text := $riloyd_fn_435$CREATE OR REPLACE FUNCTION public.volunteer_mark_notices_read()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.volunteer_notices n SET read_at = now() FROM public.volunteers v
  WHERE n.volunteer_id = v.id AND v.user_id = auth.uid() AND auth.uid() IS NOT NULL AND n.read_at IS NULL
$function$$riloyd_fn_435$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_mark_notices_read()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_mark_notices_read: %', SQLERRM; END;
END $riloyd_do_435$;
DO $riloyd_do_436$ DECLARE d text := $riloyd_fn_436$CREATE OR REPLACE FUNCTION public.volunteer_notify(_volunteer uuid, _kind text, _title text, _body text, _sender uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO public.volunteer_notices (volunteer_id, sender_id, kind, title, body)
  VALUES (_volunteer, _sender, _kind, left(_title, 150), left(coalesce(_body, ''), 2000))
$function$$riloyd_fn_436$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_notify(_volunteer uuid, _kind text, _title text, _body text, _sender uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_notify: %', SQLERRM; END;
END $riloyd_do_436$;
DO $riloyd_do_437$ DECLARE d text := $riloyd_fn_437$CREATE OR REPLACE FUNCTION public.volunteer_open_ticket(_category text, _subject text, _body text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _vid uuid; _tid uuid; _no text;
BEGIN
  SELECT id INTO _vid FROM public.volunteers WHERE user_id = auth.uid() AND auth.uid() IS NOT NULL;
  IF _vid IS NULL THEN RAISE EXCEPTION 'Volunteer account not found' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.volunteer_tickets (volunteer_id, category, subject) VALUES (_vid, _category, btrim(_subject)) RETURNING id, ticket_number INTO _tid, _no;
  INSERT INTO public.volunteer_ticket_messages (ticket_id, author_id, author_role, body) VALUES (_tid, auth.uid(), 'volunteer', btrim(_body));
  RETURN _no;
END $function$$riloyd_fn_437$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_open_ticket(_category text, _subject text, _body text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_open_ticket: %', SQLERRM; END;
END $riloyd_do_437$;
DO $riloyd_do_438$ DECLARE d text := $riloyd_fn_438$CREATE OR REPLACE FUNCTION public.volunteer_opportunities_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at := now(); RETURN NEW; END $function$$riloyd_fn_438$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_opportunities_touch()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_opportunities_touch: %', SQLERRM; END;
END $riloyd_do_438$;
DO $riloyd_do_439$ DECLARE d text := $riloyd_fn_439$CREATE OR REPLACE FUNCTION public.volunteer_process_withdrawal(_id uuid, _status text, _transaction_id text DEFAULT NULL::text, _reason text DEFAULT NULL::text, _proof_path text DEFAULT NULL::text, _account_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE w public.volunteer_withdrawals; v public.volunteers;
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Finance access required'; END IF;
 SELECT * INTO w FROM public.volunteer_withdrawals WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR w.status NOT IN ('pending','processing') THEN RAISE EXCEPTION 'Withdrawal not found or final'; END IF;
 SELECT * INTO v FROM public.volunteers WHERE id=w.volunteer_id FOR UPDATE;
 IF v.user_id=auth.uid() THEN RAISE EXCEPTION 'Cannot process your own withdrawal'; END IF;
 IF _status='processing' THEN
  IF NOT public.fin_access('accounts') OR w.status<>'pending' THEN RAISE EXCEPTION 'Accounts must verify a pending withdrawal'; END IF;
  IF v.kyc_status<>'verified' THEN RAISE EXCEPTION 'Verified KYC required'; END IF;
  UPDATE public.volunteer_withdrawals SET status='processing',verified_at=now(),verified_by=auth.uid(),processed_at=now(),updated_by=auth.uid() WHERE id=_id;
 ELSIF _status='paid' THEN
  IF NOT public.fin_access('finance') OR w.status<>'processing' OR w.verified_by IS NULL OR w.verified_by=auth.uid() THEN RAISE EXCEPTION 'A different Finance person must pay after verification'; END IF;
  IF v.kyc_status<>'verified' THEN RAISE EXCEPTION 'Verified KYC required'; END IF;
  IF nullif(trim(_transaction_id),'') IS NULL OR nullif(trim(_proof_path),'') IS NULL THEN RAISE EXCEPTION 'UTR and proof required'; END IF;
  IF _account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.fin_accounts WHERE id=_account_id AND active) THEN RAISE EXCEPTION 'Active account required'; END IF;
  UPDATE public.volunteer_withdrawals SET status='paid',paid_at=now(),processed_at=now(),transaction_id=_transaction_id,proof_path=_proof_path,updated_by=auth.uid() WHERE id=_id;
  INSERT INTO public.fin_transactions(txn_date,direction,type,amount,account_id,mode,utr,category,department,party_name,description,proof_path,source,source_id,status,created_by,verified_by,verified_at)
  VALUES((now() AT TIME ZONE 'Asia/Kolkata')::date,'out','commission',w.amount,_account_id,w.method,_transaction_id,'Volunteer commission','volunteers',v.full_name,w.request_number,_proof_path,'volunteer_withdrawal',w.id,'verified',auth.uid(),w.verified_by,w.verified_at);
 ELSIF _status='rejected' THEN
  IF NOT (public.fin_access('accounts') OR public.fin_access('finance')) OR nullif(trim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Authorized rejection and reason required'; END IF;
  UPDATE public.volunteer_withdrawals SET status='rejected',rejection_reason=_reason,processed_at=now(),updated_by=auth.uid() WHERE id=_id;
 ELSE RAISE EXCEPTION 'Unsupported withdrawal status'; END IF;
END $function$$riloyd_fn_439$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_process_withdrawal(_id uuid, _status text, _transaction_id text, _reason text, _proof_path text, _account_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_process_withdrawal: %', SQLERRM; END;
END $riloyd_do_439$;
DO $riloyd_do_440$ DECLARE d text := $riloyd_fn_440$CREATE OR REPLACE FUNCTION public.volunteer_referrals(_volunteer uuid DEFAULT NULL::uuid)
 RETURNS TABLE(volunteer_id uuid, form_key text, source_id uuid, application_code text, student_name text, submitted_at timestamp with time zone, completed_at timestamp with time zone, form_status text, payment_status text, review_status text, status_reason text, commission_amount numeric, commission_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH vis AS (
    SELECT v.id, v.referral_code FROM public.volunteers v
    WHERE (_volunteer IS NULL OR v.id = _volunteer) AND public.volunteer_access(v.id) IS NOT NULL
  )
  SELECT vis.id, 'education'::text, r.id, coalesce(nullif(r.registration_id, ''), nullif(r.ack_number, ''), ''), r.student_name, r.created_at,
    r.completed_at, r.form_status, r.payment_status, r.status, r.status_reason, c.amount, c.status
  FROM vis JOIN public.education_support_registrations r ON upper(btrim(r.coordinator_code)) = vis.referral_code
  LEFT JOIN public.volunteer_commissions c ON c.form_key = 'education' AND c.source_id = r.id
  UNION ALL
  SELECT vis.id, 'young_innovators'::text, y.id, y.application_code,
    split_part(btrim(y.student_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(btrim(y.student_name), ' ', 2), 1), '') || '.', ''),
    y.created_at, y.submitted_at, y.submission_status, 'not_applicable', y.status, '', c.amount, c.status
  FROM vis JOIN public.young_innovators_registrations y ON upper(btrim(y.coordinator_code)) = vis.referral_code
  LEFT JOIN public.volunteer_commissions c ON c.form_key = 'young_innovators' AND c.source_id = y.id
  ORDER BY 6 DESC
  LIMIT 5000
$function$$riloyd_fn_440$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_referrals(_volunteer uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_referrals: %', SQLERRM; END;
END $riloyd_do_440$;
DO $riloyd_do_441$ DECLARE d text := $riloyd_fn_441$CREATE OR REPLACE FUNCTION public.volunteer_reply_ticket(_ticket uuid, _body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _t public.volunteer_tickets%ROWTYPE; _access text;
BEGIN
  SELECT * INTO _t FROM public.volunteer_tickets WHERE id = _ticket FOR UPDATE;
  _access := public.volunteer_access(_t.volunteer_id);
  IF _t.id IS NULL OR _access IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.volunteer_ticket_messages (ticket_id, author_id, author_role, body)
  VALUES (_ticket, auth.uid(), CASE _access WHEN 'self' THEN 'volunteer' ELSE _access END, btrim(_body));
  UPDATE public.volunteer_tickets SET updated_at = now(),
    status = CASE WHEN _access = 'self' THEN (CASE WHEN status = 'resolved' THEN 'reopened' WHEN status = 'reopened' THEN 'reopened' ELSE 'open' END) ELSE 'answered' END
    WHERE id = _ticket;
  IF _access <> 'self' THEN PERFORM public.volunteer_notify(_t.volunteer_id, 'status', 'Reply on ticket ' || _t.ticket_number, left(btrim(_body), 300), auth.uid()); END IF;
END $function$$riloyd_fn_441$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_reply_ticket(_ticket uuid, _body text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_reply_ticket: %', SQLERRM; END;
END $riloyd_do_441$;
DO $riloyd_do_442$ DECLARE d text := $riloyd_fn_442$CREATE OR REPLACE FUNCTION public.volunteer_request_withdrawal(_amount numeric, _method text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _v public.volunteers%ROWTYPE; _p public.volunteer_payout_details%ROWTYPE; _min integer; _available numeric; _mask text; _no text;
BEGIN
  SELECT * INTO _v FROM public.volunteers WHERE user_id = auth.uid() AND auth.uid() IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Volunteer account not found' USING ERRCODE = '42501'; END IF;
  IF _v.status <> 'active' THEN RAISE EXCEPTION 'Your volunteer account is inactive' USING ERRCODE = '42501'; END IF;
  IF _v.kyc_status <> 'verified' THEN RAISE EXCEPTION 'Your KYC must be verified before you can withdraw' USING ERRCODE = '22023'; END IF;
  IF _method IS NULL OR _method NOT IN ('upi', 'bank') THEN RAISE EXCEPTION 'Choose UPI or bank account' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _p FROM public.volunteer_payout_details WHERE volunteer_id = _v.id;
  IF _method = 'upi' AND coalesce(_p.upi_id, '') = '' THEN RAISE EXCEPTION 'Add your UPI ID first' USING ERRCODE = '22023'; END IF;
  IF _method = 'bank' AND coalesce(_p.account_number, '') = '' THEN RAISE EXCEPTION 'Add your bank account first' USING ERRCODE = '22023'; END IF;
  SELECT greatest(coalesce(min_withdrawal, 3000), 3000) INTO _min FROM public.volunteer_settings WHERE id;
  _min := coalesce(_min, 3000);
  IF _amount IS NULL OR _amount <> round(_amount, 2) OR _amount < _min THEN
    RAISE EXCEPTION 'The minimum withdrawal is ₹%', _min USING ERRCODE = '22023';
  END IF;
  _available := public.volunteer_available_balance(_v.id);
  IF _amount > _available THEN RAISE EXCEPTION 'The amount is more than your available balance (₹%)', _available USING ERRCODE = '22023'; END IF;
  _mask := CASE WHEN _method = 'upi' THEN 'UPI ' || left(split_part(_p.upi_id, '@', 1), 2) || '••••@' || split_part(_p.upi_id, '@', 2)
    ELSE 'Bank ••••' || right(_p.account_number, 4) || ' (' || left(_p.ifsc, 4) || ')' END;
  INSERT INTO public.volunteer_withdrawals (volunteer_id, amount, method, payout_masked) VALUES (_v.id, _amount, _method, _mask) RETURNING request_number INTO _no;
  PERFORM public.volunteer_notify(_v.id, 'status', 'Withdrawal requested: ' || _no, '₹' || _amount || ' to ' || _mask || '. You will be notified when it is processed.');
  RETURN _no;
END $function$$riloyd_fn_442$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_request_withdrawal(_amount numeric, _method text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_request_withdrawal: %', SQLERRM; END;
END $riloyd_do_442$;
DO $riloyd_do_443$ DECLARE d text := $riloyd_fn_443$CREATE OR REPLACE FUNCTION public.volunteer_reward_scheme_announce()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record;
BEGIN
  IF NEW.status <> 'active' OR (TG_OP = 'UPDATE' AND OLD.status = 'active') THEN RETURN NEW; END IF;
  FOR v IN SELECT id FROM public.volunteers WHERE status = 'active' AND public.reward_scheme_for_employee(NEW.audience, NEW.created_by, employee_id) LOOP
    PERFORM public.volunteer_notify(v.id, 'announcement', 'New reward scheme: ' || NEW.title,
      NEW.reward || ' · ' || to_char(NEW.starts_on, 'DD Mon') || ' – ' || to_char(NEW.ends_on, 'DD Mon YYYY') || '. See Rewards on your dashboard.', NEW.created_by);
  END LOOP;
  RETURN NEW;
END $function$$riloyd_fn_443$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_reward_scheme_announce()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_reward_scheme_announce: %', SQLERRM; END;
END $riloyd_do_443$;
DO $riloyd_do_444$ DECLARE d text := $riloyd_fn_444$CREATE OR REPLACE FUNCTION public.volunteer_reward_scheme_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(auth.uid(), NEW.created_by);
    r := CASE WHEN public.has_role(NEW.created_by, 'admin') THEN 'admin' ELSE public.crm_sales_role(NEW.created_by) END;
    IF r IS NULL THEN RAISE EXCEPTION 'Only Admin, BDM or BDE can launch a reward scheme' USING ERRCODE = '42501'; END IF;
    NEW.audience := CASE r WHEN 'admin' THEN 'all' WHEN 'BDM' THEN 'team' ELSE 'own' END;
    NEW.created_at := now();
  ELSE
    IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.audience IS DISTINCT FROM OLD.audience OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Creator and audience of a scheme cannot be changed' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.title := btrim(NEW.title); NEW.reward := btrim(NEW.reward); NEW.badge := btrim(NEW.badge);
  NEW.updated_at := now();
  RETURN NEW;
END $function$$riloyd_fn_444$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_reward_scheme_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_reward_scheme_guard: %', SQLERRM; END;
END $riloyd_do_444$;
DO $riloyd_do_445$ DECLARE d text := $riloyd_fn_445$CREATE OR REPLACE FUNCTION public.volunteer_send_message(_volunteers uuid[], _kind text, _title text, _body text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _n integer := 0;
BEGIN
  IF _kind NOT IN ('message', 'announcement') THEN RAISE EXCEPTION 'Choose message or announcement' USING ERRCODE = '22023'; END IF;
  IF coalesce(array_length(_volunteers, 1), 0) = 0 OR array_length(_volunteers, 1) > 1000 THEN RAISE EXCEPTION 'Choose 1 to 1000 volunteers' USING ERRCODE = '22023'; END IF;
  IF char_length(btrim(coalesce(_title, ''))) NOT BETWEEN 1 AND 150 OR char_length(coalesce(_body, '')) > 2000 THEN RAISE EXCEPTION 'Check the title and message length' USING ERRCODE = '22023'; END IF;
  FOREACH _id IN ARRAY _volunteers LOOP
    IF coalesce(public.volunteer_access(_id), '') NOT IN ('employee', 'admin') THEN
      RAISE EXCEPTION 'You can message only your own volunteers' USING ERRCODE = '42501';
    END IF;
    PERFORM public.volunteer_notify(_id, _kind, btrim(_title), _body, auth.uid());
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $function$$riloyd_fn_445$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_send_message(_volunteers uuid[], _kind text, _title text, _body text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_send_message: %', SQLERRM; END;
END $riloyd_do_445$;
DO $riloyd_do_446$ DECLARE d text := $riloyd_fn_446$CREATE OR REPLACE FUNCTION public.volunteer_set_availability(_status text, _days text[], _hours text, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v uuid; BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF; SELECT id INTO v FROM volunteers WHERE user_id=auth.uid() AND status='active'; IF v IS NULL THEN RAISE EXCEPTION 'Active volunteer required'; END IF;
IF NOT _days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']::text[] OR length(_hours)>80 OR length(_note)>500 THEN RAISE EXCEPTION 'Invalid availability'; END IF;
INSERT INTO volunteer_availability(volunteer_id,status,days,hours,note) VALUES(v,_status,_days,_hours,_note) ON CONFLICT(volunteer_id) DO UPDATE SET status=excluded.status,days=excluded.days,hours=excluded.hours,note=excluded.note,updated_at=now(); END;
$function$$riloyd_fn_446$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_set_availability(_status text, _days text[], _hours text, _note text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_set_availability: %', SQLERRM; END;
END $riloyd_do_446$;
DO $riloyd_do_447$ DECLARE d text := $riloyd_fn_447$CREATE OR REPLACE FUNCTION public.volunteer_set_incentive(_volunteer uuid, _mode text, _fixed numeric DEFAULT 0, _target numeric DEFAULT 0)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.volunteers%ROWTYPE; me uuid := auth.uid(); mx numeric; mult numeric;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Please sign in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM public.volunteers WHERE id = _volunteer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Volunteer not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT (public.has_role(me, 'admin')
          OR (public.crm_sales_role(me) IN ('BDM','ASM','SM','SSM') AND v.employee_id = ANY(public.crm_team_ids(me)))) THEN
    RAISE EXCEPTION 'Only an admin, or the BDM or a senior over this volunteer, can set a stipend' USING ERRCODE = '42501';
  END IF;
  IF _mode NOT IN ('commission', 'fixed') THEN RAISE EXCEPTION 'Choose commission or stipend' USING ERRCODE = '22023'; END IF;
  IF _mode = 'fixed' AND (coalesce(_fixed, 0) <= 0 OR coalesce(_target, 0) <= 0) THEN
    RAISE EXCEPTION 'A stipend needs an amount and a monthly revenue target' USING ERRCODE = '22023';
  END IF;
  IF _mode = 'fixed' AND (_fixed > 1000000 OR _target > 100000000 OR _fixed <> round(_fixed, 2) OR _target <> round(_target, 2)) THEN
    RAISE EXCEPTION 'Amounts are too large or have more than two decimals' USING ERRCODE = '22023';
  END IF;
  IF _mode = 'fixed' THEN
    SELECT r.volunteer_max_stipend, r.volunteer_target_multiple INTO mx, mult FROM public.crm_salary_rules r WHERE r.id;
    mx := coalesce(mx, 10000); mult := coalesce(mult, 10);
    IF _fixed > mx THEN RAISE EXCEPTION 'The stipend can be at most ₹% a month', mx USING ERRCODE = '22023'; END IF;
    IF _target < round(_fixed * mult, 2) THEN RAISE EXCEPTION 'The target must be at least % × the stipend (₹%)', mult, round(_fixed * mult, 2) USING ERRCODE = '22023'; END IF;
  END IF;
  PERFORM set_config('riloyd.volunteer_incentive', 'on', true);
  UPDATE public.volunteers SET incentive_mode = _mode,
    fixed_incentive = CASE WHEN _mode = 'fixed' THEN _fixed ELSE 0 END,
    revenue_target = CASE WHEN _mode = 'fixed' THEN _target ELSE 0 END WHERE id = v.id;
  PERFORM set_config('riloyd.volunteer_incentive', '', true);
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (me, 'volunteer_incentive', 'volunteers', v.id::text, jsonb_build_object('mode', _mode, 'fixed_incentive', _fixed, 'revenue_target', _target,
          'old', jsonb_build_object('mode', v.incentive_mode, 'fixed_incentive', v.fixed_incentive, 'revenue_target', v.revenue_target)));
  PERFORM public.volunteer_notify(v.id, 'status',
    CASE WHEN _mode = 'fixed' THEN 'Stipend: ₹' || _fixed || ' for ₹' || _target || ' revenue a month' ELSE 'Back to commission per form' END,
    CASE WHEN _mode = 'fixed' THEN 'Reach ₹' || _target || ' verified revenue in a month to earn your ₹' || _fixed || ' stipend. Per-form commission does not apply while the stipend is on.'
         ELSE 'You earn commission on each verified form again. There is no mandatory revenue target.' END, me);
END $function$$riloyd_fn_447$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_set_incentive(_volunteer uuid, _mode text, _fixed numeric, _target numeric)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_set_incentive: %', SQLERRM; END;
END $riloyd_do_447$;
DO $riloyd_do_448$ DECLARE d text := $riloyd_fn_448$CREATE OR REPLACE FUNCTION public.volunteer_set_payout(_volunteer uuid, _upi text, _holder text, _account text, _ifsc text, _bank text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _access text := public.volunteer_access(_volunteer); _u text := btrim(coalesce(_upi, '')); _h text := btrim(coalesce(_holder, ''));
  _a text := regexp_replace(coalesce(_account, ''), '\s', '', 'g'); _i text := upper(btrim(coalesce(_ifsc, ''))); _b text := btrim(coalesce(_bank, ''));
  _mask text := '';
BEGIN
  IF _access IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF _access = 'employee' AND EXISTS (SELECT 1 FROM public.volunteer_payout_details WHERE volunteer_id = _volunteer) THEN
    RAISE EXCEPTION 'Payout details can now be changed only by the volunteer or an admin' USING ERRCODE = '42501';
  END IF;
  IF _u = '' AND _a = '' THEN RAISE EXCEPTION 'Enter a UPI ID or bank account' USING ERRCODE = '22023'; END IF;
  IF _u <> '' AND _u !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$' THEN RAISE EXCEPTION 'Enter a valid UPI ID (for example name@bank)' USING ERRCODE = '22023'; END IF;
  IF _a <> '' AND (_a !~ '^[0-9]{9,18}$' OR _i !~ '^[A-Z]{4}0[A-Z0-9]{6}$' OR char_length(_h) < 2 OR char_length(_h) > 120 OR char_length(_b) > 120) THEN
    RAISE EXCEPTION 'Enter the account holder name, a 9-18 digit account number and a valid IFSC code' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.volunteer_payout_details (volunteer_id, upi_id, account_holder, account_number, ifsc, bank_name, updated_at, updated_by)
  VALUES (_volunteer, _u, CASE WHEN _a = '' THEN '' ELSE _h END, _a, CASE WHEN _a = '' THEN '' ELSE _i END, CASE WHEN _a = '' THEN '' ELSE _b END, now(), auth.uid())
  ON CONFLICT (volunteer_id) DO UPDATE SET upi_id = EXCLUDED.upi_id, account_holder = EXCLUDED.account_holder, account_number = EXCLUDED.account_number,
    ifsc = EXCLUDED.ifsc, bank_name = EXCLUDED.bank_name, updated_at = now(), updated_by = auth.uid();
  IF _u <> '' THEN _mask := 'UPI ' || left(split_part(_u, '@', 1), 2) || '••••@' || split_part(_u, '@', 2); END IF;
  IF _a <> '' THEN _mask := concat_ws(' · ', nullif(_mask, ''), 'Bank ••••' || right(_a, 4) || ' (' || left(_i, 4) || ')'); END IF;
  PERFORM set_config('riloyd.volunteer_system', 'on', true);
  UPDATE public.volunteers SET payout_method = CASE WHEN _u <> '' THEN 'upi' ELSE 'bank' END, payout_masked = _mask WHERE id = _volunteer;
  PERFORM set_config('riloyd.volunteer_system', 'off', true);
  PERFORM public.volunteer_notify(_volunteer, 'status', 'Payout details updated', 'Your payout details are now: ' || _mask || '. If you did not make this change, raise a support ticket.');
  RETURN _mask;
END $function$$riloyd_fn_448$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_set_payout(_volunteer uuid, _upi text, _holder text, _account text, _ifsc text, _bank text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_set_payout: %', SQLERRM; END;
END $riloyd_do_448$;
DO $riloyd_do_449$ DECLARE d text := $riloyd_fn_449$CREATE OR REPLACE FUNCTION public.volunteer_set_ticket_status(_ticket uuid, _status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _t public.volunteer_tickets%ROWTYPE; _access text;
BEGIN
  SELECT * INTO _t FROM public.volunteer_tickets WHERE id = _ticket FOR UPDATE;
  _access := public.volunteer_access(_t.volunteer_id);
  IF _t.id IS NULL OR _access IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF _status = 'reopened' AND _access = 'self' AND _t.status = 'resolved' THEN
    UPDATE public.volunteer_tickets SET status = 'reopened', updated_at = now() WHERE id = _ticket;
  ELSIF _status = 'resolved' AND _access IN ('employee', 'admin') THEN
    UPDATE public.volunteer_tickets SET status = 'resolved', updated_at = now() WHERE id = _ticket;
    PERFORM public.volunteer_notify(_t.volunteer_id, 'status', 'Ticket ' || _t.ticket_number || ' resolved', 'You can reopen it from Help & Support if the problem is not solved.', auth.uid());
  ELSIF _status = 'escalated' AND _access = 'employee' THEN
    UPDATE public.volunteer_tickets SET escalated = true, updated_at = now() WHERE id = _ticket;
  ELSE
    RAISE EXCEPTION 'This change is not allowed' USING ERRCODE = '42501';
  END IF;
END $function$$riloyd_fn_449$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_set_ticket_status(_ticket uuid, _status text)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_set_ticket_status: %', SQLERRM; END;
END $riloyd_do_449$;
DO $riloyd_do_450$ DECLARE d text := $riloyd_fn_450$CREATE OR REPLACE FUNCTION public.volunteer_set_verify_code(_code text, _volunteer uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM volunteers WHERE id=_volunteer AND (user_id=auth.uid() OR employee_id=auth.uid() OR has_role(auth.uid(),'admin'))) THEN RAISE EXCEPTION 'Not authorized'; END IF;
 IF length(trim(_code)) NOT BETWEEN 6 AND 64 THEN RAISE EXCEPTION 'Use a code of 6–64 characters'; END IF;
 INSERT INTO volunteer_verify_codes(volunteer_id,code_hash,set_by) VALUES(_volunteer,extensions.crypt(trim(_code),extensions.gen_salt('bf',10)),auth.uid()) ON CONFLICT(volunteer_id) DO UPDATE SET code_hash=excluded.code_hash,set_by=auth.uid(),updated_at=now();
 RETURN true;
END $function$$riloyd_fn_450$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_set_verify_code(_code text, _volunteer uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_set_verify_code: %', SQLERRM; END;
END $riloyd_do_450$;
DO $riloyd_do_451$ DECLARE d text := $riloyd_fn_451$CREATE OR REPLACE FUNCTION public.volunteer_settle_fixed_incentives(_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m0 date := date_trunc('month', _month)::date; m1 date := (date_trunc('month', _month) + interval '1 month')::date; v record; n integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin') OR public.fin_access()) THEN RAISE EXCEPTION 'Admin or Finance access required' USING ERRCODE = '42501'; END IF;
  IF m1 > (now() AT TIME ZONE 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Settle a month only after it has ended' USING ERRCODE = '22023'; END IF;
  FOR v IN
    SELECT x.id, x.fixed_incentive, x.revenue_target,
      coalesce((SELECT sum(c.fee_amount) FROM public.volunteer_commissions c WHERE c.volunteer_id = x.id AND c.status = 'credited' AND c.form_key <> 'fixed_incentive'
        AND (c.credited_at AT TIME ZONE 'Asia/Kolkata')::date >= m0 AND (c.credited_at AT TIME ZONE 'Asia/Kolkata')::date < m1), 0) AS revenue
    FROM public.volunteers x WHERE x.incentive_mode = 'fixed' AND x.status = 'active' AND x.fixed_incentive > 0 AND x.revenue_target > 0
  LOOP
    IF v.revenue < v.revenue_target THEN CONTINUE; END IF;
    INSERT INTO public.volunteer_commissions (volunteer_id, form_key, source_id, application_code, fee_amount, percent, flat_amount, amount, status, credited_at)
    VALUES (v.id, 'fixed_incentive', md5(v.id::text || m0::text)::uuid, 'FIXED-' || to_char(m0, 'YYYY-MM'), 0, 0, v.fixed_incentive, v.fixed_incentive, 'credited', now())
    ON CONFLICT (form_key, source_id) DO NOTHING;
    IF FOUND THEN
      n := n + 1;
      PERFORM public.volunteer_notify(v.id, 'status', 'Fixed incentive credited: ₹' || v.fixed_incentive, 'You reached ₹' || v.revenue || ' revenue in ' || to_char(m0, 'Mon YYYY') || ' (target ₹' || v.revenue_target || ').');
    END IF;
  END LOOP;
  RETURN n;
END $function$$riloyd_fn_451$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_settle_fixed_incentives(_month date)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_settle_fixed_incentives: %', SQLERRM; END;
END $riloyd_do_451$;
DO $riloyd_do_452$ DECLARE d text := $riloyd_fn_452$CREATE OR REPLACE FUNCTION public.volunteer_submit_kyc()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in first' USING ERRCODE = '42501'; END IF;
  UPDATE public.volunteers SET kyc_status = 'submitted' WHERE user_id = auth.uid() AND kyc_status IN ('pending', 'rejected');
END $function$$riloyd_fn_452$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_submit_kyc()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_submit_kyc: %', SQLERRM; END;
END $riloyd_do_452$;
DO $riloyd_do_453$ DECLARE d text := $riloyd_fn_453$CREATE OR REPLACE FUNCTION public.volunteer_sync_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _r jsonb := to_jsonb(NEW); _code text := upper(btrim(coalesce(NEW.coordinator_code, '')));
  _v public.volunteers%ROWTYPE; _rule public.volunteer_form_commissions%ROWTYPE; _old public.volunteer_commissions%ROWTYPE;
  _max numeric; _form text; _fee numeric; _app text; _eligible boolean; _credit boolean; _reverse boolean; _pct numeric; _flat numeric; _amount numeric;
BEGIN
  IF _code = '' THEN RETURN NEW; END IF;
  SELECT * INTO _v FROM public.volunteers WHERE referral_code = _code;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'education_support_registrations' THEN
    _form := 'education'; _fee := coalesce((_r->>'registration_fee')::numeric, 0);
    _app := coalesce(nullif(_r->>'registration_id', ''), nullif(_r->>'ack_number', ''), '');
    _eligible := _r->>'form_status' = 'completed' OR _r->>'payment_status' IN ('reference_submitted', 'paid');
    _credit := _r->>'payment_status' = 'paid' AND _r->>'status' IN ('verified', 'eligible', 'not_eligible', 'selected', 'not_selected');
    _reverse := _r->>'payment_status' = 'failed';
  ELSE
    _form := 'young_innovators'; _fee := coalesce((_r->>'fee_amount')::numeric, 0); _app := coalesce(_r->>'application_code', '');
    _eligible := _r->>'submission_status' = 'submitted';
    _credit := _r->>'status' = 'approved';
    _reverse := _r->>'status' = 'rejected';
  END IF;
  SELECT * INTO _old FROM public.volunteer_commissions WHERE form_key = _form AND source_id = (_r->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN
    IF NOT (_eligible OR _credit) OR _v.status <> 'active' THEN RETURN NEW; END IF;
    SELECT * INTO _rule FROM public.volunteer_form_commissions WHERE form_key = _form AND active;
    IF NOT FOUND THEN RETURN NEW; END IF;
    SELECT max_percent INTO _max FROM public.volunteer_settings WHERE id;
    IF _v.incentive_mode = 'fixed' THEN _pct := 0; _flat := 0;
    ELSE _pct := least(coalesce(_v.commission_percent, _rule.percent), coalesce(_max, 10)); _flat := _rule.flat_amount; END IF;
    _amount := round(greatest(_fee, 0) * _pct / 100 + _flat, 2);
    INSERT INTO public.volunteer_commissions (volunteer_id, form_key, source_id, application_code, fee_amount, percent, flat_amount, amount, status, credited_at, reversed_at)
    VALUES (_v.id, _form, (_r->>'id')::uuid, _app, greatest(_fee, 0), _pct, _flat, _amount,
      CASE WHEN _reverse THEN 'reversed' WHEN _credit THEN 'credited' ELSE 'pending' END,
      CASE WHEN _credit AND NOT _reverse THEN now() END, CASE WHEN _reverse THEN now() END);
    PERFORM public.volunteer_notify(_v.id, 'status',
      CASE WHEN _credit AND NOT _reverse THEN CASE WHEN _v.incentive_mode = 'fixed' THEN 'Revenue counted: ₹' || greatest(_fee, 0) ELSE 'Commission credited: ₹' || _amount END ELSE 'New referred form received' END,
      coalesce(nullif(_app, ''), 'A form') || ' was submitted with your referral code.');
    RETURN NEW;
  END IF;
  IF _old.status = 'pending' AND _reverse THEN
    UPDATE public.volunteer_commissions SET status = 'reversed', reversed_at = now(), updated_at = now(), application_code = _app WHERE id = _old.id;
    PERFORM public.volunteer_notify(_v.id, 'status', 'Commission not payable: ' || coalesce(nullif(_app, ''), 'form'), 'The referred form was not completed successfully (for example, the payment failed).');
  ELSIF _old.status IN ('pending', 'reversed') AND _credit AND NOT _reverse THEN
    _amount := round(greatest(_fee, 0) * _old.percent / 100 + _old.flat_amount, 2);
    UPDATE public.volunteer_commissions SET status = 'credited', credited_at = now(), reversed_at = NULL, amount = _amount,
      fee_amount = greatest(_fee, 0), application_code = _app, updated_at = now() WHERE id = _old.id;
    PERFORM public.volunteer_notify(_v.id, 'status', CASE WHEN _amount > 0 THEN 'Commission credited: ₹' || _amount ELSE 'Revenue counted: ₹' || greatest(_fee, 0) END, coalesce(nullif(_app, ''), 'Your referred form') || ' was verified.');
  ELSIF _old.application_code IS DISTINCT FROM _app THEN
    UPDATE public.volunteer_commissions SET application_code = _app, updated_at = now() WHERE id = _old.id;
  END IF;
  RETURN NEW;
END $function$$riloyd_fn_453$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_sync_commission()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_sync_commission: %', SQLERRM; END;
END $riloyd_do_453$;
DO $riloyd_do_454$ DECLARE d text := $riloyd_fn_454$CREATE OR REPLACE FUNCTION public.volunteer_touch_login()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM set_config('riloyd.volunteer_system', 'on', true);
  UPDATE public.volunteers SET last_login_at = now() WHERE user_id = auth.uid() AND auth.uid() IS NOT NULL;
  PERFORM set_config('riloyd.volunteer_system', 'off', true);
END $function$$riloyd_fn_454$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteer_touch_login()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteer_touch_login: %', SQLERRM; END;
END $riloyd_do_454$;
DO $riloyd_do_455$ DECLARE d text := $riloyd_fn_455$CREATE OR REPLACE FUNCTION public.volunteers_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _admin boolean := current_user IN ('postgres', 'service_role', 'supabase_admin') OR coalesce(public.has_role(auth.uid(), 'admin'), false); _max numeric; _system boolean := coalesce(current_setting('riloyd.volunteer_system', true), '') = 'on';
BEGIN
  SELECT max_percent INTO _max FROM public.volunteer_settings WHERE id;
  IF NEW.commission_percent IS NOT NULL AND NEW.commission_percent > coalesce(_max, 10) THEN
    RAISE EXCEPTION 'Commission can be at most % percent', coalesce(_max, 10) USING ERRCODE = '22023';
  END IF;
  NEW.email := lower(btrim(NEW.email)); NEW.full_name := btrim(NEW.full_name);
  IF TG_OP = 'INSERT' THEN
    NEW.user_id := NULL; NEW.activated_at := NULL; NEW.last_login_at := NULL; NEW.payout_method := NULL; NEW.payout_masked := '';
    IF NOT _admin THEN NEW.kyc_status := CASE WHEN NEW.kyc_status = 'submitted' THEN 'submitted' ELSE 'pending' END; NEW.kyc_note := ''; NEW.commission_percent := NULL; END IF;
    NEW.created_at := now(); NEW.updated_at := now();
    RETURN NEW;
  END IF;
  IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.volunteer_code IS DISTINCT FROM OLD.volunteer_code
     OR NEW.referral_code IS DISTINCT FROM OLD.referral_code OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Volunteer ID, referral code and owning employee cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF NOT _system THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.activated_at IS DISTINCT FROM OLD.activated_at
       OR NEW.last_login_at IS DISTINCT FROM OLD.last_login_at OR NEW.payout_method IS DISTINCT FROM OLD.payout_method
       OR NEW.payout_masked IS DISTINCT FROM OLD.payout_masked THEN
      RAISE EXCEPTION 'These details are updated automatically' USING ERRCODE = '42501';
    END IF;
    IF NOT _admin THEN
      IF NEW.kyc_note IS DISTINCT FROM OLD.kyc_note OR (NEW.kyc_status IS DISTINCT FROM OLD.kyc_status
         AND NOT (NEW.kyc_status = 'submitted' AND OLD.kyc_status IN ('pending', 'rejected'))) THEN
        RAISE EXCEPTION 'Only an admin can verify or reject KYC' USING ERRCODE = '42501';
      END IF;
      IF NEW.commission_percent IS DISTINCT FROM OLD.commission_percent THEN
        RAISE EXCEPTION 'Only an admin can change a commission rate' USING ERRCODE = '42501';
      END IF;
      IF NEW.email IS DISTINCT FROM OLD.email AND OLD.user_id IS NOT NULL THEN
        RAISE EXCEPTION 'Only an admin can change the login email of an activated volunteer' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$$riloyd_fn_455$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.volunteers_guard()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function volunteers_guard: %', SQLERRM; END;
END $riloyd_do_455$;
DO $riloyd_do_456$ DECLARE d text := $riloyd_fn_456$CREATE OR REPLACE FUNCTION public.whatsapp_can_see_lead(_lead uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin') OR EXISTS (
    SELECT 1 FROM public.crm_leads l
    LEFT JOIN public.crm_memberships m ON m.user_id = l.owner_id AND m.active
    WHERE l.id = _lead AND (l.owner_id = auth.uid() OR m.manager_id = auth.uid()))
$function$$riloyd_fn_456$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.whatsapp_can_see_lead(_lead uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function whatsapp_can_see_lead: %', SQLERRM; END;
END $riloyd_do_456$;
DO $riloyd_do_457$ DECLARE d text := $riloyd_fn_457$CREATE OR REPLACE FUNCTION public.whatsapp_mark_manual(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _lead uuid;
BEGIN
  SELECT lead_id INTO _lead FROM public.whatsapp_outbox WHERE id = _id;
  IF _lead IS NULL OR NOT public.whatsapp_can_see_lead(_lead) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.whatsapp_outbox SET status = 'manual', sent_by = auth.uid(), updated_at = now(),
    status_times = status_times || jsonb_build_object('manual', now())
  WHERE id = _id AND status IN ('pending','failed','skipped');
END $function$$riloyd_fn_457$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.whatsapp_mark_manual(_id uuid)'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function whatsapp_mark_manual: %', SQLERRM; END;
END $riloyd_do_457$;
DO $riloyd_do_458$ DECLARE d text := $riloyd_fn_458$CREATE OR REPLACE FUNCTION public.whatsapp_queue_welcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c record; _ref text := '';
BEGIN
  BEGIN
    IF NEW.source NOT IN ('enquiry','registration','education','foundation','young_innovators','programme','meta_ads') THEN RETURN NEW; END IF;
    SELECT full_name, phone, coalesce(acknowledgement, '') AS ack INTO _c FROM public.crm_customers WHERE id = NEW.customer_id;
    IF NEW.source_id IS NOT NULL THEN
      IF NEW.source = 'enquiry' THEN SELECT ack_number INTO _ref FROM public.contact_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'education' THEN SELECT ack_number INTO _ref FROM public.education_support_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'foundation' THEN SELECT ack_number INTO _ref FROM public.foundation_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'registration' THEN SELECT application_code INTO _ref FROM public.registration_applications WHERE id = NEW.source_id;
      ELSIF NEW.source = 'young_innovators' THEN SELECT application_code INTO _ref FROM public.young_innovators_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'programme' THEN SELECT application_code INTO _ref FROM public.programme_applications WHERE id = NEW.source_id;
      END IF;
    END IF;
    INSERT INTO public.whatsapp_outbox (lead_id, customer_id, source, phone, full_name, reference, status)
    VALUES (NEW.id, NEW.customer_id, NEW.source, coalesce(_c.phone, ''), coalesce(_c.full_name, ''),
      left(coalesce(nullif(_ref, ''), _c.ack, ''), 60),
      CASE WHEN length(regexp_replace(coalesce(_c.phone, ''), '\D', '', 'g')) >= 10 THEN 'pending' ELSE 'skipped' END)
    ON CONFLICT (lead_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'WhatsApp welcome not queued for lead %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $function$$riloyd_fn_458$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.whatsapp_queue_welcome()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function whatsapp_queue_welcome: %', SQLERRM; END;
END $riloyd_do_458$;
DO $riloyd_do_459$ DECLARE d text := $riloyd_fn_459$CREATE OR REPLACE FUNCTION public.work_contacts()
 RETURNS TABLE(user_id uuid, full_name text, kind text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
IF NOT (EXISTS(SELECT 1 FROM crm_memberships WHERE user_id=auth.uid() AND active) OR EXISTS(SELECT 1 FROM department_staff WHERE user_id=auth.uid() AND active) OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Employee access required'; END IF;
RETURN QUERY SELECT u.id,public.person_name(u.id),CASE WHEN EXISTS(SELECT 1 FROM volunteers v WHERE v.user_id=u.id AND v.status='active') THEN 'volunteer' ELSE 'employee' END FROM auth.users u WHERE EXISTS(SELECT 1 FROM crm_memberships m WHERE m.user_id=u.id AND m.active) OR EXISTS(SELECT 1 FROM department_staff d WHERE d.user_id=u.id AND d.active) OR EXISTS(SELECT 1 FROM volunteers v WHERE v.user_id=u.id AND v.status='active'); END;
$function$$riloyd_fn_459$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.work_contacts()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function work_contacts: %', SQLERRM; END;
END $riloyd_do_459$;
DO $riloyd_do_460$ DECLARE d text := $riloyd_fn_460$CREATE OR REPLACE FUNCTION public.work_people()
 RETURNS TABLE(user_id uuid, full_name text, role text, department text, manager_name text, email text, phone text, joining_date date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
RETURN QUERY SELECT u.id, public.person_name(u.id)::text, coalesce(m.role::text, d.level::text, 'employee'), coalesce(d.department::text, 'CRM'),
  CASE WHEN m.manager_id IS NULL THEN '' ELSE public.person_name(m.manager_id)::text END, coalesce(u.email, '')::text, coalesce(p.phone, '')::text, p.joining_date
FROM auth.users u LEFT JOIN crm_memberships m ON m.user_id = u.id AND m.active LEFT JOIN crm_employee_profiles p ON p.user_id = u.id
LEFT JOIN LATERAL (SELECT s.department, s.level FROM department_staff s WHERE s.user_id = u.id AND s.active ORDER BY s.department LIMIT 1) d ON true
WHERE (m.user_id IS NOT NULL OR d.department IS NOT NULL) AND public._work_team(u.id); END;
$function$$riloyd_fn_460$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.work_people()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function work_people: %', SQLERRM; END;
END $riloyd_do_460$;
DO $riloyd_do_461$ DECLARE d text := $riloyd_fn_461$CREATE OR REPLACE FUNCTION public.work_reports_can_read_all()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN RETURN true; END IF;
  IF to_regprocedure('public.c_department_access(text)') IS NOT NULL THEN
    RETURN public.c_department_access('hr');
  END IF;
  RETURN false;
END $function$$riloyd_fn_461$; BEGIN
  EXECUTE d;
EXCEPTION WHEN invalid_function_definition OR duplicate_function OR datatype_mismatch OR invalid_parameter_value THEN
  BEGIN EXECUTE 'DROP FUNCTION IF EXISTS public.work_reports_can_read_all()'; EXECUTE d;
  EXCEPTION WHEN others THEN RAISE WARNING 'Could not replace function work_reports_can_read_all: %', SQLERRM; END;
END $riloyd_do_461$;

-- ===== 6) Column defaults that use the app's own functions or number sequences =====
ALTER TABLE public.crm_collections ALTER COLUMN code SET DEFAULT ('COL-'::text || lpad((nextval('crm_collection_ref_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.crm_collections ALTER COLUMN code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left crm_collections.code optional: %', SQLERRM; END $x$;
ALTER TABLE public.crm_customers ALTER COLUMN customer_code SET DEFAULT ('CUS-'::text || lpad((nextval('crm_customer_code_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.crm_customers ALTER COLUMN customer_code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left crm_customers.customer_code optional: %', SQLERRM; END $x$;
ALTER TABLE public.crm_lead_claims ALTER COLUMN ticket_no SET DEFAULT ('CLM'::text || lpad((nextval('lead_claim_seq'::regclass))::text, 5, '0'::text));
DO $x$ BEGIN ALTER TABLE public.crm_lead_claims ALTER COLUMN ticket_no SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left crm_lead_claims.ticket_no optional: %', SQLERRM; END $x$;
ALTER TABLE public.crm_tickets ALTER COLUMN ticket_code SET DEFAULT ('TKT-'::text || lpad((nextval('crm_ticket_code_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.crm_tickets ALTER COLUMN ticket_code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left crm_tickets.ticket_code optional: %', SQLERRM; END $x$;
ALTER TABLE public.deal_room_events ALTER COLUMN id SET DEFAULT nextval('deal_room_events_id_seq'::regclass);
DO $x$ BEGIN ALTER TABLE public.deal_room_events ALTER COLUMN id SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left deal_room_events.id optional: %', SQLERRM; END $x$;
ALTER TABLE public.fin_transactions ALTER COLUMN ref SET DEFAULT ('FIN-'::text || lpad((nextval('fin_ref_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.fin_transactions ALTER COLUMN ref SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left fin_transactions.ref optional: %', SQLERRM; END $x$;
ALTER TABLE public.inv_bids ALTER COLUMN deal_code SET DEFAULT ('DEAL-'::text || lpad((nextval('inv_deal_code_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.inv_bids ALTER COLUMN deal_code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left inv_bids.deal_code optional: %', SQLERRM; END $x$;
ALTER TABLE public.inv_investors ALTER COLUMN investor_code SET DEFAULT ('INV-'::text || lpad((nextval('inv_investor_code_seq'::regclass))::text, 5, '0'::text));
DO $x$ BEGIN ALTER TABLE public.inv_investors ALTER COLUMN investor_code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left inv_investors.investor_code optional: %', SQLERRM; END $x$;
ALTER TABLE public.mkt_campaigns ALTER COLUMN code SET DEFAULT ('CMP-'::text || lpad((nextval('mkt_campaign_seq'::regclass))::text, 4, '0'::text));
DO $x$ BEGIN ALTER TABLE public.mkt_campaigns ALTER COLUMN code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left mkt_campaigns.code optional: %', SQLERRM; END $x$;
ALTER TABLE public.mkt_posts ALTER COLUMN code SET DEFAULT ('MKT-'::text || lpad((nextval('mkt_post_seq'::regclass))::text, 5, '0'::text));
DO $x$ BEGIN ALTER TABLE public.mkt_posts ALTER COLUMN code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left mkt_posts.code optional: %', SQLERRM; END $x$;
ALTER TABLE public.sheet_mirror_queue ALTER COLUMN id SET DEFAULT nextval('sheet_mirror_queue_id_seq'::regclass);
DO $x$ BEGIN ALTER TABLE public.sheet_mirror_queue ALTER COLUMN id SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left sheet_mirror_queue.id optional: %', SQLERRM; END $x$;
ALTER TABLE public.visitor_form_links ALTER COLUMN id SET DEFAULT nextval('visitor_form_links_id_seq'::regclass);
DO $x$ BEGIN ALTER TABLE public.visitor_form_links ALTER COLUMN id SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left visitor_form_links.id optional: %', SQLERRM; END $x$;
ALTER TABLE public.volunteer_tickets ALTER COLUMN ticket_number SET DEFAULT ('VT-'::text || lpad((nextval('volunteer_ticket_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.volunteer_tickets ALTER COLUMN ticket_number SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left volunteer_tickets.ticket_number optional: %', SQLERRM; END $x$;
ALTER TABLE public.volunteer_withdrawals ALTER COLUMN request_number SET DEFAULT ('WD-'::text || lpad((nextval('volunteer_withdrawal_seq'::regclass))::text, 6, '0'::text));
DO $x$ BEGIN ALTER TABLE public.volunteer_withdrawals ALTER COLUMN request_number SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left volunteer_withdrawals.request_number optional: %', SQLERRM; END $x$;
ALTER TABLE public.volunteers ALTER COLUMN volunteer_code SET DEFAULT ('VOL-'::text || lpad((nextval('volunteer_number_seq'::regclass))::text, 5, '0'::text));
DO $x$ BEGIN ALTER TABLE public.volunteers ALTER COLUMN volunteer_code SET NOT NULL; EXCEPTION WHEN others THEN RAISE WARNING 'Left volunteers.volunteer_code optional: %', SQLERRM; END $x$;

COMMIT;
