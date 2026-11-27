
-- Salary-based targets in round figures, senior -> junior target transfers, team-based senior attendance,
-- and seniors' own work paid at the BDE incentive rate.

CREATE OR REPLACE FUNCTION public.crm_round_target(_n numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT CASE WHEN coalesce(_n,0) <= 0 THEN 0 ELSE ceil(_n / 10000.0) * 10000 END $$;

CREATE OR REPLACE FUNCTION public.crm_company_target(_user uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.crm_round_target(public.crm_monthly_salary(_user) * coalesce((SELECT r.target_multiple FROM public.crm_salary_rules r WHERE r.id), 23.75)) $$;

CREATE OR REPLACE FUNCTION public.crm_month_target(_user uuid, _month date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT coalesce((SELECT t.revenue_target FROM public.crm_targets t WHERE t.owner_id = _user AND t.month = date_trunc('month', _month)::date), public.crm_company_target(_user)) $$;

CREATE OR REPLACE FUNCTION public.crm_ensure_month_targets(_month date DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
END $$;
GRANT EXECUTE ON FUNCTION public.crm_ensure_month_targets(date) TO authenticated;

CREATE OR REPLACE FUNCTION public.target_set(_calls integer, _month date, _owner uuid, _revenue numeric, _wins integer, _reason text DEFAULT ''::text)
RETURNS target_revisions LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
END $function$;

CREATE TABLE IF NOT EXISTS public.crm_target_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date NOT NULL,
  from_user uuid NOT NULL,
  to_user uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  note text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS crm_target_transfers_month_idx ON public.crm_target_transfers(month, from_user);
GRANT SELECT ON public.crm_target_transfers TO authenticated;
GRANT ALL ON public.crm_target_transfers TO service_role;
ALTER TABLE public.crm_target_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Sender, receiver, their seniors, Admin and HR read target transfers" ON public.crm_target_transfers;
CREATE POLICY "Sender, receiver, their seniors, Admin and HR read target transfers" ON public.crm_target_transfers
  FOR SELECT TO authenticated
  USING (from_user = auth.uid() OR to_user = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.hr_staff() OR auth.uid() = ANY(public.crm_upline(from_user)));

CREATE OR REPLACE FUNCTION public.crm_next_role(_role text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT CASE _role WHEN 'SSM' THEN 'SM' WHEN 'SM' THEN 'ASM' WHEN 'ASM' THEN 'BDM' WHEN 'BDM' THEN 'BDE' WHEN 'BDE' THEN 'JBDE' END $$;

CREATE OR REPLACE FUNCTION public.crm_target_transfer(_month date, _to uuid[], _amounts numeric[], _note text DEFAULT '')
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
END $$;
GRANT EXECUTE ON FUNCTION public.crm_target_transfer(date, uuid[], numeric[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.crm_target_transfer_edit(_id uuid, _amount numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
END $$;
GRANT EXECUTE ON FUNCTION public.crm_target_transfer_edit(uuid, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.crm_sales_target_month(_user uuid, _month date)
 RETURNS TABLE(sales_role text, individual_target numeric, team_target numeric, individual_achieved numeric, team_achieved numeric, individual_direct numeric, team_direct numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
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
$function$;

CREATE OR REPLACE FUNCTION public.crm_collection_day_status(_user uuid, _day date)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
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
END $function$;

CREATE OR REPLACE FUNCTION public.crm_team_attendance(_month date DEFAULT NULL)
RETURNS TABLE(user_id uuid, day date, status text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH m AS (SELECT date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date AS m0),
  people AS (
    SELECT mm.user_id FROM public.crm_memberships mm
    WHERE auth.uid() IS NOT NULL AND mm.active AND mm.role IN ('SSM','SM','ASM','BDM','BDE','JBDE')
      AND (public.has_role(auth.uid(), 'admin') OR public.hr_staff() OR mm.user_id = ANY(public.crm_downline(auth.uid())))),
  days AS (SELECT g.d::date AS day FROM m, generate_series(m.m0, least((m.m0 + interval '1 month')::date - 1, (now() AT TIME ZONE 'Asia/Kolkata')::date), interval '1 day') g(d))
  SELECT p.user_id, d.day, public.crm_collection_day_status(p.user_id, d.day) FROM people p CROSS JOIN days d
$$;
GRANT EXECUTE ON FUNCTION public.crm_team_attendance(date) TO authenticated;

CREATE OR REPLACE FUNCTION public.hr_generate_payroll(_month date)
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
   -- Seniors: team incentive on the juniors' direct money vs the whole team target; their own work is paid at the BDE rate below.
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
END $function$;

CREATE OR REPLACE FUNCTION public.crm_team_attendance(_month date DEFAULT NULL)
RETURNS TABLE(user_id uuid, day date, status text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH m AS (SELECT date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date AS m0),
  people AS (
    SELECT mm.user_id FROM public.crm_memberships mm
    WHERE auth.uid() IS NOT NULL AND mm.active AND mm.role IN ('SSM','SM','ASM','BDM','BDE','JBDE')
      AND (public.has_role(auth.uid(), 'admin') OR public.hr_staff() OR mm.user_id = auth.uid() OR mm.user_id = ANY(public.crm_downline(auth.uid())))),
  days AS (SELECT g.d::date AS day FROM m, generate_series(m.m0, least((m.m0 + interval '1 month')::date - 1, (now() AT TIME ZONE 'Asia/Kolkata')::date), interval '1 day') g(d))
  SELECT p.user_id, d.day, public.crm_collection_day_status(p.user_id, d.day) FROM people p CROSS JOIN days d
$$;