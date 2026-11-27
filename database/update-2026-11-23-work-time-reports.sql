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
