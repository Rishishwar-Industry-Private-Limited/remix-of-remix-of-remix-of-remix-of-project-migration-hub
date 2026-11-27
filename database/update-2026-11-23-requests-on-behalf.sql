-- 23 Nov 2026: BDM, ASM, SM and SSM can raise a request on behalf of someone in their own down-line.
-- The request belongs to the junior (their leave balance, their notifications); who raised it is kept in
-- details.raised_by and in the request log. When the raiser is the junior's own manager, the manager step
-- goes to the raiser's manager instead, so nobody approves a request they raised themselves.
-- Resignations and complaints stay personal. Rules mirrored in tested src/lib/requests.ts. Safe to run more than once.
BEGIN;
CREATE OR REPLACE FUNCTION public.request_on_behalf_people()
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
$function$;
REVOKE ALL ON FUNCTION public.request_on_behalf_people() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_on_behalf_people() TO authenticated;

CREATE OR REPLACE FUNCTION public.request_submit_for(_applicant uuid, _type text, _title text, _description text DEFAULT ''::text, _details jsonb DEFAULT '{}'::jsonb, _from date DEFAULT NULL::date, _to date DEFAULT NULL::date, _amount numeric DEFAULT NULL::numeric, _priority text DEFAULT 'normal'::text)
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
$function$;
REVOKE ALL ON FUNCTION public.request_submit_for(uuid, text, text, text, jsonb, date, date, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_submit_for(uuid, text, text, text, jsonb, date, date, numeric, text) TO authenticated;
COMMIT;
