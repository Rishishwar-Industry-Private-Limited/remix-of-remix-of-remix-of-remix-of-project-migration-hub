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
