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