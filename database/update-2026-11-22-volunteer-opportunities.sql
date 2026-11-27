-- Volunteer opportunities. Safe to run more than once; adds one new table and never changes existing rows.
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
