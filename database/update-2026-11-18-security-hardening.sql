-- 1) Shared HR/workplace lists: only staff and employees may read them.
CREATE OR REPLACE FUNCTION public.hr_workforce_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_staff_member(auth.uid())
    OR EXISTS (SELECT 1 FROM public.hr_employee_master e WHERE e.user_id = auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.hr_workforce_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_workforce_member() TO authenticated, service_role;

DROP POLICY IF EXISTS g2_read ON public.company_policies;
CREATE POLICY g2_read ON public.company_policies FOR SELECT TO authenticated USING (public.hr_workforce_member());
DROP POLICY IF EXISTS g2_read ON public.hr_shifts;
CREATE POLICY g2_read ON public.hr_shifts FOR SELECT TO authenticated USING (public.hr_workforce_member());
DROP POLICY IF EXISTS g2_read ON public.hr_holidays;
CREATE POLICY g2_read ON public.hr_holidays FOR SELECT TO authenticated USING (public.hr_workforce_member());
DROP POLICY IF EXISTS g2_read ON public.hr_settings;
CREATE POLICY g2_read ON public.hr_settings FOR SELECT TO authenticated USING (public.hr_workforce_member());

-- 2) Ventures lists: staff and venture clients only (funding stages already have a scoped read rule).
DROP POLICY IF EXISTS g3_read ON public.funding_stages;
DROP POLICY IF EXISTS g3_read ON public.venture_services;
CREATE POLICY g3_read ON public.venture_services FOR SELECT TO authenticated USING (
  public.is_staff_member(auth.uid())
  OR EXISTS (SELECT 1 FROM public.venture_clients c WHERE c.owner_user_id = auth.uid()));

-- 3) Resume files: HR staff, or the candidate's own folder candidate/<their id>/...
DROP POLICY IF EXISTS g1_resume_read ON storage.objects;
DROP POLICY IF EXISTS g1_resume_insert ON storage.objects;
DROP POLICY IF EXISTS g1_resume_delete ON storage.objects;
CREATE POLICY g1_resume_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'hr-resumes' AND (
    ((storage.foldername(name))[1] = 'candidate' AND (storage.foldername(name))[2] = (SELECT auth.uid()::text))
    OR public.hr_staff()));
CREATE POLICY g1_resume_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'hr-resumes' AND name NOT LIKE '%..%' AND (
    ((storage.foldername(name))[1] = 'candidate' AND (storage.foldername(name))[2] = (SELECT auth.uid()::text))
    OR public.hr_staff()));
CREATE POLICY g1_resume_delete ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'hr-resumes' AND (
    ((storage.foldername(name))[1] = 'candidate' AND (storage.foldername(name))[2] = (SELECT auth.uid()::text))
    OR public.hr_staff()));

-- 4) Admin functions: no SQL built at run time; fixed statements per allowed table.
CREATE OR REPLACE FUNCTION public.g4_report_rows(_table text)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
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
END $function$;
REVOKE EXECUTE ON FUNCTION public.g4_report_rows(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.g4_report_rows(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.critical_change_propose(_kind text, _target text, _payload jsonb, _summary text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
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
END $function$;
REVOKE EXECUTE ON FUNCTION public.critical_change_propose(text,text,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.critical_change_propose(text,text,jsonb,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.critical_change_decide(_id uuid, _approve boolean, _note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE c public.critical_changes; allowed text[]; k text; prev jsonb; p jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO c FROM public.critical_changes WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'pending' THEN RAISE EXCEPTION 'Pending change not found'; END IF;
 IF c.requested_by=auth.uid() THEN RAISE EXCEPTION 'A different admin must decide'; END IF;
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
END $function$;
REVOKE EXECUTE ON FUNCTION public.critical_change_decide(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.critical_change_decide(uuid,boolean,text) TO authenticated, service_role;
