-- PART 4 of 4 (Changes made after parts 1-3 were exported). Run after part-3. Safe to run again; keeps all existing data.
BEGIN;
SET LOCAL client_min_messages = warning;
-- ---- 2026-11-22 Volunteer opportunities (Admin adds them; active volunteers read open ones; AI matching runs in the app)
CREATE TABLE IF NOT EXISTS public.volunteer_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1500),
  skills text[] NOT NULL DEFAULT '{}',
  place text NOT NULL DEFAULT '' CHECK (char_length(place) <= 160),
  mode text NOT NULL DEFAULT 'in_person' CHECK (mode IN ('in_person','online','either')),
  starts_on date,
  ends_on date,
  days text[] NOT NULL DEFAULT '{}' CHECK (days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']::text[]),
  time_slot text NOT NULL DEFAULT '' CHECK (char_length(time_slot) <= 80),
  slots integer CHECK (slots IS NULL OR slots > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT volunteer_opportunities_date_order CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS volunteer_opportunities_open_idx ON public.volunteer_opportunities (status, starts_on);

CREATE OR REPLACE FUNCTION public.volunteer_is_active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.user_id = auth.uid() AND v.status = 'active');
$$;
REVOKE ALL ON FUNCTION public.volunteer_is_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.volunteer_is_active() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.volunteer_opportunities_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS volunteer_opportunities_touch ON public.volunteer_opportunities;
CREATE TRIGGER volunteer_opportunities_touch BEFORE UPDATE ON public.volunteer_opportunities FOR EACH ROW EXECUTE FUNCTION public.volunteer_opportunities_touch();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_opportunities TO authenticated;
GRANT ALL ON public.volunteer_opportunities TO service_role;
ALTER TABLE public.volunteer_opportunities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin and active volunteers read opportunities" ON public.volunteer_opportunities;
CREATE POLICY "Admin and active volunteers read opportunities" ON public.volunteer_opportunities FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR (status = 'open' AND public.volunteer_is_active()));
DROP POLICY IF EXISTS "Admin adds opportunities" ON public.volunteer_opportunities;
CREATE POLICY "Admin adds opportunities" ON public.volunteer_opportunities FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY IF EXISTS "Admin edits opportunities" ON public.volunteer_opportunities;
CREATE POLICY "Admin edits opportunities" ON public.volunteer_opportunities FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY IF EXISTS "Admin deletes opportunities" ON public.volunteer_opportunities;
CREATE POLICY "Admin deletes opportunities" ON public.volunteer_opportunities FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
COMMIT;
-- ===== update-2026-11-23-payments-won-lost.sql =====
-- 23 Nov 2026: a lead is Won only after its payment is verified; a rejected payment moves it to Lost;
-- leads without a payment / transaction ID stay open ("Payment pending"). Safe to run more than once. No rows are deleted.
-- Mirrors src/lib/crm/lead-payment.ts (tested).
BEGIN;

CREATE OR REPLACE FUNCTION public.crm_lead_payment_state(_lead uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.crm_lead_payment_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_lead_payment_state(uuid) TO authenticated, service_role;

-- Block Won without a verified payment (every screen and RPC goes through this).
CREATE OR REPLACE FUNCTION public.crm_lead_won_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.stage = 'won' AND OLD.stage IS DISTINCT FROM 'won' AND public.crm_lead_payment_state(NEW.id) <> 'verified' THEN
    RAISE EXCEPTION 'A lead can be Won only after its payment is verified' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_lead_won_guard ON public.crm_leads;
CREATE TRIGGER crm_lead_won_guard BEFORE UPDATE OF stage ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_lead_won_guard();

-- A rejected payment (and nothing else verified or waiting) moves the lead to Lost.
CREATE OR REPLACE FUNCTION public.crm_lead_mark_lost_if_rejected(_lead uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.crm_lead_payment_state(_lead) = 'rejected' THEN
    UPDATE public.crm_leads SET stage = 'lost', updated_at = now() WHERE id = _lead AND stage <> 'lost';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_lead_mark_lost_if_rejected(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_lead_mark_lost_if_rejected(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_collection_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' AND NEW.lead_id IS NOT NULL THEN PERFORM public.crm_lead_mark_lost_if_rejected(NEW.lead_id); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_collection_rejected_lost ON public.crm_collections;
CREATE TRIGGER crm_collection_rejected_lost AFTER UPDATE OF status ON public.crm_collections FOR EACH ROW EXECUTE FUNCTION public.crm_collection_rejected_lost();

CREATE OR REPLACE FUNCTION public.programme_payment_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l uuid;
BEGIN
  IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' AND NEW.application_id IS NOT NULL THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source <> 'education' AND source_id = NEW.application_id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS programme_payment_rejected_lost ON public.programme_payments;
CREATE TRIGGER programme_payment_rejected_lost AFTER UPDATE OF status ON public.programme_payments FOR EACH ROW EXECUTE FUNCTION public.programme_payment_rejected_lost();

CREATE OR REPLACE FUNCTION public.education_payment_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l uuid;
BEGIN
  IF NEW.payment_status = 'failed' AND OLD.payment_status IS DISTINCT FROM 'failed' THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source = 'education' AND source_id = NEW.id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS education_payment_rejected_lost ON public.education_support_registrations;
CREATE TRIGGER education_payment_rejected_lost AFTER UPDATE OF payment_status ON public.education_support_registrations FOR EACH ROW EXECUTE FUNCTION public.education_payment_rejected_lost();

-- Existing leads: Won without a verified payment go back to Proposal ("Payment pending"); each change is logged.
-- Existing leads whose only payment was rejected move to Lost. Nothing is deleted.
INSERT INTO public.audit_logs (action, entity, entity_id)
  SELECT 'crm_lead_won_reopened_no_verified_payment', 'crm_leads', l.id FROM public.crm_leads l WHERE l.stage = 'won' AND public.crm_lead_payment_state(l.id) <> 'verified';
UPDATE public.crm_leads l SET stage = 'proposal', updated_at = now() WHERE l.stage = 'won' AND public.crm_lead_payment_state(l.id) <> 'verified';
UPDATE public.crm_leads l SET stage = 'lost', updated_at = now() WHERE l.stage NOT IN ('won','lost') AND public.crm_lead_payment_state(l.id) = 'rejected';

COMMIT;

-- ===== update-2026-11-23-zoho-payments.sql =====
-- 23 Nov 2026: Zoho Checkout / Billing payment notifications. The webhook stores each payment;
-- paid forms then fill the transaction ID and bank reference (UTR) from it instead of the payer typing them.
-- Server-only table (no browser access). Safe to run more than once.
BEGIN;
CREATE TABLE IF NOT EXISTS public.zoho_payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id text NOT NULL UNIQUE,
  reference text NOT NULL DEFAULT '',
  utr text NOT NULL DEFAULT '',
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  payer_name text NOT NULL DEFAULT '',
  paid_at text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claimed_for text
);
CREATE INDEX IF NOT EXISTS zoho_payment_events_email_idx ON public.zoho_payment_events (email, received_at DESC) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS zoho_payment_events_phone_idx ON public.zoho_payment_events (phone, received_at DESC) WHERE claimed_at IS NULL;
ALTER TABLE public.zoho_payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zoho_payment_events FROM anon, authenticated;
GRANT ALL ON public.zoho_payment_events TO service_role;
DROP POLICY IF EXISTS "Admins read Zoho payments" ON public.zoho_payment_events;
CREATE POLICY "Admins read Zoho payments" ON public.zoho_payment_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.zoho_payment_events TO authenticated;
COMMIT;

-- ===== update-2026-11-23-staff-whatsapp.sql =====
-- 23 Nov 2026: every employee verifies their WhatsApp number with a code before a dashboard opens;
-- daily work reports are then sent to that number. Server-only writes; each person reads only their own row. Safe to run more than once.
BEGIN;
CREATE TABLE IF NOT EXISTS public.staff_whatsapp_verifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text NOT NULL,
  verified_at timestamptz,
  code_hash text,
  code_expires_at timestamptz,
  tries integer NOT NULL DEFAULT 0,
  sends_today integer NOT NULL DEFAULT 0,
  sends_day date,
  last_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_whatsapp_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_whatsapp_verifications FROM anon, authenticated;
GRANT ALL ON public.staff_whatsapp_verifications TO service_role;
GRANT SELECT (user_id, phone, verified_at) ON public.staff_whatsapp_verifications TO authenticated;
DROP POLICY IF EXISTS "Own WhatsApp check or Admin/HR" ON public.staff_whatsapp_verifications;
CREATE POLICY "Own WhatsApp check or Admin/HR" ON public.staff_whatsapp_verifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
COMMIT;

-- ===== update-2026-11-23-work-time-reports.sql =====
-- Additive / idempotent. Apply through the owner's database deployment workflow.
BEGIN;
CREATE TABLE IF NOT EXISTS public.dashboard_time_log (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  open_seconds integer NOT NULL DEFAULT 0 CHECK (open_seconds >= 0),
  active_seconds integer NOT NULL DEFAULT 0 CHECK (active_seconds >= 0 AND active_seconds <= open_seconds),
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  dashboards text[] NOT NULL DEFAULT '{}',
  UNIQUE(user_id, day)
);
-- Capture the evening subtotal as pings arrive: rebuilding evening after 19:00
-- must not substitute the whole-day total. Boundary-crossing pings apportion
-- activity over their (max 120-second) window; these are approximate work metrics.
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS evening_open_seconds integer NOT NULL DEFAULT 0;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS evening_active_seconds integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS public.daily_work_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  edition text NOT NULL CHECK (edition IN ('evening','night')),
  summary jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, day, edition)
);
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS whatsapp_sent_at timestamptz;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS whatsapp_error text;
GRANT SELECT ON public.dashboard_time_log, public.daily_work_reports TO authenticated;
GRANT ALL ON public.dashboard_time_log, public.daily_work_reports TO service_role;
REVOKE ALL ON public.dashboard_time_log, public.daily_work_reports FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.dashboard_time_log, public.daily_work_reports FROM authenticated;

CREATE OR REPLACE FUNCTION public.work_reports_can_read_all()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN RETURN true; END IF;
  IF to_regprocedure('public.c_department_access(text)') IS NOT NULL THEN
    RETURN public.c_department_access('hr');
  END IF;
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.work_reports_can_read_all() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_reports_can_read_all() TO authenticated, service_role;
ALTER TABLE public.dashboard_time_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_work_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS work_time_read ON public.dashboard_time_log;
CREATE POLICY work_time_read ON public.dashboard_time_log FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.work_reports_can_read_all());
DROP POLICY IF EXISTS work_reports_read ON public.daily_work_reports;
CREATE POLICY work_reports_read ON public.daily_work_reports FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.work_reports_can_read_all());

CREATE OR REPLACE FUNCTION public.dashboard_time_ping(_dashboard text, _open_seconds integer, _active_seconds integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.dashboard_time_ping(text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_time_ping(text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.daily_work_reports_build(_edition text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.daily_work_reports_build(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_work_reports_build(text) TO service_role;
COMMIT;

-- Optional pg_cron + pg_net schedules (UTC). Match the existing cron.schedule
-- pattern; provision the job URL and secret in Vault first, never in browser code.
-- SELECT cron.schedule('daily-work-reports-evening','30 13 * * *', $job$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='daily_work_reports_url'),
--     headers := jsonb_build_object('Content-Type','application/json','Authorization',
--       'Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lovable_cron_secret')),
--     body := '{"edition":"evening"}'::jsonb);
-- $job$);
-- SELECT cron.schedule('daily-work-reports-night','29 18 * * *', $job$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='daily_work_reports_url'),
--     headers := jsonb_build_object('Content-Type','application/json','Authorization',
--       'Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lovable_cron_secret')),
--     body := '{"edition":"night"}'::jsonb);
-- $job$);
-- Night at 23:59 is necessarily a snapshot: the final minute cannot be reported
-- before it happens. Re-run before midnight for a later snapshot if required.
-- A true post-midnight finalisation needs a date-parameterised builder/job.
-- Done.

-- ===== update-2026-11-23-requests-on-behalf.sql =====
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

-- 24 Nov 2026: new paid-programme form leads with no referral owner are shared turn by turn among active BDEs
-- (owner chose BDE only). Contact/service enquiries and Mentor/Investor/Startup/Business registrations still go to
-- Support first. Admin can switch it off in Global settings → CRM; then leads wait in Claim unassigned leads as before.
-- Rules mirrored in tested src/lib/crm/auto-share.ts. Safe to run more than once; no data is changed or deleted.
BEGIN;
INSERT INTO public.global_settings(key, category, label, description, value, is_public)
VALUES ('crm_auto_lead_sharing', 'CRM', 'Share new form leads automatically',
  'New Scholarship, Funding Programme, Prototype Funding, Young Innovators and Foundation leads without a referral code go to active BDEs one by one. Off: they wait in Claim unassigned leads.',
  'true'::jsonb, false)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.crm_auto_share_eligible(_source text, _source_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT _source IN ('education','foundation','young_innovators','programme')
  OR (_source = 'registration' AND EXISTS (SELECT 1 FROM public.registration_applications r WHERE r.id = _source_id AND r.category::text IN ('funding','prototype')))
$function$;
REVOKE ALL ON FUNCTION public.crm_auto_share_eligible(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_eligible(text, uuid) TO service_role;

-- BEFORE INSERT: pick the owner so the usual "New lead assigned" alert, welcome messages and payment rules see it.
CREATE OR REPLACE FUNCTION public.crm_auto_share_pick()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

-- AFTER INSERT: log the turn (the rotation reads these rows) and give the customer record the same owner.
CREATE OR REPLACE FUNCTION public.crm_auto_share_log()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.owner_id IS NULL OR coalesce(current_setting('riloyd.auto_shared_lead', true), '') <> NEW.id::text THEN RETURN NEW; END IF;
 INSERT INTO public.crm_lead_assignments(lead_id, from_owner, to_owner, changed_by, reason)
 VALUES (NEW.id, NULL, NEW.owner_id, NULL, 'Auto lead sharing: new ' || coalesce(NEW.source, 'form') || ' lead');
 UPDATE public.crm_customers SET owner_id = NEW.owner_id WHERE id = NEW.customer_id AND owner_id IS NULL;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.crm_auto_share_pick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_auto_share_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_pick() TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_log() TO service_role;

DROP TRIGGER IF EXISTS crm_leads_auto_share ON public.crm_leads;
CREATE TRIGGER crm_leads_auto_share BEFORE INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_auto_share_pick();
DROP TRIGGER IF EXISTS crm_leads_auto_share_log ON public.crm_leads;
CREATE TRIGGER crm_leads_auto_share_log AFTER INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_auto_share_log();
COMMIT;

-- ===== update-2026-11-24-web-push.sql =====
-- Phone/laptop notifications (Web Push) for bell items. Only adds; never removes data.
BEGIN;

-- Each bell notification is pushed once; pushed_at marks it done.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
UPDATE public.notifications SET pushed_at = now() WHERE pushed_at IS NULL AND created_at < now() - interval '30 minutes';
CREATE INDEX IF NOT EXISTS notifications_push_pending_idx ON public.notifications (created_at) WHERE pushed_at IS NULL;

-- Devices that switched notifications on (one row per browser subscription).
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  level text NOT NULL DEFAULT 'all' CHECK (level IN ('all', 'urgent')),
  user_agent text NOT NULL DEFAULT '',
  last_success_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions (user_id);
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT SELECT, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_own_read ON public.push_subscriptions;
CREATE POLICY push_own_read ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS push_own_delete ON public.push_subscriptions;
CREATE POLICY push_own_delete ON public.push_subscriptions FOR DELETE TO authenticated USING (user_id = auth.uid());

-- The site's VAPID key pair (private part encrypted by the server). Service role only.
CREATE TABLE IF NOT EXISTS public.web_push_keys (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_key text NOT NULL,
  private_cipher text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.web_push_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.web_push_keys TO service_role;
ALTER TABLE public.web_push_keys ENABLE ROW LEVEL SECURITY;

-- Save this device for the signed-in person. A shared device moves to whoever signs in and switches it on.
CREATE OR REPLACE FUNCTION public.push_subscribe(_endpoint text, _p256dh text, _auth text, _level text DEFAULT 'all', _user_agent text DEFAULT '')
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.push_unsubscribe(_endpoint text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  DELETE FROM public.push_subscriptions WHERE endpoint = _endpoint AND user_id = auth.uid();
$function$;

REVOKE ALL ON FUNCTION public.push_subscribe(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_subscribe(text, text, text, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.push_unsubscribe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_unsubscribe(text) TO authenticated, service_role;
COMMIT;

-- Schedule: /api/public/jobs/push-notify every minute (Lovable scheduler or Vercel Cron with the cron secret).
-- Optional pg_cron + pg_net version; provision the URL and secret in Vault first, never in browser code.
-- SELECT cron.schedule('push-notify','* * * * *', $job$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='push_notify_url'),
--     headers := jsonb_build_object('Content-Type','application/json','Authorization',
--       'Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lovable_cron_secret')),
--     body := '{}'::jsonb);
-- $job$);

-- ===== update-2026-11-24-lead-ai-summary.sql =====
-- AI summary + priority for CRM leads (made automatically for new leads by /api/public/jobs/lead-summary).
-- Only adds; never removes data.
BEGIN;
CREATE TABLE IF NOT EXISTS public.crm_lead_ai_summaries (
  lead_id uuid PRIMARY KEY REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'failed')),
  summary text NOT NULL DEFAULT '',
  priority text CHECK (priority IN ('high', 'normal', 'low')),
  reason text NOT NULL DEFAULT '',
  next_step text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  error text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.crm_lead_ai_summaries FROM anon, authenticated;
GRANT SELECT ON public.crm_lead_ai_summaries TO authenticated;
GRANT ALL ON public.crm_lead_ai_summaries TO service_role;
ALTER TABLE public.crm_lead_ai_summaries ENABLE ROW LEVEL SECURITY;
-- Readable exactly when the lead itself is readable (the subquery runs under crm_leads' own access rules).
DROP POLICY IF EXISTS lead_ai_summary_read ON public.crm_lead_ai_summaries;
CREATE POLICY lead_ai_summary_read ON public.crm_lead_ai_summaries FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.crm_leads l WHERE l.id = crm_lead_ai_summaries.lead_id));
COMMIT;

-- Schedule: /api/public/jobs/lead-summary every 2 minutes (Lovable scheduler or Vercel Cron with the cron secret).
-- SELECT cron.schedule('lead-summary','*/2 * * * *', $job$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lead_summary_url'),
--     headers := jsonb_build_object('Content-Type','application/json','Authorization',
--       'Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lovable_cron_secret')),
--     body := '{}'::jsonb);
-- $job$);


-- ===== update-2026-11-24-support-chat.sql =====
-- Two-way Support chat from every dashboard. Only adds; never removes data.
-- Anyone signed in can chat with Support; Support staff (and Admin) see every chat, the person's live status
-- (typing / in chat / online / away / offline + last seen) and read ticks. All writes go through the functions below.
BEGIN;
SET LOCAL client_min_messages = warning;

CREATE TABLE IF NOT EXISTS public.support_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  customer_email text NOT NULL DEFAULT '',
  started_from text NOT NULL DEFAULT '' CHECK (char_length(started_from) <= 40),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','open','resolved')),
  assigned_to uuid,
  assigned_name text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_message_preview text NOT NULL DEFAULT '',
  last_sender text NOT NULL DEFAULT 'customer' CHECK (last_sender IN ('customer','staff','system')),
  customer_seen_at timestamptz,
  customer_typing_until timestamptz,
  customer_viewing boolean NOT NULL DEFAULT false,
  customer_read_at timestamptz,
  staff_seen_at timestamptz,
  staff_typing_until timestamptz,
  staff_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
-- One chat that is not resolved per person.
CREATE UNIQUE INDEX IF NOT EXISTS support_chats_one_active_idx ON public.support_chats (customer_id) WHERE status <> 'resolved';
CREATE INDEX IF NOT EXISTS support_chats_list_idx ON public.support_chats (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS support_chats_customer_idx ON public.support_chats (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES public.support_chats(id) ON DELETE CASCADE,
  sender_id uuid,
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer','staff','system')),
  sender_name text NOT NULL DEFAULT '',
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_chat_messages_chat_idx ON public.support_chat_messages (chat_id, created_at);
CREATE INDEX IF NOT EXISTS support_chat_messages_sender_idx ON public.support_chat_messages (sender_id, created_at DESC);

-- Read-only to signed-in people (own chats, or every chat for Support/Admin); writes only through the functions.
REVOKE ALL ON public.support_chats, public.support_chat_messages FROM PUBLIC, anon;
GRANT SELECT ON public.support_chats, public.support_chat_messages TO authenticated;
GRANT ALL ON public.support_chats, public.support_chat_messages TO service_role;
ALTER TABLE public.support_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_chat_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS support_chats_read ON public.support_chats;
CREATE POLICY support_chats_read ON public.support_chats FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.c_department_access('support'));
DROP POLICY IF EXISTS support_chat_messages_read ON public.support_chat_messages;
CREATE POLICY support_chat_messages_read ON public.support_chat_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.support_chats c WHERE c.id = chat_id AND (c.customer_id = auth.uid() OR public.c_department_access('support'))));

-- Live updates (the app also refreshes every few seconds, so chat still works if this is not available).
DO $rt$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_chats') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chats; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_chat_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chat_messages; END IF;
  END IF;
EXCEPTION WHEN others THEN RAISE WARNING 'Live chat updates not switched on: %', SQLERRM;
END $rt$;

-- Display name for a chat participant (employee/volunteer/profile name, else sign-up name, else email name).
CREATE OR REPLACE FUNCTION public.support_chat_name(_uid uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n text;
BEGIN
  BEGIN n := nullif(public.person_name(_uid), 'Employee'); EXCEPTION WHEN others THEN n := NULL; END;
  IF n IS NULL THEN
    SELECT coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), nullif(split_part(u.email, '@', 1), ''))
      INTO n FROM auth.users u WHERE u.id = _uid;
  END IF;
  RETURN left(coalesce(n, 'Customer'), 120);
END $function$;
REVOKE ALL ON FUNCTION public.support_chat_name(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_chat_name(uuid) TO service_role;

-- Bell (and phone) alert helper; never blocks a message if alerts fail.
CREATE OR REPLACE FUNCTION public.support_chat_alert(_users uuid[], _title text, _body text, _link text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT DISTINCT u, 'action', left(_title, 120), left(_body, 200), _link FROM unnest(_users) u WHERE u IS NOT NULL;
EXCEPTION WHEN others THEN RAISE WARNING 'Chat alert skipped: %', SQLERRM;
END $function$;
REVOKE ALL ON FUNCTION public.support_chat_alert(uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_chat_alert(uuid[], text, text, text) TO service_role;

-- Send a message. The chat's own person writes as "customer"; anyone else must be Support/Admin and writes as "staff"
-- (an unassigned chat is taken by the first Support person who replies). Without a chat id a new chat starts
-- (or the person's open chat continues).
CREATE OR REPLACE FUNCTION public.support_chat_send(_chat uuid, _body text, _from text DEFAULT '')
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

-- Heartbeat: "I am here" (every ~15 s while a dashboard is open), typing, and whether the chat window is open (marks messages seen).
CREATE OR REPLACE FUNCTION public.support_chat_ping(_chat uuid, _typing boolean DEFAULT false, _viewing boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

-- Support: take a chat, hand it to another active Support person, resolve or reopen. The person may also end their own chat.
CREATE OR REPLACE FUNCTION public.support_chat_update(_chat uuid, _action text, _to uuid DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

REVOKE ALL ON FUNCTION public.support_chat_send(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_send(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_chat_ping(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_ping(uuid, boolean, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_chat_update(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_update(uuid, text, uuid) TO authenticated, service_role;
COMMIT;

-- ===== update-2026-11-24-social-media.sql =====
-- Social media management: automatic publishing, live social inbox and engagement numbers.
-- Only adds; never removes data. Publishing state, live inbox items and numbers are written only by the server (service role).
BEGIN;

-- Posts: switch for automatic publishing + per-platform result written by /api/public/jobs/social-publish.
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS auto_publish boolean NOT NULL DEFAULT false; -- older posts stay manual
ALTER TABLE public.mkt_posts ALTER COLUMN auto_publish SET DEFAULT true;                             -- new posts publish themselves
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_state jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_error text NOT NULL DEFAULT '';
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_claimed_at timestamptz;

CREATE OR REPLACE FUNCTION public.mkt_posts_publish_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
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
END $fn$;
DROP TRIGGER IF EXISTS mkt_posts_publish_guard ON public.mkt_posts;
CREATE TRIGGER mkt_posts_publish_guard BEFORE INSERT OR UPDATE ON public.mkt_posts FOR EACH ROW EXECUTE FUNCTION public.mkt_posts_publish_guard();

-- Server only: marks a post published after every platform went out automatically (logged + author told).
CREATE OR REPLACE FUNCTION public.mkt_post_auto_published(_post uuid, _links jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE p public.mkt_posts;
BEGIN
  SELECT * INTO p FROM public.mkt_posts WHERE id = _post FOR UPDATE;
  IF NOT FOUND OR p.status <> 'approved' THEN RETURN; END IF;
  UPDATE public.mkt_posts SET status = 'published', published_at = now(), published_by = NULL,
    publish_links = coalesce(publish_links, '{}'::jsonb) || coalesce(_links, '{}'::jsonb) WHERE id = _post;
  INSERT INTO public.mkt_post_audit_logs(post_id, actor_id, action, from_status, to_status, note)
  VALUES (_post, NULL, 'auto_published', 'approved', 'published', 'Published automatically at the go-live time');
  INSERT INTO public.notifications(user_id, kind, title, body, link) VALUES (p.author_id, 'action', 'Post published: ' || p.code, left(p.title, 200), '/marketing#m-posts');
END $fn$;
REVOKE ALL ON FUNCTION public.mkt_post_auto_published(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_post_auto_published(uuid, jsonb) TO service_role;

-- Inbox: live items (from Meta webhooks / LinkedIn reads) carry the platform's id so they are saved once and can be answered.
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS external_parent text NOT NULL DEFAULT '';
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS reply_sent_at timestamptz;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS reply_error text NOT NULL DEFAULT '';
DO $x$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mkt_inbox_source_check' AND conrelid = 'public.mkt_inbox'::regclass) THEN
    ALTER TABLE public.mkt_inbox ADD CONSTRAINT mkt_inbox_source_check CHECK (source IN ('manual', 'live')) NOT VALID;
  END IF;
EXCEPTION WHEN others THEN RAISE WARNING 'Skipped mkt_inbox_source_check: %', SQLERRM; END $x$;
CREATE UNIQUE INDEX IF NOT EXISTS mkt_inbox_external_uniq ON public.mkt_inbox(platform, external_id) WHERE external_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.mkt_inbox_live_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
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
END $fn$;
DROP TRIGGER IF EXISTS mkt_inbox_live_guard ON public.mkt_inbox;
CREATE TRIGGER mkt_inbox_live_guard BEFORE INSERT OR UPDATE ON public.mkt_inbox FOR EACH ROW EXECUTE FUNCTION public.mkt_inbox_live_guard();

-- New live comment/message: tell the Marketing staff (bell + phone notification).
CREATE OR REPLACE FUNCTION public.mkt_inbox_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.source = 'live' THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT s.user_id, 'action', 'New ' || CASE NEW.kind WHEN 'message' THEN 'message' WHEN 'mention' THEN 'mention' ELSE 'comment' END || ' on ' || initcap(NEW.platform),
      left(coalesce(nullif(NEW.from_name, ''), 'Someone') || ': ' || NEW.message, 200), '/marketing#m-inbox'
    FROM public.department_staff s WHERE s.department = 'marketing' AND s.active AND s.user_id IS NOT NULL;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'Inbox alert skipped: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS mkt_inbox_notify ON public.mkt_inbox;
CREATE TRIGGER mkt_inbox_notify AFTER INSERT ON public.mkt_inbox FOR EACH ROW EXECUTE FUNCTION public.mkt_inbox_notify();

-- Engagement numbers per published post and platform (refreshed by /api/public/jobs/social-metrics).
CREATE TABLE IF NOT EXISTS public.mkt_post_metrics (
  post_id uuid NOT NULL REFERENCES public.mkt_posts(id) ON DELETE CASCADE,
  platform text NOT NULL,
  external_id text NOT NULL DEFAULT '',
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  shares integer NOT NULL DEFAULT 0,
  saves integer NOT NULL DEFAULT 0,
  reach integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  video_views integer NOT NULL DEFAULT 0,
  error text NOT NULL DEFAULT '',
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, platform)
);
REVOKE ALL ON public.mkt_post_metrics FROM anon, authenticated;
GRANT SELECT ON public.mkt_post_metrics TO authenticated;
GRANT ALL ON public.mkt_post_metrics TO service_role;
ALTER TABLE public.mkt_post_metrics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Marketing team reads post numbers" ON public.mkt_post_metrics;
CREATE POLICY "Marketing team reads post numbers" ON public.mkt_post_metrics FOR SELECT TO authenticated USING (public.mkt_is_team());

-- Followers per platform per day (for the growth chart).
CREATE TABLE IF NOT EXISTS public.mkt_account_metrics (
  platform text NOT NULL,
  day date NOT NULL,
  followers integer NOT NULL DEFAULT 0,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, day)
);
REVOKE ALL ON public.mkt_account_metrics FROM anon, authenticated;
GRANT SELECT ON public.mkt_account_metrics TO authenticated;
GRANT ALL ON public.mkt_account_metrics TO service_role;
ALTER TABLE public.mkt_account_metrics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Marketing team reads follower numbers" ON public.mkt_account_metrics;
CREATE POLICY "Marketing team reads follower numbers" ON public.mkt_account_metrics FOR SELECT TO authenticated USING (public.mkt_is_team());

COMMIT;

-- Schedules (Lovable scheduler or Vercel Cron, Bearer cron secret):
--   /api/public/jobs/social-publish  every 5 minutes  (*/5 * * * *)
--   /api/public/jobs/social-metrics  every 30 minutes (*/30 * * * *)
-- Meta webhook (Page: feed + messages, Instagram: comments + mentions + messages): <your site>/api/public/social/meta-webhook

-- ===== update-2026-11-24-my-contacts.sql =====
-- Sales "My contacts": each person's own contact book with their own categories, plus categories on their lead contacts.
-- Private to the person who made them (owner = the signed-in user). Only adds; never removes data.
BEGIN;

CREATE TABLE IF NOT EXISTS public.crm_contact_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
  color text NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'green', 'orange', 'red', 'purple', 'grey')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_contact_categories_owner_name ON public.crm_contact_categories(owner_id, lower(btrim(name)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_contact_categories TO authenticated;
GRANT ALL ON public.crm_contact_categories TO service_role;
ALTER TABLE public.crm_contact_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own contact categories" ON public.crm_contact_categories;
CREATE POLICY "Own contact categories" ON public.crm_contact_categories FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.crm_my_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 254),
  company text NOT NULL DEFAULT '' CHECK (length(company) <= 150),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 80),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  category_id uuid REFERENCES public.crm_contact_categories(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_my_contacts_owner ON public.crm_my_contacts(owner_id, full_name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_my_contacts TO authenticated;
GRANT ALL ON public.crm_my_contacts TO service_role;
ALTER TABLE public.crm_my_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own contacts" ON public.crm_my_contacts;
CREATE POLICY "Own contacts" ON public.crm_my_contacts FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- Category the person gave to a contact that came from a lead (the lead's customer record itself is not changed).
CREATE TABLE IF NOT EXISTS public.crm_lead_contact_tags (
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  customer_id uuid NOT NULL REFERENCES public.crm_customers(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.crm_contact_categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, customer_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_contact_tags TO authenticated;
GRANT ALL ON public.crm_lead_contact_tags TO service_role;
ALTER TABLE public.crm_lead_contact_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own lead contact tags" ON public.crm_lead_contact_tags;
-- Only for customers the person can already see under the CRM's own rules.
CREATE POLICY "Own lead contact tags" ON public.crm_lead_contact_tags FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.crm_customers c WHERE c.id = customer_id));

-- A category from someone else can never be attached to my contact (and vice versa).
CREATE OR REPLACE FUNCTION public.crm_contact_category_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_contact_categories k WHERE k.id = NEW.category_id AND k.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'Choose one of your own categories' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'crm_my_contacts' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS crm_my_contacts_category_guard ON public.crm_my_contacts;
CREATE TRIGGER crm_my_contacts_category_guard BEFORE INSERT OR UPDATE ON public.crm_my_contacts FOR EACH ROW EXECUTE FUNCTION public.crm_contact_category_guard();
DROP TRIGGER IF EXISTS crm_lead_contact_tags_category_guard ON public.crm_lead_contact_tags;
CREATE TRIGGER crm_lead_contact_tags_category_guard BEFORE INSERT OR UPDATE ON public.crm_lead_contact_tags FOR EACH ROW EXECUTE FUNCTION public.crm_contact_category_guard();


-- ---- 2026-11-24 Salary-based targets + senior->junior transfers + team attendance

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
-- ---- 2026-11-24 Form routing by team + 7-day claim window (Website leads)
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
-- ---- 2026-11-24 Customize dashboard layouts
CREATE TABLE IF NOT EXISTS public.crm_dashboard_layouts (
  user_id uuid PRIMARY KEY,
  widgets text[] NOT NULL DEFAULT '{}',
  open_on_login boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_dashboard_layouts TO authenticated;
GRANT ALL ON public.crm_dashboard_layouts TO service_role;
ALTER TABLE public.crm_dashboard_layouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_dashboard_layouts_own ON public.crm_dashboard_layouts;
CREATE POLICY crm_dashboard_layouts_own ON public.crm_dashboard_layouts FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND cardinality(widgets) <= 40);
-- ---- 2026-11-24 Keep the new actions closed to signed-out visitors

REVOKE EXECUTE ON FUNCTION public.crm_ensure_month_targets(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_month_target(uuid, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_target_transfer(date, uuid[], numeric[], text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_target_transfer_edit(uuid, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_team_attendance(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.form_route_to_team(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_month_target(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.form_route_to_team(text, text, jsonb) TO service_role;

COMMIT;

-- 25 Nov 2026: Change approvals need only ONE admin (the proposer may approve their own change),
-- and an applied change can be revoked (restores the values from before it). Safe to run again; no data removed.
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


-- Letter Gard: validated additive source (not applied to this remix).
-- Additive Letter Gard setup. No existing app records are changed or deleted.
BEGIN;
CREATE TABLE IF NOT EXISTS public.letter_gard_access (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id), granted_by uuid REFERENCES auth.users(id), active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_access TO authenticated;
GRANT ALL ON public.letter_gard_access TO service_role;
ALTER TABLE public.letter_gard_access ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_counters (year integer PRIMARY KEY, serial bigint NOT NULL DEFAULT 0);
GRANT ALL ON public.letter_gard_counters TO service_role;
ALTER TABLE public.letter_gard_counters ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_letters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), direction text NOT NULL CHECK(direction IN ('incoming','outgoing')),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 250), category text NOT NULL, letter_type text NOT NULL,
 party text NOT NULL, department text NOT NULL DEFAULT '', issue_date date NOT NULL, received_date date,
 external_reference text NOT NULL DEFAULT '', content text NOT NULL CHECK(length(content) BETWEEN 1 AND 100000),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','approved','rejected','revoked')),
 letter_number text UNIQUE, reference_number text UNIQUE, created_by uuid NOT NULL REFERENCES auth.users(id),
 approved_by uuid REFERENCES auth.users(id), approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 note text NOT NULL DEFAULT '', dispatch_mode text NOT NULL DEFAULT '', dispatched_at timestamptz, valid_until date,
 CHECK((letter_number IS NULL AND reference_number IS NULL AND approved_at IS NULL AND approved_by IS NULL AND status IN ('draft','pending','rejected')) OR
 (letter_number IS NOT NULL AND reference_number IS NOT NULL AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND status IN ('approved','revoked')))
);
GRANT SELECT ON public.letter_gard_letters TO authenticated;
GRANT ALL ON public.letter_gard_letters TO service_role;
ALTER TABLE public.letter_gard_letters ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id),
 actor uuid NOT NULL REFERENCES auth.users(id), action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_events TO authenticated;
GRANT ALL ON public.letter_gard_events TO service_role;
ALTER TABLE public.letter_gard_events ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.letter_gard_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin');
$$;
CREATE OR REPLACE FUNCTION public.letter_gard_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department IN ('hr','accounts','finance')) OR EXISTS(SELECT 1 FROM public.letter_gard_access WHERE user_id=auth.uid() AND active));
$$;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS offer_snapshot jsonb;
CREATE OR REPLACE FUNCTION public.letter_gard_hr() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department='hr');
$$;
DROP POLICY IF EXISTS lg_access_read ON public.letter_gard_access;
CREATE POLICY lg_access_read ON public.letter_gard_access FOR SELECT TO authenticated USING(public.letter_gard_admin() OR user_id=auth.uid());
DROP POLICY IF EXISTS lg_letters_read ON public.letter_gard_letters;
CREATE POLICY lg_letters_read ON public.letter_gard_letters FOR SELECT TO authenticated USING(public.letter_gard_allowed());
DROP POLICY IF EXISTS lg_events_read ON public.letter_gard_events;
CREATE POLICY lg_events_read ON public.letter_gard_events FOR SELECT TO authenticated USING(public.letter_gard_allowed());
CREATE OR REPLACE FUNCTION public.letter_gard_workspace() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a boolean:=public.letter_gard_admin(); ok boolean:=public.letter_gard_allowed();
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF NOT ok THEN RETURN jsonb_build_object('allowed',false,'admin',false,'letters','[]'::jsonb,'access','[]'::jsonb); END IF;
 RETURN jsonb_build_object('allowed',true,'admin',a,'hr',public.letter_gard_hr(),'user_id',auth.uid(),'letters',coalesce((SELECT jsonb_agg(t ORDER BY t.created_at DESC) FROM public.letter_gard_letters t),'[]'::jsonb),
 'access',CASE WHEN a THEN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',x.user_id,'full_name',coalesce(u.raw_user_meta_data->>'full_name',u.email),'email',u.email)) FROM public.letter_gard_access x JOIN auth.users u ON u.id=x.user_id WHERE x.active),'[]'::jsonb) ELSE '[]'::jsonb END);
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_save(_id uuid, _data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.letter_gard_letters; y integer; n bigint; suffix text;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
 IF _action='submit' THEN
  IF r.status<>'draft' OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can submit a draft'; END IF;
  UPDATE public.letter_gard_letters SET status='pending' WHERE id=_id;
 ELSIF _action='approve' THEN
  IF NOT public.letter_gard_admin() OR r.status<>'pending' THEN RAISE EXCEPTION 'Only Admin can approve a pending letter'; END IF;
  y:=extract(year FROM now() AT TIME ZONE 'Asia/Kolkata');
  INSERT INTO public.letter_gard_counters(year,serial) VALUES(y,1) ON CONFLICT(year) DO UPDATE SET serial=letter_gard_counters.serial+1 RETURNING serial INTO n;
  suffix:=y::text||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
  UPDATE public.letter_gard_letters SET status='approved',approved_by=auth.uid(),approved_at=now(),letter_number='RILOYD/'||CASE WHEN r.direction='incoming' THEN 'IN' ELSE 'OUT' END||'/'||suffix,reference_number='RILOYD/REF/'||suffix,note=_note WHERE id=_id;
 ELSIF _action IN ('reject','revoke') THEN
  IF NOT public.letter_gard_admin() OR (CASE WHEN _action='reject' THEN r.status<>'pending' ELSE r.status<>'approved' END) THEN RAISE EXCEPTION 'Only Admin can reject pending or revoke approved letters'; END IF;
  IF length(trim(_note))=0 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
  UPDATE public.letter_gard_letters SET status=CASE WHEN _action='reject' THEN 'rejected' ELSE 'revoked' END,note=left(_note,2000) WHERE id=_id;
 ELSIF _action='dispatch' THEN
  IF r.direction<>'outgoing' OR r.status<>'approved' OR length(trim(_note))=0 THEN RAISE EXCEPTION 'Only approved outgoing letters can be dispatched; enter the dispatch mode'; END IF;
  UPDATE public.letter_gard_letters SET dispatch_mode=left(_note,150),dispatched_at=now() WHERE id=_id;
 ELSE RAISE EXCEPTION 'Invalid action'; END IF;
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),_action,left(_note,2000));
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_grant(_email text, _active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid;
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can manage access'; END IF;
 SELECT id INTO uid FROM auth.users WHERE lower(email)=lower(trim(_email));
 IF uid IS NULL THEN RAISE EXCEPTION 'No existing login with this email'; END IF;
 IF _active AND NOT EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.crm_memberships WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND role::text='admin') THEN RAISE EXCEPTION 'Give this login employee/department access first'; END IF;
 INSERT INTO public.letter_gard_access(user_id,granted_by,active) VALUES(uid,auth.uid(),_active) ON CONFLICT(user_id) DO UPDATE SET active=_active,granted_by=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_admin(),public.letter_gard_allowed(),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.letter_gard_grant(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_admin(),public.letter_gard_allowed(),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.letter_gard_grant(text,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.letter_gard_offers() RETURNS SETOF public.letter_gard_letters LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_letters WHERE offer_snapshot IS NOT NULL ORDER BY created_at DESC LIMIT 500;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_search_offers(_query text) RETURNS SETOF public.letter_gard_letters LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q text:=trim(_query);
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 IF length(q) NOT BETWEEN 2 AND 250 THEN RAISE EXCEPTION 'Use 2 to 250 characters'; END IF;
 RETURN QUERY SELECT l.* FROM public.letter_gard_letters l WHERE l.offer_snapshot IS NOT NULL AND
 (strpos(lower(l.party),lower(q))>0 OR strpos(lower(l.title),lower(q))>0 OR strpos(lower(coalesce(l.letter_number,'')),lower(q))>0 OR strpos(lower(coalesce(l.reference_number,'')),lower(q))>0 OR
 to_tsvector('simple',l.party||' '||l.title||' '||l.content) @@ plainto_tsquery('simple',q))
 ORDER BY (strpos(lower(l.party),lower(q))>0) DESC,l.created_at DESC LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_hr(),public.letter_gard_offers(),public.letter_gard_search_offers(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_hr(),public.letter_gard_offers(),public.letter_gard_search_offers(text) TO authenticated,service_role;
CREATE TABLE IF NOT EXISTS public.letter_gard_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('letter_generated','letter_approval','letter_revocation','approval_change','approval_revocation','target_revocation')),
 source_table text NOT NULL, source_id uuid NOT NULL, actor uuid REFERENCES auth.users(id), occurred_at timestamptz NOT NULL DEFAULT now(), details jsonb NOT NULL DEFAULT '{}'
);
GRANT SELECT ON public.letter_gard_activity TO authenticated;
GRANT ALL ON public.letter_gard_activity TO service_role;
ALTER TABLE public.letter_gard_activity ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_activity_read ON public.letter_gard_activity;
CREATE POLICY lg_activity_read ON public.letter_gard_activity FOR SELECT TO authenticated USING(public.letter_gard_admin() OR (public.letter_gard_allowed() AND source_table='letter_gard_letters'));
CREATE INDEX IF NOT EXISTS lg_activity_time_idx ON public.letter_gard_activity(occurred_at,kind);
CREATE OR REPLACE FUNCTION public.letter_gard_track_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_track_activity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.letter_gard_track_activity() TO service_role;
DROP TRIGGER IF EXISTS lg_letter_activity ON public.letter_gard_events;
CREATE TRIGGER lg_letter_activity AFTER INSERT ON public.letter_gard_events FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity();
DO $$ BEGIN
 IF to_regclass('public.critical_changes') IS NOT NULL THEN
  EXECUTE 'DROP TRIGGER IF EXISTS lg_approval_activity ON public.critical_changes';
  EXECUTE 'CREATE TRIGGER lg_approval_activity AFTER UPDATE ON public.critical_changes FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity()';
 END IF;
 IF to_regclass('public.crm_target_transfers') IS NOT NULL THEN
  EXECUTE 'DROP TRIGGER IF EXISTS lg_target_activity ON public.crm_target_transfers';
  EXECUTE 'CREATE TRIGGER lg_target_activity AFTER UPDATE ON public.crm_target_transfers FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity()';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_analytics(_since date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE summary jsonb; timeline jsonb; recent jsonb;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 WITH visible AS (SELECT * FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters'))
 SELECT jsonb_build_object('letter_generated',count(*) FILTER(WHERE kind='letter_generated'),'letter_approval',count(*) FILTER(WHERE kind='letter_approval'),'letter_revocation',count(*) FILTER(WHERE kind='letter_revocation'),'approval_change',count(*) FILTER(WHERE kind='approval_change'),'approval_revocation',count(*) FILTER(WHERE kind='approval_revocation'),'target_revocation',count(*) FILTER(WHERE kind='target_revocation')) INTO summary FROM visible;
 SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') INTO timeline FROM (SELECT (occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS day,kind,count(*) total FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') GROUP BY 1,2) x;
 SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM (SELECT id,kind,source_id,occurred_at,details FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') ORDER BY occurred_at DESC LIMIT 100) x;
 RETURN jsonb_build_object('counts',summary,'timeline',timeline,'recent',recent,'admin',public.letter_gard_admin());
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_analytics(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_analytics(date) TO authenticated,service_role;

CREATE TABLE IF NOT EXISTS public.letter_gard_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id), path text NOT NULL UNIQUE,
 file_name text NOT NULL, file_type text NOT NULL, size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 47185920), kind text NOT NULL CHECK(kind IN ('attachment','generated_pdf')),
 artifact_state text NOT NULL, created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_files TO authenticated;
GRANT ALL ON public.letter_gard_files TO service_role;
ALTER TABLE public.letter_gard_files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_files_read ON public.letter_gard_files;
CREATE POLICY lg_files_read ON public.letter_gard_files FOR SELECT TO authenticated USING(public.letter_gard_allowed());
CREATE OR REPLACE FUNCTION public.letter_gard_attach(_id uuid,_path text,_name text,_type text,_size bigint,_kind text DEFAULT 'attachment') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.letter_gard_letters;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 SELECT * INTO l FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR split_part(_path,'/',1)<>_id::text OR _path LIKE '%..%' OR _path LIKE '%\\%' THEN RAISE EXCEPTION 'Invalid letter file'; END IF;
 IF _kind='attachment' AND l.status NOT IN ('draft','rejected') THEN RAISE EXCEPTION 'Issued letter attachments are locked'; END IF;
 IF _kind NOT IN ('attachment','generated_pdf') OR length(trim(coalesce(_name,'')))=0 THEN RAISE EXCEPTION 'Invalid attachment'; END IF;
 INSERT INTO public.letter_gard_files(letter_id,path,file_name,file_type,size_bytes,kind,artifact_state,created_by) VALUES(_id,_path,left(_name,250),left(_type,100),_size,_kind,l.status,auth.uid());
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'file_attached',left(_name,250));
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_files_for(_id uuid) RETURNS SETOF public.letter_gard_files LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_files WHERE letter_id=_id ORDER BY created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_attach(uuid,text,text,text,bigint,text),public.letter_gard_files_for(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_attach(uuid,text,text,text,bigint,text),public.letter_gard_files_for(uuid) TO authenticated,service_role;
-- Create the PRIVATE letter-gard-files bucket with the storage tool after the existing backend is reconnected.
-- These policies do not create a bucket or change any existing storage rules.
DO $$ BEGIN
 IF to_regclass('storage.objects') IS NOT NULL THEN
  EXECUTE 'DROP POLICY IF EXISTS lg_storage_read ON storage.objects';
  EXECUTE 'CREATE POLICY lg_storage_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id=''letter-gard-files'' AND public.letter_gard_allowed())';
  EXECUTE 'DROP POLICY IF EXISTS lg_storage_upload ON storage.objects';
  EXECUTE 'CREATE POLICY lg_storage_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id=''letter-gard-files'' AND public.letter_gard_allowed() AND EXISTS(SELECT 1 FROM public.letter_gard_letters l WHERE l.id::text=split_part(name,''/'',1)))';
 END IF;
END $$;
-- Existing historic audit records are retained; tracking above starts when this update is applied.
COMMIT;


-- Add letters and dashboard marketing media to the EXISTING private Drive-copy queue.
-- No credentials, no bucket creation, no changes to existing data or access rules.
CREATE OR REPLACE FUNCTION public.queue_new_uploaded_files() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE added integer;
BEGIN
 INSERT INTO public.uploaded_files(bucket,object_path,section,file_name,file_type,size_bytes,uploaded_at)
 SELECT o.bucket_id,o.name,
 CASE o.bucket_id WHEN 'customer-reports' THEN 'Customer reports' WHEN 'request-files' THEN 'Request attachments' WHEN 'hr-resumes' THEN 'HR resumes'
 WHEN 'venture-docs' THEN 'Business funding documents' WHEN 'finance-proofs' THEN 'Finance proofs' WHEN 'crm-docs' THEN 'CRM documents' WHEN 'manpower-files' THEN 'Manpower files'
 WHEN 'marketing-assets' THEN 'Dashboard images and videos' WHEN 'letter-gard-files' THEN 'Letter Gard' WHEN 'registration-documents' THEN 'Registration documents' WHEN 'volunteer-photos' THEN 'Volunteer images' END,
 regexp_replace(o.name,'^.*/',''),coalesce(o.metadata->>'mimetype',''),coalesce(nullif(o.metadata->>'size','')::bigint,0),coalesce(o.updated_at,o.created_at,now())
 FROM storage.objects o WHERE o.bucket_id IN ('customer-reports','request-files','hr-resumes','venture-docs','finance-proofs','crm-docs','manpower-files','marketing-assets','letter-gard-files','registration-documents','volunteer-photos')
 AND o.name NOT LIKE '%.emptyFolderPlaceholder'
 ON CONFLICT(bucket,object_path) DO UPDATE SET uploaded_at=excluded.uploaded_at,size_bytes=excluded.size_bytes,file_type=excluded.file_type,status='waiting',attempts=0,last_error='',drive_file_id=null,drive_link=null,copied_at=null
 WHERE uploaded_files.uploaded_at<excluded.uploaded_at;
 GET DIAGNOSTICS added=ROW_COUNT;
 RETURN added;
END $$;
REVOKE ALL ON FUNCTION public.queue_new_uploaded_files() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_new_uploaded_files() TO service_role;

-- Additive verification states; no existing profile is silently certified.
BEGIN;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'non_verified';
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_by uuid REFERENCES auth.users(id);
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_at timestamptz;
CREATE TABLE IF NOT EXISTS public.profile_verification_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),profile_id uuid NOT NULL REFERENCES public.people_profiles(id),actor uuid NOT NULL REFERENCES auth.users(id),old_status text NOT NULL,new_status text NOT NULL CHECK(new_status IN ('verified','non_verified','riloyd_approved')),created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.profile_verification_events TO authenticated;
GRANT ALL ON public.profile_verification_events TO service_role;
ALTER TABLE public.profile_verification_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pve_admin_read ON public.profile_verification_events;
CREATE POLICY pve_admin_read ON public.profile_verification_events FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin'));
CREATE OR REPLACE FUNCTION public.set_profile_verification(_id uuid,_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE prev text;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF _status NOT IN ('verified','non_verified','riloyd_approved') OR _status IS NULL THEN RAISE EXCEPTION 'Invalid verification category'; END IF;
 SELECT verification_status INTO prev FROM public.people_profiles WHERE id=_id AND person_group IN ('mentors','startups','investors') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mentor, startup or investor profile required'; END IF;
 UPDATE public.people_profiles SET verification_status=_status,verification_by=auth.uid(),verification_at=now() WHERE id=_id;
 INSERT INTO public.profile_verification_events(profile_id,actor,old_status,new_status) VALUES(_id,auth.uid(),prev,_status);
END $$;
REVOKE ALL ON FUNCTION public.set_profile_verification(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_profile_verification(uuid,text) TO authenticated,service_role;
-- Existing people_profiles policies permit only admin profile updates; retain those policies.
COMMIT;
