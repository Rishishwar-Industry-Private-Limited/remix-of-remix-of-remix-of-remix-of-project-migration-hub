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
