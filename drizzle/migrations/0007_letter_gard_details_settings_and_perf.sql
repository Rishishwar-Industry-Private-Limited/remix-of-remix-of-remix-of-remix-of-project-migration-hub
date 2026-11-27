ALTER TABLE public.letter_gard_letters
  ADD COLUMN IF NOT EXISTS letter_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.letter_gard_settings
  ADD COLUMN IF NOT EXISTS organisation_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS office_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_phone text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS startup_valuation_reports_client_idx ON public.startup_valuation_reports (client_id);
CREATE INDEX IF NOT EXISTS startup_valuation_reports_funding_idx ON public.startup_valuation_reports (funding_id);
DO $p$
DECLARE q text; c text;
BEGIN
  SELECT qual, cmd INTO q, c FROM pg_policies WHERE schemaname='public' AND tablename='letter_gard_signatures' AND policyname='lg_signatures_read_own';
  IF q IS NOT NULL AND position('SELECT auth.uid()' in q) = 0 THEN
    q := replace(q, 'auth.uid()', '(select auth.uid())');
    EXECUTE 'DROP POLICY lg_signatures_read_own ON public.letter_gard_signatures';
    EXECUTE format('CREATE POLICY lg_signatures_read_own ON public.letter_gard_signatures FOR %s TO authenticated USING (%s)', c, q);
  END IF;
END $p$;