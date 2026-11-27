ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS website_lead_at timestamptz;
COMMENT ON COLUMN public.crm_leads.website_lead_at IS 'Set when an unassigned lead was not claimed within 7 days; it then belongs to Admin as a Website lead';

CREATE OR REPLACE FUNCTION public.crm_auto_share_eligible(_source text, _source_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
 SELECT _source = 'enquiry' AND EXISTS (SELECT 1 FROM public.contact_submissions c WHERE c.id = _source_id AND c.enquiry_kind = 'service')
$fn$;

-- Which team (other than Sales) a website form belongs to; NULL = normal CRM lead flow.
CREATE OR REPLACE FUNCTION public.form_team_route(_table text, r jsonb)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$
 SELECT CASE
  WHEN _table = 'contact_submissions' AND r->>'enquiry_kind' = 'volunteer' THEN 'hr'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'volunteer' THEN 'hr'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'partner' THEN 'marketing'
  WHEN _table = 'foundation_submissions' AND r->>'kind' = 'contact' THEN 'support'
  ELSE NULL END
$fn$;

CREATE OR REPLACE FUNCTION public.form_route_to_team(_team text, _table text, r jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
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
END $fn$;

CREATE OR REPLACE FUNCTION public.crm_intake_submission()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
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
END $fn$;

CREATE OR REPLACE FUNCTION public.notify_new_ticket()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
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
END $fn$;

-- 7-day claim window: after it, unclaimed leads (no pending claim) become Admin's Website leads.
CREATE OR REPLACE FUNCTION public.crm_expire_unclaimed_leads()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE n integer;
BEGIN
 UPDATE public.crm_leads l SET website_lead_at = now()
  WHERE l.owner_id IS NULL AND l.website_lead_at IS NULL AND NOT l.support_intake_pending
    AND l.created_at < now() - interval '7 days'
    AND NOT EXISTS (SELECT 1 FROM public.crm_lead_claims c WHERE c.lead_id = l.id AND c.status = 'pending');
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION public.crm_expire_unclaimed_leads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_expire_unclaimed_leads() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.crm_unassigned_leads_for_claim()
 RETURNS TABLE(id uuid, title text, source text, created_at timestamp with time zone)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
 IF public.crm_role() IS NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Not allowed'; END IF;
 RETURN QUERY SELECT l.id,l.title,l.source,l.created_at FROM public.crm_leads l
  WHERE l.owner_id IS NULL AND NOT l.support_intake_pending AND l.website_lead_at IS NULL AND l.created_at >= now() - interval '7 days'
  ORDER BY l.created_at DESC LIMIT 500;
END $fn$;

CREATE OR REPLACE FUNCTION public.crm_claim_lead(_lead uuid, _note text, _proof text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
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
END $fn$;