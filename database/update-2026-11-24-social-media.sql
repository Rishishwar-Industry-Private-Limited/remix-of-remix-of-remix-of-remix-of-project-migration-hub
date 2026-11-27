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
