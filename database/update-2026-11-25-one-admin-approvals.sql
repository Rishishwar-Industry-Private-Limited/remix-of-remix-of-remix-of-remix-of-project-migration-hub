-- 25 Nov 2026: Change approvals need only ONE admin (the proposer may approve their own change),
-- and an applied change can be revoked (restores the values from before it). Safe to run again; no data removed.
ALTER TABLE public.critical_changes DROP CONSTRAINT IF EXISTS critical_changes_check;
ALTER TABLE public.critical_changes DROP CONSTRAINT IF EXISTS critical_changes_status_check;
ALTER TABLE public.critical_changes ADD CONSTRAINT critical_changes_status_check CHECK (status = ANY (ARRAY['pending','applied','rejected','revoked'])) NOT VALID;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS revoked_by uuid;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

CREATE OR REPLACE FUNCTION public.critical_change_decide(_id uuid, _approve boolean, _note text DEFAULT ''::text)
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
END $function$;
REVOKE ALL ON FUNCTION public.critical_change_decide(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.critical_change_decide(uuid, boolean, text) TO authenticated, service_role;

-- Revoke an applied change: puts back the fields it changed, using the snapshot taken when it was proposed.
CREATE OR REPLACE FUNCTION public.critical_change_revoke(_id uuid, _note text DEFAULT '')
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.critical_change_revoke(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.critical_change_revoke(uuid, text) TO authenticated, service_role;
